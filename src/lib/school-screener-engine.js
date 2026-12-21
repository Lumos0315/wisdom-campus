import { matchRegionGroup } from '../data/city-coords.js';
import { extractDomain } from './format-utils.js';

export const SCREENER_CRITERIA = [
  {
    id: 'transfer_flex',
    label: '转专业更宽松',
    desc: '公开条文含零门槛、不限制转出或放宽转专业表述',
    topicRe: /转专业/,
    positiveRe: /(?:零门槛|不设门槛|无限制|自由转|不限制转出|放宽|自主选择专业|可申请转)/,
    negativeRe: /(?:严禁转专业|不得转专业|仅限前\s*[1-5]\s*%|禁止转出)/
  },
  {
    id: 'cet_freshman',
    label: '大一可报四六级',
    desc: '公开条文支持一年级/大一报考或全校在校生均可报考',
    topicRe: /四六级|四级|英语等级/,
    positiveRe: /(?:大一.{0,10}(?:可|允许|开放|报考)|一年级.{0,10}(?:可|允许|报考)|在校.{0,6}均可报考|全日制本科生均可)/,
    negativeRe: /(?:大一.{0,6}(?:不得|禁止|不能|不开放)|一年级.{0,6}(?:不得|禁止|不能|暂不))/
  },
  {
    id: 'dorm_flex',
    label: '宿舍用电口径温和',
    desc: '公开条文允许合格吹风机/较高限电或不断电，非极端禁令',
    topicRe: /宿舍|寝室|吹风机|电器|断电/,
    positiveRe: /(?:允许.{0,8}(?:吹风机|合格)|合格.{0,6}电器|限电.{0,6}(?:1000|1200|1500)|不断电|24\s*小时供电)/,
    negativeRe: /(?:严禁.{0,10}吹风机|一律没收|记过处分|一票否决)/
  },
  {
    id: 'defer_clear',
    label: '缓考/补考通道清晰',
    desc: '写明医院证明或教务系统线上办理路径，且附官网直链',
    topicRe: /缓考|补考/,
    positiveRe: /(?:医院|诊断证明|教务系统|网上申请|线上|办理流程)/,
    requireUrl: true
  },
  {
    id: 'scholar_clear',
    label: '奖学金/推免细则透明',
    desc: '公开具体比例/评定条件或推免办法，且附官网直链',
    topicRe: /奖学金|推免|保研/,
    positiveRe: /(?:前\s*\d+\s*%|比例|评审办法|评定细则|综合测评|无挂科|平均学分绩点)/,
    requireUrl: true
  },
  {
    id: 'high_transparency',
    label: '全校官网高直链透明',
    desc: '该校官网直链覆盖率 ≥ 80%，且高可信来源占比高',
    isMetaRule: true
  }
];

export const SCREENER_PRESETS = [
  { id: 'freshman_friendly', label: '新生友好型', criteria: ['cet_freshman', 'dorm_flex', 'high_transparency'] },
  { id: 'transfer_sprint', label: '转专业冲刺型', criteria: ['transfer_flex', 'defer_clear', 'high_transparency'] },
  { id: 'transparent_top', label: '高透明官网型', criteria: ['high_transparency', 'scholar_clear', 'defer_clear'] }
];

function extractMatchingQuote(text = '', preferredRe = null) {
  const parts = String(text || '').split(/[。！？；\n]+/).map(s => s.trim()).filter(Boolean);
  const hit = preferredRe ? parts.find(p => preferredRe.test(p)) : null;
  const raw = hit || parts[0] || '';
  return raw.length > 88 ? `${raw.slice(0, 88)}…` : raw;
}

function pickTopicRow(rows, topicRe) {
  let best = null;
  let bestScore = -1;
  for (const r of rows) {
    const grade = String(r?.effectiveGrade || r?.grade || '').toUpperCase();
    if (grade === 'D') continue;
    const hay = `${r?.title || ''} ${r?.answer || ''}`;
    if (!topicRe.test(hay)) continue;
    let s = 0;
    if (topicRe.test(r?.title || '')) s += 4;
    if (r?.source_url && /^https?:\/\//i.test(r.source_url)) s += 3;
    if (grade === 'A') s += 2;
    else if (grade === 'B') s += 1;
    if (s > bestScore) { bestScore = s; best = r; }
  }
  return best;
}

export function evaluateSchoolAgainstCriteria(schoolMeta = {}, schoolRows = [], selectedIds = []) {
  const criteriaList = (Array.isArray(selectedIds) ? selectedIds : [])
    .map(id => SCREENER_CRITERIA.find(c => c.id === id))
    .filter(Boolean);
  const rows = Array.isArray(schoolRows) ? schoolRows : [];
  const total = Number(schoolMeta.total ?? rows.length) || 0;
  const linkRatio = Number(schoolMeta.linkRatio ?? 0) || 0;
  const aCount = Number(schoolMeta.aCount ?? 0) || 0;
  const bCount = Number(schoolMeta.bCount ?? 0) || 0;
  const baseScore = Number(schoolMeta.score ?? 0) || 0;

  let matchCount = 0;
  const details = criteriaList.map(crit => {
    if (crit.isMetaRule) {
      const abRatio = total ? (aCount + bCount) / total : 0;
      const ok = linkRatio >= 80 && (abRatio >= 0.7 || baseScore >= 78);
      if (ok) matchCount += 1;
      return {
        id: crit.id,
        label: crit.label,
        matched: ok,
        status: ok ? 'match' : 'mismatch',
        quote: `官网直链率 ${linkRatio}% · A/B 级官方来源 ${aCount + bCount}/${total} 条`,
        sourceUrl: '',
        domain: '',
        row: null
      };
    }
    const row = pickTopicRow(rows, crit.topicRe);
    if (!row || !row.answer) {
      return {
        id: crit.id,
        label: crit.label,
        matched: false,
        status: 'missing',
        quote: '公开库暂未收录该校对应议题条文，不作猜测',
        sourceUrl: '',
        domain: '',
        row: null
      };
    }
    const fullText = `${row.title || ''} ${row.answer || ''}`;
    const hasPos = crit.positiveRe ? crit.positiveRe.test(fullText) : true;
    const hasNeg = crit.negativeRe ? crit.negativeRe.test(fullText) : false;
    const hasUrl = crit.requireUrl ? Boolean(row.source_url && /^https?:\/\//i.test(row.source_url)) : true;
    const ok = hasPos && !hasNeg && hasUrl;
    if (ok) matchCount += 1;
    return {
      id: crit.id,
      label: crit.label,
      matched: ok,
      status: ok ? 'match' : 'mismatch',
      quote: extractMatchingQuote(row.answer, ok ? crit.positiveRe : (crit.negativeRe || crit.positiveRe)),
      sourceUrl: row.source_url || '',
      domain: extractDomain(row.source_url || '') || row.source_type || '',
      row
    };
  });

  const totalCriteria = criteriaList.length;
  const matchRate = totalCriteria ? Math.round((matchCount / totalCriteria) * 100) : 0;
  const compositeScore = totalCriteria
    ? Math.round(matchRate * 0.72 + baseScore * 0.28)
    : Math.round(baseScore);

  return {
    school: schoolMeta.school || rows[0]?.school || '',
    city: schoolMeta.city || rows[0]?.city || '',
    score: baseScore,
    linkRatio,
    total,
    direct: schoolMeta.direct != null ? schoolMeta.direct : (schoolMeta.linkCount ?? 0),
    aCount,
    bCount,
    matchCount,
    totalCriteria,
    matchRate,
    compositeScore,
    details
  };
}

export function screenSchoolsByPolicy({
  allRows = [],
  schoolsMeta = [],
  selectedCriteria = [],
  region = 'ALL',
  keyword = '',
  hasLinkOnly = false,
  minMatch = 1
} = {}) {
  const bySchool = new Map();
  for (const r of (Array.isArray(allRows) ? allRows : [])) {
    const sch = r?.school;
    if (!sch || r?.superseded_by) continue;
    if (!bySchool.has(sch)) bySchool.set(sch, []);
    bySchool.get(sch).push(r);
  }
  const kw = String(keyword || '').trim().toLowerCase();
  const validCriteria = (Array.isArray(selectedCriteria) ? selectedCriteria : [])
    .filter(id => SCREENER_CRITERIA.some(c => c.id === id));
  const threshold = validCriteria.length ? Math.max(0, Math.min(Number(minMatch) || 1, validCriteria.length)) : 0;

  const metaList = Array.isArray(schoolsMeta) && schoolsMeta.length
    ? schoolsMeta
    : Array.from(bySchool.keys()).map(school => ({ school, city: bySchool.get(school)[0]?.city || '', total: bySchool.get(school).length, score: 0, linkRatio: 0, aCount: 0, bCount: 0 }));

  const candidates = metaList.filter(s => {
    if (!s?.school) return false;
    if (region && region !== 'ALL' && !matchRegionGroup(s.city, region)) return false;
    if (hasLinkOnly && (Number(s.linkRatio) || 0) <= 0) return false;
    if (kw && !`${s.school} ${s.city || ''}`.toLowerCase().includes(kw)) return false;
    return true;
  });

  const evaluated = candidates
    .map(meta => evaluateSchoolAgainstCriteria(meta, bySchool.get(meta.school) || [], validCriteria))
    .filter(res => validCriteria.length === 0 || res.matchCount >= threshold)
    .sort((a, b) =>
      (b.compositeScore - a.compositeScore)
      || (b.matchCount - a.matchCount)
      || (b.linkRatio - a.linkRatio)
      || (b.total - a.total)
    );

  return {
    totalScanned: candidates.length,
    matchedCount: evaluated.length,
    selectedCriteria: validCriteria,
    results: evaluated
  };
}

function escapeCsvCell(val) {
  const s = String(val ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function formatScreenerCsv(results = [], selectedCriteria = []) {
  const critLabels = (Array.isArray(selectedCriteria) ? selectedCriteria : [])
    .map(id => SCREENER_CRITERIA.find(c => c.id === id)?.label || id);
  const header = ['学校名称', '城市', '综合推荐分', '命中条件数', '条件总数', '匹配率(%)', '官网直链率(%)', '公开条数', ...critLabels];
  const lines = [header.map(escapeCsvCell).join(',')];
  for (const r of (Array.isArray(results) ? results : [])) {
    const statusMap = new Map((r.details || []).map(d => [d.id, d.status === 'match' ? `命中：${d.quote}` : (d.status === 'missing' ? '暂未收录' : `未命中：${d.quote}`)]));
    const critCells = (Array.isArray(selectedCriteria) ? selectedCriteria : []).map(id => statusMap.get(id) || '');
    lines.push([r.school, r.city, r.compositeScore, r.matchCount, r.totalCriteria, r.matchRate, r.linkRatio, r.total, ...critCells].map(escapeCsvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function formatScreenerMarkdown(results = [], selectedCriteria = []) {
  const list = Array.isArray(results) ? results : [];
  const critLabels = (Array.isArray(selectedCriteria) ? selectedCriteria : [])
    .map(id => SCREENER_CRITERIA.find(c => c.id === id)?.label || id);
  const lines = [
    '# WisdomCampus 365 校政策条件选校筛查结果',
    `> 筛选条件：${critLabels.length ? critLabels.join(' / ') : '全部高校（按透明度排序）'} · 命中 ${list.length} 所 · 导出日期 ${new Date().toISOString().slice(0, 10)}`,
    ''
  ];
  list.slice(0, 40).forEach((r, idx) => {
    lines.push(`## ${idx + 1}. ${r.school}${r.city ? `（${r.city}）` : ''} — 综合 ${r.compositeScore} 分（命中 ${r.matchCount}/${r.totalCriteria} 项 · 官网直链 ${r.linkRatio}%）`);
    (r.details || []).forEach(d => {
      const tag = d.status === 'match' ? '✅ 命中' : (d.status === 'missing' ? '⚪ 暂未收录' : '⚠️ 未命中');
      lines.push(`- ${tag} **${d.label}**：${d.quote}${d.sourceUrl ? ` (${d.sourceUrl})` : ''}`);
    });
    lines.push('');
  });
  return lines.join('\n').trim();
}
