const path = require('node:path');
const fs = require('node:fs');
const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  dialog,
  globalShortcut,
  ipcMain,
  nativeImage,
  nativeTheme,
  protocol,
  shell
} = require('electron');

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'wcapp',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true
    }
  }
]);

const WWW_ROOT = path.join(__dirname, 'www');
const ICON_PATH = path.join(__dirname, 'icon.ico');
const TRAY_ICON_PATH = path.join(__dirname, 'tray-icon.png');
const STATE_FILE = () => path.join(app.getPath('userData'), 'window-state.json');

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

let mainWindow = null;
let tray = null;
let isQuitting = false;

function readWindowState() {
  try {
    const raw = JSON.parse(fs.readFileSync(STATE_FILE(), 'utf8'));
    if (raw && raw.width >= 480 && raw.height >= 400) return raw;
  } catch {}
  return { width: 1280, height: 820 };
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const bounds = win.isMaximized() ? win.getNormalBounds() : win.getBounds();
    fs.mkdirSync(path.dirname(STATE_FILE()), { recursive: true });
    fs.writeFileSync(STATE_FILE(), JSON.stringify({ ...bounds, maximized: win.isMaximized() }));
  } catch {}
}

function safeResolveWww(urlPath) {
  let reqPath = decodeURIComponent(String(urlPath || '/').split('?')[0].split('#')[0]);
  if (!reqPath || reqPath === '/') reqPath = '/index.html';
  else if (reqPath.endsWith('/')) reqPath = `${reqPath}index.html`;
  const target = path.resolve(WWW_ROOT, `.${reqPath}`);
  const rel = path.relative(WWW_ROOT, target);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  if (fs.existsSync(target) && fs.statSync(target).isFile()) return target;
  const nestedIndex = path.join(target, 'index.html');
  if (fs.existsSync(nestedIndex) && fs.statSync(nestedIndex).isFile()) return nestedIndex;
  return null;
}

function openSubWindow(targetUrl, title = 'WisdomCampus') {
  const sub = new BrowserWindow({
    width: 1100,
    height: 760,
    title,
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#121210' : '#F7F6F2',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  sub.loadURL(targetUrl);
}

function createMainWindow() {
  const st = readWindowState();
  const isDark = nativeTheme.shouldUseDarkColors;
  mainWindow = new BrowserWindow({
    width: st.width,
    height: st.height,
    x: st.x,
    y: st.y,
    minWidth: 420,
    minHeight: 600,
    title: 'WisdomCampus 智识校园',
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    backgroundColor: isDark ? '#121210' : '#F7F6F2',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  });

  if (st.maximized) mainWindow.maximize();

  mainWindow.once('ready-to-show', () => {
    if (!process.argv.includes('--headless')) mainWindow.show();
  });

  mainWindow.on('close', (e) => {
    saveWindowState(mainWindow);
    if (!isQuitting && tray && !process.argv.includes('--no-tray')) {
      e.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^wcapp:\/\/local\//i.test(url)) {
      openSubWindow(url);
      return { action: 'deny' };
    }
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url).catch(() => {});
      return { action: 'deny' };
    }
    return { action: 'deny' };
  });

  mainWindow.loadURL('wcapp://local/index.html');
}

function buildAppMenu() {
  const template = [
    {
      label: 'WisdomCampus',
      submenu: [
        {
          label: '快捷跳转 (Ctrl+K)',
          accelerator: 'CmdOrCtrl+K',
          click: () => mainWindow?.webContents.executeJavaScript("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }));")
        },
        {
          label: '切换暖纸/暖墨主题 (Alt+T)',
          accelerator: 'Alt+T',
          click: () => mainWindow?.webContents.executeJavaScript("window.dispatchEvent(new KeyboardEvent('keydown', { key: 't', altKey: true }));")
        },
        { type: 'separator' },
        { label: '重新加载', accelerator: 'CmdOrCtrl+R', role: 'reload' },
        { type: 'separator' },
        { label: '退出 WisdomCampus', accelerator: 'Alt+F4', click: () => { isQuitting = true; app.quit(); } }
      ]
    },
    {
      label: '工具',
      submenu: [
        { label: '多校政策深度研报', click: () => mainWindow?.webContents.executeJavaScript("window.__wcOpenNativeShortcut && window.__wcOpenNativeShortcut('report');") },
        { label: '学年政策日历 (.ics)', click: () => mainWindow?.webContents.executeJavaScript("window.__wcOpenNativeShortcut && window.__wcOpenNativeShortcut('calendar');") },
        { label: '单双周智能课表', click: () => mainWindow?.webContents.executeJavaScript("window.__wcOpenNativeShortcut && window.__wcOpenNativeShortcut('timetable');") },
        { type: 'separator' },
        { label: '公开透明账本', click: () => openSubWindow('wcapp://local/transparency/', '公开透明账本 · WisdomCampus') },
        { label: '120 题反幻觉评测报告', click: () => openSubWindow('wcapp://local/eval/', '回答评测报告 · WisdomCampus') }
      ]
    },
    {
      label: '视图',
      submenu: [
        { label: '放大', role: 'zoomIn' },
        { label: '缩小', role: 'zoomOut' },
        { label: '重置缩放', role: 'resetZoom' },
        { type: 'separator' },
        { label: '全屏', role: 'togglefullscreen' }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function setupTray() {
  if (!fs.existsSync(TRAY_ICON_PATH)) return;
  try {
    const icon = nativeImage.createFromPath(TRAY_ICON_PATH);
    tray = new Tray(icon.resize({ width: 16, height: 16 }));
    tray.setToolTip('WisdomCampus 智识校园（Alt+Shift+W 呼出）');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '显示主窗口', click: () => { mainWindow?.show(); mainWindow?.focus(); } },
      { label: '学年政策日历', click: () => { mainWindow?.show(); mainWindow?.webContents.executeJavaScript("window.__wcOpenNativeShortcut && window.__wcOpenNativeShortcut('calendar');"); } },
      { label: '多校深度研报', click: () => { mainWindow?.show(); mainWindow?.webContents.executeJavaScript("window.__wcOpenNativeShortcut && window.__wcOpenNativeShortcut('report');"); } },
      { type: 'separator' },
      { label: '彻底退出', click: () => { isQuitting = true; app.quit(); } }
    ]));
    tray.on('click', () => {
      if (!mainWindow) return;
      if (mainWindow.isVisible()) mainWindow.hide();
      else { mainWindow.show(); mainWindow.focus(); }
    });
  } catch {}
}

ipcMain.on('wc:set-theme', (_e, isDark) => {
  nativeTheme.themeSource = isDark ? 'dark' : 'light';
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setBackgroundColor(isDark ? '#121210' : '#F7F6F2');
  }
});

ipcMain.on('wc:open-external', (_e, url) => {
  if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
    shell.openExternal(url).catch(() => {});
  }
});

ipcMain.on('wc:save-file', async (_e, payload = {}) => {
  try {
    const safeName = String(payload.filename || 'export.txt').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_');
    const res = await dialog.showSaveDialog(mainWindow, {
      title: '保存文件',
      defaultPath: path.join(app.getPath('downloads'), safeName)
    });
    if (res.canceled || !res.filePath) return;
    const buf = Buffer.from(String(payload.base64 || ''), 'base64');
    fs.writeFileSync(res.filePath, buf);
    shell.showItemInFolder(res.filePath);
  } catch {}
});

ipcMain.on('wc:print-html', async (_e, payload = {}) => {
  let printWin = null;
  try {
    const safeName = String(payload.title || 'WisdomCampus-研报').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_') + '.pdf';
    const res = await dialog.showSaveDialog(mainWindow, {
      title: '另存为 PDF',
      defaultPath: path.join(app.getPath('downloads'), safeName),
      filters: [{ name: 'PDF 文档', extensions: ['pdf'] }]
    });
    if (res.canceled || !res.filePath) return;

    printWin = new BrowserWindow({ show: false, webPreferences: { javascript: false } });
    await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(String(payload.html || ''))}`);
    const pdfBuf = await printWin.webContents.printToPDF({ printBackground: true, pageSize: 'A4' });
    fs.writeFileSync(res.filePath, pdfBuf);
    shell.openPath(res.filePath).catch(() => {});
  } catch {} finally {
    if (printWin && !printWin.isDestroyed()) printWin.destroy();
  }
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    protocol.handle('wcapp', (request) => {
      try {
        const u = new URL(request.url);
        const filePath = safeResolveWww(u.pathname);
        if (!filePath) return new Response('Not Found', { status: 404 });
        const ext = path.extname(filePath).toLowerCase();
        const data = fs.readFileSync(filePath);
        return new Response(data, {
          status: 200,
          headers: { 'content-type': MIME_MAP[ext] || 'application/octet-stream' }
        });
      } catch {
        return new Response('Internal Error', { status: 500 });
      }
    });

    buildAppMenu();
    createMainWindow();
    setupTray();

    try {
      globalShortcut.register('Alt+Shift+W', () => {
        if (!mainWindow) return;
        if (mainWindow.isVisible() && mainWindow.isFocused()) mainWindow.hide();
        else { mainWindow.show(); mainWindow.focus(); }
      });
    } catch {}
  });

  app.on('before-quit', () => {
    isQuitting = true;
    saveWindowState(mainWindow);
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
