import { maskSensitiveInput } from './text-signals.js';
import { BOOKMARKS_STORAGE_KEY, listBookmarks } from './bookmarks.js';
import { bus, getSavedSchool, setGlobalSchool } from './bus.js';
import { readLS, writeLS } from './format-utils.js';
import { applyThemePreference, getThemePreference } from './master-ux.js';

export const BACKUP_SCHEMA_VERSION = 'wc-workspace-v14';
export const POLICY_CALENDAR_BACKUP_KEY = 'wc-policy-cal-v16';
export const ROADMAP_DONE_BACKUP_KEY = 'wc-roadmap-done-v16';
const TOOL_HISTORY_KEY = 'wc-ai-tool-history-v13';
const TT_DATA_KEY = 'wc-v8-tt-courses';
const TT_PERSIST_KEY = 'wc-v8-tt-persist';
const MAX_ARRAY_LEN = 300;

function sanitizeSchoolIdMap(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    const school = String(k || '').trim().slice(0, 60);
    if (!school || !Array.isArray(v)) continue;
    const ids = Array.from(new Set(v.map(x => String(x || '').trim()).filter(Boolean))).slice(0, 100);
    if (ids.length) out[school] = ids;
  }
  return out;
}

function countMapIds(map) {
  return Object.values(map || {}).reduce((acc, arr) => acc + (Array.isArray(arr) ? arr.length : 0), 0);
}

function mergeSchoolIdMaps(existing, incoming) {
  const out = { ...sanitizeSchoolIdMap(existing) };
  for (const [school, ids] of Object.entries(sanitizeSchoolIdMap(incoming))) {
    out[school] = Array.from(new Set([...(out[school] || []), ...ids])).slice(0, 100);
  }
  return out;
}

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
  const policyCalendar = sanitizeSchoolIdMap(readLS(POLICY_CALENDAR_BACKUP_KEY, {}));
  const roadmapProgress = sanitizeSchoolIdMap(readLS(ROADMAP_DONE_BACKUP_KEY, {}));
  const school = String(getSavedSchool() || '').trim();
  const themePref = String(getThemePreference() || 'system');

  const counts = {
    bookmarks: bookmarks.length,
    toolHistory: toolHistory.length,
    timetable: timetableCourses.length,
    archive: archive.length,
    policyCalendar: countMapIds(policyCalendar),
    roadmapProgress: countMapIds(roadmapProgress)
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
      policyCalendar,
      roadmapProgress,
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
  const policyCalendar = sanitizeSchoolIdMap(d.policyCalendar);
  const roadmapProgress = sanitizeSchoolIdMap(d.roadmapProgress);
  const prefs = {
    school: String(d.prefs?.school || '').trim(),
    themePref: ['light', 'dark', 'system'].includes(d.prefs?.themePref) ? d.prefs.themePref : 'system'
  };
  const counts = {
    bookmarks: bookmarks.length,
    toolHistory: toolHistory.length,
    timetable: timetableCourses.length,
    archive: archive.length,
    policyCalendar: countMapIds(policyCalendar),
    roadmapProgress: countMapIds(roadmapProgress)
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
        policyCalendar,
        roadmapProgress,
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
  const { bookmarks, toolHistory, timetable, archive, policyCalendar, roadmapProgress, prefs } = parsed.bundle.data;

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

  const mergedCal = merge ? mergeSchoolIdMaps(readLS(POLICY_CALENDAR_BACKUP_KEY, {}), policyCalendar) : sanitizeSchoolIdMap(policyCalendar);
  const mergedRm = merge ? mergeSchoolIdMaps(readLS(ROADMAP_DONE_BACKUP_KEY, {}), roadmapProgress) : sanitizeSchoolIdMap(roadmapProgress);
  if (Object.keys(mergedCal).length || !merge) writeLS(POLICY_CALENDAR_BACKUP_KEY, mergedCal);
  if (Object.keys(mergedRm).length || !merge) writeLS(ROADMAP_DONE_BACKUP_KEY, mergedRm);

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
      archiveAdded,
      policyCalendar: countMapIds(mergedCal),
      roadmapProgress: countMapIds(mergedRm)
    }
  };
}
