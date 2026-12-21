import { coordsForCity } from '../data/city-coords.js';

export function extractSearchKeywords(text = '', maxTerms = 2) {
  return String(text || '')
    .replace(/[^\u4e00-\u9fa5a-z0-9]+/gi, ' ')
    .split(/\s+/)
    .filter(w => w.length >= 2)
    .slice(0, maxTerms);
}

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

export function countSchoolsByTopic(rows) {
  const byNo = new Map();
  for (const r of rows || []) {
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
    if (!r.school) continue;
    let item = bySchool.get(r.school);
    if (!item) {
      item = { school: r.school, city: r.city || '', total: 0, aCount: 0, bCount: 0, cCount: 0, dCount: 0, linkCount: 0, crossCount: 0, freshCount: 0, latestRow: null };
      bySchool.set(r.school, item);
    }
    item.total += 1;
    if (r.effectiveGrade === 'A') item.aCount += 1;
    else if (r.effectiveGrade === 'B') item.bCount += 1;
    else if (r.effectiveGrade === 'C') item.cCount += 1;
    else item.dCount += 1;
    if (r.source_url && String(r.source_url).startsWith('http') && !r.sourceIsBareHomepage) item.linkCount += 1;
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
    catTotals.set(r.category, (catTotals.get(r.category) || 0) + 1);
    const yr = String(r.source_date || '').slice(0, 4);
    if (/^\d{4}$/.test(yr)) {
      totalDated += 1;
      const key = `${r.category}\u0000${yr}`;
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
  if (coreKw.length >= 2) {
    for (const no of coveredNos) {
      const title = String(seeds[no - 1]?.title || '').toLowerCase();
      if (title.includes(qStr.toLowerCase()) || title.includes(coreKw)) { matchedTopicNo = no; break; }
    }
  }
  if (matchedTopicNo) {
    return {
      topicTitle: getTitleByNo(matchedTopicNo),
      targetRows: all.filter(r => r.question_no === matchedTopicNo && r.school),
      coverageNote: ''
    };
  }
  const strictTerms = (coreKw.length >= 2 ? coreKw : qStr.toLowerCase())
    .replace(/[^\u4e00-\u9fa5a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const isPowerQuery = /断电|熄灯|限电/.test(qStr);
  const bySchool = new Map();
  (all || []).forEach(r => {
    if (!r.school) return;
    const hay = `${r.title || ''} ${r.answer || ''}`.toLowerCase();
    if (isPowerQuery) {
      if (!/断电|熄灯|限电|大功率|违禁电器/.test(hay)) return;
    } else if (!(strictTerms.every(tk => hay.includes(tk)) || (coreKw.length >= 2 && hay.includes(coreKw)))) {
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

export function buildSingleSchoolTimelineNodes(schoolRows = []) {
  return schoolRows.map((r, idx) => ({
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
}

export function buildTimelineYearNodes(topicRows = []) {
  const byYear = new Map();
  topicRows.forEach(r => {
    const y = String(r.source_date).slice(0, 4);
    if (!byYear.has(y)) byYear.set(y, []);
    byYear.get(y).push(r);
  });
  const years = Array.from(byYear.keys()).sort();
  const nodes = years.map((y, idx) => {
    const list = byYear.get(y).sort((a, b) => String(b.source_date).localeCompare(String(a.source_date)));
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
  return { years, nodes };
}

export function computeClauseSentenceDiff(oldText = '', newText = '') {
  const splitSentences = (raw) => String(raw || '')
    .split(/(?<=[。！？；\n])/)
    .map(s => s.replace(/[\s]+/g, ' ').replace(/^[。！？；\s]+|[。！？；\s]+$/g, '').trim())
    .filter(s => s.length >= 6);
  const oldList = splitSentences(oldText);
  const newList = splitSentences(newText);
  if (!oldList.length && !newList.length) {
    return { added: [], removed: [], unchanged: [], changeRate: 0 };
  }
  const oldSet = new Set(oldList);
  const newSet = new Set(newList);
  const added = newList.filter(s => !oldSet.has(s));
  const removed = oldList.filter(s => !newSet.has(s));
  const unchanged = newList.filter(s => oldSet.has(s));
  const totalUnique = new Set([...oldList, ...newList]).size || 1;
  const changeRate = Math.min(100, Math.round(((added.length + removed.length) / totalUnique) * 100));
  return { added, removed, unchanged, changeRate };
}
