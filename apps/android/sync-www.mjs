import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');
const distDir = path.join(rootDir, 'dist');
const wwwDir = path.join(__dirname, 'app', 'src', 'main', 'assets', 'www');
const resDir = path.join(__dirname, 'app', 'src', 'main', 'res');
const brandPng = path.join(rootDir, 'assets', 'brand-mark-v7.png');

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

// 同步品牌图标至 mipmap 与启动页 drawable
const mipmapDir = path.join(resDir, 'mipmap-xxxhdpi');
const drawableDir = path.join(resDir, 'drawable');
fs.mkdirSync(mipmapDir, { recursive: true });
fs.mkdirSync(drawableDir, { recursive: true });
if (fs.existsSync(brandPng)) {
  fs.copyFileSync(brandPng, path.join(mipmapDir, 'ic_launcher.png'));
  fs.copyFileSync(brandPng, path.join(mipmapDir, 'ic_launcher_round.png'));
  fs.copyFileSync(brandPng, path.join(drawableDir, 'ic_splash_logo.png'));
}

let count = 0;
function countFiles(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) countFiles(p);
    else count += 1;
  }
}
countFiles(wwwDir);
console.log(`[sync-android] 已同步 ${count} 个静态文件至 ${wwwDir}`);
