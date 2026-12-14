/* 问答流程：先查手册和广场（带证据打分的检索），再让 AI 学长回帖，最后给出依据和找真人的出口。
 * 依赖 shell.js 的公共工具（$、esc、toast、loadHandbookRows、keywordsOf、parseHandbookBody …）和 js/reply.js。 */
const chat = $('#chat');
const input = $('#input');
const sendBtn = $('#send');
const BYSTANDER = /(朋友|室友|同学|闺蜜|兄弟|家人|家里人|男朋友|女朋友|他|她)[^。；\n]{0,12}(不想活|想死|自杀|轻生|自残|伤害自己|结束生命)/;
// 费曼镜子/错题基因库专用的本机存储：复用 core.js 里已经预留好 schema 的 Store，数据只留在本机浏览器。
const flagshipStore = (window.WCCore && WCCore.Store) ? new WCCore.Store() : null;

// ===== 文本归一化 =====
const STOPWORDS = ['怎么办', '怎么样', '怎么', '怎样', '如何', '什么', '可以', '能不能', '能否', '可不可以', '能', '吗', '呢', '学校', '同学', '大学', '请问', '一下', '应该', '需要', '现在', '自己', '我', '你', '他', '她', '的', '了', '在', '是', '有', '去', '到', '要', '准备', '会不会', '第一次', '哪些'];
const STOP_RE = new RegExp(STOPWORDS.slice().sort((a, b) => b.length - a.length).join('|'), 'g');
function stripStopwords(value){
  return String(value || '').replace(STOP_RE, '').replace(/[\s\p{P}\p{S}]+/gu, '').toLowerCase();
}
// 玩笑话里的“死”不算危机词：匹配手册关键词前先去掉这些固定说法
const IDIOM_RE = /(想死的心都有|想死的心|笑死|累死|困死|饿死|烦死|气死|热死|冻死|吓死|美死|爽死|醉死|困得想死|累得想死|气得想死)/g;
// 涉及自伤、抑郁的条目，只有问题里出现明确说法时才允许当依据展示
const SENSITIVE_TITLE = /自杀|自残|自伤|轻生|抑郁|心理危机|伤人/;
const EXPLICIT_CRISIS = /自杀|自残|自伤|轻生|不想活|活不下去|结束生命|伤害自己|伤害他人|想死|割腕|跳楼|抑郁/;
const reduceMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
const isHandbook = row => !!(row && (row.tags || []).includes('校园生存手册'));

// ===== 证据打分 =====
/* 关键词分级：越长越可信；2 字词如果正好是标题开头的主题词，或只被这一个条目使用，也够强；
 * 被多个条目共用的 2 字词（分工、档案、答辩……）单独出现说明不了什么，需要再有别的证据。 */
function kwWeight(w, doc){
  if (w.length >= 4) return 3;
  if (w.length === 3) return 2.5;
  if (doc.tKey.slice(0, w.length) === w) return 2.5;
  const unique = (doc.kwCountOf(w) || 1) <= 1;
  if (doc.tKey.includes(w)) return unique ? 2.5 : 2;
  return unique ? 1.5 : 1;
}
function titleGrams(tKey){
  const set = new Set();
  for (let i = 0; i + 2 <= tKey.length; i++) set.add(tKey.slice(i, i + 2));
  return set;
}
function makeDoc(title, keywords, kwCount, df){
  const tKey = stripStopwords(title);
  return { title, tKey, grams: titleGrams(tKey), keywords: keywords || [], kwCountOf: w => (kwCount[w] || 0), df: df || {}, sensitive: SENSITIVE_TITLE.test(title) };
}
let HB_INDEX = null;      // 手册：标题 → 文档；标题 bigram 的文档频率；关键词被几个条目共用
let GUIDE_INDEX = null;
async function ensureIndex(){
  if (HB_INDEX) return HB_INDEX;
  const rows = await loadHandbookRows();
  const byTitle = new Map(), df = {}, kwCount = {};
  const tKeys = rows.map(row => stripStopwords(String(row.title || '').trim()));
  rows.forEach(row => titleGrams(stripStopwords(String(row.title || '').trim())).forEach(g => { df[g] = (df[g] || 0) + 1; }));
  rows.forEach(row => keywordsOf(String(row.title || '').trim()).forEach(word => { const w = stripStopwords(word); if (w.length >= 2) kwCount[w] = (kwCount[w] || 0) + 1; }));
  rows.forEach((row, i) => {
    const title = String(row.title || '').trim();
    if (!title || byTitle.has(title)) return;
    byTitle.set(title, Object.assign(makeDoc(title, keywordsOf(title), kwCount, df), { row }));
  });
  HB_INDEX = { byTitle, rows };
  return HB_INDEX;
}
function guideIndex(){
  if (GUIDE_INDEX) return GUIDE_INDEX;
  const guides = (window.WCGuides && WCGuides.guides) || [];
  const kwCount = {}, df = {}, byId = new Map();
  guides.forEach(g => (g.keywords || []).forEach(word => { const w = stripStopwords(word); if (w.length >= 2) kwCount[w] = (kwCount[w] || 0) + 1; }));
  guides.forEach(g => titleGrams(stripStopwords(g.title)).forEach(b => { df[b] = (df[b] || 0) + 1; }));
  guides.forEach(g => byId.set(g.id, Object.assign(makeDoc(g.title, g.keywords, kwCount, df), { guide: g })));
  GUIDE_INDEX = byId;
  return byId;
}
/* 一条条目和这个问题的相关证据。q：{ key, idiom, explicit } */
function evidence(q, doc){
  const hits = [];
  let wHit = 0, wAll = 0;
  doc.grams.forEach(g => {
    const w = 1 / Math.sqrt((doc.df && doc.df[g]) || 1);   // 越多标题共有的片段越不值钱
    wAll += w;
    if (q.key.includes(g)) { hits.push(g); wHit += w; }
  });
  const cov = doc.grams.size ? hits.length / doc.grams.size : 0;
  const wcov = wAll ? wHit / wAll : 0;
  const titleExact = !!q.key && !!doc.tKey && (q.key === doc.tKey || (doc.tKey.length >= 3 && q.key.includes(doc.tKey)));
  const kw = [], seen = new Set();
  doc.keywords.forEach(word => {
    const w = stripStopwords(word);
    if (w.length < 2 || seen.has(w) || !q.idiom.includes(w)) return;
    seen.add(w);
    kw.push({ w, weight: kwWeight(w, doc) });
  });
  const kwScore = kw.reduce((m, x) => Math.max(m, x.weight), 0);
  const overlap = hits.length >= 2 && wcov >= 0.3;
  const blocked = doc.sensitive && !q.explicit;
  const pass = !blocked && !!(titleExact || overlap || kwScore >= 1.5 || kw.length >= 2);
  return { hits: hits.length, cov: +cov.toFixed(3), wcov: +wcov.toFixed(3), titleExact, kw, kwScore, overlap, blocked, pass, score: +(Math.max(wcov, kwScore / 3) + (titleExact ? 0.3 : 0)).toFixed(3) };
}
const queryContext = text => ({ key: stripStopwords(text), idiom: stripStopwords(String(text || '').replace(IDIOM_RE, '')), explicit: EXPLICIT_CRISIS.test(String(text || '')) });

// ===== 检索 =====
async function collectCandidates(text, kr){
  const [index, guidesById] = await Promise.all([ensureIndex(), Promise.resolve(guideIndex())]);
  const q = queryContext(text);
  const map = new Map();
  const add = c => {
    if (!c || !c.title) return;
    const title = String(c.title).trim();
    if (!title) return;
    c.title = title;
    const prev = map.get(title);
    if (prev) { if (c.routed) prev.routed = true; if (c.rpcRank && !prev.rpcRank) prev.rpcRank = c.rpcRank; return; }
    map.set(title, c);
  };
  const scoreRow = (title, row, rpcRank) => {
    const doc = index.byTitle.get(title);
    const e = doc ? evidence(q, doc) : plazaEvidence(q, title);
    const plaza = !isHandbook(row);
    return { title, row, rpcRank: rpcRank || null, routed: false, plaza, ...e };
  };
  const searchPromise = (async () => {
    try { return window.WCCommunity ? await WCCommunity.searchQuestions(text, 8) : []; }
    catch { return []; }
  })();
  const [books, rows] = await Promise.all([loadHandbookRows(), searchPromise]);
  const bookByTitle = new Map((books || []).map(row => [String(row.title || '').trim(), row]));
  (rows || []).forEach((rawRow, i) => {
    const title = String(rawRow.title || '').trim();
    if (!title) return;
    add(scoreRow(title, bookByTitle.get(title) || rawRow, i + 1));
  });
  (books || []).forEach(row => { if (String(row.title || '').trim()) add(scoreRow(String(row.title || '').trim(), row, null)); });
  ((window.WCGuides && WCGuides.guides) || []).map(g => ({ title: g.title, guide: g, rpcRank: null, routed: false, plaza: false, ...evidence(q, guidesById.get(g.id)) }))
    .sort((a, b) => b.score - a.score).slice(0, 3).forEach(add);
  if (kr && kr.type === 'guide' && window.WCGuides && WCGuides.byId && WCGuides.byId[kr.id]) {
    const g = WCGuides.byId[kr.id];
    const title = String(g.title || '').trim();
    if (title) {
      const prev = map.get(title);
      if (prev) prev.routed = true;
      else add({ title, guide: g, rpcRank: null, routed: true, plaza: false, ...evidence(q, guidesById.get(g.id)) });
    }
  }
  // 广场里的提问（非手册）只靠数据库检索的排名和标题重合
  const kept = Array.from(map.values()).filter(c => {
    if (c.plaza) return (c.hits >= 2 && c.wcov >= 0.3) || (c.rpcRank && c.rpcRank <= 2 && c.hits >= 1);
    return c.routed || c.pass || c.kw.length || c.hits >= 2 || (c.hits > 0 && c.rpcRank && c.rpcRank <= 3);
  });
  kept.forEach(c => {
    if (c.plaza) c.pass = (c.hits >= 2 && c.wcov >= 0.3) || (c.rpcRank && c.rpcRank <= 2 && c.hits >= 1);
    if (c.rpcRank) c.score += Math.max(0, 0.12 - c.rpcRank * 0.03);
    if (c.routed) c.score += 0.4;
  });
  return kept.sort((a, b) => Number(b.routed) - Number(a.routed) || b.score - a.score || ((a.rpcRank || 99) - (b.rpcRank || 99))).slice(0, 8);
}
function plazaEvidence(q, title){
  const tKey = stripStopwords(title);
  const grams = titleGrams(tKey);
  let hits = 0;
  grams.forEach(g => { if (q.key.includes(g)) hits++; });
  const wcov = grams.size ? hits / grams.size : 0;
  return { hits, cov: +wcov.toFixed(3), wcov: +wcov.toFixed(3), titleExact: !!q.key && tKey.length >= 3 && q.key.includes(tKey), kw: [], kwScore: 0, overlap: hits >= 2 && wcov >= 0.3, blocked: false, pass: hits >= 2 && wcov >= 0.3, score: +wcov.toFixed(3) };
}
/* 手册正文拆解：同时提取痛点说明、4 步实操解法、找谁、准备什么、适用边界，给 AI 与前端共用。 */
function handbookFullInfo(row){
  if (!row) return { text: '', steps: [], who: '', prep: '', boundary: '', source: '' };
  if (typeof parseHandbookFull === 'function') return parseHandbookFull(row);
  const info = parseHandbookBody(row.body);
  const answers = Array.isArray(row.answers) ? row.answers : [];
  const accepted = answers.find(a => a.id === row.accepted_answer_id) || answers[0] || null;
  const steps = accepted && Array.isArray(accepted.steps) ? accepted.steps : [];
  const ev = String((accepted && accepted.evidence) || '');
  const bm = ev.match(/边界[:：]\s*([^；\n]+)/);
  return { ...info, steps, boundary: bm ? bm[1].trim() : '' };
}
function referenceContent(c){
  if (c.guide) return (c.guide.steps || []).join('；') + (c.guide.channel ? '；找谁：' + c.guide.channel : '') + (c.guide.boundary ? '；边界：' + c.guide.boundary : '');
  const row = c.row;
  if (!row) return '';
  if (isHandbook(row)) {
    const info = handbookFullInfo(row);
    const stepsText = info.steps.length ? '建议步骤：' + info.steps.join('；') : '';
    return [info.text, stepsText, info.who ? '找谁：' + info.who : '', info.prep ? '准备什么：' + info.prep : '', info.boundary ? '边界：' + info.boundary : ''].filter(Boolean).join('\n').slice(0, 480);
  }
  const answers = Array.isArray(row.answers) ? row.answers : [];
  const accepted = answers.find(a => a.id === row.accepted_answer_id) || answers[0] || null;
  if (accepted && Array.isArray(accepted.steps) && accepted.steps.length) return [accepted.summary, accepted.steps.join('；')].filter(Boolean).join('\n').slice(0, 480);
  if (Array.isArray(row.steps) && row.steps.length) return row.steps.join('；');
  if (typeof row.steps === 'string' && row.steps.trim()) return row.steps;
  return (accepted && accepted.summary) || row.accepted_summary || '';
}
/* 决定展示哪些已有经验：AI 引用过的算“依据”，其余通过门槛的算“相关”，指引单独列。 */
function pickSources(cands, reply){
  const cited = [];
  (reply ? reply.references : []).forEach(raw => {
    const t = String(raw || '').trim();
    if (!t) return;
    const hit = cands.find(c => c.title && !cited.includes(c) && (t === c.title || (t.length >= 4 && t.includes(c.title)) || (c.title.length >= 4 && c.title.includes(t))));
    if (hit) cited.push(hit);
  });
  let basis = cited.length > 4 ? [] : cited.filter(c => c.routed || c.pass).slice(0, 3);
  const rest = cands.filter(c => !basis.includes(c) && (c.routed || c.pass)).sort((a, b) => Number(b.routed) - Number(a.routed) || b.score - a.score);
  const guides = rest.filter(c => c.guide).slice(0, 2);
  const related = rest.filter(c => !c.guide).slice(0, reply ? 3 : 4);
  return { basis, related, guides };
}
const titleOf = c => (c && c.title) || '';

// ===== AI 学长回帖 =====
async function askReply(text, cands, context, onProgress){
  try {
    if (!window.WCAI || !WCAI.isConfigured || !WCAI.isConfigured()) return null;
    const safeText = window.WCCore && WCCore.maskPII ? WCCore.maskPII(text) : String(text);
    const hint = WCReply.hintType(safeText);
    const refs = (cands || []).map(c => ({ title: String(c.title || ''), content: String(referenceContent(c) || '').slice(0, 480) }));
    const messages = WCReply.buildMessages(safeText, refs, hint, window.WCCore && WCCore.maskObject ? WCCore.maskObject(context) : context);
    const t0 = performance.now();
    let lastFull = '', lastTick = 0;
    // 流式输出：每 80 毫秒最多重画一次，把已经写完的字段先显示出来
    const onDelta = (delta, full) => {
      lastFull = full;
      const now = performance.now();
      if (now - lastTick < 80) return;
      lastTick = now;
      const obj = WCReply.parsePartial(full);
      const part = obj ? WCReply.normalize(obj, hint) : null;
      if (part && onProgress) onProgress(part);
    };
    const once = async () => {
      try {
        const content = WCAI.chatStream
          ? await WCAI.chatStream(messages, { timeout: 45000, temperature: 0.5, onDelta })
          : await WCAI.chat(messages, { timeout: 34000, temperature: 0.5 });
        const obj = WCReply.parse(content);
        return obj ? WCReply.normalize(obj, hint) : null;
      } catch {
        // 流中途断了：开场白和至少两步已经收到，就直接用收到的部分
        if (lastFull) {
          const obj = WCReply.parsePartial(lastFull);
          const part = obj ? WCReply.normalize(obj, hint) : null;
          if (part && part.steps.length >= 2) return part;
        }
        return null;
      }
    };
    let reply = await once();
    // 只在“很快失败”时重试一次；超时类失败不再让用户多等一轮
    if (!reply && performance.now() - t0 < 12000) { await sleep(600); reply = await once(); }
    return reply;
  } catch { return null; }
}
function knowledgeRoute(text){
  try {
    if (!window.WCCore || !WCCore.route) return null;
    const r = WCCore.route(text);
    if (!r) return null;
    if (r.kind === 'crisis' || r.kind === 'health') return { type: 'safety', kind: r.kind, score: r.score };
    if (r.kind === 'guide' && r.guide) return { type: 'guide', id: r.guide.id, name: r.guide.title, score: r.score };
    // kind==='module' 之前只用来算候选分数，分类结果本身被直接丢弃；费曼镜子/错题基因库需要这个分类结果才能触发专属深度流程。
    if (r.kind === 'module' && r.module) return { type: 'module', id: r.module, score: r.score };
  } catch {}
  return null;
}

// ===== 滚动 =====
function nearBottom(){
  const view = $('#view-ask');
  return !view || view.scrollHeight - view.scrollTop - view.clientHeight < 140;
}
function scrollBottom(force){
  const view = $('#view-ask');
  if (!view) return;
  if (!force && !nearBottom()) return;   // 用户往上翻的时候不要把页面拽回底部
  const run = () => { view.scrollTop = view.scrollHeight; };
  requestAnimationFrame(run);
  setTimeout(run, 60);
}

// ===== 问题卡 =====
let seq = 0;
let activeCount = 0;
const threads = new Map();   // 卡片元素 → 这次问答的数据
const latestThread = () => Array.from(threads.keys()).filter(el => el.isConnected).pop() || null;
const MAX_CONTEXT_TURNS = 6;
function normalizeContext(context){
  const raw = Array.isArray(context && context.turns) ? context.turns : (context && (context.question || context.q) ? [context] : []);
  return { turns: raw.map(turn => ({
    question: String(turn && (turn.question || turn.q) || '').trim().slice(0, 240),
    summary: String(turn && turn.summary || '').trim().slice(0, 1800)
  })).filter(turn => turn.question).slice(-MAX_CONTEXT_TURNS) };
}
function replySummary(reply){
  if (!reply) return '';
  const steps = (reply.steps || []).map((s, i) => `${i + 1}. ${s.title || ''}${s.detail ? '：' + s.detail : ''}${s.where ? `（找谁/地点：${s.where}）` : ''}`);
  return [reply.opening, ...steps, reply.who ? '建议联系：' + reply.who : '', reply.boundary ? '适用边界：' + reply.boundary : ''].filter(Boolean).join('\n').slice(0, 1800);
}
function isPrivateThread(data){ return !!(data && (data.state === 'safety' || data.safety || data.privateOnly)); }
/* 沿 parent 动态读取同一窗口的对话链；上一轮后来才完成时，后续追问也能拿到最新回答。 */
function contextThrough(el, seen = new Set()){
  const data = el && threads.get(el);
  if (!data || seen.has(el) || isPrivateThread(data)) return [];
  seen.add(el);
  const inherited = data.parent ? contextThrough(data.parent, seen) : normalizeContext(data.history).turns;
  return inherited.concat({ question: String(data.q || '').slice(0, 240), summary: replySummary(data.reply) }).filter(turn => turn.question).slice(-MAX_CONTEXT_TURNS);
}
function createThread(text){
  const el = document.createElement('article');
  el.className = 'thread';
  el.dataset.state = 'loading';
  el.dataset.question = text;
  el.innerHTML = `<header class="thread-q"><span class="who">你</span><h3 class="q-text">${esc(text)}</h3></header>
    <ol class="flow" aria-live="polite">
      <li class="fs on" data-stage="search"><i></i><span>翻手册和广场</span><em></em></li>
      <li class="fs" data-stage="ai"><i></i><span>学长整理</span><em></em></li>
      <li class="fs" data-stage="human"><i></i><span>可以找真人核对</span><em></em></li>
    </ol>
    <div class="thread-body"></div>
    <div class="thread-foot"></div>`;
  const welcome = $('#welcome');
  if (welcome) welcome.hidden = true;
  chat.classList.add('talking');   // Antigravity 式：欢迎页退场，输入框贴底进入对话模式
  chat.append(el);
  if (chat.classList.contains('talking')) scrollBottom(true);
  return el;
}
function stage(el, name, state, note){
  const li = el.querySelector(`.fs[data-stage="${name}"]`);
  if (!li) return;
  li.classList.toggle('on', state === 'on');
  li.classList.toggle('ok', state === 'ok');
  if (note !== undefined) { const em = li.querySelector('em'); if (em) em.textContent = note; }
}
function showSkeleton(el){
  const body = el.querySelector('.thread-body');
  const old = body.querySelector('.skel');
  if (old) old.remove();
  // append 而不是覆盖：thread-body 里可能已有星轨舞台
  body.insertAdjacentHTML('beforeend', `<div class="skel"><div class="skel-label"><span class="dots"><i></i><i></i><i></i></span><span class="skel-text">学长正在翻资料…</span></div><div class="skel-line w80"></div><div class="skel-line w60"></div><div class="skel-line w40"></div></div>`);
  const lines = ['学长正在翻资料…', '结合你的情况整理步骤…', '把容易踩的坑也找出来…', '马上就好…'];
  let i = 0;
  el._skelTimer = setInterval(() => { i = Math.min(lines.length - 1, i + 1); const t = body.querySelector('.skel-text'); if (t) t.textContent = lines[i]; }, 2600);
}
function clearSkeleton(el){
  clearInterval(el._skelTimer);
  const s = el.querySelector('.skel');
  if (s) s.remove();
}
const secOf = ms => (ms / 1000).toFixed(1) + ' 秒';

/* 回帖卡片先搭好骨架，再随着模型输出逐步填内容（流式时是真实的一边生成一边显示）。 */
/* 打字机控制器：无论是流式分段到达还是一次性给出完整文本，都统一表现为连续的逐字输出，
 * 而不是每次把已到达的文本整段"跳"出来；追上目标后自动隐藏光标。 */
function createTypewriter(textNode, caretNode){
  let shown = '', target = '', settleDone = false, timer = null;
  function render(){ textNode.textContent = shown; }
  function tick(){
    if (shown.length >= target.length) {
      if (timer) { clearInterval(timer); timer = null; }
      if (caretNode) caretNode.hidden = settleDone;
      return;
    }
    const remain = target.length - shown.length;
    const step = remain > 60 ? 4 : remain > 20 ? 2 : 1;
    shown = target.slice(0, shown.length + step);
    render();
    if (caretNode) caretNode.hidden = false;
  }
  return {
    setTarget(text, done){
      text = String(text || '');
      if (!text.startsWith(shown)) shown = '';
      target = text;
      settleDone = !!done;
      if (!target) { render(); if (caretNode) caretNode.hidden = true; return; }
      if (!timer) timer = setInterval(tick, 20);
    }
  };
}
function buildReplyView(el){
  const box = document.createElement('article');
  box.className = 'reply tone-sky';
  box.innerHTML = `
    <header class="reply-head">
      <span class="ava">学</span>
      <div class="reply-who"><b>学长学姐助手</b><span>参考 2022–2025 届学长经验 · AI 循证草稿<span class="refs-note"></span></span></div>
      <span class="type-badge tone-sky" hidden></span>
    </header>
    <p class="opening"><span class="opening-text"></span><i class="caret" aria-hidden="true"></i></p>
    <div class="notfound" hidden>${icon('info', 16)}<span>D 级通用建议：你的学校实际规定可能有出入，建议优先点击下方「找真人帮我看」核对本校细则。</span></div>
    <div class="steps-wrap" hidden><div class="sec-label"></div><ol class="steps"></ol></div>
    <div class="pitfalls" hidden><div class="sec-label warn">容易踩的坑</div><ul></ul></div>
    <dl class="meta-row" hidden></dl>
    <div class="conflict-slot"></div>
    <footer class="reply-actions" hidden>
      <button class="btn primary sm" type="button" data-act="settle">✦ 这解决了 → 一键沉淀为经验帖</button>
      <button class="btn sm" type="button" data-act="publish">找真人帮我看</button>
      <button class="btn ghost sm" type="button" data-act="resolved">${icon('check', 15)} 仅标记已解决</button>
      <button class="btn ghost sm" type="button" data-act="nothelp">没帮助</button>
    </footer>`;
  el.querySelector('.thread-body').append(box);
  const q = s => box.querySelector(s);
  const openingNode = q('.opening-text'), caret = q('.caret');
  return { box, openingNode, caret, typer: createTypewriter(openingNode, caret), badge: q('.type-badge'), refsNote: q('.refs-note'), notfound: q('.notfound'), stepsWrap: q('.steps-wrap'), stepsLabel: q('.steps-wrap .sec-label'), stepsList: q('.steps'), pitfalls: q('.pitfalls'), pitfallsList: q('.pitfalls ul'), metaRow: q('.meta-row'), conflictSlot: q('.conflict-slot'), footer: q('.reply-actions'), empty: true };
}
/* 步骤级可验证：本地证据匹配，不依赖模型自述。
 * 每个步骤的标题+说明与被引用手册的正文及实操步骤做 bigram 采样重合，加上 where（找谁）命中加权；
 * 达到阈值就标「手册依据」，否则如实标「AI 推测」。匹配不到就不撒谎。 */
function stepEvidence(step, basis){
  if (!basis || !basis.length) return null;
  const key = stripStopwords(String(step.title || '') + String(step.detail || ''));
  if (!key) return null;
  let best = null;
  basis.forEach(c => {
    if (!c || typeof c !== 'object') return;
    const row = c.row || null;
    const hb = row && isHandbook(row) ? handbookFullInfo(row) : null;
    const stepsPool = (hb && hb.steps && hb.steps.length) ? hb.steps.join(' ') : (Array.isArray(c.steps) ? c.steps.join(' ') : (c.guide && Array.isArray(c.guide.steps) ? c.guide.steps.join(' ') : ''));
    const bodyPool = (row && row.body) || c.body || (c.guide && (c.guide.channel || '')) || '';
    const hay = stripStopwords(String(bodyPool) + ' ' + String(stepsPool) + ' ' + String(c.title || ''));
    if (!hay) return;
    let hits = 0;
    for (let i = 0; i + 2 <= key.length; i++) {
      if (hay.includes(key.slice(i, i + 2))) { hits++; i++; }   // 不重叠采样
    }
    const whereHit = step.where && hay.includes(stripStopwords(String(step.where))) ? 2 : 0;
    const score = hits + whereHit;
    if (score >= 3 && (!best || score > best.score)) best = { title: c.title, score };
  });
  return best;
}
function updateReplyView(view, reply, done, basisCount, basis){
  const m = WCReply.metaOf(reply.type);
  view.box.className = 'reply tone-' + m.tone;
  view.badge.hidden = !reply.type;
  view.badge.className = 'type-badge tone-' + m.tone;
  view.badge.textContent = reply.type;
  if (reply.opening) { view.typer.setTarget(reply.opening, !!done); }
  else if (done) { view.caret.hidden = true; }
  view.notfound.hidden = reply.found !== false;
  const hasSteps = reply.steps.length > 0;
  view.stepsWrap.hidden = !hasSteps;
  view.stepsLabel.textContent = m.stepLabel;
  const lis = Array.from(view.stepsList.children);
  // 多出来的步骤（流式时的空步骤）去掉，缺的补上，已有的只改文字
  lis.slice(reply.steps.length).forEach(li => li.remove());
  reply.steps.forEach((s, i) => {
    let li = view.stepsList.children[i];
    if (!li) {
      li = document.createElement('li');
      li.className = 'step';
      li.style.setProperty('--i', i);
      li.innerHTML = `<i class="n"></i><div class="step-body"><b></b><span class="step-ev" hidden></span><p></p><span class="where" hidden>${icon('pin', 13)}<span class="where-text"></span></span></div>`;
      view.stepsList.append(li);
    }
    li.style.setProperty('--i', i);
    li.querySelector('.n').textContent = String(i + 1);
    li.querySelector('b').textContent = s.title;
    const p = li.querySelector('p');
    p.textContent = s.detail || '';
    p.hidden = !s.detail;
    const where = li.querySelector('.where');
    where.hidden = !s.where;
    li.querySelector('.where-text').textContent = s.where || '';
  });
  const hasPit = reply.pitfalls.length > 0;
  view.pitfalls.hidden = !hasPit;
  view.pitfallsList.innerHTML = reply.pitfalls.map(p => `<li>${esc(p)}</li>`).join('');
  const meta = reply.who ? `<div class="meta-cell"><dt>${esc(m.whoLabel)}</dt><dd>${esc(reply.who)}</dd></div>` : '';
  const bound = reply.boundary ? `<div class="meta-cell"><dt>适用边界</dt><dd>${esc(reply.boundary)}</dd></div>` : '';
  view.metaRow.hidden = !(meta || bound);
  view.metaRow.innerHTML = meta + bound;
  if (done) {
    // WP2 证据树：每步挂 A/B/C/D 信任等级徽标（保留 .step-ev 兼容测试，点击展开完整证据链）
    let okCount = 0;
    const stepEvals = [];
    reply.steps.forEach((s, i) => {
      const li = view.stepsList.children[i];
      if (!li) return;
      const tag = li.querySelector('.step-ev');
      if (!tag) return;
      const ev = stepEvidence(s, basis);
      const treeEv = window.WCEvidence ? window.WCEvidence.evaluateStep(s, basis, i) : null;
      const grade = ev ? ((treeEv && treeEv.grade !== 'D') ? treeEv.grade : 'B') : (treeEv ? treeEv.grade : 'D');
      const finalInfo = treeEv ? { ...treeEv, grade } : { grade, citationTitle: ev ? ev.title : 'AI 通用推理' };
      stepEvals.push(finalInfo);
      if (ev || grade !== 'D') {
        okCount++;
        tag.textContent = `${grade}级 · 手册依据`;
        tag.className = `step-ev ok ev-grade grade-${grade.toLowerCase()}`;
        tag.title = `点击查看 ${grade} 级证据链：${finalInfo.citationTitle}`;
      } else {
        tag.textContent = 'D级 · AI 推测';
        tag.className = 'step-ev guess ev-grade grade-d';
        tag.title = '点击查看说明：未命中本校条款，属通用建议';
      }
      tag.setAttribute('role', 'button');
      tag.tabIndex = 0;
      tag.onclick = () => { if (window.WCEvidence) window.WCEvidence.openInspector(finalInfo, s.title); };
      tag.hidden = false;
    });
    // D 级显式示弱：未命中任何依据时，强制亮出示弱提示并把「找真人帮我看」前置
    const weak = window.WCEvidence ? window.WCEvidence.isWeakDraft(stepEvals, basis) : (okCount === 0);
    if (weak) {
      view.notfound.hidden = false;
      const pubBtn = view.footer.querySelector('[data-act="publish"]');
      if (pubBtn) {
        pubBtn.className = 'btn primary sm';
        view.footer.prepend(pubBtn);
      }
    }
    // 冲突显式化：多来源口径不一致时并排展示待本校学生裁决
    if (view.conflictSlot && window.WCEvidence && Array.isArray(basis)) {
      const conflict = window.WCEvidence.detectConflict(basis);
      if (conflict) {
        view.conflictSlot.innerHTML = window.WCEvidence.renderConflictHtml(conflict);
        window.WCEvidence.wireConflict(view.conflictSlot);
      }
    }
    view.refsNote.textContent = basisCount
      ? ` · 参考了 ${basisCount} 条已有经验 · ${okCount}/${reply.steps.length} 步有手册依据`
      : (reply.steps.length ? ` · ${okCount}/${reply.steps.length} 步有手册依据` : '');
    view.footer.hidden = false;
  }
  view.empty = false;
}
function wireActions(view, el){
  view.box.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => handleAction(b.dataset.act, el, view.box)));
}
/* 没有流式输出时（旧版代理），开场白用打字机效果显示；点一下卡片可以立即显示完整。 */
function renderFallback(el, text){
  const box = document.createElement('article');
  box.className = 'reply tone-slate';
  box.innerHTML = `
    <header class="reply-head"><span class="ava">学</span><div class="reply-who"><b>学长学姐助手</b><span>AI 暂时没接上</span></div><span class="type-badge tone-slate">手册优先</span></header>
    <p class="opening"><span class="opening-text">AI 这会儿没接上。先把手册里最相关的条目放在下面，可以直接展开看；急的话就发到广场找真人。</span></p>
    <footer class="reply-actions">
      <button class="btn primary sm" type="button" data-act="publish">找真人帮我看</button>
      <button class="btn sm" type="button" data-act="retry">再试一次</button>
    </footer>`;
  el.querySelector('.thread-body').append(box);
  box.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => handleAction(b.dataset.act, el, box)));
}
function renderSafety(el, kind, text){
  const crisis = kind === 'crisis';
  const bystander = crisis && BYSTANDER.test(String(text || ''));
  const hotline = `<div class="hotline"><b>12356</b><span>全国统一心理援助热线</span><b>120 / 110</b><span>紧急情况或已有行动时</span></div>`;
  const boundary = bystander
    ? '本页面不是急救服务。迫切危险时不要等待网上回复，先打电话。这段内容不会公开。'
    : '本页面不是医疗诊断或急救服务。校内联系方式请查学校官网；迫切危险时不要等待网上预约。这段内容不会进入公开社区、相似推荐或 AI 处理。';
  const steps = bystander ? [
    '直接、平静地问他：是不是有伤害自己的打算，现在人在哪里、身边有没有工具。直接问不会“提醒”他，反而能让他松一口气。',
    '不要让他独处。陪在他身边，或马上联系能立刻到他身边的人，帮他把可能造成伤害的物品先收起来。',
    '立刻告诉一位能出面的大人：辅导员、他的家人、学校心理中心。如果已有行动、受伤或联系不上，直接拨 120 / 110。',
    '全国统一心理援助热线 12356，可以陪他一起打。',
    '这件事对你也是压力。处理完后，你自己也可以去心理中心聊一聊。'
  ] : crisis ? [
    '如果可能马上受伤、已有计划或工具、或正在实施，请立即联系当地 120 / 110，并马上告诉身边可信任的人。',
    '把可能造成伤害的物品先交给可信任的人保管，去有人的安全地点，不要独处。',
    '也可拨打全国统一心理援助热线 12356；热线不替代急救、诊断或现场处置。'
  ] : [
    '如果有即时危险，请联系当地 120 / 110；否则通过学校心理中心官网、校医院或正规医疗机构预约。',
    '今天就告诉一位可信任的人你的真实状态，请对方陪你找到专业支持。',
    '也可拨打全国统一心理援助热线 12356；热线不替代急救、诊断或现场处置。'
  ];
  const box = document.createElement('article');
  box.className = 'safety-card';
  box.setAttribute('role', 'alert');
  box.innerHTML = `
    <span class="type-badge tone-danger">安全优先 · 永不公开 · 不做诊断</span>
    <h3>${bystander ? '他现在需要你，这几步可以直接做' : crisis ? '先别独自扛着，让真人帮助现在就进来' : '这件事需要专业支持，不由线上文本下诊断'}</h3>
    <p>${bystander ? '朋友把这样的话说给你听，是信任你。你不需要判断他“是不是真的”，也不必独自扛，先把下面几步做完。' : crisis ? '谢谢你把这句话说出来。我们不先分析原因，也不让你独自等到“想通”。你此刻的安全，比完成任何任务都重要。' : '睡不着、心慌或持续痛苦值得被认真对待，但仅凭一段文字不能判断是否患病，更不能决定药物或剂量。请联系学校心理中心、校医院或正规医疗机构。'}</p>
    <div class="sec-label">现在可以这样做</div>
    <ol class="help-list">${steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>
    ${hotline}
    <div class="boundary">${esc(boundary)}</div>
    <footer class="reply-actions"><button class="btn primary sm" type="button" data-act="ack">我知道了</button></footer>`;
  el.querySelector('.thread-body').append(box);
  box.querySelector('[data-act="ack"]').addEventListener('click', () => box.querySelector('.reply-actions')?.remove());
}

// ===== 依据 / 相关 / 指引 =====
function handbookItem(c, open){
  const info = handbookFullInfo(c.row);
  return `<details class="ev-item"${open ? ' open' : ''}><summary><span class="ev-title">${esc(c.title)}</span><span class="tag">${esc(handbookCat(c.row))}</span><i class="chev"></i></summary>
    <div class="ev-body"><p class="ev-scene">${esc(info.text)}</p>${info.steps.length ? `<ol class="ev-steps">${info.steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}${info.who || info.prep ? `<div class="ev-meta">${info.who ? `<span><b>找谁</b> ${esc(info.who)}</span>` : ''}${info.prep ? `<span><b>准备</b> ${esc(info.prep)}</span>` : ''}</div>` : ''}${info.boundary ? `<div class="boundary" style="margin-top:8px">适用边界：${esc(info.boundary)}</div>` : ''}${info.source ? `<div class="ev-meta"><span>来源：${esc(info.source)}</span></div>` : ''}</div></details>`;
}
function guideItem(g, open){
  return `<details class="ev-item guide"${open ? ' open' : ''}><summary><span class="ev-title">${esc(g.title)}</span><span class="tag">${esc(g.track || '通用')}</span><i class="chev"></i></summary>
    <div class="ev-body"><ol>${(g.steps || []).map(x => `<li>${esc(x)}</li>`).join('')}</ol>
      ${g.channel ? `<div class="ev-kv"><b>找谁</b>${esc(g.channel)}</div>` : ''}${g.evidence ? `<div class="ev-kv"><b>准备</b>${esc(g.evidence)}</div>` : ''}${g.escalation ? `<div class="ev-kv"><b>升级</b>${esc(g.escalation)}</div>` : ''}
      <div class="boundary" style="margin-top:10px">${esc(g.boundary || '具体规则以本校最新通知为准。')}</div>${sourceHtml(g) || ''}</div></details>`;
}
function renderEvidence(el, sources, opts = {}){
  const foot = el.querySelector('.thread-foot');
  foot.innerHTML = '';
  const basisBooks = sources.basis.filter(c => !c.guide && !c.plaza);
  const basisGuides = sources.basis.filter(c => c.guide);
  const basisPlaza = sources.basis.filter(c => c.plaza);
  const related = sources.related.filter(c => !c.plaza);
  const guides = sources.guides.filter(g => !basisGuides.includes(g));
  const openFirst = opts.openFirst !== false;
  if (!basisBooks.length && !basisGuides.length && !basisPlaza.length && !related.length && !guides.length) {
    foot.innerHTML = `<section class="evidence"><div class="ev-head"><b>手册里暂时没有相关条目</b></div><p class="ctx-empty">如果你后来解决了，欢迎在广场写下做法，下一位同学就能直接查到。</p></section>`;
    return;
  }
  const parts = [];
  if (basisBooks.length || basisGuides.length || basisPlaza.length) {
    parts.push(`<div class="ev-group"><div class="ev-label"><span class="k book">依据</span>AI 回帖时参考了这些已有经验</div>${basisBooks.map((c, i) => handbookItem(c, openFirst && i === 0)).join('')}${basisGuides.map(g => guideItem(g.guide, false)).join('')}${basisPlaza.map(c => plazaItemHtml(c)).join('')}</div>`);
  }
  if (related.length) {
    parts.push(`<div class="ev-group"><div class="ev-label"><span class="k exp">相关</span>AI 没有直接引用，可能也用得上</div>${related.map(c => handbookItem(c, false)).join('')}</div>`);
  }
  if (guides.length) {
    parts.push(`<div class="ev-group"><div class="ev-label"><span class="k guide">指引</span>来自公开权威来源的解决路径</div>${guides.map(g => guideItem(g.guide, false)).join('')}</div>`);
  }
  foot.innerHTML = `<section class="evidence"><div class="ev-head"><b>这次参考了什么</b><span class="muted">手册和广场里的已有经验</span></div>${parts.join('')}</section>`;
  wirePlazaItems(foot);
}
function plazaItemHtml(c){
  const s = c.row;
  const answers = Array.isArray(s.answers) ? s.answers : [];
  const accepted = answers.find(a => a.id === s.accepted_answer_id) || answers[0] || null;
  const steps = (accepted && Array.isArray(accepted.steps) && accepted.steps.length) ? accepted.steps : (Array.isArray(s.steps) && s.steps.length ? s.steps : (s.accepted_summary ? [s.accepted_summary] : []));
  const summary = (accepted && accepted.summary) || s.summary || s.accepted_summary || (s.body ? String(s.body).slice(0, 120) : '暂无摘要。');
  const schoolName = s.school || (s.school_id ? (SCHOOLS.find(x => x.id === s.school_id) || {}).name : '') || '通用';
  return `<details class="ev-item plaza" data-qid="${esc(s.id || '')}"><summary><span class="ev-title">${esc(s.title)}</span><span class="tag">广场提问 · ${esc(schoolName)}</span><i class="chev"></i></summary>
    <div class="ev-body"><p>${esc(summary)}</p>${steps.length ? `<ol>${steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : '<p class="muted">暂无展开步骤。</p>'}
    <div style="margin-top:10px"><button class="link ans-open" type="button">我来回答</button></div>
    <div class="ansform" hidden><input class="field ans-summary" placeholder="一句话说明这个方法为什么有效（至少 10 字）"><textarea class="field ans-steps" placeholder="每行一条具体步骤"></textarea><div class="pub-actions"><button class="btn primary sm ans-submit" type="button">发布回答</button></div></div></div></details>`;
}
function wirePlazaItems(scope){
  scope.querySelectorAll('.ans-open').forEach(btn => btn.addEventListener('click', () => {
    if (!state.user) { openLogin(); toast('先设置昵称才能回答'); return; }
    const f = btn.closest('.ev-body').querySelector('.ansform'); f.hidden = !f.hidden;
  }));
  scope.querySelectorAll('.ans-submit').forEach(btn => btn.addEventListener('click', async () => {
    if (!state.user) { openLogin(); toast('先设置昵称才能回答'); return; }
    const body = btn.closest('.ev-body');
    const summary = body.querySelector('.ans-summary').value.trim();
    const stepsText = body.querySelector('.ans-steps').value.split('\n').map(x => x.trim()).filter(Boolean);
    if (summary.length < 10) { toast('方法摘要至少 10 字'); return; }
    if (!stepsText.length) { toast('请写至少一条具体步骤'); return; }
    const qid = btn.closest('.ev-item.plaza').dataset.qid;
    btn.disabled = true;
    try {
      await WCCommunity.createAnswer(qid, { summary, steps: stepsText.join('\n'), evidence: '' });
      const profile = await WCCommunity.getProfile().catch(() => null);
      if (profile) { state.rep = Number(profile.reputation || 0); renderAuth(); }
      state.answers += 1;
      state.answerItems.push({ q: '', text: summary, time: '刚刚' });
      renderMe();
      body.querySelector('.ansform').hidden = true;
      toast('回答已发布，声望已更新');
    } catch (error) {
      toast('发布失败：' + error.message);
    } finally { btn.disabled = false; }
  }));
}
function renderFollowups(el, reply){
  if (!reply || !reply.followups.length) return;
  const foot = el.querySelector('.thread-foot');
  const data = threads.get(el);
  const box = document.createElement('section');
  box.className = 'followups';
  box.innerHTML = `<span>${icon('chat', 14)} 接着问</span>` + reply.followups.map(f => `<button class="chip sm" type="button" data-fq="${esc(f)}" data-from="${data.id}">${esc(f)}</button>`).join('');
  foot.append(box);
}

// ===== 操作：已解决 / 没帮助 / 找真人 / 重试 =====
function handleAction(act, el, box){
  const data = threads.get(el) || { q: el.dataset.question || '' };
  if (act === 'settle') {
    if (window.WCEvidence && window.WCEvidence.openSettleModal) {
      window.WCEvidence.openSettleModal({
        question: data.q,
        reply: data.reply,
        refs: data.refs || [],
        onSettled: () => {
          const row = box.querySelector('.reply-actions');
          if (row) row.innerHTML = `<span class="resolved-tip">✦ 已一键沉淀为社区经验帖，下次提问可直接检索命中！</span>`;
        }
      });
    }
  } else if (act === 'resolved') {
    try {
      if (window.WCCommunity && WCCommunity.recordFeedback) {
        WCCommunity.recordFeedback({ question: window.WCCore && WCCore.maskPII ? WCCore.maskPII(data.q) : data.q, helpful: true, matchedCount: data.refs.length, aiUsed: data.aiUsed });
      }
    } catch {}
    const row = box.querySelector('.reply-actions');
    if (row) row.innerHTML = `<span class="resolved-tip">${icon('check', 16)} 已记为已解决。后面发现不对，再回来找真人。</span>`;
    toast('已记为已解决');
  } else if (act === 'nothelp') {
    try {
      if (window.WCCommunity && WCCommunity.recordFeedback) {
        WCCommunity.recordFeedback({ question: window.WCCore && WCCore.maskPII ? WCCore.maskPII(data.q) : data.q, helpful: false, matchedCount: data.refs.length, aiUsed: data.aiUsed });
      }
    } catch {}
    const row = box.querySelector('.reply-actions');
    if (row) row.innerHTML = `<span class="resolved-tip">${icon('info', 16)} 已记下。可以换个说法再问一句，或者直接找真人。</span>`;
  } else if (act === 'publish') {
    showPublish(el, data.q);
  } else if (act === 'retry') {
    box.remove();
    send(data.q);
  }
}
// ===== 发帖 AI 润色 =====
// 把用户一句简单的提问，改写成背景更完整、更容易被同学认真回答的帖子；AI 不可用或失败时
// 诚实降级为直接用用户原文发布，不假装润色发生过。
async function polishPostDraft(title, extra){
  if (!window.WCAI || !WCAI.isConfigured || !WCAI.isConfigured()) return null;
  try {
    const mask = (window.WCCore && WCCore.maskPII) ? WCCore.maskPII : (s => s);
    const messages = [
      { role: 'system', content: '你帮校园论坛用户把一句简单的提问改写成更容易被同学认真回答的帖子。只输出 JSON，不要有其它文字：{"title":"...","body":"..."}。title 不超过 30 字，保留原意；body 补充场景化的背景和想要的帮助方式，120～220 字，口语化，像学生自己写的，不要用"亲爱的同学们"这类客套开头，不要编造原文没有的具体事实（时间、地点、人名、院系等），只补充合理的场景表达。' },
      { role: 'user', content: `原始提问：${mask(title).slice(0, 200)}${extra ? `\n用户自己补充的说明：${mask(extra).slice(0, 300)}` : ''}` }
    ];
    const content = await WCAI.chat(messages, { timeout: 34000, temperature: 0.6 });
    const match = String(content).match(/\{[\s\S]*\}/);
    const obj = JSON.parse(match ? match[0] : content);
    if (!obj || typeof obj.title !== 'string' || typeof obj.body !== 'string') return null;
    const polishedTitle = obj.title.trim().slice(0, 60);
    const polishedBody = obj.body.trim().slice(0, 500);
    if (!polishedTitle || !polishedBody) return null;
    return { title: polishedTitle, body: polishedBody };
  } catch { return null; }
}
// ===== 信封投递动效：问题折成信封、飞走、钉在广场上 =====
// 纯 CSS 关键帧 + JS 状态切换，不依赖画廊页面同时打开；用于给"发到广场"一个有仪式感的反馈，
// 而不是一个 toast 就结束。reduceMotion 时跳过动画直接定格在"已钉上"的状态。
function playEnvelopeAnimation(container, label){
  return new Promise(resolve => {
    const stage = document.createElement('div');
    stage.className = 'envelope-stage';
    stage.innerHTML = `<div class="envelope envelope-css" aria-hidden="true">
        <span class="envelope-flap"></span>
        <span class="envelope-label">${esc(label)}</span>
      </div>
      <div class="pin-drop" aria-hidden="true">●</div>`;
    container.append(stage);
    if (reduceMotion() || document.documentElement.classList.contains('instant-reveal')) { stage.classList.add('pinned'); setTimeout(() => resolve(), 180); return; }
    requestAnimationFrame(() => stage.classList.add('fold'));
    setTimeout(() => stage.classList.add('fly'), 420);
    setTimeout(() => { stage.classList.add('pinned'); }, 1000);
    setTimeout(() => resolve(), 1500);
  });
}
function showPublish(el, text){
  const foot = el.querySelector('.thread-foot');
  if (!foot || foot.querySelector('.publish')) return;
  el.querySelector('.reply-actions')?.remove();
  const data = threads.get(el) || {};
  // WP8 真人一键转接：自动携带 AI 草稿摘要与已试经验，发往论坛待帮区
  const prefillLines = [];
  if (data.reply && data.reply.opening) prefillLines.push('【AI 初步参考】' + String(data.reply.opening).slice(0, 140));
  if (Array.isArray(data.refs) && data.refs.length) prefillLines.push('【已查阅条目】' + data.refs.slice(0, 3).join('、'));
  if (prefillLines.length) prefillLines.push('【仍需同校真人帮确认】：');
  const box = document.createElement('div');
  box.className = 'publish';
  box.innerHTML = `
    <p class="lead">WP8 一键转接真人 · 发往「论坛 · 新生第一问待帮区」 <span class="muted">提问永久匿名 · 预计活跃学长 24h 内响应</span></p>
    <label>选择所属高校（可搜校名/城市，不选则为全国通用）</label>
    <div id="pubSchoolSlot"></div>
    <label>补充说明（已自动携带 AI 草稿与已查依据，可继续补充现场细节）</label>
    <textarea class="field" id="pubExtra" rows="3" placeholder="补充你的具体情况，别人更好帮你">${esc(prefillLines.join('\n'))}</textarea>
    <label>附现场图 / 报错截图 / 位置图（可选，最多 3 张；可点「标路线」圈出疑问点）</label>
    <div id="pubMediaSlot"></div>
    <div class="pub-actions"><button class="btn primary sm" id="pubSubmit" type="button">转接发到论坛待帮区</button><button class="btn ghost sm" id="pubCancel" type="button">取消</button></div>`;
  foot.append(box);
  box.querySelector('#pubCancel').addEventListener('click', () => { box.remove(); renderAskContext(); });
  const schoolPicker = window.WCSchools ? window.WCSchools.mountSchoolPicker(box.querySelector('#pubSchoolSlot'), { schools: SCHOOLS }) : null;
  const mediaPicker = window.WCMedia ? window.WCMedia.mountPicker(box.querySelector('#pubMediaSlot'), { max: 3, label: '＋ 附现场/截图', caption: '求助附图' }) : null;
  async function doPost(title, body, schoolId, schoolName, mediaUrls){
    try {
      let createdId = null;
      if (window.WCCommunity) {
        const created = await WCCommunity.createQuestion({
          title, body, track: 'life', school_id: schoolId || null,
          tags: ['新生求助'],
          cover_data_url: (mediaUrls && mediaUrls[0]) || null,
          media_urls: mediaUrls || []
        });
        createdId = created && created.id;
      }
      state.questions += 1;
      if (title) state.pending.unshift({ title, school: schoolName, extra: body, time: '刚刚', id: createdId });
      await playEnvelopeAnimation(box, '已钉在论坛传承馆');
      box.innerHTML = `<div class="posted"><b>已匿名发布到「${esc(schoolName)} · 论坛传承馆」</b><p>${esc(body || '（未补充说明）')}</p><span class="muted">匿名 · 等待老生带图解答${createdId ? ' · ' + esc(String(createdId).slice(0, 8)) : ''}</span></div>`;
      toast(createdId ? '已发布到论坛传承馆，等学长来带图解答' : '已发布（演示模式）');
    } catch (error) {
      toast('发布失败：' + error.message);
      throw error;
    }
  }
  box.querySelector('#pubSubmit').addEventListener('click', async () => {
    const pickedSchool = schoolPicker ? schoolPicker.getValue() : { id: '', name: '全国通用' };
    const schoolId = pickedSchool.id || '';
    const schoolName = pickedSchool.name || '全国通用';
    const mediaUrls = mediaPicker ? mediaPicker.getImages() : [];
    const extra = box.querySelector('#pubExtra').value.trim();
    const submit = box.querySelector('#pubSubmit');
    const cancel = box.querySelector('#pubCancel');
    submit.disabled = true; cancel.disabled = true; submit.textContent = 'AI 学长在帮你把问题说清楚…';
    const fallbackBody = (extra && extra.length >= 10) ? extra : (text + '。请有经验的同学帮忙补充具体做法或路线示意图。');
    const polished = await polishPostDraft(text, extra);
    if (!polished) {
      submit.textContent = '发布中…';
      try { await doPost(text, fallbackBody, schoolId, schoolName, mediaUrls); } catch { submit.disabled = false; cancel.disabled = false; submit.textContent = '发布到论坛传承馆'; }
      return;
    }
    box.innerHTML = `
      <p class="lead">AI 学长帮你润色了一版 <span class="muted">确认没问题再发</span></p>
      <div class="polish-preview">
        <p class="polish-title">${esc(polished.title)}</p>
        <p class="polish-body">${esc(polished.body)}</p>
      </div>
      <div class="pub-actions">
        <button class="btn primary sm" id="pubConfirmPolished" type="button">确认发送这一版</button>
        <button class="btn ghost sm" id="pubUseOriginal" type="button">还是用我自己写的</button>
      </div>`;
    box.querySelector('#pubConfirmPolished').addEventListener('click', async () => {
      const btns = box.querySelectorAll('button'); btns.forEach(b => b.disabled = true);
      box.querySelector('#pubConfirmPolished').textContent = '发布中…';
      try { await doPost(polished.title, polished.body, schoolId, schoolName, mediaUrls); } catch { btns.forEach(b => b.disabled = false); }
    });
    box.querySelector('#pubUseOriginal').addEventListener('click', async () => {
      const btns = box.querySelectorAll('button'); btns.forEach(b => b.disabled = true);
      box.querySelector('#pubUseOriginal').textContent = '发布中…';
      try { await doPost(text, fallbackBody, schoolId, schoolName, mediaUrls); } catch { btns.forEach(b => b.disabled = false); }
    });
  });
  if (chat.classList.contains('talking')) scrollBottom(true);
}

// ===== 右侧面板（问答页） =====
/* 无对话时右栏第一张卡：优先展示广场里真实同学的最新提问（点击即替你问一遍）；
 * 社区不可用或没有内容时，回退为“三步解决”说明，保证离线也能看懂路径。 */
function fallbackStepsCardHtml(books){
  return `<h3>${icon('spark', 16)} 一个问题，三步解决</h3><ol class="path-steps">
    <li><i class="pi book">1</i><div><b>查手册和广场</b><p>先翻 ${books} 条手册和广场里的同类问题</p></div></li>
    <li><i class="pi ai">2</i><div><b>AI 学长整理</b><p>按问题类型给出步骤、容易踩的坑和先找谁</p></div></li>
    <li><i class="pi human">3</i><div><b>找真人核对</b><p>拿不准就发到广场，等有经验的同学回答</p></div></li>
  </ol>`;
}
/* 首页广场脉搏：把广场里真实同学的提问化作 hero 插画上的呼吸光点，
 * hover 看标题、点击直接替你问。位置用固定伪随机，刷新不跳变；只挂一次。 */
function renderPulse(items){
  const art = document.querySelector('.route-art');
  if (!art || art.dataset.pulse || !items || !items.length) return;
  art.dataset.pulse = '1';
  const layer = document.createElement('div');
  layer.className = 'pulse-layer';
  layer.setAttribute('aria-label', '广场最新提问，点击光点直接提问');
  items.slice(0, 10).forEach((it, i) => {
    const d = document.createElement('button');
    d.type = 'button';
    d.className = 'pulse-dot';
    d.style.left = (8 + ((i * 37 + 11) % 82)) + '%';
    d.style.top = (16 + ((i * 53 + 7) % 62)) + '%';
    d.style.animationDuration = (3.2 + (i % 5) * .8) + 's';
    d.style.animationDelay = (i * .45) + 's';
    d.title = it.title;
    d.setAttribute('aria-label', '问：' + it.title);
    d.addEventListener('click', () => send(it.title));
    layer.append(d);
  });
  art.append(layer);
}
function renderAskContext(activeEl){
  const box = $('#context');
  const askView = $('#view-ask');
  if (!box || (askView && askView.hidden) || getComputedStyle(box).display === 'none') return;   // 避免在隐藏或非问答页白发请求
  const el = activeEl || latestThread();
  const data = el && threads.get(el);
  const card = html => { const d = document.createElement('section'); d.className = 'ctx-card'; d.innerHTML = html; box.append(d); return d; };
  box.innerHTML = '';
  if (!el || !data || data.state === 'loading' || data.state === 'safety') {
    const books = handbookRowsCache ? handbookRowsCache.length : 247;
    const guides = ((window.WCGuides && WCGuides.guides) || []).length;
    const sources = ((window.WCGuides && WCGuides.sources) || {});
    const live = card(`<h3>${icon('grid', 16)} 广场最新提问</h3><p class="ctx-empty">正在读取广场…</p>`);
    (async () => {
      let items = [];
      try { if (window.WCCommunity) { await communityReady; items = (await WCCommunity.listQuestions({ kind: 'qa', sort: 'newest' })) || []; } } catch {}
      renderPulse(items);
      const seen = new Set();
      items = items.filter(it => {
        if (!it || !it.title || (it.tags || []).includes('校园生存手册')) return false;
        if (seen.has(it.title)) return false;
        seen.add(it.title);
        return true;
      }).slice(0, 4);
      if (items.length) {
        live.innerHTML = `<h3>${icon('grid', 16)} 广场最新提问</h3>` +
          items.map(it => {
            const n = Number(it.answer_count) || 0;
            return `<button class="ctx-link" type="button" data-ask="${esc(it.title)}">${esc(it.title)} <i>${n > 0 ? n + ' 回答' : '待回答'} ›</i></button>`;
          }).join('') +
          `<p class="muted" style="margin-top:8px">来自广场真实提问，点击直接替你问一遍。</p>`;
      } else {
        live.innerHTML = fallbackStepsCardHtml(books);
      }
    })();
    card(`<div class="stats"><div><b>${books}</b><span>手册条目</span></div><div><b>${guides}</b><span>解决指引</span></div><div><b>${Object.keys(sources).length}</b><span>权威来源</span></div></div>`);
    if (!state.user) card(`<h3>${icon('user', 16)} 你也可以是学长</h3><p class="ctx-empty">设置一个昵称，回答被点“有用”或被采纳就会积累声望。</p><div style="margin-top:12px"><button class="btn primary block" type="button" data-login>设置昵称</button></div>`);
    return;
  }
  const m = data.type ? WCReply.metaOf(data.type) : null;
  if (data.sources) {
    const c = card(`<h3>${icon('book', 16)} 这次的依据 ${m ? `<span class="type-badge tone-${m.tone}">${esc(data.type)}</span>` : ''}</h3>`);
    const books = data.sources.basis.filter(x => !x.guide && !x.plaza);
    const gds = data.sources.basis.filter(x => x.guide);
    if (!books.length && !gds.length) c.insertAdjacentHTML('beforeend', `<p class="ctx-empty">AI 这次没有引用手册条目${data.reply && data.reply.found ? '' : '，手册里暂时没有这一条'}。</p>`);
    books.forEach(x => {
      const info = parseHandbookBody(x.row.body);
      c.insertAdjacentHTML('beforeend', `<div class="ctx-src"><div class="ctx-src-title">${esc(x.title)} <span class="tag">${esc(handbookCat(x.row))}</span></div><p>${esc(info.text)}</p>${info.who || info.prep ? `<div class="ev-meta">${info.who ? `<span><b>找谁</b> ${esc(info.who)}</span>` : ''}${info.prep ? `<span><b>准备</b> ${esc(info.prep)}</span>` : ''}</div>` : ''}</div>`);
    });
    gds.forEach(x => {
      const g = x.guide;
      c.insertAdjacentHTML('beforeend', `<div class="ctx-src guide"><div class="ctx-src-title">${esc(g.title)} <span class="tag">${esc(g.track || '通用')}</span></div><ol>${(g.steps || []).map(s => `<li>${esc(s)}</li>`).join('')}</ol>${g.channel ? `<div class="ev-meta"><span><b>找谁</b> ${esc(g.channel)}</span></div>` : ''}${sourceHtml(g)}</div>`);
    });
  }
  const related = (data.sources ? data.sources.related.filter(x => !x.plaza) : []).concat(data.sources ? data.sources.guides.filter(x => !data.sources.basis.includes(x)) : []);
  if (related.length) {
    card(`<h3>${icon('book', 16)} 相关，可以接着问</h3>` + related.slice(0, 5).map(x => `<button class="ctx-link" type="button" data-ask="${esc(x.title)}">${esc(x.title)} <i>›</i></button>`).join(''));
  }
  card(`<div class="ctx-cta"><p>还是没解决？发到广场，让有经验的同学看到。</p><button class="btn primary block" type="button" data-publish>找真人学长帮我看</button><p class="muted" style="margin-top:10px">提问默认匿名，不显示你的昵称。</p></div>`);
}
$('#context').addEventListener('click', e => {
  const ask = e.target.closest('[data-ask]');
  if (ask) { send(ask.dataset.ask); return; }
  if (e.target.closest('[data-publish]')) { const el = latestThread(); if (el) showPublish(el, (threads.get(el) || {}).q || el.dataset.question); }
});

// ===== 旗舰深度流程:费曼镜子 / 错题基因库 / 情绪天气预报 / 举手之劳清单 =====
const FLAGSHIP_ICONS = { feynman: '🪞', 'mistake-gene': '🧬', 'mood-weather': '🌤️', 'kindness-list': '🤝' };
function flagshipBadge(title, note, iconChar = '✨'){
  return `<header class="reply-head"><span class="ava">${esc(iconChar)}</span><div class="reply-who"><b>${esc(title)}</b>${note ? `<span>${esc(note)}</span>` : ''}</div><span class="type-badge tone-amber">旗舰专项</span></header>`;
}
function flagshipForm(label, placeholder, onSubmit, opts = {}){
  const wrap = document.createElement('div');
  wrap.className = 'ansform';
  const btnText = opts.submitLabel || '继续';
  const preset = opts.preset ? `<button class="btn ghost sm" type="button" data-preset>填入示例体验</button>` : '';
  wrap.innerHTML = `<label style="font-size:12.5px;color:var(--ink-3);display:block;margin-bottom:6px">${esc(label)}</label><textarea class="field flagship-input" rows="3" placeholder="${esc(placeholder || '')}" maxlength="2000">${esc(opts.initial || '')}</textarea><div class="pub-actions"><button class="btn primary sm" type="button" data-go>${esc(btnText)}</button>${preset}</div>`;
  const ta = wrap.querySelector('textarea');
  const presetBtn = wrap.querySelector('[data-preset]');
  if (presetBtn) presetBtn.addEventListener('click', () => { ta.value = opts.preset; ta.focus(); });
  wrap.querySelector('[data-go]').addEventListener('click', () => {
    const val = ta.value.trim();
    if (!val) { ta.focus(); return; }
    wrap.querySelectorAll('button,textarea').forEach(n => n.disabled = true);
    onSubmit(val);
  });
  return wrap;
}
function appendFlagshipCard(el, { title, note, iconChar, bodyHtml, form }){
  const box = document.createElement('article');
  box.className = 'reply tone-amber';
  box.innerHTML = flagshipBadge(title, note, iconChar || '✨') + bodyHtml;
  if (form) box.append(form);
  el.querySelector('.thread-body').append(box);
  scrollBottom();
  return box;
}
function flagshipSteps(items){
  return `<ol class="steps">${(items || []).map((t, i) => `<li class="step" style="--i:${i}"><i class="n">${i + 1}</i><div class="step-body"><p>${esc(t)}</p></div></li>`).join('')}</ol>`;
}
function flagshipPitfalls(items){
  return `<div class="pitfalls"><ul>${(items || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>`;
}
function flagshipHistoryList(items){
  return `<ul class="history-mini">${(items || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul>`;
}
// 情绪天气预报：真实 SVG 折线图——只连接有真实样本的相邻日期，空白日期画空心虚线点标“无”，
// -2（很低）位于底刻度线（绝不为 0% 高度），严格践行“诚实性原则”：无样本 ≠ 情绪很低。
function flagshipMoodPicker(onPick){
  const wrap = document.createElement('div');
  wrap.className = 'ansform mood-pick-form';
  const options = [[-2, '很低', '🌧️'], [-1, '偏低', '☁️'], [0, '平静', '🌤️'], [1, '不错', '⛅'], [2, '很好', '☀️']];
  wrap.innerHTML = `<div class="mood-picker" role="group" aria-label="选择心情">${options.map(([v, label, icon]) => `<button class="mood-option" type="button" data-v="${v}" aria-label="${esc(label)}"><span>${icon}</span><small>${esc(label)}</small></button>`).join('')}</div>
    <textarea class="field mood-note" rows="2" placeholder="想留一句给自己的话（可选，永远私密）" maxlength="500"></textarea>`;
  wrap.querySelectorAll('.mood-option').forEach(btn => btn.addEventListener('click', () => {
    wrap.querySelectorAll('.mood-option,textarea').forEach(n => n.disabled = true);
    btn.setAttribute('aria-pressed', 'true');
    onPick(Number(btn.dataset.v), wrap.querySelector('.mood-note').value);
  }));
  return wrap;
}
function moodChartHtml(days){
  const week = ['一', '二', '三', '四', '五', '六', '日'];
  const W = 420, H = 148, PL = 46, PR = 20, PT = 16, PB = 30;
  const innerW = W - PL - PR, innerH = H - PT - PB;
  const yOf = val => PT + ((2 - val) / 4) * innerH;
  const xOf = i => PL + (days.length > 1 ? (i / (days.length - 1)) * innerW : innerW / 2);
  const yTicks = [[2, '很好'], [1, '不错'], [0, '平静'], [-1, '偏低'], [-2, '很低']];
  const grid = yTicks.map(([v, lbl]) => {
    const y = yOf(v).toFixed(1);
    return `<line x1="${PL}" y1="${y}" x2="${W - PR}" y2="${y}" class="mc-grid${v === 0 ? ' zero' : ''}"/>
      <text x="${PL - 8}" y="${Number(y) + 3.5}" text-anchor="end" class="mc-ylab">${lbl}</text>`;
  }).join('');
  // 折线分段：只连接有记录的相邻有效日期，遇到空白日则断开不强行插值
  const segs = [];
  let cur = [];
  days.forEach((d, i) => {
    if (d.count > 0 && d.average !== null) {
      cur.push(`${xOf(i).toFixed(1)},${yOf(d.average).toFixed(1)}`);
    } else {
      if (cur.length >= 2) segs.push(cur.join(' '));
      cur = [];
    }
  });
  if (cur.length >= 2) segs.push(cur.join(' '));
  const lines = segs.map(pts => `<polyline points="${pts}" class="mc-line"/>`).join('');
  const dots = days.map((d, i) => {
    const x = xOf(i).toFixed(1);
    const date = new Date(d.date + 'T12:00:00');
    const wd = '周' + week[(date.getDay() + 6) % 7];
    const xlabel = `<text x="${x}" y="${H - 8}" text-anchor="middle" class="mc-xlab">${wd}</text>`;
    if (d.count > 0 && d.average !== null) {
      const y = yOf(d.average).toFixed(1);
      const tone = d.average > 0.5 ? 'high' : d.average < -0.5 ? 'low' : 'mid';
      return `${xlabel}<circle cx="${x}" cy="${y}" r="5.5" class="mc-dot ${tone}"><title>${d.date}：${d.count} 条样本，均值 ${d.average.toFixed(1)}</title></circle>
        <text x="${x}" y="${(Number(y) - 9).toFixed(1)}" text-anchor="middle" class="mc-val">${d.average > 0 ? '+' : ''}${d.average.toFixed(1)}</text>`;
    }
    const yNull = (PT + innerH + 2).toFixed(1);
    return `${xlabel}<circle cx="${x}" cy="${yNull}" r="3.5" class="mc-dot empty"><title>${d.date}：无样本</title></circle>`;
  }).join('');
  const summaryRows = days.map(d => `${d.date.slice(5)} ${d.count ? `样本${d.count}条(均值${d.average.toFixed(1)})` : '无样本'}`).join('；');
  return `<figure class="mood-chart-fig">
    <svg class="mood-chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="近 7 个自然日情绪折线图：${esc(summaryRows)}">
      ${grid}${lines}${dots}
    </svg>
    <figcaption class="mood-chart-cap"><span><i class="mc-leg dot"></i>有真实样本（实心点）</span><span><i class="mc-leg blank"></i>空白无样本（空心虚线圆，不计为 0）</span></figcaption>
  </figure>`;
}
function renderMoodWeatherCard(el, value, note){
  if (!flagshipStore) {
    appendFlagshipCard(el, { title: '情绪天气预报 · 记录失败', iconChar: '🌤️', note: '诚实报告，不编结果', bodyHtml: `<p class="opening"><span class="opening-text">当前浏览器不支持本机存储，这次心情没能留下来。</span></p>` });
    return;
  }
  const F = window.WCFlagships, C = window.WCCore;
  let record;
  try { record = F.validateMood(value, note); }
  catch (e) {
    appendFlagshipCard(el, { title: '情绪天气预报 · 记录失败', iconChar: '🌤️', note: '诚实报告，不编结果', bodyHtml: `<p class="opening"><span class="opening-text">${esc(e.message)}</span></p>` });
    return;
  }
  const result = flagshipStore.mutate(s => { s.moods = s.moods || []; s.moods.push(record); });
  const persisted = result.saved || result.ephemeral;
  const stats = C.moodStats(flagshipStore.state.moods);
  const weather = stats.average === null ? ['🌥️', '等待第一条真实记录'] : stats.average > 0.75 ? ['☀️', '此刻记录偏晴朗'] : stats.average >= -0.75 ? ['⛅', '此刻记录多云间晴'] : ['🌧️', '此刻需要多一点照顾'];
  appendFlagshipCard(el, {
    title: '情绪天气预报 · 已记下',
    iconChar: '🌤️',
    note: '仅本机真实操作 · 数据不离开此浏览器',
    bodyHtml: `<p class="opening"><span class="opening-text">${weather[0]} ${esc(weather[1])}——今日本机样本 ${stats.sample} 条，均值 ${stats.average === null ? '—' : stats.average.toFixed(2)}（-2 至 +2）。</span></p>
      <div class="sec-label">近 7 个自然日（按本机时区）</div>
      ${moodChartHtml(stats.days)}
      <p class="reply-note">折线只连接相邻有真实记录的日期；空白日期以空心圆标为无样本，绝不等同于情绪为 0 或很低。记录不是诊断；若有伤害自己或他人的迫切风险，请立即联系身边可信任的人及当地急救/报警。${persisted ? '' : ' 当前只保存在本次页面内，刷新后会丢失。'}</p>`
  });
}

function renderKindnessListCard(el, text){
  if (!flagshipStore) {
    appendFlagshipCard(el, { title: '举手之劳清单 · 记录失败', iconChar: '🤝', note: '诚实报告，不编结果', bodyHtml: `<p class="opening"><span class="opening-text">当前浏览器不支持本机存储，这条善意没能留下来。</span></p>` });
    return;
  }
  const F = window.WCFlagships, C = window.WCCore;
  let record;
  try { record = F.validateKindness(text); }
  catch (e) {
    appendFlagshipCard(el, { title: '举手之劳清单 · 记录失败', iconChar: '🤝', note: '诚实报告，不编结果', bodyHtml: `<p class="opening"><span class="opening-text">${esc(e.message)}</span></p>` });
    return;
  }
  const result = flagshipStore.mutate(s => { s.kindness = s.kindness || []; s.kindness.unshift(record); });
  const persisted = result.saved || result.ephemeral;
  const stats = C.kindnessStats(flagshipStore.state.kindness);
  const recent = flagshipStore.state.kindness.slice(0, 5).map(k => `“${k.text}”`);
  appendFlagshipCard(el, {
    title: `举手之劳清单 · 已记下第 ${stats.count} 件`,
    iconChar: '🤝',
    note: '仅本机真实统计 · 非官方志愿服务认证',
    bodyHtml: `<p class="opening"><span class="opening-text">本机当前等级：${esc(stats.levelName)}（第 ${stats.level} 级）${stats.next === null ? '，已到演示最高等级' : `，距下一级还差 ${stats.next - stats.count} 件`}。</span></p>
      <div class="sec-label">本机最近记录（共 ${stats.count} 件）</div>
      ${flagshipHistoryList(recent)}
      <p class="reply-note">等级阈值：1 / 3 / 8 / 15 件，只是个人回顾，不是官方时长、证明或排名。${persisted ? '' : ' 当前只保存在本次页面内，刷新后会丢失。'}</p>`
  });
}

function startFlagship(el, data, text, moduleId, opts = {}){
  stage(el, 'search', 'ok', '旗舰专项 · 跳过手册检索');
  stage(el, 'ai', 'on');
  const iconChar = FLAGSHIP_ICONS[moduleId] || '✨';
  if (moduleId === 'feynman') {
    data.flagship = { type: 'feynman', topic: text, step: 0, history: [] };
    appendFlagshipCard(el, {
      title: '费曼镜子 · 开始',
      iconChar,
      note: '不直接给答案，最多三轮追问找出理解缝隙',
      bodyHtml: `<p class="opening"><span class="opening-text">别翻书，用自己的话把“${esc(text.slice(0, 60))}”讲给一位学得慢的同学听——想到哪写到哪，哪怕有漏洞。我会最多追问三轮，专挑讲不清楚或跳步的地方，不提前剧透答案。</span></p>`,
      form: flagshipForm('你的讲解', '我理解的是……', val => send(val, { from: el, allowFlagshipContinue: true }), { preset: '条件概率就是在一件事已经发生的前提下，另一件事发生的概率，所以样本空间缩小到了前提事件里。' })
    });
  } else if (moduleId === 'mistake-gene') {
    const saved = (flagshipStore && flagshipStore.state && Array.isArray(flagshipStore.state.mistakeHistory)) ? flagshipStore.state.mistakeHistory : [];
    const savedHint = saved.length ? `<p class="reply-note">本机已存 ${saved.length} 道错题${saved.length >= 2 ? '（记录完本题后将自动跨题比对思维惯性）' : '（再存 1 道即可触发跨题基因比对）'}。</p>` : '';
    if (opts.fromGrid) {
      data.flagship = { type: 'mistake-gene', stage: 'question', record: {} };
      appendFlagshipCard(el, {
        title: '错题基因库 · 第 1/3 步',
        iconChar,
        note: '先写下你反复出错的具体题目或情境',
        bodyHtml: `<p class="opening"><span class="opening-text">把最近让你卡壳或反复做错的一道题/情境写下来（不用抄全题，写清考点和错处就行）。</span></p>${savedHint}`,
        form: flagshipForm('这道错题是什么', '例如：物理受力分析题总是漏掉摩擦力方向……', val => send(val, { from: el, allowFlagshipContinue: true }), { preset: text })
      });
    } else {
      data.flagship = { type: 'mistake-gene', stage: 'thought', record: { question: text } };
      appendFlagshipCard(el, {
        title: '错题基因库 · 第 1/3 步',
        iconChar,
        note: '先存题目，不急着给结论',
        bodyHtml: `<p class="opening"><span class="opening-text">题目/情境已记下。再写一句：当时你是怎么想的？哪怕现在知道是错的，也照实写——这才是找思维惯性唯一有用的部分。</span></p>${savedHint}`,
        form: flagshipForm('当时的思路', '我当时以为……', val => send(val, { from: el, allowFlagshipContinue: true }), { preset: '我当时直接套了公式，漏掉了题目里给的方向和定义域限制。' })
      });
    }
  } else if (moduleId === 'mood-weather') {
    appendFlagshipCard(el, {
      title: '情绪天气预报',
      iconChar,
      note: '只看真实样本构成的本机晴雨表',
      bodyHtml: `<p class="opening"><span class="opening-text">选一个最接近此刻的心情，想留句话也可以写在下面，写不写都会只保存在本机。</span></p>`,
      form: flagshipMoodPicker((value, note) => renderMoodWeatherCard(el, value, note))
    });
  } else if (moduleId === 'kindness-list') {
    if (text.trim().length >= 4 && !opts.fromGrid) {
      const box = document.createElement('article');
      box.className = 'reply tone-amber';
      box.innerHTML = flagshipBadge('举手之劳清单', '确认一下，这就记下来', iconChar) + `<p class="opening"><span class="opening-text">记下这件事：“${esc(text.slice(0, 80))}”——不需要姓名、学号或联系方式，确认后立即只存在本机。</span></p>`;
      const actions = document.createElement('div');
      actions.className = 'pub-actions';
      actions.innerHTML = `<button class="btn primary sm" type="button">确认记录</button><button class="btn ghost sm" type="button">换种说法</button>`;
      const [confirmBtn, editBtn] = actions.querySelectorAll('button');
      confirmBtn.addEventListener('click', () => { actions.remove(); renderKindnessListCard(el, text); });
      editBtn.addEventListener('click', () => { actions.remove(); box.append(flagshipForm('重新描述', '今天帮同学……', val => renderKindnessListCard(el, val))); });
      box.append(actions);
      el.querySelector('.thread-body').append(box);
      scrollBottom();
    } else {
      appendFlagshipCard(el, {
        title: '举手之劳清单',
        iconChar,
        note: '记录一次微小善意，积累只属于自己的公益档案',
        bodyHtml: `<p class="opening"><span class="opening-text">写下你今天做过的一件小小善举（至少 4 个字，不写任何人的姓名或隐私）：</span></p>`,
        form: flagshipForm('做了什么', '今天帮同学……', val => renderKindnessListCard(el, val), { submitLabel: '记入本机公益档案', preset: text })
      });
    }
  }
  stage(el, 'ai', 'ok');
  stage(el, 'human', 'ok');
  data.state = 'done'; el.dataset.state = 'done';
}
async function continueFlagship(el, data, text, prevData){
  stage(el, 'search', 'ok', '旗舰专项 · 跳过手册检索');
  stage(el, 'ai', 'on');
  const fs = prevData.flagship;
  if (fs.type === 'feynman') await continueFeynman(el, text, fs);
  else continueMistakeGene(el, text, fs);
  stage(el, 'ai', 'ok');
  stage(el, 'human', 'ok');
  data.state = 'done'; el.dataset.state = 'done';
}
async function continueFeynman(el, text, fs){
  const round = fs.step + 1;
  const history = [...fs.history, text];
  const F = window.WCFlagships;
  if (round <= 3 && F) {
    let question = '', aiUsed = false;
    try { const r = await F.feynmanQuestionWithMeta(fs.topic, text, round, fs.history); question = r.question; aiUsed = r.aiUsed; }
    catch { question = F.feynmanQuestion(fs.topic, text, round); }
    const data = threads.get(el);
    data.flagship = { type: 'feynman', topic: fs.topic, step: round, history };
    appendFlagshipCard(el, {
      title: `费曼镜子 · 第 ${round}/3 轮追问`,
      iconChar: '🪞',
      note: aiUsed ? 'AI 现场追问' : '本地规则追问（AI 未接上）',
      bodyHtml: `<p class="opening"><span class="opening-text">${esc(question)}</span></p>`,
      form: flagshipForm('继续讲', round === 1 ? '补一个例子……' : round === 2 ? '说说反例或边界条件……' : '做最后一步辨析……', val => send(val, { from: el, allowFlagshipContinue: true }))
    });
  } else {
    const diag = F ? F.feynmanDiagnosis(fs.topic, history) : { strengths: [], gaps: [], next: '三轮讲解已完成。' };
    if (flagshipStore) {
      try { flagshipStore.mutate(s => { s.feynman = s.feynman || []; s.feynman.unshift({ topic: diag.topic, rounds: history.length, gaps: diag.gaps.length, created_at: new Date().toISOString() }); }); } catch {}
    }
    const strengthsLine = diag.strengths.length ? ('你讲清楚的部分：' + diag.strengths.join('；') + '。') : '这几轮文字里没看出明显的清楚信号，不代表没讲清楚，只是规则判断不出来。';
    appendFlagshipCard(el, {
      title: '费曼镜子 · 复盘完成',
      iconChar: '🪞',
      note: '这是理解诊断，不是能力打分',
      bodyHtml: `<p class="opening"><span class="opening-text">${esc(strengthsLine)}</span></p>
        ${diag.gaps.length ? `<div class="sec-label warn">还留着的认知缝隙</div>${flagshipPitfalls(diag.gaps)}` : '<p class="reply-note">三轮里没有再暴露新的明显缝隙。</p>'}
        <p class="reply-note">接下来：${esc(diag.next)} 费曼镜子只识别“讲不清楚”的文字信号，不是语义评分；真正过不过关，仍要回到教材和老师。</p>`
    });
  }
}
function continueMistakeGene(el, text, fs){
  if (fs.stage === 'question') {
    const data = threads.get(el);
    data.flagship = { type: 'mistake-gene', stage: 'thought', record: { question: text } };
    appendFlagshipCard(el, {
      title: '错题基因库 · 第 2/3 步',
      iconChar: '🧬',
      note: '照实写当时的思路，才能揪出惯性',
      bodyHtml: `<p class="opening"><span class="opening-text">题目已存下。再写一句：当时你是怎么想的？哪怕明知是错的也要如实记录。</span></p>`,
      form: flagshipForm('当时的思路', '我当时以为……', val => send(val, { from: el, allowFlagshipContinue: true }))
    });
    return;
  }
  if (fs.stage === 'thought') {
    const data = threads.get(el);
    data.flagship = { type: 'mistake-gene', stage: 'correct', record: { ...fs.record, thought: text } };
    appendFlagshipCard(el, {
      title: '错题基因库 · 第 3/3 步',
      iconChar: '🧬',
      note: '补正确依据，供跨题比对',
      bodyHtml: `<p class="opening"><span class="opening-text">最后一步：后来确认的正确依据是什么？写定义、条件或原文出处，不是答案本身——这一步才能真正用来和其它错题比对。</span></p>`,
      form: flagshipForm('正确依据', '正确的条件/定义是……', val => send(val, { from: el, allowFlagshipContinue: true }))
    });
    return;
  }
  const record = { ...fs.record, correct: text, created_at: new Date().toISOString() };
  let total = 1, persisted = true;
  if (flagshipStore) {
    const result = flagshipStore.mutate(s => { s.mistakeHistory = s.mistakeHistory || []; s.mistakeHistory.push(record); });
    persisted = result.saved || result.ephemeral;
    total = flagshipStore.state.mistakeHistory.length;
  }
  if (total < 2) {
    appendFlagshipCard(el, {
      title: `错题基因库 · 已存第 ${total} 道`,
      iconChar: '🧬',
      note: '本机保存，不离开此浏览器',
      bodyHtml: `<p class="opening"><span class="opening-text">这道错题已经存到本机。基因比对需要至少 2 道同类型错题才有意义——1 道没有“重复”可言，比对出来的结论只是编的。再记录 ${2 - total} 道，我会把它们放在一起找真实的重复信号，不会提前编一个。</span></p>
        <p class="reply-note">${persisted ? '已写入本机存储，刷新页面不会丢。' : '当前只保存在本次页面内，刷新后会丢失——可能是浏览器禁用了本机存储。'}</p>`
    });
    return;
  }
  let diag = null, diagError = '';
  try { diag = window.WCFlagships ? WCFlagships.analyzeMistakes(flagshipStore.state.mistakeHistory) : null; }
  catch (e) { diagError = e.message; }
  if (!diag) {
    appendFlagshipCard(el, { title: '错题基因库 · 比对失败', iconChar: '🧬', note: '诚实报告，不编结果', bodyHtml: `<p class="opening"><span class="opening-text">${esc(diagError || '比对时出错，可能是已保存的记录缺字段。')}</span></p>` });
    return;
  }
  const altLines = (diag.alternatives || []).filter(a => a.score > 0).map(a => `${esc(a.name)}（信号 ${a.score}）`).join('、');
  const primaryLine = `最可能的重复模式：${diag.primary.name}${diag.primary.shared ? '（至少两道题共有信号）' : '（暂未跨题重复，仅供参考）'}。建议动作：${diag.primary.action}`;
  appendFlagshipCard(el, {
    title: '错题基因库 · 比对结果',
    iconChar: '🧬',
    note: `基于本机已存 ${total} 道错题 · ${diag.confidence}`,
    bodyHtml: `<p class="opening"><span class="opening-text">${esc(primaryLine)}</span></p>
      ${altLines ? `<p class="reply-note">其它弱一些的信号：${altLines}</p>` : ''}
      <div class="sec-label">接下来可以做的练习</div>
      ${flagshipSteps(diag.exercises)}
      <p class="reply-note">${esc(diag.disclaimer)} 数据只留在本机浏览器，可在「我的」页面查看或清空。</p>`
  });
}

// ===== 26 个标准模块的真实结构化交互 =====
// js/solutions.js 里每个标准模块都写了专属字段校验、专属文案和专属操作建议（团队分工按人数生成角色、
// 占座雷达要求观测时间、论文读后即辩要求定位原文……），但当前对话式首页从未加载这个文件，也从未调用它——
// 点开"30个专项工具"网格里任意一个标准模块，走的都是和其它模块完全一样的通用 AI 聊天。这里接通真实逻辑：
// 需要必填字段的模块先收集字段，其余模块直接调用本地规则引擎一次性生成，不经过知识星轨检索、也不经过 AI。
function localDateTimeNow(){
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const STANDARD_FIELD_SPECS = {
  'team-roles': { submitLabel: '生成分工', fields: [
    { key: 'members', label: '小组成员人数（1–12 的整数）', type: 'number', min: 1, max: 12, value: 3 }
  ] },
  'club-check': { submitLabel: '生成体检结果', fields: [
    { key: 'participation', label: '最近活动参与比例（0–100，你自己估的局部样本）', type: 'number', min: 0, max: 100, value: 50 }
  ] },
  'spare-time': { submitLabel: '生成可中断行动', fields: [
    { key: 'minutes', label: '空闲时长（5–240 分钟）', type: 'number', min: 5, max: 240, value: 20 },
    { key: 'energy', label: '当前精力', type: 'select', options: ['较低', '中等', '充足'], value: '中等' }
  ] },
  'social-battery': { submitLabel: '记录电量', fields: [
    { key: 'battery', label: '主观剩余社交电量（0–100）', type: 'number', min: 0, max: 100, value: 35 }
  ] },
  'graduation-countdown': { submitLabel: '生成倒计时清单', fields: [
    { key: 'graduationDate', label: '预计毕业日期', type: 'date', value: `${new Date().getFullYear() + 1}-06-20` }
  ] },
  'study-light': { submitLabel: '生成上报与估算', fields: [
    { key: 'reports', label: '你填写的上报条数（1–50，未逐条核验）', type: 'number', min: 1, max: 50, value: 1 },
    { key: 'watts', label: '假设每盏灯功率（W）', type: 'number', min: 0, max: 10000, value: 32 },
    { key: 'hours', label: '假设每次未关时长（小时）', type: 'number', min: 0, max: 24, value: 8 }
  ] },
  'paper-debate': { submitLabel: '保存辩论卡', fields: [
    { key: 'paperLocate', label: '文献定位（页码/段落/章节）', type: 'text', placeholder: '例如：第4页方法部分第2段' },
    { key: 'paperClaim', label: '作者核心主张（用自己的话）', type: 'textarea' },
    { key: 'paperEvidence', label: '支持该主张的证据及位置', type: 'textarea' },
    { key: 'paperDoubt', label: '我的质疑（可选：相关/因果/样本/测量/替代解释）', type: 'textarea', optional: true },
    { key: 'paperAlt', label: '可能的替代解释（可选）', type: 'textarea', optional: true }
  ] },
  'concept-lens': { submitLabel: '生成概念纠偏卡', fields: [
    { key: 'priorUnderstanding', label: '我原以为这个概念是……', type: 'textarea', placeholder: '先固定原有理解，再做纠偏' },
    { key: 'conceptExample', label: '一个支持例（可选）', type: 'text', placeholder: '例如：吃第一口面包和第五口面包的满足感变化', optional: true },
    { key: 'conceptCounter', label: '反例或易混淆概念（可选）', type: 'text', placeholder: '例如：收藏品或成瘾品可能不满足递减', optional: true },
    { key: 'conceptCondition', label: '适用条件（可选）', type: 'text', placeholder: '例如：同一时期、消费品同质、偏好不变', optional: true },
    { key: 'conceptRevised', label: '修订后的理解（可选）', type: 'textarea', placeholder: '核对教材后写一句更准确的定义', optional: true }
  ] },
  'seat-radar': { submitLabel: '生成手动上报卡', fields: [
    { key: 'observedAt', label: '实际观察时间（必需，不伪造实时状态）', type: 'datetime-local', dynamicDefault: localDateTimeNow },
    { key: 'notes', label: '公共场馆与楼层区域（不拍人脸、不写隐私）', type: 'textarea', placeholder: '例如：图书馆四楼东侧自习区有多处书本留置超过 1 小时' }
  ] },
  'accessibility-map': { submitLabel: '生成待复核问题点', fields: [
    { key: 'observedAt', label: '实际观察时间（必需，仅作现场复核线索）', type: 'datetime-local', dynamicDefault: localDateTimeNow },
    { key: 'notes', label: '公共点位与障碍说明（不记个人轨迹）', type: 'textarea', placeholder: '例如：一食堂东门无障碍坡道被电动车占用' }
  ] },
  'dorm-energy': { submitLabel: '估算用电结构', fields: [
    { key: 'appliance', label: '电器名称', type: 'text', value: '宿舍空调', placeholder: '例如：空调 / 笔记本 / 电风扇' },
    { key: 'watts', label: '额定功率（W，0–10000）', type: 'number', min: 0, max: 10000, value: 900 },
    { key: 'hours', label: '每日使用时长（小时，0–24）', type: 'number', min: 0, max: 24, value: 6 },
    { key: 'count', label: '数量（台，1–20）', type: 'number', min: 1, max: 20, value: 1 }
  ] },
  'study-environment': { submitLabel: '记一条本机主观上报', fields: [
    { key: 'observedAt', label: '实际观察时间', type: 'datetime-local', dynamicDefault: localDateTimeNow },
    { key: 'people', label: '主观人数感受', type: 'select', options: ['人较少', '人适中', '较拥挤'], value: '人适中' },
    { key: 'noise', label: '主观噪音感受', type: 'select', options: ['较安静', '偶有交谈', '偏吵闹'], value: '偶有交谈' },
    { key: 'notes', label: '公共教学楼/区域说明', type: 'text', placeholder: '例如：教三 302 教室' }
  ] }
};
function buildFieldForm(fields, submitLabel, onSubmit){
  const wrap = document.createElement('div');
  wrap.className = 'ansform standard-field-form';
  const inputs = [];
  fields.forEach(f => {
    const row = document.createElement('div');
    const label = document.createElement('label');
    label.style.cssText = 'font-size:12.5px;color:var(--ink-3);display:block;margin-bottom:4px';
    label.textContent = f.label;
    let input;
    const resolvedVal = typeof f.dynamicDefault === 'function' ? f.dynamicDefault() : f.value;
    if (f.type === 'select') {
      input = document.createElement('select');
      input.className = 'field';
      (f.options || []).forEach(opt => { const o = document.createElement('option'); o.value = opt; o.textContent = opt; input.append(o); });
      if (resolvedVal) input.value = resolvedVal;
    } else if (f.type === 'textarea') {
      input = document.createElement('textarea');
      input.className = 'field';
      input.rows = 2;
      if (f.placeholder) input.placeholder = f.placeholder;
      if (resolvedVal) input.value = resolvedVal;
    } else {
      input = document.createElement('input');
      input.className = 'field';
      input.type = f.type || 'text';
      if (f.min !== undefined) input.min = f.min;
      if (f.max !== undefined) input.max = f.max;
      if (f.placeholder) input.placeholder = f.placeholder;
      if (resolvedVal !== undefined) input.value = resolvedVal;
    }
    input.dataset.key = f.key;
    row.append(label, input);
    wrap.append(row);
    inputs.push(input);
  });
  const error = document.createElement('p');
  error.className = 'field-error';
  error.setAttribute('role', 'alert');
  wrap.append(error);
  const actions = document.createElement('div');
  actions.className = 'pub-actions';
  actions.innerHTML = `<button class="btn primary sm" type="button">${esc(submitLabel)}</button>`;
  wrap.append(actions);
  actions.querySelector('button').addEventListener('click', () => {
    const values = {};
    inputs.forEach(n => { values[n.dataset.key] = n.value; });
    error.textContent = '';
    try { onSubmit(values); }
    catch (e) { error.textContent = e.message; }
  });
  return wrap;
}
// 把 solutions.js 返回的真实结构化结果（含校验过的字段、编号步骤、标签、适用边界）渲染成卡片，
// 不是把例句转发给通用 AI 聊天。
function standardSolutionBodyHtml(solution){
  const summaryHtml = String(solution.summary || '').split('\n').filter(Boolean).map(t => `<p>${esc(t)}</p>`).join('');
  const tagsHtml = (solution.tags || []).length ? `<div class="tag-list">${solution.tags.map(t => `<span class="pill neutral">${esc(t)}</span>`).join('')}</div>` : '';
  const actionsHtml = (solution.actions || []).length ? flagshipSteps(solution.actions.map(a => a.text)) : '';
  return `<div class="opening">${summaryHtml || '<p>已生成。</p>'}</div>${tagsHtml}${actionsHtml}${solution.note ? `<p class="reply-note">${esc(solution.note)}</p>` : ''}`;
}
function standardActionsHtml(text){
  return `<footer class="reply-actions">
    <button class="btn sm" type="button" data-std-ai>换 AI 学长结合情境细化</button>
    <button class="btn ghost sm" type="button" data-std-pub>发到广场问真人</button>
  </footer>`;
}
function wireStandardActions(box, el, text){
  const aiBtn = box.querySelector('[data-std-ai]');
  if (aiBtn) aiBtn.addEventListener('click', () => {
    aiBtn.disabled = true;
    aiBtn.textContent = '已转交 AI 学长…';
    send(text, { forceAi: true });
  });
  const pubBtn = box.querySelector('[data-std-pub]');
  if (pubBtn) pubBtn.addEventListener('click', () => showPublish(el, text));
}
function appendStandardCard(el, moduleName, solution, origText){
  const box = document.createElement('article');
  box.className = 'reply tone-violet';
  box.innerHTML = `<header class="reply-head"><span class="ava">${icon('grid', 16)}</span><div class="reply-who"><b>${esc(moduleName)}</b><span>本地结构化规则 · 不经过 AI</span></div><span class="type-badge tone-violet">专属模块</span></header>${standardSolutionBodyHtml(solution)}${origText ? standardActionsHtml(origText) : ''}`;
  el.querySelector('.thread-body').append(box);
  if (origText) wireStandardActions(box, el, origText);
  scrollBottom();
  return box;
}
// 占用自由（树洞）：这是隐私倾诉类模块，不进知识星轨检索、不进 AI、不进公开广场；
// 之前这条路径完全没有入口，用户选到这个模块时文字会被当成普通问题发给 AI。
function startTreeHole(el, data, text){
  data.privateOnly = true;
  stage(el, 'search', 'ok', '隐私优先 · 不检索不进 AI');
  stage(el, 'ai', 'on');
  const box = document.createElement('article');
  box.className = 'reply tone-rose';
  box.innerHTML = `<header class="reply-head"><span class="ava">🌳</span><div class="reply-who"><b>树洞转译站</b><span>先接住情绪，仅本机私密保存</span></div></header>
    <p class="opening"><span class="opening-text">这里先把感受写下来，不急着给结论，也不需要组织得很完整。</span></p>`;
  const form = document.createElement('div');
  form.className = 'ansform';
  form.innerHTML = `<textarea class="field" rows="3" maxlength="2000">${esc(text)}</textarea>
    <label style="font-size:12.5px;color:var(--ink-3);display:block;margin:8px 0 4px">你更希望获得哪种支持？</label>
    <select class="field">${['只把感受写下来', '找一位可信任的人说说', '查询心理中心或正规医疗机构', '查询紧急帮助边界'].map(o => `<option>${esc(o)}</option>`).join('')}</select>
    <div class="pub-actions"><button class="btn primary sm" type="button">私密保存并查看支持路径</button></div>`;
  box.append(form);
  el.querySelector('.thread-body').append(box);
  form.querySelector('button').addEventListener('click', () => {
    const textarea = form.querySelector('textarea');
    const vent = textarea.value.trim();
    const support = form.querySelector('select').value;
    const safety = window.WCCore && WCCore.detectSafety ? WCCore.detectSafety(vent) : null;
    if (safety) { form.remove(); renderSafety(el, safety, vent); return; }
    if (vent.length < 2) { textarea.focus(); return; }
    form.querySelectorAll('button,textarea,select').forEach(n => n.disabled = true);
    let persisted = true;
    if (flagshipStore) {
      const result = flagshipStore.mutate(s => { s.treeHole = s.treeHole || []; s.treeHole.unshift({ text: WCCore.maskPII(vent), support, created_at: new Date().toISOString(), privateOnly: true }); });
      persisted = result.saved || result.ephemeral;
    }
    const supportText = {
      '只把感受写下来': '你不需要马上解决一切。今晚可以选一个最小的照顾动作，并决定明天是否告诉可信任的人。',
      '找一位可信任的人说说': '可以发一句："我最近有些难受，能陪我说十分钟吗？"你不必一次解释所有细节。',
      '查询心理中心或正规医疗机构': '请通过学校官网查询心理中心、校医院或正规医疗机构的官方预约方式。服务时间和保密范围以机构说明为准。',
      '查询紧急帮助边界': '如有即时危险，请联系当地 120 / 110；全国统一心理援助热线 12356。热线不替代急救、诊断或现场处置。'
    }[support] || '';
    const tail = document.createElement('div');
    tail.innerHTML = `<p class="opening"><span class="opening-text">${esc(supportText)}</span></p>
      <p class="reply-note">本记录不作心理评估或诊断。出现迫切自/他伤危险时，立即联系当地 120 / 110 和身边可信任的人，不等待本页面回复。${persisted ? '已私密保存在本机，不进入广场或 AI。' : '当前只保存在本次页面内，刷新后会丢失。'}</p>`;
    box.append(tail);
    scrollBottom();
  });
  stage(el, 'ai', 'ok');
  stage(el, 'human', 'ok');
  data.state = 'done'; el.dataset.state = 'done';
}
function startStandardModule(el, data, text, moduleId){
  const m = (window.WCModules && WCModules.byId) ? WCModules.byId[moduleId] : null;
  const moduleName = m ? `${m.icon} ${m.name}` : moduleId;
  if (moduleId === 'tree-hole') { startTreeHole(el, data, text); return; }
  stage(el, 'search', 'ok', '专属模块 · 本地规则引擎');
  stage(el, 'ai', 'on');
  const spec = STANDARD_FIELD_SPECS[moduleId];
  if (!spec) {
    // 无需额外字段：直接调用真实的本地规则引擎一次性生成，同时保留转交 AI 学长细化与求助真人的出口。
    try {
      const solution = WCSolutions.standard(moduleId, text, { notes: text });
      appendStandardCard(el, moduleName, solution, text);
    } catch (e) {
      appendStandardCard(el, moduleName, { summary: e.message, tags: ['需要补充信息'], actions: [] }, text);
    }
    stage(el, 'ai', 'ok');
    stage(el, 'human', 'ok');
    data.state = 'done'; el.dataset.state = 'done';
    return;
  }
  // 需要必填字段的模块：先收集，校验失败时把 solutions.js 抛出的真实错误显示在表单下面，不是糊弄过去。
  const box = document.createElement('article');
  box.className = 'reply tone-violet';
  box.innerHTML = `<header class="reply-head"><span class="ava">${icon('grid', 16)}</span><div class="reply-who"><b>${esc(moduleName)}</b><span>需要几项具体信息才能生成</span></div><span class="type-badge tone-violet">专属模块</span></header>`;
  const form = buildFieldForm(spec.fields, spec.submitLabel, values => {
    const solution = WCSolutions.standard(moduleId, values.notes || text, values);
    form.remove();
    box.insertAdjacentHTML('beforeend', standardSolutionBodyHtml(solution) + standardActionsHtml(text));
    wireStandardActions(box, el, text);
    scrollBottom();
  });
  box.append(form);
  el.querySelector('.thread-body').append(box);
  scrollBottom();
  stage(el, 'ai', 'ok');
  stage(el, 'human', 'ok');
  data.state = 'done'; el.dataset.state = 'done';
}

// ===== 主流程 =====
// ===== 库内已有解法：释放 247 条手册完整 4 步实操步骤 + 找谁/准备 + 适用边界 =====
function libraryHitBodyHtml(hit){
  if (hit.guide) return '';
  const row = hit.row;
  if (isHandbook(row)) {
    const info = handbookFullInfo(row);
    return `<p class="opening library-scene"><span class="opening-text"><b>${esc(hit.title || row.title || '')}</b>${info.text ? ` — ${esc(info.text)}` : ''}</span></p>
      ${info.steps.length ? `<div class="sec-label">按顺序照着做</div>${flagshipSteps(info.steps)}` : ''}
      ${info.who || info.prep ? `<div class="ev-meta">${info.who ? `<span><b>找谁</b> ${esc(info.who)}</span>` : ''}${info.prep ? `<span><b>准备</b> ${esc(info.prep)}</span>` : ''}</div>` : ''}
      ${info.boundary ? `<div class="boundary" style="margin-top:10px">适用边界：${esc(info.boundary)}</div>` : ''}
      ${info.source ? `<p class="reply-note">来源：${esc(info.source)}</p>` : ''}`;
  }
  const answers = Array.isArray(row.answers) ? row.answers : [];
  const accepted = answers.find(a => a.id === row.accepted_answer_id) || answers[0] || null;
  const steps = (accepted && Array.isArray(accepted.steps) && accepted.steps.length) ? accepted.steps : (Array.isArray(row.steps) && row.steps.length ? row.steps : (row.accepted_summary ? [row.accepted_summary] : []));
  const summary = (accepted && accepted.summary) || row.summary || row.accepted_summary || (row.body ? String(row.body).slice(0, 160) : '暂无摘要。');
  return `<p class="opening"><span class="opening-text">${esc(summary)}</span></p>
    ${steps.length ? `<div class="sec-label">同学实战步骤</div>${flagshipSteps(steps)}` : ''}
    <p class="reply-note">来自广场同学真实经验${row.accepted_answer_id ? ' · ✦ 已采纳沉淀' : ''}，具体请结合本校情况核对。</p>`;
}
function renderScheduleHitCard(el, data, text, sched, onWantAi){
  const box = document.createElement('article');
  box.className = 'reply tone-mint library-first schedule-hit-card';
  const metaHtml = window.WCMetabolism ? window.WCMetabolism.badgeHtml(sched, { actions: true }) : '';
  box.innerHTML = `<header class="reply-head">
      <span class="ava">时</span>
      <div class="reply-who"><b>${esc(sched.name)}</b><span>WP1 运营层服务时刻卡 · ${esc(sched.catLabel || '校园服务')}${sched.is_demo ? ' · 演示种子' : ''}</span></div>
      <span class="ev-grade grade-b">运营时刻</span>
    </header>
    <p class="opening"><span class="opening-text"><b>开放时间：</b>${esc(sched.hours)}</span></p>
    ${sched.location ? `<div class="ev-meta"><span><b>位置</b> ${esc(sched.location)}</span></div>` : ''}
    ${sched.note ? `<div class="boundary" style="margin-top:8px">避坑提示：${esc(sched.note)}</div>` : ''}
    <div style="margin-top:10px">${metaHtml}</div>
    <footer class="reply-actions">
      <button class="btn primary sm" type="button" data-act="resolved">${icon('check', 15)} 这就是我要的</button>
      <button class="btn sm" type="button" data-act="want-ai">换 AI 学长结合更多细节说说</button>
      <button class="btn ghost sm" type="button" data-act="schedules">查看全部时刻表 / 录入本校</button>
      <button class="btn ghost sm" type="button" data-act="publish">还不够，找真人</button>
    </footer>`;
  el.querySelector('.thread-body').append(box);
  box.querySelectorAll('[data-wc-verify]').forEach(btn => btn.addEventListener('click', async () => {
    btn.disabled = true;
    await window.WCMetabolism.verifyFresh(sched);
    const strip = box.querySelector('.wc-meta-strip');
    if (strip) strip.outerHTML = window.WCMetabolism.badgeHtml(sched, { actions: false });
    toast('✓ 已确认「本届仍准确」，时刻卡新鲜度已更新 (+2 声望)');
  }));
  box.querySelectorAll('[data-wc-stale]').forEach(btn => btn.addEventListener('click', async () => {
    btn.disabled = true;
    await window.WCMetabolism.reportStale(sched, '时刻信息可能已变更');
    toast('已送入「待核验队列」，感谢提醒');
  }));
  box.querySelector('[data-act="want-ai"]').addEventListener('click', () => {
    box.querySelectorAll('button').forEach(b => b.disabled = true);
    onWantAi();
  });
  box.querySelector('[data-act="schedules"]').addEventListener('click', () => {
    if (typeof window.openForumMode === 'function') window.openForumMode('schedules');
  });
  box.querySelector('[data-act="resolved"]').addEventListener('click', () => {
    const row = box.querySelector('.reply-actions');
    if (row) row.innerHTML = `<span class="resolved-tip">✓ 已记为已解决。遇到时间变动随时点「报告过期/有误」。</span>`;
    toast('已记为已解决');
  });
  box.querySelector('[data-act="publish"]').addEventListener('click', () => showPublish(el, text));
}
function renderLibraryFirstCard(el, data, text, hit, cands, onWantAi){
  const box = document.createElement('article');
  box.className = 'reply tone-mint library-first';
  const row = hit.row || {};
  const source = isHandbook(row) ? '校园生存手册 · 通用目录（编辑整理）' : '社区同学真实传承';
  const grade = window.WCEvidence ? window.WCEvidence.gradeOfSource(hit) : { grade: 'B', short: 'B 多人核对', tone: 'grade-b' };
  const metaSt = window.WCMetabolism ? window.WCMetabolism.getStatus(row) : null;
  const metaHtml = window.WCMetabolism ? window.WCMetabolism.badgeHtml(row, { actions: true }) : '';
  const bodyHtml = libraryHitBodyHtml(hit);
  const wrappedBody = (metaSt && metaSt.needsMask)
    ? `<div class="stale-mask-box"><b>该条经验已超保鲜期或被报告可能变化</b><p class="muted">保留原文不删除，参考前请确认本校最新政策。</p><button type="button" class="btn ghost sm" data-unmask>展开查看原文</button><div class="unmask-body" hidden>${bodyHtml}</div></div>`
    : bodyHtml;
  box.innerHTML = `<header class="reply-head"><span class="ava">书</span><div class="reply-who"><b>已有现成经验卡可直接参考</b><span>${esc(source)} · 按「置信 × 新鲜度」命中</span></div><span class="ev-grade ${grade.tone}" data-open-ev role="button" tabindex="0" title="点击查看证据链">${esc(grade.short)}</span></header>
    ${wrappedBody}
    <div style="margin-top:10px">${metaHtml}</div>
    <footer class="reply-actions">
      <button class="btn primary sm" type="button" data-act="resolved">${icon('check', 15)} 这就是我要的</button>
      <button class="btn sm" type="button" data-act="want-ai">换 AI 学长说说看</button>
      <button class="btn ghost sm" type="button" data-act="publish">还不够，找真人帮我看</button>
    </footer>`;
  el.querySelector('.thread-body').append(box);
  const unmaskBtn = box.querySelector('[data-unmask]');
  if (unmaskBtn) unmaskBtn.addEventListener('click', () => { const d = box.querySelector('.unmask-body'); if (d) d.hidden = false; unmaskBtn.remove(); });
  const evBadge = box.querySelector('[data-open-ev]');
  if (evBadge && window.WCEvidence) {
    evBadge.addEventListener('click', () => {
      window.WCEvidence.openInspector({
        ...grade,
        citationTitle: hit.title || row.title || '站内经验卡',
        citationDetail: row.source_citation || (row.body ? String(row.body).slice(0, 140) : source),
        cohort: (metaSt && metaSt.verifierCohort) || '校园编辑整理组',
        verifiedText: metaSt ? metaSt.ageText : '近期整理',
        verifiedCount: metaSt ? metaSt.verifiedCount : 0,
        decayLabel: metaSt ? metaSt.decayLabel : '年度层'
      }, hit.title || row.title);
    });
  }
  box.querySelectorAll('[data-wc-verify]').forEach(btn => btn.addEventListener('click', async () => {
    btn.disabled = true;
    await window.WCMetabolism.verifyFresh(row);
    const strip = box.querySelector('.wc-meta-strip');
    if (strip) strip.outerHTML = window.WCMetabolism.badgeHtml(row, { actions: false });
    toast('✓ 已确认「本届仍准确」，新鲜度已刷新 (+2 声望)');
  }));
  box.querySelectorAll('[data-wc-stale]').forEach(btn => btn.addEventListener('click', async () => {
    btn.disabled = true;
    await window.WCMetabolism.reportStale(row, '用户在首页检索报告可能变化');
    toast('已送入「待核验队列」，感谢提醒');
  }));
  const wantAiBtn = box.querySelector('[data-act="want-ai"]');
  wantAiBtn.addEventListener('click', () => {
    box.querySelectorAll('button').forEach(b => b.disabled = true);
    wantAiBtn.textContent = 'AI 学长正在看…';
    onWantAi();
  });
  box.querySelector('[data-act="resolved"]').addEventListener('click', () => {
    try { if (window.WCCommunity && WCCommunity.recordFeedback) WCCommunity.recordFeedback({ question: window.WCCore && WCCore.maskPII ? WCCore.maskPII(text) : text, helpful: true, matchedCount: 1, aiUsed: false }); } catch {}
    const actRow = box.querySelector('.reply-actions');
    if (actRow) actRow.innerHTML = `<span class="resolved-tip">✓ 已记为已解决。后面发现不对，再回来问 AI 学长或找真人。</span>`;
    toast('已记为已解决');
  });
  box.querySelector('[data-act="publish"]').addEventListener('click', () => showPublish(el, text));
}
// ===== AI 学长环节：从主流程里抽出来，既能在没有库内命中时直接跑，也能在用户点按钮后单独触发 =====
function serializeBasisDocs(basis){
  return (basis || []).slice(0, 6).map(c => {
    if (!c) return null;
    if (typeof c === 'string') return { title: c, body: '', steps: [] };
    const row = c.row || null;
    const hb = row && isHandbook(row) ? handbookFullInfo(row) : null;
    return {
      title: String(c.title || ''),
      body: String((row && row.body) || c.body || '').slice(0, 320),
      steps: hb ? hb.steps.slice(0, 5) : (c.guide && Array.isArray(c.guide.steps) ? c.guide.steps.slice(0, 5) : (Array.isArray(c.steps) ? c.steps.slice(0, 5) : []))
    };
  }).filter(Boolean);
}
async function runAiReply(el, data, text, cands, prev, t0, orbit, ctxFallback){
  activeCount++; sendBtn.classList.add('busy');
  // 检索完成即收敛星轨统计（AI 输出期间不再挂"正在打分"，最终引用数在收尾时更新）
  if (orbit) orbit.settle({ total: handbookRowsCache ? handbookRowsCache.length : 247, hits: cands.length, cited: 0, ms: secOf(data.msSearch) });
  try {
    showSkeleton(el);
    stage(el, 'ai', 'on');
    scrollBottom();
    const context = data.history && data.history.turns.length ? data.history : normalizeContext(ctxFallback);
    const t1 = performance.now();
    let view = null;
    const reply = await askReply(text, cands, context, part => {
      if (!view) { clearSkeleton(el); view = buildReplyView(el); }
      updateReplyView(view, part, false, 0);
      scrollBottom();
    });
    data.msAi = Math.round(performance.now() - t1);
    clearSkeleton(el);
    stage(el, 'ai', 'ok', reply ? secOf(data.msAi) : '没接上');
    const sources = pickSources(cands, reply);
    Object.assign(data, {
      state: 'done', aiUsed: !!reply, reply, sources,
      type: reply ? reply.type : '', opening: reply ? reply.opening : '', steps: reply ? reply.steps : [],
      pitfalls: reply ? reply.pitfalls : [], who: reply ? reply.who : '', boundary: reply ? reply.boundary : '', found: reply ? reply.found : false,
      followups: reply ? reply.followups : [],
      refs: sources.basis.map(titleOf), related: sources.related.map(titleOf), guides: sources.guides.map(titleOf), plaza: sources.basis.filter(c => c.plaza).length,
      cands: cands.map(c => ({ title: c.title, pass: c.pass, score: c.score, hits: c.hits, wcov: c.wcov, kw: c.kw.map(k => k.w), book: !!(c.row && isHandbook(c.row)), guide: !!c.guide, plaza: !!c.plaza, rpc: c.rpcRank }))
    });
    data.ms = Math.round(performance.now() - t0);
    if (reply) {
      if (window.WCMetabolism) window.WCMetabolism.recordAiDraft();
      if (!view) view = buildReplyView(el);
      updateReplyView(view, reply, true, sources.basis.length, sources.basis);
      wireActions(view, el);
    } else {
      if (view) view.box.remove();
      renderFallback(el, text);
    }
    // 星轨收尾：被引用的候选卡发光脉冲，舞台收缩成一行真实统计
    if (orbit) {
      orbit.setCited(sources.basis.map(c => c.title));
      orbit.settle({ total: handbookRowsCache ? handbookRowsCache.length : 247, hits: cands.length, cited: sources.basis.length, ms: secOf(data.msSearch) });
    }
    renderEvidence(el, sources, { openFirst: true });
    renderFollowups(el, reply);
    stage(el, 'human', 'ok');
    el.dataset.state = 'done';
    recordHistory(text, reply, sources.basis.map(titleOf), data, serializeBasisDocs(sources.basis));
    scrollBottom();
    renderAskContext(el);
  } catch (error) {
    clearSkeleton(el);
    if (orbit) orbit.fail();
    const body = el.querySelector('.thread-body');
    if (body && !body.querySelector('.reply:not(.library-first),.safety-card')) {
      const box = document.createElement('article');
      box.className = 'reply tone-slate';
      box.innerHTML = `<header class="reply-head"><span class="ava">学</span><div class="reply-who"><b>学长学姐助手</b><span>出了点问题</span></div></header><p class="opening"><span class="opening-text">这次没查成（${esc(error && error.message || error)}）。可以再问一次，或者直接找真人。</span></p><footer class="reply-actions"><button class="btn primary sm" type="button" data-act="retry">再试一次</button><button class="btn sm" type="button" data-act="publish">找真人帮我看</button></footer>`;
      body.append(box);
      box.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => handleAction(b.dataset.act, el, box)));
    }
    data.state = 'error'; el.dataset.state = 'error';
  } finally {
    activeCount = Math.max(0, activeCount - 1);
    if (!activeCount) sendBtn.classList.remove('busy');
  }
}
async function send(text, opts = {}){
  text = String(text || '').trim();
  if (!text) return;
  await communityReady;
  if (opts.clearInput) { input.value = ''; input.style.height = 'auto'; }
  const t0 = performance.now();
  const requestedPrev = opts.from ? threads.get(opts.from) : null;
  const prev = requestedPrev && !isPrivateThread(requestedPrev) ? requestedPrev : null;
  /* 私密/安全卡之后强制另起安全上下文，不能把原话带去检索或 AI。 */
  const priorTurns = prev ? contextThrough(opts.from) : (requestedPrev ? [] : normalizeContext(opts.context).turns);
  const continuing = priorTurns.length > 0;
  const el = createThread(text);
  const data = { id: ++seq, q: text, state: 'loading', type: '', opening: '', steps: [], pitfalls: [], who: '', boundary: '', found: true, followups: [], refs: [], related: [], guides: [], plaza: [], safety: '', aiUsed: false, ms: 0, sources: null, reply: null, msSearch: 0, msAi: 0, parent: prev ? opts.from : null, history: { turns: priorTurns } };
  threads.set(el, data);
  el.__wc = data;
  if (continuing) el.querySelector('.thread-q').insertAdjacentHTML('afterend', `<div class="context-note">已关联 ${priorTurns.length} 轮上文 · 本次接着回答</div>`);
  let orbit = null;
  activeCount++; sendBtn.classList.add('busy');
  try {
    // 安全优先：危机 / 健康内容不进入检索、AI 或公开流程
    const kr = opts.module ? { type: 'module', id: opts.module } : knowledgeRoute(text);
    if (kr && kr.type === 'safety') {
      await sleep(220);
      stage(el, 'search', 'ok', '安全优先');
      renderSafety(el, kr.kind, text);
      data.state = 'safety'; data.safety = kr.kind; el.dataset.state = 'safety';
      stage(el, 'human', 'ok');
      if (chat.classList.contains('talking')) scrollBottom(true);
      return;
    }
    if (prev && prev.flagship && opts.allowFlagshipContinue) {
      await continueFlagship(el, data, text, prev);
      syncFlagshipGuardBar(el, data);
      return;
    }
    if (!opts.forceAi && !continuing && kr && kr.type === 'module' && ['feynman', 'mistake-gene', 'mood-weather', 'kindness-list'].includes(kr.id) && window.WCFlagships) {
      startFlagship(el, data, text, kr.id, opts);
      syncFlagshipGuardBar(el, data);
      return;
    }
    syncFlagshipGuardBar(null, null);
    if (!opts.forceAi && !continuing && kr && kr.type === 'module' && window.WCModules && WCModules.byId[kr.id] && WCModules.byId[kr.id].depth === 'standard' && window.WCSolutions) {
      startStandardModule(el, data, text, kr.id);
      return;
    }
    // WP4 跨会话轻量关联：从本机问题档案查找历史关联项（仅本机、不泄隐私、安全题永不入档案）
    if (window.WCLiving) {
      const cross = window.WCLiving.crossSessionSummary(text);
      if (cross && cross.relatedQuestion && !priorTurns.some(t => t.question === cross.relatedQuestion)) {
        el.querySelector('.thread-q').insertAdjacentHTML('afterend', `<div class="context-note cross-note">上次问过「${esc(cross.relatedQuestion)}」（${cross.relatedSolved ? '已解决' : '待跟进'}） · 仅本机档案关联</div>`);
      }
      window.WCLiving.recordProblem(text);
    }
    // WP1 运营层服务时刻表优先命中（如：快递站几点关门 / 食堂几点开饭 / 图书馆几点闭馆）
    const schedHits = (!opts.forceAi && !continuing && window.WCMetabolism) ? window.WCMetabolism.matchSchedules(text) : [];
    if (schedHits.length) {
      stage(el, 'search', 'ok', `命中运营时刻卡 (${schedHits.length})`);
      data.msSearch = Math.round(performance.now() - t0);
      if (window.WCMetabolism) window.WCMetabolism.recordSearch(data.msSearch);
      renderScheduleHitCard(el, data, text, schedHits[0], () => runAiReply(el, data, text, [], prev, t0, null, opts.context));
      stage(el, 'human', 'ok');
      data.state = 'library'; el.dataset.state = 'library';
      scrollBottom();
      renderAskContext(el);
      return;
    }
    stage(el, 'search', 'on');
    orbit = (window.WCOrbit && !continuing) ? WCOrbit.mount(el.querySelector('.thread-body'), {
      rows: handbookRowsCache || [],
      total: handbookRowsCache ? handbookRowsCache.length : 247,
      onAsk: q => send(q)
    }) : null;
    const queryText = priorTurns.slice(-3).map(turn => turn.question).concat(text).join(' ');
    const cands = await collectCandidates(queryText, knowledgeRoute(queryText));
    // WP1 置信 × 新鲜度融合重排
    if (window.WCMetabolism && Array.isArray(cands) && cands.length > 1) {
      cands.sort((a, b) => window.WCMetabolism.rankScore(b.score || 1, b.row || b) - window.WCMetabolism.rankScore(a.score || 1, a.row || a));
    }
    data.msSearch = Math.round(performance.now() - t0);
    if (window.WCMetabolism) window.WCMetabolism.recordSearch(data.msSearch);
    if (orbit) await orbit.scan(cands);
    stage(el, 'search', 'ok', cands.length ? `找到 ${cands.length} 条相关` : '没找到相关条目');
    const libraryHit = (!opts.forceAi && !continuing) ? cands.find(c => !c.guide && (c.pass || c.routed) && c.row) : null;
    if (libraryHit) {
      if (orbit && orbit.root) {
        orbit.setCited([libraryHit.title]);
        orbit.root.classList.add('compact');
      }
      renderLibraryFirstCard(el, data, text, libraryHit, cands, () => runAiReply(el, data, text, cands, prev, t0, orbit, opts.context));
      stage(el, 'human', 'ok');
      data.state = 'library'; el.dataset.state = 'library';
      const lrow = libraryHit.row || {};
      const info = isHandbook(lrow) ? handbookFullInfo(lrow) : null;
      const hitSteps = (info && info.steps.length) ? info.steps : (Array.isArray(lrow.steps) ? lrow.steps : []);
      data.reply = { type: '流程办理', found: true,
        opening: String((info && info.text) || lrow.summary || lrow.accepted_summary || libraryHit.title || lrow.title || text).slice(0, 500),
        steps: hitSteps.slice(0, 5).map(s => ({ title: String(typeof s === 'string' ? s : s.title).slice(0, 60), detail: String(typeof s === 'object' && s.detail || '').slice(0, 260), where: String(typeof s === 'object' && s.where || '').slice(0, 60) })),
        pitfalls: [], who: (info && info.who) || lrow.who || '', boundary: (info && info.boundary) || (info && info.source ? '来源：' + info.source : ''), followups: [], references: [libraryHit.title] };
      recordHistory(text, data.reply, [libraryHit.title], data, serializeBasisDocs([libraryHit]));
      scrollBottom();
      renderAskContext(el);
      return;
    }
    await runAiReply(el, data, text, cands, prev, t0, orbit, opts.context);
  } catch (error) {
    clearSkeleton(el);
    if (orbit) orbit.fail();
    const body = el.querySelector('.thread-body');
    if (body && !body.querySelector('.reply,.safety-card')) {
      const box = document.createElement('article');
      box.className = 'reply tone-slate';
      box.innerHTML = `<header class="reply-head"><span class="ava">学</span><div class="reply-who"><b>学长学姐助手</b><span>出了点问题</span></div></header><p class="opening"><span class="opening-text">这次没查成（${esc(error && error.message || error)}）。可以再问一次，或者直接找真人。</span></p><footer class="reply-actions"><button class="btn primary sm" type="button" data-act="retry">再试一次</button><button class="btn sm" type="button" data-act="publish">找真人帮我看</button></footer>`;
      body.append(box);
      box.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => handleAction(b.dataset.act, el, box)));
    }
    data.state = 'error'; el.dataset.state = 'error';
  } finally {
    activeCount = Math.max(0, activeCount - 1);
    if (!activeCount) sendBtn.classList.remove('busy');
  }
}

// ===== WP0 旗舰会话隔离护栏：主提问栏发新问题绝不被旗舰吞掉，60s 自动释放所有权 =====
let activeFlagshipAt = 0;
let flagshipForceDetached = false;
function syncFlagshipGuardBar(el, data) {
  const bar = $('#flagshipGuardBar');
  const txt = $('#flagshipGuardText');
  if (!bar) return;
  if (el && data && data.flagship) {
    activeFlagshipAt = Date.now();
    flagshipForceDetached = false;
    const map = { feynman: '费曼镜子', 'mistake-gene': '错题基因库', 'mood-weather': '情绪天气预报', 'kindness-list': '举手之劳清单' };
    if (txt) txt.textContent = `当前卡片处于「${map[data.flagship.type] || '旗舰专项'}」· 主输入框可直接发独立新问题，或点右侧结束专项`;
    bar.hidden = false;
  } else {
    activeFlagshipAt = 0;
    bar.hidden = true;
  }
}
const exitFlagshipBtn = $('#flagshipExitBtn');
if (exitFlagshipBtn) {
  exitFlagshipBtn.addEventListener('click', () => {
    flagshipForceDetached = true;
    syncFlagshipGuardBar(null, null);
    toast('已退出当前专项，现在提问将开启全新对话');
    input.focus();
  });
}

// ===== 输入 =====
function submitFromInput(){
  const text = input.value;
  if (!text.trim()) { input.focus(); return; }
  const prevThread = chat.classList.contains('talking') ? latestThread() : null;
  const prevData = prevThread ? threads.get(prevThread) : null;
  // WP0 修复：底部主提问栏若遇到旗舰专项，默认直接新开独立提问（绝不吞掉用户的校园新问题！）；
  // 旗舰卡片内自带表单通过 allowFlagshipContinue:true 精确续聊，且超 60s 自动释放。
  const isFlagshipPrev = !!(prevData && prevData.flagship);
  const expired = activeFlagshipAt > 0 && (Date.now() - activeFlagshipAt > 60000);
  if (isFlagshipPrev || flagshipForceDetached || expired) {
    syncFlagshipGuardBar(null, null);
    send(text, { clearInput: true });
    return;
  }
  send(text, { clearInput: true, from: prevThread || undefined });
}
sendBtn.addEventListener('click', submitFromInput);
input.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submitFromInput(); }
});
input.addEventListener('input', () => {
  input.style.height = 'auto';
  input.style.height = Math.min(140, input.scrollHeight) + 'px';
});
function focusComposer(onlyIfDesktop){
  if (onlyIfDesktop && window.innerWidth <= 720) return;
  try { input.focus({ preventScroll: true }); } catch { input.focus(); }
}
function resetAskSession(){
  chat.querySelectorAll('.thread').forEach(node => node.remove());
  threads.clear();
  chat.classList.remove('talking');
  const welcome = $('#welcome');
  if (welcome) welcome.hidden = false;
  input.value = '';
  input.style.height = 'auto';
  renderAskContext();
  focusComposer(false);
}
window.resetAskSession = resetAskSession;
document.querySelectorAll('#chips .chip').forEach(c => c.addEventListener('click', () => {
  const mod = c.dataset.module || null;
  const q = c.dataset.q || c.textContent;
  send(q, mod ? { module: mod, fromGrid: true } : {});
}));
// 接着问：带上上一轮的上下文（追问用上一轮的问题一起检索）
function threadById(id){
  for (const [el, d] of threads) if (d.id === id) return el;
  return null;
}
document.addEventListener('click', e => {
  const fq = e.target.closest('[data-fq]');
  if (fq) send(fq.dataset.fq, { from: threadById(Number(fq.dataset.from)) });
});
window.send = send;

/* ===== 最近提问（AI app 式对话历史）：localStorage 存档 + 侧栏列表 + 点击恢复 ===== */
const HISTORY_KEY = 'wc-history-v1';
function loadHistory(){ try { const value = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); return Array.isArray(value) ? value.filter(item => item && typeof item.q === 'string') : []; } catch { return []; } }
function saveHistoryList(list){ try { localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 50))); } catch {} }
function relTime(ts){
  const d = Date.now() - ts;
  if (d < 60e3) return '刚刚';
  if (d < 3600e3) return Math.floor(d / 60e3) + '分';
  if (d < 86400e3) return Math.floor(d / 3600e3) + '时';
  return new Date(ts).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
}
function recordHistory(q, reply, basis, data, basisDocs){
  const list = loadHistory();
  list.unshift({ id: 'h' + Date.now().toString(36), q, time: Date.now(), reply, basis: (basis || []).slice(0, 6), basisDocs: Array.isArray(basisDocs) ? basisDocs.slice(0, 6) : [], context: normalizeContext(data && data.history) });
  saveHistoryList(list);
  renderHistoryRail();
}
function renderHistoryRail(){
  const wrap = document.querySelector('#railHistoryWrap');
  const box = document.querySelector('#railHistory');
  if (!wrap || !box) return;
  const list = loadHistory();
  wrap.hidden = list.length === 0;
  box.innerHTML = '';
  list.slice(0, 20).forEach(item => {
    const b = document.createElement('button');
    b.type = 'button';
    b.title = item.q;
    b.innerHTML = `<span class="h-dot replied"></span><span class="h-text">${esc(item.q)}</span><span class="h-time">${relTime(item.time)}</span>`;
    b.addEventListener('click', () => restoreHistory(item));
    box.appendChild(b);
  });
}
function restoreHistory(item){
  switchView('ask');
  const el = createThread(item.q);
  const reply = item.reply || null;
  // 恢复完整依据对象数组（若为旧版字符串列表，按标题回查本地手册种子补全），防止绿牌退化为灰牌「AI 推测」
  const basisDocs = Array.isArray(item.basisDocs) && item.basisDocs.length
    ? item.basisDocs
    : (item.basis || []).map(b => {
      if (b && typeof b === 'object') return b;
      const title = String(b || '');
      const seed = window.WCHandbookSeed && WCHandbookSeed.byTitle && WCHandbookSeed.byTitle.get(title);
      return seed ? { title, row: seed } : { title, body: '', steps: [] };
    });
  const data = { id: ++seq, q: item.q, state: reply ? 'done' : 'error', reply, type: reply ? reply.type || '' : '', refs: (item.basis || []).slice(), sources: null, followups: reply ? reply.followups || [] : [], parent: null, history: normalizeContext(item.context) };
  /* 恢复的不只是画面：注册父轮与实际上文，下一句才会接着这张卡，而不是别的历史。 */
  threads.set(el, data);
  el.__wc = data;
  if (reply) {
    const view = buildReplyView(el);
    updateReplyView(view, reply, true, basisDocs.length, basisDocs);
    try { wireActions(view, el); } catch {}
  } else {
    renderFallback(el, item.q);
  }
  stage(el, 'search', 'ok'); stage(el, 'ai', 'ok'); stage(el, 'human', 'ok');
  el.dataset.state = data.state;
  renderAskContext(el);
  if (chat.classList.contains('talking')) scrollBottom(true);
}
renderHistoryRail();

// 首页欢迎区实时脉搏（只在 welcome 存在且可见时填充广场最新提问，不往隐藏的 #context 白发请求）
async function renderWelcomePulse(){
  const box = $('#welcomePulse');
  if (!box) return;
  try {
    await communityReady;
    let items = [];
    if (window.WCCommunity) items = (await WCCommunity.listQuestions({ kind: 'qa', sort: 'newest' })) || [];
    const seen = new Set();
    items = items.filter(it => {
      if (!it || !it.title || (it.tags || []).includes('校园生存手册')) return false;
      if (seen.has(it.title)) return false;
      seen.add(it.title);
      return true;
    }).slice(0, 3);
    if (!items.length) return;
    box.innerHTML = `<span class="wp-label">传承馆新问</span>` + items.map(it => `<button class="wp-item" type="button" data-wp="${esc(it.title)}"><span class="wp-txt">${esc(it.title)}</span><i>${Number(it.answer_count || 0) > 0 ? it.answer_count + ' 答' : '待答'}</i></button>`).join('');
    box.hidden = false;
    box.querySelectorAll('[data-wp]').forEach(b => b.addEventListener('click', () => send(b.dataset.wp)));
  } catch {}
}
// WP4 校历引擎节点智能推送卡（100% 来自站内库存，带新鲜度说明与节点预览切换）
function renderCalendarPulse() {
  const box = $('#calendarPulse');
  if (!box || !window.WCLiving) return;
  const node = window.WCLiving.currentCalendarNode();
  const nodes = window.WCLiving.CALENDAR_NODES || [];
  box.innerHTML = `<div class="cal-head">
      <span class="cal-badge">校历节点 · ${esc(node.name)}</span>
      <span class="cal-lead">${esc(node.lead)}</span>
      <select class="field cal-select" id="calNodeSelect" aria-label="切换预览校历节点">
        ${nodes.map(n => `<option value="${esc(n.id)}"${n.id === node.id ? ' selected' : ''}>${esc(n.name)}</option>`).join('')}
      </select>
    </div>
    <div class="cal-qs">
      ${node.questions.map(q => `<button type="button" class="chip sm" data-cal-q="${esc(q)}">${esc(q)}</button>`).join('')}
    </div>`;
  box.querySelector('#calNodeSelect').addEventListener('change', e => {
    window.WCLiving.setCalendarNode(e.target.value);
    renderCalendarPulse();
  });
  box.querySelectorAll('[data-cal-q]').forEach(b => b.addEventListener('click', () => send(b.dataset.calQ)));
}
renderCalendarPulse();

// WP8 首屏 30 秒演示线路（一键体验：问服务时刻 → 看保鲜与证据 → 随时可沉淀）
const demoTourBtn = $('#heroDemoTourBtn');
if (demoTourBtn) {
  demoTourBtn.addEventListener('click', async () => {
    toast('正在启动 30 秒体验线路：先看运营层时刻卡与新鲜度核验…');
    await send('快递站几点关门');
  });
}

renderAskContext();
(async () => {
  await communityReady;
  try { await ensureIndex(); renderAskContext(); renderWelcomePulse(); } catch {}
})();
// 支持 ?q= 直接提问：作品帖和演示视频可以分享“带问题的链接”，打开即上演星轨
(function(){
  const q = (typeof params0 !== 'undefined' && params0.get('q')) || '';
  if (q) setTimeout(() => send(q), 650);
})();
if (chat.classList.contains('talking')) scrollBottom(true);
