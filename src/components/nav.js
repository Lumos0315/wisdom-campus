import { getMetrics } from '../data/metrics.js';
import { appState, bus, esc } from '../lib/bus.js';
import { iconSvg } from '../lib/icons.js';
import { toggleThemeWithTransition } from '../lib/master-ux.js';
import { showToast } from './feedback.js';
import { openSchoolSwitcherDialog } from './school-switcher-opener.js';
const CMD_KEY = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(
  (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || navigator.userAgent || ''
) ? '⌘K' : 'Ctrl K';
const PRIMARY_NAV = [
  { id: 'ask', label: '查政策', icon: 'search' },
  { id: 'discover', label: '比学校', icon: 'map' },
  { id: 'forum', label: '问学长', icon: 'chat' },
  { id: 'me', label: '我的', icon: 'user' }
];
const EXTRA_NAV = [
  { id: 'handbook', label: '全部政策手册与 AI 工具', icon: 'book' },
  { id: 'timetable', label: '单双周课表', icon: 'calendar' }
];
function normalizeNavView(view) {
  if (view === 'plaza') return 'forum';
  if (view === 'timetable') return 'me';
  if (view === 'handbook') return 'ask';
  return view;
}
export function mountNavigation(navHost, tabbarHost, drawerHost) {
  if (!navHost || !tabbarHost || !drawerHost) return;
  let drawerOpen = false;
  const schoolLabelText = () => {
    if (appState.school) return appState.school;
    const total = getMetrics().totalSchools;
    return total ? `全国 ${total} 校` : '全部高校';
  };
  navHost.innerHTML = `
    <div class="wc-scroll-progress" id="wcScrollProgress" aria-hidden="true"></div>
    <div class="wc-nav-capsule"><a href="#ask" class="wc-brand" data-nav="ask" aria-label="WisdomCampus 首页"><span class="wc-brand-mark" aria-hidden="true">知<sup class="wc-brand-sup">1</sup></span> <span class="wc-brand-name">WisdomCampus</span> </a> <nav class="wc-nav-links" aria-label="主导航">
        ${PRIMARY_NAV.map(item => `
          <button type="button" class="wc-nav-link" data-nav="${item.id}"><span>${esc(item.label)}</span> </button>
        `).join('')}
      </nav><div class="wc-nav-actions"><button type="button" class="wc-demo-pill" id="navShowcaseBtn" aria-label="开启 60 秒沉浸式实测剧场"><span class="showcase-live-dot" aria-hidden="true"></span><span>60s 实测</span></button><button type="button" class="wc-school-pill" id="navSchoolBtn" aria-label="切换当前学校">
          ${iconSvg('map-pin', 'sm')}
          <span id="navSchoolLabel">${esc(schoolLabelText())}</span> </button> <button type="button" class="wc-cmd-trigger" id="navCmdBtn" aria-label="打开快捷命令">
          ${iconSvg('search', 'sm')}
          <span>快捷跳转</span> <kbd class="wc-kbd">${CMD_KEY}</kbd> </button> <button type="button" class="wc-theme-toggle" id="navThemeBtn" title="切换暖墨暗色" aria-label="切换暖墨暗色">${iconSvg(appState.theme === 'dark' ? 'sun' : 'moon', 'sm')}</button> <button type="button" class="wc-menu-toggle" id="navMenuToggle" aria-expanded="false" aria-controls="wcMobileDrawer" aria-label="打开更多菜单"><span class="wc-menu-lines"><i></i><i></i></span> </button> </div></div>
  `;
  tabbarHost.innerHTML = PRIMARY_NAV.map(t => `
    <button type="button" class="wc-tab-btn" data-nav="${t.id}">
      ${iconSvg(t.icon, 'sm')}
      <span>${esc(t.label)}</span> </button>
  `).join('');
  drawerHost.innerHTML = `
    <div class="drawer-head"><span class="drawer-head-title"><span class="wc-brand-mark" aria-hidden="true">知<sup class="wc-brand-sup">1</sup></span> WisdomCampus</span><button type="button" class="btn quiet icon-only" id="drawerCloseBtn" aria-label="关闭菜单">${iconSvg('x', 'sm')}</button></div>
    <div class="drawer-links"><div class="caption-4">主要功能</div>
      ${PRIMARY_NAV.map(t => `
        <button type="button" class="drawer-link" data-drawer-nav="${t.id}"><span class="row-sm">${iconSvg(t.icon, 'sm')} ${esc(t.label)}</span>
          ${iconSvg('chevron-right', 'sm')}
        </button>
      `).join('')}
      <div class="caption-4 mt-md">更多工具</div>
      ${EXTRA_NAV.map(t => `
        <button type="button" class="drawer-link" data-drawer-nav="${t.id}"><span class="row-sm">${iconSvg(t.icon, 'sm')} ${esc(t.label)}</span>
          ${iconSvg('chevron-right', 'sm')}
        </button>
      `).join('')}
      <button type="button" class="drawer-link" id="drawerShowcaseBtn"><span class="row-sm">${iconSvg('sparkles', 'sm')} 60 秒实测剧场</span> ${iconSvg('chevron-right', 'sm')}</button>
    </div><div class="row-wrap"><button type="button" class="btn ghost flex-1" id="drawerCmdBtn">快捷跳转</button> <button type="button" class="btn ghost flex-1" id="drawerThemeBtn">切换深浅外观</button> </div>
  `;
  const syncDrawer = () => {
    drawerHost.classList.toggle('open', drawerOpen);
    drawerHost.setAttribute('aria-hidden', drawerOpen ? 'false' : 'true');
    document.body.classList.toggle('wc-drawer-open', drawerOpen);
    const toggleBtn = navHost.querySelector('#navMenuToggle');
    if (toggleBtn) toggleBtn.setAttribute('aria-expanded', drawerOpen ? 'true' : 'false');
    document.body.style.overflow = drawerOpen ? 'hidden' : '';
  };
  const syncActiveState = () => {
    const activeId = normalizeNavView(appState.view);
    navHost.querySelectorAll('.wc-nav-link[data-nav]').forEach(el => {
      const on = el.getAttribute('data-nav') === activeId;
      el.classList.toggle('is-active', on);
      if (on) el.setAttribute('aria-current', 'page');
      else el.removeAttribute('aria-current');
    });
    tabbarHost.querySelectorAll('.wc-tab-btn[data-nav]').forEach(el => {
      const on = el.getAttribute('data-nav') === activeId;
      el.classList.toggle('is-active', on);
      if (on) el.setAttribute('aria-current', 'page');
      else el.removeAttribute('aria-current');
    });
    drawerHost.querySelectorAll('.drawer-link[data-drawer-nav]').forEach(el => {
      const id = el.getAttribute('data-drawer-nav');
      const on = id === appState.view || id === activeId;
      el.classList.toggle('is-active', on);
    });
  };
  const syncSchoolLabel = () => { const lbl = navHost.querySelector('#navSchoolLabel'); if (lbl) lbl.textContent = schoolLabelText(); };
  const syncThemeLabel = () => {
    const isDark = appState.theme === 'dark';
    const label = isDark ? '切回暖纸亮色' : '切换暖墨暗色';
    const drawerBtn = drawerHost.querySelector('#drawerThemeBtn');
    if (drawerBtn) drawerBtn.textContent = label;
    const navThemeBtn = navHost.querySelector('#navThemeBtn');
    if (navThemeBtn) {
      navThemeBtn.innerHTML = iconSvg(isDark ? 'sun' : 'moon', 'sm');
      navThemeBtn.setAttribute('title', label);
      navThemeBtn.setAttribute('aria-label', label);
    }
  };
  navHost.querySelectorAll('[data-nav]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      bus.emit('navigate', { view: el.getAttribute('data-nav') });
    });
  });
  tabbarHost.querySelectorAll('[data-nav]').forEach(btn => {
    btn.addEventListener('click', () => {
      drawerOpen = false;
      syncDrawer();
      bus.emit('navigate', { view: btn.getAttribute('data-nav') });
    });
  });
  drawerHost.querySelectorAll('[data-drawer-nav]').forEach(btn => {
    btn.addEventListener('click', () => {
      drawerOpen = false;
      syncDrawer();
      bus.emit('navigate', { view: btn.getAttribute('data-drawer-nav') });
    });
  });
  navHost.querySelector('#navShowcaseBtn')?.addEventListener('click', () => bus.emit('showcase:start', { step: 0 }));
  navHost.querySelector('#navSchoolBtn')?.addEventListener('click', () => { openSchoolSwitcherDialog(() => syncSchoolLabel()); });
  navHost.querySelector('#navCmdBtn')?.addEventListener('click', () => { import('./command-palette.js').then(m => m.openCommandPalette()).catch(() => showToast('快捷指令面板加载失败（可能处于离线状态）', 'error')); });
  navHost.querySelector('#navThemeBtn')?.addEventListener('click', () => { toggleThemeWithTransition(); syncThemeLabel(); });
  const progressEl = navHost.querySelector('#wcScrollProgress');
  if (progressEl && typeof window !== 'undefined') {
    const syncProgress = () => {
      const doc = document.documentElement;
      const max = Math.max(1, doc.scrollHeight - window.innerHeight);
      const ratio = Math.max(0, Math.min(1, window.scrollY / max));
      progressEl.style.transform = `scaleX(${ratio.toFixed(4)})`;
    };
    window.addEventListener('scroll', syncProgress, { passive: true });
    window.addEventListener('resize', syncProgress, { passive: true });
    syncProgress();
  }
  navHost.querySelector('#navMenuToggle')?.addEventListener('click', () => { drawerOpen = !drawerOpen; syncDrawer(); });
  drawerHost.querySelector('#drawerCmdBtn')?.addEventListener('click', () => {
    drawerOpen = false;
    syncDrawer();
    import('./command-palette.js').then(m => m.openCommandPalette()).catch(() => showToast('快捷指令面板加载失败（可能处于离线状态）', 'error'));
  });
  drawerHost.querySelector('#drawerThemeBtn')?.addEventListener('click', () => { toggleThemeWithTransition(); syncThemeLabel(); });
  drawerHost.querySelector('#drawerCloseBtn')?.addEventListener('click', () => { drawerOpen = false; syncDrawer(); });
  drawerHost.querySelector('#drawerShowcaseBtn')?.addEventListener('click', () => {
    drawerOpen = false;
    syncDrawer();
    bus.emit('showcase:start', { step: 0 });
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && drawerOpen) { drawerOpen = false; syncDrawer(); }
  });
  const sentinel = document.getElementById('wcNavSentinel');
  if (sentinel && typeof IntersectionObserver !== 'undefined') {
    const io = new IntersectionObserver((entries) => {
      const topVisible = entries[0]?.isIntersecting ?? true;
      navHost.classList.toggle('scrolled', !topVisible);
    }, { threshold: 0 });
    io.observe(sentinel);
  }
  bus.on('view:changed', () => { syncActiveState(); if (drawerOpen) { drawerOpen = false; syncDrawer(); } });
  bus.on('school:change', syncSchoolLabel);
  bus.on('stats:quick', syncSchoolLabel);
  bus.on('db:ready', syncSchoolLabel);
  bus.on('theme:change', syncThemeLabel);
  syncActiveState();
  syncSchoolLabel();
  syncThemeLabel();
}
