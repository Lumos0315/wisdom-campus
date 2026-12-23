import { extractDomain } from './format-utils.js';
import { normalizeGrade } from './grading.js';
export const PASSPORT_PROFILES = [
  { id: 'freshman', label: '大一新生防踩坑', badge: '高频推荐', tagline: '优先核查宿舍电器红线、四六级首考限制、心理与图书馆服务', priority: ['dorm', 'cet', 'library', 'mental', 'transfer', 'pe', 'defer', 'scholarship'] },
  { id: 'transfer', label: '转专业冲刺', badge: '高差异', tagline: '聚焦转专业绩点/零挂科门槛、奖学金联动与处分红线', priority: ['transfer', 'scholarship', 'defer', 'cet', 'library', 'pe', 'dorm', 'mental'] },
  { id: 'exam', label: '期末备考防挂科', badge: '当季刚需', tagline: '优先锁定缓考申请时限、医院证明口径、体测免测与自习资源', priority: ['defer', 'pe', 'cet', 'library', 'mental', 'scholarship', 'transfer', 'dorm'] },
  { id: 'graduate', label: '毕业保研体检', badge: '决策档案', tagline: '综合评估奖学金透明度、四六级门槛、跨院转出与官方链接完整度', priority: ['scholarship', 'cet', 'transfer', 'defer', 'pe', 'library', 'mental', 'dorm'] }
];
export const PASSPORT_DIMENSIONS = [
  { id: 'transfer', label: '转专业门槛', query: '转专业', simId: 'transfer', icon: 'layers' },
  { id: 'cet', label: '四六级规则', query: '四六级', simId: 'cet', icon: 'book-open' },
  { id: 'defer', label: '缓考与补考', query: '缓考', simId: 'defer', icon: 'clock' },
  { id: 'dorm', label: '宿舍电器红线', query: '违章电器 吹风机 功率', simId: 'dorm', icon: 'warning' },
  { id: 'scholarship', label: '奖学金评定', query: '奖学金 评定', simId: 'scholarship', icon: 'medal' },
  { id: 'pe', label: '体测免测', query: '体测 免测', simId: 'pe', icon: 'check-circle' },
  { id: 'library', label: '图书馆与自习', query: '图书馆 预约', simId: '', icon: 'book' },
  { id: 'mental', label: '心理援助预约', query: '心理 咨询', simId: '', icon: 'lifebuoy' }
];
export const PASSPORT_PK_PAIRS = [
  { label: '清华 vs 北大', a: '清华大学', b: '北京大学' },
  { label: '复旦 vs 武大', a: '复旦大学', b: '武汉大学' },
  { label: '湖南文理 vs 武大', a: '湖南文理学院', b: '武汉大学' }
];
const STRICT_RE = /严禁|禁止|不得|一票否决|取消资格|通报批评|纪律处分|按旷考处理|不予受理|不允许/g;
const FLEX_RE = /不设门槛|零门槛|无限制|允许|可申请|免测|降级|补考|放宽|自主选择|不挂科即可|免费|保密/g;
const REDLINE_SENTENCE_RE = /严禁|禁止|不得|必须|务必|逾期|旷考|不予|取消资格|限电|大功率|\d{3,4}\s*[Ww瓦]|前\s*\d{1,2}\s*%|考前\s*\d+/;
function extractKeyAlert(text = '') {
  const parts = String(text || '').split(/[。！？；\n]+/).map(s => s.trim()).filter(Boolean);
  const hit = parts.find(s => REDLINE_SENTENCE_RE.test(s));
  const raw = hit || parts[0] || '';
  const limit = hit ? 76 : 72;
  return raw.length > limit ? `${raw.slice(0, limit)}…` : raw;
}
export function auditCampusPassport({ school = '湖南文理学院', profileId = 'freshman', rowsByDim = {} } = {}) {
  const targetSchool = String(school || '湖南文理学院').trim();
  const profile = PASSPORT_PROFILES.find(p => p.id === profileId) || PASSPORT_PROFILES[0];
  const dimMap = new Map(PASSPORT_DIMENSIONS.map(d => [d.id, d]));
  const orderedDims = profile.priority.map(id => dimMap.get(id)).filter(Boolean);
  let coveredCount = 0;
  let directLinkCount = 0;
  let strictTotal = 0;
  let flexSum = 0;
  let dangerCount = 0;
  const items = orderedDims.map((dim) => {
    const rawRow = rowsByDim?.[dim.id] || null;
    const isCrossSchool = rawRow?.school && String(rawRow.school).trim() !== targetSchool;
    const rawGrade = rawRow ? normalizeGrade(rawRow.effectiveGrade || rawRow.grade) : 'D';
    const row = (!rawRow || !rawRow.answer || rawRow.superseded_by || isCrossSchool || rawGrade === 'D') ? null : rawRow;
    if (!row) {
      return {
        ...dim,
        row: null,
        covered: false,
        grade: '—',
        domain: '',
        sourceDate: '',
        score: 0,
        severity: 'missing',
        severityLabel: '暂未收录',
        alertText: `公开库暂未收录「${targetSchool}」关于「${dim.label}」的官方条文，绝不混入外校口径。`,
        excerpt: ''
      };
    }
    coveredCount += 1;
    const rawText = `${row.title || ''} ${row.answer || ''}`;
    const strictHits = (rawText.match(STRICT_RE) || []).length;
    const flexHits = (rawText.match(FLEX_RE) || []).length;
    const grade = rawGrade;
    const safeUrl = (row.source_url && /^https?:\/\//i.test(String(row.source_url).trim())) ? String(row.source_url).trim() : '';
    const domain = extractDomain(safeUrl);
    const sourceDate = row.source_date ? String(row.source_date).slice(0, 10) : '';
    if (domain) directLinkCount += 1;
    strictTotal += strictHits;
    const score = Math.max(28, Math.min(96, 66 + flexHits * 7 - strictHits * 6 + (grade === 'A' ? 6 : 0) + (domain ? 4 : 0)));
    flexSum += score;
    const isDanger = strictHits >= 2 || score <= 54;
    const isWarn = !isDanger && (strictHits >= 1 || score <= 70);
    if (isDanger) dangerCount += 1;
    return {
      ...dim,
      row,
      covered: true,
      grade,
      domain,
      sourceDate,
      score,
      severity: isDanger ? 'danger' : (isWarn ? 'warn' : 'safe'),
      severityLabel: isDanger ? '红线密集' : (isWarn ? '有前提条件' : '透明友善'),
      alertText: extractKeyAlert(row.answer),
      excerpt: String(row.answer || '').slice(0, 130) + (String(row.answer || '').length > 130 ? '…' : '')
    };
  });
  const totalDims = orderedDims.length;
  const transparencyScore = coveredCount
    ? Math.min(100, Math.round((coveredCount / totalDims) * 52 + (directLinkCount / totalDims) * 32 + ((flexSum / coveredCount) / 100) * 16))
    : 0;
  const avgScore = coveredCount ? Math.round(flexSum / coveredCount) : 0;
  const stamp = !coveredCount
    ? { text: '档案待补', tone: 'muted', summary: `公开条款库暂未收录「${school}」的核心条文，不编造外校数据。` }
    : dangerCount >= 3
      ? { text: '红线密集', tone: 'danger', summary: `检出 ${dangerCount} 项高约束校规红线，办事与选课前务必逐项对照官网原文。` }
      : transparencyScore >= 78
        ? { text: '透明友善', tone: 'safe', summary: `已直链 ${directLinkCount}/${totalDims} 项官方原文，条款清晰度和可核验度位居前列。` }
        : { text: '常规口径', tone: 'warn', summary: `已收录 ${coveredCount}/${totalDims} 项校规，部分关键节点需二次核对院系本学期通知。` };
  return {
    school,
    profile,
    totalDims,
    coveredCount,
    directLinkCount,
    dangerCount,
    strictTotal,
    transparencyScore,
    avgScore,
    stamp,
    items,
    generatedAt: new Date().toISOString().slice(0, 10)
  };
}
export function compareCampusPassports(passA, passB) {
  if (!passA || !passB) return null;
  const mapB = new Map((passB.items || []).map(it => [it.id, it]));
  let winsA = 0;
  let winsB = 0;
  let comparableCount = 0;
  const diffs = (passA.items || []).map(a => {
    const b = mapB.get(a.id) || { ...a, covered: false, score: 0, severity: 'missing', severityLabel: '暂未收录', alertText: '暂未收录', domain: '', row: null };
    const bothCovered = a.covered && b.covered;
    let edge = 'uncomparable';
    let edgeLabel = '单方留白';
    if (bothCovered) {
      comparableCount += 1;
      const delta = a.score - b.score;
      if (Math.abs(delta) <= 4) { edge = 'tie'; edgeLabel = '口径相近'; }
      else if (delta > 0) { edge = 'a'; winsA += 1; edgeLabel = `${passA.school}更宽松`; }
      else { edge = 'b'; winsB += 1; edgeLabel = `${passB.school}更宽松`; }
    } else if (!a.covered && !b.covered) {
      edgeLabel = '双校均未收录';
    }
    return {
      id: a.id,
      label: a.label,
      simId: a.simId,
      query: a.query,
      a,
      b,
      delta: bothCovered ? a.score - b.score : 0,
      edge,
      edgeLabel
    };
  });
  const scoreGap = passA.transparencyScore - passB.transparencyScore;
  const isCloseScore = Math.abs(scoreGap) <= 3;
  const winnerKey = !passA.coveredCount && !passB.coveredCount
    ? 'none'
    : (isCloseScore
      ? (winsA === winsB ? 'tie' : (winsA > winsB ? 'a' : 'b'))
      : (scoreGap > 0 ? 'a' : 'b'));
  const verdict = winnerKey === 'none'
    ? { winner: 'none', badge: '双校待补', summary: '公开库暂未收录两校核心条文，严禁编造对比结论。' }
    : winnerKey === 'tie'
      ? { winner: 'tie', badge: '势均力敌', summary: `${passA.school}（${passA.transparencyScore} 分）与 ${passB.school}（${passB.transparencyScore} 分）透明度与约束度接近，差异集中在具体条款红线。` }
      : winnerKey === 'a'
        ? { winner: 'a', badge: `${passA.school.slice(0, 4)}占优`, summary: `${passA.school} 透明指数 ${passA.transparencyScore} 分（胜出 ${winsA} 项），领先 ${passB.school}（${passB.transparencyScore} 分）；共 ${comparableCount} 项同口径可比。` }
        : { winner: 'b', badge: `${passB.school.slice(0, 4)}占优`, summary: `${passB.school} 透明指数 ${passB.transparencyScore} 分（胜出 ${winsB} 项），领先 ${passA.school}（${passA.transparencyScore} 分）；共 ${comparableCount} 项同口径可比。` };
  return {
    schoolA: passA.school,
    schoolB: passB.school,
    profile: passA.profile,
    passA,
    passB,
    winsA,
    winsB,
    comparableCount,
    verdict,
    diffs,
    generatedAt: passA.generatedAt || new Date().toISOString().slice(0, 10)
  };
}
export function formatPassportMarkdown(passport) {
  if (!passport) return '';
  const lines = [
    `【WisdomCampus 本科生校规护照 · ${passport.school}】`,
    `身份视角：${passport.profile.label} · 体检印章：${passport.stamp.text} · 透明指数：${passport.transparencyScore}/100`,
    `官网直达：${passport.directLinkCount}/${passport.totalDims} 项 · 红线密集项：${passport.dangerCount} 项`,
    ''
  ];
  passport.items.forEach((it, idx) => {
    lines.push(`${idx + 1}. [${it.severityLabel}] ${it.label}：${it.alertText}`);
    const safeUrl = /^https?:\/\//i.test(String(it.row?.source_url || '').trim()) ? String(it.row.source_url).trim() : '';
    if (safeUrl) lines.push(`   官网原文：${safeUrl}`);
  });
  lines.push('', '来源：WisdomCampus 365 校公开校规批注本（未收录维度如实留白，绝不编造）');
  return lines.join('\n');
}
export function formatPassportPkMarkdown(pk) {
  if (!pk) return '';
  const lines = [
    `【WisdomCampus 双校 8 维校规护照 PK · ${pk.schoolA} vs ${pk.schoolB}】`,
    `裁决：${pk.verdict.badge} · 透明指数 ${pk.passA.transparencyScore} vs ${pk.passB.transparencyScore} · 胜出维度 ${pk.winsA} : ${pk.winsB}`,
    pk.verdict.summary,
    ''
  ];
  pk.diffs.forEach((d, idx) => {
    lines.push(`${idx + 1}. ${d.label}（${d.edgeLabel}）`);
    lines.push(`   · ${pk.schoolA} [${d.a.severityLabel}${d.a.score ? ` ${d.a.score}` : ''}]：${d.a.alertText}`);
    lines.push(`   · ${pk.schoolB} [${d.b.severityLabel}${d.b.score ? ` ${d.b.score}` : ''}]：${d.b.alertText}`);
  });
  lines.push('', '来源：WisdomCampus 365 校官网真库并行核验（单方未收录维度绝不跨校补填）');
  return lines.join('\n');
}
