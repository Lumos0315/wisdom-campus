import './styles/tokens.css';
import './styles/reset.css';
import './styles/base.css';
import './styles/motion.css';
import './styles/layout.css';
import './styles/components.css';
import { openCommandPalette } from './components/command-palette.js';
import { openSheetDialog } from './components/feedback.js';
import { closeEvidenceInspector } from './components/inspector-drawer.js';
import { mountNavigation } from './components/nav.js';
import { mountShowcaseTheater } from './components/showcase-theater.js';
import { APP_VERSION, fmtCount, getMetrics } from './data/metrics.js';
import { appState, bus, getSavedSchool } from './lib/bus.js';
import { fetchQuickStats, prefetchSchoolDirectory } from './lib/handbook-db.js';
import { applyThemePreference, attachAllSegmentedIndicators, getThemePreference, initSmoothScroll, refreshScrollTriggers, scrollToTopInstant } from './lib/master-ux.js';
import { syncCloudExtraTables } from './lib/supabase-extra.js';
import { renderHomePage } from './pages/home.js';
const VALID_VIEWS = new Set(['ask', 'discover', 'handbook', 'forum', 'plaza', 'timetable', 'me']);
let currentPageCleanup = null;
let mountSeq = 0;
function initThemeAndSchool() {
  applyThemePreference(getThemePreference(), { persist: false });
  appState.school = getSavedSchool();
}
function parseInitialRoute() {
  const searchParams = new URLSearchParams(window.location.search);
  const hashRaw = String(window.location.hash || '').replace(/^#\/?/, '').trim();
  const [hashView, hashQuery = ''] = hashRaw.split('?');
  const hashParams = new URLSearchParams(hashQuery);
  const q = hashParams.get('q') || searchParams.get('q') || '';
  const archiveId = hashParams.get('archive') || (q.startsWith('pa-') ? q : '');
  const viewParam = searchParams.get('view') || hashView || '';
  const tabParam = hashParams.get('tab') || searchParams.get('tab') || '';
  const pathname = String(window.location.pathname || '/').replace(/\/+$/, '') || '/';
  const isKnownPath = pathname === '/' || pathname === '/index.html' || pathname === '/eval' || pathname === '/eval/index.html' || pathname === '/transparency' || pathname === '/transparency/index.html';
  if (!viewParam && !q && !archiveId && !isKnownPath) {
    return { view: '404' };
  }
  if (!viewParam) return { view: 'ask', q: archiveId ? '' : q, archiveId };
  if (viewParam === 'toolbox') return { view: 'handbook', q };
  if (VALID_VIEWS.has(viewParam)) return { view: viewParam, tab: tabParam, q: archiveId ? '' : q, archiveId };
  return { view: '404' };
}
async function mountView({ view = 'ask', ...params }) {
  const mainEl = document.getElementById('wcMain');
  if (!mainEl) return;
  const seq = ++mountSeq;
  closeEvidenceInspector();
  if (typeof currentPageCleanup === 'function') { try { currentPageCleanup(); } catch {} currentPageCleanup = null; }
  appState.view = view;
  const targetHash = view === 'ask'
    ? (params.archiveId ? `#ask?q=${encodeURIComponent(params.archiveId)}` : (params.preserveHash ? window.location.hash : ''))
    : `#${view}`;
  if (window.location.hash !== targetHash && view !== '404') { try { history.replaceState(null, '', targetHash || window.location.pathname + window.location.search); } catch {} }
  const m = getMetrics();
  const titleMap = { ask: 'WisdomCampus｜问校规，直接给你官网原文', discover: '比学校 · 各校规定对比地图 · WisdomCampus', handbook: `政策手册与 ${m.toolCount} 个 AI 工具 · WisdomCampus`, forum: '问学长 · 校园经验与求助 · WisdomCampus', plaza: '问学长 · 校园动态与求助 · WisdomCampus', timetable: '单双周课表 · WisdomCampus', me: '我的 · 个人档案与设置 · WisdomCampus', 404: '页面未找到 · WisdomCampus' };
  document.title = titleMap[view] || titleMap.ask;
  mainEl.innerHTML = '';
  bus.emit('view:changed', view);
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
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openCommandPalette(); }
  });
  window.addEventListener('hashchange', () => { const r = parseInitialRoute(); if (r.view !== appState.view || r.archiveId) mountView(r); });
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
  initSmoothScroll();
  const navHost = document.getElementById('wcNavWrap');
  const tabbarHost = document.getElementById('wcTabbar');
  const drawerHost = document.getElementById('wcMobileDrawer');
  mountNavigation(navHost, tabbarHost, drawerHost);
  mountShowcaseTheater();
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
  setTimeout(() => { syncCloudExtraTables().catch(() => {}); }, 900);
}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap);
} else { bootstrap(); }
