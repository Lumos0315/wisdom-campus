-- ============================================================================
-- WisdomCampus v9.3 · 身份与授权体系（邮箱 OTP 已验证用户）
-- 在 Supabase SQL Editor 执行一次。只有 verified email 才能申请/持有角色。
-- ============================================================================

-- 1) 角色表：以服务端为准，前端不能自封
create table if not exists public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  email text not null,
  role text not null check (role in ('super_admin','school_admin','ambassador','moderator','user')),
  school text not null default '',
  status text not null default 'active' check (status in ('active','disabled')),
  created_at timestamptz not null default now(),
  unique (email, role, school)
);

create index if not exists user_roles_user_id_idx on public.user_roles(user_id);
create index if not exists user_roles_email_idx on public.user_roles(lower(email));

-- 2) 学校授权申请/审批表
create table if not exists public.school_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  email text not null,
  school text not null,
  role_requested text not null default 'school_admin' check (role_requested in ('school_admin','ambassador','moderator')),
  note text not null default '',
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by text not null default ''
);

create index if not exists school_claims_status_idx on public.school_claims(status, created_at);
create index if not exists school_claims_email_idx on public.school_claims(lower(email));

-- 2.1) 社区帖子增加身份外显字段（已验证邮箱/学校授权人/大使等）
alter table public.community_posts add column if not exists author_badge text not null default '';

-- 3) 超管判定（security definer，避免 RLS 递归）
create or replace function public.is_super_admin()
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
      and role = 'super_admin'
      and status = 'active'
  );
$$;

grant execute on function public.is_super_admin() to authenticated, anon;

-- 3.1) 表级权限（Supabase 新表不会自动授予 authenticated 读写；RLS 仍然生效）
grant usage on schema public to authenticated;
grant select, insert, update on public.user_roles to authenticated;
grant select, insert, update on public.school_claims to authenticated;

-- 4) RLS
alter table public.user_roles enable row level security;
alter table public.school_claims enable row level security;

drop policy if exists "user_roles_select_own_or_super" on public.user_roles;
create policy "user_roles_select_own_or_super"
  on public.user_roles for select
  using (
    lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    or public.is_super_admin()
  );

drop policy if exists "user_roles_super_write" on public.user_roles;
create policy "user_roles_super_write"
  on public.user_roles for all
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists "school_claims_select_own_or_admin" on public.school_claims;
create policy "school_claims_select_own_or_admin"
  on public.school_claims for select
  using (
    lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    or public.is_super_admin()
    or exists (
      select 1 from public.user_roles r
      where lower(r.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
        and r.role = 'school_admin'
        and r.status = 'active'
        and r.school = public.school_claims.school
    )
  );

drop policy if exists "school_claims_insert_own" on public.school_claims;
create policy "school_claims_insert_own"
  on public.school_claims for insert
  to authenticated
  with check (
    lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    and status = 'pending'
  );

drop policy if exists "school_claims_review_admin" on public.school_claims;
create policy "school_claims_review_admin"
  on public.school_claims for update
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.user_roles r
      where lower(r.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
        and r.role = 'school_admin'
        and r.status = 'active'
        and r.school = public.school_claims.school
    )
  )
  with check (true);

-- 5) 首个超级管理员（必须由部署方手动写入，不能在前端自封）
--    部署方指定的管理员邮箱：jld03151@outlook.com
--    步骤：
--    a. 在 SQL Editor 执行下面两条。即使还没做邮箱 OTP 验证也可以先写入（user_id 先为空），
--       验证后再执行一次会自动补上 user_id；
--    b. 然后在站内「我的档案 → 邮箱验证」用该邮箱完成 OTP 验证；
--    c. 刷新站点，「我的档案」会出现「管理与授权」入口。
--
insert into public.user_roles (user_id, email, role, school, status)
values (
  (select id from auth.users where lower(email) = lower('jld03151@outlook.com') limit 1),
  lower('jld03151@outlook.com'),
  'super_admin',
  '',
  'active'
)
on conflict (email, role, school) do update set status = 'active';

update public.user_roles
set user_id = (select id from auth.users where lower(email) = lower('jld03151@outlook.com') limit 1)
where lower(email) = lower('jld03151@outlook.com') and role = 'super_admin';

-- 5.1) 邮箱 OTP 首次验证后，自动把新 auth 用户的 id 关联到同邮箱的已有角色，
--      避免「先写角色、后验证邮箱」时 user_id 一直为空。
create or replace function public.link_user_role_on_signup()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.user_roles
  set user_id = new.id
  where lower(email) = lower(new.email) and user_id is null;
  return new;
end;
$$;

drop trigger if exists wc_link_user_role_on_signup on auth.users;
create trigger wc_link_user_role_on_signup
after insert on auth.users
for each row execute function public.link_user_role_on_signup();

-- 6) 可选：清理调试期间产生的测试帖（确认标题无误后再执行，不会动真实用户帖子）
-- delete from public.community_posts
-- where title in (
--   '测试求助：宿舍管理规定是否允许小型电器',
--   '求助：转专业面试一般会问哪些问题',
--   '复现测试：西藏大学宿舍养猫规定求助',
--   '手机端测试：求助帖能否发布'
-- );
