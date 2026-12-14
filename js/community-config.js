/* 社区版配置。
 * supabase：连接真实多人社区，复用老版本同一个 Supabase 项目。
 * 使用前需要在 Supabase 执行 supabase/community-schema.sql，并启用 Anonymous Sign-ins。
 * 不要在公开仓库中填写 service_role key；这里只允许使用可公开的 anon key。
 * demo：无需后端，数据保存在当前浏览器；仅在需要完全离线演示时改回 'demo'。
 */
window.WC_COMMUNITY_MODE = 'supabase';
window.WC_SUPABASE_URL = 'https://lwlbhfjfivczrhfmgwnw.supabase.co';
window.WC_SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx3bGJoZmpmaXZjenJoZm1nd253Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzMDA5MjMsImV4cCI6MjExMTg3NjkyM30.aeA5Yr9PgmIcw74UQEMnfnMqCQrbPJfTwtizLhmKH9c';
/* 在 Supabase SQL Editor 执行完扩展表迁移脚本后，改为 true 即可启用云端同步；
 * false 时仍直连线上 handbook_answers 与社区主表，认证/纠错记录仅保存在本机，零 404 报错。 */
window.WC_ENABLE_V8_TABLES = false;
/* 执行 supabase/migration-v9-query-stats.sql 后改为 true 即可启用云端匿名 7 天提问聚合统计（零问题原文、零 PII） */
window.WC_ENABLE_QUERY_STATS = true;
/* 执行 supabase/migration-v9.2-community-posts.sql 后改为 true 即可启用传承馆与广场跨浏览器/跨设备共享存储 */
window.WC_ENABLE_COMMUNITY_CLOUD = true;
/* 超级管理员权限以 Supabase user_roles 表为准，前端不再内置任何个人邮箱白名单。 */
