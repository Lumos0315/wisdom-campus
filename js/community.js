/* WisdomCampus 社区数据层：本地演示存储 + 可选 Supabase 多人存储。 */
(function (root, factory) {
  const api = factory(root.WCCore);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.WCCommunity = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (C) {
  'use strict';
  const G = typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : {});
  const STORAGE_KEY = 'wisdom-campus-community-v1';
  const SESSION_KEY = 'wc-community-session';
  const LOCAL_USER_ID = 'local-user';
  const TRACKS = ['study', 'life', '公益'];
  /* 身份与声望：提问方永远匿名，只有解答方在累计点赞/采纳后建立等级。
     等级只用于展示，不代表学籍认证——认证留作后续赛季扩展。 */
  /* 等级外观：theme 字段被 js/shell.js 用来拼 .lv-badge.lv-xxx 类名（定义在 css/app.css 里），纯 CSS 实现头像环配色/光晕，
     不依赖任何图片素材——换皮肤只是切换 class，不产生美术工时。 */
  /* （注：曾经计划用 css/community.css 的 .level-theme-xxx，该文件连同整套未接入的旧界面已作为死代码删除，实际样式类名以上方为准。） */
  const LEVELS = [
    { min: 0, name: '新人同学', icon: 'L1', theme: 'sprout' },
    { min: 10, name: '热心同学', icon: 'L2', theme: 'leaf' },
    { min: 30, name: '校园答主', icon: 'L3', theme: 'star' },
    { min: 80, name: '资深答主', icon: 'L4', theme: 'medal' },
    { min: 200, name: '校园智囊', icon: 'L5', theme: 'crown' }
  ];
  function levelFor(reputation) {
    const score = Math.max(0, Number(reputation) || 0);
    let current = LEVELS[0];
    let index = 0;
    for (let i = 0; i < LEVELS.length; i++) { if (score >= LEVELS[i].min) { current = LEVELS[i]; index = i; } }
    return { ...current, reputation: score, index, nextLevel: LEVELS[index + 1] || null };
  }
  const TRACK_WEIGHT = { study: 3, life: 2, '公益': 2 };
  const trackWeight = track => TRACK_WEIGHT[track] || 2;
  /* 演示种子的固定声望：单人 demo 没有第二个真实用户来点赞/采纳，如果不预置分数，
     五级头像环在演示和截图里永远只会出现🌱新人同学。这里按种子作者 id 固定分数，
     真实登录用户仍然只读 profiles.reputation，不会受影响。 */
  const SEED_REPUTATION = {
    'seed-user-1': 235,
    'seed-user-2': 96,
    'seed-user-3': 38,
    'seed-user-4': 16,
    'seed-user-5': 8,
    'seed-user-6': 0,
    'seed-user-7': 12,
    'seed-user-8': 64,
    'seed-user-9': 21,
    'seed-user-10': 0
  };
  const POST_KINDS = ['trade', 'team', 'chitchat'];
  const POST_KIND_LABEL = { trade: '闲置交易', team: '组队邀约', chitchat: '闲聊广场' };
  // 发帖封面：不接对象存储，直接把压缩后的小图存成 data URL 字符串，上限按 base64 字符数估算
  // （约对应压缩后 ~220KB 的图片），既够放一张清晰的方图封面，又不会把一行记录撑得过大。
  const MAX_COVER_CHARS = 300000;
  const MAX_MEDIA_COUNT = 3;
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const STORAGE_URL_RE = /^https:\/\/[a-z0-9.-]+\/storage\/v1\/object\/public\/campus-media\/[\w./-]+$/i;
  function isAllowedImageUrl(s) {
    return /^data:image\/(jpeg|png|webp);base64,/.test(s) || STORAGE_URL_RE.test(s);
  }
  function validateCover(input) {
    if (!input) return null;
    const s = String(input);
    if (!isAllowedImageUrl(s)) throw new Error('封面图片格式不支持，请用 JPG/PNG/WebP。');
    if (s.startsWith('data:') && s.length > MAX_COVER_CHARS) throw new Error('封面图片太大，请换一张或裁小一点。');
    return s;
  }
  function validateMediaUrls(input) {
    if (!input) return [];
    const arr = Array.isArray(input) ? input : [input];
    const clean = [];
    for (const item of arr.filter(Boolean).slice(0, MAX_MEDIA_COUNT)) {
      const s = String(item);
      if (!isAllowedImageUrl(s)) throw new Error('附图格式不支持，请上传 JPG/PNG/WebP 图片。');
      if (s.startsWith('data:') && s.length > MAX_COVER_CHARS) throw new Error('单张附图过大，请压缩后再上传。');
      clean.push(s);
    }
    return clean;
  }
  /* 热度排序：时间衰减 + 互动加权，让新帖子短暂靠前、老帖子权重随时间衰减，类似微博热搜的滚动感。
     hours 越小分数越高；+2 是为了避免刚发布(hours≈0)时分母过小导致分数失真。 */
  function hoursSince(iso) { return Math.max(0, (Date.now() - new Date(iso).getTime()) / 3600000); }
  function hotScore(item) {
    const useful = Number(item.useful_count || 0);
    const answers = Number(item.answer_count || 0);
    const views = Number(item.view_count || 0);
    const raw = useful * 2 + answers * 3 + views * 0.1;
    return raw / Math.pow(hoursSince(item.created_at) + 2, 1.5);
  }
  const clone = value => JSON.parse(JSON.stringify(value));
  const now = () => new Date().toISOString();
  const mask = value => C && C.maskPII ? C.maskPII(value) : String(value || '');
  const safety = value => C && C.detectSafety ? C.detectSafety(value) : null;
  /* 私聊危机兜底：先按全局安全规则判断；只有"我想死你了"这类想念表达、
     在剔除"想死你"后不再触发危机时，才放行，避免把日常聊天误判为危机。
     若同时还有其他危机词（如"我想死你了，我也想自杀"），仍按危机拦截。 */
  function messageCrisis(text) {
    const value = String(text || '');
    const risk = safety(value);
    if (risk !== 'crisis') return risk;
    if (/想死你/.test(value) && safety(value.replace(/想死你/g, '')) !== 'crisis') return null;
    return 'crisis';
  }
  function uid(prefix) {
    const id = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    return `${prefix}-${id}`;
  }
  function seedState() {
    const schools = [
      /* 演示学校（seed 帖子引用，保留） */
      { id: 'school-demo-1', name: '示例大学', short_name: '示例大', city: '演示市', is_demo: true },
      { id: 'school-demo-2', name: '南城大学', short_name: '南城大', city: '演示市', is_demo: true },
      /* 全国主要高校（按地区） */
      { id: 'sch-hnwz', name: '湖南文理学院', short_name: '湖南文理', city: '常德', is_demo: false },
      { id: 'sch-001', name: '清华大学', short_name: '清华', city: '北京', is_demo: false },
      { id: 'sch-002', name: '北京大学', short_name: '北大', city: '北京', is_demo: false },
      { id: 'sch-003', name: '中国人民大学', short_name: '人大', city: '北京', is_demo: false },
      { id: 'sch-004', name: '北京航空航天大学', short_name: '北航', city: '北京', is_demo: false },
      { id: 'sch-005', name: '北京理工大学', short_name: '北理工', city: '北京', is_demo: false },
      { id: 'sch-006', name: '北京师范大学', short_name: '北师大', city: '北京', is_demo: false },
      { id: 'sch-007', name: '中国农业大学', short_name: '中国农大', city: '北京', is_demo: false },
      { id: 'sch-008', name: '中央民族大学', short_name: '中央民大', city: '北京', is_demo: false },
      { id: 'sch-009', name: '北京科技大学', short_name: '北科大', city: '北京', is_demo: false },
      { id: 'sch-010', name: '北京交通大学', short_name: '北交大', city: '北京', is_demo: false },
      { id: 'sch-011', name: '北京邮电大学', short_name: '北邮', city: '北京', is_demo: false },
      { id: 'sch-012', name: '北京外国语大学', short_name: '北外', city: '北京', is_demo: false },
      { id: 'sch-013', name: '中央财经大学', short_name: '央财', city: '北京', is_demo: false },
      { id: 'sch-014', name: '对外经济贸易大学', short_name: '对外经贸', city: '北京', is_demo: false },
      { id: 'sch-015', name: '中国政法大学', short_name: '中国政法', city: '北京', is_demo: false },
      { id: 'sch-016', name: '中国传媒大学', short_name: '中传', city: '北京', is_demo: false },
      { id: 'sch-017', name: '华北电力大学', short_name: '华电', city: '北京', is_demo: false },
      { id: 'sch-018', name: '南开大学', short_name: '南开', city: '天津', is_demo: false },
      { id: 'sch-019', name: '天津大学', short_name: '天大', city: '天津', is_demo: false },
      { id: 'sch-020', name: '太原理工大学', short_name: '太原理工', city: '太原', is_demo: false },
      { id: 'sch-021', name: '内蒙古大学', short_name: '内大', city: '呼和浩特', is_demo: false },
      { id: 'sch-022', name: '大连理工大学', short_name: '大连理工', city: '大连', is_demo: false },
      { id: 'sch-023', name: '东北大学', short_name: '东大', city: '沈阳', is_demo: false },
      { id: 'sch-024', name: '吉林大学', short_name: '吉大', city: '长春', is_demo: false },
      { id: 'sch-025', name: '哈尔滨工业大学', short_name: '哈工大', city: '哈尔滨', is_demo: false },
      { id: 'sch-026', name: '哈尔滨工程大学', short_name: '哈工程', city: '哈尔滨', is_demo: false },
      { id: 'sch-027', name: '东北师范大学', short_name: '东北师大', city: '长春', is_demo: false },
      { id: 'sch-028', name: '复旦大学', short_name: '复旦', city: '上海', is_demo: false },
      { id: 'sch-029', name: '上海交通大学', short_name: '上交', city: '上海', is_demo: false },
      { id: 'sch-030', name: '同济大学', short_name: '同济', city: '上海', is_demo: false },
      { id: 'sch-031', name: '华东师范大学', short_name: '华东师大', city: '上海', is_demo: false },
      { id: 'sch-032', name: '华东理工大学', short_name: '华理', city: '上海', is_demo: false },
      { id: 'sch-033', name: '东华大学', short_name: '东华', city: '上海', is_demo: false },
      { id: 'sch-034', name: '上海财经大学', short_name: '上财', city: '上海', is_demo: false },
      { id: 'sch-035', name: '上海外国语大学', short_name: '上外', city: '上海', is_demo: false },
      { id: 'sch-036', name: '上海大学', short_name: '上大', city: '上海', is_demo: false },
      { id: 'sch-037', name: '南京大学', short_name: '南大', city: '南京', is_demo: false },
      { id: 'sch-038', name: '东南大学', short_name: '东南', city: '南京', is_demo: false },
      { id: 'sch-039', name: '南京航空航天大学', short_name: '南航', city: '南京', is_demo: false },
      { id: 'sch-040', name: '南京理工大学', short_name: '南理工', city: '南京', is_demo: false },
      { id: 'sch-041', name: '河海大学', short_name: '河海', city: '南京', is_demo: false },
      { id: 'sch-042', name: '南京农业大学', short_name: '南农', city: '南京', is_demo: false },
      { id: 'sch-043', name: '南京师范大学', short_name: '南师大', city: '南京', is_demo: false },
      { id: 'sch-044', name: '苏州大学', short_name: '苏大', city: '苏州', is_demo: false },
      { id: 'sch-045', name: '江南大学', short_name: '江南大', city: '无锡', is_demo: false },
      { id: 'sch-046', name: '中国矿业大学', short_name: '矿大', city: '徐州', is_demo: false },
      { id: 'sch-047', name: '浙江大学', short_name: '浙大', city: '杭州', is_demo: false },
      { id: 'sch-048', name: '中国科学技术大学', short_name: '中科大', city: '合肥', is_demo: false },
      { id: 'sch-049', name: '合肥工业大学', short_name: '合工大', city: '合肥', is_demo: false },
      { id: 'sch-050', name: '安徽大学', short_name: '安大', city: '合肥', is_demo: false },
      { id: 'sch-051', name: '厦门大学', short_name: '厦大', city: '厦门', is_demo: false },
      { id: 'sch-052', name: '福州大学', short_name: '福大', city: '福州', is_demo: false },
      { id: 'sch-053', name: '南昌大学', short_name: '昌大', city: '南昌', is_demo: false },
      { id: 'sch-054', name: '山东大学', short_name: '山大', city: '济南', is_demo: false },
      { id: 'sch-055', name: '中国海洋大学', short_name: '中国海大', city: '青岛', is_demo: false },
      { id: 'sch-056', name: '中国石油大学（华东）', short_name: '石大', city: '青岛', is_demo: false },
      { id: 'sch-057', name: '郑州大学', short_name: '郑大', city: '郑州', is_demo: false },
      { id: 'sch-058', name: '河南大学', short_name: '河大', city: '开封', is_demo: false },
      { id: 'sch-059', name: '武汉大学', short_name: '武大', city: '武汉', is_demo: false },
      { id: 'sch-060', name: '华中科技大学', short_name: '华科', city: '武汉', is_demo: false },
      { id: 'sch-061', name: '武汉理工大学', short_name: '武汉理工', city: '武汉', is_demo: false },
      { id: 'sch-062', name: '华中农业大学', short_name: '华中农大', city: '武汉', is_demo: false },
      { id: 'sch-063', name: '华中师范大学', short_name: '华中师大', city: '武汉', is_demo: false },
      { id: 'sch-064', name: '中南财经政法大学', short_name: '中南财大', city: '武汉', is_demo: false },
      { id: 'sch-065', name: '中国地质大学（武汉）', short_name: '地大', city: '武汉', is_demo: false },
      { id: 'sch-066', name: '中南大学', short_name: '中南', city: '长沙', is_demo: false },
      { id: 'sch-067', name: '湖南大学', short_name: '湖大', city: '长沙', is_demo: false },
      { id: 'sch-068', name: '湖南师范大学', short_name: '湖南师大', city: '长沙', is_demo: false },
      { id: 'sch-069', name: '湘潭大学', short_name: '湘大', city: '湘潭', is_demo: false },
      { id: 'sch-070', name: '长沙理工大学', short_name: '长沙理工', city: '长沙', is_demo: false },
      { id: 'sch-071', name: '湖南农业大学', short_name: '湖南农大', city: '长沙', is_demo: false },
      { id: 'sch-072', name: '中南林业科技大学', short_name: '中南林', city: '长沙', is_demo: false },
      { id: 'sch-073', name: '中山大学', short_name: '中大', city: '广州', is_demo: false },
      { id: 'sch-074', name: '华南理工大学', short_name: '华工', city: '广州', is_demo: false },
      { id: 'sch-075', name: '暨南大学', short_name: '暨大', city: '广州', is_demo: false },
      { id: 'sch-076', name: '华南师范大学', short_name: '华南师大', city: '广州', is_demo: false },
      { id: 'sch-077', name: '深圳大学', short_name: '深大', city: '深圳', is_demo: false },
      { id: 'sch-078', name: '南方科技大学', short_name: '南科大', city: '深圳', is_demo: false },
      { id: 'sch-079', name: '广州大学', short_name: '广大', city: '广州', is_demo: false },
      { id: 'sch-080', name: '广西大学', short_name: '西大', city: '南宁', is_demo: false },
      { id: 'sch-081', name: '海南大学', short_name: '海大', city: '海口', is_demo: false },
      { id: 'sch-082', name: '重庆大学', short_name: '重大', city: '重庆', is_demo: false },
      { id: 'sch-083', name: '西南大学', short_name: '西南大', city: '重庆', is_demo: false },
      { id: 'sch-084', name: '四川大学', short_name: '川大', city: '成都', is_demo: false },
      { id: 'sch-085', name: '电子科技大学', short_name: '电子科大', city: '成都', is_demo: false },
      { id: 'sch-086', name: '西南交通大学', short_name: '西南交大', city: '成都', is_demo: false },
      { id: 'sch-087', name: '西南财经大学', short_name: '西南财大', city: '成都', is_demo: false },
      { id: 'sch-088', name: '贵州大学', short_name: '贵大', city: '贵阳', is_demo: false },
      { id: 'sch-089', name: '云南大学', short_name: '云大', city: '昆明', is_demo: false },
      { id: 'sch-090', name: '昆明理工大学', short_name: '昆工', city: '昆明', is_demo: false },
      { id: 'sch-091', name: '西藏大学', short_name: '藏大', city: '拉萨', is_demo: false },
      { id: 'sch-092', name: '西北工业大学', short_name: '西工大', city: '西安', is_demo: false },
      { id: 'sch-093', name: '西安交通大学', short_name: '西交', city: '西安', is_demo: false },
      { id: 'sch-094', name: '西安电子科技大学', short_name: '西电', city: '西安', is_demo: false },
      { id: 'sch-095', name: '长安大学', short_name: '长大', city: '西安', is_demo: false },
      { id: 'sch-096', name: '西北农林科技大学', short_name: '西农', city: '咸阳', is_demo: false },
      { id: 'sch-097', name: '陕西师范大学', short_name: '陕师大', city: '西安', is_demo: false },
      { id: 'sch-098', name: '西北大学', short_name: '西大', city: '西安', is_demo: false },
      { id: 'sch-099', name: '兰州大学', short_name: '兰大', city: '兰州', is_demo: false },
      { id: 'sch-100', name: '青海大学', short_name: '青大', city: '西宁', is_demo: false },
      { id: 'sch-101', name: '宁夏大学', short_name: '宁大', city: '银川', is_demo: false },
      { id: 'sch-102', name: '新疆大学', short_name: '新大', city: '乌鲁木齐', is_demo: false },
      { id: 'sch-103', name: '石河子大学', short_name: '石大', city: '石河子', is_demo: false },
      { id: 'sch-104', name: '燕山大学', short_name: '燕大', city: '秦皇岛', is_demo: false },
      { id: 'sch-105', name: '河北工业大学', short_name: '河工大', city: '天津', is_demo: false },
      { id: 'sch-106', name: '山西大学', short_name: '山大', city: '太原', is_demo: false },
      { id: 'sch-107', name: '辽宁大学', short_name: '辽大', city: '沈阳', is_demo: false },
      { id: 'sch-108', name: '大连海事大学', short_name: '海大', city: '大连', is_demo: false },
      { id: 'sch-109', name: '延边大学', short_name: '延大', city: '延吉', is_demo: false },
      { id: 'sch-110', name: '东北林业大学', short_name: '东北林', city: '哈尔滨', is_demo: false },
      { id: 'sch-111', name: '东北农业大学', short_name: '东北农大', city: '哈尔滨', is_demo: false },
      { id: 'sch-112', name: '上海理工大学', short_name: '上理工', city: '上海', is_demo: false },
      { id: 'sch-113', name: '华东政法大学', short_name: '华政', city: '上海', is_demo: false },
      { id: 'sch-114', name: '南京邮电大学', short_name: '南邮', city: '南京', is_demo: false },
      { id: 'sch-115', name: '杭州电子科技大学', short_name: '杭电', city: '杭州', is_demo: false },
      { id: 'sch-116', name: '浙江工业大学', short_name: '浙工大', city: '杭州', is_demo: false },
      { id: 'sch-117', name: '江西财经大学', short_name: '江财', city: '南昌', is_demo: false },
      { id: 'sch-118', name: '山东师范大学', short_name: '山师', city: '济南', is_demo: false },
      { id: 'sch-119', name: '河南师范大学', short_name: '河师大', city: '新乡', is_demo: false },
      { id: 'sch-120', name: '湖北大学', short_name: '湖大', city: '武汉', is_demo: false },
      { id: 'sch-121', name: '广东工业大学', short_name: '广工', city: '广州', is_demo: false },
      { id: 'sch-122', name: '华南农业大学', short_name: '华农', city: '广州', is_demo: false },
      { id: 'sch-123', name: '重庆邮电大学', short_name: '重邮', city: '重庆', is_demo: false },
      { id: 'sch-124', name: '西南政法大学', short_name: '西政', city: '重庆', is_demo: false },
      { id: 'sch-125', name: '成都理工大学', short_name: '成理', city: '成都', is_demo: false },
      { id: 'sch-126', name: '西安建筑科技大学', short_name: '西建大', city: '西安', is_demo: false },
      { id: 'sch-127', name: '西北师范大学', short_name: '西北师大', city: '兰州', is_demo: false },
      { id: 'sch-128', name: '扬州大学', short_name: '扬大', city: '扬州', is_demo: false }
    ];
    const questions = [];
    const answers = [];
    return { version: 2, schools, questions, answers, votes: [], reports: [], conversations: [], messages: [], blocks: [], profile: { id: LOCAL_USER_ID, display_name: '校园体验者', reputation: 0 } };
  }
  function normalizeState(raw) {
    const base = seedState();
    if (!raw || raw.version !== 2) return base;   /* v2：学校列表扩到 130 所，v1 缓存自动失效重建 */
    return {
      version: 2,
      schools: Array.isArray(raw.schools) ? raw.schools : base.schools,
      /* 旧版本地数据里没有集市种子帖；这里只补 kind != 'qa' 且 id 不存在的种子，
         不覆盖/不删除用户自己发过的内容，清缓存后也能看到完整的集市演示链路。 */
      questions: mergeSeedPosts(raw.questions, base.questions),
      answers: mergeSeedAnswers(raw.answers, base.answers),
      votes: Array.isArray(raw.votes) ? raw.votes : [],
      reports: Array.isArray(raw.reports) ? raw.reports : [],
      conversations: Array.isArray(raw.conversations) ? raw.conversations : [],
      messages: Array.isArray(raw.messages) ? raw.messages : [],
      blocks: Array.isArray(raw.blocks) ? raw.blocks : [],
      profile: raw.profile && raw.profile.id ? raw.profile : base.profile
    };
  }
  function mergeSeedPosts(rows, seedRows) {
    const list = Array.isArray(rows) ? rows.slice() : seedRows.slice();
    const existing = new Set(list.map(item => item.id));
    for (const post of seedRows) {
      if (((post.kind || 'qa') !== 'qa' || String(post.id || '').startsWith('seed-q-map-')) && !existing.has(post.id)) list.push(post);
    }
    return list;
  }
  function mergeSeedAnswers(rows, seedRows) {
    const list = Array.isArray(rows) ? rows.slice() : seedRows.slice();
    const existing = new Set(list.map(item => item.id));
    for (const ans of seedRows) {
      if (String(ans.id || '').startsWith('seed-a-map-') && !existing.has(ans.id)) list.push(ans);
    }
    return list;
  }
  function memoryStorage() {
    const data = {};
    return { getItem: key => data[key] ?? null, setItem: (key, value) => { data[key] = String(value); }, removeItem: key => { delete data[key]; } };
  }
  function getStorage() {
    try { return typeof localStorage !== 'undefined' ? localStorage : memoryStorage(); } catch { return memoryStorage(); }
  }
  function validateQuestion(input) {
    const title = String(input.title || '').trim();
    const body = String(input.body || '').trim();
    if (title.length < 5 || title.length > 120) throw new Error('标题需为 5–120 字。');
    if (body.length < 10 || body.length > 4000) throw new Error('问题描述需为 10–4000 字。');
    if (!TRACKS.includes(input.track)) throw new Error('请选择有效赛道。');
    const risk = safety(title + '\n' + body);
    if (risk) throw new Error(risk === 'crisis' ? '检测到紧迫安全风险，内容不会进入公开广场。请优先联系当地 120/110 和身边可信任的人。' : '涉及健康诊断的内容不会进入公开广场，请优先联系学校心理中心或正规医疗机构。');
    return { title: mask(title), body: mask(body), track: input.track, school_id: input.school_id || null, tags: Array.isArray(input.tags) ? input.tags.map(mask).slice(0, 6) : [], cover_data_url: validateCover(input.cover_data_url), media_urls: validateMediaUrls(input.media_urls) };
  }
  function validateAnswer(input) {
    const summary = String(input.summary || '').trim();
    const steps = String(input.steps || '').split('\n').map(item => item.trim()).filter(Boolean);
    const evidence = String(input.evidence || '').trim();
    if (summary.length < 10 || summary.length > 1000) throw new Error('方法摘要需为 10–1000 字。');
    if (!steps.length || steps.length > 12) throw new Error('请填写 1–12 条具体步骤。');
    const risk = safety(summary + '\n' + steps.join('\n') + '\n' + evidence);
    if (risk) throw new Error('检测到安全或健康风险，内容不会进入公开广场。');
    return { summary: mask(summary), steps: steps.map(mask), evidence: mask(evidence).slice(0, 1000), media_urls: validateMediaUrls(input.media_urls) };
  }
  /* 自由发帖（闲置交易/组队邀约/闲聊广场）校验。和问答一样过一遍安全检测与脱敏——
     联系方式不允许直接写在帖子正文里，双方加好友私聊后再交换，脱敏规则对所有帖子类型保持一致。 */
  function validatePost(input) {
    const title = String(input.title || '').trim();
    const body = String(input.body || '').trim();
    const kind = String(input.kind || '').trim();
    if (!POST_KINDS.includes(kind)) throw new Error('请选择有效的发帖类型。');
    if (title.length < 5 || title.length > 80) throw new Error('标题需为 5–80 字。');
    if (body.length < 10 || body.length > 1000) throw new Error('内容需为 10–1000 字。');
    const risk = safety(title + '\n' + body);
    if (risk) throw new Error(risk === 'crisis' ? '检测到紧迫安全风险，内容不会进入公开广场。请优先联系当地 120/110 和身边可信任的人。' : '涉及健康诊断的内容不会进入公开广场，请优先联系学校心理中心或正规医疗机构。');
    return {
      kind,
      title: mask(title),
      body: mask(body),
      track: input.track && TRACKS.includes(input.track) ? input.track : 'life',
      school_id: input.school_id || null,
      tags: [POST_KIND_LABEL[kind], ...(Array.isArray(input.tags) ? input.tags.map(mask) : [])].slice(0, 6),
      cover_data_url: validateCover(input.cover_data_url),
      media_urls: validateMediaUrls(input.media_urls)
    };
  }
  class LocalStore {
    constructor(storage) {
      this.storage = storage || getStorage();
      this.state = this.load();
    }
    load() {
      try { return normalizeState(JSON.parse(this.storage.getItem(STORAGE_KEY) || 'null')); }
      catch { return seedState(); }
    }
    save() {
      try { this.storage.setItem(STORAGE_KEY, JSON.stringify(this.state)); return true; }
      catch { return false; }
    }
    user() { return this.state.profile; }
    /* 演示模式单人身份，直接把本机 profile 当成自己的资料返回；role 固定给 moderator，
       这样审核台在 demo 模式下也能像文档描述的那样直接体验，不会因为没有角色字段而出错。 */
    getProfile() {
      const profile = this.state.profile;
      return { id: profile.id, display_name: profile.display_name, reputation: Number(profile.reputation || 0), role: 'moderator' };
    }
    getReputationMap(authorIds) {
      const map = {};
      for (const id of authorIds || []) {
        if (!id) continue;
        if (id === this.state.profile.id) map[id] = Number(this.state.profile.reputation || 0);
        else map[id] = Number(SEED_REPUTATION[id] || 0); // 种子作者用固定分数展示五级外观
      }
      return map;
    }
    /* 集市帖子需要能联系作者：仅在 kind != 'qa' 且已发布时返回 author_id；
       匿名问答一律返回 null，保持"提问方不可反查"的约束。 */
    getPostAuthor(id) {
      const post = this.state.questions.find(item => item.id === id && item.status === 'published');
      if (!post || (post.kind || 'qa') === 'qa') return null;
      return post.author_id || null;
    }
    /* 本机演示模式本身就是单人数据，不存在"查询到别人匿名问题的author_id"这种跨用户泄露问题，
       这里只是为了和 SupabaseStore 保持同一接口形状：直接从本机全量数据里筛出自己的问题 id。 */
    listMyQuestionIds() {
      return this.state.questions.filter(item => item.author_id === this.user().id).map(item => item.id);
    }
    listSchools() { return clone(this.state.schools); }
    ensureSchool(name, city = '') {
      const clean = String(name || '').replace(/\s+/g, '').trim();
      if (clean.length < 2 || clean.length > 30) throw new Error('学校名称需为 2–30 个字。');
      let found = this.state.schools.find(s => s.name === clean);
      if (!found) {
        found = { id: uid('sch'), name: clean, short_name: clean.slice(0, 8), city: String(city || '').trim(), is_demo: false };
        this.state.schools.push(found);
        this.save();
      }
      return clone(found);
    }
    /* 相似问题检索（演示模式）：按标题/正文/标签的命中程度打分，只返回问答类已发布内容。 */
    searchQuestions(query, limit = 5) {
      const q = String(query || '').trim().toLowerCase();
      const rows = this.state.questions.filter(item => item.status === 'published' && (item.kind || 'qa') === 'qa');
      const scored = rows.map(item => {
        const text = `${item.title} ${item.body} ${(item.tags || []).join(' ')}`.toLowerCase();
        let score = 0;
        if (q && text.includes(q)) score += 5;
        for (const token of q.split(/\s+/).filter(Boolean)) if (text.includes(token)) score += 2;
        const answers = this.state.answers.filter(a => a.question_id === item.id && a.status === 'published');
        const accepted = answers.find(a => a.id === item.accepted_answer_id);
        return { ...clone(item), answer_count: answers.length, accepted_summary: accepted ? accepted.summary : '', _score: score };
      }).filter(item => !q || item._score > 0)
        .sort((a, b) => b._score - a._score || new Date(b.created_at) - new Date(a.created_at))
        .slice(0, Math.max(1, Math.min(Number(limit) || 5, 20)));
      return scored.map(({ _score, ...rest }) => rest);
    }
    getSchool(id) { return clone(this.state.schools.find(item => item.id === id) || null); }
    recordFeedback() { return true; }
    incrementView() { return true; }
    /* 真实登录（演示模式）：设置本机显示名，并返回资料。 */
    login(displayName) {
      const name = String(displayName || '').trim().slice(0, 40);
      if (name) this.state.profile.display_name = name;
      if (!this.save()) throw new Error('保存失败。');
      return this.getProfile();
    }
    /* 贡献者排行榜（总榜）：按声望取前 N 名，只返回真实有分的账号。 */
    listTopContributors(limit = 5) {
      const map = new Map();
      const add = (id, name, rep) => {
        if (!id) return;
        const score = Number(rep) || 0;
        const current = map.get(id);
        if (!current || score > current.reputation) map.set(id, { id, display_name: name || '校园同学', reputation: score });
      };
      add(this.state.profile.id, this.state.profile.display_name, this.state.profile.reputation);
      for (const [id, rep] of Object.entries(SEED_REPUTATION)) {
        const q = this.state.questions.find(item => item.author_id === id);
        const a = this.state.answers.find(item => item.author_id === id);
        add(id, (q && q.author_name) || (a && a.author_name) || '校园同学', rep);
      }
      return [...map.values()].filter(item => item.reputation > 0)
        .sort((a, b) => b.reputation - a.reputation)
        .slice(0, Math.max(1, Math.min(Number(limit) || 5, 20)));
    }
    listQuestions(options = {}) {
      const q = String(options.q || '').trim().toLowerCase();
      let rows = this.state.questions.filter(item => item.status === 'published');
      // kind 筛选：默认（未传 kind）只看问答，保持广场原有行为；传 'posts' 看全部自由发帖；
      // 传具体 kind（trade/team/chitchat）只看该类型。
      if (!options.kind) rows = rows.filter(item => (item.kind || 'qa') === 'qa');
      else if (options.kind === 'all') { /* 全部类型，不过滤 */ }
      else if (options.kind === 'posts') rows = rows.filter(item => (item.kind || 'qa') !== 'qa');
      else rows = rows.filter(item => (item.kind || 'qa') === options.kind);
      if (options.schoolId === 'general') rows = rows.filter(item => !item.school_id);
      else if (options.schoolId && options.schoolId !== 'all') {
        const targetSchool = this.state.schools.find(s => s.id === options.schoolId || s.name === options.schoolId);
        rows = rows.filter(item => item.school_id === options.schoolId || (targetSchool && (item.tags || []).includes(targetSchool.name)));
      }
      if (options.track && options.track !== 'all') rows = rows.filter(item => item.track === options.track);
      if (q) rows = rows.filter(item => `${item.title} ${item.body} ${item.tags.join(' ')}`.toLowerCase().includes(q));
      rows = rows.map(item => {
        const answers = this.state.answers.filter(answer => answer.question_id === item.id && answer.status === 'published');
        return { ...clone(item), answers: clone(answers), answer_count: answers.length, useful_count: answers.reduce((sum, answer) => sum + Number(answer.useful_count || 0), 0) };
      });
      if (options.sort === 'answers') rows.sort((a, b) => b.answer_count - a.answer_count);
      else if (options.sort === 'useful') rows.sort((a, b) => b.useful_count - a.useful_count);
      else if (options.sort === 'hot') rows.sort((a, b) => hotScore(b) - hotScore(a));
      else if (options.sort === 'pending') rows.sort((a, b) => (Number(a.answer_count > 0) - Number(b.answer_count > 0)) || (new Date(b.created_at) - new Date(a.created_at)));
      else rows.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      return rows;
    }
    /* 自由发帖（闲置交易/组队邀约/闲聊）：和问答共用 questions 表，kind 字段区分；
       发帖人保留真实显示名——这类内容本来就需要能被认领/联系，不能匿名。 */
    createPost(input) {
      const clean = validatePost(input);
      if (clean.school_id && !this.state.schools.some(item => item.id === clean.school_id)) throw new Error('学校空间不存在。');
      const post = { id: uid('p'), school_id: clean.school_id, author_id: this.user().id, author_name: this.user().display_name, title: clean.title, body: clean.body, track: clean.track, kind: clean.kind, tags: clean.tags, cover_data_url: clean.cover_data_url || (clean.media_urls && clean.media_urls[0]) || null, media_urls: clean.media_urls || [], status: 'published', accepted_answer_id: null, view_count: 0, created_at: now(), updated_at: now() };
      this.state.questions.unshift(post);
      if (!this.save()) throw new Error('浏览器存储不可用，内容未保存。');
      return clone(post);
    }
    /* 好友与私聊（演示模式单人体验版）：demo 模式下没有第二个真实用户来接受请求，
       所以这里直接把"申请好友"模拟成立即建立会话，方便单人也能走通完整的聊天 UI；
       真实多人体验需要 Supabase 模式下两个独立账号。 */
    requestFriend(targetId, targetName) {
      if (!targetId) throw new Error('对象不存在。');
      if (this.state.blocks.some(item => item.blocked_id === targetId)) throw new Error('你已拉黑该用户。');
      let conversation = this.state.conversations.find(item => item.other_id === targetId);
      if (!conversation) {
        conversation = { id: uid('c'), other_id: targetId, other_name: targetName || '校园同学', created_at: now() };
        this.state.conversations.unshift(conversation);
      }
      if (!this.save()) throw new Error('保存失败。');
      return { status: 'accepted', conversation_id: conversation.id };
    }
    listConversations() {
      return this.state.conversations.map(conversation => {
        const messages = this.state.messages.filter(item => item.conversation_id === conversation.id).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
        return { ...clone(conversation), last_message: messages[0] ? clone(messages[0]) : null };
      }).sort((a, b) => new Date(b.last_message?.created_at || b.created_at) - new Date(a.last_message?.created_at || a.created_at));
    }
    listMessages(conversationId) {
      return this.state.messages.filter(item => item.conversation_id === conversationId).sort((a, b) => new Date(a.created_at) - new Date(b.created_at)).map(clone);
    }
    sendMessage(conversationId, body) {
      const conversation = this.state.conversations.find(item => item.id === conversationId);
      if (!conversation) throw new Error('会话不存在。');
      const clean = String(body || '').trim().slice(0, 2000);
      if (!clean) throw new Error('消息不能为空。');
      const risk = messageCrisis(clean);
      if (risk === 'crisis') throw new Error('检测到紧迫安全风险，请优先联系当地 120/110 和身边可信任的人，而不是仅在私聊里倾诉。');
      const message = { id: uid('m'), conversation_id: conversationId, sender_id: this.user().id, body: clean, created_at: now() };
      this.state.messages.push(message);
      if (!this.save()) throw new Error('发送失败。');
      return clone(message);
    }
    listFriendRequests() { return { incoming: [], outgoing: [] }; } // demo 模式即时接受，没有待处理请求
    blockUser(targetId) {
      if (!this.state.blocks.some(item => item.blocked_id === targetId)) this.state.blocks.push({ blocked_id: targetId, created_at: now() });
      if (!this.save()) throw new Error('操作失败。');
      return { blocked: true };
    }
    getQuestion(id) {
      const question = this.state.questions.find(item => item.id === id);
      if (!question || question.status !== 'published') return null;
      const answers = this.state.answers.filter(item => item.question_id === id && item.status === 'published').sort((a, b) => Number(b.id === question.accepted_answer_id) - Number(a.id === question.accepted_answer_id) || Number(b.useful_count || 0) - Number(a.useful_count || 0));
      return { ...clone(question), answers: clone(answers) };
    }
    createQuestion(input) {
      const clean = validateQuestion(input);
      if (clean.school_id && !this.state.schools.some(item => item.id === clean.school_id)) throw new Error('学校空间不存在。');
      const isAnon = input && input.is_anonymous === false ? false : true;
      const authorName = isAnon ? '匿名同学' : (this.user().display_name || '校园同学');
      const question = {
        id: uid('q'), school_id: clean.school_id, author_id: this.user().id, author_name: authorName,
        is_anonymous: isAnon,
        title: clean.title, body: clean.body, track: clean.track, tags: clean.tags,
        decay_type: (input && input.decay_type) || 'annual',
        trust_grade: (input && input.trust_grade) || 'C',
        last_verified_at: now(), verified_count: 0, stale_report_count: 0,
        cover_data_url: clean.cover_data_url || (clean.media_urls && clean.media_urls[0]) || null,
        media_urls: clean.media_urls || [], status: 'published', accepted_answer_id: null, view_count: 0, created_at: now(), updated_at: now()
      };
      this.state.questions.unshift(question);
      if (!this.save()) throw new Error('浏览器存储不可用，内容未保存。');
      return clone(question);
    }
    incrementView(questionId) {
      if (!questionId) return false;
      try {
        const k = 'wc-viewed-' + String(questionId);
        if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(k)) return false;
        if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(k, '1');
      } catch {}
      const q = this.state.questions.find(item => item.id === questionId);
      if (q) { q.view_count = Number(q.view_count || 0) + 1; this.save(); }
      return true;
    }
    verifyQuestionFresh(questionId, cohort = '') {
      const q = this.state.questions.find(item => item.id === questionId);
      if (q) {
        q.last_verified_at = now();
        q.verified_count = Number(q.verified_count || 0) + 1;
        q.stale_report_count = 0;
        if (cohort) q.verifier_cohort = String(cohort).slice(0, 20);
        if (q.trust_grade !== 'A' && q.verified_count >= 2) q.trust_grade = 'B';
        this.state.profile.reputation = Number(this.state.profile.reputation || 0) + 2;
        this.save();
      }
      return { ok: true };
    }
    reportQuestionStale(questionId) {
      const q = this.state.questions.find(item => item.id === questionId);
      if (q) {
        q.stale_report_count = Number(q.stale_report_count || 0) + 1;
        this.save();
      }
      return { ok: true };
    }
    getAccessToken() { return ''; }
    sendEmailOtp() { return false; }
    verifyEmailOtp() { return null; }
    createAnswer(questionId, input) {
      const question = this.state.questions.find(item => item.id === questionId && item.status === 'published');
      if (!question) throw new Error('问题不存在或已撤回。');
      const clean = validateAnswer(input);
      const answer = { id: uid('a'), question_id: questionId, author_id: this.user().id, author_name: this.user().display_name, summary: clean.summary, steps: clean.steps, evidence: clean.evidence, media_urls: clean.media_urls || [], status: 'published', useful_count: 0, created_at: now(), updated_at: now() };
      this.state.answers.unshift(answer);
      question.updated_at = now();
      if (!this.save()) throw new Error('浏览器存储不可用，内容未保存。');
      return clone(answer);
    }
    acceptAnswer(questionId, answerId) {
      const question = this.state.questions.find(item => item.id === questionId);
      const answer = this.state.answers.find(item => item.id === answerId && item.question_id === questionId);
      if (!question || !answer) throw new Error('问题或答案不存在。');
      if (question.author_id !== this.user().id) throw new Error('只有提问者可以采纳答案。');
      if (answer.author_id === this.user().id) throw new Error('不能采纳自己的答案。');
      if (question.accepted_answer_id !== answerId) {
        // 换答案采纳时先退回旧答案作者的分，再给新答案作者加分，防止来回切换刷分；
        // 演示模式下只有当作者恰好是"本机用户"（即你自己）时才真正改变 this.state.profile.reputation，
        // 这和真实多用户模式语义一致——点赞/采纳别人的（种子）答案不会影响你自己的声望。
        const oldAnswer = question.accepted_answer_id ? this.state.answers.find(item => item.id === question.accepted_answer_id) : null;
        if (oldAnswer && oldAnswer.author_id === this.user().id) {
          this.state.profile.reputation = Math.max(0, Number(this.state.profile.reputation || 0) - 5);
        }
        // 注：上面已经拦截了"采纳自己的答案"，所以这里 answer.author_id 永远不等于 this.user().id——
        // 单人演示模式里采纳别人（种子）的答案不会给你自己加分，这和真实多用户模式语义一致。
        if (answer.author_id === this.user().id) {
          this.state.profile.reputation = Number(this.state.profile.reputation || 0) + 5;
        }
      }
      question.accepted_answer_id = answerId;
      question.updated_at = now();
      if (!this.save()) throw new Error('采纳状态保存失败。');
      return clone(question);
    }
    toggleVote(targetType, targetId) {
      if (targetType !== 'answer') throw new Error('当前仅支持为答案投票。');
      const answer = this.state.answers.find(item => item.id === targetId && item.status === 'published');
      if (!answer) throw new Error('答案不存在。');
      if (answer.author_id === this.user().id) throw new Error('不能给自己的答案点赞。');
      const question = this.state.questions.find(item => item.id === answer.question_id);
      const weight = trackWeight(question ? question.track : null);
      const index = this.state.votes.findIndex(item => item.user_id === this.user().id && item.target_type === targetType && item.target_id === targetId);
      // 声望只应该记在"答案作者"身上，不是记在"投票者"身上；单人演示模式下，answer.author_id 永远不是
      // 当前用户（上面已拦截自投），所以这里不会改变 this.state.profile.reputation——这是对齐真实多用户
      // 模式语义的正确行为，不是遗漏：点赞别人的（种子）答案不该让你自己的声望变化。
      const creditsMe = answer.author_id === this.user().id;
      if (index >= 0) {
        this.state.votes.splice(index, 1);
        answer.useful_count = Math.max(0, Number(answer.useful_count || 0) - 1);
        if (creditsMe) this.state.profile.reputation = Math.max(0, Number(this.state.profile.reputation || 0) - weight);
      } else {
        this.state.votes.push({ id: uid('v'), user_id: this.user().id, target_type: targetType, target_id: targetId, created_at: now() });
        answer.useful_count = Number(answer.useful_count || 0) + 1;
        if (creditsMe) this.state.profile.reputation = Number(this.state.profile.reputation || 0) + weight;
      }
      if (!this.save()) throw new Error('投票保存失败。');
      return { useful_count: answer.useful_count, voted: index < 0 };
    }
    hasVoted(targetType, targetId) { return this.state.votes.some(item => item.user_id === this.user().id && item.target_type === targetType && item.target_id === targetId); }
    reportContent(targetType, targetId, reason) {
      const cleanReason = mask(String(reason || '内容需要审核')).slice(0, 500);
      const report = { id: uid('r'), reporter_id: this.user().id, target_type: targetType, target_id: targetId, reason: cleanReason, status: 'open', created_at: now() };
      this.state.reports.unshift(report);
      if (!this.save()) throw new Error('举报提交失败。');
      return clone(report);
    }
    withdrawQuestion(id) {
      const question = this.state.questions.find(item => item.id === id);
      if (!question || question.author_id !== this.user().id) throw new Error('只能撤回自己的问题。');
      question.status = 'withdrawn';
      question.updated_at = now();
      if (!this.save()) throw new Error('撤回失败。');
      return clone(question);
    }
    /* 编辑自己已发布的帖子：标题/正文/封面图都可改，复用发帖时同一套校验规则——
       问答帖（kind='qa'，没有这个字段时也按 qa 算）走 validateQuestion 的 5-120/10-4000 字限制，
       自由发帖（trade/team/chitchat）走 validatePost 的 5-80/10-1000 字限制，避免编辑后绕过发帖时的长度要求。
       cover_data_url 只有调用方真的传了这个 key 才会更新，没传则保留原图，传 null/'' 则视为主动清空封面。 */
    updateQuestion(id, input) {
      const question = this.state.questions.find(item => item.id === id);
      if (!question || question.author_id !== this.user().id) throw new Error('只能编辑自己的帖子。');
      if (question.status !== 'published') throw new Error('已撤回的内容不能编辑。');
      const kind = question.kind && question.kind !== 'qa' ? question.kind : null;
      const clean = kind ? validatePost({ ...input, kind }) : validateQuestion(input);
      question.title = clean.title; question.body = clean.body; question.school_id = clean.school_id;
      if (Object.prototype.hasOwnProperty.call(input, 'cover_data_url')) question.cover_data_url = clean.cover_data_url;
      if (Object.prototype.hasOwnProperty.call(input, 'media_urls')) question.media_urls = clean.media_urls;
      question.updated_at = now();
      if (!this.save()) throw new Error('保存失败。');
      return clone(question);
    }
    withdrawAnswer(id) {
      const answer = this.state.answers.find(item => item.id === id);
      if (!answer || answer.author_id !== this.user().id) throw new Error('只能撤回自己的答案。');
      answer.status = 'withdrawn';
      answer.updated_at = now();
      if (!this.save()) throw new Error('撤回失败。');
      return clone(answer);
    }
    listModeration() {
      return this.state.reports.filter(item => item.status === 'open').map(report => {
        const question = this.state.questions.find(item => item.id === report.target_id);
        const answer = this.state.answers.find(item => item.id === report.target_id);
        return { ...clone(report), target_title: report.target_type === 'question' ? question?.title : answer?.summary };
      });
    }
    moderate(targetType, targetId, action) {
      const collection = targetType === 'question' ? this.state.questions : this.state.answers;
      const target = collection.find(item => item.id === targetId);
      if (!target) throw new Error('内容不存在。');
      target.status = action === 'hide' ? 'hidden' : 'published';
      target.updated_at = now();
      this.state.reports.filter(item => item.target_type === targetType && item.target_id === targetId).forEach(item => { item.status = 'resolved'; });
      if (!this.save()) throw new Error('审核操作保存失败。');
      return clone(target);
    }
    stats() {
      // 和广场列表口径一致：只统计问答（kind='qa'），集市帖子单独在集市页展示，
      // 避免演示模式把"出一本教材"也算进"公开问题"，而 Supabase stats() 只算 qa。
      const published = this.state.questions.filter(item => item.status === 'published' && (item.kind || 'qa') === 'qa');
      return { questions: published.length, answers: this.state.answers.filter(item => item.status === 'published').length, schools: this.state.schools.length, reports: this.state.reports.filter(item => item.status === 'open').length };
    }
  }
  class SupabaseStore {
    constructor(config) {
      this.url = String(config.url || '').replace(/\/+$/, '');
      this.anonKey = String(config.anonKey || '');
      this.session = null;
      this._allCache = null;
      this._allAt = 0;
      this._allPromise = null;
      this._hasMediaCol = true;
      this._schoolsCache = null;
    }
    _qSelect(withMedia = this._hasMediaCol) {
      return withMedia
        ? 'id,school_id,author_name,title,body,track,kind,cover_data_url,media_urls,tags,status,accepted_answer_id,view_count,created_at,updated_at'
        : 'id,school_id,author_name,title,body,track,kind,cover_data_url,tags,status,accepted_answer_id,view_count,created_at,updated_at';
    }
    _isMissingMediaErr(err) {
      const m = String((err && err.message) || err || '').toLowerCase();
      return m.includes('media_urls') || m.includes('column') || m.includes('42703') || m.includes('pgrst204');
    }
    async refreshSession(){
      let saved = null;
      try { saved = JSON.parse(getStorage().getItem(SESSION_KEY) || 'null'); } catch { saved = null; }
      if (!saved || !saved.refresh_token) return null;
      if (this._refreshing) return this._refreshing;
      this._refreshing = (async () => {
        try {
          const response = await fetch(this.url + '/auth/v1/token?grant_type=refresh_token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', apikey: this.anonKey },
            body: JSON.stringify({ refresh_token: saved.refresh_token })
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok || !data.access_token) return null;
          this.session = data;
          getStorage().setItem(SESSION_KEY, JSON.stringify(data));
          return data;
        } catch { return null; }
        finally { this._refreshing = null; }
      })();
      return this._refreshing;
    }
    isExpiring(session){
      const expiresAt = Number(session && session.expires_at) || 0;
      return expiresAt * 1000 - Date.now() < 300000;
    }
    allQuestions() {
      if (this._allCache && Date.now() - this._allAt < 60000) return Promise.resolve(this._allCache);
      if (this._allPromise) return this._allPromise;
      const run = async () => {
        try {
          const rows = await this.request(`/rest/v1/questions?select=${this._qSelect(this._hasMediaCol)},answers(*)&status=eq.published&order=created_at.desc`);
          return Array.isArray(rows) ? rows : [];
        } catch (err) {
          if (this._hasMediaCol && this._isMissingMediaErr(err)) {
            this._hasMediaCol = false;
            const rows = await this.request(`/rest/v1/questions?select=${this._qSelect(false)},answers(*)&status=eq.published&order=created_at.desc`);
            return Array.isArray(rows) ? rows : [];
          }
          throw err;
        }
      };
      this._allPromise = run()
        .then(rows => {
          this._allCache = rows;
          this._allAt = Date.now();
          this._allPromise = null;
          return this._allCache;
        })
        .catch(error => { this._allPromise = null; throw error; });
      return this._allPromise;
    }
    bustCache() { this._allCache = null; this._allAt = 0; this._allPromise = null; }
    async ensureSession() {
      if (this.session && this.session.access_token && !this.isExpiring(this.session)) return this.session;
      try { this.session = JSON.parse(getStorage().getItem(SESSION_KEY) || 'null'); } catch { this.session = null; }
      if (this.session && this.session.access_token) {
        if (!this.isExpiring(this.session)) return this.session;
        if (this.session.refresh_token) {
          const refreshed = await this.refreshSession();
          if (refreshed) return refreshed;
        }
      }
      const response = await fetch(`${this.url}/auth/v1/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: this.anonKey },
        body: JSON.stringify({ data: { source: 'wisdomcampus-community' } })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.access_token) throw new Error(data.msg || data.error_description || '匿名登录失败，请在 Supabase 启用 Anonymous Sign-ins。');
      this.session = data;
      getStorage().setItem(SESSION_KEY, JSON.stringify(data));
      return data;
    }
    async request(path, options = {}) {
      const method = options.method || 'GET';
      const requiresAuth = method !== 'GET' || path.includes('/rpc/');
      let session = this.session;
      if (requiresAuth) {
        session = await this.ensureSession();
      } else if (!session) {
        try { session = JSON.parse(getStorage().getItem(SESSION_KEY) || 'null'); } catch { session = null; }
        if (session && session.access_token) this.session = session;
      }
      const headers = {
        apikey: this.anonKey,
        'Content-Type': 'application/json',
        ...(options.headers || {})
      };
      if (session && session.access_token) headers.Authorization = `Bearer ${session.access_token}`;
      const body = options.body ? JSON.stringify(options.body) : undefined;
      let response = await fetch(`${this.url}${path}`, { method, headers, body });
      if (response.status === 401 && session && session.access_token) {
        const refreshed = await this.refreshSession();
        if (refreshed && refreshed.access_token) {
          session = refreshed;
          headers.Authorization = `Bearer ${session.access_token}`;
        } else {
          this.session = null;
          try { getStorage().removeItem(SESSION_KEY); } catch {}
          if (requiresAuth) {
            session = await this.ensureSession();
            headers.Authorization = `Bearer ${session.access_token}`;
          } else {
            delete headers.Authorization;
          }
        }
        response = await fetch(`${this.url}${path}`, { method, headers, body });
      }
      const text = await response.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch { data = null; }
      if (!response.ok) throw new Error(data?.message || data?.error || `HTTP ${response.status}`);
      return data;
    }
    user() { return this.session?.user || { id: LOCAL_USER_ID }; }
    async getProfile() {
      try {
        const session = await this.ensureSession();
        const rows = await this.request(`/rest/v1/profiles?id=eq.${encodeURIComponent(session.user.id)}&select=id,display_name,role,reputation&limit=1`);
        return rows[0] || null;
      } catch {
        return null;
      }
    }
    async listSchools() {
      let remote = [];
      try { remote = await this.request('/rest/v1/schools?select=*&order=name.asc'); } catch { remote = []; }
      const byName = new Map();
      (Array.isArray(remote) ? remote : []).forEach(s => { if (s && s.name) byName.set(s.name, s); });
      // 合并全国 129 所真实高校目录：确保线上未导入前也能选到全部高校，已导入则优先使用真实数据库 UUID
      const catalog = seedState().schools.filter(s => !s.is_demo);
      const merged = Array.isArray(remote) ? remote.slice() : [];
      catalog.forEach(s => {
        if (!byName.has(s.name)) merged.push({ ...s, catalogOnly: true });
      });
      this._schoolsCache = merged;
      return merged;
    }
    async ensureSchool(name, city = '') {
      const clean = String(name || '').replace(/\s+/g, '').trim();
      if (clean.length < 2 || clean.length > 30) throw new Error('学校名称需为 2–30 个字。');
      try {
        const rows = await this.request('/rest/v1/rpc/ensure_school', { method: 'POST', body: { p_name: clean, p_city: String(city || '').trim() } });
        const hit = Array.isArray(rows) ? rows[0] : rows;
        if (hit && hit.id) { this._schoolsCache = null; return hit; }
      } catch {}
      return { id: 'sch-custom-' + clean, name: clean, short_name: clean.slice(0, 8), city: String(city || '').trim(), is_demo: false, catalogOnly: true };
    }
    async _resolveSchoolWrite(schoolId, tags) {
      const nextTags = Array.isArray(tags) ? tags.slice() : [];
      if (!schoolId) return { school_id: null, tags: nextTags };
      if (UUID_RE.test(String(schoolId))) return { school_id: schoolId, tags: nextTags };
      // 目录高校或自定义高校：先尝试调用 ensure_school 落库拿真实 UUID，若 SQL 未执行则以校名标签无损兜底
      const list = this._schoolsCache || (await this.listSchools().catch(() => []));
      const found = list.find(s => s.id === schoolId || s.name === schoolId);
      if (!found) return { school_id: null, tags: nextTags };
      if (UUID_RE.test(String(found.id))) return { school_id: found.id, tags: nextTags };
      try {
        const created = await this.ensureSchool(found.name, found.city || '');
        if (created && UUID_RE.test(String(created.id))) return { school_id: created.id, tags: nextTags };
      } catch {}
      if (!nextTags.includes(found.name)) nextTags.unshift(found.name);
      return { school_id: null, tags: nextTags.slice(0, 6) };
    }
    async getSchool(id) { const rows = await this.request(`/rest/v1/schools?id=eq.${encodeURIComponent(id)}&select=*&limit=1`); return rows[0] || null; }
    /* 真实登录（Supabase 模式）：确保有匿名会话，并把 profiles.display_name 写成用户昵称。
       普通用户对 profiles 只有 display_name 的 update 权限，正好只改这一列。 */
    async login(displayName) {
      const session = await this.ensureSession();
      const name = String(displayName || '').trim().slice(0, 40);
      if (name) {
        await this.request(`/rest/v1/profiles?id=eq.${encodeURIComponent(session.user.id)}`, {
          method: 'PATCH', headers: { Prefer: 'return=representation' }, body: { display_name: name }
        });
      }
      return await this.getProfile();
    }
    /* 贡献者排行榜（总榜）：直接读 answer_authors_public 视图，按 reputation 倒序。 */
    async listTopContributors(limit = 5) {      try {
        const rows = await this.request(`/rest/v1/answer_authors_public?select=id,display_name,reputation&reputation=gt.0&order=reputation.desc&limit=${Math.max(1, Math.min(Number(limit) || 5, 20))}`);
        return Array.isArray(rows) ? rows : [];
      } catch { return []; }
    }
    async recordFeedback({ question, helpful = true, matchedCount = 0, aiUsed = false } = {}) {
      try {
        await this.request('/rest/v1/feedback', {
          method: 'POST',
          headers: { Prefer: 'return=minimal' },
          body: { question: String(question || '').slice(0, 4000), helpful: !!helpful, matched_count: Number(matchedCount) || 0, ai_used: !!aiUsed }
        });
      } catch {}
      return true;
    }
    async incrementView(questionId) {
      if (!questionId) return false;
      try {
        const k = 'wc-viewed-' + String(questionId);
        if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(k)) return false;
        if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(k, '1');
      } catch {}
      try {
        await this.request('/rest/v1/rpc/increment_view', { method: 'POST', body: { p_question_id: questionId } });
      } catch {}
      return true;
    }
    async verifyQuestionFresh(questionId, cohort = '') {
      try {
        const rows = await this.request('/rest/v1/rpc/verify_question_fresh', { method: 'POST', body: { p_question_id: questionId, p_cohort: String(cohort || '').slice(0, 20) } });
        this.bustCache();
        return rows;
      } catch { return null; }
    }
    async reportQuestionStale(questionId, reason = '') {
      try {
        const rows = await this.request('/rest/v1/rpc/report_question_stale', { method: 'POST', body: { p_question_id: questionId, p_reason: String(reason || '').slice(0, 80) } });
        this.bustCache();
        return rows;
      } catch { return null; }
    }
    getAccessToken() {
      const s = this.loadSession();
      return (s && s.access_token) || '';
    }
    async sendEmailOtp(email) {
      const res = await fetch(`${this.url}/auth/v1/otp`, {
        method: 'POST',
        headers: { apikey: this.anonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, create_user: true })
      });
      if (!res.ok) {
        let err = null; try { err = await res.json(); } catch {}
        throw new Error((err && (err.msg || err.error_description || err.message)) || '邮箱验证码发送失败');
      }
      return true;
    }
    async verifyEmailOtp(email, token, nickname) {
      const res = await fetch(`${this.url}/auth/v1/verify`, {
        method: 'POST',
        headers: { apikey: this.anonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, token, type: 'email' })
      });
      if (!res.ok) {
        let err = null; try { err = await res.json(); } catch {}
        throw new Error((err && (err.msg || err.error_description || err.message)) || '邮箱验证码无效或已过期');
      }
      const data = await res.json();
      if (data && data.access_token && data.user) {
        const nextSession = { access_token: data.access_token, refresh_token: data.refresh_token, expires_at: data.expires_at || Math.floor(Date.now() / 1000) + 3600, user: data.user };
        this.saveSession(nextSession);
        if (nickname) await this.login(nickname).catch(() => {});
        return nextSession;
      }
      return null;
    }
    /* 相似问题检索（Supabase 模式）：优先调用 search_questions RPC；
       迁移未执行时回退为拉全量后本地过滤，保证页面不白屏。 */
    async searchQuestions(query, limit = 5) {
      try {
        const rows = await this.request('/rest/v1/rpc/search_questions', { method: 'POST', body: { p_query: query, p_limit: limit } });
        if (Array.isArray(rows)) return rows;
      } catch {}
      try {
        const all = await this.listQuestions({ schoolId: 'all' });
        const q = String(query || '').toLowerCase();
        return all.filter(item => !q || `${item.title} ${item.body}`.toLowerCase().includes(q)).slice(0, Math.max(1, Number(limit) || 5)).map(item => {
          const accepted = (item.answers || []).find(a => a.id === item.accepted_answer_id);
          return { ...item, accepted_summary: accepted ? accepted.summary : '' };
        });
      } catch { return []; }
    }
    async listQuestions(options = {}) {
      const rows = await this.allQuestions();
      let result = Array.isArray(rows) ? rows.slice() : [];
      // WP0 内容治理：自动过滤公开板残留的测试垃圾数据（如「测试发帖标题」）
      result = result.filter(item => !/^测试发帖标题|^test[\s_-]*post/i.test(String(item && item.title || '').trim()));
      if (!options.kind) result = result.filter(item => (item.kind || 'qa') === 'qa');
      else if (options.kind === 'all') { /* 全部类型，不过滤 */ }
      else if (options.kind === 'posts') result = result.filter(item => (item.kind || 'qa') !== 'qa');
      else result = result.filter(item => (item.kind || 'qa') === options.kind);
      if (options.schoolId === 'general') result = result.filter(item => !item.school_id);
      else if (options.schoolId && options.schoolId !== 'all') {
        const list = this._schoolsCache || [];
        const target = list.find(s => s.id === options.schoolId || s.name === options.schoolId);
        result = result.filter(item => item.school_id === options.schoolId || (target && (item.tags || []).includes(target.name)));
      }
      if (options.track && options.track !== 'all') result = result.filter(item => item.track === options.track);
      const q = String(options.q || '').trim().toLowerCase();
      if (q) result = result.filter(item => `${item.title} ${item.body} ${(item.tags || []).join(' ')}`.toLowerCase().includes(q));
      result = result.map(item => ({ ...item, answers: (item.answers || []).filter(answer => answer.status === 'published'), answer_count: (item.answers || []).filter(answer => answer.status === 'published').length, useful_count: (item.answers || []).filter(answer => answer.status === 'published').reduce((sum, answer) => sum + Number(answer.useful_count || 0), 0) }));
      if (options.sort === 'answers') result.sort((a, b) => b.answer_count - a.answer_count);
      else if (options.sort === 'useful') result.sort((a, b) => b.useful_count - a.useful_count);
      else if (options.sort === 'hot') result.sort((a, b) => hotScore(b) - hotScore(a));
      else if (options.sort === 'pending') result.sort((a, b) => (Number(a.answer_count > 0) - Number(b.answer_count > 0)) || (new Date(b.created_at) - new Date(a.created_at)));
      else result.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      return result;
    }
    /* 自由发帖：kind != 'qa' 时数据库触发器会保留真实 display_name，不会被匿名化。 */
    async createPost(input) {
      const resolvedMedia = (G.WCMedia && G.WCMedia.resolveMediaUrls && input && input.media_urls)
        ? await G.WCMedia.resolveMediaUrls(input.media_urls)
        : (input && input.media_urls);
      const clean = validatePost({ ...input, media_urls: resolvedMedia, cover_data_url: (resolvedMedia && resolvedMedia[0]) || (input && input.cover_data_url) });
      const session = await this.ensureSession();
      const myProfile = await this.getProfile();
      const displayName = (myProfile && myProfile.display_name) || '校园用户';
      const resolved = await this._resolveSchoolWrite(clean.school_id, clean.tags);
      const cover = clean.cover_data_url || (clean.media_urls && clean.media_urls[0]) || null;
      const baseBody = { ...clean, school_id: resolved.school_id, tags: resolved.tags, cover_data_url: cover, author_id: session.user.id, author_name: displayName, status: 'published' };
      const postOnce = async (withMedia) => {
        const payload = { ...baseBody };
        if (!withMedia) delete payload.media_urls;
        return await this.request(`/rest/v1/questions?select=${this._qSelect(withMedia)}`, { method: 'POST', headers: { Prefer: 'return=representation' }, body: payload });
      };
      let rows;
      try { rows = await postOnce(this._hasMediaCol); }
      catch (err) {
        if (this._hasMediaCol && this._isMissingMediaErr(err)) { this._hasMediaCol = false; rows = await postOnce(false); }
        else throw err;
      }
      this.bustCache();
      return rows[0];
    }
    async requestFriend(targetId) { const result = await this.request('/rest/v1/rpc/request_friend', { method: 'POST', body: { p_target_id: targetId } }); return result; }
    async respondFriendRequest(requestId, accept) { return await this.request('/rest/v1/rpc/respond_friend_request', { method: 'POST', body: { p_request_id: requestId, p_accept: accept } }); }
    async listFriendRequests() {
      const session = await this.ensureSession();
      const [incoming, outgoing] = await Promise.all([
        this.request(`/rest/v1/friend_requests?target_id=eq.${encodeURIComponent(session.user.id)}&status=eq.pending&select=*`),
        this.request(`/rest/v1/friend_requests?requester_id=eq.${encodeURIComponent(session.user.id)}&status=eq.pending&select=*`)
      ]);
      const ids = Array.from(new Set([...incoming.map(item => item.requester_id), ...outgoing.map(item => item.target_id)]));
      const names = ids.length ? await this.request(`/rest/v1/answer_authors_public?id=in.(${ids.map(id => encodeURIComponent(id)).join(',')})&select=id,display_name`) : [];
      const nameMap = {};
      for (const row of names) nameMap[row.id] = row.display_name;
      return {
        incoming: incoming.map(item => ({ ...item, other_name: nameMap[item.requester_id] || '校园同学' })),
        outgoing: outgoing.map(item => ({ ...item, other_name: nameMap[item.target_id] || '校园同学' }))
      };
    }
    async listConversations() {
      const session = await this.ensureSession();
      const myId = session.user.id;
      const rows = await this.request(`/rest/v1/conversations?select=*&or=(user_a.eq.${encodeURIComponent(myId)},user_b.eq.${encodeURIComponent(myId)})&order=created_at.desc`);
      const otherIds = rows.map(row => row.user_a === myId ? row.user_b : row.user_a);
      const names = otherIds.length ? await this.request(`/rest/v1/answer_authors_public?id=in.(${otherIds.map(id => encodeURIComponent(id)).join(',')})&select=id,display_name`) : [];
      const nameMap = {};
      for (const row of names) nameMap[row.id] = row.display_name;
      const withLast = await Promise.all(rows.map(async row => {
        const otherId = row.user_a === myId ? row.user_b : row.user_a;
        const messages = await this.request(`/rest/v1/messages?conversation_id=eq.${encodeURIComponent(row.id)}&select=*&order=created_at.desc&limit=1`);
        return { id: row.id, other_id: otherId, other_name: nameMap[otherId] || '校园同学', created_at: row.created_at, last_message: messages[0] || null };
      }));
      withLast.sort((a, b) => new Date(b.last_message?.created_at || b.created_at) - new Date(a.last_message?.created_at || a.created_at));
      return withLast;
    }
    async listMessages(conversationId) { return await this.request(`/rest/v1/messages?conversation_id=eq.${encodeURIComponent(conversationId)}&select=*&order=created_at.asc`); }
    async sendMessage(conversationId, body) {
      // 前端先做一次和 demo 模式一致的危机兜底：即使服务端正则漏掉某种表达，
      // 也不会把危机内容当作普通私聊发出去。健康类内容仍允许私聊（与 demo 语义一致）。
      const risk = messageCrisis(body);
      if (risk === 'crisis') throw new Error('检测到紧迫安全风险，请优先联系当地 120/110 和身边可信任的人，而不是仅在私聊里倾诉。');
      return await this.request('/rest/v1/rpc/send_message', { method: 'POST', body: { p_conversation_id: conversationId, p_body: body } });
    }
    async blockUser(targetId) { return await this.request('/rest/v1/rpc/block_user', { method: 'POST', body: { p_blocked_id: targetId } }); }
    async getQuestion(id) {
      let rows;
      try {
        rows = await this.request(`/rest/v1/questions?id=eq.${encodeURIComponent(id)}&status=eq.published&select=${this._qSelect(this._hasMediaCol)},answers(*)&limit=1`);
      } catch (err) {
        if (this._hasMediaCol && this._isMissingMediaErr(err)) {
          this._hasMediaCol = false;
          rows = await this.request(`/rest/v1/questions?id=eq.${encodeURIComponent(id)}&status=eq.published&select=${this._qSelect(false)},answers(*)&limit=1`);
        } else throw err;
      }
      const question = rows[0];
      if (!question) return null;
      question.answers = (question.answers || []).filter(answer => answer.status === 'published').sort((a, b) => Number(b.id === question.accepted_answer_id) - Number(a.id === question.accepted_answer_id) || Number(b.useful_count || 0) - Number(a.useful_count || 0));
      return question;
    }
    async createQuestion(input) {
      const clean = validateQuestion(input);
      const session = await this.ensureSession();
      const resolved = await this._resolveSchoolWrite(clean.school_id, clean.tags);
      const cover = clean.cover_data_url || (clean.media_urls && clean.media_urls[0]) || null;
      const baseBody = { ...clean, school_id: resolved.school_id, tags: resolved.tags, cover_data_url: cover, author_id: session.user.id, author_name: '匿名同学', status: 'published' };
      const postOnce = async (withMedia) => {
        const payload = { ...baseBody };
        if (!withMedia) delete payload.media_urls;
        return await this.request(`/rest/v1/questions?select=${this._qSelect(withMedia)}`, { method: 'POST', headers: { Prefer: 'return=representation' }, body: payload });
      };
      let rows;
      try { rows = await postOnce(this._hasMediaCol); }
      catch (err) {
        if (this._hasMediaCol && this._isMissingMediaErr(err)) { this._hasMediaCol = false; rows = await postOnce(false); }
        else throw err;
      }
      this.bustCache();
      return rows[0];
    }
    async createAnswer(questionId, input) {
      const clean = validateAnswer(input);
      const session = await this.ensureSession();
      const myProfile = await this.getProfile();
      const displayName = (myProfile && myProfile.display_name) || '校园答主';
      const baseBody = { ...clean, question_id: questionId, author_id: session.user.id, author_name: displayName, status: 'published' };
      const postOnce = async (withMedia) => {
        const payload = { ...baseBody };
        if (!withMedia) delete payload.media_urls;
        return await this.request('/rest/v1/answers?select=*', { method: 'POST', headers: { Prefer: 'return=representation' }, body: payload });
      };
      let rows;
      try { rows = await postOnce(this._hasMediaCol); }
      catch (err) {
        if (this._hasMediaCol && this._isMissingMediaErr(err)) { this._hasMediaCol = false; rows = await postOnce(false); }
        else throw err;
      }
      this.bustCache();
      return rows[0];
    }
    /* 批量查答案作者的声望，用于前端渲染等级徽章。查不到（比如演示种子数据的 author_id 不是真实
       auth.users）时返回空对象，前端会按新人同学处理，不影响正常展示。 */
    async getReputationMap(authorIds) {
      const ids = Array.from(new Set((authorIds || []).filter(Boolean)));
      if (!ids.length) return {};
      try {
        const filter = ids.map(id => encodeURIComponent(id)).join(',');
        const rows = await this.request(`/rest/v1/answer_authors_public?id=in.(${filter})&select=id,display_name,reputation`);
        const map = {};
        for (const row of rows) map[row.id] = row.reputation;
        return map;
      } catch {
        return {};
      }
    }
    /* questions 表的 author_id 列已在数据库层对普通用户撤销 select 权限（见迁移脚本），
       判断"这是不是我自己的提问"改用这个专门的 RPC，不再依赖能读到 author_id。 */
    async listMyQuestionIds() {
      try {
        const rows = await this.request('/rest/v1/rpc/list_my_question_ids', { method: 'POST', body: {} });
        return Array.isArray(rows) ? rows.map(row => typeof row === 'string' ? row : row.list_my_question_ids) : [];
      } catch {
        return [];
      }
    }
    /* 集市作者识别：questions.author_id 已列级撤权，问答不能反查；集市帖子通过这个
       只读 RPC 拿到作者 id，供"申请好友/拉黑"使用。qa 或未发布时返回 null。 */
    async getPostAuthor(id) {
      try {
        const result = await this.request('/rest/v1/rpc/get_post_author', { method: 'POST', body: { p_post_id: id } });
        if (!result) return null;
        if (typeof result === 'string') return result;
        if (Array.isArray(result)) {
          const first = result[0];
          return typeof first === 'string' ? first : (first && first.get_post_author) || null;
        }
        return result.get_post_author || null;
      } catch {
        return null;
      }
    }
    async acceptAnswer(questionId, answerId) { const result = await this.request('/rest/v1/rpc/accept_answer', { method: 'POST', body: { p_question_id: questionId, p_answer_id: answerId } }); this.bustCache(); return result; }
    async toggleVote(targetType, targetId) { const result = await this.request('/rest/v1/rpc/toggle_vote', { method: 'POST', body: { p_target_type: targetType, p_target_id: targetId } }); this.bustCache(); return result; }
    async hasVoted(targetType, targetId) {
      let session = this.session;
      if (!session) {
        try { session = JSON.parse(getStorage().getItem(SESSION_KEY) || 'null'); } catch { session = null; }
      }
      if (!session || !session.user || !session.access_token) return false;
      const rows = await this.request(`/rest/v1/votes?select=id&user_id=eq.${encodeURIComponent(session.user.id)}&target_type=eq.${encodeURIComponent(targetType)}&target_id=eq.${encodeURIComponent(targetId)}&limit=1`);
      return Boolean(rows.length);
    }
    async reportContent(targetType, targetId, reason) { const session = await this.ensureSession(); return await this.request('/rest/v1/reports?select=*', { method: 'POST', headers: { Prefer: 'return=representation' }, body: { reporter_id: session.user.id, target_type: targetType, target_id: targetId, reason: mask(reason || '内容需要审核').slice(0, 500), status: 'open' } }); }
    async withdrawQuestion(id) { await this.request('/rest/v1/rpc/withdraw_question', { method: 'POST', body: { p_question_id: id } }); this.bustCache(); return { id, status: 'withdrawn' }; }
    async withdrawAnswer(id) { await this.request('/rest/v1/rpc/withdraw_answer', { method: 'POST', body: { p_answer_id: id } }); this.bustCache(); return { id, status: 'withdrawn' }; }
    /* 编辑帖子必须走 update_question_content 这个 security definer RPC，不能直接 PATCH questions 表——
       community-schema.sql 里对 authenticated 角色整体撤销了 questions 表的 UPDATE 权限（只留 INSERT），
       直连 PATCH 会在数据库权限层直接被拒绝；RPC 函数内部用函数所有者的权限执行 UPDATE，
       同时在函数体里用 auth.uid() 做作者校验，和 withdraw_question 是同一套模式。
       需要先执行 supabase/migration-post-cover.sql 建好这个 RPC 和 cover_data_url 列才能用。 */
    async updateQuestion(id, input) {
      const kindRows = await this.request(`/rest/v1/questions?id=eq.${encodeURIComponent(id)}&select=id,kind&limit=1`);
      const kind = kindRows[0] && kindRows[0].kind && kindRows[0].kind !== 'qa' ? kindRows[0].kind : null;
      const clean = kind ? validatePost({ ...input, kind }) : validateQuestion(input);
      const hasCoverKey = Object.prototype.hasOwnProperty.call(input, 'cover_data_url');
      const rows = await this.request('/rest/v1/rpc/update_question_content', { method: 'POST', body: { p_question_id: id, p_title: clean.title, p_body: clean.body, p_school_id: clean.school_id, p_cover_data_url: hasCoverKey ? clean.cover_data_url : undefined, p_clear_cover: hasCoverKey && !clean.cover_data_url } });
      this.bustCache();
      if (!rows || !rows.length) throw new Error('只能编辑自己的帖子，或帖子已不存在。');
      return rows[0];
    }
    async listModeration() { return await this.request('/rest/v1/reports?select=*&status=eq.open&order=created_at.desc'); }
    async moderate(targetType, targetId, action) {
      await this.request('/rest/v1/rpc/moderate_content', { method: 'POST', body: { p_target_type: targetType, p_target_id: targetId, p_action: action, p_reason: '社区审核台处理' } });
      this.bustCache();
      return { id: targetId, status: action === 'hide' ? 'hidden' : 'published' };
    }
    async stats() { const [questions, schools] = await Promise.all([this.listQuestions(), this.listSchools()]); return { questions: questions.length, answers: questions.reduce((sum, item) => sum + Number(item.answer_count || 0), 0), schools: schools.length, reports: 0 }; }
  }
  let store = null;
  function mode() { return typeof window !== 'undefined' && window.WC_COMMUNITY_MODE === 'supabase' ? 'supabase' : 'demo'; }
  async function init() {
    if (mode() === 'supabase') {
      const config = { url: typeof window !== 'undefined' ? window.WC_SUPABASE_URL : '', anonKey: typeof window !== 'undefined' ? window.WC_SUPABASE_ANON_KEY : '' };
      if (!config.url || !config.anonKey) throw new Error('已选择 Supabase 模式，但 URL 或 anon key 未配置。');
      store = new SupabaseStore(config);
    } else {
      store = new LocalStore(getStorage());
    }
    return mode();
  }
  function getStore() { if (!store) throw new Error('社区模块尚未初始化。'); return store; }
  const call = (method, ...args) => Promise.resolve().then(() => getStore()[method](...args));
  return {
    STORAGE_KEY,
    LOCAL_USER_ID,
    seedState,
    normalizeState,
    validateQuestion,
    validateAnswer,
    validatePost,
    createLocalStore: storage => new LocalStore(storage || memoryStorage()),
    init,
    getMode: mode,
    getUser: () => getStore().user(),
    getProfile: () => call('getProfile'),
    listSchools: () => call('listSchools'),
    ensureSchool: (name, city) => call('ensureSchool', name, city),
    getSchool: id => call('getSchool', id),
    SCHOOL_CATALOG: seedState().schools.filter(s => !s.is_demo),
    listQuestions: options => call('listQuestions', options),
    searchQuestions: (q, limit) => call('searchQuestions', q, limit),
    login: displayName => call('login', displayName),
    listTopContributors: limit => call('listTopContributors', limit),
    getQuestion: id => call('getQuestion', id),
    createQuestion: input => call('createQuestion', input),
    createAnswer: (questionId, input) => call('createAnswer', questionId, input),
    acceptAnswer: (questionId, answerId) => call('acceptAnswer', questionId, answerId),
    toggleVote: (targetType, targetId) => call('toggleVote', targetType, targetId),
    hasVoted: (targetType, targetId) => call('hasVoted', targetType, targetId),
    reportContent: (targetType, targetId, reason) => call('reportContent', targetType, targetId, reason),
    withdrawQuestion: id => call('withdrawQuestion', id),
    updateQuestion: (id, input) => call('updateQuestion', id, input),
    withdrawAnswer: id => call('withdrawAnswer', id),
    listModeration: () => call('listModeration'),
    moderate: (targetType, targetId, action) => call('moderate', targetType, targetId, action),
    stats: () => call('stats'),
    getReputationMap: authorIds => call('getReputationMap', authorIds),
    levelFor,
    createPost: input => call('createPost', input),
    requestFriend: (targetId, targetName) => call('requestFriend', targetId, targetName),
    respondFriendRequest: (requestId, accept) => call('respondFriendRequest', requestId, accept),
    listFriendRequests: () => call('listFriendRequests'),
    listConversations: () => call('listConversations'),
    listMessages: conversationId => call('listMessages', conversationId),
    sendMessage: (conversationId, body) => call('sendMessage', conversationId, body),
    blockUser: targetId => call('blockUser', targetId),
    listMyQuestionIds: () => call('listMyQuestionIds'),
    recordFeedback: input => call('recordFeedback', input),
    incrementView: id => call('incrementView', id),
    verifyQuestionFresh: (id, cohort) => call('verifyQuestionFresh', id, cohort),
    reportQuestionStale: (id, reason) => call('reportQuestionStale', id, reason),
    getAccessToken: () => (store && store.getAccessToken ? store.getAccessToken() : ''),
    sendEmailOtp: email => call('sendEmailOtp', email),
    verifyEmailOtp: (email, token, nickname) => call('verifyEmailOtp', email, token, nickname),
    getPostAuthor: id => call('getPostAuthor', id),
    POST_KIND_LABEL,
    hotScore
  };
});
