-- =====================================================================
-- WisdomCampus v9.4 · 学校目录 RPC 升级：增加「本校直达条款数」与「A/B 级条数」
-- 说明：避免所有学校都只显示 114 条（114 为统一问题模板数），
--       前端改为展示「本校直达 X 条 / 共 114 问」。
-- =====================================================================

drop function if exists public.wc_school_directory();

create or replace function public.wc_school_directory()
returns table(school text, city text, total integer, direct integer, ab integer)
language sql
stable security definer
set search_path to 'public'
as $function$
  select a.school,
         coalesce(max(a.city), '') as city,
         count(*)::int as total,
         count(*) filter (where a.source_url ~ '^https?://[^/]+/.+')::int as direct,
         count(*) filter (where upper(coalesce(a.grade, '')) in ('A', 'B'))::int as ab
  from public.handbook_answers a
  where a.superseded_by is null and a.school is not null and a.school <> ''
  group by a.school
  order by a.school asc;
$function$;

grant execute on function public.wc_school_directory() to anon, authenticated;
notify pgrst, 'reload schema';
