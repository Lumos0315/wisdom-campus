import { getMetrics } from '../data/metrics.js';
import { CONFLICT_CLUSTER_COLORS, MAP_THEME_PALETTE } from '../data/map-palette.js';
import { inferSimulatorScenario } from '../lib/answer-helpers.js';
import { appState, bus, esc } from '../lib/bus.js';
import { getEchartsWithChinaMap } from '../lib/echarts-lite.js';
import { normalizeGrade } from '../lib/grading.js';
import { getConflictMapDataset, getTopicSchoolCounts, loadAllHandbookAnswers } from '../lib/handbook-db.js';
import { filterConflictPoints } from '../lib/handbook-search.js';
import { iconSvg } from '../lib/icons.js';
import { renderEvidenceCardHtml, wireEvidenceCards } from './evidence-card.js';
import { renderEmptyState, showToast } from './feedback.js';
import { openEvidenceInspector } from './inspector-opener.js';
import { renderTrafficLight } from './traffic-light.js';
const ensureEchartsWithMap = () => getEchartsWithChinaMap();
const PRESET_TOPICS = [
  { label: '四六级报名', query: '44' },
  { label: '夏令营申请', query: '74' },
  { label: '缓考申请', query: '42' },
  { label: '换宿舍', query: '125' },
  { label: '转专业门槛', query: '14' },
  { label: '快递与外卖柜', query: '236' },
  { label: '体育场馆预约', query: '238' }
];
export function mountConflictMap(container, initialQuery = '44') {
  if (!container) return () => {};
  let chart = null;
  let disposed = false;
  let pendingDraw = false;
  let pendingBaseDraw = false;
  let currentQuery = initialQuery || '44';
  let currentDataset = null;
  let selectedBucket = 'ALL';
  let anchorPoint = null;
  let comparePoint = null;
  container.innerHTML = `
    <div class="stack-md"><div class="wc-card stack-sm"><div class="row-between"><div><h2 class="heading-4" id="conflictMapHeading" data-anchor>各校规定对比地图</h2><p class="caption-3 mt-xs">选一个校园问题，点地图上的学校圆点，右侧直接看本校官网规定。</p></div><span class="caption-4 text-accent" id="cmapCountBadge">正在读取分布…</span> </div><form id="cmapSearchForm" class="row-wrap">
          <input type="search" id="cmapInput" class="field flex-1" style="min-width:220px;" value="${esc(currentQuery === '44' ? '四六级怎么准备和报名' : currentQuery)}" placeholder="输入问题关键词，例如：四六级、转专业、缓考、换宿舍"><button type="submit" class="btn primary">${iconSvg('search', 'sm')} 对比各校</button> </form><div class="row-wrap" id="cmapPresets">
          ${PRESET_TOPICS.map(p => `
            <button type="button" class="wc-filter-chip" data-preset-q="${esc(p.query)}" aria-pressed="${currentQuery === p.query ? 'true' : 'false'}">${esc(p.label)}</button>
          `).join('')}
        </div><div id="cmapCoverageNote" class="ev-card-caveat" hidden></div><div class="row-wrap"><input type="search" id="cmapFindSchoolInput" list="cmapSchoolDatalist" class="field" style="min-width:200px;flex:1;" placeholder="在地图上快速搜校定位（如：复旦大学）" aria-label="搜校定位"><datalist id="cmapSchoolDatalist"></datalist><button type="button" class="btn ghost sm" id="cmapResetViewBtn">${iconSvg('refresh', 'xs')} 复位视角</button></div><div class="map-stance-bar" id="cmapStanceBar" role="img" aria-label="各立场高校占比分布" hidden></div></div><div class="conflict-map-layout"><div class="stack-sm"><div class="map-canvas-box" id="cmapChartEl" role="img" aria-label="全国高校规定分布地图"></div><div class="map-legend-row" id="cmapLegendRow"></div></div><aside class="map-detail-pane" id="cmapDetailPane" aria-label="选中高校规定详情">
          <div class="stack-sm" aria-busy="true"><div class="skeleton" style="height:20px;width:52%;"></div><div class="skeleton" style="height:110px;width:100%;"></div><div class="skeleton" style="height:36px;width:70%;"></div></div></aside></div></div>
  `;
  const chartEl = container.querySelector('#cmapChartEl');
  const legendRow = container.querySelector('#cmapLegendRow');
  const detailPane = container.querySelector('#cmapDetailPane');
  const countBadge = container.querySelector('#cmapCountBadge');
  const inputEl = container.querySelector('#cmapInput');
  const noteEl = container.querySelector('#cmapCoverageNote');
  const getFilteredPoints = () => filterConflictPoints(currentDataset?.points, { bucket: selectedBucket, studioFilters: appState.studioFilters });
  const buildGeoOption = (theme) => ({
    map: 'wc_china_provinces', roam: true, layoutCenter: ['50%', '51%'], layoutSize: '95%',
    itemStyle: { areaColor: theme.regionArea, borderColor: theme.regionBorder, borderWidth: 0.9 },
    emphasis: { label: { show: true, color: theme.tooltipText, fontSize: 11 }, itemStyle: { areaColor: theme.regionHover, borderColor: theme.flightLine, borderWidth: 1.1 } }
  });
  const updateCountBadge = (pts) => {
    const cats = currentDataset?.categories || [];
    const totalAll = getMetrics().totalSchools || 0;
    countBadge.textContent = totalAll && totalAll !== pts.length
      ? `本议题 ${pts.length} 校（全国共 ${totalAll} 校）· ${cats.length} 类主要做法`
      : `已收录 ${pts.length} 所高校 · ${cats.length} 类主要做法`;
  };
  const drawBaseMapImmediately = async () => {
    if (disposed || !chartEl?.isConnected) return;
    if (chartEl.clientWidth === 0 || chartEl.clientHeight === 0) { pendingBaseDraw = true; return; }
    pendingBaseDraw = false;
    try {
      const echarts = await ensureEchartsWithMap();
      if (disposed || !chartEl?.isConnected) return;
      if (!chart) chart = echarts.init(chartEl);
      const theme = appState.theme === 'dark' ? MAP_THEME_PALETTE.dark : MAP_THEME_PALETTE.light;
      chart.setOption({ backgroundColor: 'transparent', geo: buildGeoOption(theme), series: [] });
    } catch {}
  };
  const renderDetail = (pt) => {
    if (!pt) {
      if (currentDataset?.offline) {
        detailPane.innerHTML = renderEmptyState({
          icon: 'warning',
          title: '当前处于离线状态',
          desc: '断网时不编造高校条款，恢复网络后点击重试即可查看各校分布。',
          actionLabel: '重新连接',
          actionId: 'cmapRetryBtn'
        });
        detailPane.querySelector('#cmapRetryBtn')?.addEventListener('click', async () => { await loadAllHandbookAnswers(true); loadTopic(currentQuery); });
        return;
      }
      detailPane.innerHTML = renderEmptyState({
        icon: 'map-pin',
        title: '当前筛选下没有匹配的学校',
        desc: currentDataset?.coverageNote || '放宽顶部筛选条件，或点上面的常见议题切换查看。'
      });
      return;
    }
    const row = pt.row;
    const peers = getFilteredPoints().slice(0, 12);
    const totalSchoolsAll = getMetrics().totalSchools || 0;
    const topicSchoolCount = getFilteredPoints().length;
    detailPane.innerHTML = `
      <div class="row-between"><span class="badge accent">${esc(pt.bucket)}</span>
        <span class="caption-5">当前定位：${esc(pt.city)} ｜ 本题共 ${topicSchoolCount} 校${totalSchoolsAll ? `（全国 ${totalSchoolsAll} 校）` : ''}</span>
      </div>
      ${comparePoint && comparePoint.school !== pt.school ? `
        <div class="surface-paper row-between"><span class="caption-4 text-primary">对比：<strong>${esc(pt.school)}</strong> ↔ <strong>${esc(comparePoint.school)}</strong></span> <div class="row-wrap"><button type="button" class="btn ghost sm" id="cmapOpenRadarBtn">六维雷达</button> <button type="button" class="btn ghost sm" id="cmapOpenPassportPkBtn">8 维护照 PK</button> <button type="button" class="btn accent sm" id="cmapOpenFlyDiffBtn">逐条对比</button></div> </div>
      ` : ''}
      <div id="cmapCardHost">${renderEvidenceCardHtml(row)}</div><div class="row-wrap"><button type="button" class="btn ghost sm flex-1" id="cmapSetCompareBtn">
          ${iconSvg('arrows-left-right', 'sm')} 设为对照学校
        </button> <button type="button" class="btn ghost sm" id="cmapSimulateBtn">
          ${iconSvg('sliders', 'sm')} 资格沙盘
        </button> <button type="button" class="btn primary sm flex-1" id="cmapOpenInspBtn">
          ${iconSvg('layers', 'sm')} 看全文与同题学校
        </button> </div>
      ${peers.length > 1 ? `
        <div class="stack-xs pt-sm border-t"><div class="caption-4">点其他学校快速切换：</div><div class="row-wrap">
            ${peers.map(p => `
              <button type="button" class="wc-filter-chip" data-pick-peer="${esc(p.school)}" aria-pressed="${p.school === pt.school ? 'true' : 'false'}">
                ${esc(p.school)}
              </button>
            `).join('')}
          </div></div>
      ` : ''}
    `;
    wireEvidenceCards(detailPane.querySelector('#cmapCardHost'), [row]);
    detailPane.querySelector('#cmapOpenInspBtn')?.addEventListener('click', () => openEvidenceInspector(row));
    detailPane.querySelector('#cmapSimulateBtn')?.addEventListener('click', async () => {
      try {
        const { openPolicySimulatorDialog } = await import('./policy-simulator.js');
        openPolicySimulatorDialog({ initialSchool: pt.school, initialScenario: inferSimulatorScenario(row.title || currentDataset?.topicTitle || '') });
      } catch { showToast('资格沙盘模块加载失败，请检查网络后重试', 'error'); }
    });
    detailPane.querySelector('#cmapSetCompareBtn')?.addEventListener('click', () => {
      comparePoint = pt;
      showToast(`已将「${pt.school}」设为对照学校，再点另一所即可并排对比`, 'info');
      drawChart();
      renderDetail(anchorPoint || pt);
    });
    detailPane.querySelector('#cmapOpenRadarBtn')?.addEventListener('click', () => {
      bus.emit('navigate', { view: 'discover', tab: 'radar', schoolA: pt.school, schoolB: comparePoint.school });
    });
    detailPane.querySelector('#cmapOpenPassportPkBtn')?.addEventListener('click', () => {
      bus.emit('navigate', { view: 'ask' });
      setTimeout(() => bus.emit('passport:open-pk', { schoolA: pt.school, schoolB: comparePoint.school }), 120);
    });
    detailPane.querySelector('#cmapOpenFlyDiffBtn')?.addEventListener('click', () => {
      bus.emit('navigate', { view: 'discover', tab: 'diff', questionNo: Number(row.question_no), schools: [pt.school, comparePoint.school] });
    });
    detailPane.querySelectorAll('[data-pick-peer]').forEach(btn => {
      btn.addEventListener('click', () => {
        const name = btn.getAttribute('data-pick-peer');
        const found = getFilteredPoints().find(p => p.school === name);
        if (found) {
          if (anchorPoint && anchorPoint.school !== found.school) comparePoint = anchorPoint;
          anchorPoint = found;
          drawChart();
          renderDetail(found);
        }
      });
    });
  };
  const drawChart = async () => {
    if (disposed || !chartEl?.isConnected) return;
    if (chartEl.clientWidth === 0 || chartEl.clientHeight === 0) { pendingDraw = true; return; }
    pendingDraw = false;
    pendingBaseDraw = false;
    const echarts = await ensureEchartsWithMap();
    if (disposed || !chartEl?.isConnected || chartEl.clientWidth === 0 || chartEl.clientHeight === 0) { pendingDraw = true; return; }
    if (!chart) chart = echarts.init(chartEl);
    const isDark = appState.theme === 'dark';
    const theme = isDark ? MAP_THEME_PALETTE.dark : MAP_THEME_PALETTE.light;
    const palette = CONFLICT_CLUSTER_COLORS;
    const pts = getFilteredPoints();
    const bucketNames = (currentDataset?.categories || []).map(b => b.name);
    const bucketColorMap = new Map(bucketNames.map((n, i) => [n, palette[i % palette.length]]));
    const byBucket = new Map();
    pts.forEach(p => { if (!byBucket.has(p.bucket)) byBucket.set(p.bucket, []); byBucket.get(p.bucket).push(p); });
    const flyA = anchorPoint && pts.some(p => p.school === anchorPoint.school) ? anchorPoint : pts[0];
    const flyB = (comparePoint && comparePoint.school !== flyA?.school && pts.some(p => p.school === comparePoint.school))
      ? comparePoint
      : pts.find(p => p.school !== flyA?.school && p.bucket !== flyA?.bucket && p.city !== flyA?.city);
    const series = Array.from(byBucket.entries()).map(([bucketName, list]) => ({
      name: bucketName,
      type: 'scatter',
      coordinateSystem: 'geo',
      symbolSize: (val, params) => { const isSel = params?.data?.school === flyA?.school; return isSel ? 15 : Math.max(7, Math.min(12, Math.round((val[2] || 75) / 10))); },
      itemStyle: {
        color: bucketColorMap.get(bucketName) || palette[0],
        borderColor: isDark ? '#121210' : '#FFFFFF',
        borderWidth: 1.5
      },
      emphasis: { scale: 1.4 },
      data: list.map(p => ({
        name: p.school,
        value: [p.coords[0], p.coords[1], p.row.trustScore || 80],
        school: p.school,
        city: p.city,
        bucket: p.bucket,
        pointRef: p
      }))
    }));
    if (flyA && flyB) {
      series.push({
        name: '跨校对照连线',
        type: 'lines',
        coordinateSystem: 'geo',
        zlevel: 3,
        silent: true,
        lineStyle: {
          color: theme.flightLine,
          width: 1.5,
          opacity: 0.55,
          type: 'dashed',
          curveness: 0.24
        },
        data: [{ fromName: flyA.school, toName: flyB.school, coords: [flyA.coords, flyB.coords] }]
      });
    }
    chart.setOption({
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'item',
        backgroundColor: theme.tooltipBg,
        borderColor: theme.tooltipBorder,
        textStyle: { color: theme.tooltipText, fontSize: 12 },
        formatter: (params) => {
          const p = params.data?.pointRef;
          if (!p) return params.name;
          return `<div style="max-width:260px;white-space:normal;line-height:1.5;">
            <strong style="font-size:13px;">${esc(p.school)}</strong> <span style="opacity:.65;">${esc(p.city)}</span><br/><span style="color:${bucketColorMap.get(p.bucket) || palette[0]};font-weight:600;">${esc(p.bucket)}</span> · 来源 ${esc(normalizeGrade(p.row.effectiveGrade))} 级 · 可信度 ${p.row.trustScore || 80} 分<br/>
            <span style="opacity:.82;">${esc(String(p.row.answer || '').slice(0, 68))}…</span>
          </div>`;
        }
      },
      geo: buildGeoOption(theme),
      series
    }, true);
    chart.off('click');
    chart.on('click', (params) => {
      const p = params.data?.pointRef;
      if (p) {
        if (anchorPoint && anchorPoint.school !== p.school) comparePoint = anchorPoint;
        anchorPoint = p;
        drawChart();
        renderDetail(p);
      }
    });
  };
  const renderLegend = () => {
    const palette = CONFLICT_CLUSTER_COLORS;
    const buckets = currentDataset?.categories || [];
    const totalShown = getFilteredPoints().length;
    legendRow.innerHTML = `
      <button type="button" class="legend-pill ${selectedBucket === 'ALL' ? 'active' : ''}" data-bucket="ALL">
        本议题全部口径（${totalShown} 校）
      </button>
      ${buckets.map((b, i) => `
        <button type="button" class="legend-pill ${selectedBucket === b.name ? 'active' : ''}" data-bucket="${esc(b.name)}"><span class="legend-dot" style="background:${palette[i % palette.length]}"></span> <span>${esc(b.name)} (${b.count})</span> </button>
      `).join('')}
    `;
    legendRow.querySelectorAll('[data-bucket]').forEach(btn => {
      btn.addEventListener('click', () => {
        selectedBucket = btn.getAttribute('data-bucket');
        renderLegend();
        const visible = getFilteredPoints();
        anchorPoint = visible[0] || null;
        drawChart();
        renderDetail(anchorPoint);
      });
    });
    const stanceBar = container.querySelector('#cmapStanceBar');
    if (stanceBar) {
      const totalB = buckets.reduce((sum, b) => sum + (b.count || 0), 0);
      if (totalB > 0 && buckets.length > 0) {
        stanceBar.hidden = false;
        stanceBar.innerHTML = buckets.map((b, i) => {
          const pct = Math.max(2, Math.round((b.count / totalB) * 100));
          return `<span class="map-stance-seg" style="width:${pct}%;background:${palette[i % palette.length]};" title="${esc(b.name)}：${b.count} 校（${pct}%）"></span>`;
        }).join('');
      } else {
        stanceBar.hidden = true;
        stanceBar.innerHTML = '';
      }
    }
    const dl = container.querySelector('#cmapSchoolDatalist');
    if (dl) {
      dl.innerHTML = getFilteredPoints().slice(0, 365).map(p => `<option value="${esc(p.school)}"></option>`).join('');
    }
  };
  const loadTopic = async (query) => {
    currentQuery = query || '44';
    selectedBucket = 'ALL';
    countBadge.textContent = '正在读取…';
    noteEl.hidden = true;
    currentDataset = await getConflictMapDataset(currentQuery);
    if (disposed || !container.isConnected) return;
    if (currentDataset.offline) {
      countBadge.textContent = '当前离线';
      legendRow.innerHTML = '';
      renderDetail(null);
      await drawChart();
      return;
    }
    const pts = getFilteredPoints();
    updateCountBadge(pts);
    if (currentDataset.coverageNote) { noteEl.textContent = currentDataset.coverageNote; noteEl.hidden = false; }
    anchorPoint = pts.find(p => appState.school && p.school === appState.school) || pts[0] || null;
    comparePoint = pts.find(p => p.school !== anchorPoint?.school && p.bucket !== anchorPoint?.bucket) || pts[1] || null;
    renderLegend();
    await drawChart();
    renderDetail(anchorPoint);
  };
  container.querySelector('#cmapFindSchoolInput')?.addEventListener('change', (e) => {
    const val = String(e.target.value || '').trim();
    if (!val) return;
    const found = getFilteredPoints().find(p => p.school === val || p.school.includes(val));
    if (found) {
      if (anchorPoint && anchorPoint.school !== found.school) comparePoint = anchorPoint;
      anchorPoint = found;
      drawChart();
      renderDetail(found);
      showToast(`已定位到「${found.school}」`, 'success', 2000);
    } else {
      showToast(`当前议题筛选下未找到「${val}」`, 'info', 2200);
    }
  });
  container.querySelector('#cmapResetViewBtn')?.addEventListener('click', () => {
    if (chart) {
      const theme = appState.theme === 'dark' ? MAP_THEME_PALETTE.dark : MAP_THEME_PALETTE.light;
      chart.setOption({ geo: { ...buildGeoOption(theme), zoom: 1, center: undefined } });
    }
  });
  container.querySelector('#cmapSearchForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = inputEl.value.trim();
    if (q) loadTopic(q);
  });
  container.querySelectorAll('[data-preset-q]').forEach(btn => {
    btn.addEventListener('click', () => {
      const q = btn.getAttribute('data-preset-q');
      const labelText = btn.textContent.replace(/\s*\(\d+校\)/, '');
      inputEl.value = labelText;
      container.querySelectorAll('[data-preset-q]').forEach(b => b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'));
      loadTopic(q);
    });
  });
  const onResize = () => {
    if (disposed || !chartEl?.isConnected || chartEl.clientWidth === 0 || chartEl.clientHeight === 0) return;
    if (pendingDraw) { if (currentDataset) drawChart(); else drawBaseMapImmediately(); return; }
    if (pendingBaseDraw && !chart) { drawBaseMapImmediately(); return; }
    if (chart) chart.resize();
  };
  window.addEventListener('resize', onResize);
  let resizeObserver = null;
  if (typeof ResizeObserver !== 'undefined' && chartEl) {
    resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(chartEl);
  }
  const offTheme = bus.on('theme:change', () => { if (!disposed) { renderLegend(); drawChart(); } });
  const offStudio = bus.on('studio:filters', () => {
    if (disposed || !currentDataset || currentDataset.offline) return;
    const pts = getFilteredPoints();
    updateCountBadge(pts);
    anchorPoint = pts[0] || null;
    renderLegend();
    drawChart();
    renderDetail(anchorPoint);
  });
  const syncPresetCounts = async () => {
    try {
      const counts = await getTopicSchoolCounts();
      if (disposed || !container.isConnected) return;
      container.querySelectorAll('[data-preset-q]').forEach(btn => {
        const q = btn.getAttribute('data-preset-q');
        const item = PRESET_TOPICS.find(p => p.query === q);
        const cnt = counts.get(Number(q));
        if (item && cnt) btn.textContent = `${item.label} (${cnt}校)`;
      });
    } catch {}
  };
  drawBaseMapImmediately();
  loadTopic(currentQuery);
  syncPresetCounts();
  return () => {
    disposed = true;
    window.removeEventListener('resize', onResize);
    if (resizeObserver) { try { resizeObserver.disconnect(); } catch {} resizeObserver = null; }
    offTheme();
    offStudio();
    if (chart) { try { chart.dispose(); } catch {} chart = null; }
  };
}
