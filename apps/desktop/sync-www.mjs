import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');
const distDir = path.join(rootDir, 'dist');
const wwwDir = path.join(__dirname, 'www');
const brandPng = path.join(rootDir, 'assets', 'brand-mark-v7.png');
const brand64 = path.join(rootDir, 'assets', 'brand-mark-v7-64.png');
const iconOut = path.join(__dirname, 'icon.ico');
const trayOut = path.join(__dirname, 'tray-icon.png');

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  throw new Error('dist/index.html 不存在，请先在项目根目录执行 npm run build');
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

fs.rmSync(wwwDir, { recursive: true, force: true });
copyDir(distDir, wwwDir);

if (fs.existsSync(brand64)) fs.copyFileSync(brand64, trayOut);
else if (fs.existsSync(brandPng)) fs.copyFileSync(brandPng, trayOut);

function writePngIcoFallback(pngPath, icoPath) {
  const png = fs.readFileSync(pngPath);
  const header = Buffer.alloc(22);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  header.writeUInt8(0, 6);
  header.writeUInt8(0, 7);
  header.writeUInt8(0, 8);
  header.writeUInt8(0, 9);
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(png.length, 14);
  header.writeUInt32LE(22, 18);
  fs.writeFileSync(icoPath, Buffer.concat([header, png]));
}

let madeIco = false;
if (fs.existsSync(brandPng)) {
  try {
    const pyScript = `
from PIL import Image
im = Image.open(r"${brandPng}").convert("RGBA")
im.save(r"${iconOut}", format="ICO", sizes=[(256,256),(128,128),(64,64),(48,48),(32,32),(16,16)])
print("PIL ICO OK")
`;
    execFileSync('python', ['-c', pyScript], { stdio: 'pipe' });
    madeIco = fs.existsSync(iconOut) && fs.statSync(iconOut).size > 1000;
  } catch {
    madeIco = false;
  }
  if (!madeIco) writePngIcoFallback(brandPng, iconOut);
}

console.log(`[sync-desktop] 已同步 dist/ -> www/ ，icon.ico=${madeIco ? '多尺寸 ICO' : 'PNG-in-ICO 回退'} (${fs.existsSync(iconOut) ? fs.statSync(iconOut).size : 0}B)`);
