import { showToast } from '../components/feedback.js';
import { renderPageHeaderHtml } from '../components/page-ui.js';
import { REGION_GROUPS } from '../data/city-coords.js';
import { getMetrics } from '../data/metrics.js';
import { appState, bus, esc } from '../lib/bus.js';
import { iconSvg } from '../lib/icons.js';
import { scrollToTopInstant, syncSegmentedIndicator } from '../lib/master-ux.js';
import { syncRouteHash } from '../lib/route-state.js';
const MAIN_TABS = [
  { id: 'map', label: '各校分布地图', icon: 'map' },
  { id: 'radar', label: '双校六维雷达', icon: 'sparkles' },
  { id: 'diff', label: '逐条对比', icon: 'layers' },
  { id: 'screener', label: '条件选校筛查', icon: 'sliders' },
  { id: 'scores', label: '学校列表', icon: 'table' }
];
const MAP_LAYERS = [
  { id: 'geo', label: '全国分布' },
  { id: 'timeline', label: '历年变化' },
  { id: 'heatmap', label: '覆盖密度' }
];
export function renderDiscoverPage(host, routeParams = {}) {
  let rawTab = routeParams.tab || appState.discoverTab || 'map';
  let mapLayer = 'geo';
  if (rawTab === 'timeline') { rawTab = 'map'; mapLayer = 'timeline'; }
  else if (rawTab === 'heatmap') { rawTab = 'map'; mapLayer = 'heatmap'; }
  else if (rawTab === 'crowd') {
    bus.emit('navigate', { view: 'forum', tab: 'ambassadors' });
    return () => {};
  }
  let activeTab = MAIN_TABS.some(t => t.id === rawTab) ? rawTab : 'map';
  let activeCleanup = null;
  let tabSeq = 0;
  const sf = appState.studioFilters;
  host.innerHTML = `
    <div class="wc-page page-enter page-shell-pad"><div class="wc-container stack-lg">${renderPageHeaderHtml({ kicker: '跨校规定对比', title: '比比各校规定差在哪', headingId: 'discoverHeading', subtitleHtml: `<p class="body-6 muted mt-xs" id="discoverSubMeta">覆盖 ${getMetrics().totalSchools || 365} 所高校的公开校规，在同一张地图或对照表里看清不同学校的要求。下方议题覆盖校数按当前议题单独计算，不等同于收录总校数。</p>`, actionsHtml: `<button type="button" class="btn primary sm" id="discGoPassportPk">${iconSvg('sparkles', 'sm')} 双校 8 维护照 PK</button> <button type="button" class="btn ghost sm" id="discOpenGradAuditBtn">${iconSvg('graduation-cap', 'sm')} 毕业保研预警</button> <button type="button" class="btn ghost sm" id="discOpenAidBtn">${iconSvg('trophy', 'sm')} 奖助测算</button> <button type="button" class="btn ghost sm" id="discOpenReportBtn">${iconSvg('file-text', 'sm')} 多校深度研报</button> <button type="button" class="btn ghost sm" id="discOpenCalendarBtn">${iconSvg('calendar', 'sm')} 学年日历</button> <button type="button" class="btn ghost sm" id="discGoHandbook">${iconSvg('book', 'sm')} 浏览政策手册</button> <button type="button" class="btn ghost sm" id="discGoForum">${iconSvg('chat', 'sm')} 去问学长</button>` })}<section class="studio-filter-strip" aria-label="按地区和条件筛选">
          <span class="caption-4 text-primary shrink-0">${iconSvg('sliders', 'sm')} 筛选</span> <select id="sfRegion" class="field filter-select" aria-label="按地区筛选">
            ${REGION_GROUPS.map(r => `<option value="${esc(r.id)}" ${sf.region === r.id ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}
          </select><select id="sfGrade" class="field filter-select" aria-label="按来源可靠度筛选"><option value="ALL" ${sf.grade === 'ALL' ? 'selected' : ''}>全部来源</option><option value="A" ${sf.grade === 'A' ? 'selected' : ''}>仅高可信官方</option><option value="B" ${sf.grade === 'B' ? 'selected' : ''}>仅官方机构</option>
            <option value="C" ${sf.grade === 'C' ? 'selected' : ''}>仅参考经验</option></select><select id="sfYear" class="field filter-select" aria-label="按收录年份筛选"><option value="2019" ${sf.minYear <= 2019 ? 'selected' : ''}>全部年份</option><option value="2023" ${sf.minYear === 2023 ? 'selected' : ''}>2023 年至今</option>
            <option value="2025" ${sf.minYear === 2025 ? 'selected' : ''}>2025–2026 近期</option></select><button type="button" class="wc-filter-chip" id="sfLinkToggle" aria-pressed="${sf.hasLinkOnly ? 'true' : 'false'}">
            ${iconSvg('link', 'sm')} 仅看带官网链接
          </button> <button type="button" class="btn quiet sm" id="sfResetBtn" style="margin-left:auto;">重置</button> </section><div class="row-between"><div class="seg" id="discoverTabBar" role="tablist" aria-label="比学校视图切换">
            ${MAIN_TABS.map(t => `
              <button type="button" class="${activeTab === t.id ? 'on' : ''}" data-dtab="${t.id}" role="tab" aria-selected="${activeTab === t.id ? 'true' : 'false'}"><span class="row-sm">${iconSvg(t.icon, 'sm')}<span>${esc(t.label)}</span></span> </button>
            `).join('')}
          </div><div class="row-sm" id="discoverLayerBar" ${activeTab === 'map' ? '' : 'hidden'}><span class="caption-5">图层：</span>
            ${MAP_LAYERS.map(l => `
              <button type="button" class="wc-filter-chip" data-map-layer="${l.id}" aria-pressed="${mapLayer === l.id ? 'true' : 'false'}">${esc(l.label)}</button>
            `).join('')}
          </div></div><div id="discoverTabBody"></div></div></div>
  `;
  const bodyEl = host.querySelector('#discoverTabBody');
  const tabBar = host.querySelector('#discoverTabBar');
  const layerBar = host.querySelector('#discoverLayerBar');
  const emitStudioChange = () => bus.emit('studio:filters', { ...appState.studioFilters });
  host.querySelector('#sfRegion')?.addEventListener('change', (e) => { appState.studioFilters.region = e.target.value; emitStudioChange(); });
  host.querySelector('#sfGrade')?.addEventListener('change', (e) => { appState.studioFilters.grade = e.target.value; emitStudioChange(); });
  host.querySelector('#sfYear')?.addEventListener('change', (e) => { appState.studioFilters.minYear = Number(e.target.value) || 2019; emitStudioChange(); });
  const linkBtn = host.querySelector('#sfLinkToggle');
  linkBtn?.addEventListener('click', () => {
    appState.studioFilters.hasLinkOnly = !appState.studioFilters.hasLinkOnly;
    linkBtn.setAttribute('aria-pressed', appState.studioFilters.hasLinkOnly ? 'true' : 'false');
    emitStudioChange();
  });
  host.querySelector('#sfResetBtn')?.addEventListener('click', () => {
    appState.studioFilters = { region: 'ALL', grade: 'ALL', minYear: 2019, hasLinkOnly: false };
    host.querySelector('#sfRegion').value = 'ALL';
    host.querySelector('#sfGrade').value = 'ALL';
    host.querySelector('#sfYear').value = '2019';
    linkBtn?.setAttribute('aria-pressed', 'false');
    emitStudioChange();
  });
  const renderTab = async (tabId, extra = {}) => {
    const seq = ++tabSeq;
    if (typeof activeCleanup === 'function') { activeCleanup(); activeCleanup = null; }
    activeTab = tabId;
    appState.discoverTab = tabId;
    host.querySelectorAll('[data-dtab]').forEach(btn => {
      const on = btn.getAttribute('data-dtab') === tabId;
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (layerBar) layerBar.hidden = tabId !== 'map';
    host.querySelectorAll('[data-map-layer]').forEach(btn => { btn.setAttribute('aria-pressed', btn.getAttribute('data-map-layer') === mapLayer ? 'true' : 'false'); });
    requestAnimationFrame(() => syncSegmentedIndicator(tabBar));
    syncRouteHash({
      view: 'discover',
      tab: tabId === 'map' && mapLayer !== 'geo' ? mapLayer : tabId,
      schoolA: extra.schoolA || (tabId === 'radar' ? routeParams.schoolA : ''),
      schoolB: extra.schoolB || (tabId === 'radar' ? routeParams.schoolB : ''),
      questionNo: tabId === 'diff' ? (extra.questionNo || routeParams.questionNo || 0) : 0,
      schools: tabId === 'diff' ? (extra.schools || routeParams.schools || []) : [],
      query: tabId === 'map' && mapLayer === 'geo' ? (extra.query || routeParams.query || '') : ''
    });
    scrollToTopInstant();
    bodyEl.innerHTML = `<div class="surface-paper caption-4" style="padding:20px;">正在加载视图模块…</div>`;
    let cleanup = null;
    try {
      if (tabId === 'map') {
        if (mapLayer === 'timeline') {
          const { mountTimeline } = await import('../components/timeline.js');
          if (seq !== tabSeq || !bodyEl.isConnected) return;
          cleanup = mountTimeline(bodyEl, extra.questionNo || routeParams.questionNo || 44, extra.school || routeParams.school || '');
        } else if (mapLayer === 'heatmap') {
          const { mountHeatmap } = await import('../components/heatmap.js');
          if (seq !== tabSeq || !bodyEl.isConnected) return;
          cleanup = mountHeatmap(bodyEl);
        } else {
          const { mountConflictMap } = await import('../components/conflict-map.js');
          if (seq !== tabSeq || !bodyEl.isConnected) return;
          cleanup = mountConflictMap(bodyEl, extra.query || routeParams.query || '44');
        }
      } else if (tabId === 'radar') {
        const { mountSchoolRadar } = await import('../components/school-radar.js');
        if (seq !== tabSeq || !bodyEl.isConnected) return;
        cleanup = mountSchoolRadar(bodyEl, { schoolA: extra.schoolA || routeParams.schoolA, schoolB: extra.schoolB || routeParams.schoolB });
      } else if (tabId === 'diff') {
        const { mountPolicyDiffStudio } = await import('../components/policy-diff.js');
        if (seq !== tabSeq || !bodyEl.isConnected) return;
        cleanup = mountPolicyDiffStudio(bodyEl, { questionNo: extra.questionNo || routeParams.questionNo || 44, schools: extra.schools || routeParams.schools });
      } else if (tabId === 'screener') {
        const { mountSchoolScreener } = await import('../components/school-screener.js');
        if (seq !== tabSeq || !bodyEl.isConnected) return;
        cleanup = mountSchoolScreener(bodyEl);
      } else if (tabId === 'scores') {
        const { mountSchoolScoreBoard } = await import('../components/school-score.js');
        if (seq !== tabSeq || !bodyEl.isConnected) return;
        cleanup = mountSchoolScoreBoard(bodyEl);
      }
    } catch {
      if (seq === tabSeq && bodyEl.isConnected) {
        bodyEl.innerHTML = `<div class="surface-paper caption-4" style="padding:20px;">视图模块加载失败（可能处于离线状态），请检查网络后重新切换标签。</div>`;
      }
      return;
    }
    if (seq === tabSeq) activeCleanup = cleanup;
    else if (typeof cleanup === 'function') cleanup();
  };
  host.querySelectorAll('[data-dtab]').forEach(btn => { btn.addEventListener('click', () => renderTab(btn.getAttribute('data-dtab'))); });
  host.querySelectorAll('[data-map-layer]').forEach(btn => {
    btn.addEventListener('click', () => { mapLayer = btn.getAttribute('data-map-layer'); renderTab('map'); });
  });
  host.querySelector('#discGoPassportPk')?.addEventListener('click', () => {
    bus.emit('navigate', { view: 'ask' });
    setTimeout(() => {
      bus.emit('passport:open-pk', { schoolA: appState.school || '清华大学', schoolB: appState.school === '清华大学' ? '北京大学' : '清华大学' });
      document.getElementById('campusPassportHost')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
  });
  host.querySelector('#discOpenReportBtn')?.addEventListener('click', async () => {
    try {
      const { openResearchReportDialog } = await import('../components/research-report-modal.js');
      if (!host.isConnected) return;
      openResearchReportDialog();
    } catch { showToast('多校研报模块加载失败，请检查网络后重试', 'error'); }
  });
  host.querySelector('#discOpenGradAuditBtn')?.addEventListener('click', async () => {
    try {
      const { openGraduationAuditDialog } = await import('../components/graduation-audit-modal.js');
      if (!host.isConnected) return;
      openGraduationAuditDialog({ initialSchool: appState.school || '' });
    } catch { showToast('毕业预警模块加载失败，请检查网络后重试', 'error'); }
  });
  host.querySelector('#discOpenAidBtn')?.addEventListener('click', async () => {
    try {
      const { openScholarshipAidDialog } = await import('../components/scholarship-aid-modal.js');
      if (!host.isConnected) return;
      openScholarshipAidDialog({ initialSchool: appState.school || '' });
    } catch { showToast('奖助测算模块加载失败，请检查网络后重试', 'error'); }
  });
  host.querySelector('#discOpenCalendarBtn')?.addEventListener('click', async () => {
    try {
      const { openPolicyCalendarDialog } = await import('../components/policy-calendar-modal.js');
      if (!host.isConnected) return;
      openPolicyCalendarDialog({ initialSchool: appState.school || '' });
    } catch { showToast('学年日历模块加载失败，请检查网络后重试', 'error'); }
  });
  host.querySelector('#discGoHandbook')?.addEventListener('click', () => bus.emit('navigate', { view: 'handbook' }));
  host.querySelector('#discGoForum')?.addEventListener('click', () => bus.emit('navigate', { view: 'forum' }));
  const offQuickStats = bus.on('stats:quick', () => {
    const sub = host.querySelector('#discoverSubMeta');
    const n = getMetrics().totalSchools;
    if (sub && n) {
      sub.textContent = `覆盖 ${n} 所高校的公开校规，在同一张地图或对照表里看清不同学校的要求。下方议题覆盖校数按当前议题单独计算，不等同于收录总校数。`;
    }
  });
  renderTab(activeTab, routeParams);
  return () => { tabSeq++; offQuickStats(); if (typeof activeCleanup === 'function') activeCleanup(); };
}
