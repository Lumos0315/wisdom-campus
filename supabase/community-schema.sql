-- WisdomCampus 社区版 Supabase 迁移
-- 执行前请在 Authentication -> Providers -> Anonymous Sign-ins 中启用匿名登录。
-- 只使用 anon public key；不要在任何前端文件填写 service_role key。

create table if not exists public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  short_name text,
  city text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '校园用户',
  reputation integer not null default 0,
  role text not null default 'member' check (role in ('member', 'moderator', 'admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid references public.schools(id) on delete set null,
  author_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null default '校园用户',
  title text not null check (char_length(title) between 5 and 120),
  body text not null check (char_length(body) between 10 and 4000),
  track text not null check (track in ('study', 'life', '公益')),
  tags text[] not null default '{}',
  status text not null default 'published' check (status in ('draft', 'pending', 'published', 'hidden', 'withdrawn')),
  accepted_answer_id uuid,
  view_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.answers (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null default '校园用户',
  summary text not null check (char_length(summary) between 10 and 1000),
  steps text[] not null default '{}',
  evidence text not null default '',
  status text not null default 'published' check (status in ('pending', 'published', 'hidden', 'withdrawn')),
  useful_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.votes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('question', 'answer')),
  target_id uuid not null,
  created_at timestamptz not null default now(),
  unique (user_id, target_type, target_id)
);

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('question', 'answer')),
  target_id uuid not null,
  reason text not null default '内容需要审核',
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  created_at timestamptz not null default now()
);

create table if not exists public.moderation_actions (
  id uuid primary key default gen_random_uuid(),
  moderator_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('question', 'answer')),
  target_id uuid not null,
  action text not null check (action in ('hide', 'restore', 'dismiss')),
  reason text not null default '',
  created_at timestamptz not null default now()
);

create unique index if not exists schools_name_key on public.schools (name);
create index if not exists questions_school_status_idx on public.questions (school_id, status, created_at desc);
create index if not exists questions_track_status_idx on public.questions (track, status, created_at desc);
create index if not exists answers_question_status_idx on public.answers (question_id, status, useful_count desc);
create index if not exists reports_status_idx on public.reports (status, created_at desc);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('moderator', 'admin'));
$$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', '校园用户'))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists questions_touch_updated_at on public.questions;
create trigger questions_touch_updated_at before update on public.questions for each row execute procedure public.touch_updated_at();
drop trigger if exists answers_touch_updated_at on public.answers;
create trigger answers_touch_updated_at before update on public.answers for each row execute procedure public.touch_updated_at();

create or replace function public.protect_profile_privileges()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() and (new.id is distinct from old.id or new.role is distinct from old.role or new.reputation is distinct from old.reputation) then
    raise exception 'profile role and reputation are admin-managed';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_protect_privileges on public.profiles;
create trigger profiles_protect_privileges before update on public.profiles for each row execute procedure public.protect_profile_privileges();

create or replace function public.enforce_question_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  new.author_id := auth.uid();
  if not public.is_admin() then
    new.status := 'published';
    new.accepted_answer_id := null;
    new.view_count := 0;
  end if;
  return new;
end;
$$;
drop trigger if exists questions_enforce_insert on public.questions;
create trigger questions_enforce_insert before insert on public.questions for each row execute procedure public.enforce_question_insert();

create or replace function public.enforce_answer_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  new.author_id := auth.uid();
  if not public.is_admin() then
    new.status := 'published';
    new.useful_count := 0;
  end if;
  return new;
end;
$$;
drop trigger if exists answers_enforce_insert on public.answers;
create trigger answers_enforce_insert before insert on public.answers for each row execute procedure public.enforce_answer_insert();

create or replace function public.enforce_report_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  new.reporter_id := auth.uid();
  new.status := 'open';
  return new;
end;
$$;
drop trigger if exists reports_enforce_insert on public.reports;
create trigger reports_enforce_insert before insert on public.reports for each row execute procedure public.enforce_report_insert();

create or replace function public.accept_answer(p_question_id uuid, p_answer_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare q public.questions%rowtype;
begin
  select * into q from public.questions where id = p_question_id;
  if not found or q.author_id <> auth.uid() then raise exception 'only question author can accept'; end if;
  if not exists (select 1 from public.answers where id = p_answer_id and question_id = p_question_id and status = 'published') then raise exception 'answer not found'; end if;
  update public.questions set accepted_answer_id = p_answer_id where id = p_question_id;
end;
$$;

create or replace function public.toggle_vote(p_target_type text, p_target_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare voted boolean; count_value integer;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if p_target_type not in ('question', 'answer') then raise exception 'invalid target'; end if;
  if p_target_type = 'answer' and not exists (select 1 from public.answers where id = p_target_id and status = 'published') then raise exception 'answer not found'; end if;
  if p_target_type = 'question' and not exists (select 1 from public.questions where id = p_target_id and status = 'published') then raise exception 'question not found'; end if;
  delete from public.votes where user_id = auth.uid() and target_type = p_target_type and target_id = p_target_id;
  if found then voted := false; else
    insert into public.votes (user_id, target_type, target_id) values (auth.uid(), p_target_type, p_target_id);
    voted := true;
  end if;
  if p_target_type = 'answer' then
    update public.answers set useful_count = (select count(*) from public.votes where target_type = 'answer' and target_id = p_target_id) where id = p_target_id returning useful_count into count_value;
  else
    select count(*) into count_value from public.votes where target_type = 'question' and target_id = p_target_id;
  end if;
  return json_build_object('voted', voted, 'useful_count', count_value);
end;
$$;

create or replace function public.withdraw_question(p_question_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare changed uuid;
begin
  update public.questions set status = 'withdrawn' where id = p_question_id and author_id = auth.uid() and status = 'published' returning id into changed;
  if changed is null then raise exception 'question not found or not owned'; end if;
end;
$$;

create or replace function public.withdraw_answer(p_answer_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare changed uuid;
begin
  update public.answers set status = 'withdrawn' where id = p_answer_id and author_id = auth.uid() and status = 'published' returning id into changed;
  if changed is null then raise exception 'answer not found or not owned'; end if;
end;
$$;

create or replace function public.moderate_content(p_target_type text, p_target_id uuid, p_action text, p_reason text default '')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'moderator required'; end if;
  if p_action not in ('hide', 'restore', 'dismiss') then raise exception 'invalid action'; end if;
  if p_target_type = 'question' then
    update public.questions set status = case when p_action = 'hide' then 'hidden' else 'published' end where id = p_target_id;
  elsif p_target_type = 'answer' then
    update public.answers set status = case when p_action = 'hide' then 'hidden' else 'published' end where id = p_target_id;
  else
    raise exception 'invalid target';
  end if;
  update public.reports set status = case when p_action = 'dismiss' then 'dismissed' else 'resolved' end where target_type = p_target_type and target_id = p_target_id and status = 'open';
  insert into public.moderation_actions (moderator_id, target_type, target_id, action, reason) values (auth.uid(), p_target_type, p_target_id, p_action, left(coalesce(p_reason, ''), 500));
end;
$$;

create or replace function public.increment_question_view(p_question_id uuid)
returns void language sql security definer set search_path = public as $$
  update public.questions set view_count = view_count + 1 where id = p_question_id and status = 'published';
$$;

alter table public.schools enable row level security;
alter table public.profiles enable row level security;
alter table public.questions enable row level security;
alter table public.answers enable row level security;
alter table public.votes enable row level security;
alter table public.reports enable row level security;
alter table public.moderation_actions enable row level security;

drop policy if exists schools_read on public.schools;
create policy schools_read on public.schools for select using (true);
drop policy if exists schools_admin_write on public.schools;
create policy schools_admin_write on public.schools for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select using (true);
drop policy if exists profiles_insert_self on public.profiles;
create policy profiles_insert_self on public.profiles for insert to authenticated with check (id = auth.uid());
drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles for update to authenticated using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());

drop policy if exists questions_read on public.questions;
create policy questions_read on public.questions for select using (status = 'published' or author_id = auth.uid() or public.is_admin());
drop policy if exists questions_insert on public.questions;
create policy questions_insert on public.questions for insert to authenticated with check (author_id = auth.uid());
drop policy if exists questions_update on public.questions;
create policy questions_update on public.questions for update to authenticated using (author_id = auth.uid() or public.is_admin()) with check (author_id = auth.uid() or public.is_admin());

drop policy if exists answers_read on public.answers;
create policy answers_read on public.answers for select using (status = 'published' or author_id = auth.uid() or public.is_admin());
drop policy if exists answers_insert on public.answers;
create policy answers_insert on public.answers for insert to authenticated with check (author_id = auth.uid());
drop policy if exists answers_update on public.answers;
create policy answers_update on public.answers for update to authenticated using (author_id = auth.uid() or public.is_admin()) with check (author_id = auth.uid() or public.is_admin());

drop policy if exists votes_read_own on public.votes;
create policy votes_read_own on public.votes for select to authenticated using (user_id = auth.uid());
drop policy if exists votes_insert_own on public.votes;
create policy votes_insert_own on public.votes for insert to authenticated with check (user_id = auth.uid());
drop policy if exists votes_delete_own on public.votes;
create policy votes_delete_own on public.votes for delete to authenticated using (user_id = auth.uid());

drop policy if exists reports_insert on public.reports;
create policy reports_insert on public.reports for insert to authenticated with check (reporter_id = auth.uid());
drop policy if exists reports_read on public.reports;
create policy reports_read on public.reports for select to authenticated using (reporter_id = auth.uid() or public.is_admin());
drop policy if exists reports_update on public.reports;
create policy reports_update on public.reports for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists moderation_read on public.moderation_actions;
create policy moderation_read on public.moderation_actions for select to authenticated using (public.is_admin());
drop policy if exists moderation_insert on public.moderation_actions;
create policy moderation_insert on public.moderation_actions for insert to authenticated with check (public.is_admin());

grant usage on schema public to anon, authenticated;
grant select on public.schools, public.profiles, public.questions, public.answers to anon, authenticated;
revoke insert, update, delete on public.questions, public.answers from authenticated;
revoke insert, update, delete on public.votes from authenticated;
revoke update on public.profiles from authenticated;
revoke insert on public.moderation_actions from authenticated;
grant insert on public.questions, public.answers, public.reports to authenticated;
grant select on public.reports to authenticated;
grant update on public.reports to authenticated;
grant select on public.votes, public.moderation_actions to authenticated;
grant update (display_name) on public.profiles to authenticated;
revoke all on function public.accept_answer(uuid, uuid) from public, anon;
revoke all on function public.toggle_vote(text, uuid) from public, anon;
revoke all on function public.withdraw_question(uuid) from public, anon;
revoke all on function public.withdraw_answer(uuid) from public, anon;
revoke all on function public.moderate_content(text, uuid, text, text) from public, anon;
grant execute on function public.accept_answer(uuid, uuid) to authenticated;
grant execute on function public.toggle_vote(text, uuid) to authenticated;
grant execute on function public.withdraw_question(uuid) to authenticated;
grant execute on function public.withdraw_answer(uuid) to authenticated;
grant execute on function public.moderate_content(text, uuid, text, text) to authenticated;

insert into public.schools (name, short_name, city, is_demo) values
  ('示例大学', '示例大', '演示市', true),
  ('南城大学', '南城大', '演示市', true),
  ('北岭学院', '北岭', '演示市', true),
  ('东海理工大学', '东海理工', '演示市', true),
  ('西川师范学院', '西川师院', '演示市', true),
  ('星海职业技术学院', '星海职院', '演示市', true)
on conflict do nothing;
