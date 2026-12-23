import { copyTextWithToast, openConfirmDialog, openSheetDialog, renderEmptyState, showToast } from '../components/feedback.js';
import { renderCourseCardHtml, renderDialogFooterHtml, renderFormFieldHtml, renderPageHeaderHtml } from '../components/page-ui.js';
import { appState, bus, esc } from '../lib/bus.js';
import { downloadBlobFile, readLS, removeLS, sanitizeFilename, writeLS } from '../lib/format-utils.js';
import { iconSvg } from '../lib/icons.js';
import { tryNativePrintHtml } from '../lib/native-bridge.js';
import { maskSensitiveInput } from '../lib/text-signals.js';
const TT_PERSIST_KEY = 'wc-v8-tt-persist';
const TT_DATA_KEY = 'wc-v8-tt-courses';
let memoryTimetable = [];
export function parseWeeksText(text, total = 20) {
  const raw = String(text || '').trim();
  if (!raw) return Array.from({ length: total }, (_, i) => i + 1);
  let parity = null;
  let body = raw.replace(/\s/g, '');
  if (/单周/.test(body)) { parity = 'odd'; body = body.replace(/单周/g, ''); }
  else if (/双周/.test(body)) { parity = 'even'; body = body.replace(/双周/g, ''); }
  body = body.replace(/第|周/g, '').replace(/[（）()]/g, '').replace(/[^\d,\-，、;；]/g, '');
  const set = new Set();
  for (const part of body.split(/[,，、;；]/).filter(Boolean)) {
    const m = part.match(/^(\d+)-(\d+)$/);
    if (m) {
      let a = Number(m[1]);
      let b = Number(m[2]);
      if (a > b) [a, b] = [b, a];
      const lo = Math.max(1, a);
      const hi = Math.min(total, b);
      for (let w = lo; w <= hi; w += 1) set.add(w);
    } else if (/^\d+$/.test(part)) { set.add(Number(part)); }
  }
  let list = [...set].filter(w => w >= 1 && w <= total).sort((a, b) => a - b);
  if (!list.length) list = Array.from({ length: total }, (_, i) => i + 1);
  if (parity === 'odd') list = list.filter(w => w % 2 === 1);
  if (parity === 'even') list = list.filter(w => w % 2 === 0);
  return list;
}
export function formatWeeks(weeks) {
  const arr = [...new Set((Array.isArray(weeks) ? weeks : []).map(Number).filter(w => w > 0))].sort((a, b) => a - b);
  if (!arr.length) return '周次待定';
  if (arr.length >= 3 && arr.every((w, i) => i === 0 || w - arr[i - 1] === 2)) {
    return `${arr[0]}-${arr[arr.length - 1]} ${arr[0] % 2 === 1 ? '单周' : '双周'}`;
  }
  const parts = [];
  let start = arr[0];
  let prev = arr[0];
  for (let i = 1; i <= arr.length; i += 1) {
    const cur = arr[i];
    if (i === arr.length || cur !== prev + 1) {
      parts.push(start === prev ? String(start) : `${start}-${prev}`);
      if (i === arr.length) break;
      start = cur;
    }
    prev = cur;
  }
  return `${parts.join(',')} 周`;
}
export function normalizeCourse(raw) {
  const fallbackText = raw?.parity === 'odd' ? '1-20单周' : raw?.parity === 'even' ? '1-20双周' : '1-20';
  const validWeeks = Array.isArray(raw?.weeks) ? raw.weeks.map(Number).filter(w => Number.isInteger(w) && w >= 1 && w <= 30) : [];
  const weeks = validWeeks.length ? validWeeks : parseWeeksText(raw?.weeksText || fallbackText);
  return {
    id: String(raw?.id || 'c-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)),
    name: String(raw?.name || '未命名课程').trim(),
    day: Math.min(7, Math.max(1, Math.round(Number(raw?.day) || 1))),
    slot: String(raw?.slot || '待定').trim(),
    room: String(raw?.room || '教室待定').trim(),
    weeks
  };
}
export function normalizeAiDay(v) {
  if (typeof v === 'number' && v >= 1 && v <= 7) return Math.round(v);
  const s = String(v || '').trim();
  const zh = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 };
  const hit = s.match(/[一二三四五六日天]/);
  if (hit) return zh[hit[0]];
  const n = Number(s.replace(/[^\d]/g, ''));
  return n >= 1 && n <= 7 ? n : 1;
}
export function filterCoursesByWeek(courses = [], activeWeek = 'all') {
  const list = Array.isArray(courses) ? courses : [];
  if (activeWeek === 'all' || activeWeek === '' || activeWeek == null) return list;
  const wk = Number(activeWeek);
  return Number.isFinite(wk) ? list.filter(c => Array.isArray(c?.weeks) && c.weeks.includes(wk)) : list;
}
export function buildAiCourseDrafts(parsed) {
  const courseList = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.courses) ? parsed.courses : []);
  return courseList.map(c => ({
    name: maskSensitiveInput(String(c?.name || '').trim()),
    day: normalizeAiDay(c?.day),
    slot: String(c?.slot || '').trim() || '待定',
    room: maskSensitiveInput(String(c?.room || '').trim() || '教室待定'),
    weeksText: String(c?.weeks || c?.weeksText || '').trim(),
    note: maskSensitiveInput(String(c?.note || '').trim())
  })).filter(c => c.name);
}
function extractBalancedCourseJson(str) {
  const out = [];
  for (let i = 0; i < str.length; i += 1) {
    const open = str[i];
    if (open !== '{' && open !== '[') continue;
    const close = open === '{' ? '}' : ']';
    let depth = 0;
    let inStr = false;
    let escape = false;
    for (let j = i; j < str.length; j += 1) {
      const ch = str[j];
      if (inStr) {
        if (escape) { escape = false; continue; }
        if (ch === '\\') { escape = true; continue; }
        if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') { inStr = true; continue; }
      if (ch === open) depth += 1;
      else if (ch === close) {
        depth -= 1;
        if (depth === 0) {
          out.push(str.slice(i, j + 1));
          i = j;
          break;
        }
      }
    }
  }
  return out;
}
export function parseAiCourseJson(content) {
  const raw = String(content || '').trim();
  const attempts = [];
  const fenceRe = /```(?:json)?\s*([\s\S]*?)```/gi;
  let fm;
  while ((fm = fenceRe.exec(raw)) !== null) {
    if (fm[1]?.trim()) attempts.push(fm[1].trim());
  }
  const stripped = raw.replace(/```json|```/gi, '').trim();
  if (stripped) attempts.push(stripped, ...extractBalancedCourseJson(stripped));
  for (const candidate of attempts) {
    try {
      const parsed = JSON.parse(candidate);
      if (Array.isArray(parsed) || (parsed && typeof parsed === 'object' && Array.isArray(parsed.courses))) return parsed;
    } catch {}
  }
  throw new Error('AI 没有返回可解析的课表结构');
}
const PERIOD_FALLBACK = {
  1: [8 * 60, 8 * 60 + 45],
  2: [8 * 60 + 55, 9 * 60 + 40],
  3: [10 * 60, 10 * 60 + 45],
  4: [10 * 60 + 55, 11 * 60 + 40],
  5: [14 * 60, 14 * 60 + 45],
  6: [14 * 60 + 55, 15 * 60 + 40],
  7: [16 * 60, 16 * 60 + 45],
  8: [16 * 60 + 55, 17 * 60 + 40],
  9: [19 * 60, 19 * 60 + 45],
  10: [19 * 60 + 55, 20 * 60 + 40],
  11: [20 * 60 + 50, 21 * 60 + 35],
  12: [21 * 60 + 45, 22 * 60 + 30]
};
export function parseTimeRangeMinutes(slot) {
  const s = String(slot || '').trim().replace(/：/g, ':').replace(/[–—−~～至到]/g, '-');
  const m = s.match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/);
  if (m) {
    const sh = Number(m[1]); const sm = Number(m[2]);
    const eh = Number(m[3]); const em = Number(m[4]);
    if (sh >= 0 && sh <= 23 && eh >= 0 && eh <= 23 && sm >= 0 && sm <= 59 && em >= 0 && em <= 59) {
      const startMin = sh * 60 + sm;
      const endMin = eh * 60 + em;
      if (endMin > startMin) return { startMin, endMin };
    }
    return null;
  }
  const pm = s.match(/第?\s*(\d{1,2})\s*-\s*(\d{1,2})\s*节/);
  if (pm) {
    const p1 = PERIOD_FALLBACK[Number(pm[1])];
    const p2 = PERIOD_FALLBACK[Number(pm[2])];
    if (p1 && p2 && p2[1] > p1[0]) return { startMin: p1[0], endMin: p2[1] };
  }
  const sp = s.match(/第?\s*(\d{1,2})\s*节/);
  if (sp) {
    const p = PERIOD_FALLBACK[Number(sp[1])];
    if (p) return { startMin: p[0], endMin: p[1] };
  }
  return null;
}
export function detectTimetableConflicts(courses = []) {
  const list = Array.isArray(courses) ? courses : [];
  const conflictIds = new Set();
  const pairs = [];
  const reasonsById = new Map();
  const pushReason = (id, text) => {
    const key = String(id);
    if (!reasonsById.has(key)) reasonsById.set(key, []);
    reasonsById.get(key).push(text);
  };
  for (let i = 0; i < list.length; i += 1) {
    const a = list[i];
    const rangeA = parseTimeRangeMinutes(a?.slot);
    if (!rangeA) continue;
    const weeksA = new Set(Array.isArray(a?.weeks) ? a.weeks.map(Number) : []);
    for (let j = i + 1; j < list.length; j += 1) {
      const b = list[j];
      if (Number(a?.day) !== Number(b?.day)) continue;
      const rangeB = parseTimeRangeMinutes(b?.slot);
      if (!rangeB) continue;
      if (!(rangeA.startMin < rangeB.endMin && rangeB.startMin < rangeA.endMin)) continue;
      const weeksB = Array.isArray(b?.weeks) ? b.weeks.map(Number) : [];
      const overlapWeeks = weeksB.filter(w => weeksA.has(w)).sort((x, y) => x - y);
      if (!overlapWeeks.length) continue;
      conflictIds.add(String(a.id));
      conflictIds.add(String(b.id));
      pairs.push({ a, b, day: Number(a.day), overlapWeeks });
      pushReason(a.id, `与「${b.name}」在 ${formatWeeks(overlapWeeks)} 重叠`);
      pushReason(b.id, `与「${a.name}」在 ${formatWeeks(overlapWeeks)} 重叠`);
    }
  }
  return { conflictIds, pairs, reasonsById };
}
export function pickNextTodayCourse(courses = [], now = new Date()) {
  const ref = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  const todayDay = ((ref.getDay() + 6) % 7) + 1;
  const nowMin = ref.getHours() * 60 + ref.getMinutes();
  const todayList = (Array.isArray(courses) ? courses : []).filter(c => Number(c?.day) === todayDay);
  if (!todayList.length) return { status: 'none', course: null, day: todayDay };
  const timed = todayList
    .map(c => ({ course: c, range: parseTimeRangeMinutes(c.slot) }))
    .filter(x => x.range)
    .sort((x, y) => x.range.startMin - y.range.startMin);
  if (!timed.length) return { status: 'pending', course: todayList[0], day: todayDay };
  const ongoing = timed.find(x => x.range.startMin <= nowMin && nowMin < x.range.endMin);
  if (ongoing) return { status: 'ongoing', course: ongoing.course, remainingMin: ongoing.range.endMin - nowMin, day: todayDay };
  const upcoming = timed.find(x => x.range.startMin > nowMin);
  if (upcoming) return { status: 'upcoming', course: upcoming.course, inMin: upcoming.range.startMin - nowMin, day: todayDay };
  return { status: 'done', course: timed[timed.length - 1].course, day: todayDay };
}
function pad2(n) { return String(n).padStart(2, '0'); }
function escapeIcsText(val = '') {
  return String(val || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
}
function defaultMondayIso(ref = new Date()) {
  const d = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
  const offset = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - offset);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
function formatIcsLocalStamp(dateObj, hour, minute) {
  return `${dateObj.getFullYear()}${pad2(dateObj.getMonth() + 1)}${pad2(dateObj.getDate())}T${pad2(hour)}${pad2(minute)}00`;
}
export function buildTimetableIcs(courses = [], { semesterStart = '', school = '' } = {}) {
  const list = Array.isArray(courses) ? courses : [];
  let startDate = null;
  const sm = String(semesterStart || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (sm) {
    const y = Number(sm[1]); const m = Number(sm[2]); const d = Number(sm[3]);
    const cand = new Date(y, m - 1, d);
    if (cand.getFullYear() === y && cand.getMonth() === m - 1 && cand.getDate() === d) {
      const mondayShift = (cand.getDay() + 6) % 7;
      if (mondayShift) cand.setDate(cand.getDate() - mondayShift);
      startDate = cand;
    }
  }
  if (!startDate) {
    const def = defaultMondayIso().split('-').map(Number);
    startDate = new Date(def[0], def[1] - 1, def[2]);
  }
  const now = new Date();
  const dtStamp = `${now.getUTCFullYear()}${pad2(now.getUTCMonth() + 1)}${pad2(now.getUTCDate())}T${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}${pad2(now.getUTCSeconds())}Z`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//WisdomCampus//SmartTimetable//ZH',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(maskSensitiveInput(school ? `${school}课表` : '智识校园课表'))}`,
    'X-WR-TIMEZONE:Asia/Shanghai',
    'BEGIN:VTIMEZONE',
    'TZID:Asia/Shanghai',
    'BEGIN:STANDARD',
    'DTSTART:19700101T000000',
    'TZOFFSETFROM:+0800',
    'TZOFFSETTO:+0800',
    'TZNAME:CST',
    'END:STANDARD',
    'END:VTIMEZONE'
  ];
  let eventCount = 0;
  for (let idx = 0; idx < list.length; idx += 1) {
    const c = list[idx];
    const range = parseTimeRangeMinutes(c?.slot);
    if (!range) continue;
    const dayOffset = Math.max(1, Math.min(7, Number(c?.day) || 1)) - 1;
    const weeks = [...new Set((Array.isArray(c?.weeks) ? c.weeks : []).map(Number).filter(w => w >= 1 && w <= 30))].sort((a, b) => a - b);
    const sh = Math.floor(range.startMin / 60); const smin = range.startMin % 60;
    const eh = Math.floor(range.endMin / 60); const emin = range.endMin % 60;
    const weeksLabel = formatWeeks(weeks);
    for (const wk of weeks) {
      const evDate = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
      evDate.setDate(evDate.getDate() + (wk - 1) * 7 + dayOffset);
      const safeCid = String(c.id || 'course').replace(/[^a-zA-Z0-9_-]/g, '') || 'course';
      const uid = `wc-${idx}-${safeCid}-w${wk}-d${dayOffset + 1}@wisdomcampus`;
      const safeName = maskSensitiveInput(c.name || '未命名课程');
      const safeRoom = maskSensitiveInput(c.room || '教室待定');
      const safeSchool = maskSensitiveInput(school || '');
      lines.push(
        'BEGIN:VEVENT',
        `UID:${uid}`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART;TZID=Asia/Shanghai:${formatIcsLocalStamp(evDate, sh, smin)}`,
        `DTEND;TZID=Asia/Shanghai:${formatIcsLocalStamp(evDate, eh, emin)}`,
        `SUMMARY:${escapeIcsText(safeName)}`,
        `LOCATION:${escapeIcsText(safeRoom)}`,
        `DESCRIPTION:${escapeIcsText(`${safeSchool ? `${safeSchool} · ` : ''}第 ${wk} 周（${weeksLabel}）· 教室：${safeRoom}`)}`,
        'BEGIN:VALARM',
        'TRIGGER:-PT15M',
        'ACTION:DISPLAY',
        `DESCRIPTION:${escapeIcsText(`上课提醒：${safeName}（${safeRoom}）`)}`,
        'END:VALARM',
        'END:VEVENT'
      );
      eventCount += 1;
    }
  }
  lines.push('END:VCALENDAR');
  return { content: `${lines.join('\r\n')}\r\n`, eventCount };
}
export function formatTimetableMarkdown(courses = [], { activeWeek = 'all', school = '' } = {}) {
  const dayNames = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  const filtered = filterCoursesByWeek(Array.isArray(courses) ? courses : [], activeWeek);
  const safeSchool = maskSensitiveInput(school || '');
  const weekLabel = activeWeek === 'all' || activeWeek === '' || activeWeek == null ? '全部周' : `第 ${activeWeek} 周`;
  if (!filtered.length) return `# ${safeSchool ? `${safeSchool} · ` : ''}智能课表（${weekLabel}）\n\n当前暂无排课。`;
  const conflicts = detectTimetableConflicts(filtered);
  const lines = [
    `# ${safeSchool ? `${safeSchool} · ` : ''}智能课表（${weekLabel}）`,
    `> 共 ${filtered.length} 门课程${conflicts.pairs.length ? ` ｜ 检测到 ${conflicts.pairs.length} 处时间冲突` : ' ｜ 无时间冲突'} · 教室与备注已自动脱敏`,
    ''
  ];
  if (conflicts.pairs.length) {
    lines.push('## 时间冲突预警', '');
    conflicts.pairs.forEach(p => {
      lines.push(`- **${dayNames[p.day - 1] || '周内'}**：「${maskSensitiveInput(p.a.name)}」（${p.a.slot}）与「${maskSensitiveInput(p.b.name)}」（${p.b.slot}）在 ${formatWeeks(p.overlapWeeks)} 重叠`);
    });
    lines.push('');
  }
  dayNames.forEach((dName, idx) => {
    const dayNum = idx + 1;
    const cols = filtered.filter(c => Number(c?.day) === dayNum).sort((a, b) => {
      const ra = parseTimeRangeMinutes(a?.slot)?.startMin ?? 9999;
      const rb = parseTimeRangeMinutes(b?.slot)?.startMin ?? 9999;
      return ra - rb;
    });
    if (!cols.length) return;
    lines.push(`## ${dName}`, '');
    cols.forEach(c => {
      const flag = conflicts.conflictIds.has(String(c.id)) ? ' [冲突]' : '';
      lines.push(`- **${c.slot || '待定'}** · ${maskSensitiveInput(c.name || '未命名课程')}${flag} ｜ ${maskSensitiveInput(c.room || '教室待定')}（${formatWeeks(c.weeks)}）`);
    });
    lines.push('');
  });
  return lines.join('\n').trim();
}
export function summarizeTimetableLoad(courses = [], activeWeek = 'all') {
  const dayNames = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  const filtered = filterCoursesByWeek(Array.isArray(courses) ? courses : [], activeWeek);
  const conflicts = detectTimetableConflicts(filtered);
  const dayCounts = new Map();
  let weeklyMinutes = 0;
  for (const c of filtered) {
    if (!c) continue;
    const d = Math.min(7, Math.max(1, Math.round(Number(c.day) || 1)));
    dayCounts.set(d, (dayCounts.get(d) || 0) + 1);
    const range = parseTimeRangeMinutes(c.slot);
    if (range && range.endMin > range.startMin) weeklyMinutes += (range.endMin - range.startMin);
  }
  let busiestDay = '';
  let maxDayCount = 0;
  for (const [d, cnt] of dayCounts.entries()) {
    if (cnt > maxDayCount) { maxDayCount = cnt; busiestDay = dayNames[d - 1] || ''; }
  }
  return {
    courseCount: filtered.length,
    activeDays: dayCounts.size,
    weeklyMinutes,
    weeklyHours: Number((weeklyMinutes / 60).toFixed(1)),
    busiestDay,
    conflictCount: conflicts.pairs.length
  };
}
function escapeTtCsvCell(val) {
  let s = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function formatTimetableCsv(courses = [], { activeWeek = 'all', school = '' } = {}) {
  const dayNames = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  const filtered = filterCoursesByWeek(Array.isArray(courses) ? courses : [], activeWeek);
  const conflicts = detectTimetableConflicts(filtered);
  const header = ['星期', '上课时间', '课程名称', '教室', '周次', '是否冲突', '学校'];
  const rows = [header.map(escapeTtCsvCell).join(',')];
  const sorted = [...filtered].sort((a, b) => {
    const da = Math.round(Number(a?.day) || 1);
    const db = Math.round(Number(b?.day) || 1);
    if (da !== db) return da - db;
    return (parseTimeRangeMinutes(a?.slot)?.startMin ?? 9999) - (parseTimeRangeMinutes(b?.slot)?.startMin ?? 9999);
  });
  const safeSchool = maskSensitiveInput(school || '');
  for (const c of sorted) {
    if (!c) continue;
    const dIdx = Math.min(7, Math.max(1, Math.round(Number(c.day) || 1))) - 1;
    const isConf = conflicts.conflictIds.has(String(c.id)) ? '冲突' : '正常';
    rows.push([
      dayNames[dIdx] || '周一',
      c.slot || '待定',
      maskSensitiveInput(c.name || '未命名课程'),
      maskSensitiveInput(c.room || '教室待定'),
      formatWeeks(c.weeks),
      isConf,
      safeSchool
    ].map(escapeTtCsvCell).join(','));
  }
  return `\uFEFF${rows.join('\r\n')}\r\n`;
}
export function formatTimetablePrintHtml(courses = [], { activeWeek = 'all', school = '' } = {}) {
  const dayNames = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  const filtered = filterCoursesByWeek(Array.isArray(courses) ? courses : [], activeWeek);
  const safeSchool = maskSensitiveInput(school || '');
  const weekLabel = activeWeek === 'all' || activeWeek === '' || activeWeek == null ? '全部周' : `第 ${activeWeek} 周`;
  const load = summarizeTimetableLoad(courses, activeWeek);
  const conflicts = detectTimetableConflicts(filtered);
  const titleText = `${safeSchool ? `${safeSchool} · ` : ''}智能课表（${weekLabel}）`;
  const colsHtml = dayNames.map((dName, idx) => {
    const dayNum = idx + 1;
    const dayCourses = filtered.filter(c => Number(c?.day) === dayNum).sort((a, b) => {
      const ra = parseTimeRangeMinutes(a?.slot)?.startMin ?? 9999;
      const rb = parseTimeRangeMinutes(b?.slot)?.startMin ?? 9999;
      return ra - rb;
    });
    const cards = dayCourses.length
      ? dayCourses.map(c => {
          const isConf = conflicts.conflictIds.has(String(c.id));
          return `<div class="tt-p-card${isConf ? ' is-conflict' : ''}"><div class="tt-p-slot">${esc(c.slot || '待定')}${isConf ? ' · 冲突' : ''}</div><div class="tt-p-name">${esc(maskSensitiveInput(c.name || '未命名课程'))}</div><div class="tt-p-meta">${esc(maskSensitiveInput(c.room || '教室待定'))} · ${esc(formatWeeks(c.weeks))}</div></div>`;
        }).join('')
      : '<div class="tt-p-empty">无排课</div>';
    return `<section class="tt-p-col"><h3>${dName}</h3>${cards}</section>`;
  }).join('');
  const conflictHtml = conflicts.pairs.length
    ? `<div class="tt-p-warn"><strong>时间冲突预警（${conflicts.pairs.length} 处）：</strong>${conflicts.pairs.slice(0, 4).map(p => `${dayNames[p.day - 1] || ''}「${esc(maskSensitiveInput(p.a.name))}」与「${esc(maskSensitiveInput(p.b.name))}」(${esc(formatWeeks(p.overlapWeeks))})`).join('；')}</div>`
    : '';
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${esc(titleText)}</title><style>@page{size:A4 landscape;margin:12mm;}body{margin:0;padding:24px;background:#F7F6F2;color:#1A1A18;font-family:"Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif;}header{border-bottom:2px solid #C23B22;padding-bottom:10px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:flex-end;gap:12px;}h1{margin:0;font-size:20px;color:#1A1A18;}.meta{font-size:12px;color:#6B6A63;}.tt-p-warn{background:#FFF4F1;border:1px solid #C23B22;color:#8F2715;padding:8px 12px;border-radius:6px;font-size:12px;margin-bottom:12px;}.tt-p-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px;}.tt-p-col{background:#FFFFFF;border:1px solid #E2E0D8;border-radius:8px;padding:8px;min-height:220px;}.tt-p-col h3{margin:0 0 8px;padding-bottom:6px;border-bottom:1px solid #ECEAE3;font-size:13px;color:#1A1A18;}.tt-p-card{background:#FAF9F5;border:1px solid #E2E0D8;border-left:3px solid #1A1A18;border-radius:5px;padding:6px 7px;margin-bottom:6px;break-inside:avoid;}.tt-p-card.is-conflict{border-left-color:#C23B22;background:#FFF4F1;}.tt-p-slot{font-size:11px;font-weight:600;color:#C23B22;}.tt-p-name{font-size:12px;font-weight:600;margin:2px 0;color:#1A1A18;}.tt-p-meta{font-size:11px;color:#57554E;}.tt-p-empty{font-size:11px;color:#8C8A82;padding:8px 0;}footer{margin-top:14px;font-size:11px;color:#6B6A63;display:flex;justify-content:space-between;}@media print{body{padding:0;background:#FFFFFF;}}</style></head><body><header><div><h1>${esc(titleText)}</h1><div class="meta">共 ${load.courseCount} 门课程 · 分布 ${load.activeDays} 天 · 约 ${load.weeklyHours} 小时${load.busiestDay ? `（${esc(load.busiestDay)}最满）` : ''}</div></div><div class="meta">WisdomCampus 智识校园 · 批注本打印版（已本地脱敏）</div></header>${conflictHtml}<main class="tt-p-grid">${colsHtml}</main><footer><span>打印日期：${new Date().toISOString().slice(0, 10)}</span><span>仅本机生成，未上传任何个人课表数据</span></footer></body></html>`;
}
function drawScaledJpeg(src, w, h, maxDim) {
  const sw = Number(w) || 0;
  const sh = Number(h) || 0;
  if (sw <= 0 || sh <= 0) throw new Error('图片尺寸无效');
  const scale = Math.min(1, maxDim / Math.max(sw, sh));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(sw * scale));
  canvas.height = Math.max(1, Math.round(sh * scale));
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 上下文初始化失败');
    ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.86);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
async function readCompressedImageDataUrl(file, maxDim = 1600) {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    try { return drawScaledJpeg(bitmap, bitmap.width, bitmap.height, maxDim); }
    finally { try { bitmap.close(); } catch {} }
  }
  const objUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = objUrl;
    });
    return drawScaledJpeg(img, img.naturalWidth, img.naturalHeight, maxDim);
  } finally { URL.revokeObjectURL(objUrl); }
}
export function renderTimetablePage(host) {
  let activeWeek = 'all';
  let persist = Boolean(readLS(TT_PERSIST_KEY, false));
  if (persist && !memoryTimetable.length) {
    const saved = readLS(TT_DATA_KEY, []);
    memoryTimetable = Array.isArray(saved) ? saved.map(normalizeCourse) : [];
  }
  const SAMPLE = [
    { id: 'c1', day: 1, slot: '08:00–09:40', name: '高等数学 (上)', room: '致远楼 204', weeks: parseWeeksText('1-16') },
    { id: 'c2', day: 1, slot: '14:00–15:40', name: '数据结构与算法', room: '信息楼 308', weeks: parseWeeksText('1-16') },
    { id: 'c3', day: 2, slot: '10:00–11:40', name: '大学英语听说', room: '外语楼 105', weeks: parseWeeksText('1-16单周') },
    { id: 'c4', day: 3, slot: '08:00–09:40', name: '线性代数', room: '致远楼 110', weeks: parseWeeksText('1-16') },
    { id: 'c5', day: 4, slot: '14:00–15:40', name: '计算机网络实验', room: '实验中心 B402', weeks: parseWeeksText('1-16双周') },
    { id: 'c6', day: 5, slot: '10:00–11:40', name: '人工智能导论', room: '逸夫楼 501', weeks: parseWeeksText('1-16') },
    { id: 'c7', day: 6, slot: '09:00–11:40', name: '创新创业实践（集中周）', room: '创客空间', weeks: parseWeeksText('3-4') }
  ];
  const DAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  const todayIdx = ((new Date().getDay() + 6) % 7) + 1;
  const syncStorage = () => {
    writeLS(TT_PERSIST_KEY, persist);
    if (persist) writeLS(TT_DATA_KEY, memoryTimetable);
    else removeLS(TT_DATA_KEY);
    bus.emit('profiles:change', { source: 'timetable' });
  };
  host.innerHTML = `
    <div class="wc-page page-enter page-shell-pad"><div class="wc-container stack-md">${renderPageHeaderHtml({
      kicker: '隐私优先 · 默认仅内存运行',
      title: '智能课表',
      headingId: 'timetableHeading',
      subtitleHtml: '<p class="body-6 muted mt-xs">支持任意周次、自动时间冲突检测、导入手机日历 (.ics)、JSON 备份恢复及截图粘贴识别；勾选暂存后才写入本机。</p>',
      actionsHtml: `<button type="button" class="btn ghost sm" id="ttSampleBtn">载入示例课表</button> <button type="button" class="btn ghost sm" id="ttPolicyCalBtn">${iconSvg('bell', 'sm')} 学年政策日历</button> <button type="button" class="btn ghost sm" id="ttBackupBtn">${iconSvg('file-text', 'sm')} 备份/恢复</button> <button type="button" class="btn ghost sm" id="ttExportIcsBtn">${iconSvg('calendar', 'sm')} 导出日历 .ics</button> <button type="button" class="btn ghost sm" id="ttClearBtn" hidden>清空课表</button> <button type="button" class="btn ghost sm" id="ttImportBtn">${iconSvg('sparkles', 'sm')} 截图导入</button> <button type="button" class="btn primary sm" id="ttAddBtn">${iconSvg('plus', 'sm')} 添加课程</button>`
    })}<div class="wc-card row-between"><div class="row-wrap">
            <label class="caption-3 text-primary" for="ttWeekSelect"><strong>查看周次</strong></label> <select id="ttWeekSelect" class="field" style="width:auto;min-height:36px;padding:4px 12px;"><option value="all">全部周</option>
              ${Array.from({ length: 20 }, (_, i) => i + 1).map(w => `<option value="${w}">第 ${w} 周</option>`).join('')}
            </select><span class="caption-5" id="ttLoadSummary">选中具体周次后，仅展示该周有排课的课程</span> </div><label class="row-sm caption-3" style="cursor:pointer;"><input type="checkbox" id="ttPersistChk" ${persist ? 'checked' : ''}> 保存在本机浏览器（取消立即清除）
          </label> </div><div id="ttConflictBanner"></div><div id="ttNextSlot"></div><div id="ttGridSlot"></div></div></div>
  `;
  const renderGrid = () => {
    const clearBtn = host.querySelector('#ttClearBtn');
    if (clearBtn) clearBtn.hidden = !memoryTimetable.length;
    const shown = filterCoursesByWeek(memoryTimetable, activeWeek);
    const conflicts = detectTimetableConflicts(shown);
    const conflictBanner = host.querySelector('#ttConflictBanner');
    if (conflictBanner) {
      if (conflicts.pairs.length) {
        const preview = conflicts.pairs.slice(0, 3).map(p => `<li><strong>${DAYS[p.day - 1]}</strong>：「${esc(p.a.name)}」(${esc(p.a.slot)}) 与「${esc(p.b.name)}」(${esc(p.b.slot)}) 在 ${esc(formatWeeks(p.overlapWeeks))} 时间重叠</li>`).join('');
        conflictBanner.innerHTML = `<div class="tt-conflict-banner stack-xs" role="alert"><div class="row-between"><strong class="caption-3 text-accent">${iconSvg('warning', 'sm')} 检测到 ${conflicts.pairs.length} 处课程时间冲突</strong><span class="caption-5">点击红色描边卡片即可调整时间或周次</span></div><ul class="tt-conflict-list caption-4">${preview}</ul></div>`;
      } else {
        conflictBanner.innerHTML = '';
      }
    }
    const loadMeta = summarizeTimetableLoad(memoryTimetable, activeWeek);
    const loadHintEl = host.querySelector('#ttLoadSummary');
    if (loadHintEl) {
      loadHintEl.textContent = loadMeta.courseCount
        ? `当前视图 ${loadMeta.courseCount} 门课 · 分布 ${loadMeta.activeDays} 天 · 约 ${loadMeta.weeklyHours} 小时${loadMeta.busiestDay ? `（${loadMeta.busiestDay}最满）` : ''}`
        : '选中具体周次后，仅展示该周有排课的课程';
    }
    const nextState = pickNextTodayCourse(shown, new Date());
    const nextSlot = host.querySelector('#ttNextSlot');
    if (nextSlot) {
      if (nextState.status === 'ongoing') {
        const c = nextState.course;
        nextSlot.innerHTML = `<div class="surface-paper row-between tt-status-card is-ongoing"><span class="caption-3 text-accent">${iconSvg('clock', 'sm')} 正在上课 · 距下课约 ${nextState.remainingMin} 分钟</span> <strong class="title-3">${esc(c.name)} · ${esc(c.slot)} · ${esc(c.room)}</strong></div>`;
      } else if (nextState.status === 'upcoming') {
        const c = nextState.course;
        const waitText = nextState.inMin >= 60 ? `${Math.floor(nextState.inMin / 60)} 小时 ${nextState.inMin % 60} 分钟后` : `${nextState.inMin} 分钟后`;
        nextSlot.innerHTML = `<div class="surface-paper row-between tt-status-card"><span class="caption-3 text-accent">${iconSvg('clock', 'sm')} 下一节 · ${waitText}开始（${DAYS[todayIdx - 1]}）</span> <strong class="title-3">${esc(c.name)} · ${esc(c.slot)} · ${esc(c.room)}</strong></div>`;
      } else if (nextState.status === 'done') {
        nextSlot.innerHTML = `<div class="surface-paper row-between tt-status-card"><span class="caption-3 text-primary">${iconSvg('check-circle', 'sm')} 今日课程已全部结束</span> <span class="caption-4 muted">最后一节：${esc(nextState.course.name)}（${esc(nextState.course.slot)}）</span></div>`;
      } else if (nextState.status === 'pending') {
        const c = nextState.course;
        nextSlot.innerHTML = `<div class="surface-paper row-between tt-status-card"><span class="caption-3 text-accent">${iconSvg('clock', 'sm')} 今日课程 · ${DAYS[todayIdx - 1]}</span> <strong class="title-3">${esc(c.name)} · ${esc(c.slot)} · ${esc(c.room)}</strong></div>`;
      } else if (shown.length) {
        nextSlot.innerHTML = `<div class="surface-paper row-between tt-status-card"><span class="caption-3 muted">${iconSvg('calendar', 'sm')} ${DAYS[todayIdx - 1]}暂无排课</span> <span class="caption-4 muted">可提前核对明日课程或导出手机日历提醒</span></div>`;
      } else {
        nextSlot.innerHTML = '';
      }
    }
    const gridSlot = host.querySelector('#ttGridSlot');
    if (!shown.length) {
      gridSlot.innerHTML = renderEmptyState({
        icon: 'calendar',
        title: memoryTimetable.length ? `第 ${activeWeek} 周没有排课` : '课表还是空的',
        desc: memoryTimetable.length
          ? '切换回「全部周」或其他周次查看完整课表。'
          : '点击「截图导入」一键识别（支持直接粘贴截图），或先载入示例课表体验。',
        actionLabel: memoryTimetable.length ? '查看全部周' : '载入示例课表',
        actionId: 'ttEmptyActionBtn'
      });
      gridSlot.querySelector('#ttEmptyActionBtn')?.addEventListener('click', () => {
        if (memoryTimetable.length) {
          activeWeek = 'all';
          const sel = host.querySelector('#ttWeekSelect');
          if (sel) sel.value = 'all';
        } else { memoryTimetable = SAMPLE.map(normalizeCourse); syncStorage(); }
        renderGrid();
        const ttHead = host.querySelector('#timetableHeading');
        if (ttHead) {
          const top = Math.max(0, ttHead.getBoundingClientRect().top + window.scrollY - 108);
          try { window.scrollTo({ top, behavior: 'smooth' }); } catch { window.scrollTo(0, top); }
        }
      });
      return;
    }
    gridSlot.innerHTML = `
      <div class="tt-week-grid">
        ${DAYS.map((dName, i) => {
          const dayNum = i + 1;
          const cols = shown.filter(c => c.day === dayNum).sort((a, b) => {
            const ra = parseTimeRangeMinutes(a.slot)?.startMin ?? 9999;
            const rb = parseTimeRangeMinutes(b.slot)?.startMin ?? 9999;
            return ra - rb;
          });
          return `
            <div class="tt-day-col ${dayNum === todayIdx ? 'is-today' : ''}"><div class="row-between"><strong class="title-4">${dName}</strong>
                ${dayNum === todayIdx ? `<span class="caption-5 text-accent"><strong>今天</strong></span>` : ''}
              </div>
              ${cols.map(c => renderCourseCardHtml(c, {
                weeksText: formatWeeks(c.weeks),
                isConflict: conflicts.conflictIds.has(String(c.id)),
                conflictText: (conflicts.reasonsById.get(String(c.id)) || []).join('；')
              })).join('') || `<span class="caption-5" style="padding:8px 0;">无排课</span>`}
            </div>
          `;
        }).join('')}
      </div>
    `;
    gridSlot.querySelectorAll('[data-tt-del]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const cid = btn.getAttribute('data-tt-del');
        const removed = memoryTimetable.find(x => String(x.id) === cid);
        memoryTimetable = memoryTimetable.filter(x => String(x.id) !== cid);
        syncStorage();
        renderGrid();
        if (removed) showToast(`已删除「${removed.name}」`, 'info', 2200);
      });
    });
    gridSlot.querySelectorAll('[data-tt-edit]').forEach(cardEl => {
      const openEdit = (e) => {
        if (e?.target?.closest?.('[data-tt-del]')) return;
        const course = memoryTimetable.find(x => String(x.id) === cardEl.getAttribute('data-tt-edit'));
        if (course) openCourseDialog(course);
      };
      cardEl.addEventListener('click', openEdit);
      cardEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openEdit(e); }
      });
    });
  };
  const openCourseDialog = (course = null) => {
    const editing = Boolean(course);
    const dayVal = editing ? course.day : 1;
    const weeksVal = editing ? formatWeeks(course.weeks).replace(/\s*周$/, '') : '1-16';
    openSheetDialog({
      id: 'wcAddCourseDlg',
      title: editing ? '编辑课程' : '添加课程',
      bodyHtml: `
        <div class="stack-sm">
          ${renderFormFieldHtml({ id: 'cName', value: editing ? course.name : '', placeholder: '课程名称（如：概率论与数理统计）' })}
          <div class="two-col-split">
            ${renderFormFieldHtml({ id: 'cDay', type: 'select', value: dayVal, options: DAYS.map((d, i) => ({ value: i + 1, label: d })) })}
            ${renderFormFieldHtml({ id: 'cWeeks', value: weeksVal, placeholder: '周次：1-16 / 1-2,5-7 / 1-16单周' })}
          </div>
          <p class="caption-5">短课写 <code>3-4</code>；断续周写 <code>1-2,5-7</code>；单双周写 <code>1-16单周</code>。</p>
          ${renderFormFieldHtml({ id: 'cSlot', value: editing ? course.slot : '10:00–11:40', placeholder: '上课时间' })}
          ${renderFormFieldHtml({ id: 'cRoom', value: editing ? course.room : '', placeholder: '教学楼与教室（如：博学楼 302）' })}
        </div>
      `,
      footerHtml: renderDialogFooterHtml({ submitId: 'cSaveBtn', submitLabel: editing ? '保存修改' : '保存课程' }),
      onMount(dlg) {
        dlg.querySelector('#cSaveBtn').addEventListener('click', () => {
          const name = dlg.querySelector('#cName').value.trim();
          if (!name) { showToast('请填写课程名称', 'error'); return; }
          const weeksText = dlg.querySelector('#cWeeks').value.trim();
          const payload = {
            name: maskSensitiveInput(name),
            day: Number(dlg.querySelector('#cDay').value),
            slot: dlg.querySelector('#cSlot').value.trim() || '待定',
            room: maskSensitiveInput(dlg.querySelector('#cRoom').value.trim() || '教室待定'),
            weeks: parseWeeksText(weeksText)
          };
          if (editing) {
            const idx = memoryTimetable.findIndex(c => String(c.id) === String(course.id));
            if (idx >= 0) memoryTimetable[idx] = normalizeCourse({ ...course, ...payload, id: course.id });
            showToast(`已更新「${name}」`, 'success');
          } else {
            memoryTimetable.push(normalizeCourse({ ...payload, id: 'c-' + Date.now().toString(36) }));
            showToast(`已添加「${name}」`, 'success');
          }
          syncStorage();
          dlg.close();
          renderGrid();
        });
      }
    });
  };
  host.querySelector('#ttWeekSelect')?.addEventListener('change', (e) => { activeWeek = e.target.value === 'all' ? 'all' : Number(e.target.value); renderGrid(); });
  host.querySelector('#ttPersistChk').addEventListener('change', (e) => {
    persist = e.target.checked;
    syncStorage();
    showToast(persist ? '已开启本机暂存课表' : '已关闭并清除本机课表', 'info');
  });
  host.querySelector('#ttSampleBtn').addEventListener('click', () => {
    memoryTimetable = SAMPLE.map(normalizeCourse);
    syncStorage();
    showToast('已载入示例课表', 'success');
    renderGrid();
  });
  host.querySelector('#ttAddBtn').addEventListener('click', () => openCourseDialog());
  host.querySelector('#ttExportIcsBtn')?.addEventListener('click', () => {
    if (!memoryTimetable.length) { showToast('请先添加或载入课程再导出日历', 'info'); return; }
    const defMonday = defaultMondayIso();
    openSheetDialog({
      id: 'wcTtIcsDlg',
      title: '导出手机日历 (.ics)',
      bodyHtml: `<div class="stack-sm"><div class="community-notice-bar"><span>生成的 <code>.ics</code> 文件遵循 RFC 5545 标准，内含提前 15 分钟上课提醒，可直接导入苹果日历、Google 日历、华为/小米日历。</span></div>${renderFormFieldHtml({ id: 'ttSemesterStart', label: '本学期第 1 周周一日期', type: 'date', value: defMonday })}<div class="caption-4 muted" id="ttIcsPreviewMeta"></div></div>`,
      footerHtml: renderDialogFooterHtml({ submitId: 'ttIcsDlBtn', submitLabel: '下载 .ics 日历文件', submitIcon: 'download' }),
      onMount(dlg) {
        const dateEl = dlg.querySelector('#ttSemesterStart');
        const metaEl = dlg.querySelector('#ttIcsPreviewMeta');
        const updateMeta = () => {
          const { eventCount } = buildTimetableIcs(memoryTimetable, { semesterStart: dateEl.value || defMonday, school: appState.school || '' });
          if (metaEl) metaEl.textContent = `当前 ${memoryTimetable.length} 门课，将生成 ${eventCount} 条带提醒的日历日程（无法解析具体时间的“待定”课程会自动跳过）。`;
        };
        dateEl?.addEventListener('change', updateMeta);
        updateMeta();
        dlg.querySelector('#ttIcsDlBtn')?.addEventListener('click', () => {
          const { content, eventCount } = buildTimetableIcs(memoryTimetable, { semesterStart: dateEl.value || defMonday, school: appState.school || '' });
          if (!eventCount) { showToast('没有含具体上课时间的课程可导出', 'error'); return; }
          const fname = `${sanitizeFilename(maskSensitiveInput(appState.school || '智慧校园'), '校园')}-课表-${dateEl.value || defMonday}.ics`;
          downloadBlobFile(fname, content, 'text/calendar;charset=utf-8');
          dlg.close();
          showToast(`已导出 ${eventCount} 条日程至 ${fname}`, 'success', 4000);
        });
      }
    });
  });
  host.querySelector('#ttBackupBtn')?.addEventListener('click', () => {
    openSheetDialog({
      id: 'wcTtBackupDlg',
      title: '课表 JSON 备份与恢复',
      bodyHtml: `<div class="stack-sm"><p class="caption-4 muted">课表默认仅保存在本机内存或浏览器，建议换设备前导出 JSON 备份；所有读写均在本地完成，不上传服务器。</p><div class="row-wrap"><button type="button" class="btn primary sm" id="ttJsonExportBtn">${iconSvg('download', 'sm')} 导出 JSON (${memoryTimetable.length} 门)</button> <button type="button" class="btn ghost sm" id="ttPrintHtmlBtn">${iconSvg('file-text', 'sm')} 打印 A4 课表</button> <button type="button" class="btn ghost sm" id="ttCsvExportBtn">${iconSvg('table', 'sm')} 导出 Excel .csv</button> <button type="button" class="btn ghost sm" id="ttCopyMdBtn">${iconSvg('file-text', 'sm')} 复制课表 .md</button></div><div class="pt-sm border-t stack-xs"><label class="caption-3" for="ttJsonFileInput"><strong>从 JSON 备份恢复</strong></label><input type="file" id="ttJsonFileInput" accept=".json,application/json" class="field"><label class="row-sm caption-4"><input type="checkbox" id="ttJsonReplaceChk"> 覆盖当前全部课程（默认追加合并）</label><div id="ttJsonStatus" class="caption-4 muted"></div></div></div>`,
      footerHtml: renderDialogFooterHtml({ cancelLabel: '关闭' }),
      onMount(dlg) {
        dlg.querySelector('#ttJsonExportBtn')?.addEventListener('click', () => {
          if (!memoryTimetable.length) { showToast('课表为空，暂无内容可备份', 'info'); return; }
          const safeCourses = memoryTimetable.map(c => ({ ...c, name: maskSensitiveInput(c.name || ''), room: maskSensitiveInput(c.room || '') }));
          const payload = JSON.stringify({ version: 'v13', school: maskSensitiveInput(appState.school || ''), exportedAt: new Date().toISOString(), courses: safeCourses }, null, 2);
          const fname = `${sanitizeFilename(maskSensitiveInput(appState.school || '课表'), '课表')}-备份.json`;
          downloadBlobFile(fname, payload, 'application/json;charset=utf-8');
          showToast(`已下载备份 ${fname}`, 'success');
        });
        dlg.querySelector('#ttPrintHtmlBtn')?.addEventListener('click', async () => {
          if (!memoryTimetable.length) { showToast('课表为空，暂无内容可打印', 'info'); return; }
          const html = formatTimetablePrintHtml(memoryTimetable, { activeWeek, school: appState.school || '' });
          const fname = `${sanitizeFilename(maskSensitiveInput(appState.school || '课表'), '课表')}-A4课表.html`;
          if (await tryNativePrintHtml(html, fname)) { showToast('已调用原生打印预览', 'success'); return; }
          if (!dlg.isConnected) return;
          const blobUrl = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
          const win = window.open(blobUrl, '_blank', 'noopener,noreferrer');
          if (!win) {
            downloadBlobFile(fname, html, 'text/html;charset=utf-8');
            showToast(`浏览器拦截了弹窗，已改为下载 ${fname}`, 'info');
          } else {
            showToast('已打开 A4 批注本课表打印页（Ctrl+P 打印）', 'success');
          }
          setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
        });
        dlg.querySelector('#ttCsvExportBtn')?.addEventListener('click', () => {
          if (!memoryTimetable.length) { showToast('课表为空，暂无内容可导出', 'info'); return; }
          const csv = formatTimetableCsv(memoryTimetable, { activeWeek, school: appState.school || '' });
          const fname = `${sanitizeFilename(maskSensitiveInput(appState.school || '课表'), '课表')}-课表.csv`;
          downloadBlobFile(fname, csv, 'text/csv;charset=utf-8');
          showToast(`已导出 Excel 课表 ${fname}`, 'success');
        });
        dlg.querySelector('#ttCopyMdBtn')?.addEventListener('click', () => {
          if (!memoryTimetable.length) { showToast('课表为空，暂无内容可复制', 'info'); return; }
          const md = formatTimetableMarkdown(memoryTimetable, { activeWeek, school: appState.school || '' });
          copyTextWithToast(md, '已复制脱敏课表 Markdown（含冲突标注）', '复制失败，请手动选中复制', 'info');
        });
        const statusEl = dlg.querySelector('#ttJsonStatus');
        dlg.querySelector('#ttJsonFileInput')?.addEventListener('change', async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          try {
            const rawText = await file.text();
            if (!dlg.isConnected) return;
            const parsed = JSON.parse(rawText);
            const rawList = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.courses) ? parsed.courses : null);
            const list = Array.isArray(rawList) ? rawList.filter(raw => raw && typeof raw === 'object' && !Array.isArray(raw) && String(raw.name || '').trim()) : [];
            if (!list.length) throw new Error('JSON 中未找到有效 courses 课程对象');
            const replace = Boolean(dlg.querySelector('#ttJsonReplaceChk')?.checked);
            const usedIds = new Set(replace ? [] : memoryTimetable.map(c => String(c.id)));
            const normalized = list.slice(0, 300).map((raw, idx) => {
              const c = normalizeCourse({
                ...raw,
                name: maskSensitiveInput(String(raw.name).trim()),
                room: maskSensitiveInput(String(raw.room || '教室待定'))
              });
              if (usedIds.has(String(c.id))) c.id = `c-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 5)}`;
              usedIds.add(String(c.id));
              return c;
            });
            memoryTimetable = replace ? normalized : [...memoryTimetable, ...normalized];
            syncStorage();
            renderGrid();
            dlg.close();
            showToast(`已${replace ? '恢复' : '追加导入'} ${normalized.length} 门课程`, 'success');
          } catch (err) {
            if (statusEl) { statusEl.textContent = err?.message || 'JSON 文件格式不正确'; statusEl.className = 'caption-4 text-danger'; }
          }
        });
      }
    });
  });
  host.querySelector('#ttClearBtn')?.addEventListener('click', () => {
    if (!memoryTimetable.length) return;
    openConfirmDialog({
      id: 'wcTtClearDlg',
      title: '确认清空全部课程？',
      messageHtml: `将清空当前课表中的 <strong>${memoryTimetable.length}</strong> 门课程，<strong>清空后无法恢复</strong>。`,
      caveatHtml: '如已开启本机暂存，也会同步清除本机保存的课表数据。',
      confirmLabel: '确认清空',
      busyLabel: '清空中…',
      onConfirm() {
        memoryTimetable = [];
        syncStorage();
        showToast('已清空课表', 'info');
        renderGrid();
      }
    });
  });
  host.querySelector('#ttPolicyCalBtn')?.addEventListener('click', async () => {
    try {
      const { openPolicyCalendarDialog } = await import('../components/policy-calendar-modal.js');
      if (!host.isConnected) return;
      openPolicyCalendarDialog({ initialSchool: appState.school || '' });
    } catch { showToast('学年政策日历模块加载失败，请检查网络后重试', 'error'); }
  });
  host.querySelector('#ttImportBtn')?.addEventListener('click', () => {
    openSheetDialog({
      id: 'wcTtImportDlg',
      title: '从课表截图导入（AI 视觉识别）',
      bodyHtml: `
        <div class="stack-sm"><div class="community-notice-bar"><span>截图只用于本次识别，不会保存到服务器。支持选择图片文件，或直接在此弹窗按 <kbd>Ctrl+V</kbd> 粘贴截图。</span> </div><input type="file" id="ttShotInput" accept="image/*" class="field"><div id="ttShotPreview" style="display:none;border:1px solid var(--border);border-radius:var(--radius-sm);overflow:hidden;max-height:240px;">
            <img id="ttShotImg" style="width:100%;height:auto;display:block;" alt="课表截图预览"></div><div id="ttImportStatus" class="caption-4"></div><div id="ttImportDraft"></div></div>
      `,
      footerHtml: renderDialogFooterHtml({ cancelLabel: '关闭', submitId: 'ttRecognizeBtn', submitLabel: '开始识别', submitIcon: 'sparkles', submitDisabled: true }),
      onMount(dlg) {
        const fileEl = dlg.querySelector('#ttShotInput');
        const preview = dlg.querySelector('#ttShotPreview');
        const imgEl = dlg.querySelector('#ttShotImg');
        const statusEl = dlg.querySelector('#ttImportStatus');
        const draftEl = dlg.querySelector('#ttImportDraft');
        const recognizeBtn = dlg.querySelector('#ttRecognizeBtn');
        let dataUrl = '';
        let draft = [];
        let activeAc = null;
        dlg.addEventListener('close', () => { try { activeAc?.abort(); } catch {} activeAc = null; });
        const setStatus = (text, isError = false) => { statusEl.textContent = text || ''; statusEl.className = isError ? 'caption-4 text-danger' : 'caption-4'; };
        const loadShotFile = async (file, sourceLabel = '截图') => {
          if (!file) return;
          try {
            const nextDataUrl = await readCompressedImageDataUrl(file, 1600);
            if (!dlg.isConnected) return;
            dataUrl = nextDataUrl;
            imgEl.src = dataUrl;
            preview.style.display = 'block';
            recognizeBtn.disabled = false;
            draftEl.innerHTML = '';
            setStatus(`${sourceLabel}已就绪，点击「开始识别」。`);
          } catch { setStatus('图片读取失败，请换一张 JPG/PNG 截图。', true); }
        };
        fileEl.addEventListener('change', () => loadShotFile(fileEl.files?.[0], '截图'));
        dlg.addEventListener('paste', (e) => {
          const items = Array.from(e.clipboardData?.items || []);
          const imgItem = items.find(it => it.type && it.type.startsWith('image/'));
          if (!imgItem) return;
          const blob = imgItem.getAsFile();
          if (blob) { e.preventDefault(); loadShotFile(blob, '剪贴板截图'); }
        });

        recognizeBtn.addEventListener('click', async () => {
          if (!dataUrl) return;
          const proxy = window.WC_AI_PROXY_URL;
          if (!proxy) { setStatus('AI 识别通道未配置，请先配置 WC_AI_PROXY_URL。', true); return; }
          recognizeBtn.disabled = true;
          const originalText = recognizeBtn.textContent;
          recognizeBtn.textContent = '正在识别…';
          setStatus('正在识别截图，最长等待 45 秒…');
          try { activeAc?.abort(); } catch {}
          const ac = new AbortController();
          activeAc = ac;
          const timer = setTimeout(() => ac.abort(), 45000);
          try {
            const prompt = [
              '你是课表识别器。请只输出一个 JSON 对象，不要 markdown、不要解释。',
              '从截图中识别所有课程，格式：',
              '{"courses":[{"name":"","day":1,"slot":"08:00-09:40","room":"","weeks":"1-16","note":""}]}',
              '规则：',
              '1. day 用 1-7 表示周一到周日。',
              '2. slot 用 "HH:MM-HH:MM"；如果图中是节次，保留原文，如 "第1-2节"。',
              '3. weeks 必须写清周次，例如 "1-16"、"1-2,5-7"、"1-16单周"、"3-4"；图中没有周次就留空字符串。',
              '4. 同一门课一周内上多次，请拆成多条。',
              '5. 只识别图中真实存在的课程；不确定的字段留空，并在 note 说明。'
            ].join('\n');
            const resp = await fetch(proxy, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: ac.signal,
              body: JSON.stringify({
                model: 'glm-4v-flash',
                messages: [{
                  role: 'user',
                  content: [
                    { type: 'text', text: prompt },
                    { type: 'image_url', image_url: { url: dataUrl } }
                  ]
                }],
                temperature: 0.1,
                max_tokens: 1024
              })
            });
            const payload = await resp.json().catch(() => ({}));
            if (!dlg.isConnected || activeAc !== ac) return;
            if (!resp.ok) throw new Error(payload?.error || `识别服务返回 ${resp.status}`);
            const content = payload?.choices?.[0]?.message?.content;
            const parsed = parseAiCourseJson(content);
            draft = buildAiCourseDrafts(parsed);
            if (!draft.length) {
              setStatus('没有识别到课程。可以换一张更清晰的截图，或手动添加。', true);
              draftEl.innerHTML = '';
              return;
            }
            setStatus(`识别到 ${draft.length} 条课程，请核对周次后再导入。`);
            draftEl.innerHTML = `
              <div class="stack-xs"><div class="caption-3 text-primary"><strong>识别结果（可修改周次，取消勾选不导入）</strong></div><div class="stack-xs" style="max-height:280px;overflow:auto;padding-right:4px;">
                  ${draft.map((c, i) => `
                    <label class="surface-flat" style="display:grid;grid-template-columns:auto 1fr;gap:8px;align-items:start;"><input type="checkbox" data-tt-imp-check="${i}" checked style="margin-top:4px;"><div class="min-w-0 stack-xs"><strong class="title-4">${esc(c.name)}</strong>
                        <span class="caption-5">${esc(DAYS[c.day - 1])} · ${esc(c.slot)} · ${esc(c.room)}</span> <input class="field" data-tt-imp-weeks="${i}" value="${esc(c.weeksText)}" placeholder="周次：1-16 / 1-2,5-7 / 3-4">
                        ${c.note ? `<span class="caption-5">备注：${esc(c.note)}</span>` : ''}
                      </div></label>
                  `).join('')}
                </div><button type="button" class="btn primary sm" id="ttImportConfirmBtn">导入选中的课程</button> </div>
            `;
            draftEl.querySelector('#ttImportConfirmBtn')?.addEventListener('click', () => {
              const picked = [];
              draftEl.querySelectorAll('[data-tt-imp-check]').forEach(chk => {
                if (!chk.checked) return;
                const idx = Number(chk.getAttribute('data-tt-imp-check'));
                const c = draft[idx];
                if (!c) return;
                const weeksInput = draftEl.querySelector(`[data-tt-imp-weeks="${idx}"]`);
                picked.push(normalizeCourse({
                  name: maskSensitiveInput(c.name),
                  day: c.day,
                  slot: c.slot,
                  room: maskSensitiveInput(c.room),
                  weeks: parseWeeksText(weeksInput?.value || c.weeksText || '1-20')
                }));
              });
              if (!picked.length) { setStatus('至少勾选一门课程。', true); return; }
              memoryTimetable.push(...picked);
              syncStorage();
              dlg.close();
              renderGrid();
              showToast(`已导入 ${picked.length} 门课程，请按周次核对`, 'success', 5000);
            });
          } catch (err) {
            if (err?.name === 'AbortError') setStatus('识别超时（45 秒）。可以稍后重试，或先手动添加。', true);
            else setStatus(err?.message || '识别失败，请重试或手动添加。', true);
          } finally {
            clearTimeout(timer);
            recognizeBtn.disabled = false;
            recognizeBtn.textContent = originalText;
          }
        });
      }
    });
  });
  const offProfiles = bus.on('profiles:change', (ev) => {
    if (ev?.source === 'timetable' || !host.isConnected) return;
    persist = Boolean(readLS(TT_PERSIST_KEY, false));
    const chk = host.querySelector('#ttPersistChk');
    if (chk) chk.checked = persist;
    const saved = persist ? readLS(TT_DATA_KEY, []) : [];
    memoryTimetable = Array.isArray(saved) ? saved.map(normalizeCourse) : [];
    renderGrid();
  });
  renderGrid();
  return () => { offProfiles(); };
}
