-- =====================================================================
-- WisdomCampus v9.2.0 · 社区共享帖子表（传承馆 + 广场 + 求助互助闭环）
-- 安全幂等：可直接在 Supabase SQL Editor 执行；不破坏存量数据。
-- 执行完成后，将 js/community-config.js 中的 WC_ENABLE_COMMUNITY_CLOUD 改为 true，
-- 即可实现论坛传承馆与广场求助帖跨浏览器、跨设备实时可见。
-- =====================================================================

create table if not exists public.community_posts (
  id uuid primary key default gen_random_uuid(),
  channel text not null check (channel in ('forum', 'plaza')),
  post_type text not null default 'guide' check (post_type in ('guide', 'help', 'trade', 'team', 'chitchat')),
  school text not null default '全国高校通用',
  title text not null check (char_length(trim(title)) >= 5 and char_length(title) <= 120),
  body text not null check (char_length(trim(body)) >= 6 and char_length(body) <= 4000),
  author_name text not null default '匿名同学',
  source_note text not null default '',
  year_label text not null default '2026',
  is_demo boolean not null default false,
  verified_count integer not null default 0,
  likes integer not null default 0,
  reply_count integer not null default 0,
  replies jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_community_posts_channel_created
  on public.community_posts (channel, created_at desc);

create index if not exists idx_community_posts_school
  on public.community_posts (school);

alter table public.community_posts enable row level security;

drop policy if exists "cp_public_select" on public.community_posts;
create policy "cp_public_select"
  on public.community_posts for select
  using (true);

drop policy if exists "cp_public_insert" on public.community_posts;
create policy "cp_public_insert"
  on public.community_posts for insert
  with check (
    char_length(trim(title)) >= 5
    and char_length(trim(body)) >= 6
    and is_demo = false
  );

-- 安全的求助回复 RPC（避免向匿名角色开放全表 UPDATE）
create or replace function public.add_community_reply(
  p_post_id uuid,
  p_author text default '匿名同学',
  p_body text default ''
)
returns table(reply_count integer, replies jsonb)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean_body text := left(trim(coalesce(p_body, '')), 1200);
  v_clean_author text := left(coalesce(nullif(trim(p_author), ''), '匿名同学'), 24);
  v_entry jsonb;
begin
  if char_length(v_clean_body) < 4 then
    raise exception '回复内容至少需要 4 个字';
  end if;

  v_entry := jsonb_build_object(
    'id', 'rep-' || substr(gen_random_uuid()::text, 1, 8),
    'author', v_clean_author,
    'body', v_clean_body,
    'date', to_char(now() at time zone 'Asia/Shanghai', 'YYYY-MM-DD HH24:MI')
  );

  update public.community_posts
  set replies = coalesce(community_posts.replies, '[]'::jsonb) || jsonb_build_array(v_entry),
      reply_count = coalesce(community_posts.reply_count, 0) + 1
  where id = p_post_id
  returning community_posts.reply_count, community_posts.replies
  into reply_count, replies;

  return next;
end;
$$;
grant execute on function public.add_community_reply(uuid, text, text) to anon, authenticated;

-- 安全的赞同/核验计数 RPC
create or replace function public.bump_community_counter(
  p_post_id uuid,
  p_field text default 'likes'
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_next integer := 0;
begin
  if p_field = 'verified' then
    update public.community_posts
    set verified_count = coalesce(verified_count, 0) + 1
    where id = p_post_id
    returning verified_count into v_next;
  else
    update public.community_posts
    set likes = coalesce(likes, 0) + 1
    where id = p_post_id
    returning likes into v_next;
  end if;
  return coalesce(v_next, 0);
end;
$$;
grant execute on function public.bump_community_counter(uuid, text) to anon, authenticated;

-- =====================================================================
-- 可选：幂等写入带明确「示例种子」标注（is_demo = true）的 10 条参考样例
-- 前端渲染时会对 is_demo = true 显式标注「示例种子 · 演示样本」，绝不冒充真实发帖。
-- =====================================================================
insert into public.community_posts (
  id, channel, post_type, school, title, body, author_name, source_note, year_label, is_demo, verified_count, likes, reply_count
) values
  (
    '10000000-0000-4000-8000-000000000001', 'forum', 'guide', '华南农业大学',
    '【示例】华农紫荆e站打印中英文成绩单与盖章流程备忘',
    E'1. 可先在紫荆e站综合服务大厅或行政楼一楼自助打印终端刷校园卡/身份证打印。\n2. 涉及学籍核验或跨院系盖章时，建议避开午休时段并提前核对本科生院学籍科最新窗口时间。\n边界：以华南农业大学本科生院官网最新通知为准。',
    '示例种子整理', '整理自华南农业大学教务处公开办事问答（2025）', '2025', true, 0, 0, 0
  ),
  (
    '10000000-0000-4000-8000-000000000002', 'forum', 'guide', '清华大学',
    '【示例】清华图书馆分馆座位预约与老馆入座实操提示',
    E'1. 西馆、北馆、文科馆等由座位管理系统管理，需提前线上预约或在一层选位机刷卡。\n2. 老馆座位免预约，但考试周早高峰建议提前到馆；暂离请按规定刷卡以免释放座位。\n边界：以清华大学图书馆 2026 读者手册最新公告为准。',
    '示例种子整理', '整理自清华大学图书馆官网公开规则（2026）', '2026', true, 0, 0, 0
  ),
  (
    '10000000-0000-4000-8000-000000000003', 'forum', 'guide', '浙江大学',
    '【示例】浙大本科转专业前需要核对的三个关键时间节点',
    E'1. 先在教务网核对当年转专业实施细则与各学院接收计划、考核方式。\n2. 确认自己已修学分与先修课程要求，避免遗漏大一必修课先修条件。\n3. 在教务系统截止前提交志愿并保留截图凭证。\n边界：各学院每年接收名额及面试口径以本科生院当学年通知为准。',
    '示例种子整理', '整理自浙江大学本科生院公开办法（2025）', '2025', true, 0, 0, 0
  ),
  (
    '10000000-0000-4000-8000-000000000004', 'forum', 'guide', '湖南文理学院',
    '【示例】四六级报名前照片核对与缴费防漏检清单',
    E'1. 报名前务必登录全国大学英语四、六级考试报名网核对学籍照片与院系信息。\n2. 提交科目后须在 24 小时内完成线上缴费，超时系统会自动释放考位。\n边界：具体开放批次与资格限制以教务处当次报名通知为准。',
    '示例种子整理', '整理自全国四六级报名网与教务处公开通知（2026）', '2026', true, 0, 0, 0
  ),
  (
    '10000000-0000-4000-8000-000000000005', 'forum', 'help', '西藏大学',
    '【示例求助】西藏大学宿舍管理规定对个人小型电器与宠物是否有补充细则？',
    E'已核查学校：西藏大学\n已核查议题：宿舍宠物与日常管理细则\n站内公开条款库暂未收录官方页面，想向本校在读同学求助宿管最新书面要求或官方公告链接。',
    '示例种子整理', '演示拒答求助闭环样例（2026）', '2026', true, 0, 0, 0
  ),
  (
    '20000000-0000-4000-8000-000000000001', 'plaza', 'help', '华南农业大学',
    '【示例求助】华农启林区附近晚间自助打印点最新营业时间确认',
    '期末论文需要装订，想向启林区同学确认目前哪个自助打印点 22:00 后仍可使用，欢迎补充实测地点。',
    '示例种子整理', '广场求助示例（2026）', '2026', true, 0, 0, 0
  ),
  (
    '20000000-0000-4000-8000-000000000002', 'plaza', 'trade', '清华大学',
    '【示例闲置】线性代数与概率论旧教材及笔记免费流转给低年级同学',
    '已修完相关基础课，教材无大面积污损，可在校内公共教学楼自习区当面交接（请勿公开个人手机号）。',
    '示例种子整理', '广场闲置流转示例（2026）', '2026', true, 0, 0, 0
  ),
  (
    '20000000-0000-4000-8000-000000000003', 'plaza', 'team', '浙江大学',
    '【示例组队】全国大学生数学建模竞赛找 1 位负责论文排版与可视化队友',
    '已有建模与编程两位同学，希望找熟悉 LaTeX/图表可视化的同学一起每周做两次真题模拟训练。',
    '示例种子整理', '广场组队约伴示例（2026）', '2026', true, 0, 0, 0
  ),
  (
    '20000000-0000-4000-8000-000000000004', 'plaza', 'chitchat', '湖南文理学院',
    '【示例情报】图书馆期末周延长开放提醒与插座区域建议',
    '期末周前两周自习位偏紧张，建议提前通过校图书馆官方通道核对开闭馆与座位规则，避免跑空。',
    '示例种子整理', '广场校园情报示例（2026）', '2026', true, 0, 0, 0
  ),
  (
    '20000000-0000-4000-8000-000000000005', 'plaza', 'help', '全国高校通用',
    '【示例求助】跨校保研夏令营成绩单英文模板去哪里核对？',
    '不同院校教务系统出具的中英文成绩单模板略有差异，欢迎已申请过夏令营的同学分享盖章与扫描注意事项。',
    '示例种子整理', '广场通用求助示例（2026）', '2026', true, 0, 0, 0
  )
on conflict (id) do nothing;

-- =====================================================================
-- 幂等数据清洗：修复历史执行时因 standard_conforming_strings=on 误存的字面 \n
-- =====================================================================
update public.community_posts
set body = replace(replace(body, E'\\r\\n', chr(10)), E'\\n', chr(10))
where strpos(body, E'\\n') > 0 or strpos(body, E'\\r\\n') > 0;
