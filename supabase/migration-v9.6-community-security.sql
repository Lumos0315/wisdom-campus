-- =====================================================================
-- WisdomCampus v9.4 · 社区安全加固（视图脱敏 owner_key / 删帖 RPC / profiles 收权）
-- 幂等；可先在部署前执行 1-3 段，前端切换视图后再执行末尾 REVOKE。
-- =====================================================================

-- 1) 给前端列表使用的安全视图：剔除 owner_key，避免匿名读取设备标识
create or replace view public.community_posts_public as
select
  id,
  channel,
  post_type,
  school,
  title,
  body,
  author_name,
  source_note,
  year_label,
  is_demo,
  verified_count,
  likes,
  reply_count,
  replies,
  created_at,
  question_no,
  school_id,
  not_useful_count,
  trust_grade,
  status,
  author_badge
from public.community_posts;

grant select on public.community_posts_public to anon, authenticated;

-- 2) 标准删帖 RPC：只在数据库内部校验 owner_key
create or replace function public.delete_own_post(
  p_id uuid,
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
  if p_id is null or char_length(trim(coalesce(p_owner_key, ''))) < 4 then
    return false;
  end if;

  delete from public.community_posts
  where id = p_id
    and owner_key = trim(p_owner_key);

  get diagnostics v_deleted = row_count;
  return v_deleted > 0;
end;
$$;

grant execute on function public.delete_own_post(uuid, text) to anon, authenticated;

-- 3) profiles 收敛为本人或管理员可读（表中本身不含邮箱/手机号字段，进一步避免匿名枚举）
drop policy if exists profiles_read on public.profiles;
create policy profiles_read
  on public.profiles for select
  to authenticated
  using (id = auth.uid() or public.is_admin());

notify pgrst, 'reload schema';

-- 注意：收回原表 SELECT 权限的步骤位于 migration-v9.6b-revoke.sql，
-- 需在新前端（改读 community_posts_public）部署完成后再执行，避免线上短暂不可用。
