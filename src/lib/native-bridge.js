import { appState, bus } from './bus.js';

let nativeHooks = {
  onCloseInspector: null,
  onNavigateHome: null
};
let bridgeInitialized = false;

export function getNativePlatform() {
  if (typeof window === 'undefined') return 'web';
  const raw = String(window.WCNative?.getPlatform?.() || '').trim().toLowerCase();
  if (raw === 'android') return 'android';
  if (raw === 'windows' || raw === 'win32' || raw === 'win') return 'windows';
  return 'web';
}

export function isNativeApp() {
  return getNativePlatform() !== 'web';
}

export function getNativeInfo() {
  const platform = getNativePlatform();
  const isNative = platform !== 'web';
  const version = isNative && typeof window !== 'undefined' ? String(window.WCNative?.getVersion?.() || '16.0.0') : '';
  const label = platform === 'android'
    ? 'Android 原生客户端'
    : (platform === 'windows' ? 'Windows 桌面客户端' : 'Web 浏览器');
  return { platform, isNative, version, label };
}

export function syncNativeTheme(theme = appState.theme) {
  if (typeof window === 'undefined' || !isNativeApp()) return false;
  try {
    if (typeof window.WCNative?.setTheme === 'function') {
      window.WCNative.setTheme(theme === 'dark');
      return true;
    }
  } catch {}
  return false;
}

export function triggerNativeHaptic(style = 'light') {
  if (typeof window === 'undefined' || !isNativeApp()) return false;
  try {
    if (typeof window.WCNative?.haptic === 'function') {
      window.WCNative.haptic(String(style || 'light'));
      return true;
    }
  } catch {}
  return false;
}

function bytesToBase64(bytes) {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function encodeContentToBase64(content) {
  if (content == null) return '';
  if (typeof content === 'string') {
    const dataUrlMatch = content.match(/^data:[^;]+;base64,(.+)$/i);
    if (dataUrlMatch) return dataUrlMatch[1];
    if (typeof TextEncoder !== 'undefined') {
      return bytesToBase64(new TextEncoder().encode(content));
    }
    return bytesToBase64(Uint8Array.from(content, c => c.charCodeAt(0) & 0xff));
  }
  if (content instanceof Uint8Array) return bytesToBase64(content);
  if (content instanceof ArrayBuffer) return bytesToBase64(new Uint8Array(content));
  return '';
}

export function tryNativeSaveFile({ filename, content, mimeType = 'text/plain;charset=utf-8', share = true } = {}) {
  if (typeof window === 'undefined') return false;
  const saveFn = window.WCNative?.saveBase64File;
  if (typeof saveFn !== 'function' || !filename) return false;
  const finalName = String(filename);
  const resolvedMime = String(mimeType || (content?.type) || 'application/octet-stream');
  const shouldShare = Boolean(share);

  if (typeof Blob !== 'undefined' && content instanceof Blob) {
    if (typeof FileReader !== 'undefined') {
      try {
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const b64 = encodeContentToBase64(String(reader.result || ''));
            if (b64) saveFn.call(window.WCNative, finalName, b64, resolvedMime, shouldShare);
          } catch {}
        };
        reader.readAsDataURL(content);
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  try {
    const b64 = encodeContentToBase64(content);
    if (!b64) return false;
    saveFn.call(window.WCNative, finalName, b64, resolvedMime, shouldShare);
    return true;
  } catch {
    return false;
  }
}

export function tryNativePrintHtml(title, html) {
  if (typeof window === 'undefined') return false;
  const printFn = window.WCNative?.printHtml;
  if (typeof printFn !== 'function' || !html) return false;
  try {
    printFn.call(window.WCNative, String(title || 'WisdomCampus 文档'), String(html));
    return true;
  } catch {
    return false;
  }
}

export function tryNativeOpenExternal(url) {
  if (typeof window === 'undefined') return false;
  const raw = String(url || '').trim();
  if (!/^https?:\/\//i.test(raw)) return false;
  const openFn = window.WCNative?.openExternal;
  if (typeof openFn !== 'function') return false;
  try {
    openFn.call(window.WCNative, raw);
    return true;
  } catch {
    return false;
  }
}

export function handleNativeBackPress({
  doc = typeof document !== 'undefined' ? document : null,
  currentView = appState.view || 'ask',
  onCloseInspector = nativeHooks.onCloseInspector,
  onNavigateHome = nativeHooks.onNavigateHome
} = {}) {
  if (doc && typeof doc.querySelectorAll === 'function') {
    const openDialogs = Array.from(doc.querySelectorAll('dialog[open]'));
    if (openDialogs.length) {
      const topDlg = openDialogs[openDialogs.length - 1];
      try {
        if (typeof topDlg.close === 'function') topDlg.close();
        else topDlg.removeAttribute?.('open');
      } catch {}
      return { handled: true, action: 'close-dialog' };
    }
  }

  if (doc && typeof doc.getElementById === 'function') {
    const backdrop = doc.getElementById('wcInspectorBackdrop');
    if (backdrop) {
      if (typeof onCloseInspector === 'function') {
        try { onCloseInspector(); } catch { backdrop.remove?.(); }
      } else {
        backdrop.remove?.();
      }
      return { handled: true, action: 'close-inspector' };
    }
    const drawer = doc.getElementById('wcMobileDrawer');
    if (drawer?.classList?.contains('open')) {
      const closeBtn = doc.getElementById('drawerCloseBtn');
      if (closeBtn && typeof closeBtn.click === 'function') closeBtn.click();
      else drawer.classList.remove('open');
      return { handled: true, action: 'close-drawer' };
    }
  }

  const view = String(currentView || 'ask');
  if (view !== 'ask') {
    if (typeof onNavigateHome === 'function') onNavigateHome();
    else bus.emit('navigate', { view: 'ask' });
    return { handled: true, action: 'back-home' };
  }

  return { handled: false, action: 'exit-candidate' };
}

export function registerNativeBackHooks(hooks = {}) {
  nativeHooks = { ...nativeHooks, ...hooks };
}

export async function openNativeShortcut(route = 'ask') {
  const key = String(route || 'ask').trim().toLowerCase();
  if (key === 'discover' || key === 'timetable' || key === 'forum' || key === 'me' || key === 'handbook' || key === 'ask') {
    bus.emit('navigate', { view: key });
    return true;
  }
  if (key === 'calendar') {
    const mod = await import('../components/policy-calendar-modal.js');
    mod.openPolicyCalendarDialog();
    return true;
  }
  if (key === 'report') {
    const mod = await import('../components/research-report-modal.js');
    mod.openResearchReportDialog();
    return true;
  }
  if (key === 'factcheck') {
    const mod = await import('../components/factcheck-arena.js');
    mod.openFactCheckArenaDialog({ initialSchool: appState.school || '湖南文理学院' });
    return true;
  }
  if (key === 'audit') {
    const mod = await import('../components/graduation-audit-modal.js');
    mod.openGraduationAuditDialog();
    return true;
  }
  if (key === 'aid') {
    const mod = await import('../components/scholarship-aid-modal.js');
    mod.openScholarshipAidDialog();
    return true;
  }
  if (key === 'appeal') {
    const mod = await import('../components/campus-appeal-modal.js');
    mod.openCampusAppealDialog();
    return true;
  }
  bus.emit('navigate', { view: 'ask' });
  return false;
}

export function initNativeBridge(hooks = {}) {
  if (hooks && typeof hooks === 'object') registerNativeBackHooks(hooks);
  if (typeof window === 'undefined' || bridgeInitialized) return;
  bridgeInitialized = true;

  const platform = getNativePlatform();
  if (platform !== 'web' && typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-native-platform', platform);
  }

  window.__wcHandleNativeBack = () => JSON.stringify(handleNativeBackPress());
  window.__wcOpenNativeShortcut = (route) => {
    openNativeShortcut(route).catch(() => {});
  };

  if (platform !== 'web') {
    syncNativeTheme(appState.theme);
    bus.on('theme:change', (t) => syncNativeTheme(t));
    bus.on('bookmarks:change', () => triggerNativeHaptic('success'));
    bus.on('view:changed', () => triggerNativeHaptic('light'));

    document.addEventListener('click', (e) => {
      const target = e.target;
      const anchor = target && typeof target.closest === 'function' ? target.closest('a[href]') : null;
      if (!anchor) return;
      const href = anchor.getAttribute('href') || '';
      if (anchor.getAttribute('target') !== '_blank') return;
      if (!/^https?:\/\//i.test(href)) return;
      try {
        const parsed = new URL(href, window.location.href);
        if (parsed.origin === window.location.origin) return;
        if (tryNativeOpenExternal(parsed.href)) {
          e.preventDefault();
          e.stopPropagation();
        }
      } catch {}
    }, true);
  }
}
