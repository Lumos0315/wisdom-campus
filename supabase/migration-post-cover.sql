-- 发帖封面图 + 编辑帖子。
-- 依赖：community-schema.sql + migration-identity-reputation.sql + migration-marketplace-chat.sql
-- （需要 questions 表、kind 列、list_my_question_ids RPC 都已存在）。
-- 执行方式：SQL Editor 整段粘贴，可重复执行。

-- 一、封面图列：不接对象存储，直接存压缩后的小图 data URL 字符串。
--    220KB 上限按 base64 字符数估算（前端 js/community.js 的 MAX_COVER_CHARS 保持一致，
--    两边都要改就都改，不然前端会允许一个数据库直接拒绝的长度）。
alter table public.questions add column if not exists cover_data_url text
  check (cover_data_url is null or char_length(cover_data_url) <= 300000);

-- kind 列同款模式：先确认列存在才补 grant，避免脚本执行顺序或重跑时报错。
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'questions' and column_name = 'cover_data_url'
  ) then
    execute 'grant select (cover_data_url) on public.questions to anon, authenticated';
  end if;
end;
$$;

-- 二、编辑帖子：community-schema.sql 已经把 authenticated 角色在 questions 表上的 UPDATE
--    权限整体撤销了（只留 INSERT），所以不能走前端直连 PATCH；这里新增一个和 withdraw_question
--    同款模式的 security definer RPC，函数内部用 auth.uid() 做作者校验再更新，并且只 return
--    这张表里前端允许看到的列（不能 select *，否则会把已撤销 select 权限的 author_id 从
--    RPC 返回值里泄露出去——RPC 的返回值不受表级列权限限制，必须自己手动控制返回哪些列）。
create or replace function public.update_question_content(
  p_question_id uuid,
  p_title text,
  p_body text,
  p_school_id uuid default null,
  p_cover_data_url text default null,
  p_clear_cover boolean default false
)
returns table(
  id uuid, school_id uuid, author_name text, title text, body text, track text, kind text,
  cover_data_url text, tags text[], status text, accepted_answer_id uuid, view_count integer,
  created_at timestamptz, updated_at timestamptz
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
      updated_at = now()
  where public.questions.id = p_question_id and author_id = auth.uid() and status = 'published'
  returning public.questions.id into changed;
  if changed is null then raise exception 'question not found or not owned'; end if;
  return query
    select q.id, q.school_id, q.author_name, q.title, q.body, q.track, q.kind, q.cover_data_url,
           q.tags, q.status, q.accepted_answer_id, q.view_count, q.created_at, q.updated_at
    from public.questions q where q.id = changed;
end;
$$;
revoke all on function public.update_question_content(uuid, text, text, uuid, text, boolean) from public, anon;
grant execute on function public.update_question_content(uuid, text, text, uuid, text, boolean) to authenticated;
