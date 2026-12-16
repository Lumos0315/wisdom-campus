-- =====================================================================
-- WisdomCampus v8.5 独立零依赖云端迁移 SQL（100% 幂等，可直接粘贴执行）
-- 说明：仅依赖线上已存在的 public.handbook_answers(id)，不要求额外外部表。
-- 执行完成后，将 js/community-config.js 中 WC_ENABLE_V8_TABLES 改为 true，
-- 学长认证、纠错众包、学校大使即可立刻实现跨设备云端同步。
-- =====================================================================

-- 1. #14 学长学姐认证（支持邮箱或设备指纹跨设备防重投票）
create table if not exists public.answer_verifications (
  id uuid primary key default gen_random_uuid(),
  answer_id uuid not null references public.handbook_answers(id) on delete cascade,
  voter_key text not null,
  vote smallint not null check (vote in (-1, 1)),
  cohort text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (answer_id, voter_key)
);

alter table public.answer_verifications enable row level security;
drop policy if exists "av_public_select" on public.answer_verifications;
create policy "av_public_select" on public.answer_verifications for select using (true);
drop policy if exists "av_public_insert" on public.answer_verifications;
create policy "av_public_insert" on public.answer_verifications for insert with check (char_length(trim(voter_key)) >= 4);
drop policy if exists "av_public_update" on public.answer_verifications;
create policy "av_public_update" on public.answer_verifications for update using (true) with check (vote in (-1, 1));

-- 2. #15 答案纠错众包队列
create table if not exists public.corrections (
  id uuid primary key default gen_random_uuid(),
  answer_id uuid references public.handbook_answers(id) on delete set null,
  school text not null default '',
  question_no integer,
  question_title text not null default '',
  author_name text not null default '在校同学',
  reason text not null check (char_length(trim(reason)) >= 4),
  suggested_answer text not null check (char_length(trim(suggested_answer)) >= 4),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);

alter table public.corrections enable row level security;
drop policy if exists "corr_public_select" on public.corrections;
create policy "corr_public_select" on public.corrections for select using (true);
drop policy if exists "corr_public_insert" on public.corrections;
create policy "corr_public_insert" on public.corrections for insert with check (true);

-- 3. #17 学校大使认领表（独立于 schools 表，按 school_name 精准关联）
create table if not exists public.school_ambassadors (
  id uuid primary key default gen_random_uuid(),
  school_name text not null,
  voter_key text not null,
  display_name text not null,
  focus_area text not null default '校园信息核验',
  verified_count integer not null default 0,
  created_at timestamptz not null default now(),
  unique (school_name, voter_key)
);

alter table public.school_ambassadors enable row level security;
drop policy if exists "amb_public_select" on public.school_ambassadors;
create policy "amb_public_select" on public.school_ambassadors for select using (true);
drop policy if exists "amb_public_insert" on public.school_ambassadors;
create policy "amb_public_insert" on public.school_ambassadors for insert with check (char_length(trim(school_name)) >= 2);
drop policy if exists "amb_public_update" on public.school_ambassadors;
create policy "amb_public_update" on public.school_ambassadors for update using (true);

-- 4. #7 来源可信度评分表
create table if not exists public.source_trust_scores (
  source_domain text primary key,
  score smallint not null check (score between 0 and 100),
  reason text not null default ''
);

alter table public.source_trust_scores enable row level security;
drop policy if exists "sts_public_select" on public.source_trust_scores;
create policy "sts_public_select" on public.source_trust_scores for select using (true);

insert into public.source_trust_scores (source_domain, score, reason) values
  ('moe.gov.cn', 98, '教育部官方网站'),
  ('chsi.com.cn', 98, '学信网官方平台'),
  ('neea.edu.cn', 97, '中国教育考试网'),
  ('mp.weixin.qq.com', 80, '高校/学院微信公众号'),
  ('zhihu.com', 52, '知乎校园经验讨论'),
  ('tieba.baidu.com', 40, '贴吧匿名讨论')
on conflict (source_domain) do update set score = excluded.score, reason = excluded.reason;

-- 5. 显式授予 anon / authenticated 访问权限（RLS 策略继续生效）
grant usage on schema public to anon, authenticated;
grant select, insert, update on public.answer_verifications to anon, authenticated;
grant select, insert, update on public.corrections to anon, authenticated;
grant select, insert, update on public.school_ambassadors to anon, authenticated;
grant select on public.source_trust_scores to anon, authenticated;
notify pgrst, 'reload schema';
