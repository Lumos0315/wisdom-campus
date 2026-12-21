const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('WCNative', {
  getPlatform: () => 'windows',
  getVersion: () => '16.0.0',
  setTheme: (isDark) => {
    try { ipcRenderer.send('wc:set-theme', Boolean(isDark)); } catch {}
  },
  haptic: () => {},
  saveBase64File: (filename, base64, mimeType, share) => {
    try {
      ipcRenderer.send('wc:save-file', {
        filename: String(filename || 'export.txt'),
        base64: String(base64 || ''),
        mimeType: String(mimeType || 'application/octet-stream'),
        share: Boolean(share)
      });
    } catch {}
  },
  printHtml: (title, html) => {
    try {
      ipcRenderer.send('wc:print-html', {
        title: String(title || 'WisdomCampus-文档'),
        html: String(html || '')
      });
    } catch {}
  },
  openExternal: (url) => {
    try { ipcRenderer.send('wc:open-external', String(url || '')); } catch {}
  }
});
