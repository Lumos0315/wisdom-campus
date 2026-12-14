-- =====================================================================
-- WisdomCampus v6.0 增量迁移脚本：多图/指路标注附件 + 全国 130 所高校目录
-- 依赖：community-schema.sql、migration-identity-reputation.sql、
--       migration-marketplace-chat.sql、migration-post-cover.sql
-- 执行方式：打开 Supabase SQL Editor，整段粘贴运行一次（完全幂等，可重复执行）。
-- =====================================================================

-- ---------------------------------------------------------------------
-- 一、帖子（questions）与回复（answers）多图支持（最多 3 张客户端压缩图）
-- ---------------------------------------------------------------------
alter table public.questions add column if not exists media_urls text[] not null default '{}'
  check (cardinality(media_urls) <= 3);

alter table public.answers add column if not exists media_urls text[] not null default '{}'
  check (cardinality(media_urls) <= 3);

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'questions' and column_name = 'media_urls'
  ) then
    execute 'grant select (media_urls) on public.questions to anon, authenticated';
  end if;
end;
$$;

-- 更新编辑帖子 RPC，支持同步保留/更新 media_urls（不泄露 author_id）
create or replace function public.update_question_content(
  p_question_id uuid,
  p_title text,
  p_body text,
  p_school_id uuid default null,
  p_cover_data_url text default null,
  p_clear_cover boolean default false,
  p_media_urls text[] default null
)
returns table(
  id uuid, school_id uuid, author_name text, title text, body text, track text, kind text,
  cover_data_url text, media_urls text[], tags text[], status text, accepted_answer_id uuid,
  view_count integer, created_at timestamptz, updated_at timestamptz
) language plpgsql security definer set search_path = public as $$
declare changed uuid;
begin
  update public.questions
  set title = p_title,
      body = p_body,
      school_id = p_school_id,
      cover_data_url = case when p_clear_cover then null
                            when p_cover_data_url is not null then p_cover_data_url
                            else public.questions.cover_data_url end,
      media_urls = case when p_media_urls is not null then p_media_urls
                        else public.questions.media_urls end,
      updated_at = now()
  where public.questions.id = p_question_id and author_id = auth.uid() and status = 'published'
  returning public.questions.id into changed;
  if changed is null then raise exception 'question not found or not owned'; end if;
  return query
    select q.id, q.school_id, q.author_name, q.title, q.body, q.track, q.kind, q.cover_data_url,
           q.media_urls, q.tags, q.status, q.accepted_answer_id, q.view_count, q.created_at, q.updated_at
    from public.questions q where q.id = changed;
end;
$$;
revoke all on function public.update_question_content(uuid, text, text, uuid, text, boolean, text[]) from public, anon;
grant execute on function public.update_question_content(uuid, text, text, uuid, text, boolean, text[]) to authenticated;

-- ---------------------------------------------------------------------
-- 二、全国 130 所主要高校一键导入（is_demo = false，提问/论坛/广场均可选择）
-- ---------------------------------------------------------------------
insert into public.schools (name, short_name, city, is_demo) values
  ('湖南文理学院', '湖南文理', '常德', false),
  ('清华大学', '清华', '北京', false),
  ('北京大学', '北大', '北京', false),
  ('中国人民大学', '人大', '北京', false),
  ('北京航空航天大学', '北航', '北京', false),
  ('北京理工大学', '北理工', '北京', false),
  ('北京师范大学', '北师大', '北京', false),
  ('中国农业大学', '中国农大', '北京', false),
  ('中央民族大学', '中央民大', '北京', false),
  ('北京科技大学', '北科大', '北京', false),
  ('北京交通大学', '北交大', '北京', false),
  ('北京邮电大学', '北邮', '北京', false),
  ('北京外国语大学', '北外', '北京', false),
  ('中央财经大学', '央财', '北京', false),
  ('对外经济贸易大学', '对外经贸', '北京', false),
  ('中国政法大学', '中国政法', '北京', false),
  ('中国传媒大学', '中传', '北京', false),
  ('华北电力大学', '华电', '北京', false),
  ('南开大学', '南开', '天津', false),
  ('天津大学', '天大', '天津', false),
  ('太原理工大学', '太原理工', '太原', false),
  ('内蒙古大学', '内大', '呼和浩特', false),
  ('大连理工大学', '大连理工', '大连', false),
  ('东北大学', '东大', '沈阳', false),
  ('吉林大学', '吉大', '长春', false),
  ('哈尔滨工业大学', '哈工大', '哈尔滨', false),
  ('哈尔滨工程大学', '哈工程', '哈尔滨', false),
  ('东北师范大学', '东北师大', '长春', false),
  ('复旦大学', '复旦', '上海', false),
  ('上海交通大学', '上交', '上海', false),
  ('同济大学', '同济', '上海', false),
  ('华东师范大学', '华东师大', '上海', false),
  ('华东理工大学', '华理', '上海', false),
  ('东华大学', '东华', '上海', false),
  ('上海财经大学', '上财', '上海', false),
  ('上海外国语大学', '上外', '上海', false),
  ('上海大学', '上大', '上海', false),
  ('南京大学', '南大', '南京', false),
  ('东南大学', '东南', '南京', false),
  ('南京航空航天大学', '南航', '南京', false),
  ('南京理工大学', '南理工', '南京', false),
  ('河海大学', '河海', '南京', false),
  ('南京农业大学', '南农', '南京', false),
  ('南京师范大学', '南师大', '南京', false),
  ('苏州大学', '苏大', '苏州', false),
  ('江南大学', '江南大', '无锡', false),
  ('中国矿业大学', '矿大', '徐州', false),
  ('浙江大学', '浙大', '杭州', false),
  ('中国科学技术大学', '中科大', '合肥', false),
  ('合肥工业大学', '合工大', '合肥', false),
  ('安徽大学', '安大', '合肥', false),
  ('厦门大学', '厦大', '厦门', false),
  ('福州大学', '福大', '福州', false),
  ('南昌大学', '昌大', '南昌', false),
  ('山东大学', '山大', '济南', false),
  ('中国海洋大学', '中国海大', '青岛', false),
  ('中国石油大学（华东）', '石大', '青岛', false),
  ('郑州大学', '郑大', '郑州', false),
  ('河南大学', '河大', '开封', false),
  ('武汉大学', '武大', '武汉', false),
  ('华中科技大学', '华科', '武汉', false),
  ('武汉理工大学', '武汉理工', '武汉', false),
  ('华中农业大学', '华中农大', '武汉', false),
  ('华中师范大学', '华中师大', '武汉', false),
  ('中南财经政法大学', '中南财大', '武汉', false),
  ('中国地质大学（武汉）', '地大', '武汉', false),
  ('中南大学', '中南', '长沙', false),
  ('湖南大学', '湖大', '长沙', false),
  ('湖南师范大学', '湖南师大', '长沙', false),
  ('湘潭大学', '湘大', '湘潭', false),
  ('长沙理工大学', '长沙理工', '长沙', false),
  ('湖南农业大学', '湖南农大', '长沙', false),
  ('中南林业科技大学', '中南林', '长沙', false),
  ('中山大学', '中大', '广州', false),
  ('华南理工大学', '华工', '广州', false),
  ('暨南大学', '暨大', '广州', false),
  ('华南师范大学', '华南师大', '广州', false),
  ('深圳大学', '深大', '深圳', false),
  ('南方科技大学', '南科大', '深圳', false),
  ('广州大学', '广大', '广州', false),
  ('广西大学', '西大', '南宁', false),
  ('海南大学', '海大', '海口', false),
  ('重庆大学', '重大', '重庆', false),
  ('西南大学', '西南大', '重庆', false),
  ('四川大学', '川大', '成都', false),
  ('电子科技大学', '电子科大', '成都', false),
  ('西南交通大学', '西南交大', '成都', false),
  ('西南财经大学', '西南财大', '成都', false),
  ('贵州大学', '贵大', '贵阳', false),
  ('云南大学', '云大', '昆明', false),
  ('昆明理工大学', '昆工', '昆明', false),
  ('西藏大学', '藏大', '拉萨', false),
  ('西北工业大学', '西工大', '西安', false),
  ('西安交通大学', '西交', '西安', false),
  ('西安电子科技大学', '西电', '西安', false),
  ('长安大学', '长大', '西安', false),
  ('西北农林科技大学', '西农', '咸阳', false),
  ('陕西师范大学', '陕师大', '西安', false),
  ('西北大学', '西大', '西安', false),
  ('兰州大学', '兰大', '兰州', false),
  ('青海大学', '青大', '西宁', false),
  ('宁夏大学', '宁大', '银川', false),
  ('新疆大学', '新大', '乌鲁木齐', false),
  ('石河子大学', '石大', '石河子', false),
  ('燕山大学', '燕大', '秦皇岛', false),
  ('河北工业大学', '河工大', '天津', false),
  ('山西大学', '山大', '太原', false),
  ('辽宁大学', '辽大', '沈阳', false),
  ('大连海事大学', '海大', '大连', false),
  ('延边大学', '延大', '延吉', false),
  ('东北林业大学', '东北林', '哈尔滨', false),
  ('东北农业大学', '东北农大', '哈尔滨', false),
  ('上海理工大学', '上理工', '上海', false),
  ('华东政法大学', '华政', '上海', false),
  ('南京邮电大学', '南邮', '南京', false),
  ('杭州电子科技大学', '杭电', '杭州', false),
  ('浙江工业大学', '浙工大', '杭州', false),
  ('江西财经大学', '江财', '南昌', false),
  ('山东师范大学', '山师', '济南', false),
  ('河南师范大学', '河师大', '新乡', false),
  ('湖北大学', '湖大', '武汉', false),
  ('广东工业大学', '广工', '广州', false),
  ('华南农业大学', '华农', '广州', false),
  ('重庆邮电大学', '重邮', '重庆', false),
  ('西南政法大学', '西政', '重庆', false),
  ('成都理工大学', '成理', '成都', false),
  ('西安建筑科技大学', '西建大', '西安', false),
  ('西北师范大学', '西北师大', '兰州', false),
  ('扬州大学', '扬大', '扬州', false)
on conflict (name) do update
  set short_name = excluded.short_name,
      city = excluded.city,
      is_demo = false;

-- 支持未收录高校的同学自助安全建校（2-30字，避免注入与重复）
create or replace function public.ensure_school(p_name text, p_city text default '')
returns table(id uuid, name text, short_name text, city text, is_demo boolean)
language plpgsql security definer set search_path = public as $$
declare
  clean_name text := trim(regexp_replace(coalesce(p_name, ''), '\s+', '', 'g'));
  clean_city text := trim(left(coalesce(p_city, ''), 20));
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if char_length(clean_name) < 2 or char_length(clean_name) > 30 then
    raise exception '学校名称需为 2-30 个字';
  end if;
  insert into public.schools (name, short_name, city, is_demo)
  values (clean_name, left(clean_name, 8), nullif(clean_city, ''), false)
  on conflict (name) do nothing;
  return query
    select s.id, s.name, s.short_name, s.city, s.is_demo
    from public.schools s where s.name = clean_name limit 1;
end;
$$;
revoke all on function public.ensure_school(text, text) from public, anon;
grant execute on function public.ensure_school(text, text) to authenticated;
