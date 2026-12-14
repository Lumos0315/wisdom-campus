/* ==========================================================================
   WisdomCampus · 悬浮胶囊顶栏 + 知¹ 字标 + 局部 DOM 更新（不重建、不丢焦点）
   - 顶栏精简为 4 项口语主导航：查政策 · 比学校 · 问学长 · 我的
   - 同步状态胶囊移入页脚；主题切换移入「我的」设置与命令面板
   - 使用 IntersectionObserver 监测滚动状态，移除 window scroll 监听器
   ========================================================================== */

import { getMetrics } from '../data/metrics.js';
import { appState, bus, esc } from '../lib/bus.js';
import { iconSvg } from '../lib/icons.js';
import { toggleThemeWithTransition } from '../lib/master-ux.js';
import { openCommandPalette } from './command-palette.js';
import { openSchoolSwitcherDialog } from './school-switcher.js';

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

  /* 1. 仅建一次顶栏 DOM，后续全部走局部更新，杜绝焦点丢失与闪动 */
  navHost.innerHTML = `
    <div class="wc-nav-capsule">
      <a href="#ask" class="wc-brand" data-nav="ask" aria-label="WisdomCampus 首页">
        <span class="wc-brand-mark" aria-hidden="true">知<sup class="wc-brand-sup">1</sup></span>
        <span class="wc-brand-name">WisdomCampus</span>
      </a>

      <nav class="wc-nav-links" aria-label="主导航">
        ${PRIMARY_NAV.map(item => `
          <button type="button" class="wc-nav-link" data-nav="${item.id}">
            <span>${esc(item.label)}</span>
          </button>
        `).join('')}
      </nav>

      <div class="wc-nav-actions">
        <button type="button" class="wc-school-pill" id="navSchoolBtn" aria-label="切换当前学校">
          ${iconSvg('map-pin', 'sm')}
          <span id="navSchoolLabel">${esc(schoolLabelText())}</span>
        </button>

        <button type="button" class="wc-cmd-trigger" id="navCmdBtn" aria-label="打开快捷命令">
          ${iconSvg('search', 'sm')}
          <span>快捷跳转</span>
          <kbd class="wc-kbd">${CMD_KEY}</kbd>
        </button>

        <button type="button" class="wc-menu-toggle" id="navMenuToggle" aria-expanded="false" aria-controls="wcMobileDrawer" aria-label="打开更多菜单">
          <span class="wc-menu-lines"><i></i><i></i></span>
        </button>
      </div>
    </div>
  `;

  /* 2. 底部 4 项手机导航（与主导航一一对应） */
  tabbarHost.innerHTML = PRIMARY_NAV.map(t => `
    <button type="button" class="wc-tab-btn" data-nav="${t.id}">
      ${iconSvg(t.icon, 'sm')}
      <span>${esc(t.label)}</span>
    </button>
  `).join('');

  /* 3. 移动全高菜单 */
  drawerHost.innerHTML = `
    <div class="drawer-links">
      <div class="caption-4">主要功能</div>
      ${PRIMARY_NAV.map(t => `
        <button type="button" class="drawer-link" data-drawer-nav="${t.id}">
          <span class="row-sm">${iconSvg(t.icon, 'sm')} ${esc(t.label)}</span>
          ${iconSvg('chevron-right', 'sm')}
        </button>
      `).join('')}

      <div class="caption-4 mt-md">更多工具</div>
      ${EXTRA_NAV.map(t => `
        <button type="button" class="drawer-link" data-drawer-nav="${t.id}">
          <span class="row-sm">${iconSvg(t.icon, 'sm')} ${esc(t.label)}</span>
          ${iconSvg('chevron-right', 'sm')}
        </button>
      `).join('')}
    </div>

    <div class="row-wrap">
      <button type="button" class="btn ghost flex-1" id="drawerCmdBtn">快捷跳转</button>
      <button type="button" class="btn ghost flex-1" id="drawerThemeBtn">切换深浅外观</button>
    </div>
  `;

  const syncDrawer = () => {
    drawerHost.classList.toggle('open', drawerOpen);
    drawerHost.setAttribute('aria-hidden', drawerOpen ? 'false' : 'true');
    const toggleBtn = navHost.querySelector('#navMenuToggle');
    if (toggleBtn) toggleBtn.setAttribute('aria-expanded', drawerOpen ? 'true' : 'false');
    document.body.style.overflow = drawerOpen ? 'hidden' : '';
  };

  /* 局部状态同步函数（零 innerHTML 重建） */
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

  const syncSchoolLabel = () => {
    const lbl = navHost.querySelector('#navSchoolLabel');
    if (lbl) lbl.textContent = schoolLabelText();
  };

  const syncThemeLabel = () => {
    const btn = drawerHost.querySelector('#drawerThemeBtn');
    if (btn) btn.textContent = appState.theme === 'dark' ? '切回暖纸亮色' : '切换暗色外观';
  };

  /* 事件绑定（只绑一次） */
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

  navHost.querySelector('#navSchoolBtn')?.addEventListener('click', () => {
    openSchoolSwitcherDialog(() => syncSchoolLabel());
  });
  navHost.querySelector('#navCmdBtn')?.addEventListener('click', () => openCommandPalette());
  navHost.querySelector('#navMenuToggle')?.addEventListener('click', () => {
    drawerOpen = !drawerOpen;
    syncDrawer();
  });

  drawerHost.querySelector('#drawerCmdBtn')?.addEventListener('click', () => {
    drawerOpen = false;
    syncDrawer();
    openCommandPalette();
  });
  drawerHost.querySelector('#drawerThemeBtn')?.addEventListener('click', () => {
    toggleThemeWithTransition();
    syncThemeLabel();
  });

  /* 用 IntersectionObserver 监测滚动，替代 window scroll 监听器 */
  const sentinel = document.getElementById('wcNavSentinel');
  if (sentinel && typeof IntersectionObserver !== 'undefined') {
    const io = new IntersectionObserver((entries) => {
      const topVisible = entries[0]?.isIntersecting ?? true;
      navHost.classList.toggle('scrolled', !topVisible);
    }, { threshold: 0 });
    io.observe(sentinel);
  }

  bus.on('view:changed', syncActiveState);
  bus.on('school:change', syncSchoolLabel);
  bus.on('stats:quick', syncSchoolLabel);
  bus.on('db:ready', syncSchoolLabel);
  bus.on('theme:change', syncThemeLabel);

  syncActiveState();
  syncSchoolLabel();
  syncThemeLabel();
}
