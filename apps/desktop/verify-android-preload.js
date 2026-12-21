const { contextBridge } = require('electron');

const log = [];
contextBridge.exposeInMainWorld('__wcAndroidReadLog', () => log.slice());
contextBridge.exposeInMainWorld('WCNative', {
  getPlatform: () => 'android',
  getVersion: () => '16.0.0',
  setTheme: (isDark) => { log.push({ type: 'theme', isDark: Boolean(isDark) }); },
  haptic: (style) => { log.push({ type: 'haptic', style: String(style || 'light') }); },
  saveBase64File: (filename, base64, mimeType, share) => {
    log.push({ type: 'save', filename, base64, mimeType, share });
  },
  printHtml: (title, html) => {
    log.push({ type: 'print', title, len: String(html || '').length });
  },
  openExternal: (url) => {
    log.push({ type: 'open', url });
  }
});
