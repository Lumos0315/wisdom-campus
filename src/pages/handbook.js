import { renderEvidenceCardHtml, wireEvidenceCards } from '../components/evidence-card.js';
import { renderEmptyState, renderSkeletonCards, showToast } from '../components/feedback.js';
import { renderNLFilterBar } from '../components/nl-filter.js';
import { openSchoolSwitcherDialog } from '../components/school-switcher.js';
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
const AI_TOOL_COUNT = 4;
const SIM_CATALOG_RE = /(转专业|四六级|四级|六级|缓考|补考|宿舍|吹风机|电器|奖学金|国奖|评优|保研|推免|体测|体育)/;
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
    timer = setTimeout(() => onInput(inputEl.value), delay);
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
    const { openPolicySimulatorDialog } = await import('../components/policy-simulator.js');
    openPolicySimulatorDialog({ initialSchool: appState.school || '湖南文理学院', initialScenario: scenario });
  };
  const initMeta = getHeaderMetaText();
  host.innerHTML = `
    <div class="wc-page page-enter page-shell-pad"><div class="wc-container stack-lg"><header class="row-end"><div><span class="editorial-kicker"><span class="editorial-kicker-dot"></span>高校政策手册与学习工具</span> <h1 class="heading-2 mt-xs">政策手册与 ${initMeta.toolCount} 个 AI 工具</h1><p class="body-6 muted mt-xs">
              当前范围：<strong id="hbSchoolLabel" class="text-primary">${esc(initMeta.schoolStr)}</strong> · <span id="hbTopicMeta">${esc(initMeta.topicStr)}</span> </p><p class="caption-5 mt-xs">
              口径说明：<strong>来源等级</strong>（来源 A/B/C/D）按出处类型划分，<strong>可信度分</strong>按官网权威度与时效综合计算，两者不是同一维度。
            </p></div><div class="row-wrap"><button type="button" class="btn ghost sm" id="hbSwitchSchoolBtn">${iconSvg('map-pin', 'sm')} 切换学校</button> <button type="button" class="btn ghost sm" id="hbOpenSimBtn">${iconSvg('sliders', 'sm')} 资格沙盘</button> <button type="button" class="btn ghost sm" id="hbOpenNoticeBtn">${iconSvg('bell', 'sm')} 核验校园通知</button> <button type="button" class="btn primary sm" id="hbExportPdfBtn">${iconSvg('file-pdf', 'sm')} 导出新生入学包 PDF</button> </div></header>
        <div id="hbPdfProgress" class="pdf-progress" hidden role="status" aria-live="polite"><div class="pdf-progress-head"><span id="hbPdfProgressText">正在生成新生入学包 PDF…</span> <span id="hbPdfProgressPct" class="mono">0%</span> </div><div class="pdf-progress-track"><div class="pdf-progress-fill" id="hbPdfProgressFill"></div></div></div>
        <div class="seg" id="hbTabSeg" role="tablist" aria-label="手册与工具切换"><button type="button" class="${subTab === 'answers' ? 'on' : ''}" data-hb-tab="answers" role="tab">全部公开规定</button> <button type="button" class="${subTab === 'catalog' ? 'on' : ''}" data-hb-tab="catalog" role="tab">247 条通用目录</button>
          <button type="button" class="${subTab === 'tools' ? 'on' : ''}" data-hb-tab="tools" role="tab">${initMeta.toolCount} 个 AI 工具</button> </div><div id="hbContentSlot"></div></div></div>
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
              <input type="search" id="hbSearchInput" class="field flex-1" style="min-width:200px;" value="${esc(searchQ)}" placeholder="搜关键词、标题或学校，例如：补考、转专业、宿舍、清华大学"><button type="button" class="btn ghost sm" id="hbResetBtn">重置</button> </div><div id="hbNlFilterSlot"></div></div><div class="row-between"><div class="caption-4" id="hbResultCount">正在读取公开规定…</div><button type="button" class="btn ghost sm shrink-0" id="hbExportVisibleBtn" hidden>${iconSvg('download', 'xs')} 导出当前结果 .md</button></div>
          <div id="hbListSlot"></div><div class="row" style="justify-content:center;" id="hbMoreWrap"></div></div></div>
    `;
    const inputEl = contentSlot.querySelector('#hbSearchInput');
    const listSlot = contentSlot.querySelector('#hbListSlot');
    const countEl = contentSlot.querySelector('#hbResultCount');
    const exportVisibleBtn = contentSlot.querySelector('#hbExportVisibleBtn');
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
    let loadingTimer = 0;
    const refreshList = async (append = false) => {
      const seq = ++renderSeq;
      const filters = appState.filters || {};
      const needsFullLoad = Boolean(filters.officialOnly || filters.crossVerifiedOnly);
      const catNos = activeCategory === 'ALL' ? null : categoryNosFor(activeCategory);
      let serverPaged = false;
      let rows = [];
      let total = 0;
      clearTimeout(loadingTimer);
      if (!append) {
        const prevGrid = listSlot.querySelector('.handbook-grid');
        if (prevGrid) prevGrid.style.opacity = '0.55';
        else if (listSlot.querySelector('.wc-empty')) listSlot.innerHTML = '';
        if (!listSlot.querySelector('.ev-card')) {
          countEl.textContent = '正在更新筛选结果…';
          catRow.querySelectorAll('.hb-cat-item .tabular').forEach(el => { el.textContent = '…'; });
          loadingTimer = setTimeout(() => {
            if (seq === renderSeq && !listSlot.querySelector('.ev-card')) listSlot.innerHTML = renderSkeletonCards(4);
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
      if (seq !== renderSeq) return;
      clearTimeout(loadingTimer);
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
      if (seq !== renderSeq) return;
      const catPool = serverPaged ? Array.from(new Set(getSeedRows().map((_s, idx) => getCategoryByNo(idx + 1)))) : Array.from(catCounts.keys());
      const sortedCats = catPool.map(c => [c, catCounts.get(c) || 0]).sort((a, b) => b[1] - a[1]);
      if (exactCounts && activeCategory !== 'ALL' && !catCounts.has(activeCategory)) activeCategory = 'ALL';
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
        if (exportVisibleBtn) exportVisibleBtn.hidden = true;
        if (appState.dbStatus === 'offline') {
          const generic = getLocalGenericCatalog().slice(0, 12);
          listSlot.innerHTML = `
            <div class="offline-banner"><div><strong class="title-4 text-danger">当前离线（不编造单校规定）</strong> <p class="caption-4 mt-xs">以下仅展示内置的 ${getMetrics().catalogTopics} 篇通用参考目录；联网后点击重试即可恢复各校官网规定。</p></div><button type="button" class="btn primary sm" id="hbRetryCloudBtn">重新连接</button> </div><div class="handbook-grid mt-md">
              ${generic.map(g => `<article class="ev-card"><div class="meta-line"><span class="badge">通用参考</span> <span>非单校官网</span> </div><h3 class="ev-card-title title-2">${esc(g.title)}</h3><p class="ev-card-body">${esc(g.answer.slice(0, 160))}…</p><p class="ev-card-caveat">${esc(g.caveat)}</p></article>`).join('')}
            </div>
          `;
          listSlot.querySelector('#hbRetryCloudBtn')?.addEventListener('click', async () => { await loadAllHandbookAnswers(true); refreshList(); });
        } else {
          listSlot.innerHTML = renderEmptyState({ icon: 'book-open', title: '没有匹配的政策条目', desc: '放宽筛选条件，或切回「全部高校」查看更多学校的公开规定。', actionLabel: '重置筛选', actionId: 'hbEmptyResetBtn' });
          listSlot.querySelector('#hbEmptyResetBtn')?.addEventListener('click', resetAllFilters);
        }
        moreWrap.innerHTML = '';
        return;
      }
      const slice = serverPaged ? rows : visible.slice(0, pageSize);
      latestSliceRows = slice;
      if (exportVisibleBtn) exportVisibleBtn.hidden = !slice.length;
      listSlot.innerHTML = `<div class="handbook-grid">${slice.map(r => renderEvidenceCardHtml(r, { compact: true })).join('')}</div>`;
      wireEvidenceCards(listSlot, slice);
      staggerCards(listSlot, '.ev-card');
      const remaining = serverPaged ? Math.max(0, total - rows.length) : Math.max(0, visible.length - pageSize);
      if (remaining > 0) {
        moreWrap.innerHTML = `<button type="button" class="btn ghost sm" id="hbLoadMoreBtn">再加载 18 条（还剩 ${remaining.toLocaleString('zh-CN')} 条）</button>`;
        moreWrap.querySelector('#hbLoadMoreBtn').addEventListener('click', () => {
          if (serverPaged) refreshList(true);
          else { pageSize += 18; refreshList(); }
        });
      } else { moreWrap.innerHTML = ''; }
    };
    exportVisibleBtn?.addEventListener('click', () => {
      if (!latestSliceRows.length) return;
      const scope = appState.school || '全国高校';
      const lines = [
        `# WisdomCampus 政策手册导出 · ${scope}`,
        `> 导出时间：${new Date().toISOString().slice(0, 10)} · 当前条目：${latestSliceRows.length} 条${searchQ ? ` · 关键词：${searchQ}` : ''}${activeCategory !== 'ALL' ? ` · 分类：${activeCategory}` : ''}`,
        ''
      ];
      latestSliceRows.forEach((r, idx) => {
        lines.push(`## ${idx + 1}. ${r.school || scope} · ${r.title || '公开规定'}`);
        if (r.source_date) lines.push(`- 核验日期：${r.source_date}`);
        if (r.source_url) lines.push(`- 官网原文：${r.source_url}`);
        lines.push('', String(r.answer || '').slice(0, 420) + (String(r.answer || '').length > 420 ? '…' : ''), '');
      });
      const fname = `${sanitizeFilename(`政策手册-${scope}-${searchQ || activeCategory || '全部'}`, '政策手册导出')}.md`;
      if (downloadBlobFile(fname, lines.join('\n'), 'text/markdown;charset=utf-8')) {
        showToast(`已导出 ${latestSliceRows.length} 条规定至 ${fname}`, 'success');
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
    const { renderHandbookToolsTab } = await import('../components/handbook-ai-tools.js');
    if (subTab !== 'tools' || !contentSlot.isConnected) return;
    renderHandbookToolsTab(contentSlot, { activeTrack: activeToolTrack, stream: true, onTrackChange: (t) => { activeToolTrack = t; } });
  };
  const renderActive = () => {
    syncHeaderMeta();
    host.querySelectorAll('[data-hb-tab]').forEach(b => b.classList.toggle('on', b.getAttribute('data-hb-tab') === subTab));
    requestAnimationFrame(() => syncSegmentedIndicator(tabSeg));
    syncRouteHash({ view: 'handbook', subTab, category: activeCategory !== 'ALL' ? activeCategory : '', q: searchQ });
    if (subTab === 'tools') renderToolsTab();
    else if (subTab === 'catalog') renderCatalogTab();
    else renderAnswersTab();
  };
  host.querySelectorAll('[data-hb-tab]').forEach(btn => btn.addEventListener('click', () => { subTab = btn.getAttribute('data-hb-tab'); scrollToTopInstant(); renderActive(); }));
  host.querySelector('#hbSwitchSchoolBtn').addEventListener('click', () => openSchoolSwitcherDialog(() => renderActive()));
  host.querySelector('#hbOpenSimBtn')?.addEventListener('click', () => openSim('transfer'));
  host.querySelector('#hbOpenNoticeBtn')?.addEventListener('click', async () => {
    const { openNoticeAuditorDialog } = await import('../components/notice-auditor.js');
    openNoticeAuditorDialog({ initialSchool: appState.school || '湖南文理学院' });
  });
  const exportBtn = host.querySelector('#hbExportPdfBtn');
  const pdfProgress = host.querySelector('#hbPdfProgress');
  const pdfProgressText = host.querySelector('#hbPdfProgressText');
  const pdfProgressPct = host.querySelector('#hbPdfProgressPct');
  const pdfProgressFill = host.querySelector('#hbPdfProgressFill');
  let pdfExporting = false;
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
        const res = await exportFreshmanPackPdf(sch, { onProgress: ({ percent, label }) => setPdfProgress(percent, label) });
        setPdfProgress(100, '已触发下载，请查看浏览器下载列表');
        showToast(`已导出 ${res.filename}（${res.summaryText}，共 ${res.pages} 页）`, 'success', 5000);
        setTimeout(() => { if (pdfProgress) pdfProgress.hidden = true; }, 2600);
      } catch (err) {
        if (pdfProgress) pdfProgress.hidden = true;
        showToast(err.message || '导出失败', 'error');
      } finally { pdfExporting = false; exportBtn.disabled = false; }
    };
    if (appState.school) doExport(appState.school);
    else openSchoolSwitcherDialog((picked) => doExport(picked || '清华大学'));
  });
  const offSchool = bus.on('school:change', renderActive);
  const offQuick = bus.on('stats:quick', syncHeaderMeta);
  const offReady = bus.on('db:ready', syncHeaderMeta);
  renderActive();
  return () => { offSchool(); offQuick(); offReady(); };
}
