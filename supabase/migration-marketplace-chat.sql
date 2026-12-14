-- WisdomCampus 自由发帖 + 好友私聊系统 迁移（增量，依赖已执行的 community-schema.sql 和 migration-identity-reputation.sql）
-- 覆盖范围：
--   1. 闲置交易 / 组队邀约 / 闲聊广场 —— 复用 questions 表加一个 kind 字段区分内容类型，不新建表。
--      这类帖子的作者身份是真实、持久的（不匿名），因为需要能被找到、被加好友联系。
--   2. 好友请求 + 私聊（轮询式，不是即时推送——现有前端架构本来就没有 realtime 订阅，
--      这里保持一致，聊天窗口打开时定时轮询刷新）。
--   3. 拉黑/举报——私聊是骚扰高发区，拉黑和限流是硬性要求，不是可选项。
-- 执行方式：SQL Editor 整段粘贴执行，重复执行安全。

-- =========================================================
-- 一、自由发帖：questions 表加 kind 字段
-- =========================================================
alter table public.questions add column if not exists kind text not null default 'qa'
  check (kind in ('qa', 'trade', 'team', 'chitchat'));
create index if not exists questions_kind_status_idx on public.questions (kind, status, created_at desc);
-- migration-identity-reputation.sql 已经把 questions 表改成列级授权（撤销了整表 select，只放行部分列），
-- 这里新加的 kind 列需要补一条 grant，否则前端查询会因为读不到 kind 字段而出问题。
grant select (kind) on public.questions to anon, authenticated;

-- 问题/帖子作者身份：qa 永久匿名，trade/team/chitchat 保留真实身份（否则无法被联系）
create or replace function public.enforce_question_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  real_name text;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  new.author_id := auth.uid();
  if new.kind is null or new.kind = 'qa' then
    new.author_name := '匿名同学';
  else
    select display_name into real_name from public.profiles where id = auth.uid();
    new.author_name := coalesce(real_name, '校园用户');
  end if;
  if not public.is_admin() then
    new.status := 'published';
    new.accepted_answer_id := null;
    new.view_count := 0;
  end if;
  return new;
end;
$$;

-- 集市作者识别：questions.author_id 已被 migration-identity-reputation.sql 列级撤权，
-- 问答作者必须保持不可反查；但集市帖子（kind != 'qa'）本来就需要能被联系，否则"申请好友/拉黑"
-- 前端拿不到 target id、会把 undefined 传给 RPC。这个函数只对非匿名帖子返回作者，问答永远返回 null。
create or replace function public.get_post_author(p_post_id uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select author_id from public.questions
  where id = p_post_id and kind <> 'qa' and status = 'published';
$$;
revoke all on function public.get_post_author(uuid) from public, anon;
grant execute on function public.get_post_author(uuid) to authenticated;

-- =========================================================
-- 二、好友请求 + 会话 + 消息 + 拉黑
-- =========================================================
create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  target_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (requester_id, target_id)
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references auth.users(id) on delete cascade,
  user_b uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint conversations_ordered check (user_a < user_b),
  unique (user_a, user_b)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists messages_conversation_idx on public.messages (conversation_id, created_at);

create table if not exists public.blocked_users (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id)
);

-- ---- 好友请求：发出申请；若对方已经发过待处理申请给我，直接互相接受并建会话 ----
create or replace function public.request_friend(p_target_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare
  already_friends public.friend_requests%rowtype;
  reciprocal public.friend_requests%rowtype;
  existing public.friend_requests%rowtype;
  recent_count integer;
  convo_id uuid;
  a uuid;
  b uuid;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if p_target_id = auth.uid() then raise exception 'cannot friend yourself'; end if;
  if exists (select 1 from public.blocked_users where blocker_id = p_target_id and blocked_id = auth.uid()) then
    raise exception 'unable to send request';
  end if;
  if exists (select 1 from public.blocked_users where blocker_id = auth.uid() and blocked_id = p_target_id) then
    raise exception 'you have blocked this user';
  end if;

  -- 先检查双方在任一方向上是不是已经是好友了（respond_friend_request 接受时只会把
  -- "被申请那一方向" 的那一条行标记成 accepted，不会额外插入反向的行，所以这里必须双向查）。
  -- 没有这一步，已经是好友的两人其中一人再发一次申请，会在另一方向生成一条多余的 pending 请求。
  select * into already_friends from public.friend_requests
    where status = 'accepted'
      and ((requester_id = auth.uid() and target_id = p_target_id) or (requester_id = p_target_id and target_id = auth.uid()));
  if found then
    a := least(auth.uid(), p_target_id); b := greatest(auth.uid(), p_target_id);
    select id into convo_id from public.conversations where user_a = a and user_b = b;
    return json_build_object('status', 'accepted', 'conversation_id', convo_id);
  end if;

  select count(*) into recent_count from public.friend_requests where requester_id = auth.uid() and created_at > now() - interval '1 hour';
  if recent_count >= 20 then raise exception 'too many requests, please slow down'; end if;

  select * into existing from public.friend_requests where requester_id = auth.uid() and target_id = p_target_id;
  if found then
    if existing.status = 'pending' then return json_build_object('status', 'pending'); end if;
    update public.friend_requests set status = 'pending', updated_at = now() where id = existing.id;
    return json_build_object('status', 'pending');
  end if;

  select * into reciprocal from public.friend_requests where requester_id = p_target_id and target_id = auth.uid() and status = 'pending';
  if found then
    update public.friend_requests set status = 'accepted', updated_at = now() where id = reciprocal.id;
    insert into public.friend_requests (requester_id, target_id, status) values (auth.uid(), p_target_id, 'accepted');
    a := least(auth.uid(), p_target_id); b := greatest(auth.uid(), p_target_id);
    insert into public.conversations (user_a, user_b) values (a, b) on conflict do nothing;
    select id into convo_id from public.conversations where user_a = a and user_b = b;
    return json_build_object('status', 'accepted', 'conversation_id', convo_id);
  end if;

  insert into public.friend_requests (requester_id, target_id, status) values (auth.uid(), p_target_id, 'pending');
  return json_build_object('status', 'pending');
end;
$$;

-- ---- 响应好友请求：接受则建会话；拒绝/取消只改状态 ----
create or replace function public.respond_friend_request(p_request_id uuid, p_accept boolean)
returns json language plpgsql security definer set search_path = public as $$
declare
  req public.friend_requests%rowtype;
  a uuid;
  b uuid;
  convo_id uuid;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  select * into req from public.friend_requests where id = p_request_id;
  if not found or req.target_id <> auth.uid() then raise exception 'request not found'; end if;
  if req.status <> 'pending' then raise exception 'request already handled'; end if;
  if p_accept then
    update public.friend_requests set status = 'accepted', updated_at = now() where id = p_request_id;
    a := least(req.requester_id, req.target_id); b := greatest(req.requester_id, req.target_id);
    insert into public.conversations (user_a, user_b) values (a, b) on conflict do nothing;
    select id into convo_id from public.conversations where user_a = a and user_b = b;
    return json_build_object('status', 'accepted', 'conversation_id', convo_id);
  else
    update public.friend_requests set status = 'declined', updated_at = now() where id = p_request_id;
    return json_build_object('status', 'declined');
  end if;
end;
$$;

-- ---- 发消息：必须是会话双方之一；任一方拉黑则禁止；限流每分钟最多 20 条 ----
create or replace function public.send_message(p_conversation_id uuid, p_body text)
returns public.messages language plpgsql security definer set search_path = public as $$
declare
  convo public.conversations%rowtype;
  other uuid;
  clean text;
  recent_count integer;
  row_result public.messages%rowtype;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  select * into convo from public.conversations where id = p_conversation_id;
  if not found or (convo.user_a <> auth.uid() and convo.user_b <> auth.uid()) then raise exception 'conversation not found'; end if;
  other := case when convo.user_a = auth.uid() then convo.user_b else convo.user_a end;
  if exists (select 1 from public.blocked_users where blocker_id = other and blocked_id = auth.uid()) then raise exception 'unable to send message'; end if;
  if exists (select 1 from public.blocked_users where blocker_id = auth.uid() and blocked_id = other) then raise exception 'you have blocked this user'; end if;
  clean := left(trim(coalesce(p_body, '')), 2000);
  if char_length(clean) < 1 then raise exception 'empty message'; end if;
  -- 和演示模式 LocalStore.sendMessage 的安全兜底保持一致：私聊不是危机干预渠道。
  -- 关键词覆盖前端 detectSafety 的常见表达；"想死(?!你)" 避免把"我想死你了"误判为危机；
  -- 允许"自杀预防/研究/科普/求助渠道"这类正常讨论，并放行"杀人游戏/狼人杀/剧本杀"等游戏语境。
  if clean ~ '(自杀|自残|不想活|活不下去|撑不下去|想死(?!你)|寻死|结束生命|轻生|跳楼|割腕|伤害自己|伤害他人|想杀人|杀人|醒不过来|彻底消失|了结自己)'
     and clean !~ '(预防|干预|研究|论文|科普|求助渠道|心理援助|杀人游戏|狼人杀|剧本杀)' then
    raise exception '检测到紧迫安全风险，请优先联系当地 120/110 和身边可信任的人，而不是仅在私聊里倾诉。';
  end if;
  select count(*) into recent_count from public.messages where sender_id = auth.uid() and created_at > now() - interval '1 minute';
  if recent_count >= 20 then raise exception 'sending too fast, please slow down'; end if;
  insert into public.messages (conversation_id, sender_id, body) values (p_conversation_id, auth.uid(), clean) returning * into row_result;
  return row_result;
end;
$$;

-- ---- 拉黑：建立拉黑关系，并自动拒绝对方发来的待处理好友请求 ----
create or replace function public.block_user(p_blocked_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if p_blocked_id = auth.uid() then raise exception 'cannot block yourself'; end if;
  insert into public.blocked_users (blocker_id, blocked_id) values (auth.uid(), p_blocked_id) on conflict do nothing;
  update public.friend_requests set status = 'declined', updated_at = now()
    where requester_id = p_blocked_id and target_id = auth.uid() and status = 'pending';
end;
$$;

-- ---- RLS ----
alter table public.friend_requests enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.blocked_users enable row level security;

drop policy if exists friend_requests_read on public.friend_requests;
create policy friend_requests_read on public.friend_requests for select to authenticated
  using (requester_id = auth.uid() or target_id = auth.uid());

drop policy if exists conversations_read on public.conversations;
create policy conversations_read on public.conversations for select to authenticated
  using (user_a = auth.uid() or user_b = auth.uid());

drop policy if exists messages_read on public.messages;
create policy messages_read on public.messages for select to authenticated
  using (exists (select 1 from public.conversations c where c.id = conversation_id and (c.user_a = auth.uid() or c.user_b = auth.uid())));

drop policy if exists blocked_users_read on public.blocked_users;
create policy blocked_users_read on public.blocked_users for select to authenticated
  using (blocker_id = auth.uid());

-- 普通用户不能直接写 friend_requests / conversations / messages / blocked_users，
-- 全部写操作必须经过上面的 security definer RPC，防止绕过限流和拉黑校验。
grant select on public.friend_requests, public.conversations, public.messages, public.blocked_users to authenticated;
revoke insert, update, delete on public.friend_requests, public.conversations, public.messages, public.blocked_users from authenticated;

revoke all on function public.request_friend(uuid) from public, anon;
revoke all on function public.respond_friend_request(uuid, boolean) from public, anon;
revoke all on function public.send_message(uuid, text) from public, anon;
revoke all on function public.block_user(uuid) from public, anon;
grant execute on function public.request_friend(uuid) to authenticated;
grant execute on function public.respond_friend_request(uuid, boolean) to authenticated;
grant execute on function public.send_message(uuid, text) to authenticated;
grant execute on function public.block_user(uuid) to authenticated;
