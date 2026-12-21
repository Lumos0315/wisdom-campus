import { maskSensitiveInput } from './action-kit-engine.js';
import { BOOKMARKS_STORAGE_KEY, listBookmarks } from './bookmarks.js';
import { bus, getSavedSchool, setGlobalSchool } from './bus.js';
import { readLS, writeLS } from './format-utils.js';
import { applyThemePreference, getThemePreference } from './master-ux.js';

export const BACKUP_SCHEMA_VERSION = 'wc-workspace-v14';
const TOOL_HISTORY_KEY = 'wc-ai-tool-history-v13';
const TT_DATA_KEY = 'wc-v8-tt-courses';
const TT_PERSIST_KEY = 'wc-v8-tt-persist';
const MAX_ARRAY_LEN = 300;

function readArchiveList() {
  try {
    if (typeof window !== 'undefined' && typeof window.WCLiving?.loadProblemArchive === 'function') {
      const list = window.WCLiving.loadProblemArchive();
      return Array.isArray(list) ? list : [];
    }
  } catch {}
  return [];
}

function sanitizeArray(arr, mapFn) {
  if (!Array.isArray(arr)) return [];
  return arr.slice(0, MAX_ARRAY_LEN).filter(x => x && typeof x === 'object').map(mapFn);
}

export function buildWorkspaceBackupBundle() {
  const bookmarks = listBookmarks();
  const toolHistory = sanitizeArray(readLS(TOOL_HISTORY_KEY, []), (it) => ({
    ...it,
    input: maskSensitiveInput(String(it.input || '')).slice(0, 1000),
    output: maskSensitiveInput(String(it.output || '')).slice(0, 4000)
  }));
  const timetableCourses = sanitizeArray(readLS(TT_DATA_KEY, []), (c) => ({ ...c }));
  const timetablePersist = Boolean(readLS(TT_PERSIST_KEY, false));
  const archive = readArchiveList().slice(0, MAX_ARRAY_LEN);
  const school = String(getSavedSchool() || '').trim();
  const themePref = String(getThemePreference() || 'system');

  const counts = {
    bookmarks: bookmarks.length,
    toolHistory: toolHistory.length,
    timetable: timetableCourses.length,
    archive: archive.length
  };

  return {
    schema: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    counts,
    data: {
      bookmarks,
      toolHistory,
      timetable: { persist: timetablePersist, courses: timetableCourses },
      archive,
      prefs: { school, themePref }
    }
  };
}

export function parseWorkspaceBackupBundle(rawJson) {
  let parsed;
  try {
    parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
  } catch {
    return { ok: false, bundle: null, counts: null, error: '备份文件不是合法的 JSON 格式' };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, bundle: null, counts: null, error: '备份文件内容为空或结构无效' };
  }
  if (parsed.schema !== BACKUP_SCHEMA_VERSION) {
    return { ok: false, bundle: null, counts: null, error: `不支持的备份版本（预期 ${BACKUP_SCHEMA_VERSION}）` };
  }
  const d = parsed.data && typeof parsed.data === 'object' ? parsed.data : {};
  const bookmarks = sanitizeArray(d.bookmarks, (bm) => ({
    ...bm,
    note: maskSensitiveInput(String(bm.note || '')).slice(0, 600)
  })).filter(bm => bm.id);
  const toolHistory = sanitizeArray(d.toolHistory, (th) => ({
    ...th,
    input: maskSensitiveInput(String(th.input || '')).slice(0, 1000),
    output: maskSensitiveInput(String(th.output || '')).slice(0, 4000)
  })).filter(th => th.id && th.toolId);
  const ttRaw = d.timetable && typeof d.timetable === 'object' ? d.timetable : {};
  const timetableCourses = sanitizeArray(ttRaw.courses, (c) => ({ ...c })).filter(c => c.name);
  const archive = sanitizeArray(d.archive, (a) => ({ ...a })).filter(a => a.q || a.id);
  const prefs = {
    school: String(d.prefs?.school || '').trim(),
    themePref: ['light', 'dark', 'system'].includes(d.prefs?.themePref) ? d.prefs.themePref : 'system'
  };
  const counts = {
    bookmarks: bookmarks.length,
    toolHistory: toolHistory.length,
    timetable: timetableCourses.length,
    archive: archive.length
  };
  return {
    ok: true,
    error: '',
    counts,
    bundle: {
      schema: BACKUP_SCHEMA_VERSION,
      exportedAt: String(parsed.exportedAt || new Date().toISOString()),
      counts,
      data: {
        bookmarks,
        toolHistory,
        timetable: { persist: Boolean(ttRaw.persist || timetableCourses.length), courses: timetableCourses },
        archive,
        prefs
      }
    }
  };
}

function mergeByKey(existing = [], incoming = [], keyFn) {
  const map = new Map();
  for (const item of existing) {
    const k = keyFn(item);
    if (k) map.set(k, item);
  }
  let added = 0;
  for (const item of incoming) {
    const k = keyFn(item);
    if (!k) continue;
    if (!map.has(k)) added += 1;
    map.set(k, item);
  }
  return { merged: Array.from(map.values()).slice(0, MAX_ARRAY_LEN), added };
}

export function restoreWorkspaceBackupBundle(bundle, { merge = true } = {}) {
  const parsed = parseWorkspaceBackupBundle(bundle);
  if (!parsed.ok) return { ok: false, error: parsed.error, restored: null };
  const { bookmarks, toolHistory, timetable, archive, prefs } = parsed.bundle.data;

  const bmRes = merge
    ? mergeByKey(listBookmarks(), bookmarks, x => String(x?.id || ''))
    : { merged: bookmarks, added: bookmarks.length };
  writeLS(BOOKMARKS_STORAGE_KEY, bmRes.merged);
  try { bus.emit('bookmarks:change', bmRes.merged); } catch {}

  const curHist = Array.isArray(readLS(TOOL_HISTORY_KEY, [])) ? readLS(TOOL_HISTORY_KEY, []) : [];
  const histRes = merge
    ? mergeByKey(curHist, toolHistory, x => String(x?.id || ''))
    : { merged: toolHistory, added: toolHistory.length };
  writeLS(TOOL_HISTORY_KEY, histRes.merged);

  const curTt = Array.isArray(readLS(TT_DATA_KEY, [])) ? readLS(TT_DATA_KEY, []) : [];
  const ttRes = merge
    ? mergeByKey(curTt, timetable.courses, x => String(x?.id || `${x?.name}-${x?.day}-${x?.slot}`))
    : { merged: timetable.courses, added: timetable.courses.length };
  if (timetable.persist || ttRes.merged.length) {
    writeLS(TT_PERSIST_KEY, true);
    writeLS(TT_DATA_KEY, ttRes.merged);
  }

  let archiveAdded = 0;
  if (archive.length) {
    if (typeof window !== 'undefined' && typeof window.WCLiving?.importProblemArchiveJson === 'function') {
      try {
        if (!merge && typeof window.WCLiving.clearProblemArchive === 'function') window.WCLiving.clearProblemArchive();
        const imp = window.WCLiving.importProblemArchiveJson(JSON.stringify(archive));
        archiveAdded = Number(imp?.added) || archive.length;
      } catch {}
    } else {
      archiveAdded = archive.length;
    }
  }

  if (prefs.school && (!merge || !getSavedSchool())) {
    try { setGlobalSchool(prefs.school); } catch {}
  }
  if (prefs.themePref && !merge) {
    try { applyThemePreference(prefs.themePref, { persist: true }); } catch {}
  }

  return {
    ok: true,
    error: '',
    restored: {
      bookmarks: bmRes.merged.length,
      bookmarksAdded: bmRes.added,
      toolHistory: histRes.merged.length,
      timetable: ttRes.merged.length,
      archiveAdded
    }
  };
}
