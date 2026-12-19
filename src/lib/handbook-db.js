/* ==========================================================================
   WisdomCampus v9.1.0 · 100% 真实 Supabase handbook_answers 数据引擎（零假数据版）
   铁律：
   1. 绝不编造任何断网假高校或假 URL（断网时诚实进入 offline 状态并提供重试）；
   2. 时间轴 100% 基于真库 version/superseded_by 或真实 source_date 年份记录，零硬编码编造；
   3. 统计数字单一真相源（totalAnswers / totalSchools / totalTopics 真实去重 question_no 数）；
   4. 冲突地图严格按真实正文/议题匹配，绝不拿无关题目（如换宿舍）充数冒充宿舍断电。
   ========================================================================== */

import { coordsForCity } from '../data/city-coords.js';
import { setMetricsFromLiveStats, setMetricsFromQuickStats, resetMetricsOffline } from '../data/metrics.js';
import { computeFinalTrust, extractOfficialUrl, isBareHomepageUrl, predictLifespan } from '../data/source-trust.js';
import { appState, bus } from './bus.js';
import { readHandbookCache, writeHandbookCache } from './idb-cache.js';
import { detectSchools, registerSchoolNames } from './school-mention.js';

const SUPABASE_URL = () => String(window.WC_SUPABASE_URL || 'https://lwlbhfjfivczrhfmgwnw.supabase.co').replace(/\/+$/, '');
const SUPABASE_KEY = () => String(window.WC_SUPABASE_ANON_KEY || '');
/* 未选校且无本地快照时的默认样例校：A+B 级校级出处覆盖高（88/114），避免回落到信息量较薄的学校 */
export const DEFAULT_SAMPLE_SCHOOL = '湖南文理学院';

let allRowsCache = null;
let loadPromise = null;
let schoolsMetaCache = null;
let customTrustMap = null;

export function getSeedRows() {
  return (window.WCHandbookSeed && Array.isArray(window.WCHandbookSeed.rows)) ? window.WCHandbookSeed.rows : [];
}

export function getSeedByNo(no) {
  const rows = getSeedRows();
  return rows[Number(no) - 1] || null;
}

export function getTitleByNo(no) {
  const seed = getSeedByNo(no);
  return seed ? seed.title : `第 ${no} 问`;
}

export function getCategoryByNo(no) {
  const seed = getSeedByNo(no);
  return (seed && Array.isArray(seed.tags) && (seed.tags[2] || seed.tags[1])) || '校园通用';
}

/* 本地通用手册目录（仅在用户主动切入离线通用目录时只读使用，明确标记为通用目录、绝非单校官方条款） */
export function getLocalGenericCatalog() {
  return getSeedRows().map((s, idx) => {
    const info = window.parseHandbookFull ? window.parseHandbookFull(s) : { steps: [], text: s.body };
    return {
      id: `generic-catalog-${idx + 1}`,
      question_no: idx + 1,
      school: '通用目录（非单校官方）',
      city: '',
      title: s.title,
      category: (s.tags && (s.tags[2] || s.tags[1])) || '校园通用',
      answer: (info.steps && info.steps.length) ? info.steps.join('\n') : String(s.body || ''),
      caveat: info.boundary || '本地离线通用目录，仅供参考，请联网后核对本校最新官方条款。',
      source_type: '本地离线通用手册目录',
      source_url: '',
      source_date: '',
      isGenericOffline: true
    };
  });
}

/* #6 多源交叉验证：基于真实 source_url、正文官网链接与 source_type 分号独立来源计数 */
export function verifyCrossSources(row, peerRows = []) {
  const urlSet = new Set();
  const labelSet = new Set();

  const collect = (r) => {
    if (!r) return;
    if (r.source_url) {
      String(r.source_url).split(/[\s;；,，]+/).forEach(u => {
        const clean = u.trim();
        if (clean.startsWith('http')) urlSet.add(clean.replace(/\/+$/, ''));
      });
    }
    const bodyUrls = String(r.answer || '').match(/https?:\/\/[^\s)）\]】"'，。,；;]+/g) || [];
    bodyUrls.forEach(u => urlSet.add(u.replace(/\/+$/, '')));

    if (r.source_type) {
      String(r.source_type).split(/[；;、]/).map(s => s.trim()).filter(s => s.length >= 2).forEach(s => labelSet.add(s));
    }
  };

  collect(row);
  (peerRows || []).forEach(collect);

  const uniqueSources = Math.max(urlSet.size, labelSet.size);
  const upgraded = uniqueSources >= 3;
  const baseGrade = String(row?.grade || 'B').toUpperCase();
  const effectiveGrade = upgraded ? 'A' : (['A', 'B', 'C', 'D'].includes(baseGrade) ? baseGrade : 'B');

  return {
    uniqueSources: Math.max(1, uniqueSources),
    urls: Array.from(urlSet),
    sourceLabels: Array.from(labelSet),
    upgraded,
    baseGrade,
    effectiveGrade,
    badgeText: upgraded ? `${uniqueSources} 个独立来源交叉验证 · 升 A 级` : (uniqueSources === 2 ? '2 个来源相互印证' : '单一来源实录')
  };
}

export function enrichRow(row, peerRows = []) {
  const no = Number(row.question_no) || 1;
  const title = row.title || getTitleByNo(no);
  const category = row.category || getCategoryByNo(no);
  // B-1 双保险：分号拼接多链接优先提取首个官网直链，纯 shturl.cc 短链自动限级不超 C 级
  const cleanUrl = extractOfficialUrl(row.source_url || '');
  const normalizedRow = cleanUrl && cleanUrl !== row.source_url
    ? { ...row, raw_source_url: row.source_url, source_url: cleanUrl }
    : row;

  const cross = verifyCrossSources(normalizedRow, peerRows);
  const trust = computeFinalTrust(normalizedRow, {
    customScoreMap: customTrustMap,
    crossSourceCount: cross.uniqueSources,
    verifyCount: 0
  });
  let effectiveGrade = cross.effectiveGrade;
  if (cleanUrl.toLowerCase().includes('shturl.cc') && (effectiveGrade === 'A' || effectiveGrade === 'B')) {
    effectiveGrade = 'C';
  }
  const lifespan = predictLifespan(normalizedRow, title);
  // 数据清洗兜底：历史数据中偶发残留英文词 snippet，统一替换为中文「摘要」
  const cleanCaveat = String(normalizedRow.caveat || '').replace(/\s*snippet\s*/gi, '摘要').trim();
  const cleanAnswer = String(normalizedRow.answer || '').replace(/\s*snippet\s*/gi, '摘要');
  return {
    ...normalizedRow,
    answer: cleanAnswer,
    caveat: cleanCaveat,
    id: normalizedRow.id || `hb-${normalizedRow.school || 'gen'}-${no}-v${normalizedRow.version || 1}`,
    question_no: no,
    title,
    category,
    cross,
    effectiveGrade,
    trustScore: trust.finalScore,
    sourceTrust: trust.source,
    trafficLight: trust.light,
    lifespan,
    sourceIsBareHomepage: isBareHomepageUrl(normalizedRow.source_url)
  };
}

/* C-2 极速统计 RPC（< 300ms 填满首页统计区与页脚，不等全量数据下载完成） */
let quickStatsPromise = null;
const QUICK_STATS_CACHE_KEY = 'wc-quick-stats-v1';
const QUICK_STATS_CACHE_TTL = 10 * 60e3;

function applyQuickStatsCache() {
  try {
    const raw = JSON.parse(localStorage.getItem(QUICK_STATS_CACHE_KEY) || 'null');
    if (!raw || !raw.quick || Date.now() - Number(raw.savedAt || 0) > QUICK_STATS_CACHE_TTL) return;
    if (Number(raw.quick.answers) > 0 && Number(raw.quick.schools) > 0) {
      const m = setMetricsFromQuickStats(raw.quick);
      bus.emit('stats:quick', { ...raw.quick, metrics: m, fromCache: true });
    }
  } catch {}
}

function saveQuickStatsCache(quick) {
  try {
    if (Number(quick?.answers) > 0) {
      localStorage.setItem(QUICK_STATS_CACHE_KEY, JSON.stringify({ savedAt: Date.now(), quick }));
    }
  } catch {}
}

export async function fetchQuickStats() {
  if (quickStatsPromise) return quickStatsPromise;
  const base = SUPABASE_URL();
  const key = SUPABASE_KEY();
  if (!base || !key) return null;

  // 命中 10 分钟内本地缓存：先秒填全站数字，再由下方实时请求静默刷新
  applyQuickStatsCache();

  quickStatsPromise = (async () => {
    const requestStats = async () => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 7000);
      try {
        const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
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
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    };

    // 统计 RPC 偶发连接被重置时重试一次，避免透明页/首屏永久停在“正在同步”
    let payload = await requestStats();
    if (!payload) {
      await new Promise(r => setTimeout(r, 900));
      payload = await requestStats();
    }
    if (!payload) return null;

    const quick = payload.quick || {};
    const versionTag = `v9.4|a:${quick.answers || 0}|s:${quick.schools || 0}|t:${quick.topics || 0}|l:${payload.latestId}`;
    saveQuickStatsCache(quick);
    const m = setMetricsFromQuickStats(quick);
    bus.emit('stats:quick', { ...quick, versionTag, metrics: m });
    return { ...quick, versionTag };
  })();

  const res = await quickStatsPromise;
  quickStatsPromise = null;
  return res;
}

function hydrateRows(raw) {
  const familyMap = new Map();
  raw.forEach(r => {
    const k = `${r.school || ''}\u0000${r.question_no}`;
    if (!familyMap.has(k)) familyMap.set(k, []);
    familyMap.get(k).push(r);
  });

  return raw.map(r => {
    const k = `${r.school || ''}\u0000${r.question_no}`;
    return enrichRow(r, familyMap.get(k));
  });
}

/* C-1 只下载有效条目（superseded_by=is.null，去 created_at/updated_at）+ C-3 IndexedDB 缓存与版本核对 */
export async function loadAllHandbookAnswers(force = false) {
  if (allRowsCache && !force && appState.dbStatus === 'live') return allRowsCache;
  if (loadPromise && !force) return loadPromise;

  appState.dbStatus = 'loading';
  appState.dbError = '';

  loadPromise = (async () => {
    const base = SUPABASE_URL();
    const key = SUPABASE_KEY();
    if (!base || !key) {
      return markOffline('未配置 Supabase 数据库连接参数');
    }

    if (window.WC_ENABLE_V8_TABLES) {
      fetchOptionalTrustScores(base, key).catch(() => {});
    }

    // C-3：非强制刷新时，优先尝试从浏览器 IndexedDB 瞬间恢复公开有效条款，同时向服务端校验版本标记
    const [cached, quick] = await Promise.all([
      force ? Promise.resolve(null) : readHandbookCache(),
      fetchQuickStats()
    ]);

    if (cached && cached.rows && cached.rows.length) {
      // 先毫秒级恢复本地缓存用于立即可检索与显示
      allRowsCache = hydrateRows(cached.rows);
      finalizeLiveStats(allRowsCache);
      // 若服务端可达且版本标记完全一致，零流量直接返回，不再重复下载 14,765 行！
      if (quick && quick.versionTag && cached.versionTag === quick.versionTag) {
        return allRowsCache;
      }
      // 若此时断网（quick 失败），不误判 offline 仍提示或重新验证；若版本不一致则继续在下方拉最新
      if (!quick) {
        // 核验网络是否真断：继续尝试轻量首包，若网络真断则进 offline（确保断网测试严格诚实）
      }
    }

    const pageSize = 1000;
    // C-1：去掉页面不使用的 created_at / updated_at / school_id / version / superseded_by（已按 superseded_by=is.null 过滤），仅拉取有效活跃条目 (~14,765 行)
    const selectCols = 'id,school,city,question_no,answer,grade,source_type,source_url,source_date,caveat';

    const fetchPage = async (offset, withCount, attempt = 0) => {
      const params = new URLSearchParams({
        select: selectCols,
        superseded_by: 'is.null',
        order: 'id.asc',
        limit: String(pageSize),
        offset: String(offset)
      });
      const headers = { apikey: key, Authorization: `Bearer ${key}` };
      if (withCount) headers.Prefer = 'count=exact';
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 35000);
      try {
        const res = await fetch(`${base}/rest/v1/handbook_answers?${params.toString()}`, { headers, signal: ctrl.signal });
        if (!res.ok) throw new Error(`Supabase REST 返回 HTTP ${res.status}`);
        const rows = await res.json();
        const total = Number(String(res.headers.get('content-range') || '').split('/')[1]);
        return { rows: Array.isArray(rows) ? rows : [], total: Number.isFinite(total) ? total : 0 };
      } catch (err) {
        if (attempt < 2) {
          await new Promise(r => setTimeout(r, 800 * (attempt + 1)));
          return fetchPage(offset, withCount, attempt + 1);
        }
        throw err;
      } finally {
        clearTimeout(timer);
      }
    };

    try {
      const first = await fetchPage(0, true);
      const pages = [first.rows];
      if (first.total > pageSize) {
        const offsets = [];
        for (let off = pageSize; off < first.total && off < 100000; off += pageSize) {
          offsets.push(off);
        }
        const results = new Array(offsets.length);
        let cursor = 0;
        const worker = async () => {
          while (cursor < offsets.length) {
            const idx = cursor++;
            const p = await fetchPage(offsets[idx], false);
            results[idx] = p.rows;
          }
        };
        const poolSize = Math.min(4, offsets.length);
        await Promise.all(Array.from({ length: poolSize }, () => worker()));
        results.forEach(r => { if (r) pages.push(r); });
      }
      const raw = pages.flat().sort((a, b) => (Number(a.question_no) - Number(b.question_no)) || String(a.school || '').localeCompare(String(b.school || ''), 'zh-CN'));
      if (!raw.length) throw new Error('数据库返回空集');

      allRowsCache = hydrateRows(raw);
      finalizeLiveStats(allRowsCache);

      // 写入 IndexedDB 缓存（仅公开条款，供下次秒开）
      const finalTag = quick?.versionTag || `v9.4|a:${raw.length}|s:${appState.stats?.totalSchools || 0}|t:${appState.stats?.totalTopics || 0}`;
      writeHandbookCache(finalTag, raw).catch(() => {});
      return allRowsCache;
    } catch (err) {
      return markOffline(err?.name === 'AbortError' ? '连接云端真库超时，请检查会议室或校园网络' : (err?.message || '网络连接失败'));
    }
  })();

  const res = await loadPromise;
  loadPromise = null;
  return res;
}

function markOffline(reason) {
  allRowsCache = [];
  schoolsMetaCache = null;
  appState.dbStatus = 'offline';
  appState.dbError = reason;
  appState.dbReady = false;
  appState.stats = null;
  resetMetricsOffline();
  bus.emit('db:status', { status: 'offline', error: reason });
  return [];
}

async function fetchOptionalTrustScores(base, key) {
  const res = await fetch(`${base}/rest/v1/source_trust_scores?select=source_domain,score`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` }
  });
  if (!res.ok) return;
  const rows = await res.json();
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
  // “可直达官网原文”只统计具体条款页；只给首页的记录单独计数，不再算进直达率
  const linkCount = active.filter(r => r.source_url && String(r.source_url).startsWith('http') && !r.sourceIsBareHomepage).length;
  const homepageOnlyCount = active.filter(r => r.sourceIsBareHomepage).length;

  appState.stats = {
    totalAnswers: active.length,
    totalSchools: schoolSet.size,
    totalCities: citySet.size,
    totalTopics: topicSet.size,
    catalogTopics: getSeedRows().length,
    abRatio: active.length ? Number(((abCount / active.length) * 100).toFixed(1)) : 0,
    linkCount,
    linkRatio: active.length ? Math.round((linkCount / active.length) * 100) : 0,
    homepageOnlyCount
  };
  setMetricsFromLiveStats(appState.stats);
  appState.dbStatus = 'live';
  appState.dbError = '';
  appState.dbReady = true;
  schoolsMetaCache = null;
  bus.emit('db:status', { status: 'live', stats: appState.stats });
  bus.emit('db:ready', appState.stats);
}

export function isHandbookCacheLive() {
  return Boolean(allRowsCache && allRowsCache.length && appState.dbStatus === 'live');
}

export async function getActiveAnswers(schoolName = '') {
  const all = await loadAllHandbookAnswers();
  const active = all.filter(r => !r.superseded_by);
  if (!schoolName) return active;
  return active.filter(r => r.school === schoolName);
}

const HB_P1_SESSION_TTL = 5 * 60e3;
const HB_P1_COLD_TTL = 24 * 3600e3;
const HB_COLD_CACHE_RACE_MS = 2500;

function readHandbookP1Cache(cacheKey, maxAgeMs, storage) {
  try {
    const raw = storage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.rawRows) || !parsed.rawRows.length) return null;
    if (Date.now() - Number(parsed.savedAt || 0) > maxAgeMs) return null;
    return {
      rows: hydrateRows(parsed.rawRows),
      total: Number(parsed.total) || parsed.rawRows.length,
      savedAt: Number(parsed.savedAt) || 0
    };
  } catch {
    return null;
  }
}

function writeHandbookP1Cache(cacheKey, rawRows, total) {
  if (!Array.isArray(rawRows) || !rawRows.length) return;
  const payload = JSON.stringify({
    savedAt: Date.now(),
    total: Number(total) || rawRows.length,
    rawRows: rawRows.slice(0, 36)
  });
  try { sessionStorage.setItem(cacheKey, payload); } catch {}
  try { localStorage.setItem(cacheKey, payload); } catch {}
}

/* 当前学期起始日（春学期 2 月 1 日 / 秋学期 9 月 1 日），用于「只看本学期」统一口径 */
export function currentSemesterStart(now = new Date()) {
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  if (m >= 8) return `${y}-09-01`;
  if (m >= 2) return `${y}-02-01`;
  return `${y - 1}-09-01`;
}

/* 手册页服务端分页：默认不再为浏览一页而下载整张 4 万行表（支持同时匹配正文、校名与 247 条标题；首屏无筛选支持缓存加速与 2.5s 冷启动兜底） */
export async function fetchHandbookPage(opts = {}) {
  const base = SUPABASE_URL();
  const key = SUPABASE_KEY();
  if (!base || !key) return { rows: [], total: 0, error: '未配置数据库' };
  const limit = Math.max(1, Math.min(200, Number(opts.limit) || 18));
  const offset = Math.max(0, Number(opts.offset) || 0);
  const params = new URLSearchParams({
    select: 'id,school,city,question_no,answer,grade,source_type,source_url,source_date,caveat',
    superseded_by: 'is.null',
    order: 'id.asc',
    limit: String(limit),
    offset: String(offset)
  });
  let effectiveSchool = opts.school || '';
  let effectiveKeyword = String(opts.keyword || '').trim();
  if (!effectiveSchool && effectiveKeyword) {
    const schHit = detectSchools(effectiveKeyword);
    if (schHit?.singleSchool) {
      effectiveSchool = schHit.singleSchool;
      effectiveKeyword = String(schHit.strippedText || '').trim();
    }
  }
  if (effectiveSchool) params.set('school', `eq.${effectiveSchool}`);
  if (Array.isArray(opts.categoryNos) && opts.categoryNos.length) {
    params.set('question_no', `in.(${opts.categoryNos.join(',')})`);
  }
  if (opts.gradeAB) params.set('grade', 'in.(A,B)');
  if (opts.hasLink) params.set('source_url', 'not.is.null');
  if (opts.semesterOnly) {
    params.set('source_date', `gte.${currentSemesterStart()}`);
  }
  const kws = effectiveKeyword.replace(/[^\u4e00-\u9fa5a-z0-9]+/gi, ' ').split(/\s+/).filter(w => w.length >= 2).slice(0, 2);
  if (kws.length) {
    const orParts = [];
    const titleMatchedNos = new Set();
    const seeds = getSeedRows();
    for (const k of kws) {
      const kLow = k.toLowerCase();
      orParts.push(`answer.ilike.*${k}*`);
      if (!effectiveSchool) orParts.push(`school.ilike.*${k}*`);
      seeds.forEach((s, idx) => {
        if (String(s?.title || '').toLowerCase().includes(kLow)) titleMatchedNos.add(idx + 1);
      });
    }
    if (titleMatchedNos.size && titleMatchedNos.size <= 40) {
      orParts.push(`question_no.in.(${Array.from(titleMatchedNos).join(',')})`);
    }
    params.set('or', `(${orParts.join(',')})`);
  }

  const isPlainFirstPage = offset === 0
    && !effectiveKeyword
    && !(Array.isArray(opts.categoryNos) && opts.categoryNos.length)
    && !opts.gradeAB
    && !opts.hasLink
    && !opts.semesterOnly;
  const cacheKey = isPlainFirstPage ? `wc-hb-p1:${effectiveSchool || 'ALL'}:${limit}` : '';

  const fetchLive = async () => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    try {
      const res = await fetch(`${base}/rest/v1/handbook_answers?${params.toString()}`, {
        headers: { apikey: key, Authorization: `Bearer ${key}`, Prefer: 'count=exact' },
        signal: ctrl.signal
      });
      if (!res.ok) return { rows: [], total: 0, error: `HTTP ${res.status}` };
      const raw = await res.json();
      const safeRaw = Array.isArray(raw) ? raw : [];
      const total = Number(String(res.headers.get('content-range') || '').split('/')[1]);
      const finalTotal = Number.isFinite(total) ? total : safeRaw.length;
      if (cacheKey && safeRaw.length) writeHandbookP1Cache(cacheKey, safeRaw, finalTotal);
      return { rows: hydrateRows(safeRaw), total: finalTotal };
    } catch (err) {
      return { rows: [], total: 0, error: err?.name === 'AbortError' ? '请求超时' : '网络失败' };
    } finally {
      clearTimeout(timer);
    }
  };

  // 1) 同会话 5 分钟内直接命中首屏缓存，秒开并在超 60 秒后静默保鲜
  if (cacheKey && !opts.bypassCache) {
    const sessHit = readHandbookP1Cache(cacheKey, HB_P1_SESSION_TTL, sessionStorage);
    if (sessHit) {
      if (Date.now() - sessHit.savedAt > 60e3) fetchLive().catch(() => {});
      return { rows: sessHit.rows, total: sessHit.total, fromCache: true };
    }
    // 2) 跨会话冷启动兜底：先发实时请求，若超过 2.5s 仍未回来且存在 24h 本地快照，立即返回缓存并让后台继续刷新
    const coldHit = readHandbookP1Cache(cacheKey, HB_P1_COLD_TTL, localStorage);
    if (coldHit) {
      const livePromise = fetchLive();
      const raceResult = await Promise.race([
        livePromise.then(r => ({ kind: 'live', value: r })),
        new Promise(resolve => setTimeout(() => resolve({ kind: 'timeout' }), HB_COLD_CACHE_RACE_MS))
      ]);
      if (raceResult.kind === 'live' && !raceResult.value.error) {
        return raceResult.value;
      }
      livePromise.catch(() => {});
      return { rows: coldHit.rows, total: coldHit.total, fromCache: true };
    }
  }

  return fetchLive();
}

/* 分类计数：按 question_no 聚合，一次请求替代整表统计 */
export async function fetchCategoryCounts(school = '') {
  const base = SUPABASE_URL();
  const key = SUPABASE_KEY();
  if (!base || !key) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(`${base}/rest/v1/rpc/wc_handbook_category_counts`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_school: school || null }),
      signal: ctrl.signal
    });
    if (!res.ok) return null;
    const rows = await res.json();
    if (!Array.isArray(rows)) return null;
    const map = new Map();
    rows.forEach(r => map.set(Number(r.question_no), Number(r.cnt) || 0));
    return map;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/* 单议题极速切片直连（首屏三校显微镜 < 400ms 秒开，无需等待全量 23,000+ 条下载完毕） */
const topicSliceCache = new Map();
const conflictDatasetCache = new Map(); // query -> { at, data }，切回地图 Tab 时免骨架屏闪烁
const CONFLICT_CACHE_TTL = 5 * 60e3;
export async function fetchTopicSliceFast(questionNo) {
  const no = Number(questionNo) || 44;
  if (allRowsCache && appState.dbStatus === 'live') {
    return allRowsCache.filter(r => !r.superseded_by && Number(r.question_no) === no);
  }
  if (appState.dbStatus === 'offline') return [];
  if (topicSliceCache.has(no)) return topicSliceCache.get(no);

  const base = SUPABASE_URL();
  const key = SUPABASE_KEY();
  if (!base || !key) return [];
  const params = new URLSearchParams({
    select: 'id,school,city,question_no,answer,grade,source_type,source_url,source_date,caveat',
    question_no: `eq.${no}`,
    superseded_by: 'is.null',
    order: 'school.asc',
    limit: '600'
  });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(`${base}/rest/v1/handbook_answers?${params.toString()}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      signal: ctrl.signal
    });
    if (!res.ok) return [];
    const raw = await res.json();
    const enriched = (Array.isArray(raw) ? raw : []).filter(r => !r.superseded_by).map(r => enrichRow(r, [r]));
    topicSliceCache.set(no, enriched);
    return enriched;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/* #13 自然语言快捷筛选 */
export function applyNaturalFilters(rows, filters = {}) {
  const semesterStart = currentSemesterStart();
  return (rows || []).filter(r => {
    if (filters.officialOnly && !r.sourceTrust?.official) return false;
    if (filters.hasLinkOnly && !(r.source_url && String(r.source_url).startsWith('http'))) return false;
    if (filters.crossVerifiedOnly && !(r.cross && r.cross.uniqueSources >= 3)) return false;
    if (filters.gradeABOnly && !(r.effectiveGrade === 'A' || r.effectiveGrade === 'B')) return false;
    if (filters.semesterOnly) {
      // 与服务端 source_date 口径严格一致：只保留来源日期落在本学期内的条目
      const d = String(r.source_date || '').slice(0, 10);
      if (!d || d < semesterStart) return false;
    }
    return true;
  });
}

/* 轻量学校目录：不下载整张条款表，切换高校弹窗与命令中心立即可用 */
let schoolDirectoryCache = null;
let schoolDirectoryAt = 0;
let schoolDirectoryPromise = null;
const SCHOOL_DIR_TTL = 10 * 60e3;

async function fetchSchoolDirectoryOnce() {
  const base = SUPABASE_URL();
  const key = SUPABASE_KEY();
  if (!base || !key) return null;
  const ctrl = new AbortController();
  // 冷启动聚合查询实测可达 9s，8s 会误伤；放宽到 20s，失败后再重试一次
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(`${base}/rest/v1/rpc/wc_school_directory`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: '{}',
      signal: ctrl.signal
    });
    if (!res.ok) return null;
    const rows = await res.json();
    if (!Array.isArray(rows)) return null;
    return rows.map(r => ({
      school: r.school,
      city: r.city || '',
      total: Number(r.total) || 0,
      direct: r.direct != null ? Number(r.direct) || 0 : null,
      ab: r.ab != null ? Number(r.ab) || 0 : null,
      score: null,
      linkRatio: null,
      coords: coordsForCity(r.city, r.school)
    }));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function getSchoolPickerList(force = false) {
  if (allRowsCache && appState.dbStatus === 'live') {
    return getSchoolCompletenessList();
  }
  if (!force && schoolDirectoryCache && Date.now() - schoolDirectoryAt < SCHOOL_DIR_TTL) {
    return schoolDirectoryCache;
  }
  if (!force && schoolDirectoryPromise) return schoolDirectoryPromise;

  schoolDirectoryPromise = (async () => {
    let list = await fetchSchoolDirectoryOnce();
    if (!list || !list.length) {
      await new Promise(r => setTimeout(r, 700));
      list = await fetchSchoolDirectoryOnce();
    }
    if (list && list.length) {
      schoolDirectoryCache = list;
      schoolDirectoryAt = Date.now();
      return list;
    }
    return schoolDirectoryCache || [];
  })();

  try {
    return await schoolDirectoryPromise;
  } finally {
    schoolDirectoryPromise = null;
  }
}

/* 首屏后台预取，用户点「切换高校」时通常已命中缓存 */
export function prefetchSchoolDirectory() {
  getSchoolPickerList().catch(() => {});
}

/* #4 计算 168 所高校真实信息完整度评分（0-100） */
export async function getSchoolCompletenessList() {
  if (schoolsMetaCache && appState.dbStatus === 'live') return schoolsMetaCache;
  const rows = await getActiveAnswers();
  if (!rows.length) return [];

  const bySchool = new Map();
  rows.forEach(r => {
    if (!r.school) return;
    if (!bySchool.has(r.school)) {
      bySchool.set(r.school, {
        school: r.school,
        city: r.city || '',
        total: 0,
        aCount: 0,
        bCount: 0,
        cCount: 0,
        dCount: 0,
        linkCount: 0,
        crossCount: 0,
        freshCount: 0,
        latestRow: null
      });
    }
    const item = bySchool.get(r.school);
    item.total += 1;
    if (r.effectiveGrade === 'A') item.aCount += 1;
    else if (r.effectiveGrade === 'B') item.bCount += 1;
    else if (r.effectiveGrade === 'C') item.cCount += 1;
    else item.dCount += 1;
    if (r.source_url && String(r.source_url).startsWith('http') && !r.sourceIsBareHomepage) item.linkCount += 1;
    if (r.cross && r.cross.uniqueSources >= 3) item.crossCount += 1;
    if (r.trafficLight && r.trafficLight.color === 'green') item.freshCount += 1;
    if (!item.latestRow || String(r.source_date || '') > String(item.latestRow.source_date || '')) {
      item.latestRow = r;
    }
  });

  const list = Array.from(bySchool.values());
  const maxRaw = Math.max(1, ...list.map(s => s.aCount * 3 + s.bCount * 2));

  schoolsMetaCache = list.map(s => {
    const linkRatio = s.total ? s.linkCount / s.total : 0;
    const rawWeighted = s.aCount * 3 + s.bCount * 2;
    const score = Math.min(100, Math.round((rawWeighted / maxRaw) * 72 + linkRatio * 28));
    return {
      ...s,
      direct: s.linkCount,
      linkRatio: Math.round(linkRatio * 100),
      score,
      coords: coordsForCity(s.city, s.school)
    };
  }).sort((a, b) => b.score - a.score || b.total - a.total);

  return schoolsMetaCache;
}

/* 获取真库中覆盖高校数最多的真实议题排行 */
export async function getTopCoveredTopics(limit = 12) {
  const rows = await getActiveAnswers();
  const byNo = new Map();
  rows.forEach(r => {
    if (!byNo.has(r.question_no)) byNo.set(r.question_no, new Set());
    if (r.school) byNo.get(r.question_no).add(r.school);
  });
  return Array.from(byNo.entries())
    .map(([no, set]) => ({ questionNo: no, title: getTitleByNo(no), category: getCategoryByNo(no), schoolCount: set.size }))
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
  // 数字议题只拉该议题切片（单次请求），避免为一张地图下载整张 4 万行表
  const all = isNumericTopic ? await fetchTopicSliceFast(asNum) : await getActiveAnswers();
  if (!all.length) {
    return {
      offline: appState.dbStatus === 'offline',
      topicTitle: String(queryOrNo || ''),
      totalSchools: 0,
      coverageNote: appState.dbStatus === 'offline' ? '当前处于离线状态，无法加载全国高校真库数据。' : '暂无匹配记录。',
      categories: [],
      points: []
    };
  }

  let topicTitle = qStr;
  let targetRows = [];
  let coverageNote = '';

  if (isNumericTopic) {
    topicTitle = getTitleByNo(asNum);
    targetRows = all.filter(r => r.question_no === asNum && r.school);
  } else {
    // 1. 先检查是否精确对应已入库的 66 个议题标题（去掉疑问停用词做强核心词匹配）
    const STOP_RE = /(能不能|可不可以|怎么办|怎么|怎样|如何|什么|时间|规定|政策|流程|要求|条件|吗|呢)/g;
    const coreKw = qStr.replace(STOP_RE, '').trim().toLowerCase();
    const coveredNos = new Set(all.map(r => r.question_no));
    const seeds = getSeedRows();

    let matchedTopicNo = null;
    if (coreKw.length >= 2) {
      for (const no of coveredNos) {
        const title = String(seeds[no - 1]?.title || '').toLowerCase();
        if (title.includes(qStr.toLowerCase()) || title.includes(coreKw)) {
          matchedTopicNo = no;
          break;
        }
      }
    }

    if (matchedTopicNo) {
      topicTitle = getTitleByNo(matchedTopicNo);
      targetRows = all.filter(r => r.question_no === matchedTopicNo && r.school);
    } else {
      // 2. 严格正文实词匹配：只收录正文/标题真正出现核心词（例如"断电"、"熄灯"）的高校，绝不把"换宿舍申请"混进来！
      const strictTerms = (coreKw.length >= 2 ? coreKw : qStr.toLowerCase())
        .replace(/[^\u4e00-\u9fa5a-z0-9]+/g, ' ')
        .split(/\s+/)
        .filter(Boolean);

      // 若是“宿舍断电”这类复合词，拆成关键实词检测：必须命中核心特指词（如“断电/熄灯/限电”）而不是只命中宽泛的“宿舍”
      const isPowerQuery = /断电|熄灯|限电/.test(qStr);
      const bySchool = new Map();

      all.forEach(r => {
        if (!r.school) return;
        const hay = `${r.title} ${r.answer}`.toLowerCase();
        if (isPowerQuery) {
          if (!/断电|熄灯|限电|大功率|违禁电器/.test(hay)) return;
        } else {
          const hit = strictTerms.every(tk => hay.includes(tk)) || (coreKw.length >= 2 && hay.includes(coreKw));
          if (!hit) return;
        }
        if (!bySchool.has(r.school)) bySchool.set(r.school, r);
      });

      targetRows = Array.from(bySchool.values());
      if (isPowerQuery) {
        coverageNote = `已按正文实词精准匹配直接提及「断电/熄灯/限电」的 ${targetRows.length} 所高校（已严格排除「换宿舍」等跑题条目）。上方可一键切换 130+ 校高覆盖真实对比议题。`;
      } else if (!targetRows.length) {
        coverageNote = `当前已入库的 ${appState.stats?.totalTopics || '全部'} 个多校议题中未检索到直接包含「${qStr}」的高校条款，可切换上方高覆盖对比议题。`;
      }
    }
  }

  const buckets = classifyStances(targetRows, topicTitle);
  const dataset = {
    offline: false,
    topicTitle,
    totalSchools: buckets.points.length,
    coverageNote,
    categories: buckets.categories,
    points: buckets.points
  };
  conflictDatasetCache.set(qStr, { at: Date.now(), data: dataset });
  return dataset;
}

function classifyStances(rows, topicTitle) {
  const palette = ['#1A47E5', '#146C43', '#B45309', '#B8332A', '#6D28D9'];
  const points = [];
  const counts = new Map();

  const pickBucket = (row) => {
    const txt = String(row.answer || '');
    if (/断电|熄灯|限电/.test(topicTitle)) {
      if (/23[:：]00|十一点(?!半)/.test(txt)) return '23:00 断电/熄灯';
      if (/23[:：]30|十一点半/.test(txt)) return '23:30 断电/熄灯';
      if (/24[:：]00|0[:：]00|不断电|通宵/.test(txt)) return '24:00 或不断电';
      return '功率限流/违禁电器管控';
    }
    if (/四六级/.test(topicTitle)) {
      if (/大一.*不可|大二|限报|限制/.test(txt)) return '大一限报 / 分批开放';
      if (/缺考.*停考|禁考|限制下次/.test(txt)) return '缺考停考约束';
      if (/\d+\s*元|缴费|报名费/.test(txt)) return '明确费用与网报口径';
      return '教务处统一网报';
    }
    if (/转专业/.test(topicTitle)) {
      if (/零门槛|转出无限制|不设门槛|均可申请/.test(txt)) return '转出零门槛 / 放宽政策';
      if (/前\s*\d+%|绩点|GPA|排名/.test(txt)) return '按绩点/排名筛选';
      if (/笔试|面试|考核/.test(txt)) return '目标学院笔面试考核';
      return '按年度转专业通知执行';
    }
    if (/缓考/.test(topicTitle)) {
      if (/三甲|校医院|诊断证明|病历/.test(txt)) return '须附校医院/三甲证明';
      if (/补考|下学期/.test(txt)) return '随补考或下学期安排';
      if (/教务系统|线上|系统/.test(txt)) return '教务系统线上申报';
      return '学院审批并报教务处';
    }
    if (/夏令营/.test(topicTitle)) {
      if (/前\s*\d+%|推免|排名/.test(txt)) return '明确排名/推免资格线';
      if (/六级|英语|CET/.test(txt)) return '明确外语/六级门槛';
      if (/材料|网报|系统/.test(txt)) return '学院网报系统直申';
      return '按院系年度夏令营简章';
    }
    if (/换宿舍/.test(topicTitle)) {
      if (/线上|系统|门户|小程序/.test(txt)) return '线上宿管/门户系统申请';
      if (/辅导员|学院|盖章|签字/.test(txt)) return '须辅导员与学院书面签字';
      if (/空床位|宿管中心|公寓/.test(txt)) return '由公寓中心统筹调配';
      return '按学校住宿管理规定办理';
    }
    if (row.effectiveGrade === 'A') return 'A 级官方渠道实录';
    if (row.effectiveGrade === 'B') return 'B 级多源整理实录';
    return 'C/D 级待复核条款';
  };

  const citySeen = new Map();
  rows.forEach((row) => {
    const bucket = pickBucket(row);
    counts.set(bucket, (counts.get(bucket) || 0) + 1);
    const baseCoords = coordsForCity(row.city, row.school);
    const seenN = citySeen.get(row.city || row.school) || 0;
    citySeen.set(row.city || row.school, seenN + 1);
    const angle = seenN * 1.15;
    const radius = seenN === 0 ? 0 : Math.min(0.62, 0.14 + seenN * 0.042);
    const lng = Number((baseCoords[0] + Math.cos(angle) * radius).toFixed(4));
    const lat = Number((baseCoords[1] + Math.sin(angle) * radius * 0.72).toFixed(4));

    points.push({
      school: row.school,
      city: row.city || '未知城市',
      coords: [lng, lat],
      bucket,
      row
    });
  });

  const sortedLabels = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).map(x => x[0]);
  const categories = sortedLabels.map((name, idx) => ({
    name,
    count: counts.get(name) || 0,
    color: palette[idx % palette.length]
  }));

  return { categories, points };
}

/* C-1 时间轴按需单独查询全部版本（含历史 superseded_by 行），不污染主库瘦身下载 */
async function fetchFullVersionsForTimeline(qNo, schoolName) {
  const base = SUPABASE_URL();
  const key = SUPABASE_KEY();
  if (!base || !key || !schoolName) return [];
  const params = new URLSearchParams({
    select: 'id,school,city,question_no,answer,grade,source_type,source_url,source_date,caveat,verified_at,version,superseded_by',
    question_no: `eq.${qNo}`,
    school: `eq.${schoolName}`,
    order: 'version.asc,source_date.asc',
    limit: '30'
  });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(`${base}/rest/v1/handbook_answers?${params.toString()}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      signal: ctrl.signal
    });
    if (!res.ok) return [];
    const rows = await res.json();
    return (Array.isArray(rows) ? rows : []).map(r => enrichRow(r, rows));
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/* #2 100% 真实时间轴演变：严禁任何编造历史，全部来自真实数据库记录 */
export async function getTimelineVersions(questionNo = 44, schoolName = '') {
  const all = await loadAllHandbookAnswers();
  const qNo = Number(questionNo) || 44;
  const title = getTitleByNo(qNo);

  if (!all.length) {
    return { questionNo: qNo, title, school: schoolName, mode: 'empty', nodes: [], note: '当前离线或数据库暂无该题记录。' };
  }

  // 1. 优先查单校多版本链（C-1：单独向数据库请求该校+该题全部版本，含历史替代版本）
  if (schoolName) {
    let schoolRows = await fetchFullVersionsForTimeline(qNo, schoolName);
    if (!schoolRows.length) {
      schoolRows = all
        .filter(r => r.question_no === qNo && r.school === schoolName)
        .sort((a, b) => (Number(a.version) || 1) - (Number(b.version) || 1) || String(a.source_date || '').localeCompare(String(b.source_date || '')));
    }

    if (schoolRows.length) {
      const nodes = schoolRows.map((r, idx) => ({
        version: `v${r.version || 1}`,
        date: r.source_date || String(r.verified_at || '').slice(0, 10) || '未注发布日',
        year: r.source_date ? String(r.source_date).slice(0, 4) : '实录',
        school: r.school,
        city: r.city || '',
        grade: r.effectiveGrade,
        countInYear: 1,
        fullAnswer: r.answer,
        sourceType: r.source_type || '高校官方实录',
        sourceUrl: r.source_url || '',
        caveat: r.caveat || '',
        isCurrent: !r.superseded_by && idx === schoolRows.length - 1,
        diffNote: r.superseded_by ? '历史版本（数据库 superseded_by 标记已替代）' : '数据库当前生效实录版本'
      }));
      return {
        questionNo: qNo,
        title,
        school: schoolName,
        mode: 'single-school',
        note: schoolRows.length === 1
          ? `数据库当前收录了 ${schoolName} 该议题的 1 个真实版本（无历史替代链，绝不编造旧版本）；切回「全国多校年份分布」可看该题在各校不同年份官方文件的真实分布。`
          : `共收录 ${schoolName} ${schoolRows.length} 个真实历史版本。`,
        nodes
      };
    }
  }

  // 2. 全国 168 校同议题真实官方公告发布年份分布（100% 源自数据库真实 source_date 行）
  const topicRows = all.filter(r => r.question_no === qNo && r.source_date && /^\d{4}/.test(String(r.source_date)));
  const byYear = new Map();
  topicRows.forEach(r => {
    const y = String(r.source_date).slice(0, 4);
    if (!byYear.has(y)) byYear.set(y, []);
    byYear.get(y).push(r);
  });

  const years = Array.from(byYear.keys()).sort();
  const nodes = years.map((y, idx) => {
    const list = byYear.get(y).sort((a, b) => String(b.source_date).localeCompare(String(a.source_date)));
    // 优先选带官方 URL 且 A/B 级的真实记录作为该年份代表
    const rep = list.find(x => x.source_url && (x.effectiveGrade === 'A' || x.effectiveGrade === 'B')) || list[0];
    return {
      version: `${y} 年实录`,
      year: y,
      date: rep.source_date,
      school: rep.school,
      city: rep.city || '',
      grade: rep.effectiveGrade,
      countInYear: list.length,
      peerSchools: list.slice(0, 8).map(x => ({ school: x.school, date: x.source_date, row: x })),
      fullAnswer: rep.answer,
      sourceType: rep.source_type || '高校官方渠道',
      sourceUrl: rep.source_url || '',
      caveat: rep.caveat || '',
      isCurrent: idx === years.length - 1,
      diffNote: `${y} 年数据库实录 ${list.length} 所高校官方公告（代表校：${rep.school}）`
    };
  });

  return {
    questionNo: qNo,
    title,
    school: '全国高校真实发布年份分布',
    mode: 'year-distribution',
    note: `共追踪到 ${topicRows.length} 条带真实发布日期（source_date）的高校实录，横跨 ${years[0] || '—'} 至 ${years[years.length - 1] || '—'} 年；所有节点 100% 来自真库行。`,
    nodes
  };
}

/* #3 100% 真实年份 × 类别收录密度矩阵（零写死假热度） */
export async function getRealYearCategoryHeatmap(sessionHeatMap = {}) {
  const rows = await getActiveAnswers();
  const years = ['2019', '2020', '2021', '2022', '2023', '2024', '2025', '2026'];

  // 自动统计真库中条目最多的前 8 个真实问题类别
  const catTotals = new Map();
  rows.forEach(r => catTotals.set(r.category, (catTotals.get(r.category) || 0) + 1));
  const categories = Array.from(catTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(x => x[0]);

  const data = [];
  let maxVal = 1;
  categories.forEach((cat, yIdx) => {
    years.forEach((yr, xIdx) => {
      let cnt = 0;
      rows.forEach(r => {
        if (r.category === cat && String(r.source_date || '').startsWith(yr)) cnt += 1;
      });
      if (yr === '2026' && sessionHeatMap[cat]) cnt += sessionHeatMap[cat];
      if (cnt > maxVal) maxVal = cnt;
      data.push([xIdx, yIdx, cnt]);
    });
  });

  return {
    years,
    categories,
    data,
    maxVal,
    totalDated: rows.filter(r => r.source_date && /^\d{4}/.test(String(r.source_date))).length
  };
}

/* C-4 首屏不再全量拉表：未缓存时用服务端限量检索兜底，只在需要整表的页面才全量加载 */
async function fetchRemoteSearchRows(rawQ, school, topicNos, limit) {
  const base = SUPABASE_URL();
  const key = SUPABASE_KEY();
  if (!base || !key) return null;
  if (!topicNos) {
    const kws = String(rawQ || '').replace(/[^\u4e00-\u9fa5a-z0-9]+/gi, ' ').split(/\s+/).filter(w => w.length >= 2).slice(0, 2);
    if (!kws.length && !school) return null;
    const params = new URLSearchParams({
      select: 'id,school,city,question_no,answer,grade,source_type,source_url,source_date,caveat',
      superseded_by: 'is.null',
      limit: String(Math.min(300, Math.max(limit * 4, 120)))
    });
    if (school) params.set('school', `eq.${school}`);
    if (kws.length) params.set('or', `(${kws.map(k => `answer.ilike.*${k}*`).join(',')})`);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9000);
    try {
      const res = await fetch(`${base}/rest/v1/handbook_answers?${params.toString()}`, {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
        signal: ctrl.signal
      });
      if (!res.ok) return null;
      const raw = await res.json();
      return hydrateRows(Array.isArray(raw) ? raw : []);
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  const params = new URLSearchParams({
    select: 'id,school,city,question_no,answer,grade,source_type,source_url,source_date,caveat',
    question_no: `in.(${topicNos.slice(0, 8).join(',')})`,
    superseded_by: 'is.null',
    limit: '600'
  });
  if (school) params.set('school', `eq.${school}`);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 9000);
  try {
    const res = await fetch(`${base}/rest/v1/handbook_answers?${params.toString()}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      signal: ctrl.signal
    });
    if (!res.ok) return null;
    const raw = await res.json();
    let rows = hydrateRows(Array.isArray(raw) ? raw : []);
    // 未指定学校时，确保默认样例校（湖南文理学院）的条目在候选池中，避免只取到信息量较薄的学校
    if (!school && !rows.some(r => r.school === DEFAULT_SAMPLE_SCHOOL)) {
      try {
        const prefParams = new URLSearchParams(params);
        prefParams.set('school', `eq.${DEFAULT_SAMPLE_SCHOOL}`);
        prefParams.set('limit', '30');
        const prefRes = await fetch(`${base}/rest/v1/handbook_answers?${prefParams.toString()}`, {
          headers: { apikey: key, Authorization: `Bearer ${key}` },
          signal: ctrl.signal
        });
        if (prefRes.ok) {
          const prefRaw = await prefRes.json();
          rows = hydrateRows(Array.isArray(prefRaw) ? prefRaw : []).concat(rows);
        }
      } catch {}
    }
    return rows;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/* A-6 按学校 + 议题双重条件筛选，先去校名防污染，剔除 D 级，提升自由检索门槛防跑题 */
export async function searchHandbookAnswers(query, opts = {}) {
  const rawQ = String(query || '').trim();
  const school = opts.school || '';
  const limit = opts.limit || 24;
  const topicNos = Array.isArray(opts.topicNos) && opts.topicNos.length
    ? opts.topicNos.map(Number).filter(n => Number.isFinite(n) && n > 0)
    : null;
  const unsupportedTopic = opts.unsupportedTopic || null;
  const excludeGradeD = opts.excludeGradeD !== false; // 默认排除 D 级（符合 A-7）

  let pool;
  if (allRowsCache && appState.dbStatus === 'live') {
    pool = await getActiveAnswers(school);
  } else {
    // 首屏未加载整表：先走服务端限量检索，避免一次拉 38 页
    const remoteRows = await fetchRemoteSearchRows(rawQ, school, topicNos, limit);
    if (remoteRows === null) {
      pool = await getActiveAnswers(school);
    } else if (!remoteRows.length) {
      return [];
    } else {
      pool = remoteRows.filter(r => !r.superseded_by);
    }
  }
  if (excludeGradeD) {
    pool = pool.filter(r => String(r.effectiveGrade || r.grade || '').toUpperCase() !== 'D');
  }
  pool = applyNaturalFilters(pool, opts.filters || {});
  if (!pool.length) return [];

  // 若显式识别为未收录议题（如宿舍养猫/养蛇），仅在正文真含核心词时返回，否则返回空集交由 A-7 拒答
  if (unsupportedTopic) {
    const petTerms = ['养猫', '养狗', '养宠物', '养蛇', '宠物', '猫狗'];
    const strictHits = pool.filter(r => {
      const hay = `${r.title || ''} ${r.answer || ''}`.toLowerCase();
      return petTerms.some(t => rawQ.includes(t) && hay.includes(t));
    });
    return strictHits.slice(0, limit);
  }

  // A-6 第 1 条：传入 topicNos 时，严格只保留议题编号在数组范围内的条目；无则返回空进入 A-7 拒答
  if (topicNos) {
    const topicSet = new Set(topicNos);
    pool = pool.filter(r => topicSet.has(Number(r.question_no)));
    if (!pool.length) return [];
  }

  // A-6 第 3 条：打分之前先把问题里的学校名去掉，避免学校名本身参与计分
  const detected = detectSchools(rawQ);
  const queryWithoutSchool = (detected.strippedText || rawQ).trim().toLowerCase();
  const q = queryWithoutSchool || rawQ.toLowerCase();

  if (!q) {
    return pool
      .slice()
      .sort((a, b) => (b.trustScore || 0) - (a.trustScore || 0))
      .slice(0, limit);
  }

  // 如果已按 topicNos 精准锁定了议题，直接按议题顺序与文本相关度 + 质量分排序返回
  const SEARCH_STOP_RE = /(能不能|可不可以|可以吗|怎么办|怎么样|怎么|怎样|如何|什么|请问|一下|应该|需要|会不会|哪些|可以|能否|什么时候|要什么|有什么|吗|呢|的|了|和|与|在|去|要|有没有)/g;
  const cleanedQ = q.replace(SEARCH_STOP_RE, ' ').trim();
  const effectiveQ = cleanedQ.length >= 2 ? cleanedQ : q;
  const rawTokens = effectiveQ.replace(/[^\u4e00-\u9fa5a-z0-9]+/g, ' ').split(/\s+/).filter(Boolean);
  // 过宽泛的单/双字背景词不得单独作为无议题自由检索的唯一命中依据
  const GENERIC_ONLY = new Set(['学校', '大学', '学院', '宿舍', '寝室', '同学', '学生', '老师', '问题', '条件', '规定', '政策', '流程', '手续', '办法', '通知', '申请', '办理', '准备', '指南', '情况']);
  const contentTokens = rawTokens.filter(tk => tk.length >= 2 && !GENERIC_ONLY.has(tk));

  const bigrams = [];
  const zhOnly = effectiveQ.replace(/[^\u4e00-\u9fa5]/g, '');
  for (let i = 0; i + 2 <= zhOnly.length; i++) bigrams.push(zhOnly.slice(i, i + 2));

  const normForExact = (s) => String(s || '').toLowerCase().replace(/[\s，。？！、；：""''（）()\/\\\-—·?？!！]/g, '');
  const exactNormQ = normForExact(q);

  const scored = [];
  for (const row of pool) {
    const tLow = String(row.title || '').toLowerCase();
    const tNorm = normForExact(row.title);
    const aLow = String(row.answer || '').toLowerCase();
    let score = 0;

    // 标题完整匹配（保障 A-9 第 15 题：拿任意真实 A 级条目标题提问 100% 精准召回）
    const exactTitleHit = exactNormQ.length >= 3 && (tNorm === exactNormQ || tNorm.includes(exactNormQ) || exactNormQ.includes(tNorm));
    if (exactTitleHit) score += 100;

    if (tLow.includes(effectiveQ)) score += 48;
    if (aLow.includes(effectiveQ)) score += 20;

    let titleWordHit = exactTitleHit || tLow.includes(effectiveQ);
    for (const tk of rawTokens) {
      if (tLow.includes(tk)) {
        score += GENERIC_ONLY.has(tk) ? 6 : 24;
        if (tk.length >= 2 && !GENERIC_ONLY.has(tk)) titleWordHit = true;
      }
      if (aLow.includes(tk)) score += GENERIC_ONLY.has(tk) ? 2 : 9;
    }

    // 若用户完整输入一个短句（无空格拆词，如"宿舍报修怎么催"或"图书馆占座"），检查非泛化实词是否命中标题
    if (!titleWordHit && contentTokens.length) {
      for (const ct of contentTokens) {
        for (let i = 0; i + 2 <= ct.length; i++) {
          const sub = ct.slice(i, i + 2);
          if (!GENERIC_ONLY.has(sub) && tLow.includes(sub)) {
            score += 12;
            // 仅当标题还包含至少 2 个不同非泛化子词或整个词本身时才视为实词命中
          }
        }
      }
    }

    for (const bg of bigrams) {
      if (GENERIC_ONLY.has(bg)) continue;
      if (tLow.includes(bg)) score += 6;
      else if (aLow.includes(bg)) score += 2;
    }

    // A-6 第 2 条：未识别出议题时，条目标题必须完整命中问题中的至少一个核心实词（或完整标题命中），防止仅靠"宿舍"跑题
    if (!topicNos) {
      const strongSubHit = !titleWordHit && contentTokens.some(ct => {
        if (ct.length <= 2) return tLow.includes(ct);
        // 例如标题含"学籍信息"、"延迟毕业"等 3-4 字核心片段
        let hits = 0;
        for (let i = 0; i + 2 <= ct.length; i += 2) {
          const piece = ct.slice(i, i + 2);
          if (!GENERIC_ONLY.has(piece) && tLow.includes(piece)) hits++;
        }
        return hits >= 2;
      });
      if (!titleWordHit && !strongSubHit) continue;
    } else {
      // 已通过 topicNos 锁定议题，按 topicNos 优先次序加权，确保主议题排第一
      const orderIdx = topicNos.indexOf(Number(row.question_no));
      score += Math.max(0, (10 - orderIdx) * 8) + 20;
    }

    // 来源等级优先于单纯新鲜度：避免无校名查询时 C 级新帖压过 A/B 级官方出处
    const gradeBonus = row.effectiveGrade === 'A' ? 18 : row.effectiveGrade === 'B' ? 10 : 0;
    const preferredBonus = (!school && row.school === DEFAULT_SAMPLE_SCHOOL) ? 6 : 0;
    const qualityBonus = (row.trustScore || 60) * 0.06 + gradeBonus + preferredBonus;
    scored.push({ row, score: score + qualityBonus });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map(x => x.row);
}

export async function getTopicSchoolCounts() {
  if (!(allRowsCache && appState.dbStatus === 'live')) {
    const base = SUPABASE_URL();
    const key = SUPABASE_KEY();
    if (base && key) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      try {
        const res = await fetch(`${base}/rest/v1/rpc/wc_topic_counts`, {
          method: 'POST',
          headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: '{}',
          signal: ctrl.signal
        });
        if (res.ok) {
          const rows = await res.json();
          if (Array.isArray(rows)) {
            const map = new Map();
            rows.forEach(r => map.set(Number(r.question_no), Number(r.school_count) || 0));
            return map;
          }
        }
      } catch {
        // 网络失败时回落到整表统计
      } finally {
        clearTimeout(timer);
      }
    }
  }
  const rows = await loadAllHandbookAnswers();
  const map = new Map();
  for (const r of rows) {
    const no = Number(r.question_no);
    if (!no || !r.school) continue;
    if (!map.has(no)) map.set(no, new Set());
    map.get(no).add(r.school);
  }
  const counts = new Map();
  map.forEach((set, no) => counts.set(no, set.size));
  return counts;
}

export function getSearchSuggestions(query, allRows) {
  const q = String(query || '').trim().toLowerCase();
  const items = [];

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

  const covered = new Set((allRows || []).map(r => r.question_no));
  const seeds = getSeedRows();
  for (let i = 0; i < seeds.length; i++) {
    const s = seeds[i];
    if (String(s.title).toLowerCase().includes(q) || String(s.tags?.[2] || '').toLowerCase().includes(q)) {
      const hasMulti = covered.has(i + 1);
      items.push({ label: s.title, type: hasMulti ? '多校真库已收录' : '通用目录', query: s.title, action: 'ask' });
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

  if (items.length < 7) {
    items.push({ label: `在冲突地图中检索「${query}」`, type: '地理对比', query, action: 'map' });
  }
  return items.slice(0, 7);
}
