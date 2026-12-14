-- ============================================================================
-- WisdomCampus v9.1.0 · H-5 匿名使用统计表迁移脚本 (query_stats)
-- 隐私原则：
--   仅记录 4 项匿名指标：提问时间、识别出的学校、识别出的议题编号、是否拒答；
--   绝不保存用户问题原文、IP、设备号、用户 ID 或任何可识别个人的信息。
-- 请在 Supabase SQL Editor 中执行此脚本。
-- ============================================================================

create table if not exists public.query_stats (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  school text,
  topic_no integer,
  refused boolean not null default false
);

create index if not exists idx_query_stats_created_at
  on public.query_stats (created_at desc);

alter table public.query_stats enable row level security;

-- 允许匿名访客只追加（INSERT）无 PII 的统计行
drop policy if exists "query_stats_anon_insert" on public.query_stats;
create policy "query_stats_anon_insert"
  on public.query_stats
  for insert
  to anon, authenticated
  with check (
    (school is null or char_length(school) <= 40)
    and (topic_no is null or (topic_no >= 0 and topic_no <= 999))
  );

-- 允许公开透明账本聚合读取近 7 天统计（仅返回汇总数字）
create or replace function public.query_stats_last_7d()
returns json
language sql
security definer
set search_path = public
as $$
  select json_build_object(
    'total_queries', count(*),
    'distinct_schools', count(distinct school) filter (where school is not null and school <> ''),
    'refused_queries', count(*) filter (where refused = true)
  )
  from public.query_stats
  where created_at >= now() - interval '7 days';
$$;

grant execute on function public.query_stats_last_7d() to anon, authenticated;

-- 同时限制普通匿名角色直接全量 SELECT 原始流水（只通过上面的汇总 RPC 读聚合指标）
drop policy if exists "query_stats_no_raw_select" on public.query_stats;
create policy "query_stats_no_raw_select"
  on public.query_stats
  for select
  to anon, authenticated
  using (false);
