-- =====================================================================
-- WisdomCampus v9.4 · 社区安全：本人删除（owner_key 校验）与举报入库
-- 幂等，可直接在 Supabase SQL Editor 执行；不破坏存量数据。
-- =====================================================================

alter table public.community_posts add column if not exists owner_key text not null default '';

create table if not exists public.community_reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid,
  post_title text not null default '',
  post_school text not null default '',
  reason text not null default '其他',
  detail text not null default '',
  reporter_key text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_community_reports_created
  on public.community_reports (created_at desc);

alter table public.community_reports enable row level security;

drop policy if exists "cr_public_insert" on public.community_reports;
create policy "cr_public_insert"
  on public.community_reports for insert
  with check (char_length(trim(reason)) >= 2);

grant insert on public.community_reports to anon, authenticated;

-- 仅允许删除本机发布（owner_key 与发布时写入的设备标识一致）的帖子
create or replace function public.delete_community_post(
  p_post_id uuid,
  p_owner_key text default ''
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer := 0;
begin
  if p_post_id is null or char_length(trim(coalesce(p_owner_key, ''))) < 4 then
    return false;
  end if;

  delete from public.community_posts
  where id = p_post_id
    and owner_key = trim(p_owner_key);

  get diagnostics v_deleted = row_count;
  return v_deleted > 0;
end;
$$;

grant execute on function public.delete_community_post(uuid, text) to anon, authenticated;

notify pgrst, 'reload schema';
