-- =====================================================================
-- WisdomCampus · 线上社区清理测试贴与示例种子贴脚本
-- 使用方式：打开 Supabase Dashboard -> SQL Editor -> 粘贴运行
-- 说明：
--   第 1 步先 SELECT 预览即将被删除的行，确认无误后再执行第 2 步 DELETE；
--   本脚本只删除测试贴与 is_demo=true / 「【示例】」演示种子贴，
--   不会影响 handbook_answers、user_roles 或真实同学发帖。
-- =====================================================================

-- 【第 1 步：预览待清理的测试贴与示例种子贴】
select
  id,
  channel,
  post_type,
  school,
  title,
  author_name,
  is_demo,
  created_at
from public.community_posts
where
  is_demo = true
  or title ilike '%评测测试贴%'
  or title ilike '%测试贴请忽略%'
  or title like '【示例】%'
  or author_name ilike '%测试%'
order by created_at desc;

-- 【第 2 步：确认上方列表无误后，执行删除（事务包裹，安全可控）】
begin;

delete from public.community_posts
where
  is_demo = true
  or title ilike '%评测测试贴%'
  or title ilike '%测试贴请忽略%'
  or title like '【示例】%'
  or author_name ilike '%测试%';

-- 查看清理后剩余的真实帖子数量
select channel, count(*) as remaining_posts
from public.community_posts
group by channel
order by channel;

commit;

-- 【可选第 3 步：将内部开发署名「WC 运营者（用户本人）」美化为正式编辑部署名】
update public.community_posts
set author_name = '智识校园编辑部'
where author_name like '%WC 运营者%';

