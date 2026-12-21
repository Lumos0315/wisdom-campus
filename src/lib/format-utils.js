import { tryNativeSaveFile } from './native-bridge.js';
export function readLS(key, fallback) {
  try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v == null ? fallback : v; } catch { return fallback; }
}
export function writeLS(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
}
export function formatDateTime(ts) {
  const d = new Date(Number(ts) || Date.now());
  if (Number.isNaN(d.getTime())) return '';
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function extractDomain(url = '') {
  try { return new URL(String(url || '').trim()).hostname.replace(/^www\./i, ''); } catch { return ''; }
}
export function sanitizeFilename(name, fallback = 'export', maxLen = 64) {
  const cleaned = String(name || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, maxLen).trim();
  return cleaned || fallback;
}
export function downloadBlobFile(filename, content, mimeType = 'text/plain;charset=utf-8') {
  if (tryNativeSaveFile({ filename, content, mimeType, share: true })) return true;
  try {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: filename, rel: 'noopener' });
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch {} }, 5000);
    return true;
  } catch { return false; }
}
