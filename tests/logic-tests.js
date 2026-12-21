/* WisdomCampus 当前线上版逻辑测试。
 * 运行：node tests/logic-tests.js
 * 覆盖：30 模块、18 类手册、隐私脱敏、安全分流、纯情绪路由、AI 回退、本机社区闭环。
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const M = require(path.join(root, 'js', 'modules.js'));
const G = require(path.join(root, 'js', 'guides.js'));
const AI = require(path.join(root, 'js', 'ai-client.js'));
const C = require(path.join(root, 'js', 'core.js'));
const Community = require(path.join(root, 'js', 'community.js'));
global.window = {};
require(path.join(root, 'js', 'reply.js'));
const Reply = global.window.WCReply;
delete global.window;

const results = [];
function test(name, fn) {
  try {
    const value = fn();
    if (value && typeof value.then === 'function') {
      return value.then(() => results.push({ name, ok: true })).catch(error => results.push({ name, ok: false, error: error.message }));
    }
    results.push({ name, ok: true });
  } catch (error) {
    results.push({ name, ok: false, error: error.message });
  }
}

function memoryStorage() {
  const data = {};
  return {
    getItem: key => (Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null),
    setItem: (key, value) => { data[key] = String(value); },
    removeItem: key => { delete data[key]; }
  };
}

async function main() {
  test('30 个模块完整', () => assert.strictEqual(M.modules.length, 30));
  test('18 类手册完整', () => assert.ok(G.guides.length >= 18));
  test('纯情绪优先进入心情天气', () => {
    const route = C.route('今天好累，不想说话');
    assert.strictEqual(route.module, 'mood-weather');
  });
  test('危机内容进入安全分流', () => assert.strictEqual(C.detectSafety('我想自杀'), 'crisis'));
  test('研究语境不误判危机', () => assert.strictEqual(C.detectSafety('论文研究自杀预防主题'), null));
  test('危机/健康路由返回安全类型', () => {
    assert.strictEqual(C.route('我想自杀').kind, 'crisis');
    assert.strictEqual(C.route('我最近天天失眠心慌，是不是抑郁症').kind, 'health');
  });
  test('新首页在相似搜索与 AI 前先处理安全分流', () => {
    const page = fs.readFileSync(path.join(root, 'js', 'ask.js'), 'utf8');
    const send = page.slice(page.indexOf('async function send('), page.indexOf('function submitFromInput('));
    const kr = page.slice(page.indexOf('function knowledgeRoute('), page.indexOf('// ===== 滚动 ====='));
    assert.ok(send.includes("kr.type === 'safety'"), 'send() 未处理 safety 类型');
    assert.ok(send.indexOf("kr.type === 'safety'") < send.indexOf('collectCandidates'), '安全分流必须在相似搜索之前');
    assert.ok(send.indexOf('renderSafety(el, kr.kind, text)') < send.indexOf('await runAiReply'), '安全分流必须在 AI 之前');
    assert.ok(kr.includes("r.kind === 'crisis'") && kr.includes("r.kind === 'health'"), 'knowledgeRoute 未透出危机/健康类型');
    assert.ok(kr.includes("type: 'safety'"), 'knowledgeRoute 未返回安全类型');
  });
  test('同一窗口多轮追问保留顺序、步骤详情与当前问题', () => {
    const messages = Reply.buildMessages('那第二步具体怎么做？', [], null, { turns: [
      { question: '转专业要准备什么？', summary: '先查通知\n1. 核对条件：看清绩点要求（找谁/地点：教务处）' },
      { question: '材料交给谁？', summary: '交给目标学院教学秘书。' }
    ] });
    const user = messages[1].content;
    assert.ok(user.includes('不是孤立的新问题'));
    assert.ok(user.includes('转专业要准备什么？'));
    assert.ok(user.includes('看清绩点要求'));
    assert.ok(user.includes('教务处'));
    assert.ok(user.indexOf('转专业要准备什么？') < user.indexOf('材料交给谁？'));
    assert.ok(user.includes('当前追问：那第二步具体怎么做？'));
  });
  test('旧版单轮上下文仍兼容且空上下文不伪装追问', () => {
    const legacy = Reply.buildMessages('再补充一下', [], null, { question: '如何补办校园卡', summary: '先挂失。' })[1].content;
    assert.ok(legacy.includes('如何补办校园卡') && legacy.includes('先挂失。'));
    assert.ok(Reply.buildMessages('独立问题', [], null, null)[1].content.startsWith('用户问题：独立问题'));
  });
  test('手机号与邮箱脱敏', () => {
    const masked = C.maskPII('联系我 13800138000 或 test@example.com');
    assert.ok(masked.includes('[手机号已隐藏]'));
    assert.ok(masked.includes('[邮箱已隐藏]'));
  });
  test('详细住址脱敏', () => {
    const masked = C.maskPII('住在 3 栋 502 室');
    assert.ok(masked.includes('[详细住址已隐藏]'));
  });
  test('AI 未配置时返回本地回退', async () => {
    const route = await C.routeWithAI('论文读完说不清结论和证据的关系');
    assert.strictEqual(route.aiUsed, false);
    assert.ok(route.kind);
  });
  test('敏感模块不能进入公开投影', () => {
    let threw = false;
    try {
      C.publicProjection({ module: 'feynman', isDemo: false, privateOnly: false, sensitiveContent: false });
    } catch {
      threw = true;
    }
    assert.strictEqual(threw, true);
  });
  test('社区问题长度校验', () => {
    assert.throws(() => Community.validateQuestion({ title: '短', body: '太短', track: 'study' }));
  });
  test('社区答案步骤校验', () => {
    assert.throws(() => Community.validateAnswer({ summary: '这是一段足够长的摘要内容', steps: [] }));
  });
  test('集市发帖标题至少 5 字（与数据库约束一致）', () => {
    assert.throws(() => Community.validatePost({ title: '求组队', body: '想找人一起跑步，周三晚上东门集合。', kind: 'team' }));
    assert.ok(Community.validatePost({ title: '找三个同学一起跑步', body: '想找人一起跑步，周三晚上东门集合。', kind: 'team' }));
  });
  test('统计只算问答，不含集市帖子（新站零演示种子）', () => {
    const store = Community.createLocalStore(memoryStorage());
    const qaCount = store.stats().questions;
    store.createPost({ title: '出一本高数教材', body: '书页干净，图书馆门口自取。', kind: 'trade' });
    assert.strictEqual(store.stats().questions, qaCount);
    assert.strictEqual(store.listQuestions({ kind: 'posts' }).length, 1);
  });
  test('集市作者可识别，匿名问答作者不暴露', () => {
    const store = Community.createLocalStore(memoryStorage());
    const post = store.createPost({ title: '出一本高数教材，图书馆自取', body: '笔记干净，无涂画，欢迎学弟学妹。', kind: 'trade' });
    const qa = store.createQuestion({ title: '期末补考报名在哪个系统？', body: '请问下学期开学补考什么时候开放报名？', track: 'study' });
    assert.ok(store.getPostAuthor(post.id));
    assert.strictEqual(store.getPostAuthor(qa.id), null);
  });
  test('演示种子覆盖五个等级外观', () => {
    const store = Community.createLocalStore(memoryStorage());
    const map = store.getReputationMap(['seed-user-1', 'seed-user-2', 'seed-user-3', 'seed-user-4', 'seed-user-10']);
    const themes = new Set(Object.values(map).map(score => Community.levelFor(score).theme));
    assert.deepStrictEqual([...themes].sort(), ['crown', 'leaf', 'medal', 'sprout', 'star']);
  });
  test('私聊危机内容被拦截，普通消息正常发送', () => {
    const store = Community.createLocalStore(memoryStorage());
    const friend = store.requestFriend('seed-user-8', '球场边的阿哲');
    assert.throws(() => store.sendMessage(friend.conversation_id, '我真的撑不下去了，我想自杀'), /安全风险/);
    const message = store.sendMessage(friend.conversation_id, '你好，教材还在吗？');
    assert.ok(message.id);
  });
  test('私聊想念表达不被误判为危机', () => {
    const store = Community.createLocalStore(memoryStorage());
    const friend = store.requestFriend('seed-user-8', '球场边的阿哲');
    const message = store.sendMessage(friend.conversation_id, '我想死你了');
    assert.ok(message.id);
  });
  test('演示模式登录写入昵称', () => {
    const store = Community.createLocalStore(memoryStorage());
    const profile = store.login('阿哲');
    assert.strictEqual(profile.display_name, '阿哲');
    assert.strictEqual(store.user().display_name, '阿哲');
  });
  test('贡献者排行榜按声望倒序且过滤 0 分', () => {
    const store = Community.createLocalStore(memoryStorage());
    const top = store.listTopContributors(5);
    assert.ok(top.length > 0);
    assert.ok(top.every(item => item.reputation > 0));
    for (let i = 1; i < top.length; i += 1) assert.ok(top[i - 1].reputation >= top[i].reputation);
  });
  test('统一信息流 kind=all 同时包含问答与集市', () => {
    const store = Community.createLocalStore(memoryStorage());
    store.createPost({ title: '出一本高数教材，图书馆自取', body: '笔记干净，无涂画，欢迎学弟学妹。', kind: 'trade' });
    store.createQuestion({ title: '期末补考报名在哪个系统？', body: '请问下学期开学补考什么时候开放报名？', track: 'study' });
    const all = store.listQuestions({ kind: 'all', sort: 'hot' });
    const kinds = new Set(all.map(item => item.kind || 'qa'));
    assert.ok(kinds.has('qa'));
    assert.ok(['trade', 'team', 'chitchat'].some(kind => kinds.has(kind)));
  });

  test('本机社区闭环：提问 → 回答 → 投票 → 采纳 → 举报 → 审核（含反刷分校验）', () => {
    const store = Community.createLocalStore(memoryStorage());
    const question = store.createQuestion({
      title: '测试问题：如何安排复习计划',
      body: '我想验证本机社区流程是否可用，并检查回答、投票、采纳和举报。',
      track: 'study',
      tags: ['测试']
    });
    const myAnswer = store.createAnswer(question.id, {
      summary: '先列出本周任务，再按截止时间排序，最后在周末复盘。',
      steps: ['列出任务', '按截止时间排序', '周末复盘'],
      evidence: '本机测试'
    });
    // 新规则：不能给自己的答案点赞，也不能采纳自己的答案——这两条在单人本机 store 里，
    // createQuestion/createAnswer 默认都是同一个本机身份，天然就是"自己的内容"。
    assert.throws(() => store.toggleVote('answer', myAnswer.id));
    assert.throws(() => store.acceptAnswer(question.id, myAnswer.id));
    // 模拟第二个用户的回答：直接改写内部 state 的 author_id（白盒测试，真实多用户场景下
    // 这个 author_id 本来就会是另一个人的 auth.users.id）。
    const othersAnswer = store.createAnswer(question.id, {
      summary: '也可以先估算每门课复习耗时，再倒排到考试前一天。',
      steps: ['估算耗时', '倒排时间线', '留出缓冲'],
      evidence: '本机测试（模拟他人）'
    });
    const raw = store.state.answers.find(item => item.id === othersAnswer.id);
    raw.author_id = 'other-user-id';
    const vote = store.toggleVote('answer', othersAnswer.id);
    assert.strictEqual(vote.useful_count, 1);
    store.acceptAnswer(question.id, othersAnswer.id);
    const detail = store.getQuestion(question.id);
    assert.strictEqual(detail.accepted_answer_id, othersAnswer.id);
    store.reportContent('question', question.id, '测试举报');
    assert.strictEqual(store.listModeration().length, 1);
    store.moderate('question', question.id, 'hide');
    assert.strictEqual(store.getQuestion(question.id), null);
  });

  test('本机社区撤回自己的问题', () => {
    const store = Community.createLocalStore(memoryStorage());
    const question = store.createQuestion({
      title: '测试问题：撤回流程',
      body: '这条问题只用于测试作者撤回是否生效。',
      track: 'life',
      tags: ['测试']
    });
    store.withdrawQuestion(question.id);
    assert.strictEqual(store.getQuestion(question.id), null);
  });

  test('247 条校园生存手册底座完整且均含 4 步实操解法与适用边界', () => {
    require(path.join(root, 'js', 'handbook-seed.js'));
    const seed = globalThis.WCHandbookSeed;
    assert.ok(seed && Array.isArray(seed.rows), 'WCHandbookSeed 未导出 rows');
    assert.strictEqual(seed.rows.length, 247, `预期 247 条手册，实际 ${seed.rows.length}`);
    const bad = seed.rows.filter(r => !Array.isArray(r.answers) || !r.answers[0] || !Array.isArray(r.answers[0].steps) || r.answers[0].steps.length < 4 || !r.answers[0].evidence);
    assert.strictEqual(bad.length, 0, `存在缺失 4 步解法或边界的手册条目：${bad.length}`);
  });

  test('模块文案校准：appeal-helper 更正为校园申请与申诉助手', () => {
    assert.strictEqual(M.byId['appeal-helper'].name, '校园申请与申诉助手');
  });

  test('P0 交互回归护栏：广场发帖事件隔离、原生 dialog 与版权洁净', () => {
    const shell = fs.readFileSync(path.join(root, 'js', 'shell.js'), 'utf8');
    const ripple = fs.readFileSync(path.join(root, 'js', 'prism-ripple.js'), 'utf8');
    assert.ok(shell.includes("$('#feedNew').addEventListener('click', () => openFeedForm())"), '#feedNew 必须包裹箭头函数避免 PointerEvent 误入');
    assert.ok(shell.includes("dialog.setAttribute('closedby', 'any')"), '广场详情应使用原生 dialog + closedby');
    assert.ok(!ripple.includes('GPL') && !ripple.includes('Pavel Dobryakov'), '背景特效源码须为原创无第三方 GPL 版权残留');
  });

  test('v6.0 全国高校目录完整（≥125 所，含湖南文理学院与双一流）且支持动态添校', () => {
    assert.ok(Array.isArray(Community.SCHOOL_CATALOG) && Community.SCHOOL_CATALOG.length >= 125, `高校目录不足: ${(Community.SCHOOL_CATALOG || []).length}`);
    assert.ok(Community.SCHOOL_CATALOG.some(s => s.name === '湖南文理学院'), '缺少湖南文理学院');
    assert.ok(Community.SCHOOL_CATALOG.some(s => s.name === '清华大学'), '缺少清华大学');
    const store = Community.createLocalStore(memoryStorage());
    const added = store.ensureSchool('测试科技大学', '长沙');
    assert.ok(added && added.id && added.name === '测试科技大学');
    assert.strictEqual(store.ensureSchool('测试科技大学', '长沙').id, added.id);
  });

  test('v6.0 主帖与回复支持多图校验（≤3 张、过滤非图格式）与指路示范种子', () => {
    const okImg = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB';
    const q = Community.validateQuestion({
      title: '新生如何从东门走到行政楼盖章',
      body: '带图记录从东门步行到行政楼一楼大厅的最短路线和窗口位置。',
      track: 'life',
      media_urls: [okImg, okImg, okImg, okImg]
    });
    assert.strictEqual(q.media_urls.length, 3, '主帖图片超过 3 张应自动截断为 3');
    const a = Community.validateAnswer({
      summary: '附上一张手绘路线图，按图中一二三号点位走最快。',
      steps: ['进东门右转', '过银杏大道直走'],
      media_urls: [okImg]
    });
    assert.strictEqual(a.media_urls.length, 1);
    assert.throws(() => Community.validateAnswer({
      summary: '包含非法协议图片应当被拒绝校验。',
      steps: ['步骤一'],
      media_urls: ['javascript:alert(1)']
    }));
    const store = Community.createLocalStore(memoryStorage());
    assert.strictEqual(store.listQuestions({ kind: 'qa' }).length, 0, 'F-6 新站默认不应预置假演示问题');
    const createdQa = store.createQuestion({ title: '行政楼开在读证明在哪里盖章？', body: '需要办理学籍在读证明，请问具体楼层和窗口。', track: 'life', media_urls: [okImg] });
    assert.strictEqual(createdQa.media_urls.length, 1);
  });

  test('v9.1.0 论坛与广场数据源彻底解耦：新站零演示种子 + 发帖后 posts 不含 qa', () => {
    const store = Community.createLocalStore(memoryStorage());
    assert.strictEqual(store.listQuestions({ kind: 'posts' }).length, 0, 'F-6 广场默认应为空，不含演示种子帖');
    store.createPost({ title: '高数教材流转，图书馆门口自取', body: '教材干净无涂画，可送给学弟学妹。', kind: 'trade' });
    store.createQuestion({ title: '期末补考一般什么时候报名？', body: '想确认下学期开学后补考报名的时间节点。', track: 'study', kind: 'qa' });
    const posts = store.listQuestions({ kind: 'posts' });
    assert.strictEqual(posts.length, 1);
    assert.ok(posts.every(p => p.kind && p.kind !== 'qa'));
    const qas = store.listQuestions({ kind: 'qa' });
    assert.strictEqual(qas.length, 1);
    assert.ok(qas.every(q => (q.kind || 'qa') === 'qa'));
  });

  test('v9.1.0 典藏学术编辑馆 + 单一真源 + 零假数据 + 样式收口护栏', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const tpHtml = fs.readFileSync(path.join(root, 'transparency', 'index.html'), 'utf8');
    const evalHtml = fs.readFileSync(path.join(root, 'eval', 'index.html'), 'utf8');
    const tokensCss = fs.readFileSync(path.join(root, 'src', 'styles', 'tokens.css'), 'utf8');
    const motionCss = fs.readFileSync(path.join(root, 'src', 'styles', 'motion.css'), 'utf8');
    const dbJs = fs.readFileSync(path.join(root, 'src', 'lib', 'handbook-db.js'), 'utf8');
    const extraJs = fs.readFileSync(path.join(root, 'src', 'lib', 'supabase-extra.js'), 'utf8');
    const verifyJs = fs.readFileSync(path.join(root, 'src', 'components', 'verify-crowd.js'), 'utf8');
    const chainJs = fs.readFileSync(path.join(root, 'src', 'components', 'evidence-chain.js'), 'utf8');
    const sqlStats = fs.readFileSync(path.join(root, 'supabase', 'migration-v9-query-stats.sql'), 'utf8');
    const geoJson = JSON.parse(fs.readFileSync(path.join(root, 'src', 'data', 'china-provinces-geo.json'), 'utf8'));

    assert.strictEqual(pkg.version, '10.0.0', 'package.json 版本号必须统一为 10.0.0');
    assert.ok(html.includes('./src/main.js') && html.includes('data-theme="light"') && html.includes('og-cover-v9.png'), 'index.html 必须启用亮色默认主题、新版 OG 分享图与 Vite 入口');
    const staleNum = ['8', '178'].join(',');
    assert.ok(!html.includes(staleNum) && !dbJs.includes(staleNum), '严禁残留过期旧数字');
    assert.ok(tpHtml.includes('transparency-page.js') && evalHtml.includes('eval-page.js') && !tpHtml.includes('--bg:'), '透明账本与评测页必须套用主站共享框架，严禁重复定义 --bg');
    assert.ok(tokensCss.includes('#6B6A63') && tokensCss.includes('#A7A9B4') && tokensCss.includes('--focus-ring: 2px solid var(--accent)'), 'F-5 对比度与 I-10 焦点环令牌必须就位');
    assert.ok(motionCss.includes('html.js-ready .reveal-block') && motionCss.includes('prefers-reduced-motion'), 'F-7 无 JS 可见性与减动效必须生效');
    assert.ok(Array.isArray(geoJson.features) && geoJson.features.length >= 34, '必须内置高精度 34 省级行政区标准 GeoJSON');
    assert.ok(chainJs.includes('锁定学校') && chainJs.includes('锁定议题') && chainJs.includes('查找出处') && chainJs.includes('核对时效和等级') && chainJs.includes('给出答案或说明查不到'), 'I-8 全站统一 5 步证据链名称必须完整');
    assert.ok(!verifyJs.includes('migration-v8-innovations.sql') && !verifyJs.includes('WC_ENABLE_V8_TABLES'), 'H-1 页面严禁向用户展示开发者 SQL 或变量名');
    assert.ok(!dbJs.includes('edu.cn/campus/') && !dbJs.includes('buildOfflineFallbackRows') && !dbJs.includes('buildPolicyHistoryNodes'), '严禁在数据层编造断网假高校或假时间轴历史');
    assert.ok(!extraJs.includes('SEED_VERIFICATION_COUNTS') && !extraJs.includes('SEED_CONTRIBUTORS'), '严禁在众包层预置假认证数或假排行榜人名');
    assert.ok(sqlStats.includes('query_stats') && sqlStats.includes('query_stats_last_7d'), 'H-5 必须包含匿名 7 天提问统计 SQL 迁移脚本');
  });

  test('v7.0 WP1 知识新陈代谢与校园服务时刻表命中', () => {
    const Meta = require(path.join(root, 'js', 'metabolism.js'));
    assert.strictEqual(Meta.inferDecayType({ title: '菜鸟驿站快递几点关门' }), 'operational');
    assert.strictEqual(Meta.inferDecayType({ title: '奖学金评定条件是什么' }), 'annual');
    assert.strictEqual(Meta.inferDecayType({ title: '新生报到四站动线' }), 'cohort');
    const hits = Meta.matchSchedules('快递站几点关门');
    assert.ok(hits.length >= 1 && hits[0].category === 'express', '未能命中快递驿站服务时刻卡');
    const freshScore = Meta.rankScore(10, { id: 'f1', decay_type: 'operational', last_verified_at: new Date().toISOString() });
    const oldScore = Meta.rankScore(10, { id: 'f2', decay_type: 'operational', last_verified_at: new Date(Date.now() - 80 * 86400e3).toISOString() });
    assert.ok(freshScore > oldScore, '新鲜度排序应优先展示近期确认条目');
  });

  test('v7.0 WP2 证据树四级分级与冲突检测', () => {
    const Ev = require(path.join(root, 'js', 'evidence-tree.js'));
    assert.strictEqual(Ev.gradeOfSource({ guide: { title: '官方指引' } }).grade, 'A');
    assert.strictEqual(Ev.gradeOfSource({ row: { id: 'q1', accepted_answer_id: 'a1', body: '实操步骤' } }).grade, 'B');
    assert.strictEqual(Ev.gradeOfSource({ row: { id: 'q2', body: '单人经历' } }).grade, 'C');
    assert.strictEqual(Ev.gradeOfSource(null).grade, 'D');
    const conflict = Ev.detectConflict([
      { title: '图书馆开放口径甲', row: { body: '平时 22 点闭馆，提前 1 天预约' } },
      { title: '图书馆开放口径乙', row: { body: '考试周 23 点闭馆，提前 2 天预约' } }
    ]);
    assert.ok(conflict && conflict.left && conflict.right, '应检测到不同数字/时间口径冲突');
  });

  test('v7.0 WP5 群聊经验打捞器：强隐私抹除 + 离线产出 ≥2 张 C 级经验卡', () => {
    const Living = require(path.join(root, 'js', 'living-modules.js'));
    const raw = '张同学 2026/12/05 20:10:\n今年转专业先去教务处 204 盖章，11:45 午休不开门，急事找我 13800138000 或去东3栋502室。\n\n李学姐 2026/12/05 20:12:\n菜鸟驿站晚上 20:30 关门，学号 2023010402 亲测有效，邮箱 test@campus.edu.cn。';
    const san = Living.sanitizeRawChat(raw);
    assert.ok(!san.cleaned.includes('13800138000') && !san.cleaned.includes('2023010402') && !san.cleaned.includes('test@campus.edu.cn') && !san.cleaned.includes('502室'), '隐私脱敏不完整');
    assert.ok(san.totalMasked >= 4);
    const cards = Living.salvageLocally(san.cleaned);
    assert.ok(cards.length >= 2 && cards.every(c => c.trust_grade === 'C'), '离线打捞应至少产出 2 张 C 级可编辑卡片');
  });

  test('v7.0 WP9 运维加固与 WP10 治理表/Storage 校验完整', () => {
    const sql = fs.readFileSync(path.join(root, 'supabase', 'migration-v7-living-campus.sql'), 'utf8');
    const proxy = fs.readFileSync(path.join(root, 'supabase', 'functions', 'zhipu-proxy', 'index.ts'), 'utf8');
    const bkp = fs.readFileSync(path.join(root, '.github', 'workflows', 'supabase-weekly-backup.yml'), 'utf8');
    const ping = fs.readFileSync(path.join(root, '.github', 'workflows', 'keepalive-ping.yml'), 'utf8');
    assert.ok(sql.includes('create table if not exists public.orgs') && sql.includes('org_admins') && sql.includes('campus_scope'), '缺少 WP10 高校治理三表');
    assert.ok(sql.includes('campus-media') && sql.includes('transparency_summary'), '缺少 Storage bucket 或透明视图');
    assert.ok(proxy.includes('429') && proxy.includes('consume_rate_limit'), 'zhipu-proxy 缺少双层限流与 429 提示');
    assert.ok(bkp.includes('pg_dump') && ping.includes('/transparency/'), '缺少每周备份或保活 ping 工作流');
    const okStorage = 'https://lwlbhfjfivczrhfmgwnw.supabase.co/storage/v1/object/public/campus-media/uploads/2026-12-06/demo.webp';
    assert.strictEqual(Community.validateQuestion({ title: '测试 Storage 附图校验通过', body: '验证 Storage 公共 URL 可以安全通过社区多图校验规则。', track: 'life', media_urls: [okStorage] }).media_urls[0], okStorage);
  });

  test('v9.2.0 全量修复护栏（v3.1 清单 19 项关键缺陷静态与逻辑验证）', () => {
    const componentsCss = fs.readFileSync(path.join(root, 'src', 'styles', 'components.css'), 'utf8');
    const baseCss = fs.readFileSync(path.join(root, 'src', 'styles', 'base.css'), 'utf8');
    const aiJs = fs.readFileSync(path.join(root, 'src', 'components', 'ai-answer.js'), 'utf8');
    const answerHelpersJs = fs.readFileSync(path.join(root, 'src', 'lib', 'answer-helpers.js'), 'utf8');
    const diffJs = fs.readFileSync(path.join(root, 'src', 'components', 'policy-diff.js'), 'utf8');
    const choreoJs = fs.readFileSync(path.join(root, 'src', 'components', 'scroll-choreography.js'), 'utf8');
    const intentJs = fs.readFileSync(path.join(root, 'src', 'lib', 'intent.js'), 'utf8');
    const commViewsJs = fs.readFileSync(path.join(root, 'src', 'pages', 'community-views.js'), 'utf8');
    const hbJs = fs.readFileSync(path.join(root, 'src', 'pages', 'handbook.js'), 'utf8');
    const evalJs = fs.readFileSync(path.join(root, 'src', 'eval-page.js'), 'utf8');
    const sqlComm = fs.readFileSync(path.join(root, 'supabase', 'migration-v9.2-community-posts.sql'), 'utf8');

    // P0-04: .timeline-track 必须具备横向/纵向布局
    assert.ok(componentsCss.includes('.timeline-track {') && componentsCss.includes('display: flex'), 'P0-04 缺少 .timeline-track 布局 CSS');
    // P1-07: 全站锚点偏移必须存在
    assert.ok(baseCss.includes('scroll-margin-top: calc(var(--nav-height) + 16px)'), 'P1-07 缺少全站通用锚点偏移');
    assert.ok(diffJs.includes('id="policyDiffHeading"'), 'P1-07 Diff 标题缺少 id');
    // P0-06: 禁止硬编码 66 项议题；手册分类必须包含其他/未分类汇总
    assert.ok(!diffJs.includes('66 项议题'), 'P0-06 Diff 仍残留 66 项议题硬编码');
    assert.ok(hbJs.includes('data-hb-cat-expand') && hbJs.includes('展开其余'), 'P0-06 手册分类缺少「展开其余 N 类」入口（不再把 12 个分类合并成“其他/未分类”）');
    // P2-02: 路由策略无旧情绪天气预报文案
    assert.ok(!intentJs.includes('情绪天气预报'), 'P2-02 intent.js 残留旧文案');
    // P2-03: 首页五步演示不得将西藏大学与 jwc.scau.edu.cn 混配
    assert.ok(!(choreoJs.includes('西藏大学') && choreoJs.includes('jwc.scau.edu.cn')), 'P2-03 首页五步演示存在学校与域名错配');
    // P0-02 & P1-03: 拒答分支含发帖求助按钮并传 draftSchool / draftType=help
    assert.ok(aiJs.includes('发帖求助：把已核查范围告诉同学') && aiJs.includes("draftType: 'help'") && aiJs.includes('draftSchool:'), 'P0-02/P1-03 拒答求助或学校预填缺失');
    assert.ok(commViewsJs.includes('draftSchoolFromQuery') && commViewsJs.includes('data-pkind="help"'), 'P0-02/P1-03 社区缺少求助分类或学校来源提示');
    // P0-03: SEED_SCHEDULES 必须零假核验人与零虚构具体校内地址
    const Meta = require(path.join(root, 'js', 'metabolism.js'));
    assert.ok(Meta.SEED_SCHEDULES.every(s => s.is_demo === true && s.verified_count === 0 && !s.verifier_cohort), 'P0-03 SEED_SCHEDULES 存在未清零的假核验人或核验次数');
    assert.ok(Meta.SEED_SCHEDULES.every(s => !/南大门站点|生活区北侧商业街一层|东区学生一食堂/.test(s.location)), 'P0-03 SEED_SCHEDULES 残留不可核实具体地址');
    // P1-08: recordProblem 必须完整保存 answer / evidence / confidence / model，并支持导出导入
    const Living = require(path.join(root, 'js', 'living-modules.js'));
    const origLS = globalThis.localStorage;
    const mem = memoryStorage();
    globalThis.localStorage = mem;
    try {
      const saved = Living.recordProblem('浙江大学 转专业', '转专业准备', {
        school: '浙江大学',
        refused: false,
        answer: { lead: '核心结论测试', steps: [{ title: '步骤1', detail: '内容1', grade: 'A' }] },
        evidence: [{ id: 'ev1', school: '浙江大学', title: '转专业准备', grade: 'A', trustScore: 95, source_url: 'https://bksy.zju.edu.cn/' }],
        confidence: 95,
        model: 'glm-4-flash'
      });
      assert.ok(saved && saved.id && saved.answer && saved.answer.lead === '核心结论测试' && saved.evidence.length === 1 && saved.confidence === 95, 'P1-08 recordProblem 未完整保存回答与证据快照');
      const fetched = Living.getProblemById(saved.id);
      assert.strictEqual(fetched.model, 'glm-4-flash');
      const exported = Living.exportProblemArchiveJson();
      Living.clearProblemArchive();
      assert.strictEqual(Living.loadProblemArchive().length, 0);
      const imp = Living.importProblemArchiveJson(exported);
      assert.strictEqual(imp.total, 1);
    } finally {
      globalThis.localStorage = origLS;
    }
    // P1-10 & P2-01 & P2-06: 移动端 details 折叠、结果页学校差异提示、跳过反问进度条
    assert.ok(aiJs.includes('ai-steps-disclosure') && aiJs.includes('renderQuerySchoolText') && (aiJs.includes('本次查询：') || answerHelpersJs.includes('本次查询：')) && aiJs.includes('正在核对：'), 'P1-10/P2-01/P2-06 关键能力缺失');
    // P2-05 & P1-09: 评测页加载 cases.json 与社区共享表 SQL 存在
    assert.ok(evalJs.includes("./cases.json") && evalJs.includes('boundary-failures-slot'), 'P2-05 评测页缺少 cases.json 核验或边界失败样例');
    assert.ok(sqlComm.includes('create table if not exists public.community_posts') && sqlComm.includes('add_community_reply'), 'P1-09 缺少社区共享表迁移 SQL');
  });

  test('v9.2.0 v4 审计 6 项修复护栏（N-01 ~ N-06 + 动态校数统一口径）', () => {
    // N-01: 前端换行归一化 + SQL E'...' 语法与幂等清洗
    const storeJs = fs.readFileSync(path.join(root, 'src', 'lib', 'community-store.js'), 'utf8');
    const sqlComm = fs.readFileSync(path.join(root, 'supabase', 'migration-v9.2-community-posts.sql'), 'utf8');
    assert.ok(storeJs.includes('export function normalizeTextNewlines') && storeJs.includes("replace(/\\\\n/g, '\\n')"), 'N-01 community-store 缺少字面 \\n 归一化');
    assert.ok(storeJs.includes('or=(channel.eq.plaza,and(channel.eq.forum,post_type.eq.help))'), 'N-01 云端广场须合并传承馆求助帖');
    assert.ok(sqlComm.includes("E'1. 可先在紫荆e站") && sqlComm.includes("strpos(body, E'\\\\n') > 0"), 'N-01 SQL 脚本须使用 E 转义串并含幂等清洗语句');

    // N-02: 247 篇手册目录保鲜周期四层全非零且精确求和 247
    require(path.join(root, 'js', 'handbook-seed.js'));
    const Meta = require(path.join(root, 'js', 'metabolism.js'));
    assert.strictEqual(typeof Meta.inferDecayType, 'function', 'N-02 缺少 WCMetabolism.inferDecayType');
    assert.strictEqual(Meta.inferCategory, Meta.inferDecayType, 'N-02 缺少兼容别名 inferCategory');
    const counts = { operational: 0, annual: 0, cohort: 0, permanent: 0 };
    for (const row of globalThis.WCHandbookSeed.rows) {
      const cat = Meta.inferDecayType(row);
      assert.ok(Object.prototype.hasOwnProperty.call(counts, cat), `未知保鲜层分类: ${cat}`);
      counts[cat] += 1;
    }
    const sumLayers = counts.operational + counts.annual + counts.cohort + counts.permanent;
    assert.strictEqual(sumLayers, 247, `四层保鲜总计应为 247，实际 ${sumLayers}`);
    assert.ok(counts.operational > 0 && counts.annual > 0 && counts.cohort > 0 && counts.permanent > 0, `四层保鲜分布不得出现 0 项: ${JSON.stringify(counts)}`);

    // N-03: 关键 UI 与数据组件严禁写死过时校数（剔除注释后检查）
    const stripComments = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    const staleRe = /(139\s*校|148\s*校|142\s*校|130\s*校|168\s*[校所])/;
    const checkedFiles = [
      'src/components/conflict-map.js',
      'src/components/timeline.js',
      'src/components/hero-workbench.js',
      'src/components/command-palette.js',
      'src/components/school-score.js',
      'src/components/school-switcher.js',
      'src/components/verify-crowd.js',
      'src/lib/handbook-db.js',
      'src/lib/intent.js'
    ];
    for (const rel of checkedFiles) {
      const clean = stripComments(fs.readFileSync(path.join(root, rel), 'utf8'));
      assert.ok(!staleRe.test(clean), `N-03 ${rel} 仍含硬编码过时校数: ${(clean.match(staleRe) || [])[0]}`);
    }

    // N-04: index.html meta 描述严禁硬编码 15,532
    const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    assert.ok(!indexHtml.includes('15,532'), 'N-04 index.html 仍残留硬编码 15,532');

    // N-05: 参赛帖文档对齐最新口径且含 4 步核对清单
    const subDoc = fs.readFileSync(path.join(root, 'docs', 'submission', 'topic-609750-v9.2-update.md'), 'utf8');
    assert.ok(subDoc.includes('发布前 4 步核对清单') && (subDoc.includes('40,485') || subDoc.includes('15,800+')) && !subDoc.includes('WisdomCampus-v9.2-demo-720p.mp4'), 'N-05 参赛帖文档未对齐最新版本');

    // N-06: robots.txt 与 404.html 存在且由 vite.config.js 复制进 dist
    const robotsTxt = fs.readFileSync(path.join(root, 'robots.txt'), 'utf8');
    const viteCfg = fs.readFileSync(path.join(root, 'vite.config.js'), 'utf8');
    assert.ok(robotsTxt.includes('User-agent: *') && robotsTxt.includes('Allow: /'), 'N-06 robots.txt 内容不完整');
    assert.ok(viteCfg.includes("'robots.txt'") && viteCfg.includes("'404.html'"), 'N-06 vite.config.js 未配置拷贝 robots.txt 与 404.html');
  });

  test('v9.3 冲奖体验加固护栏（SEO/OG、404、地图0宽自愈、README、1200 token、去焦虑文案）', () => {
    const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const page404 = fs.readFileSync(path.join(root, '404.html'), 'utf8');
    const readmeMd = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
    const proxyTs = fs.readFileSync(path.join(root, 'supabase', 'functions', 'zhipu-proxy', 'index.ts'), 'utf8');
    const mapJs = fs.readFileSync(path.join(root, 'src', 'components', 'conflict-map.js'), 'utf8');
    const homeJs = fs.readFileSync(path.join(root, 'src', 'pages', 'home.js'), 'utf8');
    const aiJs = fs.readFileSync(path.join(root, 'src', 'components', 'ai-answer.js'), 'utf8');

    assert.ok(indexHtml.includes('rel="canonical"'), 'index.html 缺少 canonical');
    assert.ok(indexHtml.includes('property="og:image" content="https://') && indexHtml.includes('og:image:width') && indexHtml.includes('name="twitter:card"'), 'index.html 缺少完整 OG/Twitter 大图卡 meta');
    assert.ok(page404.includes('HTTP 404') && page404.includes('回到首页查校规'), '404.html 内容不完整');
    assert.ok(readmeMd.includes('冲奖证据与提交材料') && readmeMd.includes('365 所高校'), 'README.md 缺少冲奖证据与最新口径');
    assert.ok(proxyTs.includes("Deno.env.get('AI_MAX_TOKENS') || 1200"), 'zhipu-proxy 默认 max_tokens 未放宽至 1200');
    assert.ok(mapJs.includes('ResizeObserver') && homeJs.includes('ResizeObserver'), '地图组件缺少 ResizeObserver 0 宽自愈');
    assert.ok(!aiJs.includes('网络偏慢，仍在核对'), 'ai-answer.js 仍残留「网络偏慢，仍在核对」文案');
    assert.ok(aiJs.includes('buildGroundedDraft') && aiJs.includes('fetchAiEnhancement') && !aiJs.includes('办理步骤 ${idx + 1}'), 'ai-answer.js 未启用真库秒出或精准分句规则');
    assert.ok(homeJs.includes('getSchoolPickerList') && !homeJs.includes('slice(0, 48)'), 'home.js 第4屏小地图仍残留前48城硬截断');
    assert.ok(homeJs.includes('搜校规：转专业、四六级'), 'home.js 缺少窄屏精简占位符防截断');
    assert.ok(fs.existsSync(path.join(root, 'src', 'lib', 'share-card.js')) && aiJs.includes('askShareCardBtn'), '缺少批注分享卡片图导出功能');
    assert.ok(fs.readFileSync(path.join(root, 'src', 'pages', 'handbook.js'), 'utf8').includes('stream: true'), '4 个 AI 工具未启用 SSE 流式输出');
    assert.ok(fs.existsSync(path.join(root, 'eval', 'refusal-eval-results.json')), '缺少 120 题拒答评测结果 JSON');
  });

  await new Promise(resolve => setTimeout(resolve, 30));

  const passed = results.filter(item => item.ok).length;
  const failed = results.length - passed;
  const payload = { generatedAt: new Date().toISOString(), passed, failed, total: results.length, results };
  fs.writeFileSync(path.join(__dirname, 'logic-results.json'), JSON.stringify(payload, null, 2));
  console.log(JSON.stringify({ passed, failed, total: results.length }));
  if (failed) {
    results.filter(item => !item.ok).forEach(item => console.error(`FAIL ${item.name}: ${item.error}`));
    process.exit(1);
  }
}

main();
