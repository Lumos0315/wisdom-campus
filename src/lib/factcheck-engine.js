import { esc } from './bus.js';
import { extractDomain } from './format-utils.js';
import { maskSensitiveInput } from './text-signals.js';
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
function normalizeNumUnit(u = '') {
  const low = String(u || '').toLowerCase();
  if (low === 'w' || low === '瓦' || low === 'kw' || low === '千瓦') return 'w';
  if (low === 'gpa' || low === '绩点') return 'gpa';
  if (low === '天' || low === '工作日' || low === '个工作日') return 'day';
  if (low === '学分') return 'credit';
  if (low === '门') return 'course';
  return low;
}
function extractNumbers(text = '') {
  const nums = [];
  const re = /(\d+(?:\.\d+)?)\s*(kW|KW|kw|千瓦|W|w|瓦|学分|个工作日|工作日|分|%|次|天|小时|年|元|门|绩点|GPA)?/g;
  let m;
  while ((m = re.exec(String(text || ''))) !== null) {
    let val = Number(m[1]);
    if (!Number.isFinite(val)) continue;
    if (val >= 1990 && val <= 2035 && !m[2]) continue;
    const rawUnit = String(m[2] || '').toLowerCase();
    if (rawUnit === 'kw' || rawUnit === '千瓦') val *= 1000;
    nums.push({ raw: m[0], val, unit: normalizeNumUnit(m[2]) });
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
  const cGpa = cText.match(/(?:绩点|GPA)[^\d]{0,6}([0-5](?:\.\d+)?)/i);
  const oGpa = oText.match(/(?:绩点|GPA)[^\d]{0,6}([0-5](?:\.\d+)?)/i);
  if (cGpa && oGpa && Math.abs(Number(cGpa[1]) - Number(oGpa[1])) >= 0.3) {
    return { claimed: `绩点 ${cGpa[1]}`, official: `绩点 ${oGpa[1]}` };
  }
  const cClock = cText.match(/([01]?\d|2[0-4])[:：]([0-5]\d)/);
  const oClock = oText.match(/([01]?\d|2[0-4])[:：]([0-5]\d)/);
  if (cClock && oClock) {
    const cs = `${cClock[1].padStart(2, '0')}:${cClock[2]}`;
    const os = `${oClock[1].padStart(2, '0')}:${oClock[2]}`;
    if (cs !== os) return { claimed: cs, official: os };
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
    { name: '功率/电器限制冲突', claimRe: /(?:放开|允许|直接|可以).{0,10}(?:大功率|吹风机|小太阳|热得快|\d+(?:\.\d+)?\s*(?:[Ww瓦]|kW|KW|kw|千瓦))/, officialRe: /(?:严禁|禁止|不得|不允许|限电|违章电器|大功率)/ },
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
    { name: '助学贷款/资助认定材料冲突', claimRe: /(?:助学金.{0,8}(?:不用证明|人人都能领|随便申请))/, officialRe: /(?:家庭经济困难|认定|评审|公示|证明材料)/ },
    { name: '毕业论文查重/答辩红线冲突', claimRe: /(?:查重.{0,8}(?:30%|40%|50%|随便过|不用查)|论文.{0,6}(?:不用答辩|代写没事))/, officialRe: /(?:查重|重复率|文字复制比|盲审|延期毕业|取消答辩|学术不端)/ },
    { name: '宿舍断电/门禁与夜归处分冲突', claimRe: /(?:通宵不断电|24小时不断电|晚归不登记|随便夜不归宿|翻墙不处分)/, officialRe: /(?:23[:：]00|23[:：]30|断电|熄灯|门禁|晚归|夜不归宿|违纪|通报)/ },
    { name: '奖助学金兼得互斥红线冲突', claimRe: /(?:国家奖学金.{0,10}(?:励志|国励志).{0,8}(?:同时|兼得|叠加)|国奖.{0,8}励志.{0,8}(?:同时|兼得|叠加))/, officialRe: /(?:不可兼得|不得同时|不能同时|互斥|择高|二选一)/ },
    { name: '旷课考勤与学籍处分红线冲突', claimRe: /(?:旷课.{0,8}(?:不会处分|不用管|没事|随便翘)|翘课.{0,6}(?:不记|不扣分|不影响考试))/, officialRe: /(?:旷课|警告|严重警告|记过|取消考试资格|退学|学时|三分之一)/ }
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
  const validTargetRows = (Array.isArray(targetRows) ? targetRows : []).filter(r => {
    if (!r || r.superseded_by) return false;
    if (String(r.effectiveGrade || r.grade || '').toUpperCase() === 'D') return false;
    if (targetSchool && r.school && r.school !== targetSchool) return false;
    return true;
  });
  const validAllRows = (Array.isArray(allSchoolRows) ? allSchoolRows : []).filter(r => r && !r.superseded_by && String(r.effectiveGrade || r.grade || '').toUpperCase() !== 'D');
  const results = [];
  for (let i = 0; i < claims.length; i += 1) {
    const claim = claims[i];
    const kws = extractKeywords(claim);
    let bestTarget = null;
    let bestTargetScore = 0;
    for (const row of validTargetRows) {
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
    for (const row of validAllRows) {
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
  const safeUrl = /^https?:\/\//i.test(String(row?.source_url || '').trim()) ? String(row.source_url).trim() : '';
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
    officialDomain: row ? ((safeUrl ? extractDomain(safeUrl) : '') || row.source_type || defaultDomain) : '',
    officialUrl: safeUrl,
    officialDate: row?.source_date ? String(row.source_date).slice(0, 10) : '',
    row: row || null
  };
}
const safeFcHttpUrl = (u) => {
  const s = String(u || '').trim();
  return /^https?:\/\//i.test(s) ? s : '';
};
export function buildCalibratedReply(report) {
  if (!report || !Array.isArray(report.items)) return { text: '', correctedCount: 0, citationCount: 0 };
  const sch = maskSensitiveInput(report.targetSchool || '本校');
  const lines = [`关于「${sch}」上述说法，经核对官网公开条文后校准如下：`];
  let correctedCount = 0;
  let citationCount = 0;
  for (const it of report.items) {
    if (!it) continue;
    const safeUrl = safeFcHttpUrl(it.officialUrl);
    const safeClaim = maskSensitiveInput(it.claim || '');
    const safeReason = maskSensitiveInput(it.reason || '');
    const safeQuote = maskSensitiveInput(it.officialQuote || '');
    const safeOffSchool = maskSensitiveInput(it.officialSchool || '');
    if (it.status === 'conflict') {
      correctedCount += 1;
      const src = it.officialDomain || safeOffSchool || '官网';
      if (safeUrl) citationCount += 1;
      lines.push(`- [纠偏] 原说法与官网存在冲突（${safeReason}）。${safeQuote ? `官网原文口径：「${safeQuote.slice(0, 110)}」` : '请以官网原文为准'} [来源: ${src}${it.officialDate ? ` ${it.officialDate}` : ''}]`);
    } else if (it.status === 'cross_school') {
      correctedCount += 1;
      if (safeUrl) citationCount += 1;
      lines.push(`- [防串校] 「${safeClaim.slice(0, 40)}」并非 ${sch} 条款，而与「${safeOffSchool}」高度相似，切勿混用外校规则 [来源: ${it.officialDomain || '外校官网'}]`);
    } else if (it.status === 'verified') {
      if (safeUrl) citationCount += 1;
      lines.push(`- [已证实] ${safeClaim} [来源: ${it.officialDomain || sch}]`);
    }
  }
  const refs = Array.from(new Set(report.items.map(it => safeFcHttpUrl(it?.officialUrl)).filter(Boolean))).slice(0, 3);
  if (refs.length) lines.push('', '参考官网链接：', ...refs.map((u, i) => `${i + 1}. ${u}`));
  if (correctedCount === 0 && report.counts?.verified === 0) {
    return { text: '', correctedCount: 0, citationCount: 0 };
  }
  return { text: lines.join('\n'), correctedCount, citationCount };
}
export function buildFactCheckRumorQuickCard(report) {
  if (!report || !Array.isArray(report.items)) return '';
  const flagged = report.items.filter(it => it && (it.status === 'conflict' || it.status === 'cross_school'));
  if (!flagged.length) return '';
  const sch = maskSensitiveInput(report.targetSchool || '本校');
  const lines = [`【辟谣速报 · ${sch}｜可信度 ${report.trustScore}/100】`];
  flagged.slice(0, 3).forEach((it, idx) => {
    if (it.status === 'conflict') {
      const diffPart = it.numericDiff
        ? `网传「${it.numericDiff.claimed}」≠ 官网「${it.numericDiff.official}」`
        : `${it.reason}`;
      lines.push(`${idx + 1}. ❌ ${maskSensitiveInput(diffPart)}`);
    } else {
      lines.push(`${idx + 1}. ⚠️ 疑似串校：原说法实为「${maskSensitiveInput(it.officialSchool || '外校')}」口径，非 ${sch} 现行规定`);
    }
  });
  const firstHit = flagged.find(it => safeFcHttpUrl(it.officialUrl));
  const firstUrl = firstHit ? safeFcHttpUrl(firstHit.officialUrl) : '';
  const firstDom = firstHit?.officialDomain || '';
  if (firstUrl) lines.push(`✅ 官网核验（${firstDom || '学校官网'}）：${firstUrl}`);
  else lines.push(`✅ 建议核对 ${sch} 教务处/学生处官网最新通知`);
  return lines.join('\n');
}
export function formatFactCheckMarkdownReport(report) {
  if (!report) return '';
  return [
    `【WisdomCampus AI 幻觉照妖镜 · ${maskSensitiveInput(report.targetSchool || '目标高校')} 核查报告】`,
    `综合可信度：${report.trustScore}/100（${report.headline}）`,
    '',
    ...(report.items || []).map((it, i) => {
      const safeUrl = safeFcHttpUrl(it?.officialUrl);
      return [
        `${i + 1}. [${it.label}] ${maskSensitiveInput(it.claim || '')}`,
        `   核查结论：${maskSensitiveInput(it.reason || '')}`,
        safeUrl ? `   官网出处：${maskSensitiveInput(it.officialSchool || '')} (${safeUrl})` : ''
      ].filter(Boolean).join('\n');
    })
  ].join('\n');
}
export function formatFactCheckPrintHtml(report) {
  const r = report && typeof report === 'object' ? report : {};
  const sch = esc(maskSensitiveInput(r.targetSchool || '目标高校'));
  const today = new Date().toISOString().slice(0, 10);
  const counts = r.counts || { total: 0, verified: 0, conflict: 0, crossSchool: 0, unverified: 0 };
  const score = Math.max(0, Math.min(100, Number(r.trustScore) || 0));
  const calibrated = (counts.conflict > 0 || counts.crossSchool > 0) ? buildCalibratedReply(r) : { text: '' };
  const itemsHtml = (Array.isArray(r.items) ? r.items : []).map((it, idx) => {
    const st = String(it?.status || 'unverified');
    const safeUrl = safeFcHttpUrl(it?.officialUrl);
    const claimSafe = esc(maskSensitiveInput(it?.claim || ''));
    const reasonSafe = esc(maskSensitiveInput(it?.reason || ''));
    const quoteSafe = esc(maskSensitiveInput(it?.officialQuote || ''));
    const offSch = esc(maskSensitiveInput(it?.officialSchool || ''));
    const numDiffHtml = it?.numericDiff
      ? `<div class="num-diff"><span class="bad">网传 ${esc(maskSensitiveInput(it.numericDiff.claimed || ''))}</span> → <span class="ok">官网 ${esc(maskSensitiveInput(it.numericDiff.official || ''))}</span></div>`
      : '';
    return `<li class="claim-card is-${esc(st)}">
      <div class="card-head"><span class="tag is-${esc(st)}">0${idx + 1} · ${esc(it?.label || '')}</span>${safeUrl ? `<a href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer">${esc(it?.officialDomain || '官网原文')} ↗</a>` : ''}</div>
      <p class="claim-text ${st === 'conflict' ? 'struck' : ''}">「${claimSafe}」</p>
      ${numDiffHtml}
      <p class="reason">${reasonSafe}</p>
      ${quoteSafe ? `<div class="quote"><strong>${offSch}官网原文</strong>${it?.officialDate ? ` · ${esc(it.officialDate)}` : ''}：${quoteSafe}</div>` : ''}
    </li>`;
  }).join('');
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>WisdomCampus AI 幻觉照妖镜辟谣卷 · ${sch} · ${today}</title>
<style>
  @page { size: A4 portrait; margin: 14mm; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 20px; background: #F7F6F2; color: #1A1A18; font: 13px/1.6 "PingFang SC","Microsoft YaHei",system-ui,sans-serif; }
  .sheet { max-width: 860px; margin: 0 auto; background: #FFFDF8; border: 1px solid #DCD7CC; border-radius: 10px; padding: 22px 24px; }
  header { border-bottom: 2px solid #C23B22; padding-bottom: 12px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; }
  h1 { margin: 0 0 4px; font-size: 20px; color: #1A1A18; }
  .meta { font-size: 12px; color: #57534E; }
  .score { text-align: right; }
  .score strong { font-size: 28px; color: #C23B22; font-variant-numeric: tabular-nums; }
  .stats { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
  .pill { padding: 3px 10px; border-radius: 999px; font-size: 12px; background: #F2EFE7; color: #1A1A18; }
  .pill.is-conflict { background: #FCECE8; color: #C23B22; }
  .pill.is-verified { background: #E7F5EC; color: #1B6B3A; }
  .toolbar { margin-bottom: 14px; }
  .print-btn { background: #C23B22; color: #FFF; border: 0; border-radius: 6px; padding: 7px 14px; font-size: 12px; cursor: pointer; }
  ol { list-style: none; padding: 0; margin: 0; display: grid; gap: 10px; }
  .claim-card { border: 1px solid #E5E0D5; border-left: 4px solid #8C857B; border-radius: 8px; padding: 10px 12px; background: #FFF; break-inside: avoid; }
  .claim-card.is-conflict { border-left-color: #C23B22; }
  .claim-card.is-verified { border-left-color: #1B6B3A; }
  .claim-card.is-cross_school { border-left-color: #B45309; }
  .card-head { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; margin-bottom: 4px; }
  .card-head a { color: #C23B22; text-decoration: none; }
  .tag { font-weight: 600; }
  .tag.is-conflict { color: #C23B22; }
  .tag.is-verified { color: #1B6B3A; }
  .tag.is-cross_school { color: #B45309; }
  .claim-text { margin: 4px 0; font-weight: 600; }
  .claim-text.struck { text-decoration: line-through; color: #9A3412; }
  .num-diff { margin: 4px 0; font-size: 12px; }
  .num-diff .bad { color: #C23B22; font-weight: 600; }
  .num-diff .ok { color: #1B6B3A; font-weight: 600; }
  .reason { margin: 4px 0; font-size: 12px; color: #44403C; }
  .quote { margin-top: 6px; padding: 6px 8px; background: #F7F6F2; border-radius: 6px; font-size: 12px; color: #57534E; }
  .calibrated { margin-top: 14px; padding: 12px; background: #F7F6F2; border: 1px solid #DCD7CC; border-radius: 8px; break-inside: avoid; }
  .calibrated pre { margin: 6px 0 0; white-space: pre-wrap; font: 12px/1.6 inherit; color: #1A1A18; }
  footer { margin-top: 14px; padding-top: 10px; border-top: 1px dashed #D6D0C4; font-size: 11px; color: #6B665E; }
  @media print { body { background: #FFF; padding: 0; } .sheet { border: 0; padding: 0; max-width: none; } .toolbar { display: none; } }
</style>
</head>
<body>
  <main class="sheet">
    <header>
      <div><h1>WisdomCampus · AI 幻觉照妖镜辟谣卷</h1><div class="meta">目标高校：${sch} · 核查结论：${esc(maskSensitiveInput(r.headline || ''))} · 核查日期：${today}</div></div>
      <div class="score"><div class="meta">综合可信度</div><strong>${score}</strong><span class="meta">/100</span></div>
    </header>
    <div class="toolbar"><button type="button" class="print-btn" onclick="window.print()">打印 / 另存为 PDF</button></div>
    <div class="stats">
      <span class="pill is-verified">官网证实 ${Number(counts.verified) || 0}</span>
      <span class="pill is-conflict">与本校冲突 ${Number(counts.conflict) || 0}</span>
      <span class="pill">疑似串校 ${Number(counts.crossSchool) || 0}</span>
      <span class="pill">无公开依据 ${Number(counts.unverified) || 0}</span>
    </div>
    <ol>${itemsHtml || '<li class="claim-card">暂无核查断言。</li>'}</ol>
    ${calibrated.text ? `<section class="calibrated"><strong>去幻觉 · 官网校准版安全答复</strong><pre>${esc(calibrated.text)}</pre></section>` : ''}
    <footer>本辟谣卷由 WisdomCampus（智识校园）对照 365 校官网真库生成；所有敏感信息已在本地脱敏，未收录条款绝不编造。</footer>
  </main>
</body>
</html>`;
}
