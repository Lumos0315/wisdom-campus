import { coordsForCity } from '../data/city-coords.js';
import { setMetricsFromLiveStats, setMetricsFromQuickStats, resetMetricsOffline } from '../data/metrics.js';
import { computeFinalTrust, extractOfficialUrl, isBareHomepageUrl, predictLifespan } from '../data/source-trust.js';
import { appState, bus } from './bus.js';
import { readLS, writeLS } from './format-utils.js';
import { readHandbookCache, writeHandbookCache } from './idb-cache.js';
import {
  buildSingleSchoolTimelineNodes,
  buildTimelineYearNodes,
  buildYearCategoryHeatmap,
  computeSchoolCompleteness,
  countSchoolsByTopic,
  extractSearchKeywords,
  matchConflictRowsByQuery,
  verifyCrossSources
} from './handbook-analytics.js';
import { applyNaturalFilters, classifyStances, currentSemesterStart, scoreSearchPool } from './handbook-search.js';
import { detectSchools, registerSchoolNames } from './school-mention.js';
import { getSupabaseAnonKey, getSupabaseHeaders, getSupabaseUrl, isSupabaseFeatureEnabled } from './supabase-config.js';
export { applyNaturalFilters, buildYearCategoryHeatmap, computeSchoolCompleteness, currentSemesterStart, verifyCrossSources };
const SELECT_ACTIVE_COLS = 'id,school,city,question_no,answer,grade,source_type,source_url,source_date,caveat';
export const DEFAULT_SAMPLE_SCHOOL = '湖南文理学院';
let allRowsCache = null;
let loadPromise = null;
let schoolsMetaCache = null;
let customTrustMap = null;
const searchMemoCache = new Map();
const topicSliceCache = new Map();
const conflictDatasetCache = new Map();
const schoolRowsCache = new Map();
const schoolRowsInflight = new Map();
const SCHOOL_ROWS_TTL = 10 * 60e3;
const CONFLICT_CACHE_TTL = 5 * 60e3;
function clearDerivedCaches() {
  schoolsMetaCache = null;
  searchMemoCache.clear();
  topicSliceCache.clear();
  conflictDatasetCache.clear();
  schoolRowsCache.clear();
}
async function supaRest(path, { method = 'GET', body, timeoutMs = 15000 } = {}) {
  const base = getSupabaseUrl();
  if (!base || !getSupabaseAnonKey()) return null;
  const headers = getSupabaseHeaders();
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${base}/rest/v1/${path}`, { method, headers, body, signal: ctrl.signal });
    return res.ok ? await res.json() : null;
  } catch { return null; }
  finally { clearTimeout(timer); }
}
export function getSeedRows() { return (typeof window !== 'undefined' && window.WCHandbookSeed && Array.isArray(window.WCHandbookSeed.rows)) ? window.WCHandbookSeed.rows : []; }
export function getSeedByNo(no) { return getSeedRows()[Number(no) - 1] || null; }
export function getTitleByNo(no) { const seed = getSeedByNo(no); return seed ? seed.title : `第 ${no} 问`; }
export function getCategoryByNo(no) { const seed = getSeedByNo(no); return (seed && Array.isArray(seed.tags) && (seed.tags[2] || seed.tags[1])) || '校园通用'; }
export function getLocalGenericCatalog() {
  return getSeedRows().map((s, idx) => {
    const info = (typeof window !== 'undefined' && typeof window.parseHandbookFull === 'function') ? window.parseHandbookFull(s) : { steps: [], text: s.body };
    return {
      id: `generic-catalog-${idx + 1}`, question_no: idx + 1, school: '通用目录（非单校官方）', city: '',
      title: s.title, category: (s.tags && (s.tags[2] || s.tags[1])) || '校园通用',
      answer: (info.steps && info.steps.length) ? info.steps.join('\n') : String(s.body || ''),
      caveat: info.boundary || '本地离线通用目录，仅供参考，请联网后核对本校最新官方条款。',
      source_type: '本地离线通用手册目录', source_url: '', source_date: '', isGenericOffline: true
    };
  });
}
export function enrichRow(row, peerRows = []) {
  const no = Number(row.question_no) || 1;
  const title = row.title || getTitleByNo(no);
  const category = row.category || getCategoryByNo(no);
  const cleanUrl = extractOfficialUrl(row.source_url || '');
  const normalizedRow = cleanUrl && cleanUrl !== row.source_url ? { ...row, raw_source_url: row.source_url, source_url: cleanUrl } : row;
  const cross = verifyCrossSources(normalizedRow, peerRows);
  const trust = computeFinalTrust(normalizedRow, { customScoreMap: customTrustMap, crossSourceCount: cross.uniqueSources, verifyCount: 0 });
  let effectiveGrade = cross.effectiveGrade;
  if (cleanUrl.toLowerCase().includes('shturl.cc') && (effectiveGrade === 'A' || effectiveGrade === 'B')) effectiveGrade = 'C';
  return {
    ...normalizedRow,
    answer: String(normalizedRow.answer || '').replace(/\s*snippet\s*/gi, '摘要'),
    caveat: String(normalizedRow.caveat || '').replace(/\s*snippet\s*/gi, '摘要').trim(),
    id: normalizedRow.id || `hb-${normalizedRow.school || 'gen'}-${no}-v${normalizedRow.version || 1}`,
    question_no: no, title, category, cross, effectiveGrade,
    trustScore: trust.finalScore, sourceTrust: trust.source, trafficLight: trust.light,
    lifespan: predictLifespan(normalizedRow, title),
    sourceIsBareHomepage: isBareHomepageUrl(normalizedRow.source_url)
  };
}
/* C-2 极速统计 RPC（< 300ms 填满首页统计区与页脚，不等全量数据下载完成） */
let quickStatsPromise = null;
const QUICK_STATS_CACHE_KEY = 'wc-quick-stats-v1';
const QUICK_STATS_CACHE_TTL = 10 * 60e3;
function applyQuickStatsCache() {
  const raw = readLS(QUICK_STATS_CACHE_KEY, null);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !raw.quick || typeof raw.quick !== 'object' || Array.isArray(raw.quick) || Date.now() - Number(raw.savedAt || 0) > QUICK_STATS_CACHE_TTL) return;
  if (Number(raw.quick.answers) > 0 && Number(raw.quick.schools) > 0) {
    bus.emit('stats:quick', { ...raw.quick, metrics: setMetricsFromQuickStats(raw.quick), fromCache: true });
  }
}
export async function fetchQuickStats() {
  if (quickStatsPromise) return quickStatsPromise;
  const base = getSupabaseUrl();
  if (!base || !getSupabaseAnonKey()) return null;
  applyQuickStatsCache();
  const myPromise = (async () => {
    const requestStats = async () => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 15000);
      try {
        const headers = getSupabaseHeaders({ 'Content-Type': 'application/json' });
        const [rpcRes, latestRes] = await Promise.all([
          fetch(`${base}/rest/v1/rpc/handbook_quick_stats`, { method: 'POST', headers, body: '{}', signal: ctrl.signal }),
          fetch(`${base}/rest/v1/handbook_answers?select=id,verified_at&superseded_by=is.null&order=id.desc&limit=1`, { headers, signal: ctrl.signal }).catch(() => null)
        ]);
        if (!rpcRes.ok) return null;
        const quick = await rpcRes.json();
        let latestId = '';
        if (latestRes && latestRes.ok) {
          const arr = await latestRes.json();
          if (Array.isArray(arr) && arr[0]) latestId = `${arr[0].id || ''}:${arr[0].verified_at || ''}`;
        }
        return { quick, latestId };
      } catch { return null; }
      finally { clearTimeout(timer); }
    };
    let payload = await requestStats();
    if (!payload) { await new Promise(r => setTimeout(r, 900)); payload = await requestStats(); }
    if (!payload) return null;
    const quick = payload.quick || {};
    const versionTag = `v9.4|a:${quick.answers || 0}|s:${quick.schools || 0}|t:${quick.topics || 0}|l:${payload.latestId}`;
    if (Number(quick?.answers) > 0) {
      writeLS(QUICK_STATS_CACHE_KEY, { savedAt: Date.now(), quick });
      if (appState.dbStatus === 'offline') {
        appState.dbStatus = 'loading';
        appState.dbError = '';
        bus.emit('db:status', { status: 'loading' });
      }
    }
    bus.emit('stats:quick', { ...quick, versionTag, metrics: setMetricsFromQuickStats(quick) });
    return { ...quick, versionTag };
  })();
  quickStatsPromise = myPromise;
  try { return await myPromise; }
  finally { if (quickStatsPromise === myPromise) quickStatsPromise = null; }
}
function hydrateRows(raw) {
  const familyMap = new Map();
  raw.forEach(r => {
    const k = `${r.school || ''}\u0000${r.question_no}`;
    if (!familyMap.has(k)) familyMap.set(k, []);
    familyMap.get(k).push(r);
  });
  return raw.map(r => enrichRow(r, familyMap.get(`${r.school || ''}\u0000${r.question_no}`)));
}
/* C-1 只下载有效条目（superseded_by=is.null，去 created_at/updated_at）+ C-3 IndexedDB 缓存与版本核对 */
export async function loadAllHandbookAnswers(force = false) {
  if (allRowsCache && !force && appState.dbStatus === 'live') return allRowsCache;
  if (loadPromise && !force) return loadPromise;
  appState.dbStatus = 'loading';
  appState.dbError = '';
  const myLoadPromise = (async () => {
    const base = getSupabaseUrl();
    const key = getSupabaseAnonKey();
    if (!base || !key) return markOffline('未配置 Supabase 数据库连接参数');
    if (isSupabaseFeatureEnabled('WC_ENABLE_V8_TABLES', true)) fetchOptionalTrustScores().catch(() => {});
    let hasWarmCache = false;
    const [cached, quick] = await Promise.all([force ? Promise.resolve(null) : readHandbookCache(), fetchQuickStats()]);
    if (cached?.rows?.length) {
      allRowsCache = hydrateRows(cached.rows);
      finalizeLiveStats(allRowsCache);
      hasWarmCache = true;
      if (!force && (!quick?.versionTag || cached.versionTag === quick.versionTag)) return allRowsCache;
    }
    const pageSize = 1000;
    const fetchPage = async (offset, withCount, attempt = 0) => {
      const params = new URLSearchParams({ select: SELECT_ACTIVE_COLS, superseded_by: 'is.null', order: 'id.asc', limit: String(pageSize), offset: String(offset) });
      const headers = getSupabaseHeaders(withCount ? { Prefer: 'count=exact' } : {});
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 35000);
      try {
        const res = await fetch(`${base}/rest/v1/handbook_answers?${params.toString()}`, { headers, signal: ctrl.signal });
        if (!res.ok) throw new Error(`Supabase REST 返回 HTTP ${res.status}`);
        const rows = await res.json();
        const total = Number(String(res.headers.get('content-range') || '').split('/')[1]);
        return { rows: Array.isArray(rows) ? rows : [], total: Number.isFinite(total) ? total : 0 };
      } catch (err) {
        if (attempt < 2) { await new Promise(r => setTimeout(r, 800 * (attempt + 1))); return fetchPage(offset, withCount, attempt + 1); }
        throw err;
      } finally { clearTimeout(timer); }
    };
    try {
      const first = await fetchPage(0, true);
      const pages = [first.rows];
      if (first.total > pageSize) {
        const offsets = [];
        for (let off = pageSize; off < first.total && off < 100000; off += pageSize) offsets.push(off);
        const results = new Array(offsets.length);
        let cursor = 0;
        const worker = async () => { while (cursor < offsets.length) { const idx = cursor++; results[idx] = (await fetchPage(offsets[idx], false)).rows; } };
        await Promise.all(Array.from({ length: Math.min(4, offsets.length) }, () => worker()));
        results.forEach(r => { if (r) pages.push(r); });
      }
      const raw = pages.flat().sort((a, b) => (Number(a.question_no) - Number(b.question_no)) || String(a.school || '').localeCompare(String(b.school || ''), 'zh-CN'));
      if (!raw.length) throw new Error('数据库返回空集');
      allRowsCache = hydrateRows(raw);
      finalizeLiveStats(allRowsCache);
      const finalTag = quick?.versionTag || `v9.4|a:${raw.length}|s:${appState.stats?.totalSchools || 0}|t:${appState.stats?.totalTopics || 0}`;
      writeHandbookCache(finalTag, raw).catch(() => {});
      return allRowsCache;
    } catch (err) {
      if (hasWarmCache && allRowsCache?.length > 0) return allRowsCache;
      return markOffline(err?.name === 'AbortError' ? '连接云端真库超时，请检查会议室或校园网络' : (err?.message || '网络连接失败'));
    }
  })();
  loadPromise = myLoadPromise;
  try { return await myLoadPromise; }
  finally { if (loadPromise === myLoadPromise) loadPromise = null; }
}
function markOffline(reason) {
  allRowsCache = [];
  clearDerivedCaches();
  appState.dbStatus = 'offline';
  appState.dbError = reason;
  appState.dbReady = false;
  appState.stats = null;
  resetMetricsOffline();
  bus.emit('db:status', { status: 'offline', error: reason });
  return [];
}
async function fetchOptionalTrustScores() {
  const rows = await supaRest('source_trust_scores?select=source_domain,score');
  if (Array.isArray(rows) && rows.length) {
    customTrustMap = {};
    rows.forEach(r => { if (r.source_domain) customTrustMap[r.source_domain.toLowerCase()] = Number(r.score); });
  }
}
/* 单一真相源精确统计（彻底杜绝 247 种子充数与两端数字不一致） */
function finalizeLiveStats(rows) {
  const active = rows.filter(r => !r.superseded_by);
  const schoolSet = new Set(active.map(r => r.school).filter(Boolean));
  registerSchoolNames(Array.from(schoolSet));
  const citySet = new Set(active.map(r => r.city).filter(Boolean));
  const topicSet = new Set(active.map(r => r.question_no).filter(n => Number.isInteger(n) && n > 0));
  const abCount = active.filter(r => r.effectiveGrade === 'A' || r.effectiveGrade === 'B').length;
  const linkCount = active.filter(r => /^https?:\/\//i.test(String(r.source_url || '').trim()) && !r.sourceIsBareHomepage).length;
  appState.stats = {
    totalAnswers: active.length, totalSchools: schoolSet.size, totalCities: citySet.size, totalTopics: topicSet.size,
    catalogTopics: getSeedRows().length,
    abRatio: active.length ? Number(((abCount / active.length) * 100).toFixed(1)) : 0,
    linkCount, linkRatio: active.length ? Math.round((linkCount / active.length) * 100) : 0,
    homepageOnlyCount: active.filter(r => r.sourceIsBareHomepage).length
  };
  setMetricsFromLiveStats(appState.stats);
  appState.dbStatus = 'live';
  appState.dbError = '';
  appState.dbReady = true;
  clearDerivedCaches();
  bus.emit('db:status', { status: 'live', stats: appState.stats });
  bus.emit('db:ready', appState.stats);
}
export function isHandbookCacheLive() { return Boolean(allRowsCache && allRowsCache.length && appState.dbStatus === 'live'); }
export async function getActiveAnswers(schoolName = '') {
  const active = (await loadAllHandbookAnswers()).filter(r => !r.superseded_by);
  return schoolName ? active.filter(r => r.school === schoolName) : active;
}
const HB_P1_SESSION_TTL = 5 * 60e3;
const HB_P1_COLD_TTL = 24 * 3600e3;
const HB_COLD_CACHE_RACE_MS = 2500;
function readHandbookP1Cache(cacheKey, maxAgeMs, storage) {
  try {
    const parsed = JSON.parse(storage.getItem(cacheKey) || 'null');
    if (!parsed || !Array.isArray(parsed.rawRows) || !parsed.rawRows.length) return null;
    if (Date.now() - Number(parsed.savedAt || 0) > maxAgeMs) return null;
    return { rows: hydrateRows(parsed.rawRows), total: Number(parsed.total) || parsed.rawRows.length, savedAt: Number(parsed.savedAt) || 0 };
  } catch { return null; }
}
function writeHandbookP1Cache(cacheKey, rawRows, total) {
  if (!Array.isArray(rawRows) || !rawRows.length) return;
  const payload = JSON.stringify({ savedAt: Date.now(), total: Number(total) || rawRows.length, rawRows: rawRows.slice(0, 36) });
  try { sessionStorage.setItem(cacheKey, payload); } catch {}
  try { localStorage.setItem(cacheKey, payload); } catch {}
}
/* 手册页服务端分页：默认不再为浏览一页而下载整张 4 万行表（支持同时匹配正文、校名与 247 条标题；首屏无筛选支持缓存加速与 2.5s 冷启动兜底） */
export async function fetchHandbookPage(opts = {}) {
  const base = getSupabaseUrl();
  if (!base || !getSupabaseAnonKey()) return { rows: [], total: 0, error: '未配置数据库' };
  const limit = Math.max(1, Math.min(200, Number(opts.limit) || 18));
  const offset = Math.max(0, Number(opts.offset) || 0);
  const params = new URLSearchParams({ select: SELECT_ACTIVE_COLS, superseded_by: 'is.null', order: 'id.asc', limit: String(limit), offset: String(offset) });
  let effectiveSchool = opts.school || '';
  let effectiveKeyword = String(opts.keyword || '').trim();
  if (!effectiveSchool && effectiveKeyword) {
    const schHit = detectSchools(effectiveKeyword);
    if (schHit?.singleSchool) { effectiveSchool = schHit.singleSchool; effectiveKeyword = String(schHit.strippedText || '').trim(); }
  }
  if (effectiveSchool) params.set('school', `eq.${effectiveSchool}`);
  if (Array.isArray(opts.categoryNos) && opts.categoryNos.length) params.set('question_no', `in.(${opts.categoryNos.join(',')})`);
  if (opts.gradeAB) params.set('grade', 'in.(A,B)');
  if (opts.hasLink) params.set('source_url', 'not.is.null');
  if (opts.semesterOnly) params.set('source_date', `gte.${currentSemesterStart()}`);
  const kws = extractSearchKeywords(effectiveKeyword, 2);
  if (kws.length) {
    const orParts = [];
    const titleMatchedNos = new Set();
    const seeds = getSeedRows();
    for (const k of kws) {
      const safeK = String(k || '').replace(/[,()*%\\]/g, '').trim();
      if (!safeK) continue;
      const kLow = safeK.toLowerCase();
      orParts.push(`answer.ilike.*${safeK}*`);
      if (!effectiveSchool) orParts.push(`school.ilike.*${safeK}*`);
      seeds.forEach((s, idx) => { if (String(s?.title || '').toLowerCase().includes(kLow)) titleMatchedNos.add(idx + 1); });
    }
    if (titleMatchedNos.size && titleMatchedNos.size <= 40) orParts.push(`question_no.in.(${Array.from(titleMatchedNos).join(',')})`);
    if (orParts.length) params.set('or', `(${orParts.join(',')})`);
  }
  const isPlainFirstPage = offset === 0 && !effectiveKeyword && !(Array.isArray(opts.categoryNos) && opts.categoryNos.length) && !opts.gradeAB && !opts.hasLink && !opts.semesterOnly;
  const cacheKey = isPlainFirstPage ? `wc-hb-p1:${effectiveSchool || 'ALL'}:${limit}` : '';
  const fetchLive = async () => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 18000);
    try {
      const res = await fetch(`${base}/rest/v1/handbook_answers?${params.toString()}`, { headers: getSupabaseHeaders({ Prefer: 'count=exact' }), signal: ctrl.signal });
      if (!res.ok) return { rows: [], total: 0, error: `HTTP ${res.status}` };
      const safeRaw = await res.json().then(raw => Array.isArray(raw) ? raw : []);
      const total = Number(String(res.headers.get('content-range') || '').split('/')[1]);
      const finalTotal = Number.isFinite(total) ? total : safeRaw.length;
      if (cacheKey && safeRaw.length) writeHandbookP1Cache(cacheKey, safeRaw, finalTotal);
      return { rows: hydrateRows(safeRaw), total: finalTotal };
    } catch (err) { return { rows: [], total: 0, error: err?.name === 'AbortError' ? '请求超时' : '网络失败' }; }
    finally { clearTimeout(timer); }
  };
  if (cacheKey && !opts.bypassCache) {
    const safeGetStorage = (kind) => { try { return kind === 'session' ? (typeof sessionStorage !== 'undefined' ? sessionStorage : null) : (typeof localStorage !== 'undefined' ? localStorage : null); } catch { return null; } };
    const sessStorage = safeGetStorage('session');
    const sessHit = sessStorage ? readHandbookP1Cache(cacheKey, HB_P1_SESSION_TTL, sessStorage) : null;
    if (sessHit) {
      if (Date.now() - sessHit.savedAt > 60e3) fetchLive().catch(() => {});
      return { rows: sessHit.rows, total: sessHit.total, fromCache: true };
    }
    const locStorage = safeGetStorage('local');
    const coldHit = locStorage ? readHandbookP1Cache(cacheKey, HB_P1_COLD_TTL, locStorage) : null;
    if (coldHit) {
      const livePromise = fetchLive();
      const raceResult = await Promise.race([
        livePromise.then(r => ({ kind: 'live', value: r })),
        new Promise(resolve => setTimeout(() => resolve({ kind: 'timeout' }), HB_COLD_CACHE_RACE_MS))
      ]);
      if (raceResult.kind === 'live' && !raceResult.value.error) return raceResult.value;
      livePromise.catch(() => {});
      return { rows: coldHit.rows, total: coldHit.total, fromCache: true };
    }
  }
  return fetchLive();
}
/* 分类计数：按 question_no 聚合，一次请求替代整表统计 */
export async function fetchCategoryCounts(school = '') {
  const rows = await supaRest('rpc/wc_handbook_category_counts', { method: 'POST', body: JSON.stringify({ p_school: school || null }), timeoutMs: 8000 });
  if (!Array.isArray(rows)) return null;
  const map = new Map();
  rows.forEach(r => map.set(Number(r.question_no), Number(r.cnt) || 0));
  return map;
}
/* 单议题极速切片直连（首屏三校显微镜 < 400ms 秒开，无需等待全量 23,000+ 条下载完毕） */
export async function fetchTopicSliceFast(questionNo) {
  const no = Number(questionNo) || 44;
  if (allRowsCache && appState.dbStatus === 'live') return allRowsCache.filter(r => !r.superseded_by && Number(r.question_no) === no);
  if (appState.dbStatus === 'offline') return [];
  if (topicSliceCache.has(no)) return topicSliceCache.get(no);
  const params = new URLSearchParams({ select: SELECT_ACTIVE_COLS, question_no: `eq.${no}`, superseded_by: 'is.null', order: 'school.asc', limit: '600' });
  const raw = await supaRest(`handbook_answers?${params.toString()}`, { timeoutMs: 12000 });
  if (!Array.isArray(raw)) return [];
  const enriched = hydrateRows(raw.filter(r => !r.superseded_by));
  if (enriched.length) {
    if (topicSliceCache.size >= 48) topicSliceCache.delete(topicSliceCache.keys().next().value);
    topicSliceCache.set(no, enriched);
  }
  return enriched;
}
/* 轻量学校目录：不下载整张条款表，切换高校弹窗与命令中心立即可用 */
let schoolDirectoryCache = null;
let schoolDirectoryAt = 0;
let schoolDirectoryPromise = null;
const SCHOOL_DIR_TTL = 10 * 60e3;
async function fetchSchoolDirectoryOnce() {
  const rows = await supaRest('rpc/wc_school_directory', { method: 'POST', body: '{}', timeoutMs: 25000 });
  if (!Array.isArray(rows)) return null;
  return rows.map(r => ({
    school: r.school, city: r.city || '', total: Number(r.total) || 0,
    direct: r.direct != null ? Number(r.direct) || 0 : null, ab: r.ab != null ? Number(r.ab) || 0 : null,
    score: null, linkRatio: null, coords: coordsForCity(r.city, r.school)
  }));
}
export async function getSchoolPickerList(force = false) {
  if (allRowsCache && appState.dbStatus === 'live') return getSchoolCompletenessList();
  if (!force && schoolDirectoryCache && Date.now() - schoolDirectoryAt < SCHOOL_DIR_TTL) return schoolDirectoryCache;
  if (!force && schoolDirectoryPromise) return schoolDirectoryPromise;
  const myPromise = (async () => {
    let list = await fetchSchoolDirectoryOnce();
    if (!list || !list.length) { await new Promise(r => setTimeout(r, 700)); list = await fetchSchoolDirectoryOnce(); }
    if (list && list.length) { schoolDirectoryCache = list; schoolDirectoryAt = Date.now(); return list; }
    return schoolDirectoryCache || [];
  })();
  schoolDirectoryPromise = myPromise;
  try { return await myPromise; }
  finally { if (schoolDirectoryPromise === myPromise) schoolDirectoryPromise = null; }
}
export function prefetchSchoolDirectory() { getSchoolPickerList().catch(() => {}); }
export async function getSchoolCompletenessList() {
  if (schoolsMetaCache && appState.dbStatus === 'live') return schoolsMetaCache;
  schoolsMetaCache = computeSchoolCompleteness(await getActiveAnswers());
  return schoolsMetaCache;
}
export async function getTopCoveredTopics(limit = 12) {
  return Array.from(countSchoolsByTopic(await getActiveAnswers()).entries())
    .map(([no, schoolCount]) => ({ questionNo: no, title: getTitleByNo(no), category: getCategoryByNo(no), schoolCount }))
    .sort((a, b) => b.schoolCount - a.schoolCount)
    .slice(0, limit);
}
/* #1 答案冲突地图：严格精准匹配，绝不拿无关题目硬凑 */
export async function getConflictMapDataset(queryOrNo = '44') {
  const qStr = String(queryOrNo || '44').trim();
  const cached = conflictDatasetCache.get(qStr);
  if (cached && Date.now() - cached.at < CONFLICT_CACHE_TTL) return cached.data;
  const asNum = Number(qStr);
  const isNumericTopic = Number.isInteger(asNum) && asNum >= 1 && asNum <= 247;
  const all = isNumericTopic ? await fetchTopicSliceFast(asNum) : await getActiveAnswers();
  if (!all.length) {
    return {
      offline: appState.dbStatus === 'offline', topicTitle: String(queryOrNo || ''), totalSchools: 0,
      coverageNote: appState.dbStatus === 'offline' ? '当前处于离线状态，无法加载全国高校真库数据。' : '暂无匹配记录。',
      categories: [], points: []
    };
  }
  const { topicTitle, targetRows, coverageNote } = isNumericTopic
    ? { topicTitle: getTitleByNo(asNum), targetRows: all.filter(r => r.question_no === asNum && r.school && !r.superseded_by && String(r.effectiveGrade || r.grade || '').toUpperCase() !== 'D'), coverageNote: '' }
    : matchConflictRowsByQuery(all, qStr, getSeedRows(), getTitleByNo, appState.stats?.totalTopics || '全部');
  const buckets = classifyStances(targetRows, topicTitle);
  const dataset = { offline: false, topicTitle, totalSchools: buckets.points.length, coverageNote, categories: buckets.categories, points: buckets.points };
  if (conflictDatasetCache.size >= 32) conflictDatasetCache.delete(conflictDatasetCache.keys().next().value);
  conflictDatasetCache.set(qStr, { at: Date.now(), data: dataset });
  return dataset;
}
/* C-1 时间轴按需单独查询全部版本（含历史 superseded_by 行），不污染主库瘦身下载 */
async function fetchFullVersionsForTimeline(qNo, schoolName) {
  if (!schoolName) return [];
  const params = new URLSearchParams({ select: `${SELECT_ACTIVE_COLS},verified_at,version,superseded_by`, question_no: `eq.${qNo}`, school: `eq.${schoolName}`, order: 'version.asc,source_date.asc', limit: '30' });
  const rows = await supaRest(`handbook_answers?${params.toString()}`, { timeoutMs: 8000 });
  return Array.isArray(rows) ? rows.map(r => enrichRow(r, rows)) : [];
}
/* #2 100% 真实时间轴演变：严禁任何编造历史，全部来自真实数据库记录 */
export async function getTimelineVersions(questionNo = 44, schoolName = '') {
  const qNo = Number(questionNo) || 44;
  const title = getTitleByNo(qNo);
  const cacheReady = Boolean(allRowsCache && appState.dbStatus === 'live');
  if (!cacheReady) {
    if (schoolName) {
      const fastSchoolRows = await fetchFullVersionsForTimeline(qNo, schoolName);
      if (fastSchoolRows.length) {
        return {
          questionNo: qNo, title, school: schoolName, mode: 'single-school',
          note: fastSchoolRows.length === 1
            ? `数据库当前收录了 ${schoolName} 该议题的 1 个真实版本（无历史替代链，绝不编造旧版本）；切回「全国多校年份分布」可看该题在各校不同年份官方文件的真实分布。`
            : `共收录 ${schoolName} ${fastSchoolRows.length} 个真实历史版本。`,
          nodes: buildSingleSchoolTimelineNodes(fastSchoolRows)
        };
      }
    }
    const fastTopicRows = await fetchTopicSliceFast(qNo);
    const datedFast = (Array.isArray(fastTopicRows) ? fastTopicRows : []).filter(r => r.source_date && /^\d{4}/.test(String(r.source_date)));
    if (datedFast.length) {
      const { years, nodes } = buildTimelineYearNodes(datedFast);
      return {
        questionNo: qNo, title, school: '全国高校真实发布年份分布', mode: 'year-distribution',
        note: `按 ${datedFast.length} 所高校官网文件的真实发布年份归档（${years.join(' / ')} 年），绝不虚构历史版本。`,
        nodes
      };
    }
  }
  const all = await loadAllHandbookAnswers();
  if (!all.length) return { questionNo: qNo, title, school: schoolName, mode: 'empty', nodes: [], note: '当前离线或数据库暂无该题记录。' };
  if (schoolName) {
    let schoolRows = await fetchFullVersionsForTimeline(qNo, schoolName);
    if (!schoolRows.length) {
      schoolRows = all
        .filter(r => r.question_no === qNo && r.school === schoolName)
        .sort((a, b) => (Number(a.version) || 1) - (Number(b.version) || 1) || String(a.source_date || '').localeCompare(String(b.source_date || '')));
    }
    if (schoolRows.length) {
      return {
        questionNo: qNo, title, school: schoolName, mode: 'single-school',
        note: schoolRows.length === 1
          ? `数据库当前收录了 ${schoolName} 该议题的 1 个真实版本（无历史替代链，绝不编造旧版本）；切回「全国多校年份分布」可看该题在各校不同年份官方文件的真实分布。`
          : `共收录 ${schoolName} ${schoolRows.length} 个真实历史版本。`,
        nodes: buildSingleSchoolTimelineNodes(schoolRows)
      };
    }
  }
  const topicRows = all.filter(r => r.question_no === qNo && r.source_date && /^\d{4}/.test(String(r.source_date)));
  const { years, nodes } = buildTimelineYearNodes(topicRows);
  return {
    questionNo: qNo, title, school: '全国高校真实发布年份分布', mode: 'year-distribution',
    note: `共追踪到 ${topicRows.length} 条带真实发布日期（source_date）的高校实录，横跨 ${years[0] || '—'} 至 ${years[years.length - 1] || '—'} 年；所有节点 100% 来自真库行。`,
    nodes
  };
}
export async function getRealYearCategoryHeatmap(sessionHeatMap = {}) {
  return buildYearCategoryHeatmap(await getActiveAnswers(), sessionHeatMap);
}
/* C-4 首屏不再全量拉表：未缓存时用服务端限量检索兜底，只在需要整表的页面才全量加载 */
async function fetchRemoteSearchRows(rawQ, school, topicNos, limit) {
  if (!topicNos) {
    const kws = extractSearchKeywords(rawQ, 2);
    if (!kws.length && !school) return null;
    const params = new URLSearchParams({ select: SELECT_ACTIVE_COLS, superseded_by: 'is.null', limit: String(Math.min(300, Math.max(limit * 4, 120))) });
    if (school) params.set('school', `eq.${school}`);
    if (kws.length) params.set('or', `(${kws.map(k => `answer.ilike.*${k}*`).join(',')})`);
    const raw = await supaRest(`handbook_answers?${params.toString()}`);
    return raw ? hydrateRows(Array.isArray(raw) ? raw : []) : null;
  }
  const params = new URLSearchParams({ select: SELECT_ACTIVE_COLS, question_no: `in.(${topicNos.slice(0, 8).join(',')})`, superseded_by: 'is.null', limit: '600' });
  if (school) params.set('school', `eq.${school}`);
  const raw = await supaRest(`handbook_answers?${params.toString()}`);
  if (!raw) return null;
  let rows = hydrateRows(Array.isArray(raw) ? raw : []);
  if (!school && !rows.some(r => r.school === DEFAULT_SAMPLE_SCHOOL)) {
    const prefParams = new URLSearchParams(params);
    prefParams.set('school', `eq.${DEFAULT_SAMPLE_SCHOOL}`);
    prefParams.set('limit', '30');
    const prefRaw = await supaRest(`handbook_answers?${prefParams.toString()}`);
    if (Array.isArray(prefRaw) && prefRaw.length) rows = hydrateRows(prefRaw).concat(rows);
  }
  return rows;
}
export async function fetchSchoolRowsFast(schoolName = '') {
  const cleanSchool = String(schoolName || '').trim();
  if (!cleanSchool) return null;
  if (allRowsCache && appState.dbStatus === 'live') {
    return allRowsCache.filter(r => !r.superseded_by && r.school === cleanSchool);
  }
  const cached = schoolRowsCache.get(cleanSchool);
  if (cached && Date.now() - cached.at < SCHOOL_ROWS_TTL) return cached.rows;
  if (schoolRowsInflight.has(cleanSchool)) return schoolRowsInflight.get(cleanSchool);
  const task = (async () => {
    const params = new URLSearchParams({
      select: SELECT_ACTIVE_COLS,
      school: `eq.${cleanSchool}`,
      superseded_by: 'is.null',
      order: 'question_no.asc',
      limit: '260'
    });
    const path = `handbook_answers?${params.toString()}`;
    let raw = await supaRest(path, { timeoutMs: 15000 });
    if (raw === null) {
      await new Promise(r => setTimeout(r, 600));
      raw = await supaRest(path, { timeoutMs: 15000 });
    }
    if (!Array.isArray(raw)) return null;
    const rows = hydrateRows(raw.filter(r => !r.superseded_by));
    if (schoolRowsCache.size >= 40) schoolRowsCache.delete(schoolRowsCache.keys().next().value);
    schoolRowsCache.set(cleanSchool, { at: Date.now(), rows });
    return rows;
  })();
  schoolRowsInflight.set(cleanSchool, task);
  try { return await task; }
  finally { schoolRowsInflight.delete(cleanSchool); }
}
/* A-6 按学校 + 议题双重条件筛选，先去校名防污染，剔除 D 级，提升自由检索门槛防跑题 + 64 槽 LRU 检索缓存 */
export async function searchHandbookAnswers(query, opts = {}) {
  const rawQ = String(query || '').trim();
  const school = opts.school || '';
  const limit = opts.limit || 24;
  const topicNos = Array.isArray(opts.topicNos) && opts.topicNos.length ? opts.topicNos.map(Number).filter(n => Number.isFinite(n) && n > 0) : null;
  const unsupportedTopic = opts.unsupportedTopic || null;
  const excludeGradeD = opts.excludeGradeD !== false;
  const liveCacheReady = Boolean(allRowsCache && appState.dbStatus === 'live');
  const unsupportedKey = typeof unsupportedTopic === 'object' && unsupportedTopic ? (unsupportedTopic.id || unsupportedTopic.label || 'unsupported') : String(unsupportedTopic || '');
  const memoKey = liveCacheReady ? `${school}|${rawQ}|${(topicNos || []).join(',')}|${unsupportedKey}|${excludeGradeD}|${limit}|${JSON.stringify(opts.filters || {})}` : '';
  if (memoKey && searchMemoCache.has(memoKey)) return searchMemoCache.get(memoKey);
  let pool;
  if (liveCacheReady) {
    pool = await getActiveAnswers(school);
  } else if (school) {
    const schoolRows = await fetchSchoolRowsFast(school);
    if (Array.isArray(schoolRows)) {
      if (!schoolRows.length) return [];
      pool = schoolRows;
    } else if (opts.noFullFallback) {
      return [];
    } else {
      pool = await getActiveAnswers(school);
    }
  } else {
    const remoteRows = await fetchRemoteSearchRows(rawQ, school, topicNos, limit);
    if (remoteRows === null) {
      if (opts.noFullFallback) return [];
      pool = await getActiveAnswers('');
    } else if (!remoteRows.length) {
      return [];
    } else {
      pool = remoteRows.filter(r => !r.superseded_by);
    }
  }
  if (excludeGradeD) pool = pool.filter(r => String(r.effectiveGrade || r.grade || '').toUpperCase() !== 'D');
  pool = applyNaturalFilters(pool, opts.filters || {});
  if (!pool.length) return [];
  if (unsupportedTopic) {
    const petTerms = ['养猫', '养狗', '养宠物', '养蛇', '宠物', '猫狗'];
    return pool.filter(r => petTerms.some(t => rawQ.includes(t) && `${r.title || ''} ${r.answer || ''}`.toLowerCase().includes(t))).slice(0, limit);
  }
  if (topicNos) {
    const topicSet = new Set(topicNos);
    pool = pool.filter(r => topicSet.has(Number(r.question_no)));
    if (!pool.length) return [];
  }
  const result = scoreSearchPool(pool, rawQ, { school, topicNos, limit, defaultSampleSchool: DEFAULT_SAMPLE_SCHOOL });
  if (memoKey) {
    if (searchMemoCache.size >= 64) searchMemoCache.delete(searchMemoCache.keys().next().value);
    searchMemoCache.set(memoKey, result);
  }
  return result;
}
export async function getTopicSchoolCounts() {
  if (!(allRowsCache && appState.dbStatus === 'live')) {
    const rows = await supaRest('rpc/wc_topic_counts', { method: 'POST', body: '{}', timeoutMs: 8000 });
    if (Array.isArray(rows)) {
      const map = new Map();
      rows.forEach(r => map.set(Number(r.question_no), Number(r.school_count) || 0));
      return map;
    }
  }
  return countSchoolsByTopic(await loadAllHandbookAnswers());
}
export function getSearchSuggestions(query, allRows) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) {
    return [
      { label: '四六级怎么准备和报名（多校实录对比）', type: '冲突地图', query: '44', action: 'map' },
      { label: '能不能补考？（触发反向提问定位本校）', type: '反向提问', query: '能不能补考', action: 'ask' },
      { label: '缓考怎么申请（多校实录对比）', type: '冲突地图', query: '42', action: 'map' },
      { label: '转专业怎么准备（高差异政策）', type: '高差异政策', query: '转专业怎么准备', action: 'ask' },
      { label: '夏令营怎么申请（多校实录对比）', type: '冲突地图', query: '74', action: 'map' },
      { label: '快递站几点关门', type: '运营层时刻表', query: '快递站几点关门', action: 'ask' }
    ];
  }
  const items = [];
  const covered = new Set((allRows || []).map(r => r.question_no));
  const seeds = getSeedRows();
  for (let i = 0; i < seeds.length; i++) {
    const s = seeds[i];
    if (String(s.title).toLowerCase().includes(q) || String(s.tags?.[2] || '').toLowerCase().includes(q)) {
      items.push({ label: s.title, type: covered.has(i + 1) ? '多校真库已收录' : '通用目录', query: s.title, action: 'ask' });
      if (items.length >= 5) break;
    }
  }
  if (Array.isArray(allRows) && items.length < 7) {
    const matchedSchools = new Set();
    for (const r of allRows) {
      if (r.school && r.school.toLowerCase().includes(q) && !matchedSchools.has(r.school)) {
        matchedSchools.add(r.school);
        items.push({ label: `锁定 ${r.school} 真库档案`, type: r.city || '高校切换', query: r.school, action: 'school', school: r.school });
        if (matchedSchools.size >= 3) break;
      }
    }
  }
  if (items.length < 7) items.push({ label: `在冲突地图中检索「${query}」`, type: '地理对比', query, action: 'map' });
  return items.slice(0, 7);
}
