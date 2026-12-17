/* ==========================================================================
   WisdomCampus · 「比学校」多校对比工作台 (discover.js)
   - 6 Tab 精简为 3 主视图：地图（含分布/历年变化/覆盖密度图层）· 逐条对比 · 学校列表
   - 兼容原有 timeline / heatmap / crowd 路由参数自动落位
   ========================================================================== */

import { mountConflictMap } from '../components/conflict-map.js';
import { mountHeatmap } from '../components/heatmap.js';
import { mountPolicyDiffStudio } from '../components/policy-diff.js';
import { mountSchoolScoreBoard } from '../components/school-score.js';
import { mountTimeline } from '../components/timeline.js';
import { REGION_GROUPS } from '../data/city-coords.js';
import { getMetrics } from '../data/metrics.js';
import { appState, bus, esc } from '../lib/bus.js';
import { iconSvg } from '../lib/icons.js';
import { scrollToTopInstant, syncSegmentedIndicator } from '../lib/master-ux.js';

const MAIN_TABS = [
  { id: 'map', label: '各校分布地图', icon: 'map' },
  { id: 'diff', label: '逐条对比', icon: 'layers' },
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
  const sf = appState.studioFilters;

  host.innerHTML = `
    <div class="wc-page page-enter page-shell-pad">
      <div class="wc-container stack-lg">
        <header class="row-end">
          <div>
            <span class="editorial-kicker"><span class="editorial-kicker-dot"></span>跨校规定对比</span>
            <h1 class="heading-2 mt-xs" id="discoverHeading" data-anchor>比比各校规定差在哪</h1>
            <p class="body-6 muted mt-xs" id="discoverSubMeta">
              覆盖 ${getMetrics().totalSchools || 365} 所高校的公开校规，在同一张地图或对照表里看清不同学校的要求。下方议题覆盖校数按当前议题单独计算，不等同于收录总校数。
            </p>
          </div>
          <div class="row-wrap">
            <button type="button" class="btn ghost sm" id="discGoHandbook">${iconSvg('book', 'sm')} 浏览政策手册</button>
            <button type="button" class="btn ghost sm" id="discGoForum">${iconSvg('chat', 'sm')} 去问学长</button>
          </div>
        </header>

        <!-- 简洁筛选行 -->
        <section class="studio-filter-strip" aria-label="按地区和条件筛选">
          <span class="caption-4 text-primary shrink-0">${iconSvg('sliders', 'sm')} 筛选</span>
          <select id="sfRegion" class="field filter-select" aria-label="按地区筛选">
            ${REGION_GROUPS.map(r => `<option value="${esc(r.id)}" ${sf.region === r.id ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}
          </select>
          <select id="sfGrade" class="field filter-select" aria-label="按来源可靠度筛选">
            <option value="ALL" ${sf.grade === 'ALL' ? 'selected' : ''}>全部来源</option>
            <option value="A" ${sf.grade === 'A' ? 'selected' : ''}>仅高可信官方</option>
            <option value="B" ${sf.grade === 'B' ? 'selected' : ''}>仅官方机构</option>
            <option value="C" ${sf.grade === 'C' ? 'selected' : ''}>仅参考经验</option>
          </select>
          <select id="sfYear" class="field filter-select" aria-label="按收录年份筛选">
            <option value="2019" ${sf.minYear <= 2019 ? 'selected' : ''}>全部年份</option>
            <option value="2023" ${sf.minYear === 2023 ? 'selected' : ''}>2023 年至今</option>
            <option value="2025" ${sf.minYear === 2025 ? 'selected' : ''}>2025–2026 近期</option>
          </select>
          <button type="button" class="wc-filter-chip" id="sfLinkToggle" aria-pressed="${sf.hasLinkOnly ? 'true' : 'false'}">
            ${iconSvg('link', 'sm')} 仅看带官网链接
          </button>
          <button type="button" class="btn quiet sm" id="sfResetBtn" style="margin-left:auto;">重置</button>
        </section>

        <!-- 精简 3 主 Tab + 地图图层切换 -->
        <div class="row-between">
          <div class="seg" id="discoverTabBar" role="tablist" aria-label="比学校视图切换">
            ${MAIN_TABS.map(t => `
              <button type="button" class="${activeTab === t.id ? 'on' : ''}" data-dtab="${t.id}" role="tab" aria-selected="${activeTab === t.id ? 'true' : 'false'}">
                <span class="row-sm">${iconSvg(t.icon, 'sm')}<span>${esc(t.label)}</span></span>
              </button>
            `).join('')}
          </div>

          <div class="row-sm" id="discoverLayerBar" ${activeTab === 'map' ? '' : 'hidden'}>
            <span class="caption-5">图层：</span>
            ${MAP_LAYERS.map(l => `
              <button type="button" class="wc-filter-chip" data-map-layer="${l.id}" aria-pressed="${mapLayer === l.id ? 'true' : 'false'}">${esc(l.label)}</button>
            `).join('')}
          </div>
        </div>

        <div id="discoverTabBody"></div>
      </div>
    </div>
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

  const renderTab = (tabId, extra = {}) => {
    if (typeof activeCleanup === 'function') {
      activeCleanup();
      activeCleanup = null;
    }
    activeTab = tabId;
    appState.discoverTab = tabId;

    host.querySelectorAll('[data-dtab]').forEach(btn => {
      const on = btn.getAttribute('data-dtab') === tabId;
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (layerBar) layerBar.hidden = tabId !== 'map';
    host.querySelectorAll('[data-map-layer]').forEach(btn => {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-map-layer') === mapLayer ? 'true' : 'false');
    });
    requestAnimationFrame(() => syncSegmentedIndicator(tabBar));
    scrollToTopInstant();

    bodyEl.innerHTML = '';
    if (tabId === 'map') {
      if (mapLayer === 'timeline') {
        mountTimeline(bodyEl, extra.questionNo || routeParams.questionNo || 44, extra.school || routeParams.school || '');
      } else if (mapLayer === 'heatmap') {
        activeCleanup = mountHeatmap(bodyEl);
      } else {
        activeCleanup = mountConflictMap(bodyEl, extra.query || routeParams.query || '44');
      }
    } else if (tabId === 'diff') {
      activeCleanup = mountPolicyDiffStudio(bodyEl, {
        questionNo: extra.questionNo || routeParams.questionNo || 44,
        schools: extra.schools || routeParams.schools
      });
    } else if (tabId === 'scores') {
      activeCleanup = mountSchoolScoreBoard(bodyEl);
    }
  };

  host.querySelectorAll('[data-dtab]').forEach(btn => {
    btn.addEventListener('click', () => renderTab(btn.getAttribute('data-dtab')));
  });
  host.querySelectorAll('[data-map-layer]').forEach(btn => {
    btn.addEventListener('click', () => {
      mapLayer = btn.getAttribute('data-map-layer');
      renderTab('map');
    });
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

  return () => {
    offQuickStats();
    if (typeof activeCleanup === 'function') activeCleanup();
  };
}
