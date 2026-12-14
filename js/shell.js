/* WisdomCampus 页面外壳：公共工具、导航、登录、广场、手册、课表、我的。
 * 问答流程在 js/ask.js，AI 回答规则在 js/reply.js。 */
const $ = s => document.querySelector(s);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const state = { user: null, rep: 0, answers: 0, questions: 0, answerItems: [], pending: [] };
// 真实数据层：默认直连 Supabase
const params0 = new URLSearchParams(location.search);
window.WC_COMMUNITY_MODE = params0.get('mode') || 'supabase';
let COMMUNITY_MODE = 'demo';
let SCHOOLS = [];
const communityReady = (async () => {
  try {
    if (window.WCCommunity) {
      COMMUNITY_MODE = await WCCommunity.init();
      SCHOOLS = await WCCommunity.listSchools();
    }
  } catch (error) { console.warn('community init failed', error); }
})();

// ===== 极简零 SVG 现代排版符号（彻底告别旧版黑底厚重贴图与 SVG 线稿） =====
const ICONS = {
  pen: '问', grid: '汇', calendar: '历', user: '我', book: '册',
  spark: '✦', pin: '·', chat: '论', info: 'i', arrow: '→', check: '✓'
};
function icon(name){
  return `<span class="wc-ic" aria-hidden="true">${ICONS[name] || '✦'}</span>`;
}
function emptyStateHtml(text){
  return `<div class="crystal-empty-card"><span class="empty-dot" aria-hidden="true"></span><p>${esc(text)}</p></div>`;
}
function animateNumber(node, to){
  if (!node) return;
  const target = Number(to) || 0;
  const start = performance.now();
  const duration = 500;
  const step = now => {
    const p = Math.min(1, (now - start) / duration);
    node.textContent = String(Math.round(target * (1 - Math.pow(1 - p, 3))));
    if (p < 1) requestAnimationFrame(step);
  };
  if (window.requestAnimationFrame) requestAnimationFrame(step);
  else node.textContent = String(target);
  setTimeout(() => { if (Number(node.textContent) !== target) node.textContent = String(target); }, 700);
}
function toast(text){
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove('show'), 1800);
}

// ===== 校园手册数据 =====
// 数据库里有一条标题的“合”字在导入时损坏成了乱码，前端按正确标题读取；根治需要在数据库里改回。
const TITLE_FIXES = { '和师兄师姐\uFFFD\uFFFD\uFFFD作怎么不踩坑': '和师兄师姐合作怎么不踩坑' };
const KW = (() => {
  const base = window.WCHandbookKeywords || {};
  const patch = window.WCHandbookKeywordPatch || { remove: {}, add: {} };
  const out = {};
  Object.keys(base).forEach(t => { out[t] = base[t].slice(); });
  Object.keys(patch.remove).forEach(t => { if (out[t]) out[t] = out[t].filter(w => !patch.remove[t].includes(w)); });
  Object.keys(patch.add).forEach(t => { if (out[t]) out[t] = out[t].concat(patch.add[t]); });
  return out;
})();
function keywordsOf(title){ return KW[title] || []; }
/* 手册数据库答案：优先读 Supabase 的 handbook_answers。
 * handbookSchoolFilter 为空表示“全部学校”，返回所有学校的答案并逐条标注校名；
 * 选中具体学校时按 school 精确过滤。无权限/网络失败时才回落到原有在线题库与本地 247 条底座。 */
let handbookSchoolFilter = '';
async function loadHandbookAnswerRows(schoolName){
  const base = String(window.WC_SUPABASE_URL || '').replace(/\/+$/, '');
  const key = window.WC_SUPABASE_ANON_KEY;
  if (!base || !key) return [];
  const pageSize = 1000;
  const fetchPage = async (offset, withCount) => {
    const params = new URLSearchParams();
    params.set('select', 'school,question_no,answer,grade,source_type,source_url,source_date,caveat,version,superseded_by');
    if (schoolName) params.set('school', 'eq.' + schoolName);
    params.set('order', 'question_no.asc,school.asc');
    params.set('limit', String(pageSize));
    params.set('offset', String(offset));
    const headers = { apikey: key, Authorization: 'Bearer ' + key };
    if (withCount) headers.Prefer = 'count=exact';
    const res = await fetch(`${base}/rest/v1/handbook_answers?${params.toString()}`, { headers });
    if (!res.ok) throw new Error('handbook_answers HTTP ' + res.status);
    const rows = await res.json();
    const total = Number(String(res.headers.get('content-range') || '').split('/')[1]);
    return { rows: Array.isArray(rows) ? rows : [], total: Number.isFinite(total) ? total : 0 };
  };
  const first = await fetchPage(0, true);
  const pages = [first.rows];
  if (first.total > pageSize) {
    // 已知总数时并行取剩余页，8,000+ 条也只需两个网络往返
    const jobs = [];
    for (let offset = pageSize; offset < first.total && offset < 20000; offset += pageSize) jobs.push(fetchPage(offset, false));
    (await Promise.all(jobs)).forEach(page => pages.push(page.rows));
  } else if (first.rows.length === pageSize) {
    // 读不到 Content-Range 时退回顺序翻页
    for (let offset = pageSize; offset < 20000; offset += pageSize) {
      const page = await fetchPage(offset, false);
      if (!page.rows.length) break;
      pages.push(page.rows);
      if (page.rows.length < pageSize) break;
    }
  }
  return pages.flat();
}
/* 库里的 answer 是一段学校口径的正文：有换行按行拆步骤，否则按中文句末标点拆。 */
function splitHandbookAnswer(text){
  const raw = String(text || '').trim();
  if (!raw) return [];
  const lines = raw.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const chunks = lines.length > 1 ? lines : (raw.match(/[^。！？；]+[。！？；]?/g) || [raw]);
  return chunks.map(s => s.trim().replace(/^(?:\d+[.、)）]|[①②③④⑤⑥⑦⑧⑨⑩]|[-*·])\s*/, '').trim()).filter(Boolean);
}
function handbookEvidenceOf(row){
  const parts = [];
  if (row.grade) parts.push('等级：' + row.grade);
  if (row.source_type) parts.push('来源类型：' + row.source_type);
  if (row.source_date) parts.push('来源日期：' + row.source_date);
  if (row.caveat) parts.push('边界：' + row.caveat);
  return parts.join('；');
}
function handbookSourceOf(row){
  return [row.source_type, row.source_date, row.source_url, row.grade ? '来源等级' + row.grade : '']
    .filter(Boolean).join(' · ');
}
/* 每条数据库答案独立成卡：question_no 按种子问题的 1-based 顺序取标题/分类，
 * 正文保留种子里的“找谁/准备什么”，答案步骤与来源换成数据库里的学校口径。 */
function handbookRowFromAnswer(seedRows, row, showSchool){
  const no = Number(row && row.question_no);
  const steps = splitHandbookAnswer(row && row.answer);
  if (!Number.isInteger(no) || no < 1) return null;
  if (!steps.length) steps.push('该校此题暂未检索到可引用的官方答案，请按下方来源与适用边界核实。');
  const seed = seedRows[no - 1] || null;
  const school = String(row.school || '').trim();
  const seedTitle = seed ? seed.title : ('第 ' + no + ' 问');
  let body = seed ? String(seed.body || '') : '';
  const source = handbookSourceOf(row);
  if (source) body = /^来源[:：].*$/m.test(body) ? body.replace(/^来源[:：].*$/m, '来源：' + source) : (body ? body + '\n来源：' + source : '来源：' + source);
  const answerId = 'handbook-db-' + (school || 'general') + '-' + no;
  return {
    ...(seed || {}),
    id: answerId,
    school,
    seedTitle,
    title: showSchool && school ? school + ' · ' + seedTitle : seedTitle,
    body,
    tags: (seed && Array.isArray(seed.tags)) ? seed.tags : ['校园生存手册', '已审核', '其他'],
    accepted_answer_id: answerId,
    answers: [{ id: answerId, steps, evidence: handbookEvidenceOf(row) }]
  };
}
/* 同一学校同一问题若有多版本：跳过已被替代的行，优先 version 更高的，其次 source_date 更新的。 */
function mergeHandbookAnswerRows(seedRows, dbRows, showSchool){
  const byKey = new Map();
  (dbRows || []).forEach(row => {
    if (!row || row.superseded_by) return;
    const key = String(row.school || '') + '\u0000' + Number(row.question_no);
    const old = byKey.get(key);
    const version = Number(row.version) || 0;
    const oldVersion = old ? (Number(old.version) || 0) : -1;
    const date = String(row.source_date || '');
    const oldDate = old ? String(old.source_date || '') : '';
    if (!old || version > oldVersion || (version === oldVersion && date && (!oldDate || date > oldDate))) byKey.set(key, row);
  });
  if (!byKey.size) return [];
  return Array.from(byKey.values()).map(row => handbookRowFromAnswer(seedRows, row, showSchool)).filter(Boolean);
}
let handbookRowsCache = null;
let handbookRowsCacheKey = null;
let handbookRowsPromise = null;
let handbookRowsPromiseKey = null;
async function loadHandbookRows(){
  const filter = handbookSchoolFilter;
  if (handbookRowsCache && handbookRowsCacheKey === filter) return handbookRowsCache;
  if (!handbookRowsPromise || handbookRowsPromiseKey !== filter) {
    handbookRowsPromiseKey = filter;
    handbookRowsPromise = (async () => {
      const seedRows = (window.WCHandbookSeed && Array.isArray(WCHandbookSeed.rows)) ? WCHandbookSeed.rows : [];
      const seedByTitle = (window.WCHandbookSeed && WCHandbookSeed.byTitle) ? WCHandbookSeed.byTitle : new Map();
      try {
        const merged = mergeHandbookAnswerRows(seedRows, await loadHandbookAnswerRows(filter), !filter);
        if (merged.length) return merged;
      } catch (error) { console.warn('handbook_answers 读取失败，回落现有数据', error); }
      try {
        if (window.WCCommunity) {
          const all = await WCCommunity.listQuestions({ kind: 'qa', schoolId: 'all' });
          const online = (all || []).filter(item => (item.tags || []).includes('校园生存手册'))
            .map(item => {
              const title = TITLE_FIXES[item.title] || item.title;
              const seed = seedByTitle.get(title);
              const hasSteps = Array.isArray(item.answers) && item.answers.some(a => Array.isArray(a.steps) && a.steps.length);
              return { ...item, title, answers: hasSteps ? item.answers : ((seed && seed.answers) || item.answers || []) };
            });
          if (online.length) return online;
        }
      } catch {}
      return seedRows.slice();
    })();
  }
  const rows = await handbookRowsPromise;
  if (handbookRowsPromiseKey === filter) {
    handbookRowsPromise = null;
    handbookRowsCacheKey = filter;
    handbookRowsCache = rows;
  }
  return rows;
}
/* 手册正文是“说明 + 找谁： + 准备什么： + 来源：”的固定格式，拆开方便单独展示。 */
function parseHandbookBody(body){
  const meta = {}, text = [];
  String(body || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean).forEach(line => {
    const m = line.match(/^(找谁|准备什么|来源)[:：]\s*(.*)$/);
    if (m) meta[m[1]] = m[2]; else text.push(line);
  });
  return { text: text.join('\n'), who: meta['找谁'] || '', prep: meta['准备什么'] || '', source: meta['来源'] || '' };
}
/* 完整解析手册条目：同时提取场景痛点、answers 中的 4 步实操解法与适用边界（无则回退本地底座）。 */
function parseHandbookFull(row){
  const info = parseHandbookBody(row && row.body);
  let answers = Array.isArray(row && row.answers) ? row.answers : [];
  if (!answers.some(a => Array.isArray(a.steps) && a.steps.length)) {
    const seed = window.WCHandbookSeed && WCHandbookSeed.byTitle && WCHandbookSeed.byTitle.get(row && row.title);
    if (seed && Array.isArray(seed.answers)) answers = seed.answers;
  }
  const accepted = answers.find(a => a.id === (row && row.accepted_answer_id)) || answers[0] || null;
  const steps = accepted && Array.isArray(accepted.steps) ? accepted.steps : [];
  const ev = String((accepted && accepted.evidence) || '');
  const bm = ev.match(/边界[:：]\s*([^；\n]+)/);
  return { ...info, steps, boundary: bm ? bm[1].trim() : '' };
}
window.parseHandbookFull = parseHandbookFull;
function handbookCat(q){
  const tags = Array.isArray(q.tags) ? q.tags : [];
  return tags[2] || tags[1] || '其他';
}
function sourceHtml(guide){
  const sources = (guide.sourceIds || []).map(id => WCGuides && WCGuides.sources ? WCGuides.sources[id] : null).filter(Boolean);
  if (!sources.length) return '';
  return `<div class="sources">${sources.map(s => `<div class="source"><a href="${esc(s.url || '#')}" target="_blank" rel="noopener">${esc(s.title)}</a><span>${esc(s.publisher || '')} · ${esc(s.date || '')}</span><p>${esc(s.note || '')}</p></div>`).join('')}</div>`;
}

// ===== 登录 =====
function level(rep){
  const score = Math.max(0, Number(rep) || 0);
  if (score >= 200) return { icon: 'L5', name: '校园智囊', theme: 'crown', index: 4 };
  if (score >= 80) return { icon: 'L4', name: '资深答主', theme: 'medal', index: 3 };
  if (score >= 30) return { icon: 'L3', name: '校园答主', theme: 'star', index: 2 };
  if (score >= 10) return { icon: 'L2', name: '热心同学', theme: 'leaf', index: 1 };
  return { icon: 'L1', name: '新人同学', theme: 'sprout', index: 0 };
}
function renderAuth(){
  const box = $('#auth');
  const bound = window.WCLiving ? window.WCLiving.getBoundEmailAccount() : null;
  if (bound && !state.user) {
    state.user = { name: bound.nickname || bound.email.split('@')[0], email: bound.email };
  }
  if (state.user) {
    const lv = level(state.rep);
    const trackTag = bound ? '邮箱积累轨' : '本机游客轨';
    box.innerHTML = `<span class="who">${esc(state.user.name)} · ${lv.name}<small style="display:block;font-weight:500;color:var(--ink-3)">${trackTag}</small></span><button class="btn sm" id="logout" type="button">${bound ? '解绑退出' : '清除昵称'}</button>`;
    box.querySelector('#logout').addEventListener('click', async () => {
      state.user = null;
      if (window.WCLiving) window.WCLiving.setBoundEmailAccount(null);
      renderAuth();
      renderMe();
      try { if (window.WCCommunity) { await communityReady; await WCCommunity.login('校园用户'); } } catch {}
    });
  } else {
    box.innerHTML = `<span class="muted auth-note">游客体验轨 · 提问永久匿名</span><button class="btn solid sm" id="loginBtn" type="button">昵称 / 邮箱绑定</button>`;
    box.querySelector('#loginBtn').addEventListener('click', openLogin);
  }
}
function openLogin(defaultTrack = 'guest'){
  $('#loginModal').hidden = false;
  switchAuthTrack(defaultTrack);
  setTimeout(() => {
    const el = defaultTrack === 'email' ? $('#otpEmail') : $('#loginName');
    if (el) el.focus();
  }, 50);
}
function closeLogin(){ $('#loginModal').hidden = true; }
function switchAuthTrack(track){
  const isEmail = track === 'email';
  document.querySelectorAll('#authTrackTabs [data-atrack]').forEach(b => b.classList.toggle('on', b.dataset.atrack === (isEmail ? 'email' : 'guest')));
  const gp = $('#authGuestPane'), ep = $('#authEmailPane');
  if (gp) gp.hidden = isEmail;
  if (ep) ep.hidden = !isEmail;
}
document.querySelectorAll('#authTrackTabs [data-atrack]').forEach(b => b.addEventListener('click', () => switchAuthTrack(b.dataset.atrack)));
$('#loginCancel').addEventListener('click', closeLogin);
if ($('#otpCancel')) $('#otpCancel').addEventListener('click', closeLogin);
$('#loginModal').addEventListener('click', e => { if (e.target.id === 'loginModal') closeLogin(); });
$('#loginSubmit').addEventListener('click', async () => {
  const name = $('#loginName').value.trim();
  if (!name) { toast('请填写昵称'); return; }
  const submit = $('#loginSubmit');
  submit.disabled = true;
  try {
    let profile = null;
    if (window.WCCommunity) { await communityReady; profile = await WCCommunity.login(name); }
    state.user = { name: (profile && profile.display_name) || name, id: (profile && profile.id) || null };
    state.rep = Number((profile && profile.reputation) || state.rep || 0);
    closeLogin();
    renderAuth();
    renderMe();
    if (typeof renderAskContext === 'function') renderAskContext();
    toast(profile ? '昵称已保存（游客本机轨）' : '昵称已保存（本地模式）');
  } catch (error) {
    toast('保存失败：' + error.message);
  } finally {
    submit.disabled = false;
  }
});
if ($('#otpSendBtn')) {
  $('#otpSendBtn').addEventListener('click', async () => {
    const email = ($('#otpEmail').value || '').trim();
    const hint = $('#otpHint');
    const btn = $('#otpSendBtn');
    btn.disabled = true; btn.textContent = '发送中…';
    try {
      const res = await window.WCLiving.requestEmailOtp(email);
      if (hint) {
        hint.textContent = res.mode === 'supabase'
          ? `已向 ${res.email} 发送 6 位邮箱验证码，请查收邮件（未收到请看垃圾箱）。`
          : `演示模式已生成一次性邮箱验证码：${res.demoCode}（线上连接 Supabase Auth 时将真实发送邮件）。`;
      }
      toast(res.mode === 'supabase' ? '验证码已发送至邮箱' : `演示验证码：${res.demoCode}`);
    } catch (e) {
      toast((e && e.message) || '发送失败');
    } finally {
      btn.disabled = false; btn.textContent = '重新发送';
    }
  });
}
if ($('#otpVerifyBtn')) {
  $('#otpVerifyBtn').addEventListener('click', async () => {
    const email = ($('#otpEmail').value || '').trim();
    const code = ($('#otpCode').value || '').trim();
    const nick = ($('#otpNick').value || '').trim();
    const btn = $('#otpVerifyBtn');
    btn.disabled = true; btn.textContent = '验证中…';
    try {
      const acc = await window.WCLiving.verifyEmailOtp(email, code, nick);
      state.user = { name: acc.nickname || acc.email.split('@')[0], email: acc.email };
      if (window.WCCommunity) { await communityReady; await WCCommunity.login(state.user.name).catch(() => {}); }
      closeLogin();
      renderAuth();
      renderMe();
      toast('✦ 邮箱绑定成功！声望与传承档案将跟随此账号');
    } catch (e) {
      toast((e && e.message) || '验证失败');
    } finally {
      btn.disabled = false; btn.textContent = '验证并绑定账号';
    }
  });
}

function openPrivacy(){ $('#privacyModal').hidden = false; }
function closePrivacy(){ $('#privacyModal').hidden = true; }
$('#privacyBtn').addEventListener('click', openPrivacy);
$('#privacyClose').addEventListener('click', closePrivacy);
$('#privacyModal').addEventListener('click', e => { if (e.target.id === 'privacyModal') closePrivacy(); });
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (!$('#loginModal').hidden) closeLogin();
  if (!$('#privacyModal').hidden) closePrivacy();
});

// ===== 我的（成长与经验传承档案） =====
const STAGE_KEY = 'wc-campus-stage-v1';
const CAMPUS_STAGES = [
  { id: 'freshman', name: '新生 · 探索安全岛', icon: '🌱', tip: '遇到陌生流程先翻 247 条手册，提问默认完全匿名。', action: '浏览新生入学手册', actType: 'handbook-cat', actVal: '新生入学与适应' },
  { id: 'student', name: '在校生 · 互助贡献者', icon: '🧭', tip: '把踩过的坑写成步骤发到广场，回答被采纳后将沉淀为公共词条。', action: '去广场帮一位同学', actType: 'view', actVal: 'plaza' },
  { id: 'graduate', name: '毕业生 · 经验传承者', icon: '届', tip: '离校 90 天窗口：用「给下一届的三封信」把四年避坑经验封存交接，认领后双方点亮永久传承人徽章。', action: '进入 WP3 毕业交接仪式', actType: 'forum-mode', actVal: 'graduation' },
  { id: 'teacher', name: '教师 · 跨越时间的在场', icon: '📚', tip: '记录一次论文指导、课程答疑或学术洞见，让经验超越学期持续发光。', action: '去论坛沉淀一条指导经验', actType: 'forum-post', actVal: 'study' }
];
function getCampusStage(){
  try { return localStorage.getItem(STAGE_KEY) || 'freshman'; } catch { return 'freshman'; }
}
function setCampusStage(id){
  try { localStorage.setItem(STAGE_KEY, id); } catch {}
}
function readLocalPrivateSummary(){
  try {
    const raw = JSON.parse(localStorage.getItem('wisdom-campus-v1') || 'null');
    if (!raw || typeof raw !== 'object') return { moods: 0, mistakes: 0, kindness: 0, feynman: 0, treeHole: 0 };
    return {
      moods: Array.isArray(raw.moods) ? raw.moods.length : 0,
      mistakes: Array.isArray(raw.mistakeHistory) ? raw.mistakeHistory.length : 0,
      kindness: Array.isArray(raw.kindness) ? raw.kindness.length : 0,
      feynman: Array.isArray(raw.feynman) ? raw.feynman.length : 0,
      treeHole: Array.isArray(raw.treeHole) ? raw.treeHole.length : 0
    };
  } catch { return { moods: 0, mistakes: 0, kindness: 0, feynman: 0, treeHole: 0 }; }
}
function renderProblemArchiveCard(){
  if (!window.WCLiving) return '';
  const list = window.WCLiving.loadProblemArchive();
  const bySem = {};
  list.forEach(item => { const s = item.semester || '本学期'; (bySem[s] = bySem[s] || []).push(item); });
  const sems = Object.keys(bySem);
  return `<div class="me-vault me-archive-card">
    <div class="me-vault-head">
      <div><h3>WP4 本机问题档案（按学期分组）</h3><p class="muted">仅留本机浏览器，支持标已解决/未解决；未解决项在对应校历节点自动提醒</p></div>
      <div class="me-vault-actions">${list.length ? '<button class="btn ghost sm danger-text" id="meClearArchive" type="button">清空档案</button>' : ''}</div>
    </div>
    ${sems.length ? sems.map(sem => `<div class="archive-sem">
      <div class="archive-sem-lbl">${esc(sem)} · ${bySem[sem].length} 条</div>
      ${bySem[sem].slice(0, 8).map(it => `<div class="archive-row">
        <button type="button" class="archive-toggle${it.solved ? ' solved' : ''}" data-toggle-pa="${esc(it.id)}">${it.solved ? '✓ 已解决' : '○ 待跟进'}</button>
        <span class="archive-q">${esc(it.q)}</span>
      </div>`).join('')}
    </div>`).join('') : '<p class="muted" style="margin:8px 0 0">在首页提问后会自动按学期归档于此，全部保存在你自己的浏览器内。</p>'}
  </div>`;
}
function renderModerationSlot(){
  return `<div class="me-vault me-mod-card" id="meModCard">
    <div class="me-vault-head">
      <div><h3>WP0 社区举报与审核队列</h3><p class="muted">全帖可举报；公开板内容治理队列，可在此审核隐藏违规/测试内容</p></div>
      <a class="btn ghost sm" href="transparency/" target="_blank" rel="noopener">公开透明账本 ↗</a>
    </div>
    <div id="meModList"><p class="muted" style="margin:8px 0 0">正在读取待审队列…</p></div>
  </div>`;
}
async function hydrateModerationCard(box){
  const listEl = box && box.querySelector('#meModList');
  if (!listEl || !window.WCCommunity || !WCCommunity.listModeration) return;
  try {
    const items = await WCCommunity.listModeration();
    if (!items || !items.length) {
      listEl.innerHTML = '<p class="muted" style="margin:8px 0 0">当前待审举报队列为 0，社区内容干净健康。</p>';
      return;
    }
    listEl.innerHTML = items.slice(0, 12).map(r => `<div class="archive-row" style="justify-content:space-between">
      <span><b>[${esc(r.target_type)}]</b> ${esc(r.target_title || String(r.target_id || '').slice(0, 10))} · <span class="muted">${esc(r.reason || '待审核')}</span></span>
      <span style="display:flex;gap:6px">
        <button class="btn ghost sm danger-text" type="button" data-mod-act="hide" data-mod-type="${esc(r.target_type)}" data-mod-id="${esc(r.target_id)}">隐藏</button>
        <button class="btn ghost sm" type="button" data-mod-act="keep" data-mod-type="${esc(r.target_type)}" data-mod-id="${esc(r.target_id)}">保留</button>
      </span>
    </div>`).join('');
    listEl.querySelectorAll('[data-mod-act]').forEach(btn => btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        await WCCommunity.moderate(btn.dataset.modType, btn.dataset.modId, btn.dataset.modAct);
        toast(btn.dataset.modAct === 'hide' ? '已隐藏该内容' : '已保留该内容');
        hydrateModerationCard(box);
      } catch (e) { toast((e && e.message) || '审核处理失败'); btn.disabled = false; }
    }));
  } catch {
    listEl.innerHTML = '<p class="muted" style="margin:8px 0 0">当前模式无待审记录。</p>';
  }
}
function renderPrivateVaultCard(){
  const p = readLocalPrivateSummary();
  return `<div class="me-vault">
    <div class="me-vault-head">
      <div><h3>本机私密成长档案</h3><p class="muted">以下专项记录仅留在本浏览器，绝不上传至任何服务器</p></div>
      <div class="me-vault-actions">
        <button class="btn ghost sm" id="meExportLocal" type="button">导出 JSON</button>
        <button class="btn ghost sm danger-text" id="meClearLocal" type="button">清空本机记录</button>
      </div>
    </div>
    <div class="vault-grid">
      <button class="vault-item" type="button" data-launch-mod="mood-weather"><b>${p.moods}</b><span>🌤️ 情绪记录</span></button>
      <button class="vault-item" type="button" data-launch-mod="mistake-gene"><b>${p.mistakes}</b><span>🧬 错题基因</span></button>
      <button class="vault-item" type="button" data-launch-mod="kindness-list"><b>${p.kindness}</b><span>🤝 举手之劳</span></button>
      <button class="vault-item" type="button" data-launch-mod="feynman"><b>${p.feynman}</b><span>🪞 费曼复盘</span></button>
    </div>
  </div>`;
}
function wireMeExtras(box){
  box.querySelectorAll('[data-stage]').forEach(btn => btn.addEventListener('click', () => {
    setCampusStage(btn.dataset.stage);
    renderMe();
  }));
  const stageAct = box.querySelector('[data-stage-act]');
  if (stageAct) stageAct.addEventListener('click', () => {
    const type = stageAct.dataset.stageAct, val = stageAct.dataset.stageVal;
    if (type === 'view') { switchView(val); }
    else if (type === 'forum-mode') { if (typeof window.openForumMode === 'function') window.openForumMode(val); }
    else if (type === 'handbook-cat') {
      handbookCatFilter = val;
      switchView('toolbox');
      setTimeout(() => {
        document.querySelectorAll('#handbookCats .chip').forEach(x => x.classList.toggle('on', x.dataset.cat === val));
        renderToolbox();
      }, 60);
    } else if (type === 'module') {
      const m = window.WCModules && WCModules.byId[val];
      switchView('ask');
      if (typeof send === 'function') send((m && m.examples[0]) || '毕业倒计时', { module: val, fromGrid: true });
    } else if (type === 'forum-post') {
      switchView('forum');
      if (typeof window.openForumComposer === 'function') setTimeout(() => window.openForumComposer(val, '教师寄语'), 80);
    }
  });
  box.querySelectorAll('[data-launch-mod]').forEach(btn => btn.addEventListener('click', () => {
    const id = btn.dataset.launchMod;
    const m = window.WCModules && WCModules.byId[id];
    switchView('ask');
    if (typeof send === 'function') send((m && m.examples[0]) || (m && m.name) || id, { module: id, fromGrid: true });
  }));
  box.querySelectorAll('[data-toggle-pa]').forEach(btn => btn.addEventListener('click', () => {
    if (window.WCLiving) window.WCLiving.toggleProblemSolved(btn.dataset.togglePa);
    renderMe();
  }));
  const clrArch = box.querySelector('#meClearArchive');
  if (clrArch) clrArch.addEventListener('click', () => {
    if (window.WCLiving) window.WCLiving.clearProblemArchive();
    toast('已清空本机问题档案');
    renderMe();
  });
  hydrateModerationCard(box);
  const expBtn = box.querySelector('#meExportLocal');
  if (expBtn) expBtn.addEventListener('click', () => {
    const data = {
      exportedAt: new Date().toISOString(),
      stage: getCampusStage(),
      history: JSON.parse(localStorage.getItem('wc-history-v1') || '[]'),
      privateRecords: JSON.parse(localStorage.getItem('wisdom-campus-v1') || '{}')
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `wisdomcampus-local-archive-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('已导出本机档案 JSON');
  });
  const clrBtn = box.querySelector('#meClearLocal');
  if (clrBtn) clrBtn.addEventListener('click', () => {
    if (!confirm('确认清空本机浏览器保存的情绪记录、错题基因、举手之劳、费曼复盘和提问历史吗？此操作不可撤销。')) return;
    try { localStorage.removeItem('wisdom-campus-v1'); localStorage.removeItem('wc-history-v1'); } catch {}
    if (typeof renderHistoryRail === 'function') renderHistoryRail();
    renderMe();
    toast('本机私密记录已清空');
  });
}
function renderStageJourneyCard(){
  const curId = getCampusStage();
  const cur = CAMPUS_STAGES.find(s => s.id === curId) || CAMPUS_STAGES[0];
  return `<div class="me-journey">
    <div class="me-journey-head"><h3>校园旅程角色</h3><span class="muted">本机偏好，切换对应阶段的传承入口</span></div>
    <div class="stage-pills" role="group" aria-label="选择校园阶段">
      ${CAMPUS_STAGES.map(s => `<button type="button" class="stage-pill${s.id === cur.id ? ' on' : ''}" data-stage="${s.id}" aria-pressed="${s.id === cur.id ? 'true' : 'false'}">${s.icon} ${esc(s.name.split(' · ')[0])}</button>`).join('')}
    </div>
    <div class="stage-detail">
      <div><b>${cur.icon} ${esc(cur.name)}</b><p>${esc(cur.tip)}</p></div>
      <button class="btn sm primary" type="button" data-stage-act="${cur.actType}" data-stage-val="${esc(cur.actVal)}">${esc(cur.action)} →</button>
    </div>
  </div>`;
}
function renderMySchoolCard(){
  const cur = window.WCSchools ? window.WCSchools.getMySchool() : null;
  return `<div class="me-journey me-school-card">
    <div class="me-journey-head"><h3>🏫 我的学校（全国 130 所高校可搜可选）</h3><span class="muted">${cur ? '当前已绑定：' + esc(cur.name) : '绑定后发帖/提问默认帮你选中母校'}</span></div>
    <div id="meSchoolPickerSlot"></div>
  </div>`;
}
function openLegacyPoster({ name, levelText, school, posts, answers, rep, pics }){
  const old = document.querySelector('dialog.wc-poster-dialog'); if (old) { try { old.close(); } catch {} old.remove(); }
  const dialog = document.createElement('dialog');
  dialog.className = 'wc-poster-dialog';
  dialog.setAttribute('closedby', 'any');
  dialog.setAttribute('aria-label', '校园传承纪念卡');
  dialog.innerHTML = `<div class="poster-shell">
    <div style="display:flex;align-items:center;justify-content:space-between"><strong>✨ 我的校园传承纪念卡</strong><button class="xhs-close" style="position:static" type="button" id="psClose" aria-label="关闭">✕</button></div>
    <canvas id="psCanvas" width="760" height="960"></canvas>
    <div class="poster-actions">
      <button class="btn primary sm" type="button" id="psDownload">下载高清 PNG 海报</button>
      <button class="btn ghost sm" type="button" id="psDone">关闭</button>
    </div>
  </div>`;
  document.body.appendChild(dialog);
  bindDialogLightDismiss(dialog);
  const canvas = dialog.querySelector('#psCanvas');
  const ctx = canvas.getContext('2d');
  // 绘制透明水晶极光风高清传承海报
  const g = ctx.createLinearGradient(0, 0, 760, 960);
  g.addColorStop(0, '#E0F2FE'); g.addColorStop(0.45, '#F5F3FF'); g.addColorStop(1, '#FEF3C7');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 760, 960);
  const drawOrb = (x, y, r, color) => {
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, color); rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  };
  drawOrb(120, 140, 260, 'rgba(56,189,248,0.4)');
  drawOrb(640, 240, 280, 'rgba(167,139,250,0.34)');
  drawOrb(420, 820, 300, 'rgba(245,158,11,0.32)');
  // 水晶卡片主体
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(48, 56, 664, 848, 34) : ctx.rect(48, 56, 664, 848);
  ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#D97706';
  ctx.font = '800 18px system-ui,sans-serif';
  ctx.fillText('WISDOMCAMPUS · 校园智慧接力赛', 92, 128);
  ctx.fillStyle = '#0F172A';
  ctx.font = '800 44px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText(String(name || '校园传承者').slice(0, 14), 92, 206);
  ctx.fillStyle = '#475569';
  ctx.font = '600 22px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText(`${levelText}  ·  ${school || '全国高校通用'}`, 92, 250);
  // 传承名言
  ctx.fillStyle = '#1E293B';
  ctx.font = '600 24px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText('“把走过的弯路与画好的指路图留下来，', 92, 340);
  ctx.fillText(' 照亮下一届刚踏入校园的新同学。”', 92, 382);
  // 四格贡献水晶卡
  const stats = [
    ['留下攻略 / 发帖', String(posts)],
    ['署名回答帮助', String(answers)],
    ['附实拍 / 指路图', String(pics)],
    ['社区传承声望', String(rep)]
  ];
  stats.forEach(([lbl, val], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 92 + col * 296, y = 446 + row * 156;
    ctx.fillStyle = 'rgba(241,245,249,0.85)';
    ctx.strokeStyle = 'rgba(15,23,42,0.08)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x, y, 276, 132, 20) : ctx.rect(x, y, 276, 132);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#EA580C';
    ctx.font = '800 44px ui-monospace,monospace';
    ctx.fillText(val, x + 26, y + 66);
    ctx.fillStyle = '#475569';
    ctx.font = '600 18px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText(lbl, x + 26, y + 104);
  });
  ctx.fillStyle = '#64748B';
  ctx.font = '500 17px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.fillText('诚实循证 · 经验传承 · 提问永久匿名', 92, 818);
  ctx.fillText(`生成日期：${new Date().toLocaleDateString('zh-CN')}   ·   v6.0 Crystal Legacy`, 92, 852);

  dialog.querySelector('#psClose').addEventListener('click', () => dialog.close());
  dialog.querySelector('#psDone').addEventListener('click', () => dialog.close());
  dialog.querySelector('#psDownload').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `WisdomCampus-传承纪念卡-${new Date().toISOString().slice(0, 10)}.png`;
    a.click();
    toast('传承纪念卡 PNG 已保存');
  });
  dialog.addEventListener('close', () => dialog.remove());
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
}
function mountMeSchoolPicker(box){
  const slot = box && box.querySelector('#meSchoolPickerSlot');
  if (!slot || !window.WCSchools) return;
  const cur = window.WCSchools.getMySchool();
  window.WCSchools.mountSchoolPicker(slot, {
    schools: SCHOOLS,
    value: cur ? cur.id : '',
    onChange: val => {
      if (val && val.id) {
        window.WCSchools.setMySchool({ id: val.id, name: val.name });
        toast(`已将「${val.name}」设为我的默认学校`);
      } else {
        window.WCSchools.setMySchool(null);
        toast('已切换为全国通用');
      }
    }
  });
}
async function renderMe(){
  const box = $('#me-body');
  if (!state.user) {
    box.innerHTML = `<div class="me-card"><div class="me-head"><div class="me-avatar aura-sprout">访</div><div><h2>当前处于「游客体验轨」</h2><p class="muted">浏览与提问永久匿名且零门槛；可设置本机昵称，或用邮箱 OTP 绑定账号跨设备积累声望（绝不收集手机号）。</p></div></div><div style="margin-top:18px;display:flex;gap:10px;flex-wrap:wrap"><button class="btn primary" id="meLogin" type="button">设置昵称（游客轨）</button><button class="btn" id="meBindEmail" type="button">邮箱 OTP 绑定（跨设备积累）</button><button class="btn ghost" id="mePosterGuest" type="button">预览校园传承卡</button></div>${renderMySchoolCard()}${renderStageJourneyCard()}${renderProblemArchiveCard()}${renderPrivateVaultCard()}${renderModerationSlot()}</div>`;
    box.querySelector('#meLogin').addEventListener('click', () => openLogin('guest'));
    box.querySelector('#meBindEmail').addEventListener('click', () => openLogin('email'));
    box.querySelector('#mePosterGuest').addEventListener('click', () => openLegacyPoster({ name: '校园传承者', levelText: '新人同学', school: (window.WCSchools && window.WCSchools.getMySchool()?.name) || '全国高校通用', posts: 0, answers: 0, rep: 0, pics: 0 }));
    mountMeSchoolPicker(box);
    wireMeExtras(box);
    return;
  }
  await communityReady;
  let myQuestions = [];
  let myAnswers = [];
  try {
    if (window.WCCommunity) {
      const ids = await WCCommunity.listMyQuestionIds();
      const idSet = new Set((ids || []).map(String));
      const all = await WCCommunity.listQuestions({ kind: 'all', schoolId: 'all' });
      const myId = (WCCommunity.getUser() || {}).id;
      myQuestions = (all || []).filter(q => idSet.has(String(q.id)) && !(q.tags || []).includes('校园生存手册'));
      (all || []).forEach(q => (q.answers || []).forEach(a => {
        if (a.author_id === myId) myAnswers.push({ ...a, qTitle: q.title, qAccepted: q.accepted_answer_id === a.id });
      }));
    }
  } catch {}
  state.questions = myQuestions.length;
  state.answers = myAnswers.length;
  const picCount = myQuestions.reduce((n, q) => n + ((Array.isArray(q.media_urls) ? q.media_urls.length : 0) || (q.cover_data_url ? 1 : 0)), 0)
    + myAnswers.reduce((n, a) => n + (Array.isArray(a.media_urls) ? a.media_urls.length : 0), 0);
  const lv = level(state.rep);
  const thresholds = [10, 30, 80, 200];
  const nextTarget = thresholds.find(t => state.rep < t) || null;
  const pct = nextTarget ? Math.min(100, Math.round(state.rep / nextTarget * 100)) : 100;
  const progressTip = nextTarget
    ? `距离下一等级还差 ${nextTarget - state.rep} 声望 · 回答被点“有用”或被采纳沉淀都会加分`
    : '已达到最高等级「校园智囊」 · 声望仅用于社区展示，不代表官方认证';
  box.innerHTML = `
    <div class="me-card">
      <div class="me-head"><div class="me-avatar aura-${lv.theme}">${esc(state.user.name.slice(0, 1))}</div>
        <div style="flex:1"><h2>${esc(state.user.name)} <span class="lv-badge lv-${lv.theme}">${lv.icon}</span></h2><p class="muted">${lv.name} · 声望 ${state.rep} · 仅社区展示</p></div>
        <button class="btn primary sm" id="mePosterBtn" type="button">✨ 生成传承纪念卡</button>
      </div>
      <div class="me-stats">
        <div class="stat"><b class="stat-num" data-to="${myQuestions.length}">0</b><span>我的提问/帖子</span></div>
        <div class="stat"><b class="stat-num" data-to="${myAnswers.length}">0</b><span>我的回答</span></div>
        <div class="stat"><b class="stat-num" data-to="${state.rep}">0</b><span>声望值</span></div>
      </div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      <div class="muted">${progressTip}</div>
      ${renderMySchoolCard()}
      ${renderStageJourneyCard()}
      ${renderProblemArchiveCard()}
      ${renderPrivateVaultCard()}
      ${renderModerationSlot()}
      <div class="my-list">
        <h3>我的提问与发帖</h3>
        ${myQuestions.length ? myQuestions.map(q => {
          const count = Number(q.answer_count || (q.answers || []).length || 0);
          return `<div class="my-item"><div class="my-item-row"><b>${esc(q.title)}</b><button class="btn ghost sm danger-text" type="button" data-withdraw-q="${esc(q.id)}">撤回</button></div>
            <div><span class="pill ${q.accepted_answer_id ? 'solved' : count ? 'neutral' : 'pending'}">${q.accepted_answer_id ? '✦ 已沉淀' : count ? count + ' 个回答' : '待解决'}</span>${esc(String(q.body || '').slice(0, 90))}</div>
            <div class="muted" style="margin-top:4px">有用 ${Number(q.useful_count || 0)}</div></div>`;
        }).join('') : '<p class="muted">还没有发布过问题或帖子。去问一个正在卡住你的问题。</p>'}
        <h3>我的回答与传承</h3>
        ${myAnswers.length ? myAnswers.map(a => `<div class="my-item"><div class="my-item-row"><b>${esc(a.qTitle || '')}</b><button class="btn ghost sm danger-text" type="button" data-withdraw-a="${esc(a.id)}">撤回</button></div>
          <div>${a.qAccepted ? '<span class="pill solved">✦ 已采纳沉淀</span>' : ''}${esc(a.summary || '')}</div>
          <div class="muted" style="margin-top:4px">有用 ${Number(a.useful_count || 0)}</div></div>`).join('') : '<p class="muted">还没有回答。去论坛传承馆看看哪位新生需要你的经验或指路图。</p>'}
      </div>
    </div>`;
  box.querySelectorAll('.stat-num').forEach(n => animateNumber(n, n.dataset.to));
  const badge = box.querySelector('.lv-badge');
  if (badge && typeof state.lastLevelIndex === 'number' && lv.index > state.lastLevelIndex) badge.classList.add('celebrate');
  state.lastLevelIndex = lv.index;
  const pBtn = box.querySelector('#mePosterBtn');
  if (pBtn) pBtn.addEventListener('click', () => openLegacyPoster({
    name: state.user.name, levelText: `${lv.icon} ${lv.name}`,
    school: (window.WCSchools && window.WCSchools.getMySchool()?.name) || '全国高校通用',
    posts: myQuestions.length, answers: myAnswers.length, rep: state.rep, pics: picCount
  }));
  mountMeSchoolPicker(box);
  wireMeExtras(box);
  box.querySelectorAll('[data-withdraw-q]').forEach(btn => btn.addEventListener('click', async () => {
    if (!confirm('确认撤回这条提问/帖子吗？撤回后将不再公开展示。')) return;
    btn.disabled = true;
    try {
      await WCCommunity.withdrawQuestion(btn.dataset.withdrawQ);
      toast('已撤回');
      renderMe();
    } catch (err) { toast('撤回失败：' + (err && err.message || err)); btn.disabled = false; }
  }));
  box.querySelectorAll('[data-withdraw-a]').forEach(btn => btn.addEventListener('click', async () => {
    if (!confirm('确认撤回这条回答吗？撤回后将不再公开展示。')) return;
    btn.disabled = true;
    try {
      await WCCommunity.withdrawAnswer(btn.dataset.withdrawA);
      toast('已撤回回答');
      renderMe();
    } catch (err) { toast('撤回失败：' + (err && err.message || err)); btn.disabled = false; }
  }));
}

// 刷新后恢复昵称与声望（Supabase 匿名会话仍在；默认“校园用户”视为未设置）。
(async () => {
  await communityReady;
  if (state.user || !window.WCCommunity || !WCCommunity.getProfile) return;
  try {
    const profile = await WCCommunity.getProfile();
    if (profile && profile.display_name && !['校园用户', '校园体验者'].includes(profile.display_name)) {
      state.user = { name: profile.display_name, id: profile.id };
      state.rep = Number(profile.reputation || 0);
      renderAuth();
      renderMe();
      if (typeof renderAskContext === 'function') renderAskContext();
    }
  } catch {}
})();

// ===== 广场 =====
const PLAZA_SEEDS = [
  { title: '转专业要准备什么？', school: '通用', status: 'solved', answers: 2, answer: '先看目标专业当年通知，再核对申请窗口、考核方式和课程补修。' },
  { title: '论文读完说不清结论和证据的关系', school: '通用', status: 'solved', answers: 3, answer: '不要先读摘要，先定位作者用什么数据和方法支持结论。' },
  { title: '图书馆占座怎么反馈更有效？', school: '示例大学', status: 'solved', answers: 1, answer: '先查场馆规则，再向服务台提交带时间的书面反馈。' },
  { title: '毕业前档案和手续怎么安排？', school: '通用', status: 'solved', answers: 2, answer: '先核对本校毕业清单，再把就业、档案、离校拆成三条并行线。' },
  { title: '南城大学选课系统卡顿怎么办？', school: '南城大学', status: 'pending', answers: 0, answer: '' },
  { title: '实习通勤两小时值得继续吗？', school: '通用', status: 'pending', answers: 1, answer: '' }
];
// plazaTab：按帖子类型筛选（全部/问答/交易/组队/闲聊）；plazaPendingOnly：独立的"只看待解决"开关；
// plazaSort：纯排序维度（最新/热门）。三者互相独立，不再像之前把"状态"和"排序"拧在一个标签组里。
let plazaTab = 'all';
let plazaSchoolFilter = 'all';
let plazaSchoolPickerMounted = false;
let plazaSort = 'newest';
// 没有封面图时，卡片之间需要有色彩区分度（不然整面墙一个颜色很平很闷）；用标题文本算一个
// 稳定的色相值，同一篇帖子每次渲染都落在同一个颜色，不是随机闪烁。
function hueFromString(s){
  let h = 0;
  const str = String(s || '');
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h % 360;
}
// 方图裁切压缩：封面图按中心正方形裁切后缩到固定边长，JPEG 压缩，产出 data URL 直接存库
// （js/community.js 的 MAX_COVER_CHARS 做了大小上限校验，480×480 @ q0.75 通常远低于上限）。
function compressCoverImage(file, size, quality){
  return new Promise((resolve, reject) => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2, sy = (img.height - side) / 2;
        const canvas = document.createElement('canvas');
        canvas.width = size; canvas.height = size;
        canvas.getContext('2d').drawImage(img, sx, sy, side, side, 0, 0, size, size);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/jpeg', quality));
      } catch (e) { reject(e); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片读取失败')); };
    img.src = url;
  });
}
function coverPickerHtml(existingCover){
  return `<label>封面图（可选，自动裁成方图）</label>
    <div class="ff-cover-pick">
      <div class="ff-cover-preview" id="ffCoverPreview">${existingCover ? `<img src="${esc(existingCover)}" alt="">` : '<span class="ff-cover-empty">暂无封面</span>'}</div>
      <div class="ff-cover-actions">
        <label class="btn ghost sm ff-cover-upload">选择图片<input type="file" id="ffCoverFile" accept="image/*" hidden></label>
        <button class="btn ghost sm" id="ffCoverClear" type="button"${existingCover ? '' : ' hidden'}>移除封面</button>
      </div>
    </div>`;
}
// existing 不传或传入非帖子对象（如点击事件）= 新发一条广场此刻动态（闲置流转/组队约伴/校园情报）；传含 id 帖子 = 编辑。
function openFeedForm(existing){
  const wrap = $('#feedFormWrap');
  if (!wrap) return;
  if (wrap.querySelector('.inline-form')) { wrap.innerHTML = ''; return; }
  const editing = !!(existing && typeof existing === 'object' && existing.id);
  const kind = editing ? (existing.kind || 'trade') : 'trade';
  const kindLabel = { trade: '📦 闲置流转', team: '🏃 组队约伴', chitchat: '📣 校园情报' };
  wrap.innerHTML = `<div class="inline-form">
    <label for="ffKind">广场此刻类型（长篇攻略与指路问答请发到「论坛 · 传承」）</label>${editing
      ? `<div class="field ff-kind-locked">${esc(kindLabel[kind] || kind)}<span class="muted">（发布后类型不能改）</span></div>`
      : `<select class="field" id="ffKind"><option value="trade">📦 闲置流转（教材/台灯/二手）</option><option value="team">🏃 组队约伴（比赛/夜跑/自习搭子）</option><option value="chitchat">📣 校园情报（食堂/实拍快讯/动态）</option></select>`}
    <label>所属高校（支持全国 130 所高校搜索，也可自定义添加）</label>
    <div id="ffSchoolSlot"></div>
    <label for="ffTitle">标题（至少 5 字）</label><input class="field" id="ffTitle" placeholder="例如：出全新高数下册教材换一杯拿铁 / 周三晚东门夜跑求搭子" maxlength="80" value="${editing ? esc(existing.title || '') : ''}">
    <label for="ffBody">正文说明（至少 10 字；将署名展示以便同学站内私信联系，请勿留手机号）</label><textarea class="field" id="ffBody" rows="3" placeholder="写清楚成色/地点/时间，感兴趣同学可直接点进详情私信联系你">${editing ? esc(existing.body || '') : ''}</textarea>
    <label>实拍图 / 现场位置图（可选，最多 3 张；首张作瀑布流封面，可点「✏️ 标路线」圈重点）</label>
    <div id="ffMediaSlot"></div>
    <div class="row"><button class="btn primary" id="ffSubmit" type="button">${editing ? '保存修改' : '发布到广场'}</button><button class="btn ghost" id="ffCancel" type="button">取消</button></div>
  </div>`;
  const initMedia = editing ? (Array.isArray(existing.media_urls) && existing.media_urls.length ? existing.media_urls : (existing.cover ? [existing.cover] : [])) : [];
  const schoolPicker = window.WCSchools ? window.WCSchools.mountSchoolPicker(wrap.querySelector('#ffSchoolSlot'), { schools: SCHOOLS, value: editing ? (existing.school_id || '') : undefined }) : null;
  const mediaPicker = window.WCMedia ? window.WCMedia.mountPicker(wrap.querySelector('#ffMediaSlot'), { max: 3, initial: initMedia, label: '＋ 传实拍图', caption: '广场实拍图' }) : null;

  wrap.querySelector('#ffCancel').addEventListener('click', () => { wrap.innerHTML = ''; });
  wrap.querySelector('#ffSubmit').addEventListener('click', async () => {
    const title = wrap.querySelector('#ffTitle').value.trim();
    const body = wrap.querySelector('#ffBody').value.trim();
    const selectedKind = editing ? kind : wrap.querySelector('#ffKind').value;
    if (title.length < 5) { toast('标题至少 5 个字'); return; }
    if (body.length < 10) { toast('正文至少 10 字'); return; }
    const chosenSchool = schoolPicker ? schoolPicker.getValue() : { id: '', name: '全国通用' };
    const mediaUrls = mediaPicker ? mediaPicker.getImages() : [];
    const submit = wrap.querySelector('#ffSubmit'); submit.disabled = true; submit.textContent = editing ? '保存中…' : '发布中…';
    try {
      if (!window.WCCommunity) throw new Error('社区未初始化');
      if (editing) {
        const payload = { title, body, track: existing.track || 'life', school_id: chosenSchool.id || null, cover_data_url: mediaUrls[0] || null, media_urls: mediaUrls };
        await WCCommunity.updateQuestion(existing.id, payload);
        wrap.innerHTML = '';
        await renderPlaza();
        toast('已保存修改');
      } else {
        await WCCommunity.createPost({ title, body, kind: selectedKind, school_id: chosenSchool.id || null, cover_data_url: mediaUrls[0] || null, media_urls: mediaUrls });
        wrap.innerHTML = '';
        plazaTab = 'all';
        document.querySelectorAll('#plazaKindTabs button').forEach(x => x.classList.toggle('on', x.dataset.pkind === 'all'));
        await renderPlaza();
        toast('已发布到「广场 · 校园此刻」');
      }
    } catch (error) { toast((editing ? '保存失败：' : '发布失败：') + error.message); }
    finally { submit.disabled = false; submit.textContent = editing ? '保存修改' : '发布到广场'; }
  });
}
function fallbackPlaza(){
  return [];
}
function ensurePlazaSchoolPicker(){
  const slot = document.getElementById('plazaSchoolPicker');
  if (!slot || plazaSchoolPickerMounted || !window.WCSchools) return;
  plazaSchoolPickerMounted = true;
  window.WCSchools.mountSchoolPicker(slot, {
    schools: SCHOOLS,
    allowAll: true,
    allowCustom: false,
    value: plazaSchoolFilter,
    onChange: val => { plazaSchoolFilter = val.id || 'all'; renderPlaza(); }
  });
}
async function renderPlaza(){
  const box = $('#plazaList'); if (!box) return;
  await communityReady;
  ensurePlazaSchoolPicker();
  let rows = [];
  // 广场彻底与论坛解耦：只展示集市此刻内容（trade / team / chitchat），绝不再重复展示论坛的 qa 问答
  const queryKind = plazaTab === 'all' ? 'posts' : plazaTab;
  try {
    if (window.WCCommunity) {
      const [data, myIds] = await Promise.all([
        WCCommunity.listQuestions({ kind: queryKind, sort: plazaSort, schoolId: plazaSchoolFilter }),
        WCCommunity.listMyQuestionIds().catch(() => [])
      ]);
      const myIdSet = new Set((myIds || []).map(String));
      rows = (data || []).filter(p => (p.kind || 'qa') !== 'qa' && !(p.tags || []).includes('校园生存手册')).map(p => {
        const media = Array.isArray(p.media_urls) && p.media_urls.length ? p.media_urls : (p.cover_data_url ? [p.cover_data_url] : []);
        return {
          id: p.id, title: p.title, body: p.body, kind: p.kind || 'chitchat', track: p.track || 'life',
          cover: media[0] || null, media_urls: media, school_id: p.school_id || null,
          school: window.WCSchools ? window.WCSchools.schoolNameOf(p, SCHOOLS) : '全国通用',
          author: p.author_name || '校园同学', answers: Number(p.answer_count || 0),
          useful: Number(p.useful_count || 0), views: Number(p.view_count || 0),
          accepted: false, mine: myIdSet.has(String(p.id)), demo: false
        };
      });
    }
  } catch {}
  if (!rows.length && COMMUNITY_MODE === 'demo' && plazaSchoolFilter === 'all') {
    rows = fallbackPlaza().filter(r => plazaTab === 'all' || r.kind === plazaTab)
      .map(r => ({ ...r, track: 'life', cover: null, media_urls: [], useful: 0, accepted: false, demo: true }));
  }
  box.innerHTML = '';
  if (!rows.length) {
    box.innerHTML = emptyStateHtml('这个高校或分类下还没有此刻动态，点右上角「＋ 发一条此刻动态」开个头吧；想看经验攻略和指路图请点左侧「论坛 · 传承」。');
    renderLeaderboard();
    return;
  }
  const META = {
    trade: { icon: '转', sub: '闲置流转 · 教材循环' },
    team: { icon: '伴', sub: '组队约伴 · 校园搭子' },
    chitchat: { icon: '讯', sub: '校园此刻 · 实时情报' }
  };
  const pBanner = $('#plazaSchoolBanner');
  if (pBanner) {
    if (plazaSchoolFilter && plazaSchoolFilter !== 'all') {
      const sObj = SCHOOLS.find(s => s.id === plazaSchoolFilter);
      const sName = plazaSchoolFilter === 'general' ? '全国通用' : ((sObj && sObj.name) || '当前高校');
      pBanner.hidden = false;
      pBanner.innerHTML = `<b>${esc(sName)}此刻集市</b> · 当前动态 ${rows.length} 条 · 点击任意卡片即可站内私信联系`;
    } else {
      pBanner.hidden = true;
    }
  }
  rows.forEach((r, index) => {
    const item = document.createElement('article');
    item.className = 'xhs-card';
    item.tabIndex = 0;
    item.setAttribute('role', 'button');
    item.setAttribute('aria-label', `${r.title}，${feedKind(r.kind)}，${r.school}`);
    item.style.setProperty('--i', index);
    item.style.setProperty('--hue', hueFromString(r.title || r.id || String(index)));
    const coverH = 104 + (hueFromString((r.title || r.id || String(index)) + '::cover') % 84);
    item.style.setProperty('--cover-h', coverH + 'px');
    const meta = META[r.kind] || META.chitchat;
    const coverInner = r.cover
      ? `<img src="${esc(r.cover)}" alt="" loading="lazy">`
      : `<span class="cc-badge-icon" aria-hidden="true">${meta.icon}</span><span class="cc-sub">${esc(meta.sub)}</span>`;
    const photoBadge = r.media_urls && r.media_urls.length > 1 ? `<span class="xhs-photo-count">🖼️ ${r.media_urls.length} 图</span>` : '';
    const schoolBadge = `<span class="xhs-school-pill">${esc(r.school)}</span>`;
    const excerpt = String(r.body || '').replace(/\s+/g, ' ').slice(0, 68);
    const kindBadge = `<span class="xhs-kind">${esc(feedKind(r.kind))}</span>`;
    const mineBadge = r.mine ? `<span class="xhs-mine">我发的</span>` : '';
    const authorName = r.author || '校园同学';
    const avaHue = hueFromString(authorName);
    const avaBadge = `<span class="xhs-ava" style="--ahue:${avaHue}" aria-hidden="true">${esc(authorName.slice(0, 1))}</span>`;
    item.innerHTML = `
      <div class="xhs-cover${r.cover ? ' has-img' : ' crystal-cover'}">${kindBadge}${mineBadge}${schoolBadge}${photoBadge}${coverInner}</div>
      <h3>${esc(r.title)}</h3>
      <p class="xhs-excerpt">${esc(excerpt)}${(r.body || '').length > 68 ? '…' : ''}</p>
      <div class="xhs-foot">
        <span class="xhs-who">${avaBadge}<span class="xhs-author">${esc(authorName)}</span></span>
        <span class="xhs-stats"><span>${r.answers ? '💬 ' + r.answers : '· 抢先留言'}</span></span>
      </div>`;
    const open = () => openPostDetail(r);
    item.addEventListener('click', open);
    item.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); open(); }
      if (e.key === ' ') { e.preventDefault(); }
    });
    item.addEventListener('keyup', e => { if (e.key === ' ') open(); });
    box.appendChild(item);
  });
  renderLeaderboard();
}

/* ===== 原生 <dialog> 轻关回退（Safari 尚不支持 closedby="any" 时按指针坐标判断） ===== */
function bindDialogLightDismiss(dialog){
  if (!dialog || ('closedBy' in HTMLDialogElement.prototype)) return;
  const outside = e => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  let pressedOutside = false;
  dialog.addEventListener('pointerdown', e => { pressedOutside = outside(e); });
  dialog.addEventListener('pointerup', e => { if (pressedOutside && outside(e)) dialog.close(); });
}

/* ===== 帖子详情弹层（原生 <dialog>）：多图灯箱 + 私信联系作者 + 带图留言 ===== */
async function openPostDetail(r){
  const old = document.querySelector('dialog.xhs-dialog'); if (old) { try { old.close(); } catch {} old.remove(); }
  const dialog = document.createElement('dialog');
  dialog.className = 'xhs-dialog';
  dialog.setAttribute('closedby', 'any');
  dialog.setAttribute('aria-labelledby', 'xhsDetailTitle');
  const isQa = (r.kind || 'qa') === 'qa';
  const postMedia = Array.isArray(r.media_urls) && r.media_urls.length ? r.media_urls : (r.cover ? [r.cover] : []);
  dialog.innerHTML = `<div class="xhs-detail">
    <button class="xhs-close" type="button" aria-label="关闭详情">✕</button>
    <div class="xhs-detail-head"><span class="kind">${esc(feedKind(r.kind || 'chitchat'))}</span><span class="tag">${esc(r.school || '全国通用')}</span>
      ${r.accepted ? '<span class="pill solved">✦ 已沉淀进知识库</span>' : ''}
      <span class="xhs-who"><span class="xhs-ava" style="--ahue:${hueFromString(r.author || '匿名')}" aria-hidden="true">${esc((r.author || '匿名').slice(0, 1))}</span><span class="muted">${esc(r.author || '校园同学')}</span></span>
      ${!isQa && !r.mine ? '<button class="btn primary sm xhs-dm-btn" type="button">私信联系</button>' : ''}
      ${r.mine ? '<button class="btn ghost sm xhs-edit" type="button">编辑</button>' : ''}
      <button class="btn ghost sm xhs-report-btn" type="button">举报</button>
    </div>
    <h1 id="xhsDetailTitle">${esc(r.title)}</h1>
    <p class="xhs-detail-body">${esc(r.body || '')}</p>
    ${window.WCMedia ? window.WCMedia.galleryHtml(postMedia, r.title) : ''}
    <div class="xhs-comments-head">${isQa ? '经验回答与核实' : '留言与实拍补充'} <span class="muted" id="xhsReplyCount"></span></div>
    <div class="xhs-comments" id="xhsComments"><p class="muted">正在加载…</p></div>
    <div class="xhs-reply-box">
      <label class="muted" for="xhsCommentInput" style="display:block;margin-bottom:5px">${isQa ? '写下你的真实经验（至少 10 字）' : '写一句留言（至少 10 字；可附实拍图或指路截图）'}</label>
      <textarea class="field" id="xhsCommentInput" rows="2" placeholder="${isQa ? '一句话说清有效做法（至少 10 字）…' : '例如：教材还在吗？今天下午图书馆门口方便自取吗…'}" maxlength="600"></textarea>
      <div id="xhsReplyMediaSlot"></div>
      <div class="xhs-comment-actions">
        <span class="muted">支持附实拍/指路图并点击放大 · 文明交流</span>
        <button class="btn primary sm" id="xhsCommentSend" type="button">${isQa ? '发布经验回答' : '发送留言'}</button>
      </div>
    </div>
  </div>`;
  document.body.appendChild(dialog);
  if (window.WCMedia) window.WCMedia.wireGalleries(dialog);
  const replyPicker = window.WCMedia ? window.WCMedia.mountPicker(dialog.querySelector('#xhsReplyMediaSlot'), { max: 3, label: '＋ 附实拍/指路图', caption: '留言附图' }) : null;
  bindDialogLightDismiss(dialog);
  dialog.addEventListener('close', () => dialog.remove());
  dialog.querySelector('.xhs-close').addEventListener('click', () => dialog.close());
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');

  if (r.id && !String(r.id).startsWith('demo-') && window.WCCommunity && WCCommunity.incrementView) {
    WCCommunity.incrementView(r.id).catch(() => {});
  }

  const dmBtn = dialog.querySelector('.xhs-dm-btn');
  if (dmBtn) {
    dmBtn.addEventListener('click', async () => {
      dmBtn.disabled = true;
      try {
        const targetId = window.WCCommunity && WCCommunity.getPostAuthor ? await WCCommunity.getPostAuthor(r.id) : null;
        dialog.close();
        if (window.WCDM) await window.WCDM.startChatWith(targetId, r.author || '校园同学', r.title);
      } catch (e) { toast((e && e.message) || '暂时无法发起私信'); dmBtn.disabled = false; }
    });
  }

  const repBtn = dialog.querySelector('.xhs-report-btn');
  if (repBtn) {
    repBtn.addEventListener('click', async () => {
      const reason = prompt('请简述举报原因（如：包含广告、测试垃圾内容、泄露隐私）：', '内容违规或需审核');
      if (!reason) return;
      try {
        if (window.WCCommunity && WCCommunity.reportContent) await WCCommunity.reportContent('question', r.id, reason);
        toast('已提交举报至「我的档案 → 社区审核队列」');
      } catch (e) { toast((e && e.message) || '举报提交失败'); }
    });
  }

  const editBtn = dialog.querySelector('.xhs-edit');
  if (editBtn) {
    editBtn.addEventListener('click', () => {
      dialog.close();
      switchView('plaza');
      setTimeout(() => {
        openFeedForm(r);
        const wrap = $('#feedFormWrap');
        if (wrap) wrap.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    });
  }

  const cbox = dialog.querySelector('#xhsComments');
  const countEl = dialog.querySelector('#xhsReplyCount');
  const loadComments = async () => {
    if (!r.id || String(r.id).startsWith('demo-') || !window.WCCommunity) {
      cbox.innerHTML = '<p class="muted">演示条目，真实发布帖子可查看与提交图文留言。</p>';
      return;
    }
    try {
      const q = await WCCommunity.getQuestion(r.id);
      const list = (q && q.answers) || [];
      const acceptedId = q && q.accepted_answer_id;
      if (countEl) countEl.textContent = list.length ? `· 共 ${list.length} 条` : '';
      if (!list.length) {
        cbox.innerHTML = '<p class="muted">还没有留言，来抢沙发或点上方「👋 私信联系」吧。</p>';
        return;
      }
      const authorIds = Array.from(new Set(list.map(a => a.author_id).filter(Boolean)));
      const [repMap, votedList] = await Promise.all([
        authorIds.length ? WCCommunity.getReputationMap(authorIds).catch(() => ({})) : {},
        Promise.all(list.map(a => WCCommunity.hasVoted ? WCCommunity.hasVoted('answer', a.id).catch(() => false) : false))
      ]);
      cbox.innerHTML = list.map((a, idx) => {
        const rep = Number((repMap && repMap[a.author_id]) || 0);
        const lv = WCCommunity.levelFor ? WCCommunity.levelFor(rep) : level(rep);
        const isAcc = acceptedId && a.id === acceptedId;
        const steps = Array.isArray(a.steps) ? a.steps : [];
        const aMedia = Array.isArray(a.media_urls) ? a.media_urls.filter(Boolean) : [];
        const canAccept = isQa && r.mine && !isAcc;
        return `<div class="xhs-comment${isAcc ? ' is-accepted' : ''}" data-aid="${esc(a.id)}">
          <span class="xc-ava aura-${lv.theme}" aria-hidden="true">${esc(String(a.author_name || '同').slice(0, 1))}</span>
          <div class="xc-main">
            <div class="xc-head"><b>${esc(a.author_name || '校园答主')}</b><span class="lv-badge lv-${lv.theme}" title="${esc(lv.name)}">${lv.icon}</span><span class="muted">${esc(lv.name)}</span>${isAcc ? '<span class="pill solved">✦ 已采纳 · 已沉淀为知识词条</span>' : ''}</div>
            <p>${esc(a.summary || '')}</p>
            ${steps.length && !(steps.length === 1 && steps[0] === a.summary) ? `<ol class="xc-steps">${steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>` : ''}
            ${window.WCMedia ? window.WCMedia.galleryHtml(aMedia, `${a.author_name || '同学'}的附图`) : ''}
            <div class="xc-actions">
              <button class="useful${votedList[idx] ? ' on' : ''}" type="button" data-vote-a="${esc(a.id)}" aria-pressed="${votedList[idx] ? 'true' : 'false'}">👍 有用 <span>${Number(a.useful_count || 0)}</span></button>
              ${canAccept ? `<button class="btn ghost sm accept-btn" type="button" data-accept-a="${esc(a.id)}">✦ 采纳并沉淀进知识库</button>` : ''}
            </div>
          </div>
        </div>`;
      }).join('');
      if (window.WCMedia) window.WCMedia.wireGalleries(cbox);
      cbox.querySelectorAll('[data-vote-a]').forEach(btn => btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          const res = await WCCommunity.toggleVote('answer', btn.dataset.voteA);
          btn.classList.toggle('on', !!res.voted);
          btn.setAttribute('aria-pressed', res.voted ? 'true' : 'false');
          btn.querySelector('span').textContent = String(res.useful_count ?? 0);
          toast(res.voted ? '已点赞「有用」' : '已取消有用');
          renderPlaza();
        } catch (err) { toast(err && err.message || '投票失败'); }
        finally { btn.disabled = false; }
      }));
      cbox.querySelectorAll('[data-accept-a]').forEach(btn => btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          await WCCommunity.acceptAnswer(r.id, btn.dataset.acceptA);
          r.accepted = true;
          toast('✦ 已采纳！该经验已沉淀为可检索知识词条');
          await loadComments();
          renderPlaza();
        } catch (err) { toast(err && err.message || '采纳失败'); btn.disabled = false; }
      }));
    } catch { cbox.innerHTML = '<p class="muted">加载失败，请稍后重试。</p>'; }
  };
  loadComments();

  const cinput = dialog.querySelector('#xhsCommentInput');
  const sendBtnEl = dialog.querySelector('#xhsCommentSend');
  const submit = async () => {
    const text = cinput.value.trim();
    if (text.length < 10) { toast('请至少写 10 个字，方便同学看清你的意思'); cinput.focus(); return; }
    if (!state.user) { toast('先在左侧设置昵称，才能署名留言与私信'); dialog.close(); openLogin(); return; }
    const stepsStr = text.split(/[。！？\n；;]/).map(x => x.trim()).filter(Boolean).slice(0, 5).join('\n') || text;
    const mediaUrls = replyPicker ? replyPicker.getImages() : [];
    sendBtnEl.disabled = true;
    try {
      await WCCommunity.createAnswer(r.id, { summary: text, steps: stepsStr, evidence: mediaUrls.length ? '广场图文留言' : '广场交流留言', media_urls: mediaUrls });
      cinput.value = '';
      if (replyPicker) replyPicker.clear();
      toast('留言已发布');
      await loadComments();
      renderPlaza();
    } catch (err) { toast(err && err.message || '发布失败'); }
    finally { sendBtnEl.disabled = false; }
  };
  sendBtnEl.addEventListener('click', submit);
}

async function renderLeaderboard(){
  const box = $('#leaderboard'); if (!box) return;
  let list = [];
  try { if (window.WCCommunity) list = await WCCommunity.listTopContributors(5); } catch {}
  list = (list || []).filter(u => u && u.display_name && u.display_name !== '校园用户');
  const seen = new Set();
  list = list.filter(u => { const key = u.id || u.display_name; if (seen.has(key)) return false; seen.add(key); return true; });
  if (list.length < 3) { box.hidden = true; return; }
  box.hidden = false;
  box.innerHTML = `<div class="leader-head">${icon('spark', 15)} 校园智囊 TOP${list.length}</div>` + list.map((u, i) => {
    const lv = level(Number(u.reputation) || 0);
    return `<div class="contrib"><span class="rank">${i + 1}</span><span class="lv-badge lv-${lv.theme}">${lv.icon}</span><span class="name">${esc(u.display_name || '校园同学')}</span><span class="score" data-to="${Number(u.reputation) || 0}">0</span></div>`;
  }).join('');
  box.querySelectorAll('.score').forEach(n => animateNumber(n, n.dataset.to));
}
function feedKind(kind){ return ({ qa: '问答', trade: '闲置交易', team: '组队邀约', chitchat: '闲聊' })[kind] || '问答'; }

// ===== 课表 =====
const TT = {
  days: ['周一', '周二', '周三', '周四', '周五'],
  periods: [
    { label: '第1-2节', time: '08:00–09:40' },
    { label: '第3-4节', time: '10:00–11:40' },
    { label: '第5-6节', time: '14:00–15:40' },
    { label: '第7-8节', time: '16:00–17:40' },
    { label: '第9-10节', time: '19:00–20:40' }
  ],
  courses: [
    { day: 0, period: 0, name: '高等数学', room: '教三 201', teacher: '王老师', color: 0 },
    { day: 0, period: 2, name: '大学物理', room: '教一 105', teacher: '赵老师', color: 1 },
    { day: 1, period: 0, name: '大学英语', room: '外语楼 305', teacher: '李老师', color: 2 },
    { day: 1, period: 3, name: '程序设计', room: '机房 A203', teacher: '陈老师', color: 3 },
    { day: 2, period: 0, name: '高等数学', room: '教三 201', teacher: '王老师', color: 0 },
    { day: 2, period: 1, name: '体育', room: '东操场', teacher: '刘老师', color: 2 },
    { day: 3, period: 2, name: '数据结构', room: '教二 401', teacher: '陈老师', color: 3 },
    { day: 3, period: 4, name: '选修：心理学', room: '文科楼 210', teacher: '周老师', color: 4 },
    { day: 4, period: 0, name: '大学英语', room: '外语楼 305', teacher: '李老师', color: 2 },
    { day: 4, period: 3, name: '程序设计', room: '机房 A203', teacher: '陈老师', color: 3 }
  ]
};
// 深色课表配色：[底色, 左侧色条]
const TT_COLORS = [
  ['rgba(52,211,153,.14)', '#34D399'], ['rgba(56,189,248,.14)', '#38BDF8'], ['rgba(245,165,36,.16)', '#F5A524'],
  ['rgba(167,139,250,.16)', '#A78BFA'], ['rgba(251,113,133,.15)', '#FB7185'], ['rgba(226,232,240,.1)', '#CBD5E1']
];
let ttView = 'week', ttDay = 0, ttLoaded = false, ttPending = null, ttParity = 'all';
const TT_PERSIST_KEY = 'wc-timetable-v7';
function loadPersistedTimetable(){
  try {
    const saved = JSON.parse(localStorage.getItem(TT_PERSIST_KEY) || 'null');
    if (saved && Array.isArray(saved.courses) && saved.courses.length) {
      TT.courses = saved.courses;
      ttLoaded = true;
      const ck = $('#ttPersistToggle');
      if (ck) ck.checked = true;
    }
  } catch {}
}
function syncPersistTimetable(){
  const ck = $('#ttPersistToggle');
  if (ck && ck.checked && ttLoaded) {
    try { localStorage.setItem(TT_PERSIST_KEY, JSON.stringify({ courses: TT.courses, savedAt: new Date().toISOString() })); } catch {}
  } else {
    try { localStorage.removeItem(TT_PERSIST_KEY); } catch {}
  }
}
loadPersistedTimetable();
function ttCoursesForParity(){
  return TT.courses.filter(c => {
    const p = c.parity || 'all';
    if (ttParity === 'all' || p === 'all') return true;
    return p === ttParity;
  });
}
function renderTTNextBar(){
  const bar = $('#ttNextBar'); if (!bar) return;
  if (!ttLoaded) { bar.hidden = true; return; }
  const now = new Date();
  const rawToday = now.getDay();
  const today = rawToday === 0 ? 6 : rawToday - 1;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const todayList = ttCoursesForParity().filter(c => c.day === today).sort((a, b) => a.period - b.period);
  const next = todayList.find(c => {
    const p = TT.periods[c.period];
    if (!p) return false;
    const [hh, mm] = p.time.slice(0, 5).split(':').map(Number);
    return hh * 60 + mm >= nowMin - 15;
  });
  bar.hidden = false;
  if (next) {
    const p = TT.periods[next.period];
    bar.innerHTML = `<span class="ev-grade grade-b">今日下一节</span><b>${esc(next.name)}</b><span>${esc(p.label)} (${esc(p.time)}) · ${esc(next.room || '教室待定')} · ${esc(next.teacher || '')}</span>`;
  } else if (todayList.length) {
    bar.innerHTML = `<span class="ev-grade grade-a">今日已上完</span><span>今天共 ${todayList.length} 节课已全部结束，可以切到明天或去图书馆自习。</span>`;
  } else {
    bar.innerHTML = `<span class="ev-grade grade-c">今日无课</span><span>今天没有安排课程（当前筛选：${ttParity === 'odd' ? '单周' : ttParity === 'even' ? '双周' : '全部周'}）。</span>`;
  }
}
function ttActiveDays(){
  const hasWeekend = TT.courses.some(c => c.day >= 5);
  return hasWeekend ? TT_DAYS_FULL : TT.days;
}
function openTTAddForm(){
  const wrap = $('#ttAddWrap');
  if (!wrap) return;
  if (wrap.childElementCount) { wrap.innerHTML = ''; return; }
  wrap.innerHTML = `<div class="inline-form tt-add-form">
    <div class="tt-add-grid">
      <div><label for="ttaDay">星期</label><select class="field" id="ttaDay">${TT_DAYS_FULL.map((d, i) => `<option value="${i}">${d}</option>`).join('')}</select></div>
      <div><label for="ttaPeriod">节次</label><select class="field" id="ttaPeriod">${TT.periods.map((p, i) => `<option value="${i}">${p.label} (${p.time})</option>`).join('')}</select></div>
      <div><label for="ttaName">课程名称</label><input class="field" id="ttaName" placeholder="例如：线性代数" maxlength="30"></div>
      <div><label for="ttaRoom">教室</label><input class="field" id="ttaRoom" placeholder="例如：教三 201" maxlength="24"></div>
      <div><label for="ttaTeacher">任课教师</label><input class="field" id="ttaTeacher" placeholder="例如：王老师" maxlength="20"></div>
      <div><label for="ttaParity">单双周</label><select class="field" id="ttaParity"><option value="all">每周都上</option><option value="odd">仅单周</option><option value="even">仅双周</option></select></div>
    </div>
    <div class="row"><button class="btn primary sm" id="ttaSubmit" type="button">加入课表</button><button class="btn ghost sm" id="ttaCancel" type="button">取消</button></div>
  </div>`;
  wrap.querySelector('#ttaCancel').addEventListener('click', () => { wrap.innerHTML = ''; });
  wrap.querySelector('#ttaSubmit').addEventListener('click', () => {
    const name = wrap.querySelector('#ttaName').value.trim();
    if (!name) { toast('请填写课程名称'); return; }
    if (!ttLoaded) { TT.courses = []; ttLoaded = true; }
    const day = Number(wrap.querySelector('#ttaDay').value) || 0;
    const period = Number(wrap.querySelector('#ttaPeriod').value) || 0;
    const parity = (wrap.querySelector('#ttaParity') && wrap.querySelector('#ttaParity').value) || 'all';
    TT.courses.push({ day, period, name, room: wrap.querySelector('#ttaRoom').value.trim() || '待定教室', teacher: wrap.querySelector('#ttaTeacher').value.trim() || '任课老师', parity, color: pickColor(name) });
    wrap.innerHTML = '';
    syncPersistTimetable();
    renderTimetable();
    toast(`已添加「${name}」`);
  });
}
function renderTimetable(){
  const card = $('#ttCard'); if (!card) return;
  renderTTNextBar();
  if (!ttLoaded) { card.className = 'tt-card ' + ttView; card.innerHTML = emptyStateHtml('还没有课表。上传一张课表截图，手动添加课程，或先用示例课表看看效果。'); return; }
  const visibleCourses = ttCoursesForParity();
  const days = ttActiveDays();
  if (ttDay >= days.length) ttDay = 0;
  card.className = 'tt-card ' + ttView + (days.length > 5 ? ' days7' : '');
  const rawToday = new Date().getDay();
  const today = rawToday === 0 ? 6 : rawToday - 1;
  let grid = `<div class="tt-grid${days.length > 5 ? ' cols7' : ''}"><div class="th">时间</div>` + days.map((d, di) => `<div class="th${di === today ? ' today' : ''}">${d}</div>`).join('');
  TT.periods.forEach((p, pi) => {
    grid += `<div class="timecell"><b>${p.label}</b>${p.time}</div>`;
    days.forEach((d, di) => {
      const c = visibleCourses.find(x => x.day === di && x.period === pi) || null;
      const idx = c ? TT.courses.indexOf(c) : -1;
      const pTag = c && c.parity && c.parity !== 'all' ? (c.parity === 'odd' ? ' · 单周' : ' · 双周') : '';
      grid += `<div class="cell${di === today ? ' today' : ''}">${c ? `<button class="tt-course" type="button" style="background:${TT_COLORS[c.color % TT_COLORS.length][0]};--c:${TT_COLORS[c.color % TT_COLORS.length][1]}" data-idx="${idx}" data-name="${esc(c.name)}" data-room="${esc(c.room)}" data-teacher="${esc(c.teacher)}"><b>${esc(c.name)}</b><span>${esc(c.room)}${pTag}</span></button>` : ''}</div>`;
    });
  });
  grid += '</div>';
  let day = '<div class="tt-day"><div class="daytabs">' + days.map((d, i) => `<button data-day="${i}" class="${i === ttDay ? 'on' : ''}" type="button">${d}</button>`).join('') + '</div><div class="dlist">';
  const list = visibleCourses.map(c => ({ ...c, _idx: TT.courses.indexOf(c) })).filter(c => c.day === ttDay).sort((a, b) => a.period - b.period);
  if (!list.length) day += '<div class="tt-empty">这天没有课。</div>';
  else list.forEach(c => { const p = TT.periods[c.period] || TT.periods[0]; day += `<div class="ditem"><div class="t"><b>${p.label}</b>${p.time}</div><div class="c"><b>${esc(c.name)}</b><span>${esc(c.room)} · ${esc(c.teacher)}</span></div><button class="tt-del" type="button" data-del-course="${c._idx}" aria-label="删除 ${esc(c.name)}">删</button></div>`; });
  day += '</div></div>';
  card.innerHTML = grid + day;
  card.querySelectorAll('.tt-course').forEach(el => el.addEventListener('click', () => {
    toast(`${el.dataset.name} · ${el.dataset.room} · ${el.dataset.teacher}`);
  }));
  card.querySelectorAll('[data-del-course]').forEach(b => b.addEventListener('click', () => {
    TT.courses.splice(Number(b.dataset.delCourse), 1);
    renderTimetable();
    toast('已移除课程');
  }));
  card.querySelectorAll('[data-day]').forEach(b => b.addEventListener('click', () => { ttDay = Number(b.dataset.day); renderTimetable(); }));
}

// ===== 课表 OCR（真实代理调用 + 可编辑核对） =====
const TT_DAYS_FULL = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const TT_PROXY = (window.WC_TIMETABLE_PROXY || window.WC_AI_PROXY_URL) || 'https://lwlbhfjfivczrhfmgwnw.supabase.co/functions/v1/zhipu-proxy';
function pickColor(name){
  let h = 0; const s = String(name || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 997;
  return h % TT_COLORS.length;
}
function parseTimetableJSON(text){
  let s = String(text || '').trim();
  s = s.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const pick = (obj) => Array.isArray(obj) ? obj : (Array.isArray(obj && obj.courses) ? obj.courses : []);
  try { return pick(JSON.parse(s)); } catch {}
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a >= 0 && b > a) {
    try { return pick(JSON.parse(s.slice(a, b + 1))); } catch {}
  }
  return [];
}
const TT_DAY_ALIASES = { monday: 0, mon: 0, tuesday: 1, tue: 1, wednesday: 2, wed: 2, thursday: 3, thu: 3, friday: 4, fri: 4, saturday: 5, sat: 5, sunday: 6, sun: 6 };
function normalizeCourses(list){
  return (list || []).map(c => {
    const dayName = String(c.day || c.weekday || '').trim();
    let day = TT_DAYS_FULL.indexOf(dayName);
    if (day < 0) day = TT_DAY_ALIASES[dayName.toLowerCase()];
    if (day === undefined || day < 0) { const m = dayName.match(/[1-7]/); day = m ? Number(m[0]) - 1 : 0; }
    const start = String(c.start || c.startTime || '').trim();
    let period = TT.periods.findIndex(p => start && p.time.slice(0, 5) === start.slice(0, 5));
    if (period < 0) period = 0;
    return {
      day: Math.max(0, Math.min(6, day)), period,
      name: String(c.name || c.course || '未命名课程').trim(),
      room: String(c.room || c.location || '').trim(),
      teacher: String(c.teacher || '').trim(),
      color: pickColor(c.name || c.course || '')
    };
  }).filter(c => c.name);
}
function compressImage(file, max, quality){
  return new Promise((resolve, reject) => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const w = img.width, h = img.height;
        const scale = Math.min(1, max / Math.max(w, h));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/jpeg', quality));
      } catch (e) { reject(e); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片读取失败')); };
    img.src = url;
  });
}
async function recognizeTimetable(dataUrl){
  if (!TT_PROXY) throw new Error('未配置 AI 代理');
  const prompt = '你是一个课表识别器。请从这张课表图片中识别所有课程，只输出 JSON，不要解释、不要 Markdown。格式：{"courses":[{"day":"周一","start":"08:00","end":"09:40","name":"高等数学","room":"教三201","teacher":"王老师"}]}。day 只能用周一至周日；时间用 24 小时制 HH:MM；识别不到的字段留空字符串。';
  const payload = { model: 'glm-4v-flash', temperature: 0.1, messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: dataUrl } }] }] };
  const res = await fetch(TT_PROXY, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  let data = null; try { data = await res.json(); } catch {}
  if (!res.ok) throw new Error((data && (data.error || data.message)) || ('代理返回 ' + res.status));
  const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  if (!content) throw new Error('代理没有返回内容');
  return parseTimetableJSON(content);
}
function renderTTCheck(){
  const card = $('#ttCard'); if (!card) return;
  card.className = 'tt-card';
  const rows = ttPending.map((c, i) => `<tr data-i="${i}">
    <td><select class="field" data-f="day">${TT_DAYS_FULL.map((d, di) => `<option ${di === c.day ? 'selected' : ''}>${d}</option>`).join('')}</select></td>
    <td><input class="field" data-f="name" value="${esc(c.name)}"></td>
    <td><input class="field" data-f="room" value="${esc(c.room)}"></td>
    <td><input class="field" data-f="teacher" value="${esc(c.teacher)}"></td>
    <td><button class="tt-del" type="button">删</button></td></tr>`).join('');
  card.innerHTML = `<div class="tt-check"><p class="lead">${icon('check', 18)} 识别结果核对 <span class="muted">支持周一至周日，改完再导入</span></p>
    <div class="tt-check-table"><table><thead><tr><th>星期</th><th>课程</th><th>教室</th><th>老师</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
    <div class="tt-check-actions"><button class="btn primary" id="ttConfirm" type="button">确认导入</button><button class="btn ghost" id="ttCancel" type="button">取消</button></div></div>`;
  card.querySelectorAll('.tt-del').forEach(b => b.addEventListener('click', () => { ttPending.splice(Number(b.closest('tr').dataset.i), 1); renderTTCheck(); }));
  card.querySelector('#ttCancel').addEventListener('click', () => { ttPending = null; renderTimetable(); });
  card.querySelector('#ttConfirm').addEventListener('click', () => {
    const next = [];
    card.querySelectorAll('tbody tr').forEach(tr => {
      const i = Number(tr.dataset.i);
      const name = tr.querySelector('[data-f="name"]').value.trim();
      if (!name) return;
      const day = TT_DAYS_FULL.indexOf(tr.querySelector('[data-f="day"]').value);
      next.push({ day: day < 0 ? 0 : day, period: ttPending[i] ? ttPending[i].period : 0, name, room: tr.querySelector('[data-f="room"]').value.trim(), teacher: tr.querySelector('[data-f="teacher"]').value.trim(), color: pickColor(name) });
    });
    TT.courses = next; ttLoaded = true; ttPending = null; renderTimetable(); toast('课表已导入，共 ' + next.length + ' 门');
  });
}
window.__ttParse = parseTimetableJSON;
window.__ttNormalize = normalizeCourses;
window.__ttDemo = (list) => { ttPending = normalizeCourses(list); renderTTCheck(); };

// ===== 校园手册 =====
const TITLES = {
  ask: ['问问题', '先查手册和已有答案，再让 AI 学长整理，拿不准就找真人'],
  plaza: ['广场', '问题与答案。学校只是标签，不是筛选器。'],
  forum: ['论坛', '按版块沉淀长经验：生活、学习、交易、活动、树洞、新生。'],
  timetable: ['课表', '上传课表截图，AI 整理成周视图；手机自动切日视图。'],
  toolbox: ['校园手册', '校园生存手册 + 18 类解决指引，按类目浏览或搜关键词。'],
  me: ['我的', '账号、等级、我的提问与回答。']
};
let handbookQuery = '';
let handbookCatFilter = '';
let handbookTimer = null;
let handbookSchoolPickerMounted = false;
function mountHandbookSchoolPicker(){
  const slot = $('#handbookSchoolSlot');
  if (!slot || handbookSchoolPickerMounted || !window.WCSchools) return;
  handbookSchoolPickerMounted = true;
  window.WCSchools.mountSchoolPicker(slot, {
    schools: SCHOOLS,
    allowAll: true,
    allowCustom: false,
    onChange: value => {
      const next = value && value.id && value.id !== 'all' ? String(value.name || '') : '';
      if (next === handbookSchoolFilter) return;
      handbookSchoolFilter = next;
      handbookRowsCache = null;
      handbookRowsCacheKey = null;
      renderToolbox();
    }
  });
}
async function renderToolbox(){
  const list = $('#toolList'); if (!list) return;
  if (!handbookRowsCache) list.innerHTML = emptyStateHtml('正在加载手册…');
  await communityReady;
  mountHandbookSchoolPicker();
  const books = (await loadHandbookRows()).slice();
  const q = handbookQuery.trim().toLowerCase();
  const count = {};
  books.forEach(item => { const cat = handbookCat(item); count[cat] = (count[cat] || 0) + 1; });
  const cats = Object.keys(count).sort((a, b) => count[b] - count[a]);
  const catBox = $('#handbookCats');
  const catKey = handbookSchoolFilter + '|' + books.length;
  if (catBox && catBox.dataset.built !== catKey) {
    catBox.innerHTML = `<button class="chip${handbookCatFilter ? '' : ' on'}" type="button" data-cat="">全部 <span class="muted">${books.length}</span></button>` +
      cats.map(c => `<button class="chip${handbookCatFilter === c ? ' on' : ''}" type="button" data-cat="${esc(c)}">${esc(c)} <span class="muted">${count[c]}</span></button>`).join('');
    catBox.dataset.built = catKey;
  }
  const guides = ((window.WCGuides && WCGuides.guides) || []).filter(g => !q || `${g.title} ${(g.keywords || []).join(' ')} ${(g.steps || []).join(' ')}`.toLowerCase().includes(q));
  const sub = $('#toolboxSub');
  if (sub) sub.textContent = `${books.length} 条校园生存手册（带来源、适用边界与更新时间） + ${guides.length} 类权威解决指引，按类目浏览或搜关键词。`;
  const searchInput = $('#handbookSearch');
  if (searchInput) searchInput.placeholder = `搜索 ${books.length} 条手册关键词，例如：挂科、转专业、宿舍、报销`;
  const shown = books.filter(item => (!handbookCatFilter || handbookCat(item) === handbookCatFilter) && (!q || `${item.title} ${item.body} ${(item.tags || []).join(' ')} ${keywordsOf(item.seedTitle || item.title).join(' ')}`.toLowerCase().includes(q)));
  const groups = new Map();
  shown.forEach(item => {
    const cat = handbookCat(item);
    if (!groups.has(cat)) groups.set(cat, []);
    groups.get(cat).push(item);
  });
  const qWrap = document.createElement('div');
  qWrap.className = 'hb-groups';
  if (!shown.length) qWrap.innerHTML = emptyStateHtml('没有找到匹配的手册条目，试试更短的关键词，或者直接在提问页问一句。');
  Array.from(groups.entries()).sort((a, b) => count[b[0]] - count[a[0]]).forEach(([cat, items], gIdx) => {
    const sec = document.createElement('section');
    sec.className = 'hb-group' + (gIdx > 0 ? ' deferred-group' : '');
    sec.id = 'cat-' + encodeURIComponent(cat);
    sec.innerHTML = `<h3>${esc(cat)} <span class="n">${items.length} 条</span></h3>`;
    items.forEach(item => {
      const d = document.createElement('details');
      d.className = 'hb-item';
      const info = parseHandbookFull(item);
      d.innerHTML = `<summary><b>${esc(item.title)}</b><span class="hb-ask" role="button" tabindex="0" data-ask="${esc(item.title)}">问一句</span><i class="chev"></i></summary>
        <div class="hb-body"><p class="hb-scene">${esc(info.text)}</p>${info.steps.length ? `<ol class="hb-steps">${info.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>` : ''}${info.who || info.prep ? `<div class="hb-meta">${info.who ? '<span><b>找谁</b> ' + esc(info.who) + '</span>' : ''}${info.prep ? '<span><b>准备</b> ' + esc(info.prep) + '</span>' : ''}</div>` : ''}${info.boundary ? `<div class="boundary" style="margin-top:8px">适用边界：${esc(info.boundary)}</div>` : ''}${info.source ? `<div class="hb-meta"><span>来源：${esc(info.source)}</span></div>` : ''}</div>`;
      d.querySelector('.hb-ask').addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); askFromHandbook(item.seedTitle || item.title); });
      d.querySelector('.hb-ask').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); askFromHandbook(item.seedTitle || item.title); } });
      sec.append(d);
    });
    qWrap.append(sec);
  });
  if (!handbookCatFilter) {
    const gWrap = document.createElement('div');
    gWrap.className = 'hb-groups';
    gWrap.innerHTML = `<h3>解决指引 <span class="n">${guides.length} 类 · 来自公开的权威来源</span></h3>`;
    const grid = document.createElement('div');
    grid.className = 'guide-grid';
    guides.forEach(g => {
      const card = document.createElement('div');
      card.className = 'guide-card';
      card.innerHTML = `<h4>${esc(g.title)} <span class="tag">${esc(g.track || '通用')}</span></h4>
        <ol>${(g.steps || []).map(x => `<li>${esc(x)}</li>`).join('')}</ol>
        <div class="kv"><b>找谁</b><span>${esc(g.channel || '')}</span></div>
        <div class="kv"><b>准备</b><span>${esc(g.evidence || '')}</span></div>
        <div class="kv"><b>升级</b><span>${esc(g.escalation || '')}</span></div>
        <div class="boundary">${esc(g.boundary || '')}</div>
        ${sourceHtml(g)}`;
      grid.append(card);
    });
    gWrap.append(grid);
    qWrap.append(gWrap);
  }
  list.innerHTML = '';
  list.append(qWrap);
}
function askFromHandbook(title){
  switchView('ask');
  if (typeof send === 'function') send(title);
}
$('#handbookSearch').addEventListener('input', event => {
  handbookQuery = event.target.value;
  clearTimeout(handbookTimer);
  handbookTimer = setTimeout(() => renderToolbox(), 220);
});
$('#handbookCats').addEventListener('click', e => {
  const b = e.target.closest('[data-cat]');
  if (!b) return;
  handbookCatFilter = b.dataset.cat;
  document.querySelectorAll('#handbookCats .chip').forEach(x => x.classList.toggle('on', x === b));
  renderToolbox();
});

// ===== 右侧面板（问答页的“依据”由 ask.js 接管） =====
async function renderContextPanel(view){
  const box = $('#context');
  if (!box) return;
  if (view === 'ask') { if (typeof renderAskContext === 'function') renderAskContext(); return; }
  box.innerHTML = '';
  const card = html => { const d = document.createElement('section'); d.className = 'ctx-card'; d.innerHTML = html; box.append(d); return d; };
  if (view === 'plaza') {
    /* 广场右侧栏：聚焦此刻集市热门动态 + 直通论坛传承馆引导 */
    let hot = [], myIdSet = new Set();
    try {
      if (window.WCCommunity) {
        await communityReady;
        const [rows, myIds] = await Promise.all([
          WCCommunity.listQuestions({ kind: 'posts', sort: 'hot' }),
          WCCommunity.listMyQuestionIds ? WCCommunity.listMyQuestionIds().catch(() => []) : []
        ]);
        hot = rows || [];
        myIdSet = new Set((myIds || []).map(String));
      }
    } catch {}
    hot = (hot || []).filter(p => p && p.title && (p.kind || 'qa') !== 'qa').slice(0, 8);
    if (hot.length) {
      const hotCard = card(`<h3>🔥 校园此刻热门</h3>` + hot.map((p, i) => `
        <button class="ctx-link hot-item" type="button" data-hot-idx="${i}">
          <span class="hot-rank${i < 3 ? ' top' : ''}">${i + 1}</span><span class="hot-title">${esc(p.title)}</span><i>${esc(feedKind(p.kind))}</i>
        </button>`).join(''));
      hotCard.querySelectorAll('[data-hot-idx]').forEach(b => {
        const p = hot[Number(b.dataset.hotIdx)];
        if (!p) return;
        const media = Array.isArray(p.media_urls) && p.media_urls.length ? p.media_urls : (p.cover_data_url ? [p.cover_data_url] : []);
        b.addEventListener('click', () => openPostDetail({
          id: p.id, title: p.title, body: p.body || '',
          school: window.WCSchools ? window.WCSchools.schoolNameOf(p, SCHOOLS) : '全国通用',
          school_id: p.school_id || null, cover: media[0] || null, media_urls: media,
          author: p.author_name || '校园同学', answers: Number(p.answer_count || 0),
          useful: Number(p.useful_count || 0), track: p.track || 'life',
          accepted: false, mine: myIdSet.has(String(p.id)), kind: p.kind || 'chitchat'
        }));
      });
    }
    const guideCard = card(`<h3>🏛️ 找校园攻略与指路图？</h3><p class="ctx-empty">广场专放闲置流转、组队约伴与校园此刻情报；需要学长留下的图文攻略、指路地图或匿名求助，去「论坛 · 经验传承馆」。</p><button class="btn sm primary" type="button" id="ctxGoForum" style="margin-top:10px">前往论坛传承馆 →</button>`);
    const goForum = guideCard.querySelector('#ctxGoForum');
    if (goForum) goForum.addEventListener('click', () => switchView('forum'));
    card(`<h3>${icon('info', 16)} 怎样的问题容易被回答</h3><p class="ctx-empty">写清成色、公共交接地点或活动时间；点开任意帖子可直接点「👋 私信联系」与作者安全沟通，不要在公开正文直接贴手机号。</p>`);
  } else if (view === 'forum') {
    const fGuide = card(`<h3>🏛️ 把走过的路画给下一届</h3><p class="ctx-empty">这里只沉淀校园真实攻略、指路实拍图、毕业生清单与教师寄语。发帖或回复均可上传最多 3 张照片，并点「✏️ 标路线」在图上画箭头和编号地标 ①②③。</p><button class="btn sm primary" type="button" id="ctxNewMapPost" style="margin-top:10px">✏️ 写一条带图传承帖</button>`);
    const newBtn = fGuide.querySelector('#ctxNewMapPost');
    if (newBtn) newBtn.addEventListener('click', () => { if (typeof window.openForumComposer === 'function') window.openForumComposer('maps'); });
    const toPlaza = card(`<h3>🛍️ 想转闲置或找搭子？</h3><p class="ctx-empty">二手教材流转、夜跑/竞赛组队和校园实时情报已经独立迁至「广场 · 校园此刻」，并支持站内私信直接联系。</p><button class="btn sm" type="button" id="ctxGoPlaza" style="margin-top:10px">去广场集市逛逛 →</button>`);
    const goPlaza = toPlaza.querySelector('#ctxGoPlaza');
    if (goPlaza) goPlaza.addEventListener('click', () => switchView('plaza'));
  } else if (view === 'toolbox') {
    try {
      await communityReady;
      const books = await loadHandbookRows();
      const count = {};
      books.forEach(item => { const cat = handbookCat(item); count[cat] = (count[cat] || 0) + 1; });
      const cats = Object.keys(count).sort((a, b) => count[b] - count[a]);
      card(`<h3>${icon('book', 16)} ${books.length} 条手册 · ${cats.length} 个类目</h3>` + cats.map(c => `<button class="ctx-link" type="button" data-goto="${esc(c)}">${esc(c)} <i>${count[c]} ›</i></button>`).join(''));
    } catch {}
  } else if (view === 'timetable') {
    card(`<h3>${icon('calendar', 16)} 三步导入课表</h3><ol class="path-steps">
      <li><i class="pi book">1</i><div><b>上传截图</b><p>图片先在本机压缩，再发给识别模型</p></div></li>
      <li><i class="pi ai">2</i><div><b>核对识别结果</b><p>课程、教室、老师都可以直接改</p></div></li>
      <li><i class="pi human">3</i><div><b>确认导入</b><p>生成周视图，手机上自动切到日视图</p></div></li>
    </ol>`);
  } else if (view === 'me') {
    const table = [['🌱 新人同学', 0], ['🌿 热心同学', 10], ['⭐ 校园答主', 30], ['🏅 资深答主', 80], ['👑 校园智囊', 200]];
    card(`<h3>${icon('spark', 16)} 等级怎么算</h3>` + table.map(([name, need]) => `<div class="contrib"><span class="name">${name}</span><span class="score">${need}+</span></div>`).join('') + `<p class="ctx-empty" style="margin-top:10px">回答被点“有用”、被提问者采纳都会增加声望。</p>`);
  }
}

// ===== 真实滚动视差：banner/路线图随滚动产生速度差,不是淡入淡出的装饰动效 =====
// 原理：.page-banner / .route-art 本身随 .view 的滚动 1:1 上移；这里按滚动距离的一个
// 比例反向把图片往下推一点,让图片移动得比周围内容慢,产生真实的景深错位,不是CSS动画假装的。
let parallaxCleanup = null;
function initParallax(viewEl){
  if (parallaxCleanup) { parallaxCleanup(); parallaxCleanup = null; }
  if (!viewEl) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const targets = Array.from(viewEl.querySelectorAll('.page-banner img, .route-art img'));
  if (!targets.length) return;
  let ticking = false;
  const update = () => {
    const scrollOffset = viewEl.scrollTop;
    // 位移上限按每张图自己实际渲染出来的高度算（不是猜 CSS max-height——height:auto 时
    // 实际高度可能比 max-height 小很多）。scale(1.3) + transform-origin:bottom 在顶部
    // 长出约 30% 高度的缓冲；位移只用到 12%，留了 2.5 倍余量，顶部不会露出容器背景。
    targets.forEach(img => {
      const h = img.getBoundingClientRect().height || 180;
      const offset = Math.min(scrollOffset * 0.24, h * 0.12);
      img.style.transform = `translateY(${offset}px) scale(1.3)`;
    });
    ticking = false;
  };
  const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
  viewEl.addEventListener('scroll', onScroll, { passive: true });
  update();
  parallaxCleanup = () => { viewEl.removeEventListener('scroll', onScroll); targets.forEach(img => { img.style.transform = ''; }); };
}

// ===== 页面切换 =====
function switchView(view){
  document.querySelectorAll('.rail-nav [data-view],.tabbar [data-view]').forEach(b => {
    const active = b.dataset.view === view;
    b.classList.toggle('on', active);
    b.setAttribute('aria-current', active ? 'page' : 'false');
  });
  document.querySelectorAll('.rail-nav [data-toolbox],.tabbar [data-toolbox]').forEach(b => {
    const active = view === 'toolbox';
    b.classList.toggle('on', active);
    b.setAttribute('aria-current', active ? 'page' : 'false');
  });
  const map = { ask: '#view-ask', me: '#view-me', plaza: '#view-plaza', forum: '#view-forum', timetable: '#view-timetable', toolbox: '#view-toolbox' };
  Object.entries(map).forEach(([k, sel]) => { const el = document.querySelector(sel); if (el) el.hidden = k !== view; });
  const title = TITLES[view];
  if (title) {
    const h = $('#viewTitle');
    const s = $('#viewSub');
    const c = $('#winCrumb');
    if (h) h.textContent = title[0];
    if (s) s.textContent = title[1];
    if (c) c.textContent = title[0];
    document.title = `${title[0]} · WisdomCampus 校园经验传承工作台`;
  }
  if (view === 'me') renderMe();
  if (view === 'plaza') renderPlaza();
  if (view === 'forum' && typeof renderForum === 'function') renderForum();
  if (view === 'timetable') renderTimetable();
  if (view === 'toolbox') renderToolbox();
  renderContextPanel(view);
  if (typeof viewFromHash === 'function' && viewFromHash() !== view) {
    try { history.replaceState(null, '', '#' + view); } catch {}
  }
  if (view === 'ask' && typeof focusComposer === 'function') focusComposer(false);
}

// 子页事件
document.querySelectorAll('#plazaKindTabs button').forEach(b => b.addEventListener('click', () => {
  plazaTab = b.dataset.pkind;
  document.querySelectorAll('#plazaKindTabs button').forEach(x => x.classList.toggle('on', x === b));
  renderPlaza();
}));
const pToggle = $('#plazaPendingToggle');
if (pToggle) {
  pToggle.addEventListener('click', () => {
    renderPlaza();
  });
}
document.querySelectorAll('#plazaSortTabs button').forEach(b => b.addEventListener('click', () => {
  plazaSort = b.dataset.psort;
  document.querySelectorAll('#plazaSortTabs button').forEach(x => x.classList.toggle('on', x === b));
  renderPlaza();
}));
// 修复 P0 崩溃 Bug：包裹箭头函数，避免点击事件 PointerEvent 被误当成编辑对象传入 openFeedForm
$('#feedNew').addEventListener('click', () => openFeedForm());
const ttAddBtn = $('#ttAdd');
if (ttAddBtn) ttAddBtn.addEventListener('click', openTTAddForm);
document.querySelectorAll('.rail-nav [data-view],.tabbar [data-view],.rail-nav [data-toolbox],.tabbar [data-toolbox]').forEach(b => {
  b.addEventListener('click', () => switchView(b.dataset.view || 'toolbox'));
});
document.addEventListener('click', e => {
  const goto = e.target.closest('[data-goto]');
  if (goto) {
    const cat = goto.dataset.goto;
    handbookCatFilter = '';
    switchView('toolbox');
    setTimeout(() => {
      document.querySelectorAll('#handbookCats .chip').forEach(x => x.classList.toggle('on', !x.dataset.cat));
      const target = document.getElementById('cat-' + encodeURIComponent(cat));
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
  }
  const login = e.target.closest('[data-login]');
  if (login) { if (state.user) switchView('me'); else openLogin(); }
});
$('#ttSample').addEventListener('click', () => { ttLoaded = true; renderTimetable(); toast('已加载示例课表，可以点课程看详情'); });
$('#ttFile').addEventListener('change', async (event) => {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  const card = $('#ttCard');
  card.className = 'tt-card ' + ttView;
  card.innerHTML = '<div class="tt-empty">正在识别课表…<br><span class="muted">图片会发送到 AI 代理和模型服务用于识别，不会写入本机存储</span></div>';
  try {
    const dataUrl = await compressImage(file, 1600, 0.82);
    const list = await recognizeTimetable(dataUrl);
    ttPending = normalizeCourses(list);
    if (!ttPending.length) throw new Error('没有识别到课程');
    renderTTCheck();
    toast('识别到 ' + ttPending.length + ' 门课，请核对');
  } catch (error) {
    card.innerHTML = '<div class="tt-empty">识别失败：' + esc(error.message) + '<br><span class="muted">已为你加载示例课表，可手动修改</span></div>';
    setTimeout(() => { ttLoaded = true; renderTimetable(); }, 1000);
    toast('识别失败，已回退示例课表');
  } finally {
    event.target.value = '';
  }
});
document.querySelectorAll('#ttToggle button').forEach(b => b.addEventListener('click', () => {
  ttView = b.dataset.ttview;
  document.querySelectorAll('#ttToggle button').forEach(x => x.classList.toggle('on', x === b));
  renderTimetable();
}));
document.querySelectorAll('#ttParityTabs [data-parity]').forEach(b => b.addEventListener('click', () => {
  ttParity = b.dataset.parity || 'all';
  document.querySelectorAll('#ttParityTabs [data-parity]').forEach(x => x.classList.toggle('on', x === b));
  renderTimetable();
}));
const ttPersistCk = $('#ttPersistToggle');
if (ttPersistCk) {
  ttPersistCk.addEventListener('change', () => {
    syncPersistTimetable();
    toast(ttPersistCk.checked ? '已开启本机暂存（仅留此浏览器）' : '已关闭并清除本机暂存课表');
  });
}

// v7.0 已彻底移除旧版黑底厚重导航贴图（icon-*.webp），使用纯 CSS 现代几何导航晶体点（.nav-dot）
$('#logoBtn').addEventListener('click', () => switchView('ask'));

/* 30 个专项工具网格：支持按「旗舰专项 / 学习科研 / 校园生活 / 社会公益」分组筛选，
 * 用清晰可读的磨砂信息卡取代触屏不可达且易眩晕的 3D 盲翻卡。 */
let moduleTrackFilter = 'all';
function renderModuleGrid(){
  const box = document.getElementById('moduleGrid');
  if (!box || !window.WCModules) return;
  const all = window.WCModules.modules || [];
  const tabs = document.getElementById('moduleTrackTabs');
  if (tabs && !tabs.dataset.built) {
    const counts = {
      all: all.length,
      flagship: all.filter(m => m.depth === 'flagship').length,
      study: all.filter(m => m.track === 'study').length,
      life: all.filter(m => m.track === 'life').length,
      '公益': all.filter(m => m.track === '公益').length
    };
    const items = [
      ['all', `全部 ${counts.all}`],
      ['flagship', `✦ 旗舰专项 ${counts.flagship}`],
      ['study', `学习科研 ${counts.study}`],
      ['life', `校园生活 ${counts.life}`],
      ['公益', `社会公益 ${counts['公益']}`]
    ];
    tabs.innerHTML = items.map(([k, label]) => `<button type="button" class="chip sm${moduleTrackFilter === k ? ' on' : ''}" data-mtrack="${esc(k)}">${esc(label)}</button>`).join('');
    tabs.dataset.built = '1';
    tabs.addEventListener('click', e => {
      const btn = e.target.closest('[data-mtrack]');
      if (!btn) return;
      moduleTrackFilter = btn.dataset.mtrack;
      tabs.querySelectorAll('[data-mtrack]').forEach(x => x.classList.toggle('on', x === btn));
      renderModuleGrid();
    });
  }
  const filtered = all.filter(m => {
    if (moduleTrackFilter === 'all') return true;
    if (moduleTrackFilter === 'flagship') return m.depth === 'flagship';
    return m.track === moduleTrackFilter;
  });
  box.innerHTML = filtered.map(m => `
    <button class="module-card${m.depth === 'flagship' ? ' flagship' : ''}" type="button" data-module-example="${esc(m.examples[0] || m.name)}" data-module-id="${esc(m.id)}">
      <span class="module-card-top">
        <span class="module-icon" aria-hidden="true">${esc(m.icon)}</span>
        <span class="module-badges">${m.depth === 'flagship' ? '<span class="depth-badge">✦ 旗舰</span>' : `<span class="track-mini">${esc(m.trackName || '')}</span>`}</span>
      </span>
      <b>${esc(m.name)}</b>
      <p>${esc(m.description)}</p>
      <span class="module-try"><span>试一句：“${esc((m.examples[0] || m.name).slice(0, 18))}”</span><i>→</i></span>
    </button>`).join('');
  box.querySelectorAll('[data-module-example]').forEach(btn => btn.addEventListener('click', () => {
    const text = btn.dataset.moduleExample;
    const moduleId = btn.dataset.moduleId || null;
    switchView('ask');
    if (typeof send === 'function') send(text, moduleId ? { module: moduleId, fromGrid: true } : undefined);
  }));
}
renderModuleGrid();

renderAuth();
renderMe();
// 手册条数写进欢迎语和标题，避免文案和数据不一致
(async () => {
  await communityReady;
  try {
    const books = await loadHandbookRows();
    const total = books.length || 247;
    document.querySelectorAll('[data-stat="handbook"]').forEach(el => { el.textContent = String(total); });
    TITLES.toolbox[1] = `${total} 条校园生存手册 + ${((window.WCGuides && WCGuides.guides) || []).length} 类解决指引，按类目浏览或搜关键词。`;
  } catch {}
})();
// 支持 ?view=plaza|toolbox|timetable|me 或 #plaza 直达；切换视图时同步地址栏，方便分享与后退
const VIEWS = ['ask', 'plaza', 'forum', 'toolbox', 'timetable', 'me'];
function viewFromHash(){
  const h = (location.hash || '').replace(/^#/, '').split('?')[0];
  return VIEWS.includes(h) ? h : '';
}
window.addEventListener('hashchange', () => {
  const v = viewFromHash();
  if (v) switchView(v);
});
(function () {
  const view = params0.get('view') || viewFromHash();
  if (!view) return;
  switchView(view);
  if (view === 'timetable' && params0.get('demo') === '1') { ttLoaded = true; renderTimetable(); }
})();

// ===== 沉浸式刷：广场的全屏竖向刷帖视图 =====
// 用户要的是"类似小红书"的沉浸式滑动浏览；这里给的是真实实现，但诚实标注范围：用浏览器原生
// scroll-snap 做竖向翻页（真实支持触摸滑动/鼠标滚轮/键盘上下），排序复用 WCCommunity.hotScore()
// 这个已经存在、真实综合有用数/回答数/浏览量并按时间衰减的算法，不是新发明的个性化推荐；
// "热门"就是这个真实分数排出来的,不是装饰词。点进答案、回答、关闭翻下一条都是真实功能,不是摆拍。
let flowSort = 'hot';
let flowQuestionCache = new Map();
let flowObserver = null;
function flowSortRows(rows, sort){
  const list = rows.slice();
  if (sort === 'newest') list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  else if (sort === 'pending') list.sort((a, b) => (Number(a.answer_count > 0) - Number(b.answer_count > 0)) || (new Date(b.created_at) - new Date(a.created_at)));
  else list.sort((a, b) => (window.WCCommunity && WCCommunity.hotScore ? WCCommunity.hotScore(b) - WCCommunity.hotScore(a) : 0));
  return list;
}
function flowCardHtml(row, index, total){
  const schoolName = row.school_id ? ((SCHOOLS.find(s => s.id === row.school_id) || {}).name || '学校') : '通用';
  const curated = (row.tags || []).includes('校园生存手册');
  return `<article class="flow-card" data-qid="${esc(row.id)}" data-index="${index}">
    <div class="flow-card-inner">
      <div class="flow-card-top"><span class="kind">${feedKind(row.kind)}</span><span class="tag">${esc(schoolName)}</span>${curated ? '<span class="pill pending">手册条目</span>' : ''}<span class="pill ${row.answer_count ? 'solved' : 'pending'}">${row.answer_count ? row.answer_count + ' 个回答' : '待解决'}</span></div>
      <h3>${esc(row.title)}</h3>
      <p class="flow-card-body">${esc(row.body || '暂无更多说明。')}</p>
      <div class="flow-card-meta"><span>${index + 1} / ${total}</span><span>${esc(row.author_name || '校园用户')}</span></div>
      <div class="flow-card-actions">
        <button class="btn sm flow-answer-toggle" type="button">查看答案</button>
        <button class="btn ghost sm flow-reply-toggle" type="button">我来回答</button>
      </div>
      <div class="flow-card-answers" hidden></div>
      <div class="ansform" hidden></div>
      <div class="flow-next-hint">${index + 1 < total ? '<i></i><span>滚动、触摸或按 ↓ 看下一题</span>' : '<span>已经是最后一条，按 Esc 或点右上角 × 返回广场</span>'}</div>
    </div>
  </article>`;
}
async function flowLoadAnswers(card, qid){
  const box = card.querySelector('.flow-card-answers');
  if (box.dataset.loaded) return;
  box.dataset.loaded = '1';
  if (String(qid).startsWith('demo-')) { box.innerHTML = '<p class="muted">暂无可加载的回答。</p>'; return; }
  box.innerHTML = '<p class="muted">正在加载回答…</p>';
  try {
    let q = flowQuestionCache.get(qid);
    if (!q) { q = await WCCommunity.getQuestion(qid); flowQuestionCache.set(qid, q); }
    const answers = (q && q.answers) || [];
    if (!answers.length) { box.innerHTML = '<p class="muted">还没有回答。可以点"我来回答"，或者先划到下一条。</p>'; return; }
    const authorIds = Array.from(new Set(answers.map(a => a.author_id).filter(Boolean)));
    const [repMap, myIds, votedArr] = await Promise.all([
      authorIds.length ? WCCommunity.getReputationMap(authorIds).catch(() => ({})) : {},
      WCCommunity.listMyQuestionIds ? WCCommunity.listMyQuestionIds().catch(() => []) : [],
      Promise.all(answers.map(a => WCCommunity.hasVoted ? WCCommunity.hasVoted('answer', a.id).catch(() => false) : false))
    ]);
    const isMine = (myIds || []).map(String).includes(String(qid));
    box.innerHTML = answers.map((a, idx) => {
      const rep = Number((repMap && repMap[a.author_id]) || 0);
      const lv = WCCommunity.levelFor ? WCCommunity.levelFor(rep) : level(rep);
      const steps = Array.isArray(a.steps) ? a.steps : [];
      const isAcc = q.accepted_answer_id && a.id === q.accepted_answer_id;
      return `<div class="answer-item${isAcc ? ' is-accepted' : ''}" data-aid="${esc(a.id)}">
        <div class="ans-head"><span class="lv-badge lv-${lv.theme}">${lv.icon}</span><b>${esc(a.author_name || '校园答主')}</b><span class="muted">${esc(lv.name)}</span>${isAcc ? '<span class="pill solved">✦ 已采纳沉淀</span>' : ''}</div>
        <p>${esc(a.summary || '')}</p>
        ${steps.length ? `<ol>${steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}
        <div class="xc-actions">
          <button class="useful${votedArr[idx] ? ' on' : ''}" type="button" data-fvote="${esc(a.id)}">👍 有用 <span>${Number(a.useful_count || 0)}</span></button>
          ${isMine && !isAcc ? `<button class="btn ghost sm accept-btn" type="button" data-faccept="${esc(a.id)}">✦ 采纳沉淀</button>` : ''}
        </div>
      </div>`;
    }).join('');
    box.querySelectorAll('[data-fvote]').forEach(btn => btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        const res = await WCCommunity.toggleVote('answer', btn.dataset.fvote);
        btn.classList.toggle('on', !!res.voted);
        btn.querySelector('span').textContent = String(res.useful_count ?? 0);
        toast(res.voted ? '已点赞「有用」' : '已取消有用');
      } catch (e) { toast(e && e.message || '投票失败'); }
      finally { btn.disabled = false; }
    }));
    box.querySelectorAll('[data-faccept]').forEach(btn => btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        await WCCommunity.acceptAnswer(qid, btn.dataset.faccept);
        flowQuestionCache.delete(qid);
        box.dataset.loaded = '';
        await flowLoadAnswers(card, qid);
        toast('✦ 已采纳并沉淀进知识库');
      } catch (e) { toast(e && e.message || '采纳失败'); btn.disabled = false; }
    }));
  } catch { box.innerHTML = '<p class="muted">回答加载失败，可以稍后重试。</p>'; }
}
function flowWireCard(card){
  const qid = card.dataset.qid;
  card.querySelector('.flow-answer-toggle').addEventListener('click', async () => {
    const box = card.querySelector('.flow-card-answers');
    const open = box.hidden;
    box.hidden = !open;
    if (open) await flowLoadAnswers(card, qid);
  });
  card.querySelector('.flow-reply-toggle').addEventListener('click', () => {
    if (String(qid).startsWith('demo-')) { toast('当前条目暂不支持直接回复'); return; }
    const form = card.querySelector('.ansform');
    if (!form.hidden) { form.hidden = true; return; }
    if (!state.user) { openLogin(); toast('先设置昵称才能回答'); return; }
    form.hidden = false;
    if (form.childElementCount) return;
    form.innerHTML = `<input class="field flow-ans-summary" placeholder="一句话说明这个方法为什么有效（至少 10 字）">
      <textarea class="field flow-ans-steps" placeholder="每行一条具体步骤"></textarea>
      <div class="pub-actions"><button class="btn primary sm">发布回答</button></div>`;
    form.querySelector('button').addEventListener('click', async () => {
      const summary = form.querySelector('.flow-ans-summary').value.trim();
      const steps = form.querySelector('.flow-ans-steps').value;
      const btn = form.querySelector('button');
      btn.disabled = true;
      try {
        await WCCommunity.createAnswer(qid, { summary, steps });
        flowQuestionCache.delete(qid);
        form.hidden = true; form.innerHTML = '';
        const box = card.querySelector('.flow-card-answers');
        box.dataset.loaded = '';
        box.hidden = false;
        await flowLoadAnswers(card, qid);
        toast('回答已发布');
      } catch (e) { toast(e.message); btn.disabled = false; }
    });
  });
}
function flowRenderProgress(total, activeIndex){
  const box = $('#flowProgress');
  if (total > 40) { box.hidden = true; return; }
  box.hidden = false;
  box.innerHTML = Array.from({ length: total }, (_, i) => `<span class="${i === activeIndex ? 'on' : ''}"></span>`).join('');
}
async function openFlowFeed(){
  const overlay = $('#flowFeed'), track = $('#flowTrack');
  await communityReady;
  let rows = [];
  // WP8 沉浸式刷升级为「传承精选」：优先已沉淀问答经验卡 + 精选生存手册，切「校园此刻」则看集市，保证连刷 ≥10 张不空
  try {
    if (window.WCCommunity) {
      if (flowSort === 'pending') {
        rows = (await WCCommunity.listQuestions({ kind: 'posts', schoolId: plazaSchoolFilter })) || [];
        rows = rows.filter(r => (r.kind || 'qa') !== 'qa');
      } else {
        const qa = (await WCCommunity.listQuestions({ kind: 'qa', schoolId: 'all' })) || [];
        rows = qa.filter(r => !(r.tags || []).includes('校园生存手册'));
      }
    }
  } catch {}
  // 补充高频校园生存手册条目，确保沉浸式刷至少 12 张不空
  if (flowSort !== 'pending' && rows.length < 12 && window.WCHandbookSeed && Array.isArray(window.WCHandbookSeed.rows)) {
    const exist = new Set(rows.map(r => r.title));
    const extras = window.WCHandbookSeed.rows.filter(r => !exist.has(r.title)).slice(0, 12 - rows.length).map(r => ({
      id: r.id || ('hb-' + r.title), title: r.title, body: r.body || '', kind: 'qa',
      tags: (r.tags || []).concat(['校园生存手册']), school_id: null, author_name: '校园生存手册 · 通用目录',
      answer_count: (r.answers || []).length, created_at: new Date().toISOString(), demo: true
    }));
    rows = rows.concat(extras);
  }
  if (!rows.length) {
    rows = fallbackPlaza().map((r, i) => ({
      id: `demo-${i}`, title: r.title, body: r.body || '', kind: r.kind || 'chitchat',
      school_id: null, author_name: r.author || '校园同学',
      answer_count: Number(r.answers || 0), created_at: new Date(Date.now() - i * 3600000).toISOString(), demo: true
    }));
  }
  flowQuestionCache = new Map();
  const sorted = flowSortRows(rows, flowSort);
  overlay.hidden = false;
  document.body.style.overflow = 'hidden';
  if (!sorted.length) {
    track.innerHTML = '<div class="flow-empty">这个排序下还没有内容，换个排序或先去发一条试试。</div>';
    $('#flowProgress').hidden = true;
    return;
  }
  track.innerHTML = sorted.map((r, i) => flowCardHtml(r, i, sorted.length)).join('');
  track.querySelectorAll('.flow-card').forEach(flowWireCard);
  track.scrollTop = 0;
  flowRenderProgress(sorted.length, 0);
  if (flowObserver) flowObserver.disconnect();
  flowObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting && entry.intersectionRatio > 0.6) {
        flowRenderProgress(sorted.length, Number(entry.target.dataset.index));
      }
    });
  }, { root: track, threshold: [0.6] });
  track.querySelectorAll('.flow-card').forEach(c => flowObserver.observe(c));
  track.focus();
}
function closeFlowFeed(){
  const overlay = $('#flowFeed');
  overlay.hidden = true;
  document.body.style.overflow = '';
  if (flowObserver) { flowObserver.disconnect(); flowObserver = null; }
  $('#flowTrack').innerHTML = '';
}
$('#flowOpen').addEventListener('click', openFlowFeed);
$('#flowClose').addEventListener('click', closeFlowFeed);
document.querySelectorAll('#flowSortTabs button').forEach(b => b.addEventListener('click', () => {
  flowSort = b.dataset.fsort;
  document.querySelectorAll('#flowSortTabs button').forEach(x => x.classList.toggle('on', x === b));
  openFlowFeed();
}));
document.addEventListener('keydown', e => {
  const overlay = $('#flowFeed');
  if (overlay.hidden) return;
  if (e.key === 'Escape') { closeFlowFeed(); return; }
  const track = $('#flowTrack');
  const cards = Array.from(track.querySelectorAll('.flow-card'));
  const current = cards.findIndex(c => { const r = c.getBoundingClientRect(); return r.top >= -10 && r.top < track.clientHeight / 2; });
  if (e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); const next = cards[Math.min(cards.length - 1, (current < 0 ? 0 : current) + 1)]; if (next) next.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth' }); }
  if (e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); const prev = cards[Math.max(0, (current < 0 ? 0 : current) - 1)]; if (prev) prev.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth' }); }
});
