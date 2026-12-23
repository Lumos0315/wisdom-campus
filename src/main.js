import './styles/tokens.css';
import './styles/reset.css';
import './styles/base.css';
import './styles/motion.css';
import './styles/layout.css';
import './styles/components.css';
import { openSheetDialog, showToast } from './components/feedback.js';
import { closeEvidenceInspector } from './components/inspector-opener.js';
import { mountNavigation } from './components/nav.js';
import { APP_VERSION, fmtCount, getMetrics } from './data/metrics.js';
import { appState, bus, getSavedSchool } from './lib/bus.js';
import { fetchQuickStats, prefetchSchoolDirectory } from './lib/handbook-db.js';
import { applyThemePreference, attachAllSegmentedIndicators, getThemePreference, initSmoothScroll, refreshScrollTriggers, scrollToTopInstant, toggleThemeWithTransition } from './lib/master-ux.js';
import { initNativeBridge } from './lib/native-bridge.js';
import { buildRouteHash, parseRouteFromLocation } from './lib/route-state.js';
import { renderHomePage } from './pages/home.js';
let currentPageCleanup = null;
let mountSeq = 0;
let lastMountedHash = '';
function initThemeAndSchool() {
  applyThemePreference(getThemePreference(), { persist: false });
  appState.school = getSavedSchool();
}
function parseInitialRoute() {
  return parseRouteFromLocation({
    search: window.location.search,
    hash: window.location.hash,
    pathname: window.location.pathname
  });
}
async function mountView({ view = 'ask', ...params }) {
  const mainEl = document.getElementById('wcMain');
  if (!mainEl) return;
  const seq = ++mountSeq;
  closeEvidenceInspector();
  if (typeof currentPageCleanup === 'function') { try { currentPageCleanup(); } catch {} currentPageCleanup = null; }
  appState.view = view;
  const targetHash = params.preserveHash ? (window.location.hash || '') : buildRouteHash({ view, ...params });
  if (window.location.hash !== targetHash && view !== '404') { try { history.replaceState(null, '', targetHash || window.location.pathname + window.location.search); } catch {} }
  lastMountedHash = window.location.hash || '';
  const m = getMetrics();
  const titleMap = { ask: 'WisdomCampus｜问校规，直接给你官网原文', discover: '比学校 · 各校规定对比地图 · WisdomCampus', handbook: `政策手册与 ${m.toolCount} 个 AI 工具 · WisdomCampus`, forum: '问学长 · 校园经验与求助 · WisdomCampus', plaza: '问学长 · 校园动态与求助 · WisdomCampus', timetable: '单双周课表 · WisdomCampus', me: '我的 · 个人档案与设置 · WisdomCampus', 404: '页面未找到 · WisdomCampus' };
  document.title = titleMap[view] || titleMap.ask;
  mainEl.innerHTML = '';
  bus.emit('view:changed', view);
  try {
    if (view === 'ask') {
      currentPageCleanup = renderHomePage(mainEl, params);
    } else if (view === 'discover') {
      const { renderDiscoverPage } = await import('./pages/discover.js');
      if (seq !== mountSeq) return;
      currentPageCleanup = renderDiscoverPage(mainEl, params);
    } else if (view === 'handbook') {
      const { renderHandbookPage } = await import('./pages/handbook.js');
      if (seq !== mountSeq) return;
      currentPageCleanup = renderHandbookPage(mainEl, params);
    } else if (view === 'forum' || view === 'plaza') {
      const mod = await import('./pages/community-views.js');
      if (seq !== mountSeq) return;
      currentPageCleanup = (view === 'plaza' ? mod.renderPlazaPage : mod.renderForumPage)(mainEl, params);
    } else if (view === 'timetable') {
      const { renderTimetablePage } = await import('./pages/timetable.js');
      if (seq !== mountSeq) return;
      currentPageCleanup = renderTimetablePage(mainEl, params);
    } else if (view === 'me') {
      const { renderMePage } = await import('./pages/me.js');
      if (seq !== mountSeq) return;
      currentPageCleanup = renderMePage(mainEl, params);
    } else {
      const { renderNotFoundPage } = await import('./pages/not-found.js');
      if (seq !== mountSeq) return;
      renderNotFoundPage(mainEl);
    }
  } catch {
    if (seq !== mountSeq) return;
    mainEl.innerHTML = `<div class="wc-page page-shell-pad"><div class="wc-container"><div class="wc-card stack-sm" role="alert"><h2 class="title-2">页面模块加载失败</h2><p class="body-6 muted">可能处于离线状态或网络波动，当前页面资源未能加载。你可以重试或返回首页使用已缓存内容。</p><div class="row-wrap"><button type="button" class="btn primary sm" id="wcViewRetryBtn">重新加载</button><button type="button" class="btn ghost sm" id="wcViewHomeBtn">返回首页</button></div></div></div></div>`;
    mainEl.querySelector('#wcViewRetryBtn')?.addEventListener('click', () => mountView({ view, ...params }));
    mainEl.querySelector('#wcViewHomeBtn')?.addEventListener('click', () => mountView({ view: 'ask' }));
  }
  scrollToTopInstant();
  requestAnimationFrame(() => { attachAllSegmentedIndicators(mainEl); refreshScrollTriggers(); });
}
function wireGlobalFooterAndShortcuts() {
  document.querySelectorAll('[data-footer-nav]').forEach(btn => {
    btn.addEventListener('click', () => {
      const view = btn.getAttribute('data-footer-nav');
      const tab = btn.getAttribute('data-footer-tab') || '';
      mountView(tab ? { view, tab } : { view });
    });
  });
  document.getElementById('footerPrivacyBtn')?.addEventListener('click', () => {
    openSheetDialog({
      id: 'wcPrivacyDialog',
      title: '隐私与数据说明',
      bodyHtml: `
        <p class="body-3">浏览与提问不需要注册，我们绝不向学生索要手机号、身份证号或学号。</p><p class="body-6 muted">提问与发帖前会自动替换手机号、邮箱、学号与寝室门牌；涉及心理危机与健康求助时，由本地安全规则优先提供 24 小时免费心理热线，绝不上传公开区。</p><p class="body-6 muted">课表、历史查询记录默认只保存在你的浏览器本地，可随时导出备份或一键清空。</p>
      `,
      footerHtml: `
        <a class="btn ghost sm" href="./transparency/#data-manifest" target="_blank" rel="noopener">查看完整数据清单</a> <form method="dialog"><button class="btn primary sm" value="ok">我知道了</button></form>
      `
    });
  });
  document.getElementById('footerTermsBtn')?.addEventListener('click', () => {
    const m = getMetrics();
    const schoolStr = m.totalSchools ? `${m.totalSchools} 所高校` : '多所高校';
    openSheetDialog({
      id: 'wcTermsDialog',
      title: '来源口径与免责声明',
      bodyHtml: `
        <p class="body-3">本站整理的${schoolStr}公开规定均保留来源渠道、核验日期与官网直达链接；断网时只展示已缓存的记录，绝不编造条款。</p><p class="body-6 muted">高校细则可能随学期调整；涉及保研、转专业、缓考、资助与学籍处分等重要事项，请务必点击「官网原文」或联系本校教务处作最终确认。</p>
      `,
      footerHtml: `<form method="dialog"><button class="btn primary sm" value="ok">同意并关闭</button></form>`
    });
  });
  const openShortcutsDialog = () => {
    openSheetDialog({
      id: 'wcShortcutsDialog',
      title: '键盘快捷键与斜杠指令',
      bodyHtml: `
        <div class="stack-md">
          <div class="stack-xs">
            <strong class="title-4">全局快捷键</strong>
            <div class="kbd-grid">
              <div class="kbd-row"><span class="row-sm"><kbd class="wc-kbd">⌘K</kbd> / <kbd class="wc-kbd">Ctrl K</kbd></span><span class="caption-3">打开快捷跳转与指令面板</span></div>
              <div class="kbd-row"><kbd class="wc-kbd">/</kbd><span class="caption-3">快速聚焦首页查校规输入框</span></div>
              <div class="kbd-row"><kbd class="wc-kbd">Alt + T</kbd><span class="caption-3">一键切换暖纸亮色 / 暖墨暗色</span></div>
              <div class="kbd-row"><kbd class="wc-kbd">?</kbd><span class="caption-3">打开本快捷键速查弹层</span></div>
              <div class="kbd-row"><kbd class="wc-kbd">Esc</kbd><span class="caption-3">关闭抽屉、弹层或收起剧场</span></div>
            </div>
          </div>
          <div class="stack-xs pt-sm border-t">
            <strong class="title-4">快捷斜杠指令（在 ⌘K 面板内输入）</strong>
            <div class="kbd-grid">
              <div class="kbd-row"><code class="wc-kbd">/demo</code><span class="caption-3">开启 60 秒 4 幕实测剧场</span></div>
              <div class="kbd-row"><code class="wc-kbd">/pk</code><span class="caption-3">发起双校 8 维校规护照 PK</span></div>
              <div class="kbd-row"><code class="wc-kbd">/factcheck</code><span class="caption-3">打开 AI 幻觉照妖镜打假台</span></div>
              <div class="kbd-row"><code class="wc-kbd">/simulate</code><span class="caption-3">打开资格决策沙盘推演</span></div>
              <div class="kbd-row"><code class="wc-kbd">/notice</code><span class="caption-3">粘贴群通知核验并拆清单</span></div>
              <div class="kbd-row"><code class="wc-kbd">/radar</code><span class="caption-3">直达双校六维政策体检雷达</span></div>
              <div class="kbd-row"><code class="wc-kbd">/screen</code><span class="caption-3">打开 365 校政策条件反向选校筛查</span></div>
              <div class="kbd-row"><code class="wc-kbd">/report</code><span class="caption-3">生成 2–4 校政策深度调研报告</span></div>
              <div class="kbd-row"><code class="wc-kbd">/calendar</code><span class="caption-3">打开本校学年政策日历并导出 .ics 提醒</span></div>
              <div class="kbd-row"><code class="wc-kbd">/backup</code><span class="caption-3">直达全站本机数据一键打包与恢复</span></div>
            </div>
          </div>
        </div>
      `,
      footerHtml: `<form method="dialog"><button class="btn primary sm" value="ok">我知道了</button></form>`
    });
  };
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      import('./components/command-palette.js').then(m => m.openCommandPalette()).catch(() => {
        showToast('快捷指令面板加载失败（可能处于离线状态）', 'error');
      });
      return;
    }
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 't') {
      e.preventDefault();
      const next = toggleThemeWithTransition();
      showToast(next === 'dark' ? '已切换为暖墨暗色' : '已切换为暖纸亮色', 'info', 1800);
      return;
    }
    const active = document.activeElement;
    const isEditing = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT' || active.isContentEditable);
    if (isEditing || document.querySelector('dialog[open]') || document.getElementById('wcInspectorBackdrop')) return;
    if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      if (appState.view !== 'ask') {
        mountView({ view: 'ask' }).then(() => setTimeout(() => bus.emit('search:focus'), 60));
      } else {
        bus.emit('search:focus');
      }
    } else if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      openShortcutsDialog();
    }
  });
  window.addEventListener('hashchange', () => {
    const curHash = window.location.hash || '';
    if (curHash === lastMountedHash) return;
    const r = parseInitialRoute();
    mountView({ ...r, preserveHash: true });
  });
}
function syncFooterMetrics() {
  const m = getMetrics();
  const verEl = document.getElementById('footerVersionTag');
  if (verEl) verEl.textContent = `v${APP_VERSION}`;
  const hbBtn = document.getElementById('footerHandbookBtn');
  if (hbBtn) hbBtn.textContent = `政策手册与 ${m.toolCount} 个 AI 工具`;
  const metaEl = document.getElementById('footerLiveMeta');
  if (!metaEl) return;
  if (appState.dbStatus === 'offline') { metaEl.textContent = '当前离线 · 只显示本机已缓存内容'; return; }
  if (m.totalAnswers && m.totalSchools) {
    metaEl.textContent = `已同步 ${fmtCount(m.totalSchools)} 所高校 · ${fmtCount(m.totalAnswers)} 条公开规定`;
  } else { metaEl.textContent = '正在同步全国高校公开规定…'; }
}
function bootstrap() {
  document.documentElement.classList.add('js-ready');
  initThemeAndSchool();
  initNativeBridge({
    onCloseInspector: closeEvidenceInspector,
    onNavigateHome: () => mountView({ view: 'ask' })
  });
  initSmoothScroll();
  const navHost = document.getElementById('wcNavWrap');
  const tabbarHost = document.getElementById('wcTabbar');
  const drawerHost = document.getElementById('wcMobileDrawer');
  mountNavigation(navHost, tabbarHost, drawerHost);
  let theaterMounted = false;
  let theaterPromise = null;
  const ensureShowcaseTheater = async () => {
    if (theaterMounted) return;
    if (!theaterPromise) {
      theaterPromise = import('./components/showcase-theater.js')
        .then(mod => {
          if (!theaterMounted) {
            mod.mountShowcaseTheater();
            theaterMounted = true;
          }
        })
        .catch(() => { theaterPromise = null; });
    }
    return theaterPromise;
  };
  bus.on('showcase:start', (opts) => {
    if (theaterMounted) return;
    ensureShowcaseTheater().then(() => { if (theaterMounted) bus.emit('showcase:start', opts); });
  });
  bus.on('showcase:open', () => {
    if (theaterMounted) return;
    ensureShowcaseTheater().then(() => { if (theaterMounted) bus.emit('showcase:open'); });
  });
  if (typeof requestIdleCallback === 'function') requestIdleCallback(() => ensureShowcaseTheater(), { timeout: 1500 });
  else setTimeout(() => ensureShowcaseTheater(), 600);
  bus.on('navigate', (payload) => mountView(payload || { view: 'ask' }));
  bus.on('stats:quick', syncFooterMetrics);
  bus.on('db:ready', syncFooterMetrics);
  bus.on('db:status', syncFooterMetrics);
  syncFooterMetrics();
  wireGlobalFooterAndShortcuts();
  const initial = parseInitialRoute();
  mountView(initial);
  fetchQuickStats().catch(() => {});
  setTimeout(() => { prefetchSchoolDirectory(); }, 450);
  setTimeout(() => { import('./lib/supabase-extra.js').then(m => m.syncCloudExtraTables()).catch(() => {}); }, 900);
  import('./lib/pwa-register.js').then(m => m.initPwaRuntime()).catch(() => {});
}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else { bootstrap(); }
