import { tryNativeSaveFile } from './native-bridge.js';
export function readLS(key, fallback) {
  try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v == null ? fallback : v; } catch { return fallback; }
}
export function writeLS(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch { return false; }
}
export function readLSString(key, fallback = '') {
  try { const v = localStorage.getItem(key); return v == null ? fallback : v; } catch { return fallback; }
}
export function writeLSString(key, val) {
  try { localStorage.setItem(key, String(val ?? '')); return true; } catch { return false; }
}
export function removeLS(key) {
  try { localStorage.removeItem(key); } catch {}
}
const WIN_RESERVED_NAMES = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i;
export function formatDateTime(ts) {
  let d;
  if (ts == null || ts === '') {
    d = new Date();
  } else if (ts instanceof Date) {
    d = ts;
  } else if (typeof ts === 'number' || /^\d+$/.test(String(ts).trim())) {
    d = new Date(Number(ts));
  } else {
    d = new Date(String(ts));
  }
  if (Number.isNaN(d.getTime())) return '';
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function extractDomain(url = '') {
  try {
    const u = new URL(String(url || '').trim());
    if (!/^https?:$/i.test(u.protocol)) return '';
    return u.hostname.replace(/^www\./i, '');
  } catch { return ''; }
}
export function sanitizeFilename(name, fallback = 'export', maxLen = 64) {
  const cleaned = String(name || '')
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/\.+$/g, '')
    .trim()
    .slice(0, maxLen)
    .replace(/\.+$/g, '')
    .trim();
  if (!cleaned || WIN_RESERVED_NAMES.test(cleaned)) return fallback;
  return cleaned;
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
