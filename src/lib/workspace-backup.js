import { maskSensitiveInput } from './text-signals.js';
import { BOOKMARKS_STORAGE_KEY, listBookmarks } from './bookmarks.js';
import { bus, esc, getSavedSchool, setGlobalSchool } from './bus.js';
import { readLS, removeLS, writeLS } from './format-utils.js';
import { applyThemePreference, getThemePreference } from './master-ux.js';

export const BACKUP_SCHEMA_VERSION = 'wc-workspace-v14';
export const POLICY_CALENDAR_BACKUP_KEY = 'wc-policy-cal-v16';
export const ROADMAP_DONE_BACKUP_KEY = 'wc-roadmap-done-v16';
export const GRAD_AUDIT_BACKUP_KEY = 'wc-grad-audit-profile-v17';
export const SCHOLARSHIP_BACKUP_KEY = 'wc-scholarship-profile-v18';
export const APPEAL_DRAFT_BACKUP_KEY = 'wc-campus-appeal-draft-v18';
const TOOL_HISTORY_KEY = 'wc-ai-tool-history-v13';
const TT_DATA_KEY = 'wc-v8-tt-courses';
const TT_PERSIST_KEY = 'wc-v8-tt-persist';
const MAX_ARRAY_LEN = 300;

function sanitizeSchoolIdMap(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    const school = String(k || '').trim().slice(0, 60);
    if (!school || school === '__proto__' || school === 'constructor' || school === 'prototype' || !Array.isArray(v)) continue;
    const ids = Array.from(new Set(v.map(x => String(x || '').trim()).filter(Boolean))).slice(0, 100);
    if (ids.length) out[school] = ids;
  }
  return out;
}

function sanitizeSafeUrl(url) {
  const s = String(url || '').trim();
  return /^https?:\/\//i.test(s) ? s : '';
}

function isValidEvidenceRow(ev) {
  if (!ev || typeof ev !== 'object' || ev.superseded_by) return false;
  return String(ev.trust?.grade || ev.effectiveGrade || ev.grade || '').toUpperCase() !== 'D';
}

function sanitizeBookmarkItem(bm) {
  const base = stripDangerousKeys(bm);
  if (typeof base.school === 'string') base.school = maskSensitiveInput(base.school).slice(0, 80);
  if (typeof base.title === 'string') base.title = maskSensitiveInput(base.title).slice(0, 200);
  if (typeof base.answer === 'string') base.answer = maskSensitiveInput(base.answer).slice(0, 2000);
  base.note = maskSensitiveInput(String(bm.note || '')).slice(0, 600);
  base.source_url = sanitizeSafeUrl(base.source_url);
  return base;
}

function sanitizeArchiveItem(a) {
  const base = stripDangerousKeys(a);
  if (typeof base.school === 'string') base.school = maskSensitiveInput(base.school).slice(0, 80);
  if (typeof base.q === 'string') base.q = maskSensitiveInput(base.q).slice(0, 400);
  if (typeof base.summary === 'string') base.summary = maskSensitiveInput(base.summary).slice(0, 1000);
  if (typeof base.answer === 'string') {
    base.answer = maskSensitiveInput(base.answer).slice(0, 4000);
  } else if (base.answer && typeof base.answer === 'object' && !Array.isArray(base.answer)) {
    const ansObj = { ...base.answer };
    if (typeof ansObj.lead === 'string') ansObj.lead = maskSensitiveInput(ansObj.lead).slice(0, 1200);
    if (Array.isArray(ansObj.steps)) {
      ansObj.steps = ansObj.steps.slice(0, 8).map(st => (
        st && typeof st === 'object'
          ? { ...st, title: maskSensitiveInput(String(st.title || '')).slice(0, 120), detail: maskSensitiveInput(String(st.detail || '')).slice(0, 800) }
          : st
      ));
    }
    base.answer = ansObj;
  }
  if (Array.isArray(base.evidence)) {
    base.evidence = base.evidence.filter(isValidEvidenceRow).slice(0, 8).map(ev => {
      const clean = stripDangerousKeys(ev);
      if (typeof clean.school === 'string') clean.school = maskSensitiveInput(clean.school).slice(0, 80);
      if (typeof clean.title === 'string') clean.title = maskSensitiveInput(clean.title).slice(0, 200);
      if (typeof clean.answer === 'string') clean.answer = maskSensitiveInput(clean.answer).slice(0, 2000);
      clean.source_url = sanitizeSafeUrl(clean.source_url);
      return clean;
    });
  }
  return base;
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

function stripDangerousKeys(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    out[k] = v;
  }
  return out;
}

function sanitizeCourseItem(c) {
  const base = stripDangerousKeys(c);
  if (typeof base.name === 'string') base.name = maskSensitiveInput(base.name).slice(0, 80);
  if (typeof base.teacher === 'string') base.teacher = maskSensitiveInput(base.teacher).slice(0, 48);
  if (typeof base.room === 'string') base.room = maskSensitiveInput(base.room).slice(0, 80);
  if (typeof base.note === 'string') base.note = maskSensitiveInput(base.note).slice(0, 240);
  return base;
}

function sanitizeProfilesPayload(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  let gradAudit = null;
  if (src.gradAudit && typeof src.gradAudit === 'object' && !Array.isArray(src.gradAudit)) {
    gradAudit = stripDangerousKeys(src.gradAudit);
    if (typeof gradAudit.school === 'string') gradAudit.school = maskSensitiveInput(gradAudit.school).slice(0, 80);
    if (typeof gradAudit.major === 'string') gradAudit.major = maskSensitiveInput(gradAudit.major).slice(0, 80);
  }
  let scholarship = null;
  if (src.scholarship && typeof src.scholarship === 'object' && !Array.isArray(src.scholarship)) {
    scholarship = stripDangerousKeys(src.scholarship);
    if (typeof scholarship.school === 'string') scholarship.school = maskSensitiveInput(scholarship.school).slice(0, 80);
  }
  let appealDraft = null;
  if (src.appealDraft && typeof src.appealDraft === 'object' && !Array.isArray(src.appealDraft)) {
    appealDraft = {
      ...stripDangerousKeys(src.appealDraft),
      school: typeof src.appealDraft.school === 'string' ? maskSensitiveInput(src.appealDraft.school).slice(0, 80) : src.appealDraft.school,
      targetOffice: typeof src.appealDraft.targetOffice === 'string' ? maskSensitiveInput(src.appealDraft.targetOffice).slice(0, 80) : src.appealDraft.targetOffice,
      college: maskSensitiveInput(String(src.appealDraft.college || '')).slice(0, 48),
      factSummary: maskSensitiveInput(String(src.appealDraft.factSummary || '')).slice(0, 1200),
      requestedRelief: maskSensitiveInput(String(src.appealDraft.requestedRelief || '')).slice(0, 600)
    };
  }
  return { gradAudit, scholarship, appealDraft };
}

function countProfiles(profiles) {
  if (!profiles || typeof profiles !== 'object') return 0;
  return [profiles.gradAudit, profiles.scholarship, profiles.appealDraft].filter(Boolean).length;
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
  const bookmarks = sanitizeArray(listBookmarks(), sanitizeBookmarkItem);
  const toolHistory = sanitizeArray(readLS(TOOL_HISTORY_KEY, []), (it) => ({
    ...stripDangerousKeys(it),
    input: maskSensitiveInput(String(it.input || '')).slice(0, 1000),
    output: maskSensitiveInput(String(it.output || '')).slice(0, 4000)
  }));
  const timetableCourses = sanitizeArray(readLS(TT_DATA_KEY, []), sanitizeCourseItem);
  const timetablePersist = Boolean(readLS(TT_PERSIST_KEY, false));
  const archive = sanitizeArray(readArchiveList(), sanitizeArchiveItem);
  const policyCalendar = sanitizeSchoolIdMap(readLS(POLICY_CALENDAR_BACKUP_KEY, {}));
  const roadmapProgress = sanitizeSchoolIdMap(readLS(ROADMAP_DONE_BACKUP_KEY, {}));
  const profiles = sanitizeProfilesPayload({
    gradAudit: readLS(GRAD_AUDIT_BACKUP_KEY, null),
    scholarship: readLS(SCHOLARSHIP_BACKUP_KEY, null),
    appealDraft: readLS(APPEAL_DRAFT_BACKUP_KEY, null)
  });
  const school = maskSensitiveInput(String(getSavedSchool() || '').trim()).slice(0, 60);
  const themePref = String(getThemePreference() || 'system');

  const counts = {
    bookmarks: bookmarks.length,
    toolHistory: toolHistory.length,
    timetable: timetableCourses.length,
    archive: archive.length,
    policyCalendar: countMapIds(policyCalendar),
    roadmapProgress: countMapIds(roadmapProgress),
    profiles: countProfiles(profiles)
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
      profiles,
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
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, bundle: null, counts: null, error: '备份文件内容为空或结构无效' };
  }
  if (parsed.schema !== BACKUP_SCHEMA_VERSION) {
    return { ok: false, bundle: null, counts: null, error: `不支持的备份版本（预期 ${BACKUP_SCHEMA_VERSION}）` };
  }
  const d = parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data) ? parsed.data : {};
  const bookmarks = sanitizeArray(d.bookmarks, sanitizeBookmarkItem).filter(bm => bm.id);
  const toolHistory = sanitizeArray(d.toolHistory, (th) => ({
    ...stripDangerousKeys(th),
    input: maskSensitiveInput(String(th.input || '')).slice(0, 1000),
    output: maskSensitiveInput(String(th.output || '')).slice(0, 4000)
  })).filter(th => th.id && th.toolId);
  const ttRaw = d.timetable && typeof d.timetable === 'object' && !Array.isArray(d.timetable) ? d.timetable : {};
  const timetableCourses = sanitizeArray(ttRaw.courses, sanitizeCourseItem).filter(c => c.name);
  const archive = sanitizeArray(d.archive, sanitizeArchiveItem).filter(a => a.q || a.id);
  const policyCalendar = sanitizeSchoolIdMap(d.policyCalendar);
  const roadmapProgress = sanitizeSchoolIdMap(d.roadmapProgress);
  const profiles = sanitizeProfilesPayload(d.profiles);
  const prefs = {
    school: maskSensitiveInput(String(d.prefs?.school || '').trim()).slice(0, 60),
    themePref: ['light', 'dark', 'system'].includes(d.prefs?.themePref) ? d.prefs.themePref : 'system'
  };
  const counts = {
    bookmarks: bookmarks.length,
    toolHistory: toolHistory.length,
    timetable: timetableCourses.length,
    archive: archive.length,
    policyCalendar: countMapIds(policyCalendar),
    roadmapProgress: countMapIds(roadmapProgress),
    profiles: countProfiles(profiles)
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
        profiles,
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
  const { bookmarks, toolHistory, timetable, archive, policyCalendar, roadmapProgress, profiles, prefs } = parsed.bundle.data;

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
  } else if (!merge) {
    writeLS(TT_PERSIST_KEY, false);
    writeLS(TT_DATA_KEY, []);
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
  } else if (!merge && typeof window !== 'undefined' && typeof window.WCLiving?.clearProblemArchive === 'function') {
    try { window.WCLiving.clearProblemArchive(); } catch {}
  }

  const mergedCal = merge ? mergeSchoolIdMaps(readLS(POLICY_CALENDAR_BACKUP_KEY, {}), policyCalendar) : sanitizeSchoolIdMap(policyCalendar);
  const mergedRm = merge ? mergeSchoolIdMaps(readLS(ROADMAP_DONE_BACKUP_KEY, {}), roadmapProgress) : sanitizeSchoolIdMap(roadmapProgress);
  if (Object.keys(mergedCal).length || !merge) writeLS(POLICY_CALENDAR_BACKUP_KEY, mergedCal);
  if (Object.keys(mergedRm).length || !merge) writeLS(ROADMAP_DONE_BACKUP_KEY, mergedRm);

  let profilesRestored = 0;
  const restoreProfile = (key, incoming) => {
    if (!incoming) {
      if (!merge) removeLS(key);
      return;
    }
    if (!merge || !readLS(key, null)) {
      writeLS(key, incoming);
      profilesRestored += 1;
    }
  };
  restoreProfile(GRAD_AUDIT_BACKUP_KEY, profiles?.gradAudit);
  restoreProfile(SCHOLARSHIP_BACKUP_KEY, profiles?.scholarship);
  restoreProfile(APPEAL_DRAFT_BACKUP_KEY, profiles?.appealDraft);
  if (profilesRestored > 0 || Object.keys(mergedCal).length || Object.keys(mergedRm).length || ttRes.merged.length > 0 || timetable.persist || !merge) {
    try { bus.emit('profiles:change', { source: 'backup-restore' }); } catch {}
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
      archiveAdded,
      policyCalendar: countMapIds(mergedCal),
      roadmapProgress: countMapIds(mergedRm),
      profilesRestored
    }
  };
}

export function formatWorkspaceBackupSummaryMarkdown(bundle) {
  const parsed = parseWorkspaceBackupBundle(bundle);
  const b = parsed.ok ? parsed.bundle : buildWorkspaceBackupBundle();
  const c = b.counts || {};
  const d = b.data || {};
  const school = String(d.prefs?.school || '').trim() || '全国高校通用';
  const lines = [
    `# WisdomCampus 个人工作台脱敏概览（${school}）`,
    `- 备份格式：${b.schema} ｜ 生成时间：${String(b.exportedAt || '').slice(0, 19).replace('T', ' ')}`,
    `- 资产统计：收藏批注 **${c.bookmarks || 0}** 条 ｜ 引擎档案 **${c.profiles || 0}** 项 ｜ 课表 **${c.timetable || 0}** 门 ｜ 历史回答 **${c.archive || 0}** 条 ｜ AI 工具历史 **${c.toolHistory || 0}** 条`,
    `- 进度追踪：学年政策日历 **${c.policyCalendar || 0}** 项 ｜ 四年路线图已打卡 **${c.roadmapProgress || 0}** 项`,
    ''
  ];
  const bms = Array.isArray(d.bookmarks) ? d.bookmarks.slice(0, 8) : [];
  if (bms.length) {
    lines.push('## 重点收藏校规批注（最多展示 8 条）', '');
    bms.forEach((bm, idx) => {
      const safeUrl = sanitizeSafeUrl(bm.source_url);
      const safeBmSchool = maskSensitiveInput(String(bm.school || school));
      const safeBmTitle = maskSensitiveInput(String(bm.title || '公开条文'));
      const noteStr = bm.note ? ` — 批注：${maskSensitiveInput(bm.note)}` : '';
      lines.push(`${idx + 1}. **${safeBmSchool}**《${safeBmTitle}》${noteStr}${safeUrl ? ` (${safeUrl})` : ''}`);
    });
    lines.push('');
  }
  lines.push('> 说明：本概览由本地浏览器直接生成并自动完成 PII 脱敏，可用于跨设备核对或个人归档。');
  return maskSensitiveInput(lines.join('\n').trim());
}

export function formatWorkspaceBackupPrintHtml(bundle) {
  const parsed = parseWorkspaceBackupBundle(bundle);
  const b = parsed.ok ? parsed.bundle : buildWorkspaceBackupBundle();
  const c = b.counts || {};
  const d = b.data || {};
  const school = maskSensitiveInput(String(d.prefs?.school || '').trim()) || '全国高校通用';
  const exportedAt = String(b.exportedAt || '').slice(0, 19).replace('T', ' ') || new Date().toISOString().slice(0, 19).replace('T', ' ');
  const kpis = [
    { label: '收藏批注', value: c.bookmarks || 0, unit: '条' },
    { label: '引擎档案', value: c.profiles || 0, unit: '项' },
    { label: '智能课表', value: c.timetable || 0, unit: '门' },
    { label: '历史问答', value: c.archive || 0, unit: '条' },
    { label: 'AI 工具记录', value: c.toolHistory || 0, unit: '条' },
    { label: '政策日历', value: c.policyCalendar || 0, unit: '项' },
    { label: '四年路线图', value: c.roadmapProgress || 0, unit: '项' }
  ];
  const bms = Array.isArray(d.bookmarks) ? d.bookmarks.slice(0, 12) : [];
  const arch = Array.isArray(d.archive) ? d.archive.slice(0, 10) : [];
  const bmHtml = bms.length ? bms.map((bm, idx) => {
    const safeUrl = sanitizeSafeUrl(bm.source_url);
    const safeSchool = maskSensitiveInput(String(bm.school || school));
    const safeTitle = maskSensitiveInput(String(bm.title || '公开条文'));
    const safeBody = maskSensitiveInput(String(bm.note || bm.answer || '')).slice(0, 260);
    return `<div class="item"><div class="item-head"><span class="idx">${String(idx + 1).padStart(2, '0')}</span><strong>${esc(safeSchool)} · 《${esc(safeTitle)}》</strong>${bm.source_date ? `<span class="meta">${esc(String(bm.source_date))}</span>` : ''}</div>${safeBody ? `<p class="body">${bm.note ? '<span class="tag">私人批注</span> ' : ''}${esc(safeBody)}</p>` : ''}${safeUrl ? `<p class="url"><a href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer">${esc(safeUrl)}</a></p>` : ''}</div>`;
  }).join('') : '<p class="empty">暂无收藏的校规与批注。</p>';
  const archHtml = arch.length ? arch.map((item, idx) => {
    const ans = item?.answer && typeof item.answer === 'object' ? item.answer : { lead: String(item?.answer || item?.summary || '') };
    const safeQ = maskSensitiveInput(String(item?.q || '未命名问题'));
    const safeSchool = maskSensitiveInput(String(item?.school || school));
    const safeLead = maskSensitiveInput(String(ans.lead || item?.summary || '')).slice(0, 240);
    const evLinks = (Array.isArray(item?.evidence) ? item.evidence : []).filter(isValidEvidenceRow).slice(0, 2).map(ev => {
      const u = sanitizeSafeUrl(ev.source_url);
      const t = maskSensitiveInput(String(ev.title || '公开条文'));
      return u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">《${esc(t)}》</a>` : `<span>《${esc(t)}》</span>`;
    }).join(' · ');
    return `<div class="item"><div class="item-head"><span class="idx">${String(idx + 1).padStart(2, '0')}</span><strong>${esc(safeQ)}</strong><span class="meta">${esc(safeSchool)}${item?.refused ? ' · 诚实拒答' : ''}</span></div>${safeLead ? `<p class="body">${esc(safeLead)}</p>` : ''}${evLinks ? `<p class="url">出处：${evLinks}</p>` : ''}</div>`;
  }).join('') : '<p class="empty">暂无本机历史问答记录。</p>';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"/><title>WisdomCampus 个人工作台档案总览 · ${esc(school)}</title><style>@page{size:A4;margin:16mm;}body{font-family:"Noto Serif SC","Songti SC","PingFang SC",serif;background:#F7F6F2;color:#1A1A18;margin:0;padding:24px;line-height:1.65;}.sheet{max-width:780px;margin:0 auto;background:#FFFDF9;border:1px solid #E2DDD2;padding:28px 32px;border-top:4px solid #C23B22;}header{border-bottom:1px solid #E2DDD2;padding-bottom:14px;margin-bottom:18px;}.kicker{font-size:12px;letter-spacing:.08em;color:#C23B22;font-weight:700;margin:0 0 6px;}h1{font-size:22px;margin:0 0 8px;color:#1A1A18;}.sub{font-size:12px;color:#5A574F;margin:0;}.kpi-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:16px 0 22px;}.kpi{background:#F7F6F2;border:1px solid #E5E0D5;padding:10px 12px;border-radius:6px;}.kpi .num{font-size:20px;font-weight:700;color:#C23B22;font-variant-numeric:tabular-nums;}.kpi .lbl{font-size:12px;color:#5A574F;}h2{font-size:15px;color:#1A1A18;border-left:3px solid #C23B22;padding-left:10px;margin:20px 0 10px;}.item{padding:10px 0;border-bottom:1px dashed #E5E0D5;}.item:last-child{border-bottom:none;}.item-head{display:flex;flex-wrap:wrap;align-items:baseline;gap:8px;font-size:13.5px;}.idx{font-family:monospace;color:#C23B22;font-weight:700;font-size:12px;}.meta{font-size:12px;color:#6E6A61;margin-left:auto;}.body{margin:6px 0 4px;font-size:13px;color:#2E2C28;}.tag{display:inline-block;background:#FCECE8;color:#C23B22;font-size:11px;padding:1px 6px;border-radius:3px;font-weight:600;}.url{margin:4px 0 0;font-size:11.5px;color:#5A574F;word-break:break-all;}.url a{color:#8F2A18;text-decoration:underline;}.empty{font-size:13px;color:#6E6A61;font-style:italic;}footer{margin-top:22px;padding-top:12px;border-top:1px solid #E2DDD2;font-size:11.5px;color:#6E6A61;}@media print{body{background:#fff;padding:0;}.sheet{border:none;border-top:4px solid #C23B22;padding:0;max-width:none;}}</style></head><body><main class="sheet"><header><p class="kicker">WISDOMCAMPUS · 批注本个人工作台档案</p><h1>个人工作台档案总览（${esc(school)}）</h1><p class="sub">备份协议：${esc(String(b.schema || BACKUP_SCHEMA_VERSION))} ｜ 生成时间：${esc(exportedAt)} ｜ 本地 PII 自动脱敏</p></header><section class="kpi-grid">${kpis.map(k => `<div class="kpi"><div class="num">${k.value}<span style="font-size:12px;font-weight:400;margin-left:2px;">${k.unit}</span></div><div class="lbl">${k.label}</div></div>`).join('')}</section><section><h2>重点收藏校规与批注（${bms.length} / ${c.bookmarks || 0} 条）</h2>${bmHtml}</section><section><h2>本机历史问答归档（${arch.length} / ${c.archive || 0} 条）</h2>${archHtml}</section><footer>说明：本档案由本地浏览器离线生成，已自动脱敏手机号/身份证号/学号等敏感字段并剔除失效或 D 级来源，所有校规请以高校最新官网公示为准。</footer></main></body></html>`;
}

export function summarizeWorkspaceBackupDiff(bundle, currentBundle = null) {
  const parsed = parseWorkspaceBackupBundle(bundle);
  if (!parsed.ok) return { ok: false, error: parsed.error, rows: [], totalIncoming: 0, totalCurrent: 0 };
  const cur = currentBundle && typeof currentBundle === 'object' && currentBundle.counts ? currentBundle : buildWorkspaceBackupBundle();
  const incC = parsed.counts || {};
  const curC = cur.counts || {};
  const defs = [
    { key: 'bookmarks', label: '收藏校规与批注', unit: '条' },
    { key: 'profiles', label: '决策引擎档案', unit: '项' },
    { key: 'timetable', label: '智能课表课程', unit: '门' },
    { key: 'archive', label: '本机历史回答', unit: '条' },
    { key: 'toolHistory', label: 'AI 工具历史', unit: '条' },
    { key: 'policyCalendar', label: '政策日历打卡', unit: '项' },
    { key: 'roadmapProgress', label: '四年路线图打卡', unit: '项' }
  ];
  const rows = defs.map(d => {
    const incoming = Number(incC[d.key]) || 0;
    const current = Number(curC[d.key]) || 0;
    return { ...d, incoming, current, delta: incoming - current };
  });
  return {
    ok: true,
    error: '',
    schema: parsed.bundle.schema,
    exportedAt: parsed.bundle.exportedAt,
    school: parsed.bundle.data?.prefs?.school || '',
    themePref: parsed.bundle.data?.prefs?.themePref || 'system',
    rows,
    totalIncoming: rows.reduce((s, r) => s + r.incoming, 0),
    totalCurrent: rows.reduce((s, r) => s + r.current, 0)
  };
}

function escMdCell(text) {
  return maskSensitiveInput(String(text || ''))
    .replace(/<[^>]*>/g, '')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n+/g, ' ')
    .trim();
}

export function verifyWorkspaceBackupIntegrity(rawJson) {
  const rawStr = typeof rawJson === 'string' ? rawJson : JSON.stringify(rawJson ?? null);
  const warnings = [];
  let parsedObj;
  try {
    parsedObj = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
  } catch {
    return { ok: false, schemaValid: false, warnings: ['非合法 JSON 文本'], stats: null };
  }
  if (!parsedObj || typeof parsedObj !== 'object' || Array.isArray(parsedObj)) {
    return { ok: false, schemaValid: false, warnings: ['顶层结构无效（预期对象）'], stats: null };
  }
  const schemaValid = parsedObj.schema === BACKUP_SCHEMA_VERSION;
  if (!schemaValid) warnings.push(`版本不匹配：${String(parsedObj.schema || '缺失')}（预期 ${BACKUP_SCHEMA_VERSION}）`);
  if (/"(?:__proto__|constructor|prototype)"\s*:/.test(rawStr)) {
    warnings.push('检测到可疑原型污染键名，导入时将自动剔除');
  }
  if (maskSensitiveInput(rawStr) !== rawStr) {
    warnings.push('原始备份含未脱敏个人隐私信息，导入/导出时将自动脱敏');
  }
  const d = parsedObj.data && typeof parsedObj.data === 'object' && !Array.isArray(parsedObj.data) ? parsedObj.data : {};
  let strippedInactiveSources = 0;
  if (Array.isArray(d.archive)) {
    if (d.archive.length > MAX_ARRAY_LEN) warnings.push(`问答归档超过上限 ${MAX_ARRAY_LEN} 条，将自动截断`);
    for (const a of d.archive) {
      const list = Array.isArray(a?.evidence) ? a.evidence : (Array.isArray(a?.sources) ? a.sources : []);
      for (const s of list) {
        if (!isValidEvidenceRow(s)) strippedInactiveSources += 1;
      }
    }
  }
  if (strippedInactiveSources > 0) {
    warnings.push(`归档证据链包含 ${strippedInactiveSources} 条 D 级或已废止来源，将自动过滤`);
  }
  const normalized = parseWorkspaceBackupBundle(parsedObj);
  return {
    ok: normalized.ok,
    schemaValid,
    warnings,
    stats: normalized.ok ? { ...normalized.counts, strippedInactiveSources } : null
  };
}

export function formatWorkspaceBackupMarkdown(bundle) {
  const parsed = parseWorkspaceBackupBundle(bundle);
  const b = parsed.ok ? parsed.bundle : buildWorkspaceBackupBundle();
  const c = b.counts || {};
  const school = escMdCell(b.data?.prefs?.school || '未绑定高校');
  const exportedAt = String(b.exportedAt || '').slice(0, 19).replace('T', ' ');
  const lines = [
    '# 智识校园 · 个人工作台档案快照（Markdown 便携版）',
    '',
    `- **当前高校**：${school}`,
    `- **数据结构版本**：\`${b.schema}\``,
    `- **导出时间**：${exportedAt}`,
    `- **资产统计**：书签 ${c.bookmarks || 0} ｜ 课表 ${c.timetable || 0} ｜ 问答归档 ${c.archive || 0} ｜ 决策档案 ${c.profiles || 0}`,
    ''
  ];
  const bookmarks = b.data?.bookmarks || [];
  if (bookmarks.length) {
    lines.push('## 已收藏政策条文（本地脱敏）', '', '| # | 条目标题 | 个人批注 |', '| --- | --- | --- |');
    bookmarks.slice(0, 50).forEach((bm, idx) => {
      lines.push(`| ${idx + 1} | ${escMdCell(bm.title || bm.id)} | ${escMdCell(bm.note || '—')} |`);
    });
    lines.push('');
  }
  const courses = b.data?.timetable?.courses || [];
  if (courses.length) {
    lines.push('## 课表课程清单', '', '| 课程 | 教室 | 教师 | 备注 |', '| --- | --- | --- | --- |');
    courses.slice(0, 50).forEach((cs) => {
      lines.push(`| ${escMdCell(cs.name)} | ${escMdCell(cs.room || '—')} | ${escMdCell(cs.teacher || '—')} | ${escMdCell(cs.note || '—')} |`);
    });
    lines.push('');
  }
  const archive = b.data?.archive || [];
  if (archive.length) {
    lines.push('## 问答归档摘要（已过滤 D 级/废止来源）', '');
    archive.slice(0, 30).forEach((a, idx) => {
      const list = Array.isArray(a.evidence) ? a.evidence : (Array.isArray(a.sources) ? a.sources : []);
      const urls = list.filter(isValidEvidenceRow).map(s => sanitizeSafeUrl(s?.source_url || s?.url)).filter(Boolean);
      lines.push(`${idx + 1}. **${escMdCell(a.q || a.id)}**${urls.length ? ` — 官网依据：${urls.join(' 、 ')}` : ''}`);
    });
    lines.push('');
  }
  return lines.join('\n');
}
