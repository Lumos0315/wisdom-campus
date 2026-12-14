/* ==========================================================================
   WisdomCampus · 轻量交互体验层 (master-ux.js)
   - 移除 Lenis 惯性劫持与磁吸光标，回归原生流畅滚动与清晰光标
   - 遵循 modern-web-guidance (dark-mode-toggle)：支持 system / light / dark 三态
   - 保留 Shared-Element 分段指示滑块与 GSAP ScrollTrigger 刷新
   ========================================================================== */

import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { appState, bus } from './bus.js';
import { prefersReducedMotion } from './motion.js';

gsap.registerPlugin(ScrollTrigger);

const THEME_STORAGE_KEY = 'wc-theme-v9';

function systemPrefersDark() {
  return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function getThemePreference() {
  try {
    const v = localStorage.getItem(THEME_STORAGE_KEY);
    if (v === 'light' || v === 'dark') return v;
  } catch {}
  return 'system';
}

export function resolveTheme(pref = getThemePreference()) {
  if (pref === 'dark') return 'dark';
  if (pref === 'light') return 'light';
  return systemPrefersDark() ? 'dark' : 'light';
}

/* 同步 <meta name="color-scheme">、<meta name="theme-color"> 与 data-theme */
export function applyThemePreference(pref = getThemePreference(), { persist = false } = {}) {
  const normalized = (pref === 'light' || pref === 'dark') ? pref : 'system';
  if (persist) {
    try {
      if (normalized === 'system') localStorage.removeItem(THEME_STORAGE_KEY);
      else localStorage.setItem(THEME_STORAGE_KEY, normalized);
    } catch {}
  }

  const resolved = resolveTheme(normalized);
  appState.themePref = normalized;
  appState.theme = resolved;

  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', resolved);
    const csMeta = document.querySelector('meta[name="color-scheme"]');
    if (csMeta) csMeta.setAttribute('content', normalized === 'system' ? 'light dark' : normalized);
    const tcMeta = document.querySelector('meta[name="theme-color"]');
    if (tcMeta) tcMeta.setAttribute('content', resolved === 'dark' ? '#121210' : '#F7F6F2');
  }

  bus.emit('theme:change', resolved);
  return resolved;
}

let themeListenersWired = false;
export function initThemeSync() {
  if (themeListenersWired || typeof window === 'undefined') return;
  themeListenersWired = true;

  // 监听跨标签页主题变更
  window.addEventListener('storage', (e) => {
    if (e.key === THEME_STORAGE_KEY) {
      applyThemePreference(getThemePreference(), { persist: false });
    }
  });

  // 监听 OS 配色变化：绝不删除用户显式保存的偏好，仅在 system 模式下同步
  const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
  mq?.addEventListener?.('change', () => {
    if (getThemePreference() === 'system') {
      applyThemePreference('system', { persist: false });
    }
  });
}

/* 快捷切换（供命令面板 / 移动菜单调用；若目标等于当前系统偏好则清除存储恢复跟随系统） */
export function toggleThemeWithTransition() {
  const cur = resolveTheme();
  const target = cur === 'dark' ? 'light' : 'dark';
  const sys = systemPrefersDark() ? 'dark' : 'light';
  const nextPref = target === sys ? 'system' : target;
  return applyThemePreference(nextPref, { persist: true });
}

/* 原生平滑滚动与接口兼容（不再劫持滚轮） */
export function initSmoothScroll() {
  initThemeSync();
  return null;
}

export function initPrecisionCursor() {
  // 已按计划移除桌面磁吸光标，避免干扰正文选择
}

export function scrollToTopInstant() {
  if (typeof window !== 'undefined') {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
}

export function scrollToElement(el, offset = -84) {
  if (!el || typeof window === 'undefined') return;
  const top = Math.max(0, el.getBoundingClientRect().top + window.scrollY + offset);
  window.scrollTo({ top, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

export function pauseSmoothScroll() {
  // 原生滚动下无需暂停 Lenis
}

/* Shared-Element 弹簧跟手滑块：自动附加在 .seg 分段控件内 */
export function syncSegmentedIndicator(segEl) {
  if (!segEl) return;
  let indicator = segEl.querySelector(':scope > .seg-indicator');
  if (!indicator) {
    indicator = document.createElement('span');
    indicator.className = 'seg-indicator';
    indicator.setAttribute('aria-hidden', 'true');
    segEl.prepend(indicator);
  }
  const activeBtn = segEl.querySelector('button.on, button.is-active, button[aria-selected="true"]');
  if (!activeBtn) {
    indicator.style.opacity = '0';
    return;
  }
  const segRect = segEl.getBoundingClientRect();
  const btnRect = activeBtn.getBoundingClientRect();
  if (!btnRect.width) return;
  indicator.style.opacity = '1';
  indicator.style.width = `${btnRect.width}px`;
  indicator.style.height = `${btnRect.height}px`;
  indicator.style.transform = `translate3d(${btnRect.left - segRect.left + segEl.scrollLeft}px, ${btnRect.top - segRect.top}px, 0)`;
}

export function attachAllSegmentedIndicators(root = document) {
  const segs = root.querySelectorAll('.seg');
  segs.forEach(seg => {
    requestAnimationFrame(() => syncSegmentedIndicator(seg));
    if (!seg.dataset.segWired) {
      seg.dataset.segWired = '1';
      seg.addEventListener('click', () => {
        requestAnimationFrame(() => syncSegmentedIndicator(seg));
      });
    }
  });
}

export function refreshScrollTriggers() {
  try { ScrollTrigger.refresh(); } catch {}
}
