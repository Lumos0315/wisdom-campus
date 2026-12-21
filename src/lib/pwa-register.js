import { showToast } from '../components/feedback.js';
import { appState, bus } from './bus.js';

let initialized = false;
let wasOffline = false;
let swRegisteredActive = false;

export function getPwaRuntimeStatus() {
  const hasNav = typeof navigator !== 'undefined';
  const swSupported = hasNav && 'serviceWorker' in navigator;
  const swActive = Boolean(swSupported && (navigator.serviceWorker?.controller || swRegisteredActive));
  const online = hasNav ? navigator.onLine !== false : true;
  const canInstall = Boolean(appState.deferredInstallPrompt);
  return { swSupported, swActive, online, canInstall };
}

export async function promptPwaInstall() {
  const promptEvent = appState.deferredInstallPrompt;
  if (!promptEvent || typeof promptEvent.prompt !== 'function') {
    return { outcome: 'unavailable' };
  }
  try {
    await promptEvent.prompt();
    const res = await promptEvent.userChoice;
    appState.deferredInstallPrompt = null;
    bus.emit('pwa:installable', false);
    return { outcome: res?.outcome || 'dismissed' };
  } catch {
    return { outcome: 'error' };
  }
}

export function initPwaRuntime() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  wasOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

  window.addEventListener('offline', () => {
    wasOffline = true;
    appState.dbStatus = 'offline';
    appState.dbError = '当前处于离线状态，仅展示本机已缓存的壳资源与历史记录。';
    bus.emit('db:status', { status: 'offline', error: appState.dbError });
  });

  window.addEventListener('online', () => {
    if (!wasOffline) return;
    wasOffline = false;
    appState.dbError = '';
    showToast('网络已恢复，正在重新连接高校条款库…', 'success', 3000);
    appState.dbStatus = 'loading';
    bus.emit('db:status', { status: 'loading' });
    bus.emit('pwa:online');
    import('./handbook-db.js').then(m => m.loadAllHandbookAnswers()).catch(() => {});
  });

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    appState.deferredInstallPrompt = e;
    bus.emit('pwa:installable', true);
  });

  window.addEventListener('appinstalled', () => {
    appState.deferredInstallPrompt = null;
    bus.emit('pwa:installable', false);
    showToast('已安装 WisdomCampus 到桌面，支持离线快速打开', 'success', 3500);
  });

  const registerSw = () => {
    if (window.WCNative) return;
    if (!('serviceWorker' in navigator)) return;
    if (!/^https?:$/i.test(window.location.protocol)) return;
    if (navigator.serviceWorker.controller) swRegisteredActive = true;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      swRegisteredActive = true;
      bus.emit('pwa:sw-ready', null);
    });
    navigator.serviceWorker.register('./sw.js', { scope: './' })
      .then((reg) => {
        if (reg?.waiting) {
          try { reg.waiting.postMessage({ type: 'SKIP_WAITING' }); } catch {}
        }
        if (reg?.active) swRegisteredActive = true;
        bus.emit('pwa:sw-ready', reg);
      })
      .catch(() => {});
  };

  if (document.readyState === 'complete') registerSw();
  else window.addEventListener('load', registerSw, { once: true });
}
