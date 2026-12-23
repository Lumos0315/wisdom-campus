import { matchRegionGroup } from '../data/city-coords.js';
import { esc } from './bus.js';
import { extractDomain } from './format-utils.js';
import { maskSensitiveInput } from './text-signals.js';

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

function pickTopicRow(rows, topicRe, targetSchool = '') {
  const cleanTarget = String(targetSchool || '').trim();
  let best = null;
  let bestScore = -1;
  for (const r of rows) {
    if (!r || r.superseded_by) continue;
    const grade = String(r?.effectiveGrade || r?.grade || '').toUpperCase();
    if (grade === 'D') continue;
    const rowSchool = String(r?.school || '').trim();
    if (cleanTarget && rowSchool && rowSchool !== cleanTarget) continue;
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
  const clampPct = (v) => Math.max(0, Math.min(100, Number.isFinite(Number(v)) ? Number(v) : 0));
  const total = Math.max(0, Number(schoolMeta.total ?? rows.length) || 0);
  const linkRatio = clampPct(schoolMeta.linkRatio ?? 0);
  const aCount = Math.max(0, Number(schoolMeta.aCount ?? 0) || 0);
  const bCount = Math.max(0, Number(schoolMeta.bCount ?? 0) || 0);
  const baseScore = clampPct(schoolMeta.score ?? 0);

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
    const row = pickTopicRow(rows, crit.topicRe, schoolMeta.school || '');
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
    const rawUrl = String(row.source_url || '').trim();
    const safeUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : '';
    const hasUrl = crit.requireUrl ? Boolean(safeUrl) : true;
    const ok = hasPos && !hasNeg && hasUrl;
    if (ok) matchCount += 1;
    return {
      id: crit.id,
      label: crit.label,
      matched: ok,
      status: ok ? 'match' : 'mismatch',
      quote: extractMatchingQuote(row.answer, ok ? crit.positiveRe : (crit.negativeRe || crit.positiveRe)),
      sourceUrl: safeUrl,
      domain: (safeUrl ? extractDomain(safeUrl) : '') || row.source_type || '',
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
    if (String(r?.effectiveGrade || r?.grade || '').toUpperCase() === 'D') continue;
    if (!bySchool.has(sch)) bySchool.set(sch, []);
    bySchool.get(sch).push(r);
  }
  const kw = String(keyword || '').trim().toLowerCase();
  const validCriteria = (Array.isArray(selectedCriteria) ? selectedCriteria : [])
    .filter(id => SCREENER_CRITERIA.some(c => c.id === id));
  const rawMin = Number(minMatch);
  const threshold = validCriteria.length ? Math.max(0, Math.min(Number.isFinite(rawMin) ? rawMin : 1, validCriteria.length)) : 0;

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
  let s = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function formatScreenerCsv(results = [], selectedCriteria = []) {
  const critLabels = (Array.isArray(selectedCriteria) ? selectedCriteria : [])
    .map(id => SCREENER_CRITERIA.find(c => c.id === id)?.label || id);
  const header = ['学校名称', '城市', '综合推荐分', '命中条件数', '条件总数', '匹配率(%)', '官网直链率(%)', '公开条数', ...critLabels];
  const lines = [header.map(escapeCsvCell).join(',')];
  for (const r of (Array.isArray(results) ? results : [])) {
    if (!r) continue;
    const statusMap = new Map((r.details || []).map(d => [d.id, d.status === 'match' ? `命中：${maskSensitiveInput(d.quote || '')}` : (d.status === 'missing' ? '暂未收录' : `未命中：${maskSensitiveInput(d.quote || '')}`)]));
    const critCells = (Array.isArray(selectedCriteria) ? selectedCriteria : []).map(id => statusMap.get(id) || '');
    lines.push([maskSensitiveInput(r.school || ''), r.city || '', r.compositeScore, r.matchCount, r.totalCriteria, r.matchRate, r.linkRatio, r.total, ...critCells].map(escapeCsvCell).join(','));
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
    lines.push(`## ${idx + 1}. ${maskSensitiveInput(r.school || '')}${r.city ? `（${maskSensitiveInput(r.city)}）` : ''} — 综合 ${r.compositeScore} 分（命中 ${r.matchCount}/${r.totalCriteria} 项 · 官网直链 ${r.linkRatio}%）`);
    (r.details || []).forEach(d => {
      const tag = d.status === 'match' ? '✅ 命中' : (d.status === 'missing' ? '⚪ 暂未收录' : '⚠️ 未命中');
      const safeUrl = /^https?:\/\//i.test(String(d.sourceUrl || '').trim()) ? String(d.sourceUrl).trim() : '';
      lines.push(`- ${tag} **${d.label}**：${maskSensitiveInput(d.quote || '')}${safeUrl ? ` (${safeUrl})` : ''}`);
    });
    lines.push('');
  });
  return lines.join('\n').trim();
}

export function formatScreenerPrintHtml(results = [], selectedCriteria = [], { region = 'ALL', keyword = '' } = {}) {
  const list = (Array.isArray(results) ? results : []).filter(Boolean).slice(0, 40);
  const critLabels = (Array.isArray(selectedCriteria) ? selectedCriteria : [])
    .map(id => SCREENER_CRITERIA.find(c => c.id === id)?.label || id);
  const today = new Date().toISOString().slice(0, 10);
  const safeKeyword = maskSensitiveInput(String(keyword || '').trim());
  const metaBits = [
    `筛选条件：${critLabels.length ? critLabels.join(' / ') : '全部高校（按透明度排序）'}`,
    region && region !== 'ALL' ? `地区：${maskSensitiveInput(String(region))}` : '',
    safeKeyword ? `关键词：${safeKeyword}` : '',
    `命中：${list.length} 所`,
    `导出日期：${today}`
  ].filter(Boolean);

  const rowsHtml = list.length
    ? list.map((r, idx) => {
        const schoolName = esc(maskSensitiveInput(r.school || '未命名高校'));
        const cityText = r.city ? `（${esc(maskSensitiveInput(r.city))}）` : '';
        const detailsHtml = (r.details || []).map(d => {
          const statusCls = d.status === 'match' ? 'is-match' : (d.status === 'missing' ? 'is-missing' : 'is-miss');
          const statusTxt = d.status === 'match' ? '命中' : (d.status === 'missing' ? '暂未收录' : '未命中');
          const safeUrl = /^https?:\/\//i.test(String(d.sourceUrl || '').trim()) ? String(d.sourceUrl).trim() : '';
          const quoteSafe = esc(maskSensitiveInput(d.quote || ''));
          return `<div class="ev-item"><span class="pill ${statusCls}">${statusTxt}</span> <strong>${esc(d.label || '')}</strong>：${quoteSafe}${safeUrl ? ` <a href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer">官网原文 ↗</a>` : ''}</div>`;
        }).join('');
        return `<tr>
          <td class="col-rank">${idx + 1}</td>
          <td class="col-school"><strong>${schoolName}</strong><span class="muted">${cityText}</span><div class="sub">官网直链 ${Number(r.linkRatio) || 0}% · 公开 ${Number(r.total) || 0} 条</div></td>
          <td class="col-score"><strong>${Number(r.compositeScore) || 0}</strong><div class="sub">${Number(r.matchCount) || 0}/${Number(r.totalCriteria) || 0} 项</div></td>
          <td class="col-ev">${detailsHtml || '<span class="muted">按全校公开透明度综合排序</span>'}</td>
        </tr>`;
      }).join('')
    : '<tr><td colspan="4" class="empty">当前条件下暂无匹配高校，请放宽条件后重新筛查。</td></tr>';

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>WisdomCampus 365 校政策条件选校单 · ${today}</title>
<style>
  @page { size: A4 portrait; margin: 14mm; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 20px; background: #F7F6F2; color: #1A1A18; font: 13px/1.6 "PingFang SC","Microsoft YaHei",system-ui,sans-serif; }
  .sheet { max-width: 900px; margin: 0 auto; background: #FFFDF8; border: 1px solid #DCD7CC; border-radius: 10px; padding: 22px 24px; }
  header { border-bottom: 2px solid #C23B22; padding-bottom: 12px; margin-bottom: 14px; }
  h1 { margin: 0 0 6px; font-size: 20px; color: #1A1A18; }
  .meta { font-size: 12px; color: #57534E; }
  .toolbar { margin: 0 0 14px; display: flex; gap: 8px; }
  .print-btn { background: #C23B22; color: #FFF; border: 0; border-radius: 6px; padding: 7px 14px; font-size: 12px; cursor: pointer; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  th, td { border: 1px solid #E5E0D5; padding: 8px 10px; vertical-align: top; word-break: break-word; }
  th { background: #F2EFE7; text-align: left; font-weight: 600; color: #1A1A18; }
  .col-rank { width: 42px; text-align: center; font-variant-numeric: tabular-nums; }
  .col-school { width: 24%; }
  .col-score { width: 88px; text-align: center; font-variant-numeric: tabular-nums; color: #C23B22; }
  .sub, .muted { font-size: 11px; color: #6B665E; }
  .ev-item { margin-bottom: 4px; font-size: 12px; }
  .ev-item:last-child { margin-bottom: 0; }
  .ev-item a { color: #C23B22; text-decoration: none; }
  .pill { display: inline-block; padding: 1px 6px; border-radius: 999px; font-size: 11px; font-weight: 600; }
  .pill.is-match { background: #E7F5EC; color: #1B6B3A; }
  .pill.is-missing { background: #F4EFE6; color: #7C6643; }
  .pill.is-miss { background: #FCECE8; color: #C23B22; }
  .empty { text-align: center; padding: 24px; color: #6B665E; }
  footer { margin-top: 14px; padding-top: 10px; border-top: 1px dashed #D6D0C4; font-size: 11px; color: #6B665E; }
  @media print { body { background: #FFF; padding: 0; } .sheet { border: 0; padding: 0; max-width: none; } .toolbar { display: none; } tr { break-inside: avoid; } }
</style>
</head>
<body>
  <main class="sheet">
    <header>
      <h1>WisdomCampus · 365 校政策条件选校单</h1>
      <div class="meta">${esc(metaBits.join(' · '))}</div>
    </header>
    <div class="toolbar"><button type="button" class="print-btn" onclick="window.print()">打印 / 另存为 PDF</button></div>
    <table>
      <thead><tr><th class="col-rank">#</th><th class="col-school">高校与透明度</th><th class="col-score">综合分</th><th>逐条政策证据</th></tr></thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <footer>本选校单由 WisdomCampus（智识校园）基于 365 校公开政策条文生成，未收录维度已如实标注，绝不猜测；敏感信息已本地脱敏。</footer>
  </main>
</body>
</html>`;
}
