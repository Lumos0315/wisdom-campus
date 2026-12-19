-- =====================================================================
-- WisdomCampus v9.4 · 社区安全加固（第二步：部署新前端后执行）
-- 收回 anon / authenticated 对 community_posts 原表的读取权限，仅保留发帖 INSERT；
-- 列表改读 community_posts_public 视图（不含 owner_key），删帖走 delete_own_post RPC。
-- =====================================================================

revoke all on public.community_posts from anon, authenticated;
grant insert on public.community_posts to anon, authenticated;

notify pgrst, 'reload schema';
