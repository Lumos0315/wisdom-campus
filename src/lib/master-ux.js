import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { appState, bus } from './bus.js';
import { prefersReducedMotion } from './motion.js';
gsap.registerPlugin(ScrollTrigger);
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
  if (!segEl) return;
  segEl.querySelectorAll(':scope > .seg-indicator').forEach(el => el.remove());
}
export function attachAllSegmentedIndicators(root = document) {
  root.querySelectorAll('.seg').forEach(seg => { seg.querySelectorAll(':scope > .seg-indicator').forEach(el => el.remove()); });
}
export function refreshScrollTriggers() {
  try { ScrollTrigger.refresh(); } catch {}
}
