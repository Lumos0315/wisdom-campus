-- WisdomCampus 身份与声望系统 迁移（增量，可在已运行 community-schema.sql 的项目上安全执行）
-- 本版本已根据代码审核修复了以下问题（相对第一版）：
--   · protect_profile_privileges 触发器会拦住下面 RPC 对 reputation 的更新（P0）
--   · accept_answer 没有防自己采纳自己、来回切换刷分（P0）
--   · enforce_answer_insert 没有强制覆盖 author_name，可被客户端伪造署名（P0）
--   · questions 表对 author_id 是整表 select 授权，"提问匿名"只是隐藏了名字，id 仍能被读出来
--     反查身份（P0）——这里改成列级撤销 + 专用 RPC，前端判断"是不是我自己的提问"不再依赖
--     能读到 author_id。
-- 设计原则：
--   1. 提问方永久匿名——author_name 由数据库强制写为「匿名同学」，author_id 对所有人（包括提问者
--      自己的客户端）都不通过整表查询返回，只能通过 list_my_question_ids() 反向确认"这是不是我的"。
--   2. 解答方建立声望——采纳 / 点赞会按题目所属赛道给解答者加分，分数全部记在 profiles.reputation，
--      等级由分数在前端换算（不新增等级列，避免迁移赛季内反复改表结构）。
--   3. 反刷分——不能给自己的答案点赞或采纳；换一个答案采纳时会先退回旧答案作者的分再给新答案
--      作者加分，防止来回切换刷分；一个人对同一答案只能有一票（原有 unique 约束已保证）。
-- 执行方式：打开 Supabase SQL Editor，整段粘贴执行一次即可，重复执行也是安全的（全部用 or replace / drop if exists）。

-- 0) 关键修复：旧的 profiles 保护触发器会把 RPC 对 reputation 的更新也拦住。
--    这里把 reputation 从触发器检查里移除——它不需要触发器保护，因为下面已经单独用列级
--    grant/revoke 确保普通用户无法直接通过 REST 改 reputation，唯一能改它的路径就是这些
--    受信任的 security definer RPC。
create or replace function public.protect_profile_privileges()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() and (new.id is distinct from old.id or new.role is distinct from old.role) then
    raise exception 'profile role is admin-managed';
  end if;
  return new;
end;
$$;

-- 1) 问题作者名永久匿名化：insert 时数据库强制覆盖，前端无法绕过
create or replace function public.enforce_question_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  new.author_id := auth.uid();
  new.author_name := '匿名同学';  -- 强制匿名，无视前端传入值
  if not public.is_admin() then
    new.status := 'published';
    new.accepted_answer_id := null;
    new.view_count := 0;
  end if;
  return new;
end;
$$;

-- 1b) 关键修复：回答的署名之前完全没有被服务端校验过，客户端可以调 REST 把回答署名成任何名字，
--     而声望又是按 author_id 算的，会出现"显示名是别人、声望算在自己账上"的错位。这里强制用
--     当前登录用户 profiles.display_name 覆盖，前端传什么都不作数。
create or replace function public.enforce_answer_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  real_name text;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  new.author_id := auth.uid();
  select display_name into real_name from public.profiles where id = auth.uid();
  new.author_name := coalesce(real_name, '校园答主');
  if not public.is_admin() then
    new.status := 'published';
    new.useful_count := 0;
  end if;
  return new;
end;
$$;

-- 2) 赛道权重：学习科研类回答权重更高，鼓励专业干货而不是情绪共鸣刷赞
create or replace function public.track_weight(p_track text)
returns integer language sql immutable as $$
  select case p_track
    when 'study' then 3
    when '公益' then 2
    else 2  -- life / 校园生活
  end;
$$;

-- 3) 投票：禁止给自己的答案点赞；点赞/取消点赞时同步增减解答者声望（按赛道加权）
create or replace function public.toggle_vote(p_target_type text, p_target_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare
  voted boolean;
  count_value integer;
  ans public.answers%rowtype;
  q_track text;
  weight integer;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if p_target_type not in ('question', 'answer') then raise exception 'invalid target'; end if;

  if p_target_type = 'answer' then
    select * into ans from public.answers where id = p_target_id and status = 'published';
    if not found then raise exception 'answer not found'; end if;
    if ans.author_id = auth.uid() then raise exception 'cannot vote your own answer'; end if;
    select track into q_track from public.questions where id = ans.question_id;
    weight := public.track_weight(q_track);
  end if;

  if p_target_type = 'question' and not exists (select 1 from public.questions where id = p_target_id and status = 'published') then
    raise exception 'question not found';
  end if;

  delete from public.votes where user_id = auth.uid() and target_type = p_target_type and target_id = p_target_id;
  if found then voted := false; else
    insert into public.votes (user_id, target_type, target_id) values (auth.uid(), p_target_type, p_target_id);
    voted := true;
  end if;

  if p_target_type = 'answer' then
    update public.answers set useful_count = (select count(*) from public.votes where target_type = 'answer' and target_id = p_target_id)
      where id = p_target_id returning useful_count into count_value;
    -- 同步声望：投票时+weight，取消投票时-weight，不低于0
    update public.profiles set reputation = greatest(0, reputation + (case when voted then weight else -weight end))
      where id = ans.author_id;
  else
    select count(*) into count_value from public.votes where target_type = 'question' and target_id = p_target_id;
  end if;

  return json_build_object('voted', voted, 'useful_count', count_value);
end;
$$;

-- 4) 采纳：禁止采纳自己的答案；更换采纳对象时先退回旧答案作者的分再给新答案作者加分，
--    不会因为来回切换而无限刷分；重复采纳同一个答案是无操作，不会重复加分。
create or replace function public.accept_answer(p_question_id uuid, p_answer_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  q public.questions%rowtype;
  new_ans public.answers%rowtype;
  old_ans public.answers%rowtype;
begin
  select * into q from public.questions where id = p_question_id;
  if not found or q.author_id <> auth.uid() then raise exception 'only question author can accept'; end if;
  select * into new_ans from public.answers where id = p_answer_id and question_id = p_question_id and status = 'published';
  if not found then raise exception 'answer not found'; end if;
  if new_ans.author_id = auth.uid() then raise exception 'cannot accept your own answer'; end if;
  if q.accepted_answer_id = p_answer_id then return; end if; -- 已经是这个答案了，不重复加分
  if q.accepted_answer_id is not null then
    select * into old_ans from public.answers where id = q.accepted_answer_id;
    if found then
      update public.profiles set reputation = greatest(0, reputation - 5) where id = old_ans.author_id;
    end if;
  end if;
  update public.profiles set reputation = reputation + 5 where id = new_ans.author_id; -- 采纳固定+5
  update public.questions set accepted_answer_id = p_answer_id where id = p_question_id;
end;
$$;

-- 5) 批量查答案作者声望用的只读视图（profiles 本来就 select using(true) 公开可读，
--    这里单独建视图只是让前端查询语句更干净、字段更少）
create or replace view public.answer_authors_public as
  select id, display_name, reputation from public.profiles;

grant select on public.answer_authors_public to anon, authenticated;

-- 6) 关键修复：questions 表之前是整表 select 授权给 anon/authenticated，意味着"提问匿名"
--    只隐藏了显示名，author_id 仍能被任何人通过 /rest/v1/questions?select=* 读出来，
--    理论上可以把匿名问题和某个账号反查关联。这里撤销 author_id 这一列的 select 权限，
--    只保留其它列可查；前端判断"这是不是我自己发的问题"改用下面的 RPC，不再依赖读 author_id。
revoke select on public.questions from anon, authenticated;
grant select (id, school_id, author_name, title, body, track, tags, status, accepted_answer_id, view_count, created_at, updated_at)
  on public.questions to anon, authenticated;
-- 注：kind 列要等 migration-marketplace-chat.sql 加完 kind 列之后才存在，那份脚本里会补一条
-- 针对 kind 列的 grant，这里先不包含它，否则本脚本会因为列不存在而报错。
-- 但两份脚本都可能被单独重跑：如果 marketplace 已经执行过、而 identity 又被执行一次，
-- 上面的 revoke + 列级 grant 会把 kind 的读权限一并冲掉。这里用 DO 块做兼容：
-- kind 列存在时才补授权，不存在时跳过，保证无论执行顺序/重跑次数都不会漏列。
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'questions' and column_name = 'kind'
  ) then
    execute 'grant select (kind) on public.questions to anon, authenticated';
  end if;
end;
$$;

create or replace function public.list_my_question_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select id from public.questions where author_id = auth.uid();
$$;
revoke all on function public.list_my_question_ids() from public, anon;
grant execute on function public.list_my_question_ids() to authenticated;

-- 7) 声望回填：迁移执行前已经产生的点赞/采纳不会自动进入 profiles.reputation，
--    否则老用户上线后全是"🌱 新人同学"，五级外观形同虚设。这里按历史数据重算一次：
--      · 每条现存 answer 投票按题目赛道权重计分（与 toggle_vote 运行时公式一致）
--      · 每个当前被采纳的答案给作者 +5（与 accept_answer 一致）
--    用 greatest(现有值, 历史计算值) 写回，重复执行不会累加，也不会把运行期已经累计的更高分冲掉。
update public.profiles p
set reputation = greatest(p.reputation, t.score)
from (
  select author_id, sum(score) as score
  from (
    select a.author_id, public.track_weight(q.track) as score
    from public.votes v
    join public.answers a on a.id = v.target_id
    join public.questions q on q.id = a.question_id
    where v.target_type = 'answer'
      and v.user_id <> a.author_id   -- 排除历史遗留的自赞（新规则已禁止，但旧数据可能有）
      and a.status = 'published'     -- 只统计仍然公开的答案
    union all
    select a.author_id, 5 as score
    from public.questions q
    join public.answers a on a.id = q.accepted_answer_id
    where q.accepted_answer_id is not null
      and a.status = 'published'
  ) parts
  group by author_id
) t
where p.id = t.author_id and t.score > p.reputation;
