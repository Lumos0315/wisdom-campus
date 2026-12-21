import { extractDomainSafe, maskSensitiveInput } from './action-kit-engine.js';
export const FACTCHECK_PRESETS = [
  {
    id: 'fc-ai-transfer',
    label: '常见 AI 瞎编：转专业门槛',
    school: '湖南文理学院',
    topicHint: '转专业',
    text: '据我了解，湖南文理学院大一不能申请转专业，必须等到大二下学期且绩点达到 3.8 以上才能报名。申请时需要向教务处提交成绩单和书面申请表，在校期间不限转专业次数。'
  },
  {
    id: 'fc-dorm-watt',
    label: '宿舍群谣言：大功率吹风机',
    school: '武汉大学',
    topicHint: '宿舍吹风机',
    text: '听说武汉大学宿舍今年放开了限制，寝室里可以直接使用 2000W 的大功率吹风机和小太阳。平时宿管也不会检查违禁电器，被查到只是口头提醒不会登记。'
  },
  {
    id: 'fc-cet46',
    label: '新生高频坑：大一考四六级',
    school: '华南农业大学',
    topicHint: '四六级报名',
    text: '所有大一新生入校第一学期都可以直接报考英语四级和六级，而且四级没过 425 分也能同时报六级。报名不需要提前在教务系统核对学籍照片。'
  },
  {
    id: 'fc-defer-exam',
    label: '期末急问：急性生病缓考',
    school: '浙江大学',
    topicHint: '缓考',
    text: '期末考试当天发烧可以不用提前请假，考完试一周后再补交一张普通药店购药小票就能办理缓考。缓考成绩会按补考最高 60 分封顶计算。'
  },
  {
    id: 'fc-scholarship-fail',
    label: '奖学金谣言：挂科补考也能评优',
    school: '复旦大学',
    topicHint: '奖学金 评定',
    text: '听说挂科一两门只要补考及格了，照样可以申报国家奖学金和校一等奖学金，违纪通报也不影响当年评优资格。'
  },
  {
    id: 'fc-baoyan-myth',
    label: '保研谣言：挂科重修且无六级可推免',
    school: '清华大学',
    topicHint: '保研 推免',
    text: '听说只要大三综合排名靠前，就算挂过科重修过且没考过六级也能直接拿到保研推免资格。'
  }
];
const STOP_WORDS = new Set([
  '我们', '你们', '他们', '学校', '大学', '学院', '规定', '可以', '不能', '应该', '需要', '进行',
  '相关', '一般', '通常', '听说', '有人说', '据我了解', '其实', '如果', '但是', '而且', '以及',
  '因为', '所以', '时候', '同学', '学生', '老师', '问题', '情况', '办理', '申请'
]);
export function splitAtomicClaims(rawText = '') {
  const clean = maskSensitiveInput(String(rawText || '').trim())
    .replace(/\r\n/g, '\n')
    .replace(/[•·▪●]\s*/g, '');
  const rawParts = clean
    .split(/(?<=[。！？；\n])/)
    .map(s => s.trim())
    .filter(s => s.length >= 6);
  const claims = [];
  for (const part of rawParts) {
    if (part.length > 56 && /[，,]\s*(?:而且|但是|并且|同时|另外|不过)/.test(part)) {
      const sub = part.split(/(?=[，,]\s*(?:而且|但是|并且|同时|另外|不过))/).map(x => x.replace(/^[，,\s]+/, '').trim()).filter(x => x.length >= 6);
      claims.push(...sub);
    } else { claims.push(part); }
  }
  return claims.slice(0, 10);
}
function extractKeywords(text = '') {
  const src = String(text || '');
  const out = [];
  const seen = new Set();
  const push = (t) => {
    const k = String(t || '').toLowerCase();
    if (k.length < 2 || STOP_WORDS.has(k) || seen.has(k)) return;
    seen.add(k);
    out.push(k);
  };
  const latin = src.match(/[A-Za-z0-9.]{2,}/g) || [];
  latin.forEach(push);
  const zhRuns = src.match(/[\u4e00-\u9fa5]{2,}/g) || [];
  for (const run of zhRuns) {
    for (let i = 0; i <= run.length - 2; i += 1) { push(run.slice(i, i + 2)); }
  }
  return out;
}
function extractPolarity(text = '') {
  const neg = /(?:严禁|禁止|不得|不允许|不能|不可|不予|不开放|未满|不可同时|无需|不用|不会|不限次数|不设)/.test(text);
  const pos = /(?:允许|可以|开放|须|必须|应当|需要|限定|仅限|限制|记过|暂扣|通报|违纪|按实|如实)/.test(text);
  if (/(?:严禁|禁止|不得|不允许|不能|不可|不予|取消|不可同时)/.test(text)) return 'negative';
  if (/(?:不用|无需|不会|不检查|不登记|不限)/.test(text)) return 'lenient';
  if (/(?:允许|可以|开放|直接|放开)/.test(text) && !neg) return 'permissive';
  if (pos) return 'strict';
  return 'neutral';
}
function extractNumbers(text = '') {
  const nums = [];
  const re = /(\d+(?:\.\d+)?)\s*(W|w|瓦|分|%|次|天|小时|工作日|年|元|绩点|GPA)?/g;
  let m;
  while ((m = re.exec(String(text || ''))) !== null) {
    const val = Number(m[1]);
    if (!Number.isFinite(val)) continue;
    if (val >= 1990 && val <= 2035 && !m[2]) continue;
    nums.push({ raw: m[0], val, unit: (m[2] || '').toLowerCase() });
  }
  return nums;
}
function scoreOverlap(claimKeywords, rowText = '') {
  if (!claimKeywords.length || !rowText) return 0;
  const lower = String(rowText).toLowerCase();
  let hits = 0;
  for (const kw of claimKeywords) { if (lower.includes(kw)) hits += 1; }
  return hits / Math.max(1, Math.min(claimKeywords.length, 8));
}
export function findFirstNumericDiff(claim, officialText) {
  const cText = String(claim || '');
  const oText = String(officialText || '');
  const cNums = extractNumbers(cText);
  const oNums = extractNumbers(oText);
  for (const cn of cNums) {
    for (const on of oNums) {
      if (cn.unit && cn.unit === on.unit && Math.abs(cn.val - on.val) / Math.max(1, on.val) >= 0.25) {
        return { claimed: cn.raw, official: on.raw };
      }
    }
  }
  const cGpa = cText.match(/(?:绩点|GPA)[^\d]{0,6}([0-4](?:\.\d+)?)/i);
  const oGpa = oText.match(/(?:绩点|GPA)[^\d]{0,6}([0-4](?:\.\d+)?)/i);
  if (cGpa && oGpa && Math.abs(Number(cGpa[1]) - Number(oGpa[1])) >= 0.3) {
    return { claimed: `绩点 ${cGpa[1]}`, official: `绩点 ${oGpa[1]}` };
  }
  if (/(?:不限.*次数|不限次|多次转|随便转)/.test(cText) && /(?:仅限\s*[一1]\s*次|只能.*(?:一|1)\s*次|原则上.*(?:一|1)\s*次|(?:一|1)\s*次机会)/.test(oText)) {
    return { claimed: '不限次数', official: '仅限 1 次' };
  }
  if (/(?:大一不能|必须等到大二|大二下才能)/.test(cText) && /(?:一年级|大一(?:下|春季|第二学期|可申请|可以|即可|期间))/.test(oText)) {
    return { claimed: '大二才可申请', official: '一年级/大一可申请' };
  }
  return null;
}
export function detectClaimConflict(claim, officialText) {
  const reasons = [];
  const rules = [
    { name: '功率/电器限制冲突', claimRe: /(?:放开|允许|直接|可以).{0,10}(?:大功率|吹风机|小太阳|热得快|\d{3,4}\s*[Ww瓦])/, officialRe: /(?:严禁|禁止|不得|不允许|限电|违章电器|大功率)/ },
    { name: '检查与处分口径冲突', claimRe: /(?:不会检查|不检查|不会登记|只是口头|不处分)/, officialRe: /(?:暂扣|没收|通报|纪律处分|警告|违纪|定期检查|宿管)/ },
    { name: '转专业次数限制冲突', claimRe: /(?:不限.*次数|多次转专业|随便转)/, officialRe: /(?:仅限一次|只能转.*一次|原则上.*一次|一次机会)/ },
    { name: '大一转专业资格冲突', claimRe: /(?:大一不能.*转专业|必须等到大二)/, officialRe: /(?:一年级|大一.*(?:可以|可申请|春季|第二学期))/ },
    { name: '四六级报考门槛冲突', claimRe: /(?:第一学期都可以直接|没过\s*425.*也能.*六级|同时报.*六级|不需要.*核对)/, officialRe: /(?:425|大二|不得同时|先通过四级|四级.*合格|核对)/ },
    { name: '缓考前置手续冲突', claimRe: /(?:不用提前|考完.*补交|普通药店|购药小票)/, officialRe: /(?:考前|考试前|二级甲等|三甲|校医院|诊断证明|病历|教务处|提前)/ },
    { name: '奖学金挂科/违纪红线冲突', claimRe: /(?:挂科.{0,8}(?:照样|也能|可以).{0,8}(?:奖学金|评优)|违纪.{0,6}不影响.*(?:奖学金|评优))/, officialRe: /(?:不得有挂科|无不及格|全部及格|一票否决|取消.*资格|纪律处分|违纪.*不得)/ },
    { name: '体测免测与毕业门槛冲突', claimRe: /(?:体测.{0,8}(?:不参加|不及格).{0,6}不影响毕业|口头请假.{0,6}免测)/, officialRe: /(?:达标|50\s*分|按结业|不能毕业|医院证明|体育部|教务处.*审批)/ },
    { name: '休学审批与考试资格冲突', claimRe: /(?:休学.{0,6}(?:不用办手续|直接参加期末考|正常考试))/, officialRe: /(?:书面申请|教务处.*批准|休学期间不得|不保留.*考试资格|复学)/ },
    { name: '保研/推免挂科与外语门槛冲突', claimRe: /(?:挂过?科.{0,8}(?:重修|补考)?.{0,8}(?:保研|推免)|没(?:过|考).{0,4}六级.{0,6}(?:保研|推免))/, officialRe: /(?:不得有不及格|无挂科|首次考核|六级|425|外语|英语)/ },
    { name: '选课退课截止与学分上限冲突', claimRe: /(?:随时都能退课|期末前.{0,6}退课|选课不限学分)/, officialRe: /(?:退课截止|规定时间|第\s*\d+\s*周|学分上限|最高.*学分)/ },
    { name: '助学贷款/资助认定材料冲突', claimRe: /(?:助学金.{0,8}(?:不用证明|人人都能领|随便申请))/, officialRe: /(?:家庭经济困难|认定|评审|公示|证明材料)/ }
  ];
  for (const r of rules) {
    if (r.claimRe.test(claim) && r.officialRe.test(officialText)) { reasons.push(r.name); }
  }
  const numDiff = findFirstNumericDiff(claim, officialText);
  if (numDiff) reasons.push(`关键数值差异（说法：${numDiff.claimed} vs 官网：${numDiff.official}）`);
  const cPol = extractPolarity(claim);
  const oPol = extractPolarity(officialText);
  if ((cPol === 'lenient' || cPol === 'permissive') && (oPol === 'negative' || oPol === 'strict')) {
    if (reasons.length === 0) reasons.push('语气与官网限制条款相反（原说法偏宽松，官网存在明确限制）');
  } else if (cPol === 'negative' && oPol === 'permissive') { if (reasons.length === 0) reasons.push('与官网允许条件存在出入'); }
  return reasons;
}
export function auditClaimsAgainstCorpus(rawText = '', { targetSchool = '', targetRows = [], allSchoolRows = [] } = {}) {
  const claims = splitAtomicClaims(rawText);
  const results = [];
  for (let i = 0; i < claims.length; i += 1) {
    const claim = claims[i];
    const kws = extractKeywords(claim);
    let bestTarget = null;
    let bestTargetScore = 0;
    for (const row of (targetRows || [])) {
      const fullText = `${row.title || ''} ${row.answer || ''}`;
      const score = scoreOverlap(kws, fullText);
      if (score > bestTargetScore) { bestTargetScore = score; bestTarget = row; }
    }
    if (bestTarget && bestTargetScore >= 0.16) {
      const officialText = `${bestTarget.title || ''} ${bestTarget.answer || ''}`;
      const conflicts = detectClaimConflict(claim, officialText);
      const numericDiff = findFirstNumericDiff(claim, officialText);
      if (conflicts.length > 0) {
        results.push(makeClaimItem(i, claim, 'conflict', '与本校官网冲突', conflicts[0], bestTarget, targetSchool, 180, '学校官网', numericDiff));
        continue;
      }
      if (bestTargetScore >= 0.25) {
        results.push(makeClaimItem(i, claim, 'verified', '本校官网证实', `与 ${bestTarget.school || targetSchool} 公开条文核心要件一致`, bestTarget, targetSchool, 160));
        continue;
      }
    }
    let crossHit = null;
    let crossScore = 0;
    for (const row of (allSchoolRows || [])) {
      if (targetSchool && row.school === targetSchool) continue;
      const score = scoreOverlap(kws, `${row.title || ''} ${row.answer || ''}`);
      if (score > crossScore) { crossScore = score; crossHit = row; }
    }
    if (crossHit && crossScore >= 0.34) {
      results.push(makeClaimItem(
        i, claim, 'cross_school', '疑似串校张冠李戴',
        `「${targetSchool || '本校'}」未见此表述，但与「${crossHit.school}」的公开条款高度相似——通用 AI 或学长可能把外校规定安到了本校头上`,
        crossHit, crossHit.school, 160, '外校官网'
      ));
      continue;
    }
    results.push(makeClaimItem(
      i, claim, 'unverified', '暂无本校公开依据',
      `未在「${targetSchool || '目标高校'}」已收录官网条文中找到直接支撑，切勿仅凭此说法直接操作`,
      null, targetSchool
    ));
  }
  const counts = {
    total: results.length,
    verified: results.filter(r => r.status === 'verified').length,
    conflict: results.filter(r => r.status === 'conflict').length,
    crossSchool: results.filter(r => r.status === 'cross_school').length,
    unverified: results.filter(r => r.status === 'unverified').length
  };
  let trustScore = 100;
  if (counts.total === 0) {
    trustScore = 0;
  } else {
    const penalty = (counts.conflict * 38 + counts.crossSchool * 26 + counts.unverified * 14) / counts.total * 1.35;
    trustScore = Math.max(0, Math.min(100, Math.round(100 - penalty)));
    if (counts.conflict > 0 && trustScore > 55) trustScore = 55;
    if (counts.verified === 0 && counts.conflict > 0) trustScore = Math.min(trustScore, 28);
  }
  const riskLevel = counts.conflict > 0
    ? 'high'
    : (counts.crossSchool > 0 ? 'medium' : (counts.verified > 0 ? 'low' : 'unknown'));
  const headline = counts.conflict > 0
    ? `拦下 ${counts.conflict} 处与本校官网冲突的说法${counts.crossSchool ? `、${counts.crossSchool} 处疑似串校` : ''}`
    : (counts.crossSchool > 0
      ? `发现 ${counts.crossSchool} 处疑似把外校规定安在本校头上`
      : (counts.verified > 0
        ? `核验通过 ${counts.verified} 处，另有 ${counts.unverified} 处需自行向学院确认`
        : '未命中本校公开条文，建议直接核对学校教务/学生处官网'));
  return { targetSchool, trustScore, riskLevel, headline, counts, items: results };
}
function makeClaimItem(idx, claim, status, label, reason, row, fallbackSchool, quoteLen = 160, defaultDomain = '学校官网', numericDiff = null) {
  return {
    id: `fc-${idx + 1}`,
    claim,
    status,
    label,
    reason,
    numericDiff,
    officialQuote: row ? String(row.answer || '').slice(0, quoteLen) : '',
    officialTitle: row?.title || '',
    officialSchool: row?.school || fallbackSchool,
    officialDomain: row ? (extractDomainSafe(row.source_url || '') || row.source_type || defaultDomain) : '',
    officialUrl: row?.source_url || '',
    officialDate: row?.source_date ? String(row.source_date).slice(0, 10) : '',
    row: row || null
  };
}
export function buildCalibratedReply(report) {
  if (!report || !Array.isArray(report.items)) return { text: '', correctedCount: 0, citationCount: 0 };
  const sch = report.targetSchool || '本校';
  const lines = [`关于「${sch}」上述说法，经核对官网公开条文后校准如下：`];
  let correctedCount = 0;
  let citationCount = 0;
  for (const it of report.items) {
    if (it.status === 'conflict') {
      correctedCount += 1;
      const src = it.officialDomain || it.officialSchool || '官网';
      if (it.officialUrl) citationCount += 1;
      lines.push(`- [纠偏] 原说法与官网存在冲突（${it.reason}）。${it.officialQuote ? `官网原文口径：「${it.officialQuote.slice(0, 110)}」` : '请以官网原文为准'} [来源: ${src}${it.officialDate ? ` ${it.officialDate}` : ''}]`);
    } else if (it.status === 'cross_school') {
      correctedCount += 1;
      if (it.officialUrl) citationCount += 1;
      lines.push(`- [防串校] 「${it.claim.slice(0, 40)}」并非 ${sch} 条款，而与「${it.officialSchool}」高度相似，切勿混用外校规则 [来源: ${it.officialDomain || '外校官网'}]`);
    } else if (it.status === 'verified') {
      if (it.officialUrl) citationCount += 1;
      lines.push(`- [已证实] ${it.claim} [来源: ${it.officialDomain || sch}]`);
    }
  }
  const refs = Array.from(new Set(report.items.map(it => it.officialUrl).filter(Boolean))).slice(0, 3);
  if (refs.length) lines.push('', '参考官网链接：', ...refs.map((u, i) => `${i + 1}. ${u}`));
  if (correctedCount === 0 && report.counts?.verified === 0) {
    return { text: '', correctedCount: 0, citationCount: 0 };
  }
  return { text: lines.join('\n'), correctedCount, citationCount };
}
export function formatFactCheckMarkdownReport(report) {
  if (!report) return '';
  return [
    `【WisdomCampus AI 幻觉照妖镜 · ${report.targetSchool || '目标高校'} 核查报告】`,
    `综合可信度：${report.trustScore}/100（${report.headline}）`,
    '',
    ...(report.items || []).map((it, i) => [
      `${i + 1}. [${it.label}] ${it.claim}`,
      `   核查结论：${it.reason}`,
      it.officialUrl ? `   官网出处：${it.officialSchool} (${it.officialUrl})` : ''
    ].filter(Boolean).join('\n'))
  ].join('\n');
}
