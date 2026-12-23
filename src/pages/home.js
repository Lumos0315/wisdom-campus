import { mountAskWorkspace } from '../components/ai-answer.js';
import { showToast } from '../components/feedback.js';
import { mountHeroDemo } from '../components/hero-demo.js';
import { mountHeroWorkbench } from '../components/hero-workbench.js';
import { openSchoolSwitcherDialog } from '../components/school-switcher-opener.js';
import { CITY_COORDS, coordsForCity } from '../data/city-coords.js';
import { MAP_THEME_PALETTE } from '../data/map-palette.js';
import { fmtCount, getMetrics } from '../data/metrics.js';
import { appState, bus, esc } from '../lib/bus.js';
import { getEchartsWithChinaMap } from '../lib/echarts-lite.js';
import { getSchoolCompletenessList, getSchoolPickerList, getSearchSuggestions, isHandbookCacheLive, loadAllHandbookAnswers } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import { scrollToElement } from '../lib/master-ux.js';
import { animateCounter, observeReveals } from '../lib/motion.js';
const HERO_SAMPLES = [
  { label: '湖南文理学院 转专业要什么条件', query: '湖南文理学院 转专业要什么条件' },
  { label: '双校对比：武大 vs 复旦 吹风机', query: '武汉大学和复旦大学宿舍能用吹风机吗' },
  { label: '反幻觉实测：北冥大学保研加分', query: '北冥大学 研究生保研加分细则', tag: '拒答实测' },
  { label: '华南农业大学 缓考怎么申请', query: '华南农业大学 缓考怎么申请' }
];
function mountMiniDotMap(el) {
  if (!el) return () => {};
  let chart = null;
  let disposed = false;
  let hasDrawn = false;
  let pendingDraw = false;
  let ro = null;
  const draw = async () => {
    if (disposed || !el.isConnected) return;
    if (el.clientWidth === 0 || el.clientHeight === 0) { pendingDraw = true; return; }
    pendingDraw = false;
    try {
      const echarts = await getEchartsWithChinaMap();
      if (disposed || !el.isConnected) return;
      if (el.clientWidth === 0 || el.clientHeight === 0) { pendingDraw = true; return; }
      if (!chart) chart = echarts.init(el);
      const isDark = appState.theme === 'dark';
      const theme = isDark ? MAP_THEME_PALETTE.dark : MAP_THEME_PALETTE.light;
      let schools = isHandbookCacheLive()
        ? await getSchoolCompletenessList().catch(() => [])
        : await getSchoolPickerList().catch(() => []);
      if (disposed || !el.isConnected) return;
      const citySet = new Map();
      (schools || []).forEach(s => {
        const cleanCity = String(s.city || '').replace(/市$/, '').trim();
        const c = (cleanCity && CITY_COORDS[cleanCity]) || coordsForCity(s.city, s.school);
        if (c && Array.isArray(c) && c.length >= 2) {
          const key = cleanCity || s.school;
          const cur = citySet.get(key) || { name: key, coords: c, count: 0 };
          cur.count += 1;
          citySet.set(key, cur);
        }
      });
      if (citySet.size) {
        const hintEl = document.getElementById('statCitiesHint');
        if (hintEl) hintEl.textContent = `覆盖全国 ${citySet.size} 座城市`;
      }
      const scatterData = citySet.size
        ? Array.from(citySet.values()).map(v => ({ name: v.name, value: [v.coords[0], v.coords[1], v.count] }))
        : Object.entries(CITY_COORDS).map(([name, c]) => ({ name, value: [c[0], c[1], 1] }));
      chart.setOption({
        backgroundColor: 'transparent',
        tooltip: {
          trigger: 'item',
          backgroundColor: theme.tooltipBg,
          borderColor: theme.tooltipBorder,
          textStyle: { color: theme.tooltipText, fontSize: 12 },
          formatter: (p) => p.data ? `${esc(p.name)} · ${p.data.value[2]} 所高校` : p.name
        },
        geo: {
          map: 'wc_china_provinces',
          roam: false,
          layoutCenter: ['50%', '52%'],
          layoutSize: '96%',
          silent: true,
          itemStyle: {
            areaColor: theme.regionArea,
            borderColor: theme.regionBorder,
            borderWidth: 0.75
          }
        },
        series: [{
          type: 'scatter',
          coordinateSystem: 'geo',
          symbolSize: (val) => Math.max(4, Math.min(9.5, 3.2 + Math.sqrt(val[2] || 1) * 1.9)),
          itemStyle: { color: theme.flightLine, opacity: 0.85 },
          data: scatterData
        }]
      });
      hasDrawn = true;
      chart.resize();
    } catch {}
  };
  const onResize = () => {
    if (disposed || !el.isConnected || el.clientWidth === 0 || el.clientHeight === 0) return;
    if (pendingDraw || !hasDrawn) draw();
    else if (chart) chart.resize();
  };
  if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(onResize); ro.observe(el); }
  let io = null;
  if (typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver((entries) => { if (entries[0]?.isIntersecting) { draw(); io.disconnect(); } }, { rootMargin: '200px' });
    io.observe(el);
  } else { draw(); }
  const offTheme = bus.on('theme:change', draw);
  const offReady = bus.on('db:ready', draw);
  window.addEventListener('resize', onResize);
  return () => {
    disposed = true;
    io?.disconnect();
    ro?.disconnect();
    offTheme();
    offReady();
    window.removeEventListener('resize', onResize);
    if (chart) { try { chart.dispose(); } catch {} chart = null; }
  };
}
export function renderHomePage(host, routeParams = {}) {
  host.innerHTML = `
    <div class="wc-page page-enter"><section class="editorial-hero" aria-label="校园规定查询与原文演示"><div class="wc-container"><div class="hero-split"><div class="hero-left"><div class="editorial-kicker"><span class="editorial-kicker-dot"></span> <span>全国高校公开校规批注本</span> </div><h1 class="heading-1"><span class="line-mask"><span>问校规，直接给你</span></span>
                <span class="line-mask"><span>学校官网原文</span></span> </h1><p class="editorial-hero-sub" id="heroSubCopy">
                收录全国高校教务处与学生处公开规定。查得到就附原文链接与核验日期，查不到如实说明。
              </p><div class="hero-command-wrap"><div class="wc-search-shell"><form class="wc-search-box" id="heroSearchForm" autocomplete="off"><button type="button" class="search-scope-pill" id="heroScopeBtn" title="切换查询学校范围">
                      ${iconSvg('map-pin', 'sm')}
                      <span id="heroScopeLabel">${esc(appState.school || (getMetrics().totalSchools ? `${getMetrics().totalSchools} 校` : '全部高校'))}</span>
                    </button> <label class="sr-only" for="heroSearchInput">输入你想问的校园规定或校名</label> <input
                      id="heroSearchInput"
                      class="wc-search-input"
                      type="search"
                      placeholder="例如：转专业要什么条件"
                      value="${esc(routeParams.q || '')}"
                    ><div class="wc-search-tools"><button type="button" class="btn quiet icon-only" id="heroVoiceBtn" title="语音输入" aria-label="语音输入问题">
                        ${iconSvg('mic', 'sm')}
                      </button> <button type="button" class="btn quiet icon-only" id="heroPhotoBtn" title="拍照提问" aria-label="拍照识别">
                        ${iconSvg('camera', 'sm')}
                      </button> </div><button type="submit" class="btn primary wc-search-submit" id="heroAskBtn">
                      ${iconSvg('search', 'sm')}
                      <span>查一下</span> </button> </form><div class="wc-suggest-list" id="heroSuggestList" role="listbox" aria-label="搜索建议"></div></div><div class="hero-sample-row" role="group" aria-label="推荐示例问题"><span class="caption-5">试试：</span>
                  ${HERO_SAMPLES.map((s, idx) => `
                    ${idx > 0 ? '<span class="meta-sep" aria-hidden="true">·</span>' : ''}
                    <button type="button" class="hero-sample-link${s.tag ? ' is-accent-sample' : ''}" data-quick-q="${esc(s.query)}">${esc(s.label)}</button>
                  `).join('')}
                </div><div class="hero-engine-deck" role="group" aria-label="五大循证能力入口"><button type="button" class="engine-tile is-featured" id="heroFactCheckBtn"><span class="engine-tile-head">
                      ${iconSvg('shield-check', 'sm')}
                      <strong>AI 幻觉照妖镜</strong> <span class="engine-badge">朱砂打假</span> </span> <span class="engine-tile-desc">贴 AI 回答或群谣言，逐句抓数值冲突与跨校串校，可导出辟谣图</span> </button> <button type="button" class="engine-tile" id="heroSimulatorBtn"><span class="engine-tile-head">
                      ${iconSvg('sliders', 'sm')}
                      <strong>资格决策沙盘</strong> </span> <span class="engine-tile-desc">填个人条件，0ms 算本校红线与 365 校分位，一键出体检卡</span> </button> <button type="button" class="engine-tile" id="heroNoticeAuditorBtn"><span class="engine-tile-head">
                      ${iconSvg('check-circle', 'sm')}
                      <strong>校园通知核验台</strong> </span> <span class="engine-tile-desc">贴群通知，对照官网防漏项并拆出可勾选清单</span> </button> <button type="button" class="engine-tile" id="heroGoRadarQuickBtn"><span class="engine-tile-head">
                      ${iconSvg('sparkles', 'sm')}
                      <strong>双校六维政策雷达</strong> <span class="engine-badge">365 校</span> </span> <span class="engine-tile-desc">任选两所高校，6 大高频校规并排 SVG 雷达体检与 Diff</span> </button> </div><div class="hero-sample-row" role="group" aria-label="60 秒实测路线"><button type="button" class="hero-sample-link is-accent-sample" id="tourStartTheaterBtn"><strong>▶ 60 秒剧场连播</strong></button><span class="meta-sep" aria-hidden="true">·</span><button type="button" class="hero-sample-link" id="tourRefusalBtn">① 测拒答（北冥大学）</button><span class="meta-sep" aria-hidden="true">·</span><button type="button" class="hero-sample-link" id="tourFactCheckBtn">② 现场打假（2000W 吹风机）</button><span class="meta-sep" aria-hidden="true">·</span><button type="button" class="hero-sample-link" id="tourSimBtn">③ 测转专业红线</button><span class="meta-sep" aria-hidden="true">·</span><button type="button" class="hero-sample-link" id="tourRadarBtn">④ 清华 vs 北大雷达</button><span class="meta-sep" aria-hidden="true">·</span><button type="button" class="hero-sample-link" id="tourPassportBtn">⑤ 一键校规护照</button></div><div class="offline-banner" id="heroOfflineBanner" hidden><div><strong class="title-4 text-danger">当前处于离线状态</strong> <div class="caption-4 mt-xs" id="heroOfflineMsg">断网时只展示已缓存的内容，不会编造学校规定。恢复网络后点击重试。</div></div>
                  <button type="button" class="btn primary sm" id="heroRetryDbBtn">重新连接</button> </div></div></div><div class="hero-right" id="heroDemoHost"></div></div><div id="askWorkspaceHost"></div></div></section><section class="wc-section reveal-block" aria-label="同题三校规定对照"><div class="wc-container" id="heroWorkbenchHost"></div></section>
      <section class="wc-section reveal-block" aria-label="我的校园决策驾驶舱"><div class="wc-container" id="decisionCockpitHost"></div></section>
      <section class="wc-section reveal-block" aria-label="本科生校规护照体检"><div class="wc-container" id="campusPassportHost"></div></section>
      <section class="wc-section reveal-block" aria-label="按校园身份快速核对"><div class="wc-container" id="scenarioSectionHost"></div></section><section class="monument-stats reveal-block" aria-label="公开数据与覆盖范围"><div class="wc-container"><div class="wc-section-head"><div><span class="editorial-kicker"><span class="editorial-kicker-dot"></span>每一条都可核验</span>
              <h2 class="heading-2 mt-xs">数字每天自动更新，评测与来源全部公开</h2></div><div class="row-wrap"><a class="btn link caption-3" href="./eval/" target="_blank" rel="noopener">查看 120 题公开评测报告 ${iconSvg('arrow-up-right', 'sm')}</a> <span class="meta-sep" aria-hidden="true">·</span>
              <a class="btn link caption-3" href="./transparency/" target="_blank" rel="noopener">查看公开透明账本 ${iconSvg('arrow-up-right', 'sm')}</a> </div></div><div class="eval-proof-strip surface-paper" aria-label="反幻觉与防串校公开评测指标"><div class="eval-proof-item"><span class="caption-5">120 题跨校拒答与防串校</span>
              <strong class="title-2 tabular text-accent">119 / 120 (99.2%)</strong> </div><div class="eval-proof-item"><span class="caption-5">虚构校与未覆盖诚实拒答</span> <strong class="title-2 tabular">40 / 40 (100%)</strong> </div><div class="eval-proof-item"><span class="caption-5">零串校与歧义简称保护</span> <strong class="title-2 tabular">30 / 30 (100%)</strong> </div>
            <div class="eval-proof-item"><span class="caption-5">路由回归与安全分流</span> <strong class="title-2 tabular">50 / 50 (100%)</strong> </div><a class="btn ghost sm shrink-0" href="./eval/" target="_blank" rel="noopener">复核原始 JSON 与混淆矩阵 ${iconSvg('arrow-up-right', 'xs')}</a> </div><div class="trust-proof-layout"><div class="monument-grid">
              <div class="monument-cell"><span class="caption-4">公开有效规定</span> <strong class="monument-val" id="statAnswers">同步中</strong> <span class="caption-5">每条均标注来源与核验日期</span> </div><div class="monument-cell"><span class="caption-4">覆盖全国高校</span> <strong class="monument-val" id="statSchools">同步中</strong>
                <span class="caption-5" id="statCitiesHint">覆盖全国主要高校城市</span> </div><div class="monument-cell"><span class="caption-4">可跨校对比议题</span> <strong class="monument-val" id="statTopics">同步中</strong> <span class="caption-5">同题并排查看各校差异</span> </div><div class="monument-cell"><span class="caption-4" id="statLinkLabel">通用指引目录</span>
                <strong class="monument-val" id="statLinkRatio">${getMetrics().catalogTopics || 247}</strong> <span class="caption-5" id="statAbHint">覆盖新生报到至毕业离校全周期</span> </div></div><div class="mini-map-card" id="homeMiniMapCard" role="button" tabindex="0" aria-label="前往全国高校分布地图"><div class="row-between">
                <span class="caption-3 text-primary"><strong>全国高校分布</strong></span> <span class="caption-4 text-accent">打开完整地图 ${iconSvg('arrow-right', 'sm')}</span> </div><div class="mini-map-canvas" id="homeMiniMapCanvas"></div></div></div></div></section></div>
  `;
  const inputEl = host.querySelector('#heroSearchInput');
  const suggestEl = host.querySelector('#heroSuggestList');
  const formEl = host.querySelector('#heroSearchForm');
  const scopeLabel = host.querySelector('#heroScopeLabel');
  const narrowMq = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(max-width: 480px)') : null;
  const syncSearchPlaceholder = () => { if (!inputEl) return; inputEl.placeholder = narrowMq?.matches ? '搜校规：转专业、四六级' : '例如：转专业要什么条件'; };
  syncSearchPlaceholder();
  narrowMq?.addEventListener?.('change', syncSearchPlaceholder);
  const offlineBanner = host.querySelector('#heroOfflineBanner');
  const offlineMsg = host.querySelector('#heroOfflineMsg');
  const workspace = mountAskWorkspace(host.querySelector('#askWorkspaceHost'));
  const cleanupDemo = mountHeroDemo(host.querySelector('#heroDemoHost'));
  const cleanupWorkbench = mountHeroWorkbench(host.querySelector('#heroWorkbenchHost'));
  const cleanupMiniMap = mountMiniDotMap(host.querySelector('#homeMiniMapCanvas'));
  let homeDisposed = false;
  let cleanupCockpit = null;
  let cockpitLoaded = false;
  let cockpitLoading = false;
  let cockpitIo = null;
  const cockpitHost = host.querySelector('#decisionCockpitHost');
  const ensureCockpit = async () => {
    if (homeDisposed || !cockpitHost || !cockpitHost.isConnected || cockpitLoaded || cockpitLoading) return;
    cockpitLoading = true;
    cockpitIo?.disconnect();
    cockpitIo = null;
    try {
      const { mountDecisionCockpit } = await import('../components/decision-cockpit.js');
      if (homeDisposed || !cockpitHost.isConnected) return;
      cleanupCockpit = mountDecisionCockpit(cockpitHost);
      cockpitLoaded = true;
    } catch {} finally {
      cockpitLoading = false;
    }
  };
  if (cockpitHost) {
    if (typeof IntersectionObserver !== 'undefined') {
      cockpitIo = new IntersectionObserver((entries) => {
        if (entries.some(e => e.isIntersecting)) ensureCockpit();
      }, { rootMargin: '360px' });
      cockpitIo.observe(cockpitHost);
    } else {
      ensureCockpit();
    }
  }
  const offCockpitFocus = bus.on('cockpit:focus', () => {
    ensureCockpit();
    scrollToElement(cockpitHost, -72);
  });
  let cleanupPassport = null;
  let passportLoaded = false;
  let passportLoading = false;
  let pendingPkOpts = null;
  let passportIo = null;
  const passportHost = host.querySelector('#campusPassportHost');
  const ensurePassport = async (opts = null) => {
    if (homeDisposed || !passportHost || !passportHost.isConnected || passportLoaded) return;
    if (passportLoading) { if (opts?.mode === 'pk') pendingPkOpts = opts; return; }
    passportLoading = true;
    passportIo?.disconnect();
    passportIo = null;
    try {
      const { mountCampusPassport } = await import('../components/campus-passport.js');
      if (homeDisposed || !passportHost.isConnected) return;
      cleanupPassport = mountCampusPassport(passportHost, opts || {});
      passportLoaded = true;
      if (pendingPkOpts) {
        const nextPk = pendingPkOpts;
        pendingPkOpts = null;
        bus.emit('passport:open-pk', nextPk);
      }
    } catch {
      pendingPkOpts = null;
    } finally {
      passportLoading = false;
    }
  };
  if (passportHost) {
    if (typeof IntersectionObserver !== 'undefined') {
      passportIo = new IntersectionObserver((entries) => {
        if (entries.some(e => e.isIntersecting)) ensurePassport();
      }, { rootMargin: '360px' });
      passportIo.observe(passportHost);
    } else {
      ensurePassport();
    }
  }
  const offPassportPk = bus.on('passport:open-pk', (opts = {}) => {
    if (!passportLoaded) {
      ensurePassport({ mode: 'pk', schoolA: opts.schoolA, schoolB: opts.schoolB });
    }
  });
  let cleanupScenario = null;
  let scenarioLoaded = false;
  let scenarioLoading = false;
  let scenarioIo = null;
  const scenarioHost = host.querySelector('#scenarioSectionHost');
  const ensureScenario = async () => {
    if (homeDisposed || !scenarioHost || !scenarioHost.isConnected || scenarioLoaded || scenarioLoading) return;
    scenarioLoading = true;
    scenarioIo?.disconnect();
    scenarioIo = null;
    try {
      const { mountScenarioSection } = await import('../components/scenario-guide.js');
      if (homeDisposed || !scenarioHost.isConnected) return;
      cleanupScenario = mountScenarioSection(scenarioHost);
      scenarioLoaded = true;
    } catch {} finally {
      scenarioLoading = false;
    }
  };
  if (scenarioHost) {
    if (typeof IntersectionObserver !== 'undefined') {
      scenarioIo = new IntersectionObserver((entries) => {
        if (entries.some(e => e.isIntersecting)) ensureScenario();
      }, { rootMargin: '360px' });
      scenarioIo.observe(scenarioHost);
    } else {
      ensureScenario();
    }
  }
  let statsAnimated = false;
  let statsSectionVisible = false;
  const maybeAnimateStats = (m) => {
    if (statsAnimated || !statsSectionVisible || appState.dbStatus === 'offline') return;
    if (!m.totalSchools || !m.totalAnswers) return;
    statsAnimated = true;
    const aEl = host.querySelector('#statAnswers');
    const sEl = host.querySelector('#statSchools');
    const tEl = host.querySelector('#statTopics');
    if (aEl) animateCounter(aEl, m.totalAnswers, { duration: 680 });
    if (sEl) animateCounter(sEl, m.totalSchools, { duration: 680 });
    if (tEl && m.totalTopics) animateCounter(tEl, m.totalTopics, { duration: 680 });
  };
  const syncSingleSourceStats = () => {
    const isOffline = appState.dbStatus === 'offline';
    const subEl = host.querySelector('#heroSubCopy');
    offlineBanner.hidden = !isOffline;
    if (isOffline) {
      offlineMsg.textContent = appState.dbError || '断网时只显示已缓存的内容，不会编造学校规定。';
      host.querySelector('#statAnswers').textContent = '离线';
      host.querySelector('#statSchools').textContent = '离线';
      host.querySelector('#statTopics').textContent = '离线';
      host.querySelector('#statLinkRatio').textContent = '离线';
      host.querySelector('#statCitiesHint').textContent = '恢复网络后自动同步';
      if (subEl) subEl.textContent = '当前处于离线状态。断网时只展示已缓存的内容，不会编造学校规定。';
      return;
    }
    const m = getMetrics();
    if (!appState.school && scopeLabel) {
      scopeLabel.textContent = m.totalSchools ? `${m.totalSchools} 校` : '全部高校';
    }
    if (m.totalSchools && m.totalAnswers) {
      const aTxt = fmtCount(m.totalAnswers);
      const sTxt = String(m.totalSchools);
      if (subEl) {
        if (m.linkRatio && Number(m.linkRatio) > 0) {
          subEl.innerHTML = `已收录 <strong class="tabular">${sTxt}</strong> 所高校、<strong class="tabular">${aTxt}</strong> 条公开规定，其中 <strong class="tabular">${m.linkRatio}%</strong> 可直接打开官网原文。查不到就如实说明。`;
        } else {
          subEl.innerHTML = `已收录 <strong class="tabular">${sTxt}</strong> 所高校、<strong class="tabular">${aTxt}</strong> 条公开规定。查得到就附官网出处，查不到就如实说明。`;
        }
      }
      if (!statsAnimated && statsSectionVisible) {
        maybeAnimateStats(m);
      } else {
        host.querySelector('#statAnswers').textContent = aTxt;
        host.querySelector('#statSchools').textContent = sTxt;
        if (m.totalTopics) host.querySelector('#statTopics').textContent = String(m.totalTopics);
      }
      if (m.linkRatio && Number(m.linkRatio) > 0) {
        const lblEl = host.querySelector('#statLinkLabel');
        if (lblEl) lblEl.textContent = '可直达官网原文';
        host.querySelector('#statLinkRatio').textContent = `${m.linkRatio}%`;
      }
    }
    if (m.ready) {
      const lblEl = host.querySelector('#statLinkLabel');
      if (lblEl) lblEl.textContent = '可直达官网原文';
      host.querySelector('#statLinkRatio').textContent = m.linkRatio ? `${m.linkRatio}%` : `${m.abRatio}%`;
      host.querySelector('#statCitiesHint').textContent = m.totalCities ? `覆盖全国 ${m.totalCities} 座城市` : '覆盖全国主要高校城市';
      if (m.abRatio) {
        host.querySelector('#statAbHint').textContent = `其中 ${m.abRatio}% 为高可信官方出处`;
      }
    }
  };
  let statsIo = null;
  const statsSectionEl = host.querySelector('.monument-stats');
  if (statsSectionEl && typeof IntersectionObserver !== 'undefined') {
    statsIo = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) {
        statsSectionVisible = true;
        maybeAnimateStats(getMetrics());
        statsIo.disconnect();
        statsIo = null;
      }
    }, { threshold: 0.2 });
    statsIo.observe(statsSectionEl);
  }
  syncSingleSourceStats();
  const offQuickStats = bus.on('stats:quick', syncSingleSourceStats);
  const offDbReady = bus.on('db:ready', syncSingleSourceStats);
  const offDbStatus = bus.on('db:status', syncSingleSourceStats);
  const offSchool = bus.on('school:change', (sch) => {
    const m = getMetrics();
    if (scopeLabel) scopeLabel.textContent = sch || (m.totalSchools ? `${m.totalSchools} 校` : '全部高校');
  });
  host.querySelector('#heroScopeBtn')?.addEventListener('click', () => {
    openSchoolSwitcherDialog((sch) => {
      const m = getMetrics();
      if (scopeLabel) scopeLabel.textContent = sch || (m.totalSchools ? `${m.totalSchools} 校` : '全部高校');
    });
  });
  const openFactCheck = async (opts) => { try { return (await import('../components/factcheck-arena.js')).openFactCheckArenaDialog(opts); } catch { showToast('AI 幻觉照妖镜模块加载失败（可能处于离线状态）', 'error'); } };
  const openSim = async (opts) => { try { return (await import('../components/policy-simulator.js')).openPolicySimulatorDialog(opts); } catch { showToast('资格决策沙盘模块加载失败（可能处于离线状态）', 'error'); } };
  const openNotice = async (opts) => { try { return (await import('../components/notice-auditor.js')).openNoticeAuditorDialog(opts); } catch { showToast('群通知核验模块加载失败（可能处于离线状态）', 'error'); } };
  host.querySelector('#heroFactCheckBtn')?.addEventListener('click', () => openFactCheck({ initialSchool: appState.school || '湖南文理学院' }));
  host.querySelector('#heroSimulatorBtn')?.addEventListener('click', () => openSim({ initialSchool: appState.school || '湖南文理学院', initialScenario: 'transfer' }));
  host.querySelector('#heroNoticeAuditorBtn')?.addEventListener('click', () => openNotice({ initialSchool: appState.school || '' }));
  host.querySelector('#heroGoRadarQuickBtn')?.addEventListener('click', () => { bus.emit('navigate', { view: 'discover', tab: 'radar' }); });
  host.querySelector('#tourStartTheaterBtn')?.addEventListener('click', () => bus.emit('showcase:start', { step: 0 }));
  host.querySelector('#tourRefusalBtn')?.addEventListener('click', () => runAsk('北冥大学 研究生保研加分细则'));
  host.querySelector('#tourFactCheckBtn')?.addEventListener('click', () => openFactCheck({ initialSchool: '复旦大学', initialText: '听说复旦大学宿舍允许使用 2000W 大功率吹风机，而且大一上学期可以直接免考四级。' }));
  host.querySelector('#tourSimBtn')?.addEventListener('click', () => openSim({ initialSchool: appState.school || '湖南文理学院', initialScenario: 'transfer' }));
  host.querySelector('#tourRadarBtn')?.addEventListener('click', () => bus.emit('navigate', { view: 'discover', tab: 'radar', schoolA: '清华大学', schoolB: '北京大学' }));
  host.querySelector('#tourPassportBtn')?.addEventListener('click', () => {
    ensurePassport();
    scrollToElement(host.querySelector('#campusPassportHost'), -72);
  });
  host.querySelector('#heroRetryDbBtn')?.addEventListener('click', async () => {
    showToast('正在重新连接高校规定库…', 'info');
    await loadAllHandbookAnswers(true);
    syncSingleSourceStats();
  });
  const miniMapCard = host.querySelector('#homeMiniMapCard');
  const goMap = () => bus.emit('navigate', { view: 'discover', tab: 'map', query: '44' });
  miniMapCard?.addEventListener('click', goMap);
  miniMapCard?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goMap(); }
  });
  let activeSuggestIdx = -1;
  let currentSuggestions = [];
  let suggestTimer = null;
  const renderSuggestions = (items) => {
    currentSuggestions = items;
    activeSuggestIdx = -1;
    if (!items.length) {
      suggestEl.classList.remove('open');
      suggestEl.innerHTML = '';
      return;
    }
    suggestEl.innerHTML = items.map((it, idx) => `
      <button type="button" class="wc-suggest-item" data-sg-idx="${idx}" role="option"><span>${esc(it.label)}</span> <span class="caption-5">${esc(it.meta || '')}</span> </button>
    `).join('');
    suggestEl.classList.add('open');
    const chooseSuggestion = (btn) => {
      const pick = currentSuggestions[Number(btn.getAttribute('data-sg-idx'))];
      if (!pick) return;
      inputEl.value = pick.query;
      suggestEl.classList.remove('open');
      runAsk(pick.query);
    };
    suggestEl.querySelectorAll('[data-sg-idx]').forEach(btn => {
      btn.addEventListener('mousedown', (e) => e.preventDefault());
      btn.addEventListener('click', () => chooseSuggestion(btn));
    });
  };
  inputEl.addEventListener('input', () => {
    clearTimeout(suggestTimer);
    const val = inputEl.value.trim();
    if (!val) { renderSuggestions([]); return; }
    suggestTimer = setTimeout(async () => {
      if (homeDisposed) return;
      const items = await getSearchSuggestions(val);
      if (homeDisposed || inputEl.value.trim() !== val) return;
      renderSuggestions(items);
    }, 90);
  });
  inputEl.addEventListener('keydown', (e) => {
    if (!currentSuggestions.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      activeSuggestIdx = (activeSuggestIdx + 1) % currentSuggestions.length;
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      activeSuggestIdx = (activeSuggestIdx - 1 + currentSuggestions.length) % currentSuggestions.length;
    } else if (e.key === 'Escape') {
      renderSuggestions([]);
      return;
    } else if (e.key === 'Enter' && activeSuggestIdx >= 0) {
      e.preventDefault();
      const pick = currentSuggestions[activeSuggestIdx];
      inputEl.value = pick.query;
      renderSuggestions([]);
      runAsk(pick.query);
      return;
    } else { return; }
    suggestEl.querySelectorAll('.wc-suggest-item').forEach((n, i) => { n.setAttribute('aria-selected', i === activeSuggestIdx ? 'true' : 'false'); });
  });
  inputEl.addEventListener('blur', () => setTimeout(() => suggestEl.classList.remove('open'), 260));
  suggestEl.addEventListener('focusin', () => suggestEl.classList.add('open'));
  const runAsk = (q) => {
    const clean = String(q || '').trim();
    if (!clean) {
      showToast('请输入你想问的问题，例如「转专业要什么条件」', 'info');
      inputEl.focus();
      return;
    }
    inputEl.value = clean;
    renderSuggestions([]);
    workspace.ask(clean);
    setTimeout(() => {
      scrollToElement(host.querySelector('#askWorkspaceHost'), -84);
    }, 80);
  };
  formEl.addEventListener('submit', (e) => { e.preventDefault(); runAsk(inputEl.value); });
  host.querySelectorAll('[data-quick-q]').forEach(btn => { btn.addEventListener('click', () => runAsk(btn.getAttribute('data-quick-q'))); });
  const offTriggerAsk = bus.on('home:trigger-ask', (q) => runAsk(q));
  const voiceBtn = host.querySelector('#heroVoiceBtn');
  let voiceHandle = null;
  voiceBtn.addEventListener('click', async () => {
    if (voiceHandle) { voiceHandle.stop(); voiceHandle = null; return; }
    showToast('正在听你说话…', 'info', 2500);
    try {
      const { startVoiceInput } = await import('../lib/speech-ocr.js');
      if (homeDisposed || !voiceBtn.isConnected) return;
      voiceHandle = startVoiceInput({
        onInterim: (txt) => { inputEl.value = txt; },
        onResult: (txt) => {
          inputEl.value = txt;
          voiceHandle = null;
          if (txt.trim()) runAsk(txt.trim());
        },
        onError: (msg) => { voiceHandle = null; showToast(msg, 'error'); },
        onEnd: () => { voiceHandle = null; }
      });
    } catch { showToast('语音输入模块加载失败（可能处于离线状态）', 'error'); }
  });
  const launchPhotoOcr = async (file) => {
    if (!file || !String(file.type || '').startsWith('image/')) return;
    try {
      const { openPhotoOcrDialog } = await import('../components/photo-ocr-modal.js');
      if (homeDisposed) return;
      openPhotoOcrDialog(file, {
        onAsk: (q) => runAsk(q),
        onNoticeAudit: (txt) => openNotice({ initialSchool: appState.school || '', initialText: txt }),
        onFactCheck: (txt) => openFactCheck({ initialSchool: appState.school || '', initialText: txt })
      });
    } catch { showToast('拍照识图模块加载失败（可能处于离线状态）', 'error'); }
  };
  host.querySelector('#heroPhotoBtn').addEventListener('click', () => {
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = 'image/*';
    picker.onchange = () => {
      const f = picker.files?.[0];
      if (f) launchPhotoOcr(f);
    };
    picker.click();
  });
  inputEl.addEventListener('paste', (e) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imgItem = items.find(it => it.type && it.type.startsWith('image/'));
    if (imgItem) {
      const f = imgItem.getAsFile();
      if (f) { e.preventDefault(); launchPhotoOcr(f); }
    }
  });
  const searchBoxEl = host.querySelector('.wc-search-box');
  if (searchBoxEl) {
    searchBoxEl.addEventListener('dragover', (e) => {
      if (Array.from(e.dataTransfer?.types || []).includes('Files')) {
        e.preventDefault();
        searchBoxEl.classList.add('is-drop-active');
      }
    });
    searchBoxEl.addEventListener('dragleave', () => searchBoxEl.classList.remove('is-drop-active'));
    searchBoxEl.addEventListener('drop', (e) => {
      searchBoxEl.classList.remove('is-drop-active');
      const f = Array.from(e.dataTransfer?.files || []).find(file => file.type && file.type.startsWith('image/'));
      if (f) { e.preventDefault(); launchPhotoOcr(f); }
    });
  }
  const offFocus = bus.on('search:focus', () => {
    inputEl.focus();
    inputEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  observeReveals(host);
  if (routeParams.archiveId) {
    setTimeout(() => {
      if (homeDisposed) return;
      const ok = workspace.replayArchive(routeParams.archiveId);
      if (ok) {
        const rec = window.WCLiving?.getProblemById ? window.WCLiving.getProblemById(routeParams.archiveId) : null;
        if (rec?.q) inputEl.value = rec.q;
        scrollToElement(host.querySelector('#askWorkspaceHost'), -84);
      } else { showToast('未在本机记录中找到该历史回答', 'info', 3500); }
    }, 40);
  } else if (routeParams.q) {
    setTimeout(() => { if (!homeDisposed) workspace.ask(routeParams.q); }, 40);
  }
  return () => {
    homeDisposed = true;
    clearTimeout(suggestTimer);
    if (voiceHandle) { try { voiceHandle.stop(); } catch {} voiceHandle = null; }
    statsIo?.disconnect();
    cockpitIo?.disconnect();
    passportIo?.disconnect();
    scenarioIo?.disconnect();
    narrowMq?.removeEventListener?.('change', syncSearchPlaceholder);
    try { workspace?.destroy?.(); } catch {}
    offQuickStats();
    offDbReady();
    offDbStatus();
    offSchool();
    offFocus();
    offTriggerAsk();
    offCockpitFocus();
    offPassportPk();
    cleanupDemo();
    cleanupWorkbench();
    cleanupMiniMap();
    cleanupCockpit?.();
    cleanupPassport?.();
    cleanupScenario?.();
  };
}
