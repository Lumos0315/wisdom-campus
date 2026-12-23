import { coordsForCity } from '../data/city-coords.js';

export function extractSearchKeywords(text = '', maxTerms = 2) {
  return String(text || '')
    .replace(/[^\u4e00-\u9fa5a-z0-9]+/gi, ' ')
    .split(/\s+/)
    .filter(w => w.length >= 2)
    .slice(0, maxTerms);
}

function canonicalUrlKey(url) {
  try {
    const u = new URL(url);
    return `${u.hostname.toLowerCase()}${u.pathname.toLowerCase().replace(/\/+$/, '')}${u.search}`;
  } catch {
    return String(url || '').toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  }
}

export function verifyCrossSources(row, peerRows = []) {
  const urlMap = new Map();
  const labelSet = new Set();
  const targetSchool = String(row?.school || '').trim();
  const baseGrade = String(row?.grade || 'B').toUpperCase();
  const addUrl = (raw) => {
    const clean = String(raw || '').trim().replace(/[.,;:!?。，；！？/]+$/, '');
    if (!/^https?:\/\//i.test(clean)) return;
    const key = canonicalUrlKey(clean);
    if (!urlMap.has(key) || (clean.startsWith('https://') && !urlMap.get(key).startsWith('https://'))) {
      urlMap.set(key, clean);
    }
  };
  const collect = (r, checkSchool = false) => {
    if (!r) return;
    if (checkSchool && r.superseded_by) return;
    if (checkSchool && String(r.effectiveGrade || r.grade || '').toUpperCase() === 'D') return;
    if (checkSchool && targetSchool && r.school && String(r.school).trim() !== targetSchool) return;
    if (r.source_url) {
      String(r.source_url).split(/[\s;；,，]+/).forEach(addUrl);
    }
    const bodyUrls = String(r.answer || '').match(/https?:\/\/[^\s)）\]】"'，。,；;]+/g) || [];
    bodyUrls.forEach(addUrl);
    if (r.source_type) {
      String(r.source_type).split(/[；;、]/).map(s => s.trim()).filter(s => s.length >= 2).forEach(s => labelSet.add(s));
    }
  };
  collect(row, false);
  if (baseGrade !== 'D') (peerRows || []).forEach(r => collect(r, true));
  const uniqueSources = Math.max(urlMap.size, labelSet.size);
  const upgraded = baseGrade !== 'D' && uniqueSources >= 3;
  const effectiveGrade = upgraded ? 'A' : (['A', 'B', 'C', 'D'].includes(baseGrade) ? baseGrade : 'B');
  return {
    uniqueSources: Math.max(1, uniqueSources),
    urls: Array.from(urlMap.values()),
    sourceLabels: Array.from(labelSet),
    upgraded,
    baseGrade,
    effectiveGrade,
    badgeText: upgraded ? `${uniqueSources} 个独立来源交叉验证 · 升 A 级` : (uniqueSources === 2 ? '2 个来源相互印证' : '单一来源实录')
  };
}

export function countSchoolsByTopic(rows) {
  const byNo = new Map();
  for (const r of rows || []) {
    if (!r || r.superseded_by || String(r.effectiveGrade || r.grade || '').toUpperCase() === 'D') continue;
    const no = Number(r.question_no);
    if (!no || !r.school) continue;
    if (!byNo.has(no)) byNo.set(no, new Set());
    byNo.get(no).add(r.school);
  }
  const counts = new Map();
  byNo.forEach((set, no) => counts.set(no, set.size));
  return counts;
}

export function computeSchoolCompleteness(rows) {
  if (!Array.isArray(rows) || !rows.length) return [];
  const bySchool = new Map();
  for (const r of rows) {
    if (!r || !r.school || r.superseded_by) continue;
    let item = bySchool.get(r.school);
    if (!item) {
      item = { school: r.school, city: r.city || '', total: 0, aCount: 0, bCount: 0, cCount: 0, dCount: 0, linkCount: 0, crossCount: 0, freshCount: 0, latestRow: null };
      bySchool.set(r.school, item);
    }
    item.total += 1;
    const g = String(r.effectiveGrade || r.grade || '').toUpperCase();
    if (g === 'A') item.aCount += 1;
    else if (g === 'B') item.bCount += 1;
    else if (g === 'C') item.cCount += 1;
    else item.dCount += 1;
    if (/^https?:\/\//i.test(String(r.source_url || '').trim()) && !r.sourceIsBareHomepage) item.linkCount += 1;
    if (r.cross?.uniqueSources >= 3) item.crossCount += 1;
    if (r.trafficLight?.color === 'green') item.freshCount += 1;
    if (!item.latestRow || String(r.source_date || '') > String(item.latestRow.source_date || '')) item.latestRow = r;
  }
  const list = Array.from(bySchool.values());
  const maxRaw = Math.max(1, ...list.map(s => s.aCount * 3 + s.bCount * 2));
  return list.map(s => {
    const linkRatio = s.total ? s.linkCount / s.total : 0;
    const score = Math.min(100, Math.round(((s.aCount * 3 + s.bCount * 2) / maxRaw) * 72 + linkRatio * 28));
    return { ...s, direct: s.linkCount, linkRatio: Math.round(linkRatio * 100), score, coords: coordsForCity(s.city, s.school) };
  }).sort((a, b) => b.score - a.score || b.total - a.total);
}

export function buildYearCategoryHeatmap(rows, sessionHeatMap = {}) {
  const years = ['2019', '2020', '2021', '2022', '2023', '2024', '2025', '2026'];
  const catTotals = new Map();
  const cellCounts = new Map();
  let totalDated = 0;
  for (const r of rows || []) {
    if (!r || r.superseded_by) continue;
    const cat = String(r.category || '').trim() || '未分类';
    catTotals.set(cat, (catTotals.get(cat) || 0) + 1);
    const yr = String(r.source_date || '').slice(0, 4);
    if (/^\d{4}$/.test(yr)) {
      totalDated += 1;
      const key = `${cat}\u0000${yr}`;
      cellCounts.set(key, (cellCounts.get(key) || 0) + 1);
    }
  }
  const categories = Array.from(catTotals.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8).map(x => x[0]);
  const data = [];
  let maxVal = 1;
  categories.forEach((cat, yIdx) => {
    years.forEach((yr, xIdx) => {
      const cnt = (cellCounts.get(`${cat}\u0000${yr}`) || 0) + (yr === '2026' ? Number(sessionHeatMap[cat] || 0) : 0);
      if (cnt > maxVal) maxVal = cnt;
      data.push([xIdx, yIdx, cnt]);
    });
  });
  return { years, categories, data, maxVal, totalDated };
}

const CONFLICT_STOP_RE = /(能不能|可不可以|怎么办|怎么|怎样|如何|什么|时间|规定|政策|流程|要求|条件|吗|呢)/g;

export function matchConflictRowsByQuery(all, qStr, seeds = [], getTitleByNo = (n) => `第 ${n} 问`, totalTopics = '全部') {
  const coreKw = String(qStr || '').replace(CONFLICT_STOP_RE, '').trim().toLowerCase();
  const coveredNos = new Set((all || []).map(r => r.question_no));
  let matchedTopicNo = null;
  const qStrLow = String(qStr || '').trim().toLowerCase();
  if (coreKw.length >= 2) {
    for (const no of coveredNos) {
      const title = String(seeds[no - 1]?.title || '').toLowerCase();
      if ((qStrLow.length >= 2 && title.includes(qStrLow)) || title.includes(coreKw)) { matchedTopicNo = no; break; }
    }
  }
  const isValidActive = (r) => r && !r.superseded_by && String(r.effectiveGrade || r.grade || '').toUpperCase() !== 'D';
  if (matchedTopicNo) {
    return {
      topicTitle: getTitleByNo(matchedTopicNo),
      targetRows: all.filter(r => r.question_no === matchedTopicNo && r.school && isValidActive(r)),
      coverageNote: ''
    };
  }
  const strictTerms = (coreKw.length >= 2 ? coreKw : qStrLow)
    .replace(/[^\u4e00-\u9fa5a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const isPowerQuery = /断电|熄灯|限电/.test(qStr);
  const bySchool = new Map();
  (all || []).forEach(r => {
    if (!r.school || !isValidActive(r)) return;
    const hay = `${r.title || ''} ${r.answer || ''}`.toLowerCase();
    if (isPowerQuery) {
      if (!/断电|熄灯|限电|大功率|违禁电器/.test(hay)) return;
    } else if (!((strictTerms.length > 0 && strictTerms.every(tk => hay.includes(tk))) || (coreKw.length >= 2 && hay.includes(coreKw)))) {
      return;
    }
    if (!bySchool.has(r.school)) bySchool.set(r.school, r);
  });
  const targetRows = Array.from(bySchool.values());
  let coverageNote = '';
  if (isPowerQuery) {
    coverageNote = `已按正文实词精准匹配直接提及「断电/熄灯/限电」的 ${targetRows.length} 所高校（已严格排除「换宿舍」等跑题条目）。上方可一键切换 130+ 校高覆盖真实对比议题。`;
  } else if (!targetRows.length) {
    coverageNote = `当前已入库的 ${totalTopics || '全部'} 个多校议题中未检索到直接包含「${qStr}」的高校条款，可切换上方高覆盖对比议题。`;
  }
  return { topicTitle: qStr, targetRows, coverageNote };
}

const safeTimelineHttpUrl = (u) => {
  const s = String(u || '').trim();
  return /^https?:\/\//i.test(s) ? s : '';
};

export function buildSingleSchoolTimelineNodes(schoolRows = []) {
  return (Array.isArray(schoolRows) ? schoolRows : []).filter(Boolean).map((r, idx, arr) => ({
    version: `v${r.version || 1}`,
    date: r.source_date || String(r.verified_at || '').slice(0, 10) || '未注发布日',
    year: r.source_date ? String(r.source_date).slice(0, 4) : '实录',
    school: r.school,
    city: r.city || '',
    grade: r.effectiveGrade,
    countInYear: 1,
    fullAnswer: r.answer,
    sourceType: r.source_type || '高校官方实录',
    sourceUrl: safeTimelineHttpUrl(r.source_url),
    caveat: r.caveat || '',
    isCurrent: !r.superseded_by && idx === arr.length - 1,
    diffNote: r.superseded_by ? '历史版本（数据库 superseded_by 标记已替代）' : '数据库当前生效实录版本'
  }));
}

export function buildTimelineYearNodes(topicRows = []) {
  const byYear = new Map();
  (Array.isArray(topicRows) ? topicRows : []).forEach(r => {
    if (!r || r.superseded_by || String(r.effectiveGrade || r.grade || '').toUpperCase() === 'D') return;
    const y = String(r?.source_date || '').slice(0, 4);
    if (!/^\d{4}$/.test(y)) return;
    if (!byYear.has(y)) byYear.set(y, []);
    byYear.get(y).push(r);
  });
  const years = Array.from(byYear.keys()).sort();
  const nodes = years.map((y, idx) => {
    const list = byYear.get(y).sort((a, b) => String(b.source_date).localeCompare(String(a.source_date)));
    const rep = list.find(x => safeTimelineHttpUrl(x.source_url) && (x.effectiveGrade === 'A' || x.effectiveGrade === 'B')) || list[0];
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
      sourceUrl: safeTimelineHttpUrl(rep.source_url),
      caveat: rep.caveat || '',
      isCurrent: idx === years.length - 1,
      diffNote: `${y} 年数据库实录 ${list.length} 所高校官方公告（代表校：${rep.school}）`
    };
  });
  return { years, nodes };
}

const NUMERIC_DIM_RULES = [
  { key: 'gpa', label: '绩点', re: /(?:平均学分绩点|绩点|GPA)[^\d]{0,10}(\d(?:\.\d{1,2})?)/i, unit: '' },
  { key: 'power', label: '功率上限', re: /(\d+(?:\.\d+)?)\s*(?:W|瓦|千瓦|kW)/i, normalize: (m) => (/千瓦|kw/i.test(m[0]) ? Number(m[1]) * 1000 : Number(m[1])), unit: 'W' },
  { key: 'pct', label: '比例/查重率', re: /(\d{1,2}(?:\.\d+)?)\s*%/, unit: '%' },
  { key: 'credits', label: '学分门槛', re: /(\d{1,2}(?:\.\d)?)\s*学分/, unit: '学分' },
  { key: 'score', label: '分数线', re: /(\d{2,3})\s*分/, unit: '分' },
  { key: 'money', label: '金额/奖助标准', re: /(\d{3,6}(?:\.\d{1,2})?)\s*元/, unit: '元' },
  { key: 'fail_limit', label: '挂科红线', re: /(?:挂科|不及格)[^\d]{0,6}(\d{1,2})\s*门/, unit: '门' },
  { key: 'days', label: '办理/申诉时限', re: /(\d{1,2})\s*(?:个工作日|工作日|日内|天内)/, unit: '天' },
  { key: 'clock', label: '时间节点', re: /([01]?\d|2[0-4])[:：]([0-5]\d)/, isTime: true }
];

export function extractNumericPolicyDeltas(oldText = '', newText = '') {
  const o = String(oldText || '');
  const n = String(newText || '');
  const deltas = [];
  for (const r of NUMERIC_DIM_RULES) {
    const om = o.match(r.re);
    const nm = n.match(r.re);
    if (!om || !nm) continue;
    if (r.isTime) {
      const bStr = `${om[1].padStart(2, '0')}:${om[2]}`;
      const aStr = `${nm[1].padStart(2, '0')}:${nm[2]}`;
      if (bStr !== aStr) deltas.push({ key: r.key, label: r.label, before: bStr, after: aStr, direction: 'changed', summary: `${r.label}：${bStr} → ${aStr}` });
      continue;
    }
    const bv = r.normalize ? r.normalize(om) : Number(om[1]);
    const av = r.normalize ? r.normalize(nm) : Number(nm[1]);
    if (!Number.isFinite(bv) || !Number.isFinite(av) || bv === av) continue;
    const dir = av > bv ? 'raised' : 'lowered';
    const dirZh = dir === 'raised' ? '上调' : '下调';
    deltas.push({ key: r.key, label: r.label, before: `${bv}${r.unit}`, after: `${av}${r.unit}`, direction: dir, summary: `${r.label}：${bv}${r.unit} → ${av}${r.unit}（${dirZh}）` });
  }
  return deltas;
}

const STRICT_STANCE_RE = /(?:严禁|禁止|不得|不开放|不允许|一票否决|限报|取消资格)/;
const RELAXED_STANCE_RE = /(?:零门槛|放宽|自由转|不限制转出|取消限制|允许.{0,6}(?:申请|报考|使用)|开放.{0,6}(?:报考|申请)|均可报考|自主选择专业)/;

export function detectPolicyStanceShift(oldText = '', newText = '') {
  const o = String(oldText || '');
  const n = String(newText || '');
  if (!o.trim() || !n.trim()) return [];
  const oldStrict = STRICT_STANCE_RE.test(o);
  const newStrict = STRICT_STANCE_RE.test(n);
  const oldRelaxed = RELAXED_STANCE_RE.test(o);
  const newRelaxed = RELAXED_STANCE_RE.test(n);
  const shifts = [];
  if (oldStrict && !newStrict && newRelaxed) {
    shifts.push({ direction: 'relaxed', label: '口径放宽', summary: '定性口径由严格限制/禁止转为允许或放宽' });
  } else if (oldRelaxed && !newRelaxed && newStrict) {
    shifts.push({ direction: 'tightened', label: '口径收紧', summary: '定性口径由允许/放宽转为严格限制或禁止' });
  }
  return shifts;
}

export function computeClauseSentenceDiff(oldText = '', newText = '') {
  const splitSentences = (raw) => String(raw || '')
    .split(/(?<=[。！？；\n])/)
    .map(s => s.replace(/[\s]+/g, ' ').replace(/^[。！？；\s]+|[。！？；\s]+$/g, '').trim())
    .filter(s => s.length >= 6);
  const oldList = splitSentences(oldText);
  const newList = splitSentences(newText);
  const numericDeltas = extractNumericPolicyDeltas(oldText, newText);
  const stanceShifts = detectPolicyStanceShift(oldText, newText);
  if (!oldList.length && !newList.length) {
    return { added: [], removed: [], unchanged: [], changeRate: 0, numericDeltas, stanceShifts };
  }
  const oldSet = new Set(oldList);
  const newSet = new Set(newList);
  const added = newList.filter(s => !oldSet.has(s));
  const removed = oldList.filter(s => !newSet.has(s));
  const unchanged = newList.filter(s => oldSet.has(s));
  const totalUnique = new Set([...oldList, ...newList]).size || 1;
  const changeRate = Math.min(100, Math.round(((added.length + removed.length) / totalUnique) * 100));
  return { added, removed, unchanged, changeRate, numericDeltas, stanceShifts };
}
