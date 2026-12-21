import { appState, bus } from './bus.js';
import { prefersReducedMotion } from './motion.js';
const THEME_STORAGE_KEY = 'wc-theme-v9';
function systemPrefersDark() { return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches; }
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
  window.addEventListener('storage', (e) => {
    if (e.key === THEME_STORAGE_KEY) {
      applyThemePreference(getThemePreference(), { persist: false });
    }
  });
  const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
  mq?.addEventListener?.('change', () => {
    if (getThemePreference() === 'system') {
      applyThemePreference('system', { persist: false });
    }
  });
}
export function toggleThemeWithTransition() {
  const cur = resolveTheme();
  const target = cur === 'dark' ? 'light' : 'dark';
  const sys = systemPrefersDark() ? 'dark' : 'light';
  const nextPref = target === sys ? 'system' : target;
  if (typeof document !== 'undefined' && typeof document.startViewTransition === 'function' && !prefersReducedMotion()) {
    let resolved = target;
    try {
      document.startViewTransition(() => { resolved = applyThemePreference(nextPref, { persist: true }); });
      return resolved;
    } catch {}
  }
  return applyThemePreference(nextPref, { persist: true });
}
export function initSmoothScroll() { initThemeSync(); return null; }
export function initPrecisionCursor() {
}
export function scrollToTopInstant() {
  if (typeof window === 'undefined') return;
  try { window.scrollTo({ top: 0, behavior: 'instant' }); } catch { window.scrollTo(0, 0); }
  try { document.documentElement.scrollTop = 0; } catch {}
  try { document.body.scrollTop = 0; } catch {}
}
export function scrollToElement(el, offset = -84) {
  if (!el || typeof window === 'undefined') return;
  const top = Math.max(0, el.getBoundingClientRect().top + window.scrollY + offset);
  window.scrollTo({ top, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}
export function pauseSmoothScroll() {
}
export function syncSegmentedIndicator(segEl) {
  if (!segEl || typeof document === 'undefined') return;
  const buttons = Array.from(segEl.querySelectorAll(':scope > button'));
  const activeBtn = buttons.find(b => b.classList.contains('on') || b.classList.contains('is-active'));
  const clearIndicator = () => {
    segEl.classList.remove('has-indicator');
    segEl.querySelectorAll(':scope > .seg-indicator').forEach(el => { el.style.opacity = '0'; });
  };
  if (!activeBtn || buttons.length < 2 || segEl.offsetParent === null || activeBtn.offsetWidth === 0 || activeBtn.offsetHeight === 0) {
    clearIndicator();
    return;
  }
  const firstTop = buttons[0].offsetTop;
  const isWrapped = buttons.some(b => Math.abs(b.offsetTop - firstTop) > 6);
  if (isWrapped) {
    clearIndicator();
    return;
  }
  let indicator = segEl.querySelector(':scope > .seg-indicator');
  if (!indicator) {
    indicator = document.createElement('span');
    indicator.className = 'seg-indicator';
    indicator.setAttribute('aria-hidden', 'true');
    segEl.prepend(indicator);
  }
  segEl.classList.add('has-indicator');
  indicator.style.width = `${activeBtn.offsetWidth}px`;
  indicator.style.height = `${activeBtn.offsetHeight}px`;
  indicator.style.transform = `translate3d(${activeBtn.offsetLeft}px, ${activeBtn.offsetTop}px, 0)`;
  indicator.style.opacity = '1';
}
export function attachAllSegmentedIndicators(root = document) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  root.querySelectorAll('.seg').forEach(seg => {
    if (!seg._wcSegRo && typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => syncSegmentedIndicator(seg));
      ro.observe(seg);
      seg._wcSegRo = ro;
    }
    if (!seg._wcSegWired) {
      seg._wcSegWired = true;
      seg.addEventListener('click', () => {
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => syncSegmentedIndicator(seg));
        else syncSegmentedIndicator(seg);
      });
      if (typeof MutationObserver !== 'undefined') {
        const mo = new MutationObserver((mutations) => {
          if (mutations.some(m => m.target !== seg && !m.target.classList?.contains('seg-indicator'))) {
            syncSegmentedIndicator(seg);
          }
        });
        mo.observe(seg, { subtree: true, attributes: true, attributeFilter: ['class'] });
        seg._wcSegMo = mo;
      }
    }
    syncSegmentedIndicator(seg);
  });
}
export function refreshScrollTriggers() {}
