-- 相似问题检索：真实问答链路的第一步。
-- 依赖：community-schema.sql + migration-identity-reputation.sql + migration-marketplace-chat.sql（需要 kind 列）。
-- 执行方式：SQL Editor 整段粘贴，可重复执行。
--
-- 说明：中文没有空格，直接用整句 ILIKE 会漏掉自然语言提问；这里用 pg_trgm
-- 的字符相似度排序，小规模校园库足够用。数据量变大后再加 GIN 索引。

create extension if not exists pg_trgm;
create index if not exists questions_title_trgm_idx on public.questions using gin (title gin_trgm_ops);
create index if not exists questions_body_trgm_idx on public.questions using gin (body gin_trgm_ops);

drop function if exists public.search_questions(text, integer);

create or replace function public.search_questions(p_query text, p_limit integer default 5)
returns table (
  id uuid,
  title text,
  body text,
  school_id uuid,
  author_name text,
  answer_count bigint,
  accepted_answer_id uuid,
  accepted_summary text,
  steps text[],
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  with q as (
    select lower(trim(coalesce(p_query, ''))) as kw
  ),
  scored as (
    select qu.*,
      greatest(
        similarity(qu.title, q.kw),
        similarity(qu.body, q.kw) * 0.5,
        case when qu.title ilike '%' || q.kw || '%' then 0.3 else 0 end,
        case when qu.body ilike '%' || q.kw || '%' then 0.2 else 0 end
      )
      + case
          when length(q.kw) >= 3 and qu.title ilike '%' || substr(q.kw, 1, 3) || '%' then 2.0
          else 0
        end as score
    from public.questions qu, q
    where qu.status = 'published'
      and qu.kind = 'qa'
  )
  select
    s.id,
    s.title,
    s.body,
    s.school_id,
    s.author_name,
    (select count(*) from public.answers a where a.question_id = s.id and a.status = 'published') as answer_count,
    s.accepted_answer_id,
    (select a.summary from public.answers a where a.id = s.accepted_answer_id and a.status = 'published') as accepted_summary,
    (select a.steps from public.answers a where a.id = s.accepted_answer_id and a.status = 'published') as steps,
    s.created_at
  from scored s, q
  where q.kw = '' or s.score > 0.04
  order by s.score desc, s.created_at desc
  limit greatest(1, least(coalesce(p_limit, 5), 20));
$$;

revoke all on function public.search_questions(text, integer) from public, anon;
grant execute on function public.search_questions(text, integer) to anon, authenticated;
