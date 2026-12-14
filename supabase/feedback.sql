-- 反馈与浏览计数：可重复执行。
-- feedback 只允许匿名/登录用户 INSERT，不允许 SELECT；前端写入失败时静默忽略。

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  question text not null,
  helpful boolean not null default true,
  matched_count integer not null default 0,
  ai_used boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.feedback enable row level security;

drop policy if exists feedback_insert on public.feedback;
create policy feedback_insert on public.feedback
  for insert to anon, authenticated
  with check (true);

revoke all on public.feedback from public, anon, authenticated;
grant insert on public.feedback to anon, authenticated;

-- 展开答案时调用；函数不存在时前端会静默失败。
create or replace function public.increment_view(p_question_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.questions
  set view_count = coalesce(view_count, 0) + 1
  where id = p_question_id and status = 'published';
$$;

revoke all on function public.increment_view(uuid) from public, anon;
grant execute on function public.increment_view(uuid) to anon, authenticated;

-- 学校：新增湖南文理学院并标记为非演示；其余 6 所演示学校保留数据，但前端不再显示。
insert into public.schools (name, is_demo)
select '湖南文理学院', false
where not exists (select 1 from public.schools where name = '湖南文理学院');

update public.schools set is_demo = false where name = '湖南文理学院';
