/* ==========================================================================
   WisdomCampus · 「批注本」4 幕首页 (home.js)
   第 1 幕：非对称左文右演示 Hero（左：标题+融合搜索条；右：自动播放答案→原文演示）
   工作台：文章式问答结果 + 右栏页边批注（提交查询后直接展开）
   第 2 幕：同一件事，三校并排批注对照（悬停角标预览原文）
   第 3 幕：按身份找清单（非对称拼贴，无等高模板卡片）
   第 4 幕：可信度证明（大号衬线数字 + 极简全国点阵小地图）
   ========================================================================== */

import { mountAskWorkspace } from '../components/ai-answer.js';
import { showToast } from '../components/feedback.js';
import { mountHeroDemo } from '../components/hero-demo.js';
import { mountHeroWorkbench } from '../components/hero-workbench.js';
import { mountScenarioSection } from '../components/scenario-guide.js';
import { openSchoolSwitcherDialog } from '../components/school-switcher.js';
import { CITY_COORDS, coordsForCity, loadChinaProvincesGeo } from '../data/city-coords.js';
import { MAP_THEME_PALETTE } from '../data/map-palette.js';
import { fmtCount, getMetrics } from '../data/metrics.js';
import { appState, bus, esc } from '../lib/bus.js';
import { getSchoolCompletenessList, getSchoolPickerList, getSearchSuggestions, isHandbookCacheLive, loadAllHandbookAnswers } from '../lib/handbook-db.js';
import { iconSvg } from '../lib/icons.js';
import { scrollToElement } from '../lib/master-ux.js';
import { observeReveals } from '../lib/motion.js';
import { startVoiceInput } from '../lib/speech-ocr.js';

const HERO_SAMPLES = [
  { label: '西藏大学 宿舍能不能养猫', query: '西藏大学 宿舍能不能养猫' },
  { label: '华南农业大学 转专业要什么条件', query: '华南农业大学 转专业要什么条件' },
  { label: '清华 vs 浙大 缓考怎么申请', query: '清华 vs 浙大 缓考怎么申请' },
  { label: '四六级怎么报名', query: '四六级怎么报名' }
];

/* 第 4 屏：单色极简全国高校点阵小地图（惰性加载 ECharts + 容器 0 宽兜底重绘） */
function mountMiniDotMap(el) {
  if (!el) return () => {};
  let chart = null;
  let disposed = false;
  let hasDrawn = false;
  let pendingDraw = false;
  let ro = null;

  const draw = async () => {
    if (disposed || !el.isConnected) return;
    // 容器宽度为 0 时绝不直接放弃，挂起并在有宽度时立即补绘
    if (el.clientWidth === 0 || el.clientHeight === 0) {
      pendingDraw = true;
      return;
    }
    pendingDraw = false;
    try {
      const [echarts, geo] = await Promise.all([
        import('echarts'),
        loadChinaProvincesGeo()
      ]);
      if (disposed || !el.isConnected) return;
      if (el.clientWidth === 0 || el.clientHeight === 0) {
        pendingDraw = true;
        return;
      }
      if (!echarts.getMap('wc_china_provinces')) {
        echarts.registerMap('wc_china_provinces', geo);
      }
      if (!chart) chart = echarts.init(el);

      const isDark = appState.theme === 'dark';
      const theme = isDark ? MAP_THEME_PALETTE.dark : MAP_THEME_PALETTE.light;

      // 优先使用全量 365 校轻量目录（含西藏/新疆/青海/西南全部真实城市），绝不再只截取前 48 个东部城市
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
        ? Array.from(citySet.values()).map(v => ({
            name: v.name,
            value: [v.coords[0], v.coords[1], v.count]
          }))
        : Object.entries(CITY_COORDS).map(([name, c]) => ({
            name,
            value: [c[0], c[1], 1]
          }));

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
          itemStyle: {
            color: theme.flightLine,
            opacity: 0.85
          },
          data: scatterData
        }]
      });
      hasDrawn = true;
      chart.resize();
    } catch {}
  };

  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => {
      if (disposed || !el.isConnected) return;
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        if (pendingDraw || !hasDrawn) draw();
        else if (chart) chart.resize();
      }
    });
    ro.observe(el);
  }

  let io = null;
  if (typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) {
        draw();
        io.disconnect();
      }
    }, { rootMargin: '200px' });
    io.observe(el);
  } else {
    draw();
  }

  const offTheme = bus.on('theme:change', draw);
  const offReady = bus.on('db:ready', draw);
  const onResize = () => {
    if (disposed || !el.isConnected) return;
    if (el.clientWidth > 0 && (pendingDraw || !hasDrawn)) draw();
    else if (chart) chart.resize();
  };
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
    <div class="wc-page page-enter">
      <!-- ==================== 第 1 幕：非对称左文右演示 Hero ==================== -->
      <section class="editorial-hero" aria-label="校园规定查询与原文演示">
        <div class="wc-container">
          <div class="hero-split">
            <div class="hero-left">
              <div class="editorial-kicker">
                <span class="editorial-kicker-dot"></span>
                <span>全国高校公开校规批注本</span>
              </div>

              <h1 class="heading-1">
                <span class="line-mask"><span>问校规，直接给你</span></span>
                <span class="line-mask"><span>学校官网原文</span></span>
              </h1>

              <p class="editorial-hero-sub" id="heroSubCopy">
                收录全国高校教务处与学生处公开规定。查得到就附原文链接与核验日期，查不到如实说明。
              </p>

              <!-- 一体化搜索条（移动端紧凑单行，零截断 placeholder） -->
              <div class="hero-command-wrap">
                <div class="wc-search-shell">
                  <form class="wc-search-box" id="heroSearchForm" autocomplete="off">
                    <button type="button" class="search-scope-pill" id="heroScopeBtn" title="切换查询学校范围">
                      ${iconSvg('map-pin', 'sm')}
                      <span id="heroScopeLabel">${esc(appState.school || (getMetrics().totalSchools ? `${getMetrics().totalSchools} 校` : '全部高校'))}</span>
                    </button>
                    <label class="sr-only" for="heroSearchInput">输入你想问的校园规定或校名</label>
                    <input
                      id="heroSearchInput"
                      class="wc-search-input"
                      type="search"
                      placeholder="例如：转专业要什么条件"
                      value="${esc(routeParams.q || '')}"
                    >
                    <div class="wc-search-tools">
                      <button type="button" class="btn quiet icon-only" id="heroVoiceBtn" title="语音输入" aria-label="语音输入问题">
                        ${iconSvg('mic', 'sm')}
                      </button>
                      <button type="button" class="btn quiet icon-only" id="heroPhotoBtn" title="拍照提问" aria-label="拍照识别">
                        ${iconSvg('camera', 'sm')}
                      </button>
                    </div>
                    <button type="submit" class="btn primary wc-search-submit" id="heroAskBtn">
                      ${iconSvg('search', 'sm')}
                      <span>查一下</span>
                    </button>
                  </form>
                  <div class="wc-suggest-list" id="heroSuggestList" role="listbox" aria-label="搜索建议"></div>
                </div>

                <!-- 可点文字示例链接（不再堆 3 个方框按钮） -->
                <div class="hero-sample-row" role="group" aria-label="推荐示例问题">
                  <span class="caption-5">试试：</span>
                  ${HERO_SAMPLES.map((s, idx) => `
                    ${idx > 0 ? '<span class="meta-sep" aria-hidden="true">·</span>' : ''}
                    <button type="button" class="hero-sample-link" data-quick-q="${esc(s.query)}">${esc(s.label)}</button>
                  `).join('')}
                </div>

                <!-- 离线诚实提醒 -->
                <div class="offline-banner" id="heroOfflineBanner" hidden>
                  <div>
                    <strong class="title-4 text-danger">当前处于离线状态</strong>
                    <div class="caption-4 mt-xs" id="heroOfflineMsg">断网时只展示已缓存的内容，不会编造学校规定。恢复网络后点击重试。</div>
                  </div>
                  <button type="button" class="btn primary sm" id="heroRetryDbBtn">重新连接</button>
                </div>
              </div>
            </div>

            <!-- 右侧：招牌“答案 → 官网原文”自动演示 -->
            <div class="hero-right" id="heroDemoHost"></div>
          </div>

          <!-- 提交查询后直接展开的文章式结果工作台 -->
          <div id="askWorkspaceHost"></div>
        </div>
      </section>

      <!-- ==================== 第 2 幕：同一问题，三所学校并排批注对照 ==================== -->
      <section class="wc-section reveal-block" aria-label="同题三校规定对照">
        <div class="wc-container" id="heroWorkbenchHost"></div>
      </section>

      <!-- ==================== 第 3 幕：按身份找清单（非对称拼贴） ==================== -->
      <section class="wc-section reveal-block" aria-label="按校园身份快速核对">
        <div class="wc-container" id="scenarioSectionHost"></div>
      </section>

      <!-- ==================== 第 4 幕：可信度证明（大号数字 + 极简全国点阵小地图） ==================== -->
      <section class="monument-stats reveal-block" aria-label="公开数据与覆盖范围">
        <div class="wc-container">
          <div class="wc-section-head">
            <div>
              <span class="editorial-kicker"><span class="editorial-kicker-dot"></span>每一条都可核验</span>
              <h2 class="heading-2 mt-xs">数字每天自动更新，点开都能看到来源</h2>
            </div>
            <a class="btn link caption-3" href="./transparency/" target="_blank" rel="noopener">查看公开透明账本 ${iconSvg('arrow-up-right', 'sm')}</a>
          </div>

          <div class="trust-proof-layout">
            <div class="monument-grid">
              <div class="monument-cell">
                <span class="caption-4">公开有效规定</span>
                <strong class="monument-val" id="statAnswers">同步中</strong>
                <span class="caption-5">每条均标注来源与核验日期</span>
              </div>
              <div class="monument-cell">
                <span class="caption-4">覆盖全国高校</span>
                <strong class="monument-val" id="statSchools">同步中</strong>
                <span class="caption-5" id="statCitiesHint">覆盖全国主要高校城市</span>
              </div>
              <div class="monument-cell">
                <span class="caption-4">可跨校对比议题</span>
                <strong class="monument-val" id="statTopics">同步中</strong>
                <span class="caption-5">同题并排查看各校差异</span>
              </div>
              <div class="monument-cell">
                <span class="caption-4" id="statLinkLabel">通用指引目录</span>
                <strong class="monument-val" id="statLinkRatio">${getMetrics().catalogTopics || 247}</strong>
                <span class="caption-5" id="statAbHint">覆盖新生报到至毕业离校全周期</span>
              </div>
            </div>

            <div class="mini-map-card" id="homeMiniMapCard" role="button" tabindex="0" aria-label="前往全国高校分布地图">
              <div class="row-between">
                <span class="caption-3 text-primary"><strong>全国高校分布</strong></span>
                <span class="caption-4 text-accent">打开完整地图 ${iconSvg('arrow-right', 'sm')}</span>
              </div>
              <div class="mini-map-canvas" id="homeMiniMapCanvas"></div>
            </div>
          </div>
        </div>
      </section>
    </div>
  `;

  const inputEl = host.querySelector('#heroSearchInput');
  const suggestEl = host.querySelector('#heroSuggestList');
  const formEl = host.querySelector('#heroSearchForm');
  const scopeLabel = host.querySelector('#heroScopeLabel');

  // 窄屏（<= 480px）自动切精简占位符，彻底避免 390px 手机端末尾半个字截断
  const narrowMq = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(max-width: 480px)') : null;
  const syncSearchPlaceholder = () => {
    if (!inputEl) return;
    inputEl.placeholder = narrowMq?.matches ? '搜校规：转专业、四六级' : '例如：转专业要什么条件';
  };
  syncSearchPlaceholder();
  narrowMq?.addEventListener?.('change', syncSearchPlaceholder);
  const offlineBanner = host.querySelector('#heroOfflineBanner');
  const offlineMsg = host.querySelector('#heroOfflineMsg');
  const workspace = mountAskWorkspace(host.querySelector('#askWorkspaceHost'));
  const cleanupDemo = mountHeroDemo(host.querySelector('#heroDemoHost'));
  const cleanupWorkbench = mountHeroWorkbench(host.querySelector('#heroWorkbenchHost'));
  const cleanupMiniMap = mountMiniDotMap(host.querySelector('#homeMiniMapCanvas'));
  mountScenarioSection(host.querySelector('#scenarioSectionHost'));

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
      // 严守完整句子，彻底消除「： 条可直接打开官网原文」缺字问题
      if (subEl) {
        if (m.linkRatio && Number(m.linkRatio) > 0) {
          subEl.innerHTML = `已收录 <strong class="tabular">${sTxt}</strong> 所高校、<strong class="tabular">${aTxt}</strong> 条公开规定，其中 <strong class="tabular">${m.linkRatio}%</strong> 可直接打开官网原文。查不到就如实说明。`;
        } else {
          subEl.innerHTML = `已收录 <strong class="tabular">${sTxt}</strong> 所高校、<strong class="tabular">${aTxt}</strong> 条公开规定。查得到就附官网出处，查不到就如实说明。`;
        }
      }
      host.querySelector('#statAnswers').textContent = aTxt;
      host.querySelector('#statSchools').textContent = sTxt;
      if (m.totalTopics) host.querySelector('#statTopics').textContent = String(m.totalTopics);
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

  /* 搜索建议 */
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
      <button type="button" class="wc-suggest-item" data-sg-idx="${idx}" role="option">
        <span>${esc(it.label)}</span>
        <span class="caption-5">${esc(it.meta || '')}</span>
      </button>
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
      const items = await getSearchSuggestions(val);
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
    } else {
      return;
    }
    suggestEl.querySelectorAll('.wc-suggest-item').forEach((n, i) => {
      n.setAttribute('aria-selected', i === activeSuggestIdx ? 'true' : 'false');
    });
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

  formEl.addEventListener('submit', (e) => {
    e.preventDefault();
    runAsk(inputEl.value);
  });

  host.querySelectorAll('[data-quick-q]').forEach(btn => {
    btn.addEventListener('click', () => runAsk(btn.getAttribute('data-quick-q')));
  });

  const offTriggerAsk = bus.on('home:trigger-ask', (q) => runAsk(q));

  /* 语音输入 */
  const voiceBtn = host.querySelector('#heroVoiceBtn');
  let voiceHandle = null;
  voiceBtn.addEventListener('click', () => {
    if (voiceHandle) { voiceHandle.stop(); voiceHandle = null; return; }
    showToast('正在听你说话…', 'info', 2500);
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
  });

  /* 拍照提问 */
  host.querySelector('#heroPhotoBtn').addEventListener('click', () => {
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.accept = 'image/*';
    picker.onchange = () => {
      const f = picker.files?.[0];
      if (!f) return;
      showToast(`已载入「${f.name}」，请输入关键词直接查询对应规定`, 'info', 3500);
      inputEl.focus();
    };
    picker.click();
  });

  const offFocus = bus.on('search:focus', () => {
    inputEl.focus();
    inputEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  observeReveals(host);

  if (routeParams.archiveId) {
    setTimeout(() => {
      const ok = workspace.replayArchive(routeParams.archiveId);
      if (ok) {
        const rec = window.WCLiving?.getProblemById ? window.WCLiving.getProblemById(routeParams.archiveId) : null;
        if (rec?.q) inputEl.value = rec.q;
        scrollToElement(host.querySelector('#askWorkspaceHost'), -84);
      } else {
        showToast('未在本机记录中找到该历史回答', 'info', 3500);
      }
    }, 40);
  } else if (routeParams.q) {
    setTimeout(() => workspace.ask(routeParams.q), 40);
  }

  return () => {
    narrowMq?.removeEventListener?.('change', syncSearchPlaceholder);
    try { workspace?.destroy?.(); } catch {}
    offQuickStats();
    offDbReady();
    offDbStatus();
    offSchool();
    offFocus();
    offTriggerAsk();
    cleanupDemo();
    cleanupWorkbench();
    cleanupMiniMap();
  };
}
