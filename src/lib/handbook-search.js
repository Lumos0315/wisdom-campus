import { coordsForCity, matchRegionGroup } from '../data/city-coords.js';
import { detectSchools } from './school-mention.js';

const SEARCH_STOP_RE = /(能不能|可不可以|可以吗|怎么办|怎么样|怎么|怎样|如何|什么|请问|一下|应该|需要|会不会|哪些|可以|能否|什么时候|要什么|有什么|吗|呢|的|了|和|与|在|去|要|有没有)/g;
const GENERIC_ONLY = new Set(['学校', '大学', '学院', '宿舍', '寝室', '同学', '学生', '老师', '问题', '条件', '规定', '政策', '流程', '手续', '办法', '通知', '申请', '办理', '准备', '指南', '情况']);
const STANCE_PALETTE = ['#C23B22', '#1B6B46', '#9E5B08', '#2C5282', '#6D28D9'];
const STANCE_RULES = [
  { match: /断电|熄灯|限电/, rules: [[/23[:：]00|十一点(?!半)/, '23:00 断电/熄灯'], [/23[:：]30|十一点半/, '23:30 断电/熄灯'], [/24[:：]00|0[:：]00|不断电|通宵/, '24:00 或不断电']], fallback: '功率限流/违禁电器管控' },
  { match: /四六级/, rules: [[/大一.*不可|大二|限报|限制/, '大一限报 / 分批开放'], [/缺考.*停考|禁考|限制下次/, '缺考停考约束'], [/\d+\s*元|缴费|报名费/, '明确费用与网报口径']], fallback: '教务处统一网报' },
  { match: /转专业/, rules: [[/零门槛|转出无限制|不设门槛|均可申请/, '转出零门槛 / 放宽政策'], [/前\s*\d+%|绩点|GPA|排名/, '按绩点/排名筛选'], [/笔试|面试|考核/, '目标学院笔面试考核']], fallback: '按年度转专业通知执行' },
  { match: /缓考/, rules: [[/三甲|校医院|诊断证明|病历/, '须附校医院/三甲证明'], [/补考|下学期/, '随补考或下学期安排'], [/教务系统|线上|系统/, '教务系统线上申报']], fallback: '学院审批并报教务处' },
  { match: /夏令营/, rules: [[/前\s*\d+%|推免|排名/, '明确排名/推免资格线'], [/六级|英语|CET/, '明确外语/六级门槛'], [/材料|网报|系统/, '学院网报系统直申']], fallback: '按院系年度夏令营简章' },
  { match: /换宿舍/, rules: [[/线上|系统|门户|小程序/, '线上宿管/门户系统申请'], [/辅导员|学院|盖章|签字/, '须辅导员与学院书面签字'], [/空床位|宿管中心|公寓/, '由公寓中心统筹调配']], fallback: '按学校住宿管理规定办理' }
];
const normForExact = (s) => String(s || '').toLowerCase().replace(/[\s，。？！、；：""''（）()\/\\\-—·?？!！]/g, '');

export function currentSemesterStart(now = new Date()) {
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  if (m >= 8) return `${y}-09-01`;
  if (m >= 2) return `${y}-02-01`;
  return `${y - 1}-09-01`;
}

export function applyNaturalFilters(rows, filters = {}) {
  const semesterStart = currentSemesterStart();
  return (rows || []).filter(r => {
    if (!r || r.superseded_by) return false;
    if (filters.officialOnly && !r.sourceTrust?.official) return false;
    if (filters.hasLinkOnly && !/^https?:\/\//i.test(String(r.source_url || '').trim())) return false;
    if (filters.crossVerifiedOnly && !(r.cross && r.cross.uniqueSources >= 3)) return false;
    const g = String(r.effectiveGrade || r.grade || '').toUpperCase();
    if (filters.gradeABOnly && g !== 'A' && g !== 'B') return false;
    if (filters.semesterOnly) {
      const d = String(r.source_date || '').slice(0, 10);
      if (!d || d < semesterStart) return false;
    }
    return true;
  });
}

export function classifyStances(rows, topicTitle) {
  const points = [];
  const counts = new Map();
  const ruleGroup = STANCE_RULES.find(g => g.match.test(String(topicTitle || '')));
  const pickBucket = (row) => {
    const txt = String(row.answer || '');
    if (ruleGroup) {
      for (const [re, label] of ruleGroup.rules) { if (re.test(txt)) return label; }
      return ruleGroup.fallback;
    }
    if (row.effectiveGrade === 'A') return 'A 级官方渠道实录';
    if (row.effectiveGrade === 'B') return 'B 级多源整理实录';
    return 'C/D 级待复核条款';
  };
  const citySeen = new Map();
  (rows || []).forEach((row) => {
    if (!row || row.superseded_by || String(row.effectiveGrade || row.grade || '').toUpperCase() === 'D') return;
    const bucket = pickBucket(row);
    counts.set(bucket, (counts.get(bucket) || 0) + 1);
    const baseCoords = coordsForCity(row.city, row.school);
    const seenN = citySeen.get(row.city || row.school) || 0;
    citySeen.set(row.city || row.school, seenN + 1);
    const angle = seenN * 1.15;
    const radius = seenN === 0 ? 0 : Math.min(0.62, 0.14 + seenN * 0.042);
    const lng = Number((baseCoords[0] + Math.cos(angle) * radius).toFixed(4));
    const lat = Number((baseCoords[1] + Math.sin(angle) * radius * 0.72).toFixed(4));
    points.push({ school: row.school, city: row.city || '未知城市', coords: [lng, lat], bucket, row });
  });
  const categories = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name, count], idx) => ({ name, count, color: STANCE_PALETTE[idx % STANCE_PALETTE.length] }));
  return { categories, points };
}

export function scoreSearchPool(pool, rawQ, { school = '', topicNos = null, limit = 24, defaultSampleSchool = '湖南文理学院' } = {}) {
  if (!Array.isArray(pool) || !pool.length) return [];
  const cleanSchool = String(school || '').trim();
  const isAllowedRow = (r) => {
    if (!r || r.superseded_by) return false;
    if (String(r.effectiveGrade || r.grade || '').toUpperCase() === 'D') return false;
    if (cleanSchool && r.school && String(r.school).trim() !== cleanSchool) return false;
    return true;
  };
  const detected = detectSchools(rawQ);
  const q = ((detected.strippedText || rawQ).trim() || rawQ).toLowerCase();
  if (!q) return pool.filter(isAllowedRow).sort((a, b) => (b.trustScore || 0) - (a.trustScore || 0)).slice(0, limit);
  const cleanedQ = q.replace(SEARCH_STOP_RE, ' ').trim();
  const effectiveQ = cleanedQ.length >= 2 ? cleanedQ : q;
  const rawTokens = effectiveQ.replace(/[^\u4e00-\u9fa5a-z0-9]+/g, ' ').split(/\s+/).filter(Boolean);
  const contentTokens = rawTokens.filter(tk => tk.length >= 2 && !GENERIC_ONLY.has(tk));
  const zhOnly = effectiveQ.replace(/[^\u4e00-\u9fa5]/g, '');
  const bigrams = [];
  for (let i = 0; i + 2 <= zhOnly.length; i++) bigrams.push(zhOnly.slice(i, i + 2));
  const exactNormQ = normForExact(q);
  const scored = [];
  for (const row of pool) {
    if (!isAllowedRow(row)) continue;
    const tLow = String(row.title || '').toLowerCase();
    const tNorm = normForExact(row.title);
    const aLow = String(row.answer || '').toLowerCase();
    let score = 0;
    const exactTitleHit = exactNormQ.length >= 3 && tNorm.length >= 3 && (tNorm === exactNormQ || tNorm.includes(exactNormQ) || exactNormQ.includes(tNorm));
    if (exactTitleHit) score += 100;
    if (tLow.includes(effectiveQ)) score += 48;
    if (aLow.includes(effectiveQ)) score += 20;
    let titleWordHit = exactTitleHit || tLow.includes(effectiveQ);
    for (const tk of rawTokens) {
      const generic = GENERIC_ONLY.has(tk);
      if (tLow.includes(tk)) {
        score += generic ? 6 : 24;
        if (tk.length >= 2 && !generic) titleWordHit = true;
      }
      if (aLow.includes(tk)) score += generic ? 2 : 9;
    }
    if (!titleWordHit && contentTokens.length) {
      for (const ct of contentTokens) {
        for (let i = 0; i + 2 <= ct.length; i++) {
          const sub = ct.slice(i, i + 2);
          if (!GENERIC_ONLY.has(sub) && tLow.includes(sub)) score += 12;
        }
      }
    }
    for (const bg of bigrams) {
      if (GENERIC_ONLY.has(bg)) continue;
      if (tLow.includes(bg)) score += 6;
      else if (aLow.includes(bg)) score += 2;
    }
    if (!topicNos) {
      const strongSubHit = !titleWordHit && contentTokens.some(ct => {
        if (ct.length <= 2) return tLow.includes(ct);
        const hitPieces = new Set();
        for (let i = 0; i + 2 <= ct.length; i += 1) {
          const piece = ct.slice(i, i + 2);
          if (!GENERIC_ONLY.has(piece) && tLow.includes(piece)) hitPieces.add(piece);
        }
        return hitPieces.size >= 2;
      });
      if (!titleWordHit && !strongSubHit) continue;
    } else {
      const orderIdx = topicNos.indexOf(Number(row.question_no));
      if (orderIdx >= 0) score += Math.max(0, (10 - orderIdx) * 8) + 20;
    }
    const gradeBonus = row.effectiveGrade === 'A' ? 18 : row.effectiveGrade === 'B' ? 10 : 0;
    const preferredBonus = (!school && row.school === defaultSampleSchool) ? 6 : 0;
    scored.push({ row, score: score + (row.trustScore || 60) * 0.06 + gradeBonus + preferredBonus });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map(x => x.row);
}

export function filterConflictPoints(points = [], { bucket = 'ALL', studioFilters = {} } = {}) {
  const sf = studioFilters || {};
  return (points || []).filter(p => {
    if (bucket !== 'ALL' && p.bucket !== bucket) return false;
    if (sf.region && sf.region !== 'ALL' && !matchRegionGroup(p.city, sf.region)) return false;
    if (sf.grade && sf.grade !== 'ALL' && String(p.row?.effectiveGrade || p.row?.grade || '').toUpperCase() !== String(sf.grade).toUpperCase()) return false;
    if (sf.hasLinkOnly && !/^https?:\/\//i.test(String(p.row?.source_url || '').trim())) return false;
    if (sf.minYear && sf.minYear > 2019) {
      const y = Number(String(p.row?.source_date || '').slice(0, 4));
      if (!Number.isFinite(y) || y < sf.minYear) return false;
    }
    return true;
  });
}
const SERVICE_CLAUSE_MATCHERS = [
  { key: 'library', label: '图书馆与自习室', qnos: [52, 53, 54], re: /图书馆|座位|自习室|闭馆|借书/ },
  { key: 'dorm', label: '宿舍与后勤服务', qnos: [125, 126, 131, 133], re: /宿舍|报修|断电|热水|澡堂|洗澡|快递|宿管/ },
  { key: 'service', label: '综合办事大厅', qnos: [24, 90, 114], re: /服务大厅|自助机|证明|成绩单|校园卡|班车|校车/ }
];
export function pickSchoolServiceRows(rows = []) {
  if (!Array.isArray(rows) || !rows.length) return [];
  const valid = rows.filter(r => r && !r.superseded_by && String(r.effectiveGrade || r.grade || '').toUpperCase() !== 'D' && String(r.answer || '').trim().length >= 20);
  const picked = [];
  const used = new Set();
  for (const m of SERVICE_CLAUSE_MATCHERS) {
    const hit = valid.find(r => m.qnos.includes(Number(r.question_no)) && !used.has(r.id))
      || valid.find(r => !used.has(r.id) && m.re.test(`${r.title || ''}`));
    if (hit) { used.add(hit.id); picked.push({ serviceTag: m.label, row: hit }); }
  }
  for (const r of valid) {
    if (picked.length >= 4) break;
    if (!used.has(r.id) && /图书馆|宿舍|食堂|快递|校车|校园卡|报修|体育|校医院|门禁|证明|医保/.test(String(r.title || ''))) {
      used.add(r.id);
      picked.push({ serviceTag: r.category || '校园服务', row: r });
    }
  }
  return picked;
}
export function summarizeHandbookCategories(rows = []) {
  const counts = new Map();
  for (const r of (Array.isArray(rows) ? rows : [])) {
    if (!r || r.superseded_by || String(r.effectiveGrade || r.grade || '').toUpperCase() === 'D') continue;
    const key = String(r.category || '').trim() || '未分类';
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
}
