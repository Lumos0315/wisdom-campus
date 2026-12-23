import { renderEvidenceCardHtml, wireEvidenceCards } from '../components/evidence-card.js';
import { copyTextWithToast, renderEmptyState, renderSkeletonCards, showToast } from '../components/feedback.js';
import { renderNLFilterBar } from '../components/nl-filter.js';
import { renderPageHeaderHtml } from '../components/page-ui.js';
import { openSchoolSwitcherDialog } from '../components/school-switcher-opener.js';
import { fmtCount, getMetrics } from '../data/metrics.js';
import { inferSimulatorScenario } from '../lib/answer-helpers.js';
import { appState, bus, esc } from '../lib/bus.js';
import { applyNaturalFilters, currentSemesterStart, fetchCategoryCounts, fetchHandbookPage, getActiveAnswers, getCategoryByNo, getLocalGenericCatalog, getSeedRows, loadAllHandbookAnswers, searchHandbookAnswers } from '../lib/handbook-db.js';
import { summarizeHandbookCategories } from '../lib/handbook-search.js';
import { downloadBlobFile, sanitizeFilename } from '../lib/format-utils.js';
import { iconSvg } from '../lib/icons.js';
import { scrollToTopInstant, syncSegmentedIndicator } from '../lib/master-ux.js';
import { syncRouteHash } from '../lib/route-state.js';
import { staggerCards } from '../lib/motion.js';
import { tryNativePrintHtml } from '../lib/native-bridge.js';
import { maskSensitiveInput } from '../lib/text-signals.js';
const AI_TOOL_COUNT = 4;
const SIM_CATALOG_RE = /(转专业|四六级|四级|六级|缓考|补考|宿舍|吹风机|电器|奖学金|国奖|评优|保研|推免|体测|体育)/;

export function formatHandbookSliceMarkdown(rows = [], { school = '', query = '', category = 'ALL' } = {}) {
  const gradeOf = (r) => String(r?.trust?.grade || r?.effectiveGrade || r?.grade || 'B').toUpperCase();
  const active = (Array.isArray(rows) ? rows : []).filter(r => r && !r.superseded_by && gradeOf(r) !== 'D');
  const scope = maskSensitiveInput(String(school || '').trim()) || '全国高校';
  const safeQ = maskSensitiveInput(String(query || '').trim());
  if (!active.length) return `# WisdomCampus 政策手册导出 · ${scope}\n\n暂无可导出的现行公开规定。`;
  const gradeCounts = active.reduce((acc, r) => {
    const g = gradeOf(r);
    acc[g] = (acc[g] || 0) + 1;
    return acc;
  }, {});
  const gradeSummary = ['A', 'B', 'C'].filter(g => gradeCounts[g]).map(g => `${g} 级 ${gradeCounts[g]} 条`).join(' · ');
  const lines = [
    `# WisdomCampus 政策手册导出 · ${scope}`,
    `> 导出时间：${new Date().toISOString().slice(0, 10)} · 当前条目：${active.length} 条${gradeSummary ? `（${gradeSummary}）` : ''}${safeQ ? ` · 关键词：${safeQ}` : ''}${category && category !== 'ALL' ? ` · 分类：${category}` : ''}`,
    ''
  ];
  active.forEach((r, idx) => {
    const g = gradeOf(r);
    const safeUrl = /^https?:\/\//i.test(String(r.source_url || '').trim()) ? String(r.source_url).trim() : '';
    const rawAns = String(r.answer || '').trim();
    const clipped = rawAns.length > 420 ? `${rawAns.slice(0, 420).replace(/[，,、；;：:\s]+$/, '')}…` : rawAns;
    lines.push(`## ${idx + 1}. [${g}级] ${r.school || scope} · ${r.title || '公开规定'}`);
    if (r.source_date) lines.push(`- 核验日期：${r.source_date}`);
    if (safeUrl) lines.push(`- 官网原文：${safeUrl}`);
    if (r.caveat) lines.push(`- 适用边界：${r.caveat}`);
    lines.push('', clipped, '');
  });
  return maskSensitiveInput(lines.join('\n').trim());
}
export function formatHandbookSlicePrintHtml(rows = [], { school = '', query = '', category = 'ALL' } = {}) {
  const gradeOf = (r) => String(r?.trust?.grade || r?.effectiveGrade || r?.grade || 'B').toUpperCase();
  const active = (Array.isArray(rows) ? rows : []).filter(r => r && !r.superseded_by && gradeOf(r) !== 'D').slice(0, 40);
  const scope = maskSensitiveInput(String(school || '').trim()) || '全国高校';
  const safeQ = maskSensitiveInput(String(query || '').trim());
  const safeCat = category && category !== 'ALL' ? maskSensitiveInput(String(category)) : '';
  const cardsHtml = active.length ? active.map((r, idx) => {
    const g = gradeOf(r);
    const safeUrl = /^https?:\/\//i.test(String(r.source_url || '').trim()) ? String(r.source_url).trim() : '';
    const safeSch = maskSensitiveInput(String(r.school || scope));
    const safeTitle = maskSensitiveInput(String(r.title || '公开规定'));
    const rawAns = maskSensitiveInput(String(r.answer || '').trim());
    const clipped = rawAns.length > 420 ? `${rawAns.slice(0, 420).replace(/[，,、；;：:\s]+$/, '')}…` : rawAns;
    const safeCaveat = r.caveat ? maskSensitiveInput(String(r.caveat)) : '';
    return `<article class="card"><div class="head"><span class="grade grade-${esc(g.toLowerCase())}">${esc(g)} 级</span><strong>${String(idx + 1).padStart(2, '0')} · ${esc(safeSch)} · ${esc(safeTitle)}</strong>${r.source_date ? `<span class="date">${esc(String(r.source_date).slice(0, 10))}</span>` : ''}</div><p class="body">${esc(clipped)}</p>${safeCaveat ? `<p class="caveat">适用边界：${esc(safeCaveat)}</p>` : ''}${safeUrl ? `<p class="url">官网原文：<a href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer">${esc(safeUrl)}</a></p>` : ''}</article>`;
  }).join('') : '<p class="empty">当前筛选范围内暂无可打印的现行公开规定。</p>';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"/><title>WisdomCampus 政策手册条文摘录 · ${esc(scope)}</title><style>@page{size:A4;margin:15mm;}body{margin:0;padding:24px;background:#F7F6F2;color:#1A1A18;font-family:"Noto Serif SC","Songti SC","PingFang SC",serif;line-height:1.65;}.sheet{max-width:780px;margin:0 auto;background:#FFFDF9;border:1px solid #E2DDD2;border-top:4px solid #C23B22;padding:26px 30px;}header{border-bottom:1px solid #E2DDD2;padding-bottom:12px;margin-bottom:16px;}.kicker{font-size:12px;letter-spacing:.08em;color:#C23B22;font-weight:700;margin:0 0 6px;}h1{font-size:21px;margin:0 0 6px;color:#1A1A18;}.sub{font-size:12px;color:#5A574F;margin:0;}.card{background:#FFFFFF;border:1px solid #E5E0D5;border-left:3px solid #1A1A18;border-radius:6px;padding:12px 14px;margin-bottom:10px;break-inside:avoid;}.head{display:flex;flex-wrap:wrap;align-items:baseline;gap:8px;font-size:13.5px;}.grade{font-size:11px;font-weight:700;padding:1px 6px;border-radius:3px;color:#fff;background:#C23B22;}.grade-a{background:#1D6B45;}.date{margin-left:auto;font-family:monospace;font-size:11.5px;color:#6E6A61;}.body{margin:8px 0 4px;font-size:13px;color:#2B2B26;}.caveat{margin:4px 0;font-size:12px;color:#8A5A00;background:#FFF9EB;padding:4px 8px;border-radius:4px;}.url{margin:4px 0 0;font-size:11.5px;color:#5A574F;word-break:break-all;}.url a{color:#8F2A18;text-decoration:underline;}.empty{font-size:13px;color:#6E6A61;font-style:italic;}footer{margin-top:18px;padding-top:10px;border-top:1px solid #E2DDD2;font-size:11.5px;color:#6E6A61;}@media print{body{background:#fff;padding:0;}.sheet{border:none;border-top:4px solid #C23B22;padding:0;max-width:none;}}</style></head><body><main class="sheet"><header><p class="kicker">WISDOMCAMPUS · 批注本高校政策摘录</p><h1>政策手册条文摘录（${esc(scope)}）</h1><p class="sub">导出日期：${new Date().toISOString().slice(0, 10)} ｜ 共 ${active.length} 条现行公开规定${safeCat ? ` ｜ 分类：${esc(safeCat)}` : ''}${safeQ ? ` ｜ 关键词：${esc(safeQ)}` : ''} ｜ 已自动剔除失效与 D 级来源</p></header>${cardsHtml}<footer>说明：本摘录由本地浏览器直接生成并已完成敏感号段脱敏，关键政策请以高校最新官网公示为准。</footer></main></body></html>`;
}
function renderCatButtonsHtml({ active, total, items, attr, showCounts = true, hiddenItems = [], expanded = false }) {
  const otherTotal = hiddenItems.reduce((sum, [, n]) => sum + n, 0);
  return `
    <button type="button" class="hb-cat-item ${active === 'ALL' ? 'is-active' : ''}" ${attr}="ALL"><span>全部</span><span class="caption-5 tabular">${total.toLocaleString('zh-CN')}</span></button>
    ${items.map(([c, n]) => `
      <button type="button" class="hb-cat-item ${active === c ? 'is-active' : ''}" ${attr}="${esc(c)}"><span class="truncate">${esc(c)}</span>${showCounts ? `<span class="caption-5 tabular">${n.toLocaleString('zh-CN')}</span>` : ''}</button>
    `).join('')}
    ${hiddenItems.length ? `<button type="button" class="hb-cat-item" data-hb-cat-expand="1" title="${esc(hiddenItems.map(([c, n]) => `${c} ${n}`).join('、'))}"><span class="text-accent">展开其余 ${hiddenItems.length} 类</span>${showCounts ? `<span class="caption-5 tabular">${otherTotal.toLocaleString('zh-CN')}</span>` : ''}</button>` : ''}
    ${expanded ? `<button type="button" class="hb-cat-item" data-hb-cat-collapse="1"><span class="muted">收起分类</span></button>` : ''}
  `;
}
function bindDebouncedInput(inputEl, delay, onInput) {
  if (!inputEl) return;
  let timer = 0;
  inputEl.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => { if (inputEl.isConnected) onInput(inputEl.value); }, delay);
  });
}
export function renderHandbookPage(host, routeParams = {}) {
  let subTab = routeParams.subTab || 'answers'; // 'answers' | 'catalog' | 'tools'
  let searchQ = routeParams.q || '';
  let activeCategory = routeParams.category || 'ALL';
  let pageSize = 18;
  let catExpanded = false;
  let activeToolTrack = 'all';
  const getHeaderMetaText = () => {
    const m = getMetrics();
    return {
      schoolStr: appState.school || (m.totalSchools ? `全国 ${m.totalSchools} 所高校` : '全部高校'),
      topicStr: m.totalTopics ? `收录 ${fmtCount(m.totalTopics)} 个常见校园议题` : '正在同步议题目录',
      toolCount: AI_TOOL_COUNT
    };
  };
  const openSim = async (scenario = 'transfer') => {
    try {
      const { openPolicySimulatorDialog } = await import('../components/policy-simulator.js');
      if (disposed || !host.isConnected) return;
      openPolicySimulatorDialog({ initialSchool: appState.school || '湖南文理学院', initialScenario: scenario });
    } catch { showToast('资格沙盘模块加载失败，请检查网络后重试', 'error'); }
  };
  const initMeta = getHeaderMetaText();
  host.innerHTML = `
    <div class="wc-page page-enter page-shell-pad"><div class="wc-container stack-lg">${renderPageHeaderHtml({ kicker: '高校政策手册与学习工具', title: `政策手册与 ${initMeta.toolCount} 个 AI 工具`, subtitleHtml: `<p class="body-6 muted mt-xs">当前范围：<strong id="hbSchoolLabel" class="text-primary">${esc(initMeta.schoolStr)}</strong> · <span id="hbTopicMeta">${esc(initMeta.topicStr)}</span></p><p class="caption-5 mt-xs">口径说明：<strong>来源等级</strong>（来源 A/B/C/D）按出处类型划分，<strong>可信度分</strong>按官网权威度与时效综合计算，两者不是同一维度。</p>`, actionsHtml: `<button type="button" class="btn ghost sm" id="hbSwitchSchoolBtn">${iconSvg('map-pin', 'sm')} 切换学校</button> <button type="button" class="btn ghost sm" id="hbOpenGradAuditBtn">${iconSvg('graduation-cap', 'sm')} 毕业保研预警</button> <button type="button" class="btn ghost sm" id="hbOpenAidBtn">${iconSvg('trophy', 'sm')} 奖助测算</button> <button type="button" class="btn ghost sm" id="hbOpenAppealBtn">${iconSvg('shield-check', 'sm')} 维权申诉</button> <button type="button" class="btn ghost sm" id="hbOpenSimBtn">${iconSvg('sliders', 'sm')} 资格沙盘</button> <button type="button" class="btn ghost sm" id="hbOpenNoticeBtn">${iconSvg('bell', 'sm')} 核验校园通知</button> <button type="button" class="btn primary sm" id="hbExportPdfBtn">${iconSvg('file-pdf', 'sm')} 导出新生入学包 PDF</button>` })}
        <div id="hbPdfProgress" class="pdf-progress" hidden role="status" aria-live="polite"><div class="pdf-progress-head"><span id="hbPdfProgressText">正在生成新生入学包 PDF…</span> <span id="hbPdfProgressPct" class="mono">0%</span> </div><div class="pdf-progress-track"><div class="pdf-progress-fill" id="hbPdfProgressFill"></div></div></div>
        <div class="seg" id="hbTabSeg" role="tablist" aria-label="手册与工具切换"><button type="button" class="${subTab === 'answers' ? 'on' : ''}" data-hb-tab="answers" role="tab" aria-selected="${subTab === 'answers' ? 'true' : 'false'}">全部公开规定</button> <button type="button" class="${subTab === 'catalog' ? 'on' : ''}" data-hb-tab="catalog" role="tab" aria-selected="${subTab === 'catalog' ? 'true' : 'false'}">247 条通用目录</button>
          <button type="button" class="${subTab === 'tools' ? 'on' : ''}" data-hb-tab="tools" role="tab" aria-selected="${subTab === 'tools' ? 'true' : 'false'}">${initMeta.toolCount} 个 AI 工具</button> </div><div id="hbContentSlot"></div></div></div>
  `;
  const contentSlot = host.querySelector('#hbContentSlot');
  const schoolLabel = host.querySelector('#hbSchoolLabel');
  const topicMetaEl = host.querySelector('#hbTopicMeta');
  const tabSeg = host.querySelector('#hbTabSeg');
  const syncHeaderMeta = () => {
    const info = getHeaderMetaText();
    if (schoolLabel) schoolLabel.textContent = info.schoolStr;
    if (topicMetaEl) topicMetaEl.textContent = info.topicStr;
  };
  const renderAnswersTab = async () => {
    contentSlot.innerHTML = `
      <div class="handbook-shell"><aside class="handbook-sidebar" aria-label="按分类浏览"><div class="caption-5 hb-sidebar-title">分类目录</div><nav class="hb-cat-list" id="hbCatRow"></nav></aside><div class="stack-md min-w-0"><div class="wc-card stack-sm"><div class="row-wrap">
              <input type="search" id="hbSearchInput" class="field flex-1" style="min-width:200px;" value="${esc(searchQ)}" placeholder="搜关键词、标题或学校，例如：补考、转专业、宿舍、清华大学"><button type="button" class="btn ghost sm" id="hbResetBtn">重置</button> </div><div id="hbNlFilterSlot"></div></div><div class="row-between hb-result-bar"><div class="caption-4" id="hbResultCount">正在读取公开规定…</div><div class="row-sm shrink-0"><button type="button" class="btn ghost sm" id="hbCopyVisibleBtn" hidden>${iconSvg('copy', 'xs')} 复制 .md</button><button type="button" class="btn ghost sm" id="hbExportVisibleBtn" hidden>${iconSvg('download', 'xs')} 导出 .md</button><button type="button" class="btn ghost sm" id="hbPrintVisibleBtn" hidden>${iconSvg('file-text', 'xs')} 打印本页条文</button></div></div>
          <div id="hbListSlot"></div><div class="row" style="justify-content:center;" id="hbMoreWrap"></div></div></div>
    `;
    const inputEl = contentSlot.querySelector('#hbSearchInput');
    const listSlot = contentSlot.querySelector('#hbListSlot');
    const countEl = contentSlot.querySelector('#hbResultCount');
    const copyVisibleBtn = contentSlot.querySelector('#hbCopyVisibleBtn');
    const exportVisibleBtn = contentSlot.querySelector('#hbExportVisibleBtn');
    const printVisibleBtn = contentSlot.querySelector('#hbPrintVisibleBtn');
    const catRow = contentSlot.querySelector('#hbCatRow');
    const moreWrap = contentSlot.querySelector('#hbMoreWrap');
    let latestSliceRows = [];
    const syncHbHash = () => syncRouteHash({ view: 'handbook', subTab, category: activeCategory !== 'ALL' ? activeCategory : '', q: searchQ });
    const categoryNosFor = (category) => getSeedRows().reduce((acc, _s, idx) => (getCategoryByNo(idx + 1) === category ? (acc.push(idx + 1), acc) : acc), []);
    const resetAllFilters = () => {
      searchQ = '';
      activeCategory = 'ALL';
      inputEl.value = '';
      pageSize = 18;
      Object.keys(appState.filters).forEach(k => { appState.filters[k] = false; });
      syncHbHash();
      bus.emit('filters:change', { ...appState.filters });
      refreshList();
    };
    let serverRows = [];
    let renderSeq = 0;
    const refreshList = async (append = false) => {
      if (disposed || !listSlot.isConnected) return;
      const seq = ++renderSeq;
      const filters = appState.filters || {};
      const needsFullLoad = Boolean(filters.officialOnly || filters.crossVerifiedOnly);
      const catNos = activeCategory === 'ALL' ? null : categoryNosFor(activeCategory);
      let serverPaged = false;
      let rows = [];
      let total = 0;
      clearTimeout(activeLoadingTimer);
      if (!append) {
        const prevGrid = listSlot.querySelector('.handbook-grid');
        if (prevGrid) prevGrid.style.opacity = '0.55';
        else if (listSlot.querySelector('.wc-empty')) listSlot.innerHTML = '';
        if (!listSlot.querySelector('.ev-card')) {
          countEl.textContent = '正在更新筛选结果…';
          catRow.querySelectorAll('.hb-cat-item .tabular').forEach(el => { el.textContent = '…'; });
          activeLoadingTimer = setTimeout(() => {
            if (!disposed && seq === renderSeq && listSlot.isConnected && !listSlot.querySelector('.ev-card')) listSlot.innerHTML = renderSkeletonCards(4);
          }, 150);
        }
      }
      if (!needsFullLoad) {
        const page = await fetchHandbookPage({
          school: appState.school,
          keyword: searchQ,
          categoryNos: catNos,
          gradeAB: Boolean(filters.gradeABOnly),
          hasLink: Boolean(filters.hasLinkOnly),
          semesterOnly: Boolean(filters.semesterOnly),
          offset: append ? serverRows.length : 0,
          limit: 18
        });
        if (!page.error) { rows = append ? [...serverRows, ...page.rows] : page.rows; total = page.total; serverPaged = true; }
      }
      if (!serverPaged) {
        serverRows = [];
        rows = searchQ.trim()
          ? await searchHandbookAnswers(searchQ, { school: appState.school, filters, limit: 200 })
          : applyNaturalFilters(await getActiveAnswers(appState.school), filters);
        if (activeCategory !== 'ALL') rows = rows.filter(r => (String(r.category || '').trim() || '未分类') === activeCategory);
        total = rows.length;
      }
      if (disposed || seq !== renderSeq || !listSlot.isConnected) return;
      clearTimeout(activeLoadingTimer);
      listSlot.style.opacity = '';
      if (serverPaged) serverRows = rows;
      const exactCounts = serverPaged && !searchQ.trim()
        && !filters.officialOnly && !filters.crossVerifiedOnly
        && !filters.gradeABOnly && !filters.hasLinkOnly && !filters.semesterOnly;
      let catCounts = new Map();
      let allCatTotal = total;
      if (exactCounts) {
        const counts = await fetchCategoryCounts(appState.school);
        if (counts && counts.size) {
          let sum = 0;
          counts.forEach((n, no) => {
            const cat = getCategoryByNo(no);
            catCounts.set(cat, (catCounts.get(cat) || 0) + n);
            sum += n;
          });
          if (sum > 0) allCatTotal = sum;
        }
      }
      if (!catCounts.size) catCounts = new Map(summarizeHandbookCategories(rows));
      if (disposed || seq !== renderSeq || !listSlot.isConnected) return;
      const catPool = serverPaged ? Array.from(new Set(getSeedRows().map((_s, idx) => getCategoryByNo(idx + 1)))) : Array.from(catCounts.keys());
      const sortedCats = catPool.map(c => [c, catCounts.get(c) || 0]).sort((a, b) => b[1] - a[1]);
      if (exactCounts && activeCategory !== 'ALL' && !catCounts.has(activeCategory)) {
        activeCategory = 'ALL';
        syncHbHash();
        return refreshList();
      }
      catRow.innerHTML = renderCatButtonsHtml({
        active: activeCategory,
        total: exactCounts ? allCatTotal : total,
        items: catExpanded ? sortedCats : sortedCats.slice(0, 10),
        hiddenItems: catExpanded ? [] : sortedCats.slice(10),
        expanded: catExpanded && sortedCats.length > 10,
        attr: 'data-hb-cat',
        showCounts: exactCounts || !serverPaged
      });
      catRow.querySelectorAll('[data-hb-cat]').forEach(btn => btn.addEventListener('click', () => { activeCategory = btn.getAttribute('data-hb-cat'); pageSize = 18; syncHbHash(); refreshList(); }));
      catRow.querySelector('[data-hb-cat-expand]')?.addEventListener('click', () => { catExpanded = true; refreshList(); });
      catRow.querySelector('[data-hb-cat-collapse]')?.addEventListener('click', () => { catExpanded = false; refreshList(); });
      const visible = serverPaged ? rows : (activeCategory === 'ALL' ? rows : rows.filter(r => (String(r.category || '').trim() || '未分类') === activeCategory));
      const filterHint = filters.semesterOnly ? ` · 已筛选：只看本学期（来源日期 ≥ ${currentSemesterStart()}）` : '';
      countEl.innerHTML = serverPaged
        ? `找到 <strong class="tabular">${total.toLocaleString('zh-CN')}</strong> 条公开规定（已加载 <span class="tabular">${rows.length}</span> 条）${filterHint}`
        : `找到 <strong class="tabular">${visible.length.toLocaleString('zh-CN')}</strong> 条公开规定（当前展示前 <span class="tabular">${Math.min(pageSize, visible.length)}</span> 条）${filterHint}`;
      if (!visible.length) {
        latestSliceRows = [];
        if (copyVisibleBtn) copyVisibleBtn.hidden = true;
        if (exportVisibleBtn) exportVisibleBtn.hidden = true;
        if (printVisibleBtn) printVisibleBtn.hidden = true;
        if (appState.dbStatus === 'offline') {
          const generic = getLocalGenericCatalog().slice(0, 12);
          listSlot.innerHTML = `
            <div class="offline-banner"><div><strong class="title-4 text-danger">当前离线（不编造单校规定）</strong> <p class="caption-4 mt-xs">以下仅展示内置的 ${getMetrics().catalogTopics} 篇通用参考目录；联网后点击重试即可恢复各校官网规定。</p></div><button type="button" class="btn primary sm" id="hbRetryCloudBtn">重新连接</button> </div><div class="handbook-grid mt-md">
              ${generic.map(g => `<article class="ev-card"><div class="meta-line"><span class="badge">通用参考</span> <span>非单校官网</span> </div><h3 class="ev-card-title title-2">${esc(g.title)}</h3><p class="ev-card-body">${esc(g.answer.slice(0, 160))}…</p><p class="ev-card-caveat">${esc(g.caveat)}</p></article>`).join('')}
            </div>
          `;
          listSlot.querySelector('#hbRetryCloudBtn')?.addEventListener('click', async () => { await loadAllHandbookAnswers(true); if (disposed || !listSlot.isConnected) return; refreshList(); });
        } else {
          listSlot.innerHTML = renderEmptyState({ icon: 'book-open', title: '没有匹配的政策条目', desc: '放宽筛选条件，或切回「全部高校」查看更多学校的公开规定。', actionLabel: '重置筛选', actionId: 'hbEmptyResetBtn' });
          listSlot.querySelector('#hbEmptyResetBtn')?.addEventListener('click', resetAllFilters);
        }
        moreWrap.innerHTML = '';
        return;
      }
      const slice = serverPaged ? rows : visible.slice(0, pageSize);
      latestSliceRows = slice;
      if (copyVisibleBtn) copyVisibleBtn.hidden = !slice.length;
      if (exportVisibleBtn) exportVisibleBtn.hidden = !slice.length;
      if (printVisibleBtn) printVisibleBtn.hidden = !slice.length;
      listSlot.innerHTML = `<div class="handbook-grid">${slice.map(r => renderEvidenceCardHtml(r, { compact: true })).join('')}</div>`;
      wireEvidenceCards(listSlot, slice);
      staggerCards(listSlot, '.ev-card');
      const remaining = serverPaged ? Math.max(0, total - rows.length) : Math.max(0, visible.length - pageSize);
      if (remaining > 0) {
        moreWrap.innerHTML = `<button type="button" class="btn ghost sm" id="hbLoadMoreBtn">再加载 18 条（还剩 ${remaining.toLocaleString('zh-CN')} 条）</button>`;
        moreWrap.querySelector('#hbLoadMoreBtn')?.addEventListener('click', () => {
          if (serverPaged) refreshList(true);
          else { pageSize += 18; refreshList(); }
        });
      } else { moreWrap.innerHTML = ''; }
    };
    copyVisibleBtn?.addEventListener('click', () => {
      if (!latestSliceRows.length) return;
      const md = formatHandbookSliceMarkdown(latestSliceRows, { school: appState.school || '全国高校', query: searchQ, category: activeCategory });
      copyTextWithToast(md, `已复制 ${latestSliceRows.length} 条政策 Markdown 摘要`);
    });
    exportVisibleBtn?.addEventListener('click', () => {
      if (!latestSliceRows.length) return;
      const scope = maskSensitiveInput(appState.school || '全国高校');
      const safeQ = maskSensitiveInput(searchQ || '');
      const md = formatHandbookSliceMarkdown(latestSliceRows, { school: scope, query: searchQ, category: activeCategory });
      const fname = `${sanitizeFilename(`政策手册-${scope}-${safeQ || activeCategory || '全部'}`, '政策手册导出')}.md`;
      if (downloadBlobFile(fname, md, 'text/markdown;charset=utf-8')) {
        showToast(`已导出 ${latestSliceRows.length} 条规定至 ${fname}`, 'success');
      }
    });
    printVisibleBtn?.addEventListener('click', async () => {
      if (!latestSliceRows.length) return;
      const scope = maskSensitiveInput(appState.school || '全国高校');
      const safeQ = maskSensitiveInput(searchQ || '');
      const html = formatHandbookSlicePrintHtml(latestSliceRows, { school: scope, query: searchQ, category: activeCategory });
      const title = sanitizeFilename(`政策手册-${scope}-${safeQ || activeCategory || '全部'}`, '政策手册摘录');
      if (await tryNativePrintHtml(html, title)) {
        showToast('已调用系统打印本页政策摘录', 'success', 2500);
        return;
      }
      if (disposed || !host.isConnected) return;
      try {
        const blobUrl = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
        const win = window.open(blobUrl, '_blank', 'noopener,noreferrer');
        setTimeout(() => { try { URL.revokeObjectURL(blobUrl); } catch {} }, 60000);
        if (win) {
          showToast('已在新窗口打开 A4 政策摘录，按 Ctrl+P / Cmd+P 即可打印', 'success', 3600);
          return;
        }
      } catch {}
      if (downloadBlobFile(`${title}.html`, html, 'text/html;charset=utf-8')) {
        showToast('浏览器拦截了弹窗，已改为下载可打印的 A4 政策摘录 HTML', 'info', 3600);
      }
    });
    renderNLFilterBar(contentSlot.querySelector('#hbNlFilterSlot'), () => {
      try { if (!window.location.hash.startsWith('#handbook')) history.replaceState(null, '', '#handbook'); } catch {}
      pageSize = 18;
      syncHbHash();
      refreshList();
    });
    bindDebouncedInput(inputEl, 180, (val) => { searchQ = val; pageSize = 18; syncHbHash(); refreshList(); });
    contentSlot.querySelector('#hbResetBtn').addEventListener('click', resetAllFilters);
    await refreshList();
  };
  const renderCatalogTab = () => {
    let catalogQ = '';
    let catalogCat = 'ALL';
    let catalogLimit = 24;
    const all = getLocalGenericCatalog();
    const sortedCats = summarizeHandbookCategories(all);
    contentSlot.innerHTML = `
      <div class="handbook-shell"><aside class="handbook-sidebar" aria-label="通用目录分类"><div class="caption-5 hb-sidebar-title">目录分类</div><nav class="hb-cat-list" id="hbCatSidebarSlot"></nav></aside><div class="stack-md min-w-0"><div class="wc-card stack-xs"><input type="search" id="hbCatSearch" class="field" value="${esc(catalogQ)}" placeholder="搜索 247 条通用目录，例如：报到、补考、医保、社团"><p class="caption-5">以下 ${all.length} 条为通用指引目录，<strong>不是任何一所学校的官方规定</strong>；点击「查各校原文」即可检索对应高校官网条款。</p></div>
          <div class="caption-4" id="hbCatMetaSlot"></div><div id="hbCatListSlot" class="stack-md"></div></div></div>
    `;
    const sidebarSlot = contentSlot.querySelector('#hbCatSidebarSlot');
    const metaSlot = contentSlot.querySelector('#hbCatMetaSlot');
    const listSlot = contentSlot.querySelector('#hbCatListSlot');
    const render = () => {
      const kw = catalogQ.trim().toLowerCase();
      const filtered = all.filter(r => (catalogCat === 'ALL' || r.category === catalogCat) && (!kw || `${r.title} ${r.answer}`.toLowerCase().includes(kw)));
      const shown = filtered.slice(0, catalogLimit);
      if (sidebarSlot) {
        sidebarSlot.innerHTML = renderCatButtonsHtml({ active: catalogCat, total: all.length, items: sortedCats, attr: 'data-cat-cat' });
        sidebarSlot.querySelectorAll('[data-cat-cat]').forEach(btn => btn.addEventListener('click', () => { catalogCat = btn.getAttribute('data-cat-cat'); catalogLimit = 24; render(); }));
      }
      if (metaSlot) metaSlot.innerHTML = `命中 <strong class="tabular">${filtered.length}</strong> 条`;
      if (!listSlot) return;
      listSlot.innerHTML = `
        <div class="handbook-grid">
          ${shown.map((r, idx) => `
            <article class="ev-card"><div class="meta-line"><span class="badge">通用目录</span> <span>${esc(r.category)}</span> </div><h3 class="ev-card-title title-2">${esc(r.title)}</h3><p class="ev-card-body">${esc(String(r.answer || '').slice(0, 160))}…</p><div class="row-wrap pt-sm border-t">
                <button type="button" class="btn ghost sm" data-cat-ask="${idx}">${iconSvg('search', 'sm')} 查各校官网原文</button>
                ${SIM_CATALOG_RE.test(r.title) ? `<button type="button" class="btn ghost sm" data-cat-sim="${idx}">${iconSvg('sliders', 'sm')} 沙盘推演</button>` : ''}
              </div></article>
          `).join('') || `<p class="body-6 muted">没有匹配的目录条目，换个关键词试试。</p>`}
        </div>
        ${filtered.length > catalogLimit ? `<div class="row" style="justify-content:center;"><button type="button" class="btn ghost sm" id="hbCatMoreBtn">再加载 24 条（还剩 ${filtered.length - catalogLimit} 条）</button></div>` : ''}
      `;
      listSlot.querySelector('#hbCatMoreBtn')?.addEventListener('click', () => { catalogLimit += 24; render(); });
      listSlot.querySelectorAll('[data-cat-ask]').forEach(btn => btn.addEventListener('click', () => {
        const item = shown[Number(btn.getAttribute('data-cat-ask'))];
        if (item) bus.emit('navigate', { view: 'ask', q: item.title });
      }));
      listSlot.querySelectorAll('[data-cat-sim]').forEach(btn => btn.addEventListener('click', () => {
        const item = shown[Number(btn.getAttribute('data-cat-sim'))];
        if (item) openSim(inferSimulatorScenario(item.title));
      }));
    };
    bindDebouncedInput(contentSlot.querySelector('#hbCatSearch'), 160, (val) => {
      catalogQ = val;
      catalogLimit = 24;
      render();
    });
    render();
  };
  const renderToolsTab = async () => {
    try {
      const { renderHandbookToolsTab } = await import('../components/handbook-ai-tools.js');
      if (subTab !== 'tools' || !contentSlot.isConnected) return;
      renderHandbookToolsTab(contentSlot, { activeTrack: activeToolTrack, stream: true, onTrackChange: (t) => { activeToolTrack = t; } });
    } catch {
      if (subTab === 'tools' && contentSlot.isConnected) {
        contentSlot.innerHTML = `<div class="surface-paper caption-4" style="padding:20px;">AI 工具模块加载失败（可能处于离线状态），请检查网络后重新切换。</div>`;
      }
    }
  };
  const renderActive = () => {
    syncHeaderMeta();
    host.querySelectorAll('[data-hb-tab]').forEach(b => {
      const on = b.getAttribute('data-hb-tab') === subTab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    requestAnimationFrame(() => syncSegmentedIndicator(tabSeg));
    syncRouteHash({ view: 'handbook', subTab, category: activeCategory !== 'ALL' ? activeCategory : '', q: searchQ });
    if (subTab === 'tools') renderToolsTab();
    else if (subTab === 'catalog') renderCatalogTab();
    else renderAnswersTab();
  };
  host.querySelectorAll('[data-hb-tab]').forEach(btn => btn.addEventListener('click', () => { subTab = btn.getAttribute('data-hb-tab'); scrollToTopInstant(); renderActive(); }));
  host.querySelector('#hbSwitchSchoolBtn').addEventListener('click', () => openSchoolSwitcherDialog(() => renderActive()));
  host.querySelector('#hbOpenGradAuditBtn')?.addEventListener('click', async () => {
    try {
      const { openGraduationAuditDialog } = await import('../components/graduation-audit-modal.js');
      if (disposed || !host.isConnected) return;
      openGraduationAuditDialog({ initialSchool: appState.school || '' });
    } catch { showToast('毕业预警模块加载失败，请检查网络后重试', 'error'); }
  });
  host.querySelector('#hbOpenAidBtn')?.addEventListener('click', async () => {
    try {
      const { openScholarshipAidDialog } = await import('../components/scholarship-aid-modal.js');
      if (disposed || !host.isConnected) return;
      openScholarshipAidDialog({ initialSchool: appState.school || '' });
    } catch { showToast('奖助测算模块加载失败，请检查网络后重试', 'error'); }
  });
  host.querySelector('#hbOpenAppealBtn')?.addEventListener('click', async () => {
    try {
      const { openCampusAppealDialog } = await import('../components/campus-appeal-modal.js');
      if (disposed || !host.isConnected) return;
      openCampusAppealDialog({ initialSchool: appState.school || '' });
    } catch { showToast('维权申诉模块加载失败，请检查网络后重试', 'error'); }
  });
  host.querySelector('#hbOpenSimBtn')?.addEventListener('click', () => openSim('transfer'));
  host.querySelector('#hbOpenNoticeBtn')?.addEventListener('click', async () => {
    try {
      const { openNoticeAuditorDialog } = await import('../components/notice-auditor.js');
      if (disposed || !host.isConnected) return;
      openNoticeAuditorDialog({ initialSchool: appState.school || '湖南文理学院' });
    } catch { showToast('群通知核验模块加载失败，请检查网络后重试', 'error'); }
  });
  const exportBtn = host.querySelector('#hbExportPdfBtn');
  const pdfProgress = host.querySelector('#hbPdfProgress');
  const pdfProgressText = host.querySelector('#hbPdfProgressText');
  const pdfProgressPct = host.querySelector('#hbPdfProgressPct');
  const pdfProgressFill = host.querySelector('#hbPdfProgressFill');
  let pdfExporting = false;
  let disposed = false;
  let activeLoadingTimer = 0;
  let pdfHideTimer = 0;
  const setPdfProgress = (percent, label) => {
    if (!pdfProgress) return;
    pdfProgress.hidden = false;
    const p = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
    if (pdfProgressText) pdfProgressText.textContent = label || '正在生成新生入学包 PDF…';
    if (pdfProgressPct) pdfProgressPct.textContent = `${p}%`;
    if (pdfProgressFill) pdfProgressFill.style.width = `${p}%`;
  };
  exportBtn?.addEventListener('click', async () => {
    if (pdfExporting) return;
    const doExport = async (sch) => {
      if (pdfExporting) return;
      pdfExporting = true;
      exportBtn.disabled = true;
      setPdfProgress(4, `正在准备「${sch}」新生入学包 PDF…`);
      try {
        const { exportFreshmanPackPdf } = await import('../lib/pdf-export.js');
        if (disposed || !host.isConnected) return;
        const res = await exportFreshmanPackPdf(sch, { onProgress: ({ percent, label }) => { if (!disposed && host.isConnected) setPdfProgress(percent, label); } });
        if (disposed || !host.isConnected) return;
        setPdfProgress(100, '已触发下载，请查看浏览器下载列表');
        showToast(`已导出 ${res.filename}（${res.summaryText}，共 ${res.pages} 页）`, 'success', 5000);
        clearTimeout(pdfHideTimer);
        pdfHideTimer = setTimeout(() => { if (!disposed && pdfProgress) pdfProgress.hidden = true; }, 2600);
      } catch (err) {
        if (!disposed && pdfProgress) pdfProgress.hidden = true;
        showToast(err.message || '导出失败', 'error');
      } finally { pdfExporting = false; if (exportBtn) exportBtn.disabled = false; }
    };
    if (appState.school) doExport(appState.school);
    else openSchoolSwitcherDialog((picked) => doExport(picked || '清华大学'));
  });
  const offSchool = bus.on('school:change', renderActive);
  const offQuick = bus.on('stats:quick', syncHeaderMeta);
  const offReady = bus.on('db:ready', syncHeaderMeta);
  renderActive();
  return () => {
    disposed = true;
    clearTimeout(activeLoadingTimer);
    clearTimeout(pdfHideTimer);
    offSchool();
    offQuick();
    offReady();
  };
}
