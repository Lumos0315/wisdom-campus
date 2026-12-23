import { esc } from './bus.js';
import { extractDomain } from './format-utils.js';
import { normalizeGrade } from './grading.js';
import { maskSensitiveInput } from './text-signals.js';

export const REPORT_DIMENSIONS = [
  { id: 'transfer', label: '转专业门槛', topicRe: /转专业/, query: '转专业' },
  { id: 'cet', label: '四六级规则', topicRe: /四六级|四级|六级|CET/i, query: '四六级' },
  { id: 'defer', label: '缓考与补考', topicRe: /缓考|补考/, query: '缓考' },
  { id: 'dorm', label: '宿舍电器红线', topicRe: /违章电器|吹风机|宿舍.*(?:电器|功率|断电)|用电/, query: '违章电器 吹风机 功率' },
  { id: 'scholarship', label: '奖学金评定', topicRe: /奖学金|国奖|励志|评优/, query: '奖学金 评定' },
  { id: 'pe', label: '体测免测', topicRe: /体测|体质健康|免测/, query: '体测 免测' },
  { id: 'library', label: '图书馆与自习', topicRe: /图书馆|自习|座位预约/, query: '图书馆 预约' },
  { id: 'mental', label: '心理援助预约', topicRe: /心理咨询|心理中心|心理健康|心理援助/, query: '心理 咨询' }
];

export const REPORT_PRESETS = [
  { id: 'top4', label: '清北复交', schools: ['清华大学', '北京大学', '复旦大学', '上海交通大学'] },
  { id: 'central-south', label: '武大/华科/中大', schools: ['武汉大学', '华中科技大学', '中山大学'] },
  { id: 'cross-tier', label: '湖南文理/华农/浙大', schools: ['湖南文理学院', '华南农业大学', '浙江大学'] }
];

const STRICT_RE = /严禁|禁止|不得|一票否决|取消资格|通报批评|纪律处分|按旷考处理|不予受理|不允许/g;
const FLEX_RE = /不设门槛|零门槛|无限制|允许|可申请|免测|降级|补考|放宽|自主选择|不挂科即可|免费|保密/g;
const REDLINE_SENTENCE_RE = /严禁|禁止|不得|必须|务必|逾期|旷考|不予|取消资格|限电|大功率|\d{3,4}\s*[Ww瓦]|前\s*\d{1,2}\s*%|考前\s*\d+/;

function extractKeyAlert(text = '') {
  const parts = String(text || '').split(/[。！？；\n]+/).map(s => s.trim()).filter(Boolean);
  const hit = parts.find(s => REDLINE_SENTENCE_RE.test(s));
  const raw = hit || parts[0] || '';
  return raw.length > 76 ? `${raw.slice(0, 76)}…` : raw;
}

function pickBestRowForDim(rows = [], topicRe, school = '') {
  let best = null;
  let bestRank = -1;
  const targetSchool = String(school || '').trim();
  for (const r of (Array.isArray(rows) ? rows : [])) {
    if (!r || !r.answer || r.superseded_by) continue;
    if (targetSchool && r.school && String(r.school).trim() !== targetSchool) continue;
    const grade = normalizeGrade(r.effectiveGrade || r.grade);
    if (grade === 'D') continue;
    const title = String(r.title || '');
    const hay = `${title} ${r.answer}`;
    if (!topicRe.test(hay)) continue;
    let rank = 0;
    if (topicRe.test(title)) rank += 5;
    if (r.source_url && /^https?:\/\//i.test(r.source_url)) rank += 3;
    if (grade === 'A') rank += 2;
    else if (grade === 'B') rank += 1;
    if (rank > bestRank) { bestRank = rank; best = r; }
  }
  return best;
}

function evaluateCell(school, row) {
  if (!row || !row.answer) {
    return {
      school,
      covered: false,
      grade: '—',
      score: 0,
      severity: 'missing',
      severityLabel: '暂未收录',
      alertText: `公开库暂未收录「${school}」该维度条文，绝不编造。`,
      domain: '',
      sourceUrl: '',
      sourceDate: '',
      row: null
    };
  }
  const rawText = `${row.title || ''} ${row.answer || ''}`;
  const strictHits = (rawText.match(STRICT_RE) || []).length;
  const flexHits = (rawText.match(FLEX_RE) || []).length;
  const grade = normalizeGrade(row.effectiveGrade || row.grade);
  const safeSourceUrl = (row.source_url && /^https?:\/\//i.test(String(row.source_url).trim())) ? String(row.source_url).trim() : '';
  const domain = extractDomain(safeSourceUrl);
  const sourceDate = row.source_date ? String(row.source_date).slice(0, 10) : '';
  const score = Math.max(30, Math.min(95, 65 + flexHits * 7 - strictHits * 6 + (grade === 'A' ? 6 : 0) + (domain ? 4 : 0)));
  const severity = (strictHits >= 2 || score <= 54) ? 'danger' : ((strictHits >= 1 || score <= 70) ? 'warn' : 'safe');
  const severityLabel = severity === 'danger' ? '红线密集' : (severity === 'warn' ? '有前提条件' : '透明友善');
  return {
    school,
    covered: true,
    grade,
    score,
    severity,
    severityLabel,
    alertText: extractKeyAlert(row.answer),
    domain,
    sourceUrl: safeSourceUrl,
    sourceDate,
    row
  };
}

export function buildMultiSchoolResearchReport({
  schools = [],
  rowsBySchool = {},
  profileLabel = '综合择校',
  bookmarks = []
} = {}) {
  const cleanSchools = Array.from(new Set((Array.isArray(schools) ? schools : []).map(s => String(s || '').trim()).filter(Boolean))).slice(0, 4);
  const totalDims = REPORT_DIMENSIONS.length;
  const cellGrid = new Map();
  const schoolSummaries = cleanSchools.map(school => {
    const rows = Array.isArray(rowsBySchool?.[school]) ? rowsBySchool[school] : [];
    let coveredCount = 0;
    let directLinkCount = 0;
    let dangerCount = 0;
    let scoreSum = 0;
    for (const dim of REPORT_DIMENSIONS) {
      const matched = pickBestRowForDim(rows, dim.topicRe, school);
      const cell = evaluateCell(school, matched);
      cellGrid.set(`${school}::${dim.id}`, cell);
      if (cell.covered) {
        coveredCount += 1;
        scoreSum += cell.score;
        if (cell.domain) directLinkCount += 1;
        if (cell.severity === 'danger') dangerCount += 1;
      }
    }
    const avgScore = coveredCount ? Math.round(scoreSum / coveredCount) : 0;
    const transparencyScore = coveredCount
      ? Math.min(100, Math.round((coveredCount / totalDims) * 52 + (directLinkCount / totalDims) * 32 + (avgScore / 100) * 16))
      : 0;
    return { school, coveredCount, totalDims, directLinkCount, dangerCount, avgScore, transparencyScore };
  });

  const redlineAlerts = [];
  const dimensionMatrix = REPORT_DIMENSIONS.map(dim => {
    const cells = cleanSchools.map(sch => cellGrid.get(`${sch}::${dim.id}`));
    const valid = cells.filter(c => c && c.covered);
    valid.forEach(c => {
      if (c.severity === 'danger' && redlineAlerts.length < 12) {
        redlineAlerts.push({
          dimId: dim.id,
          dimLabel: dim.label,
          school: c.school,
          alertText: c.alertText,
          domain: c.domain,
          sourceUrl: c.sourceUrl,
          sourceDate: c.sourceDate
        });
      }
    });
    const sorted = valid.slice().sort((a, b) => b.score - a.score);
    const scoreSpread = sorted.length >= 2 ? sorted[0].score - sorted[sorted.length - 1].score : 0;
    return {
      id: dim.id,
      label: dim.label,
      cells,
      coveredSchools: valid.length,
      scoreSpread,
      leaderSchool: sorted[0]?.school || '',
      strictestSchool: scoreSpread > 0 ? sorted[sorted.length - 1].school : '',
      isKeyBattleground: scoreSpread >= 12
    };
  });

  const topDivergentDim = dimensionMatrix
    .filter(d => d.coveredSchools >= 2 && d.scoreSpread > 0)
    .sort((a, b) => b.scoreSpread - a.scoreSpread)[0] || null;

  const schoolSet = new Set(cleanSchools);
  const relatedBookmarks = (Array.isArray(bookmarks) ? bookmarks : [])
    .filter(bm => bm && schoolSet.has(String(bm.school || '').trim()))
    .slice(0, 8)
    .map(bm => ({
      id: bm.id,
      school: bm.school,
      title: bm.title,
      note: bm.note ? maskSensitiveInput(String(bm.note)) : '',
      sourceUrl: (bm.source_url && /^https?:\/\//i.test(String(bm.source_url).trim())) ? String(bm.source_url).trim() : '',
      sourceDate: bm.source_date || ''
    }));

  const ranked = schoolSummaries.slice().sort((a, b) => b.transparencyScore - a.transparencyScore || b.coveredCount - a.coveredCount);
  const leader = ranked[0];
  let executiveSummary = '';
  if (!cleanSchools.length) {
    executiveSummary = '尚未选择高校，请先添加 2–4 所对比高校。';
  } else if (!leader || leader.coveredCount === 0) {
    executiveSummary = `已核查 ${cleanSchools.join('、')}，公开库暂未收录所选高校的核心条文，严禁编造对比结论。`;
  } else {
    const parts = [`本次共横向核查 ${cleanSchools.join('、')} ${cleanSchools.length} 所高校的 ${totalDims} 大高频校规维度`];
    parts.push(`透明度领先为「${leader.school}」（透明指数 ${leader.transparencyScore}/100，直链 ${leader.directLinkCount}/${totalDims} 项）`);
    if (topDivergentDim) {
      parts.push(`最大政策分歧集中在「${topDivergentDim.label}」（分差 ${topDivergentDim.scoreSpread} 分，${topDivergentDim.leaderSchool}口径相对更宽松，${topDivergentDim.strictestSchool}相对更严格）`);
    } else {
      parts.push('各校已收录同口径维度差异温和，或部分维度存在单方留白');
    }
    if (redlineAlerts.length) {
      parts.push(`共标出 ${redlineAlerts.length} 处高危红线条款`);
    }
    executiveSummary = `${parts.join('；')}。`;
  }

  return {
    title: `${cleanSchools.join(' / ') || '多校'} 政策深度调研报告`,
    profileLabel,
    generatedAt: new Date().toISOString().slice(0, 10),
    schools: cleanSchools,
    schoolSummaries,
    dimensionMatrix,
    topDivergentDim,
    redlineAlerts,
    relatedBookmarks,
    executiveSummary
  };
}

export function formatResearchReportMarkdown(report) {
  if (!report || !Array.isArray(report.schools)) return '';
  const lines = [
    `# ${report.title}`,
    `> 生成日期：${report.generatedAt} ｜ 视角：${report.profileLabel || '综合择校'} ｜ 严守循证边界：未收录维度如实留白，绝不编造`,
    '',
    '## 一、执行摘要',
    report.executiveSummary || '',
    '',
    '## 二、高校透明与合规总览',
    '| 高校 | 透明指数 | 已收录维度 | 官网直链 | 红线密集项 | 维度均分 |',
    '| :--- | :---: | :---: | :---: | :---: | :---: |',
    ...report.schoolSummaries.map(s => `| ${s.school} | ${s.transparencyScore}/100 | ${s.coveredCount}/${s.totalDims} | ${s.directLinkCount}/${s.totalDims} | ${s.dangerCount} | ${s.avgScore || '—'} |`),
    '',
    '## 三、8 维跨校分歧矩阵'
  ];
  report.dimensionMatrix.forEach((d, idx) => {
    const tag = d.isKeyBattleground ? `（核心分歧 · 分差 ${d.scoreSpread}）` : (d.scoreSpread > 0 ? `（分差 ${d.scoreSpread}）` : '');
    lines.push('', `### ${idx + 1}. ${d.label}${tag}`);
    d.cells.forEach(c => {
      const safeUrl = /^https?:\/\//i.test(String(c.sourceUrl || '').trim()) ? String(c.sourceUrl).trim() : '';
      lines.push(`- **${c.school}** [${c.severityLabel}${c.score ? ` · ${c.score}分` : ''}]：${c.alertText}${safeUrl ? ` ([官网原文](${safeUrl}))` : ''}`);
    });
  });
  if (report.redlineAlerts?.length) {
    lines.push('', '## 四、重点高危红线警示');
    report.redlineAlerts.forEach(a => {
      lines.push(`- **${a.school} · ${a.dimLabel}**：${a.alertText}${a.domain ? `（${a.domain}${a.sourceDate ? ` · ${a.sourceDate}` : ''}）` : ''}`);
    });
  }
  if (report.relatedBookmarks?.length) {
    lines.push('', '## 五、关联本机个人批注');
    report.relatedBookmarks.forEach(bm => {
      lines.push(`- **${bm.school} · ${bm.title}**${bm.note ? `：${bm.note}` : ''}`);
    });
  }
  lines.push('', '---', '来源：WisdomCampus 365 校公开校规批注本（https://37ni49zdkqqnbtrl1t7.traesite.cn/）');
  return lines.join('\n').trim();
}

export function formatResearchReportPrintHtml(report) {
  if (!report || !Array.isArray(report.schools)) return '';
  const headCols = report.schools.map(s => `<th>${esc(s)}</th>`).join('');
  const matrixRows = report.dimensionMatrix.map(d => {
    const cellsHtml = d.cells.map(c => {
      const cls = c.severity === 'danger' ? 'is-danger' : (c.severity === 'safe' ? 'is-safe' : (c.severity === 'missing' ? 'is-missing' : 'is-warn'));
      return `<td><div class="cell-head"><span class="pill ${cls}">${esc(c.severityLabel)}</span>${c.score ? `<strong>${c.score}</strong>` : ''}</div><p>${esc(c.alertText)}</p>${c.domain ? `<div class="src">${esc(c.domain)}${c.sourceDate ? ` · ${esc(c.sourceDate)}` : ''}</div>` : ''}</td>`;
    }).join('');
    return `<tr><th scope="row">${esc(d.label)}${d.isKeyBattleground ? `<div class="spread">分差 ${d.scoreSpread}</div>` : ''}</th>${cellsHtml}</tr>`;
  }).join('');
  const kpiHtml = report.schoolSummaries.map(s => `<div class="kpi"><div class="kpi-sch">${esc(s.school)}</div><div class="kpi-val">${s.transparencyScore}<span>/100</span></div><div class="kpi-sub">收录 ${s.coveredCount}/${s.totalDims} · 直链 ${s.directLinkCount} · 红线 ${s.dangerCount}</div></div>`).join('');
  const redlineHtml = report.redlineAlerts?.length
    ? `<section><h2>重点高危红线警示</h2><ul>${report.redlineAlerts.map(a => `<li><strong>${esc(a.school)} · ${esc(a.dimLabel)}：</strong>${esc(a.alertText)}</li>`).join('')}</ul></section>`
    : '';
  const bmHtml = report.relatedBookmarks?.length
    ? `<section><h2>关联个人批注（本机脱敏）</h2><ul>${report.relatedBookmarks.map(b => `<li><strong>${esc(b.school)} · ${esc(b.title)}：</strong>${esc(b.note || '已收藏待备注')}</li>`).join('')}</ul></section>`
    : '';
  return `<!doctype html><html lang="zh-Hans"><head><meta charset="utf-8"><title>${esc(report.title)}</title><style>
    body{margin:0;padding:28px;background:#F7F6F2;color:#1A1A18;font-family:"PingFang SC","Microsoft YaHei",sans-serif;line-height:1.6}
    .wrap{max-width:1040px;margin:0 auto;background:#FFFFFF;border:1px solid #DFDDD5;border-top:5px solid #C23B22;padding:28px 32px}
    .no-print{display:flex;justify-content:flex-end;margin-bottom:16px}
    .print-btn{background:#1A1A18;color:#FFFFFF;border:0;border-radius:8px;padding:8px 16px;font-size:13px;cursor:pointer}
    h1{margin:6px 0 8px;font-family:"Noto Serif SC",Georgia,serif;font-size:26px}
    h2{margin:24px 0 10px;font-size:17px;border-bottom:1px solid #E5E2DA;padding-bottom:6px}
    .meta{font-size:12.5px;color:#6B6A63}
    .summary{margin:14px 0;padding:12px 16px;background:#F7F6F2;border-left:4px solid #C23B22;font-size:14px}
    .kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin:16px 0}
    .kpi{padding:12px 14px;border:1px solid #E5E2DA;border-radius:8px;background:#F7F6F2}
    .kpi-sch{font-weight:700;font-size:14px}.kpi-val{font-size:26px;font-weight:700;color:#C23B22}.kpi-val span{font-size:13px;color:#6B6A63}.kpi-sub{font-size:11.5px;color:#6B6A63}
    table{width:100%;border-collapse:collapse;font-size:12.5px;margin-top:10px}
    th,td{border:1px solid #DFDDD5;padding:9px 10px;vertical-align:top;text-align:left}
    thead th{background:#1A1A18;color:#F7F6F2}
    tbody th{background:#F7F6F2;width:118px}
    .spread{margin-top:4px;display:inline-block;padding:1px 6px;border-radius:4px;background:#C23B22;color:#FFFFFF;font-size:10.5px}
    .cell-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:4px}
    .pill{font-size:10.5px;font-weight:700;padding:1px 6px;border-radius:4px}
    .pill.is-danger{color:#C23B22;background:#FBEAE6}.pill.is-safe{color:#1D6B45;background:#E6F4EC}.pill.is-warn{color:#8A5A00;background:#FBF3E4}.pill.is-missing{color:#6B6A63;background:#EFECE5}
    td p{margin:0 0 4px}.src{font-size:10.5px;color:#6B6A63;font-family:Consolas,monospace}
    ul{padding-left:20px;font-size:13px}
    footer{margin-top:24px;padding-top:12px;border-top:1px solid #DFDDD5;font-size:11.5px;color:#6B6A63;display:flex;justify-content:space-between}
    @media print{.no-print{display:none}body{padding:0;background:#FFFFFF}.wrap{border:0;padding:0}}
  </style></head><body><div class="wrap"><div class="no-print"><button class="print-btn" onclick="window.print()">打印 / 另存为 PDF</button></div><div class="meta">WISDOMCAMPUS · 多校公开校规深度调研报告 · ${esc(report.generatedAt)}</div><h1>${esc(report.title)}</h1><div class="summary">${esc(report.executiveSummary)}</div><div class="kpis">${kpiHtml}</div><section><h2>8 维跨校政策分歧矩阵</h2><table><thead><tr><th>核验维度</th>${headCols}</tr></thead><tbody>${matrixRows}</tbody></table></section>${redlineHtml}${bmHtml}<footer><span>数据均来自各高校官网公开文件 · 未收录维度如实留白</span><span>37ni49zdkqqnbtrl1t7.traesite.cn</span></footer></div></body></html>`;
}
