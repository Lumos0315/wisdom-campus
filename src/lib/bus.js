/* 原生轻量事件总线 + 全局单一真相源状态 */

const listeners = new Map();

export const bus = {
  on(event, handler) {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event).add(handler);
    return () => listeners.get(event)?.delete(handler);
  },
  emit(event, payload) {
    const set = listeners.get(event);
    if (!set) return;
    for (const fn of Array.from(set)) {
      try { fn(payload); } catch (err) { console.error(`[bus:${event}]`, err); }
    }
  }
};

export const appState = {
  view: 'ask',
  discoverTab: 'map',
  school: '', // 空字符串表示全国高校联合视角
  theme: 'light', // v9.1.0 默认：典藏学术编辑馆亮色，支持圆形扩散切深石墨暗色
  filters: {
    officialOnly: false,
    semesterOnly: false,
    hasLinkOnly: false,
    crossVerifiedOnly: false,
    gradeABOnly: false
  },
  studioFilters: {
    region: 'ALL',
    grade: 'ALL',
    minYear: 2019,
    hasLinkOnly: false
  },
  dbStatus: 'loading', // 'loading' | 'live' | 'offline'
  dbError: '',
  dbReady: false,
  stats: null
};

export function setGlobalSchool(schoolName) {
  const clean = String(schoolName || '').trim();
  appState.school = clean;
  try {
    if (clean) localStorage.setItem('wc-v8-school', clean);
    else localStorage.removeItem('wc-v8-school');
  } catch {}
  bus.emit('school:change', clean);
}

export function getSavedSchool() {
  try {
    return localStorage.getItem('wc-v8-school') || '';
  } catch {
    return '';
  }
}

export function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[ch]));
}
