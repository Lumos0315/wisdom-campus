import { maskSensitiveInput } from './text-signals.js';
import { bus } from './bus.js';
import { extractDomain, readLS, writeLS } from './format-utils.js';

export const BOOKMARKS_STORAGE_KEY = 'wc-bookmarks-v12';
const MAX_BOOKMARKS = 200;

function normalizeBookmarkEntry(row = {}, existing = null) {
  const id = String(row.id || existing?.id || `${row.school || 'school'}::${row.question_no || row.title || Date.now()}`);
  return {
    id,
    question_no: Number(row.question_no ?? existing?.question_no ?? 0) || 0,
    school: String(row.school || existing?.school || '').trim(),
    city: String(row.city || existing?.city || '').trim(),
    title: String(row.title || existing?.title || '未命名规定').trim(),
    category: String(row.category || existing?.category || '').trim(),
    answer: String(row.answer || existing?.answer || '').slice(0, 1200),
    caveat: String(row.caveat || existing?.caveat || '').slice(0, 400),
    source_url: ((u) => (/^https?:\/\//i.test(u) ? u : ''))(String(row.source_url || existing?.source_url || '').trim()),
    source_type: String(row.source_type || existing?.source_type || '').trim(),
    source_date: String(row.source_date || existing?.source_date || '').trim(),
    effectiveGrade: String(row.effectiveGrade || row.grade || existing?.effectiveGrade || '').trim(),
    trustScore: Number(row.trustScore ?? existing?.trustScore ?? 0) || 0,
    note: typeof existing?.note === 'string' ? existing.note : '',
    savedAt: existing?.savedAt || Date.now(),
    updatedAt: Date.now()
  };
}

export function listBookmarks() {
  const arr = readLS(BOOKMARKS_STORAGE_KEY, []);
  if (!Array.isArray(arr)) return [];
  return arr
    .filter(x => x && x.id)
    .sort((a, b) => (b.updatedAt || b.savedAt || 0) - (a.updatedAt || a.savedAt || 0));
}

function saveBookmarks(list) {
  const trimmed = (Array.isArray(list) ? list : []).slice(0, MAX_BOOKMARKS);
  writeLS(BOOKMARKS_STORAGE_KEY, trimmed);
  try { bus.emit('bookmarks:change', trimmed); } catch {}
  return trimmed;
}

export function getBookmark(id) {
  if (!id) return null;
  const key = String(id);
  return listBookmarks().find(x => String(x.id) === key) || null;
}

export function isBookmarked(id) {
  return Boolean(getBookmark(id));
}

export function toggleBookmark(row) {
  if (!row || !row.id) return { saved: false, item: null, list: listBookmarks() };
  const key = String(row.id);
  const current = listBookmarks();
  const idx = current.findIndex(x => String(x.id) === key);
  if (idx >= 0) {
    current.splice(idx, 1);
    const next = saveBookmarks(current);
    return { saved: false, item: null, list: next };
  }
  const entry = normalizeBookmarkEntry(row, null);
  const next = saveBookmarks([entry, ...current]);
  return { saved: true, item: entry, list: next };
}

export function updateBookmarkNote(id, rawNote = '', rowFallback = null) {
  if (!id) return null;
  const key = String(id);
  const safeNote = maskSensitiveInput(String(rawNote || '').trim()).slice(0, 600);
  const current = listBookmarks();
  const idx = current.findIndex(x => String(x.id) === key);
  let item;
  if (idx >= 0) {
    item = { ...current[idx], note: safeNote, updatedAt: Date.now() };
    current[idx] = item;
  } else if (rowFallback) {
    item = { ...normalizeBookmarkEntry(rowFallback, null), note: safeNote, updatedAt: Date.now() };
    current.unshift(item);
  } else {
    return null;
  }
  saveBookmarks(current);
  return item;
}

export function removeBookmark(id) {
  if (!id) return listBookmarks();
  const key = String(id);
  return saveBookmarks(listBookmarks().filter(x => String(x.id) !== key));
}

export function filterBookmarks(list = [], keyword = '') {
  const arr = Array.isArray(list) ? list : [];
  const kw = String(keyword || '').trim().toLowerCase();
  if (!kw) return arr;
  return arr.filter(it => `${it.school || ''} ${it.title || ''} ${it.category || ''} ${it.answer || ''} ${it.note || ''}`.toLowerCase().includes(kw));
}

export function formatBookmarksMarkdown(list = []) {
  const arr = Array.isArray(list) ? list : [];
  if (!arr.length) return '# WisdomCampus 个人校规批注笔记本\n\n暂无收藏的校规条目。';
  const lines = [
    '# WisdomCampus 个人校规批注笔记本',
    `> 共收藏 ${arr.length} 条校规 · 导出日期 ${new Date().toISOString().slice(0, 10)}（所有出处保留高校官网链接，私人批注已完成本地脱敏）`,
    ''
  ];
  arr.forEach((it, idx) => {
    const safeUrl = (it.source_url && /^https?:\/\//i.test(String(it.source_url).trim())) ? String(it.source_url).trim() : '';
    const dom = extractDomain(safeUrl) || it.source_type || '公开渠道';
    const safeNote = it.note ? maskSensitiveInput(String(it.note).trim()) : '';
    lines.push(`## ${idx + 1}. ${it.school || '高校'} · ${it.title || '公开条文'}`);
    lines.push(`- 出处：${dom}${it.source_date ? ` ｜ 核验日期：${it.source_date}` : ''}${it.effectiveGrade ? ` ｜ 来源等级：${it.effectiveGrade}` : ''}`);
    if (safeUrl) lines.push(`- 官网原文：${safeUrl}`);
    if (safeNote) lines.push('', `> **我的批注**：${safeNote}`);
    if (it.answer) lines.push('', it.answer.slice(0, 320) + (it.answer.length > 320 ? '…' : ''));
    lines.push('');
  });
  return lines.join('\n').trim();
}
