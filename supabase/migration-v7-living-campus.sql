-- =====================================================================
-- WisdomCampus v7.0 增量数据库迁移 SQL（WP1 新陈代谢 + WP2 证据树 +
-- WP3 毕业交接 + WP9 Storage/限流表 + WP10 邮箱双轨与高校治理三表预留）
-- 安全幂等：可直接在 Supabase SQL Editor 重复执行，不破坏存量数据。
-- =====================================================================

-- 1. WP1 知识新陈代谢 + WP2 证据分级 + WP10 匿名发表控制字段
alter table public.questions
  add column if not exists decay_type text not null default 'annual'
    check (decay_type in ('permanent', 'annual', 'operational', 'cohort')),
  add column if not exists last_verified_at timestamptz not null default now(),
  add column if not exists verified_count integer not null default 0,
  add column if not exists stale_report_count integer not null default 0,
  add column if not exists trust_grade text not null default 'C'
    check (trust_grade in ('A', 'B', 'C', 'D')),
  add column if not exists source_citation text default '',
  add column if not exists verifier_cohort text default '',
  add column if not exists is_anonymous boolean not null default true;

alter table public.answers
  add column if not exists trust_grade text not null default 'C'
    check (trust_grade in ('A', 'B', 'C', 'D')),
  add column if not exists last_verified_at timestamptz not null default now(),
  add column if not exists verified_count integer not null default 0,
  add column if not exists verifier_cohort text default '',
  add column if not exists source_citation text default '',
  add column if not exists is_anonymous boolean not null default false;

-- 2. WP1「本届仍准确」核验 RPC + S1「报告过期 / 有误」纠错 RPC
create or replace function public.verify_question_fresh(p_question_id uuid, p_cohort text default '')
returns table(last_verified_at timestamptz, verified_count integer, trust_grade text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
  v_grade text;
begin
  update public.questions
  set last_verified_at = now(),
      verified_count = coalesce(questions.verified_count, 0) + 1,
      stale_report_count = 0,
      verifier_cohort = case when length(trim(coalesce(p_cohort, ''))) > 0 then left(trim(p_cohort), 20) else questions.verifier_cohort end,
      trust_grade = case
        when questions.trust_grade = 'A' then 'A'
        when coalesce(questions.verified_count, 0) + 1 >= 2 then 'B'
        else questions.trust_grade
      end
  where id = p_question_id
  returning questions.last_verified_at, questions.verified_count, questions.trust_grade
  into last_verified_at, v_count, v_grade;

  if auth.uid() is not null then
    update public.profiles set reputation = coalesce(reputation, 0) + 2 where id = auth.uid();
  end if;

  verified_count := coalesce(v_count, 1);
  trust_grade := coalesce(v_grade, 'C');
  return next;
end;
$$;
grant execute on function public.verify_question_fresh(uuid, text) to anon, authenticated;

create or replace function public.report_question_stale(p_question_id uuid, p_reason text default '信息可能已变化')
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_next integer;
begin
  update public.questions
  set stale_report_count = coalesce(stale_report_count, 0) + 1
  where id = p_question_id
  returning stale_report_count into v_next;
  return coalesce(v_next, 1);
end;
$$;
grant execute on function public.report_question_stale(uuid, text) to anon, authenticated;

-- 3. WP1 校园服务时刻表（运营层首类实例）
create table if not exists public.service_schedules (
  id uuid primary key default gen_random_uuid(),
  school_id uuid references public.schools(id) on delete set null,
  category text not null check (category in ('express', 'canteen', 'bath', 'shuttle', 'library', 'other')),
  name text not null,
  hours_text text not null,
  location_text text not null default '',
  note text not null default '',
  is_demo boolean not null default false,
  last_verified_at timestamptz not null default now(),
  verified_count integer not null default 0,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.service_schedules enable row level security;
drop policy if exists "schedules_public_read" on public.service_schedules;
create policy "schedules_public_read" on public.service_schedules for select using (true);
drop policy if exists "schedules_auth_write" on public.service_schedules;
create policy "schedules_auth_write" on public.service_schedules for insert with check (auth.uid() is not null);
drop policy if exists "schedules_auth_update" on public.service_schedules;
create policy "schedules_auth_update" on public.service_schedules for update using (auth.uid() is not null);

-- 4. WP3 毕业交接仪式（三封信与传承人认领）
create table if not exists public.graduation_letters (
  id uuid primary key default gen_random_uuid(),
  school_id uuid references public.schools(id) on delete set null,
  author_id uuid references auth.users(id) on delete set null,
  author_name text not null default '毕业生学长',
  cohort text not null default '2026届',
  letter_study text not null default '',
  letter_life text not null default '',
  letter_regret text not null default '',
  claimed_by uuid references auth.users(id) on delete set null,
  claimed_by_name text,
  claimed_at timestamptz,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.graduation_letters enable row level security;
drop policy if exists "grad_letters_read" on public.graduation_letters;
create policy "grad_letters_read" on public.graduation_letters for select using (true);
drop policy if exists "grad_letters_insert" on public.graduation_letters;
create policy "grad_letters_insert" on public.graduation_letters for insert with check (auth.uid() is not null);
drop policy if exists "grad_letters_claim" on public.graduation_letters;
create policy "grad_letters_claim" on public.graduation_letters for update using (auth.uid() is not null);

-- 5. WP9 + S4 统一限流表（AI proxy 与匿名发帖共享，0 元免费防刷）
create table if not exists public.rate_limits (
  bucket_key text not null,
  day_key date not null default current_date,
  hit_count integer not null default 1,
  updated_at timestamptz not null default now(),
  primary key (bucket_key, day_key)
);
alter table public.rate_limits enable row level security;

create or replace function public.consume_rate_limit(p_bucket_key text, p_daily_limit integer default 30)
returns table(allowed boolean, current_count integer, remaining integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  insert into public.rate_limits (bucket_key, day_key, hit_count, updated_at)
  values (left(trim(coalesce(p_bucket_key, 'anon')), 120), current_date, 1, now())
  on conflict (bucket_key, day_key)
  do update set hit_count = rate_limits.hit_count + 1, updated_at = now()
  returning hit_count into v_count;

  allowed := v_count <= greatest(1, p_daily_limit);
  current_count := v_count;
  remaining := greatest(0, p_daily_limit - v_count);
  return next;
end;
$$;
grant execute on function public.consume_rate_limit(text, integer) to anon, authenticated, service_role;

-- 6. WP9 Supabase Storage Bucket（campus-media：公共读 + 登录用户上传 <= 2MB 图片）
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('campus-media', 'campus-media', true, 2097152, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = true, file_size_limit = 2097152;

drop policy if exists "campus_media_public_read" on storage.objects;
create policy "campus_media_public_read"
on storage.objects for select
using (bucket_id = 'campus-media');

drop policy if exists "campus_media_auth_upload" on storage.objects;
create policy "campus_media_auth_upload"
on storage.objects for insert
with check (bucket_id = 'campus-media' and auth.uid() is not null);

-- 7. WP10 高校入驻治理数据模型预留（三表就位 + RLS 骨架，获奖后接治理后台）
create table if not exists public.orgs (
  id uuid primary key default gen_random_uuid(),
  school_id uuid references public.schools(id) on delete set null,
  name text not null,
  org_type text not null default 'university' check (org_type in ('university', 'college', 'club', 'class')),
  verified_status text not null default 'pending' check (verified_status in ('pending', 'verified', 'suspended')),
  created_at timestamptz not null default now()
);

create table if not exists public.org_admins (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'moderator' check (role in ('platform_admin', 'org_admin', 'certified_teacher', 'moderator')),
  granted_at timestamptz not null default now(),
  unique (org_id, user_id)
);

create table if not exists public.campus_scope (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs(id) on delete cascade,
  school_id uuid references public.schools(id) on delete set null,
  scope_slug text not null unique,
  can_edit_grade_a boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.orgs enable row level security;
alter table public.org_admins enable row level security;
alter table public.campus_scope enable row level security;

drop policy if exists "orgs_public_read" on public.orgs;
create policy "orgs_public_read" on public.orgs for select using (verified_status = 'verified');

drop policy if exists "org_admins_self_read" on public.org_admins;
create policy "org_admins_self_read" on public.org_admins for select using (auth.uid() = user_id);

drop policy if exists "campus_scope_public_read" on public.campus_scope;
create policy "campus_scope_public_read" on public.campus_scope for select using (true);

-- 8. WP7 透明面板公开聚合只读视图
create or replace view public.transparency_summary as
select
  (select count(*) from public.questions where status = 'published' and coalesce(kind, 'qa') = 'qa') as qa_total,
  (select count(*) from public.questions where status = 'published' and coalesce(kind, 'qa') <> 'qa') as plaza_total,
  (select count(*) from public.questions where status = 'published' and stale_report_count > 0) as stale_reported_total,
  (select coalesce(sum(verified_count), 0) from public.questions) as total_verifications,
  (select max(last_verified_at) from public.questions where verified_count > 0) as latest_human_verified_at,
  (select count(*) from public.schools where is_demo = false) as real_school_count;
grant select on public.transparency_summary to anon, authenticated;
