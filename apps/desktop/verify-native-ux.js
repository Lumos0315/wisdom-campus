const path = require('node:path');
const fs = require('node:fs');
const http = require('node:http');
const { app, BrowserWindow, protocol } = require('electron');

const ROOT = path.resolve(__dirname, '..', '..');
const WIN_WWW = path.join(__dirname, 'www');
const ANDROID_WWW = path.join(ROOT, 'apps', 'android', 'app', 'src', 'main', 'assets', 'www');
const OUT_DIR = process.env.WC_VERIFY_OUT || path.join(__dirname, 'verify-out');
fs.mkdirSync(OUT_DIR, { recursive: true });

protocol.registerSchemesAsPrivileged([
  { scheme: 'wcapp', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
  { scheme: 'wcandroid', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }
]);

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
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
  '.txt': 'text/plain; charset=utf-8'
};

function serveFrom(baseDir, urlPath) {
  try {
    let reqPath = decodeURIComponent(String(urlPath || '/').split('?')[0].split('#')[0]);
    if (!reqPath || reqPath === '/') reqPath = '/index.html';
    else if (reqPath.endsWith('/')) reqPath = `${reqPath}index.html`;
    const target = path.resolve(baseDir, `.${reqPath}`);
    const rel = path.relative(baseDir, target);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      console.error('FORBIDDEN:', reqPath, baseDir, target);
      return new Response('Forbidden', { status: 403 });
    }
    const file = fs.existsSync(target) && fs.statSync(target).isFile()
      ? target
      : (fs.existsSync(path.join(target, 'index.html')) ? path.join(target, 'index.html') : null);
    if (!file) {
      console.error('NOT FOUND:', reqPath, target);
      return new Response('Not Found', { status: 404 });
    }
    return new Response(fs.readFileSync(file), {
      status: 200,
      headers: { 'content-type': MIME_MAP[path.extname(file).toLowerCase()] || 'application/octet-stream' }
    });
  } catch (e) {
    console.error('SERVE ERR:', baseDir, urlPath, e);
    return new Response('Err', { status: 500 });
  }
}

const wait = (ms) => new Promise(r => setTimeout(r, ms));
async function waitFor(win, expr, timeoutMs = 9000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const ok = await win.webContents.executeJavaScript(`Boolean(${expr})`);
      if (ok) return true;
    } catch {}
    await wait(250);
  }
  return false;
}

async function capture(win, filename) {
  try {
    await win.webContents.executeJavaScript(`(() => { try { document.getAnimations?.().forEach(a => { try { a.finish(); } catch {} }); } catch {} })()`);
  } catch {}
  try { win.webContents.invalidate(); } catch {}
  await wait(140);
  const img = await win.webContents.capturePage();
  const outPath = path.join(OUT_DIR, filename);
  fs.writeFileSync(outPath, img.toPNG());
  return outPath;
}

function attachConsoleRecorder(win, bucket) {
  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 3) bucket.push(message);
  });
  win.webContents.on('render-process-gone', (_e, details) => {
    bucket.push(`renderer-gone: ${details.reason}`);
  });
}

async function runWindowsTest() {
  const errors = [];
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    x: -2400,
    y: 0,
    show: true,
    focusable: false,
    skipTaskbar: true,
    backgroundColor: '#F7F6F2',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });
  attachConsoleRecorder(win, errors);
  await win.loadURL('wcapp://local/index.html');
  await wait(1200);

  const initInfo = await win.webContents.executeJavaScript(`(() => ({
    platform: window.WCNative?.getPlatform?.(),
    nativeAttr: document.documentElement.getAttribute('data-native-platform'),
    overflowX: document.documentElement.scrollWidth - window.innerWidth,
    title: document.title
  }))()`);

  // 点击首屏「宿舍电器」
  const topicRes = await win.webContents.executeJavaScript(`(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const hit = btns.find(b => b.textContent.includes('宿舍电器'));
    if (hit) hit.click();
    return { found: Boolean(hit), text: hit?.textContent?.trim() || '' };
  })()`);
  await wait(900);
  await capture(win, 'win_home_desktop.png');

  // 打开学年政策日历弹窗
  await win.webContents.executeJavaScript(`window.__wcOpenNativeShortcut && window.__wcOpenNativeShortcut('calendar');`);
  await waitFor(win, `document.getElementById('wcPolicyCalendarDialog')?.open && document.querySelectorAll('.pc-event-card').length === 10`, 10000);
  await win.webContents.executeJavaScript(`document.getAnimations?.().forEach(a => { try { a.finish(); } catch {} });`);
  await wait(250);
  const calInfo = await win.webContents.executeJavaScript(`(() => {
    const dlg = document.getElementById('wcPolicyCalendarDialog');
    const st = dlg ? getComputedStyle(dlg) : null;
    const rect = dlg ? dlg.getBoundingClientRect() : null;
    return {
      open: Boolean(dlg?.open),
      eventCount: dlg ? dlg.querySelectorAll('.pc-event-card').length : 0,
      exportEnabled: Boolean(dlg && !dlg.querySelector('#pcExportIcsBtn')?.disabled),
      opacity: st?.opacity,
      display: st?.display,
      rect: rect ? { w: Math.round(rect.width), h: Math.round(rect.height), top: Math.round(rect.top) } : null
    };
  })()`);
  await capture(win, 'win_calendar_modal.png');

  // 关闭弹窗并跳转 #me 检查原生客户端卡片
  await win.webContents.executeJavaScript(`document.getElementById('wcPolicyCalendarDialog')?.close(); location.hash = '#me';`);
  await wait(900);
  const meInfo = await win.webContents.executeJavaScript(`(() => ({
    cardText: document.getElementById('meOfflinePwaCard')?.textContent?.replace(/\\s+/g, ' ').trim() || ''
  }))()`);

  win.destroy();
  return { initInfo, topicRes, calInfo, meInfo, consoleErrors: errors };
}

function startStaticServer(baseDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      try {
        let reqPath = decodeURIComponent(String(req.url || '/').split('?')[0].split('#')[0]);
        if (!reqPath || reqPath === '/') reqPath = '/index.html';
        else if (reqPath.endsWith('/')) reqPath = `${reqPath}index.html`;
        const target = path.resolve(baseDir, `.${reqPath}`);
        if (!target.startsWith(baseDir)) { res.writeHead(403); res.end('Forbidden'); return; }
        const file = fs.existsSync(target) && fs.statSync(target).isFile()
          ? target
          : (fs.existsSync(path.join(target, 'index.html')) ? path.join(target, 'index.html') : null);
        if (!file) { res.writeHead(404); res.end('Not Found'); return; }
        res.writeHead(200, { 'content-type': MIME_MAP[path.extname(file).toLowerCase()] || 'application/octet-stream' });
        res.end(fs.readFileSync(file));
      } catch {
        res.writeHead(500); res.end('Err');
      }
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

async function runAndroidTest(baseUrl) {
  const errors = [];
  const win = new BrowserWindow({
    width: 390,
    height: 844,
    x: -2400,
    y: 0,
    useContentSize: true,
    show: true,
    focusable: false,
    skipTaskbar: true,
    backgroundColor: '#F7F6F2',
    webPreferences: {
      preload: path.join(__dirname, 'verify-android-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });
  win.webContents.setUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36');
  attachConsoleRecorder(win, errors);
  await win.loadURL(`${baseUrl}/index.html`);
  await wait(1400);

  const initInfo = await win.webContents.executeJavaScript(`(() => ({
    platform: window.WCNative?.getPlatform?.(),
    nativeAttr: document.documentElement.getAttribute('data-native-platform'),
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    overflowX: document.documentElement.scrollWidth - window.innerWidth
  }))()`);
  await capture(win, 'android_home_390.png');

  // 切换到比学校并打开多校深度研报弹窗
  await win.webContents.executeJavaScript(`document.querySelector('#wcTabbar [data-nav="discover"]')?.click();`);
  await wait(900);
  const discOverflow = await win.webContents.executeJavaScript(`document.documentElement.scrollWidth - window.innerWidth`);
  await win.webContents.executeJavaScript(`document.getElementById('discOpenReportBtn')?.click();`);
  await waitFor(win, `document.getElementById('wcResearchReportDialog')?.open`, 8000);
  await wait(600);
  const reportDlgOpen = await win.webContents.executeJavaScript(`Boolean(document.getElementById('wcResearchReportDialog')?.open)`);
  const reportOverflow = await win.webContents.executeJavaScript(`document.documentElement.scrollWidth - window.innerWidth`);

  // 模拟 Android 物理返回键 → 应关闭弹窗
  const back1 = await win.webContents.executeJavaScript(`JSON.parse(window.__wcHandleNativeBack())`);
  await wait(300);

  // 打开学年政策日历，勾选 1 项并触发导出 .ics
  await win.webContents.executeJavaScript(`document.getElementById('discOpenCalendarBtn')?.click();`);
  await waitFor(win, `document.getElementById('wcPolicyCalendarDialog')?.open && document.querySelectorAll('.pc-event-card').length === 10`, 10000);
  await wait(400);
  const calState = await win.webContents.executeJavaScript(`(() => {
    const dlg = document.getElementById('wcPolicyCalendarDialog');
    const cb = dlg?.querySelector('[data-pc-done]');
    if (cb) cb.click();
    return {
      open: Boolean(dlg?.open),
      cards: dlg ? dlg.querySelectorAll('.pc-event-card').length : 0,
      overflowX: document.documentElement.scrollWidth - window.innerWidth
    };
  })()`);
  await wait(400);
  await capture(win, 'android_calendar_390.png');
  await win.webContents.executeJavaScript(`document.getElementById('pcExportIcsBtn')?.click();`);
  await wait(300);

  // 关闭日历弹窗，切到 #me，切暗黑主题
  await win.webContents.executeJavaScript(`document.getElementById('wcPolicyCalendarDialog')?.close(); document.querySelector('#wcTabbar [data-nav="me"]')?.click();`);
  await waitFor(win, `Boolean(document.getElementById('meOfflinePwaCard'))`, 8000);
  await win.webContents.executeJavaScript(`document.querySelector('[data-theme-pref="dark"]')?.click();`);
  await wait(450);
  const meInfo = await win.webContents.executeJavaScript(`(() => ({
    cardText: document.getElementById('meOfflinePwaCard')?.textContent?.replace(/\\s+/g, ' ').trim() || '',
    theme: document.documentElement.getAttribute('data-theme'),
    overflowX: document.documentElement.scrollWidth - window.innerWidth
  }))()`);
  await capture(win, 'android_me_dark_390.png');

  // 模拟 Android 返回键：非首页 -> 回首页；首页 -> exit-candidate
  const back2 = await win.webContents.executeJavaScript(`JSON.parse(window.__wcHandleNativeBack())`);
  await wait(500);
  const back3 = await win.webContents.executeJavaScript(`JSON.parse(window.__wcHandleNativeBack())`);

  const bridgeLog = await win.webContents.executeJavaScript(`window.__wcAndroidReadLog ? window.__wcAndroidReadLog() : []`);
  win.destroy();

  const savedIcs = bridgeLog.find(x => x.type === 'save' && /\.ics$/i.test(x.filename));
  const icsDecoded = savedIcs ? Buffer.from(savedIcs.base64, 'base64').toString('utf8') : '';
  return {
    initInfo,
    discOverflow,
    reportDlgOpen,
    reportOverflow,
    calState,
    meInfo,
    back1,
    back2,
    back3,
    hapticCalls: bridgeLog.filter(x => x.type === 'haptic').length,
    themeCalls: bridgeLog.filter(x => x.type === 'theme').map(x => x.isDark),
    icsSaved: Boolean(savedIcs),
    icsFilename: savedIcs?.filename || '',
    icsValid: icsDecoded.includes('BEGIN:VCALENDAR') && icsDecoded.includes('TRIGGER:-P3D'),
    consoleErrors: errors
  };
}

app.on('window-all-closed', (e) => e.preventDefault());

app.whenReady().then(async () => {
  try {
    protocol.handle('wcapp', (req) => {
      const u = new URL(req.url);
      const base = u.hostname === 'android' ? ANDROID_WWW : WIN_WWW;
      return serveFrom(base, u.pathname);
    });

    let winReport;
    try { winReport = await runWindowsTest(); }
    catch (e) { winReport = { error: String(e?.stack || e) }; }

    let androidReport;
    const androidServer = await startStaticServer(ANDROID_WWW);
    try {
      const addr = androidServer.address();
      androidReport = await runAndroidTest(`http://127.0.0.1:${addr.port}`);
    } catch (e) {
      androidReport = { error: String(e?.stack || e) };
    } finally {
      androidServer.close();
    }

    const report = { windows: winReport, android: androidReport, outDir: OUT_DIR };
    fs.writeFileSync(path.join(OUT_DIR, 'report.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
    app.exit(0);
  } catch (err) {
    console.error('VERIFY FAILED:', err);
    app.exit(1);
  }
});
