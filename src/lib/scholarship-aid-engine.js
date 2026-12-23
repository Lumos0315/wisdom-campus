import { extractDomain } from './format-utils.js';
import { normalizeGrade } from './grading.js';
import { maskSensitiveInput } from './text-signals.js';

const safeHttpUrl = (u) => {
  const s = String(u || '').trim();
  return /^https?:\/\//i.test(s) ? s : '';
};

export const SCHOLARSHIP_PROFILE_STORAGE_KEY = 'wc-scholarship-profile-v18';

export const DEFAULT_AID_PROFILE = {
  grade: '大二',
  gpa: 3.62,
  rankPct: 8,
  failedCount: 0,
  familyTier: 'special',
  tuitionAnnual: 5200,
  hasNationalAward: false,
  workStudyHoursMonth: 24,
  hasDisciplineRecord: false
};

export const AID_PRESETS = [
  {
    id: 'aid-max',
    label: '困难生全额叠加顶配',
    desc: '大二 + 前 8% + 特别困难 + 勤工助学，自动识别国奖/国励志互斥并取最优组合',
    profile: { grade: '大二', gpa: 3.68, rankPct: 8, failedCount: 0, familyTier: 'special', tuitionAnnual: 5400, hasNationalAward: true, workStudyHoursMonth: 32, hasDisciplineRecord: false }
  },
  {
    id: 'top-scholar',
    label: '大三学霸冲刺国奖',
    desc: 'GPA 3.92 + 专业前 3% + 0 挂科 + 国赛获奖，冲击国家奖学金 10,000 元',
    profile: { grade: '大三', gpa: 3.92, rankPct: 3, failedCount: 0, familyTier: 'none', tuitionAnnual: 5200, hasNationalAward: true, workStudyHoursMonth: 0, hasDisciplineRecord: false }
  },
  {
    id: 'freshman-green',
    label: '大一新生绿色通道',
    desc: '大一特别困难新生：诚实提示暂不可申国奖/国励志，优先走绿色通道 + 助学贷款 + 国家助学金',
    profile: { grade: '大一', gpa: 3.2, rankPct: 25, failedCount: 0, familyTier: 'special', tuitionAnnual: 5800, hasNationalAward: false, workStudyHoursMonth: 20, hasDisciplineRecord: false }
  },
  {
    id: 'gpa-recover',
    label: '挂科 1 门保底资助',
    desc: '有 1 门挂科触发奖学金红线，自动切换至国家助学金 + 贴息贷款 + 勤工助学合规保底',
    profile: { grade: '大二', gpa: 2.65, rankPct: 52, failedCount: 1, familyTier: 'general', tuitionAnnual: 5200, hasNationalAward: false, workStudyHoursMonth: 28, hasDisciplineRecord: false }
  }
];

export const AID_PROGRAMS = [
  {
    id: 'national_scholarship',
    name: '国家奖学金',
    category: 'grant',
    baseAmount: 10000,
    monthWindow: '9 月下—10 月上',
    conflictGroup: 'national_top',
    keywords: ['国家奖学金', '国奖', '奖学金']
  },
  {
    id: 'national_inspirational',
    name: '国家励志奖学金',
    category: 'grant',
    baseAmount: 6000,
    monthWindow: '9 月下—10 月中',
    conflictGroup: 'national_top',
    keywords: ['国家励志奖学金', '励志奖学金', '奖学金']
  },
  {
    id: 'school_merit',
    name: '校级综合 / 学业奖学金',
    category: 'grant',
    baseAmount: 2000,
    monthWindow: '10 月—11 月',
    conflictGroup: 'school_merit',
    keywords: ['校级奖学金', '综合奖学金', '学业奖学金', '一等奖学金', '奖学金评定']
  },
  {
    id: 'national_grant',
    name: '国家助学金',
    category: 'grant',
    baseAmount: 3700,
    monthWindow: '9 月—10 月（按月或分学期发放）',
    conflictGroup: '',
    keywords: ['国家助学金', '助学金', '家庭经济困难', '资助']
  },
  {
    id: 'tuition_waiver',
    name: '绿色通道 / 学费减免 / 临时补助',
    category: 'grant',
    baseAmount: 2000,
    monthWindow: '8 月末—9 月开学季',
    conflictGroup: '',
    keywords: ['绿色通道', '学费减免', '缓交学费', '临时困难补助', '家庭经济困难']
  },
  {
    id: 'work_study',
    name: '校内勤工助学津贴（按 8 个在校月测算）',
    category: 'work',
    baseAmount: 3840,
    monthWindow: '每学期开学第 1—3 周招新',
    conflictGroup: '',
    keywords: ['勤工助学', '勤工俭学', '助管', '助教']
  },
  {
    id: 'student_loan',
    name: '国家助学贷款（在校全额贴息）',
    category: 'loan',
    baseAmount: 20000,
    monthWindow: '7 月—9 月（生源地 / 校园地）',
    conflictGroup: '',
    keywords: ['助学贷款', '生源地信用助学贷款', '校园地', '贴息']
  }
];

export function normalizeAidProfile(raw = {}) {
  const clamp = (val, min, max, fallback) => {
    if (val === '' || val === null || val === undefined || (typeof val === 'string' && !val.trim())) return fallback;
    const n = Number(val);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };
  const validGrades = ['大一', '大二', '大三', '大四'];
  const validTiers = ['none', 'general', 'special'];
  return {
    grade: validGrades.includes(raw.grade) ? raw.grade : DEFAULT_AID_PROFILE.grade,
    gpa: Number(clamp(raw.gpa, 0, 5, DEFAULT_AID_PROFILE.gpa).toFixed(2)),
    rankPct: Math.round(clamp(raw.rankPct, 1, 100, DEFAULT_AID_PROFILE.rankPct)),
    failedCount: Math.round(clamp(raw.failedCount, 0, 20, DEFAULT_AID_PROFILE.failedCount)),
    familyTier: validTiers.includes(raw.familyTier) ? raw.familyTier : DEFAULT_AID_PROFILE.familyTier,
    tuitionAnnual: Math.round(clamp(raw.tuitionAnnual, 0, 30000, DEFAULT_AID_PROFILE.tuitionAnnual)),
    hasNationalAward: Boolean(raw.hasNationalAward),
    workStudyHoursMonth: Math.round(clamp(raw.workStudyHoursMonth, 0, 40, DEFAULT_AID_PROFILE.workStudyHoursMonth)),
    hasDisciplineRecord: Boolean(raw.hasDisciplineRecord)
  };
}

export function extractAidOfficialSignals(text = '') {
  const s = String(text || '');
  const amountMatches = [...s.matchAll(/(\d{3,5})\s*元/g)].map(m => Number(m[1])).filter(n => n >= 500 && n <= 30000);
  const rankMatch = s.match(/(?:前|不超过)\s*(\d{1,2})\s*%/);
  const hourlyMatch = s.match(/(?:每小时|时薪)[^\d]{0,8}(\d{2})\s*元/);
  const nonStackable = /(?:不可兼得|不得同时享受|不能同时获得|就高不兼得|不可重复)/.test(s);
  const zeroFailRequired = /(?:无不及格|不得有不及格|无挂科|全部及格)/.test(s);
  return {
    amounts: Array.from(new Set(amountMatches)).sort((a, b) => b - a),
    rankMaxPct: rankMatch ? Number(rankMatch[1]) : null,
    hourlyWage: hourlyMatch ? Number(hourlyMatch[1]) : null,
    nonStackable,
    zeroFailRequired
  };
}

function matchProgramRow(prog, schoolRows = [], targetSchool = '') {
  const rows = Array.isArray(schoolRows) ? schoolRows : [];
  const cleanTarget = String(targetSchool || '').trim();
  let best = null;
  let bestScore = 0;
  for (const r of rows) {
    if (!r || r.superseded_by) continue;
    if (normalizeGrade(r.effectiveGrade || r.grade) === 'D') continue;
    const rowSchool = String(r.school || '').trim();
    if (cleanTarget && rowSchool && rowSchool !== cleanTarget) continue;
    const title = String(r.title || '');
    const body = String(r.answer || '');
    let score = 0;
    for (const kw of prog.keywords) {
      if (title.includes(kw)) score += 6;
      else if (body.includes(kw)) score += 2;
    }
    if (score > 0 && safeHttpUrl(r.source_url)) score += 2;
    if (score > bestScore) {
      bestScore = score;
      best = r;
    }
  }
  return bestScore >= 4 ? best : null;
}

function evaluateProgram(prog, profile, row) {
  const rawText = row ? `${row.title || ''} ${row.answer || ''}` : '';
  const sig = extractAidOfficialSignals(rawText);
  const isFreshman = profile.grade === '大一';
  const isNeed = profile.familyTier !== 'none';
  const isSpecialNeed = profile.familyTier === 'special';
  const officialUrl = row ? safeHttpUrl(row.source_url) : '';
  const domain = officialUrl ? extractDomain(officialUrl) : '';
  const sourceDate = row?.source_date ? String(row.source_date).slice(0, 10) : '';

  const base = {
    id: prog.id,
    name: prog.name,
    category: prog.category,
    monthWindow: prog.monthWindow,
    conflictGroup: prog.conflictGroup,
    hasOfficialRow: Boolean(row),
    officialTitle: row?.title || '',
    officialUrl,
    officialDomain: domain,
    sourceDate,
    officialRow: row || null,
    nonStackableMentioned: sig.nonStackable
  };

  if (prog.id === 'national_scholarship') {
    const amount = sig.amounts.find(a => a === 10000 || a === 8000) || 10000;
    if (isFreshman) {
      return { ...base, eligible: false, status: 'ineligible', amount: 0, potentialAmount: amount, reason: '国家奖学金仅面向二年级及以上全日制本科生，大一新生不可申请。', action: '大一优先打牢专业前 10% 绩点与国赛/科研背书，大二秋季直接冲刺。' };
    }
    if (profile.hasDisciplineRecord) {
      return { ...base, eligible: false, status: 'ineligible', amount: 0, potentialAmount: amount, reason: '存在未解除违纪处分，触发国家奖学金一票否决。', action: '先向学工部核实处分解除条件与最短观察期。' };
    }
    if (profile.failedCount > 0) {
      return { ...base, eligible: false, status: 'ineligible', amount: 0, potentialAmount: amount, reason: `本学年存在 ${profile.failedCount} 门挂科，不符合国奖无不及格硬条件。`, action: '尽快完成重修清零，下一学年恢复参评资格。' };
    }
    const maxRank = sig.rankMaxPct && sig.rankMaxPct <= 15 ? sig.rankMaxPct : 10;
    if (profile.rankPct <= maxRank) {
      return { ...base, eligible: true, status: 'eligible', amount, potentialAmount: amount, reason: `排名专业前 ${profile.rankPct}%（≤前 ${maxRank}%）且 0 挂科，符合国家奖学金核心门槛（2024 秋季起全国标准 10,000 元/年）。`, action: '提前整理成绩单、竞赛获奖证书与社会实践证明，准备学院答辩 PPT。' };
    }
    if (profile.rankPct <= 30 && profile.hasNationalAward) {
      return { ...base, eligible: true, status: 'conditional', amount, potentialAmount: amount, reason: `排名前 ${profile.rankPct}%（10%–30% 区间）且具备国家级竞赛/科研突出表现，符合国家奖学金破格推荐条件。`, action: '向学院奖助评审小组提交国家级成果原件与导师推荐信，走破格评审通道。' };
    }
    return { ...base, eligible: false, status: 'ineligible', amount: 0, potentialAmount: amount, reason: `当前排名前 ${profile.rankPct}%，距国奖常规前 ${maxRank}%（或前 30% + 突出成果）仍有差距。`, action: '建议先锁定校级奖学金或国家励志奖学金，同时冲刺高权重学科竞赛。' };
  }

  if (prog.id === 'national_inspirational') {
    const amount = sig.amounts.find(a => a === 6000 || a === 5000) || 6000;
    if (!isNeed) {
      return { ...base, eligible: false, status: 'ineligible', amount: 0, potentialAmount: amount, reason: '国家励志奖学金要求通过学校家庭经济困难认定，当前档案为非困难生。', action: '若家庭突发变故，可随时向学院申请临时困难认定。' };
    }
    if (isFreshman) {
      return { ...base, eligible: false, status: 'ineligible', amount: 0, potentialAmount: amount, reason: '国家励志奖学金面向二年级及以上家庭经济困难且品学兼优学生，大一暂不可申。', action: '大一先完成困难认定并申请国家助学金，大二起参评国励志。' };
    }
    if (profile.hasDisciplineRecord || profile.failedCount > 0) {
      return { ...base, eligible: false, status: 'ineligible', amount: 0, potentialAmount: amount, reason: '存在挂科或违纪记录，暂不符合国家励志奖学金评选要求。', action: '本学年可先依赖国家助学金与勤工助学保底，下学年清零挂科后再申。' };
    }
    const rankLimit = sig.rankMaxPct && sig.rankMaxPct >= 15 && sig.rankMaxPct <= 40 ? sig.rankMaxPct : 25;
    if (profile.rankPct <= rankLimit) {
      return { ...base, eligible: true, status: 'eligible', amount, potentialAmount: amount, reason: `已认定困难 + 排名前 ${profile.rankPct}%（≤前 ${rankLimit}%）+ 0 挂科，符合国家励志奖学金门槛（2024 秋季起标准 6,000 元/年）。`, action: '注意：同一学年国家励志奖学金与国家奖学金不可兼得，系统已自动为你计算最优组合。' };
    }
    return { ...base, eligible: false, status: 'ineligible', amount: 0, potentialAmount: amount, reason: `排名前 ${profile.rankPct}% 略低于多数高校国励志前 ${rankLimit}% 门槛。`, action: '下学期将绩点拉进专业前 25% 即可解锁 6,000 元/年。' };
  }

  if (prog.id === 'school_merit') {
    if (profile.hasDisciplineRecord || profile.failedCount > 0) {
      return { ...base, eligible: false, status: 'ineligible', amount: 0, potentialAmount: 3000, reason: '存在挂科或违纪处分，通常取消本学年校级综合奖学金评定资格。', action: '核对本校是否设有单科优秀奖或进步奖（部分高校允许单独申报）。' };
    }
    if (isFreshman) {
      return { ...base, eligible: false, status: 'conditional', amount: 0, potentialAmount: 2000, reason: '校级综合奖学金通常按上一学年成绩评定，大一新生需关注本校“新生优秀奖学金”。', action: '咨询招生办或学工处确认高考排名对应的入学新生奖学金。' };
    }
    let tierName = '校级三等奖学金';
    let amount = 800;
    if (profile.rankPct <= 8) { tierName = '校级一等奖学金'; amount = 3000; }
    else if (profile.rankPct <= 20) { tierName = '校级二等奖学金'; amount = 1500; }
    else if (profile.rankPct <= 35) { tierName = '校级三等奖学金'; amount = 800; }
    else {
      return { ...base, eligible: false, status: 'ineligible', amount: 0, potentialAmount: 1500, reason: `当前排名前 ${profile.rankPct}%，暂未进入校级奖学金常规获奖区间（一般前 35%）。`, action: '提升必修课绩点并积累综测加分项（志愿服务、学科竞赛、学生工作）。' };
    }
    return {
      ...base,
      name: `校级综合奖学金（预估：${tierName}）`,
      eligible: true,
      status: 'eligible',
      amount,
      potentialAmount: amount,
      reason: `排名前 ${profile.rankPct}% 且 0 挂科，预计落入${tierName}区间（参考 ${amount.toLocaleString('zh-CN')} 元；具体以本校当学年预算为准）。`,
      action: sig.nonStackable ? '本校条文提示奖学金存在“不可兼得/就高发放”条款，若获国奖/国励志可能仅发荣誉证书。' : '开学初核对学院综测加分公示表，确认竞赛与志愿时长未漏登。'
    };
  }

  if (prog.id === 'national_grant') {
    if (!isNeed) {
      return { ...base, eligible: false, status: 'ineligible', amount: 0, potentialAmount: 3700, reason: '国家助学金专项资助家庭经济困难学生，非困难认定暂不可申请。', action: '若确实存在经济压力，可在 9 月困难认定窗口提交《家庭经济困难学生认定申请表》。' };
    }
    const amount = isSpecialNeed ? 4500 : 3200;
    return {
      ...base,
      name: `国家助学金（${isSpecialNeed ? '一档·特别困难参考' : '二档·一般困难参考'}）`,
      eligible: true,
      status: 'eligible',
      amount,
      potentialAmount: amount,
      reason: `已认定${isSpecialNeed ? '特别困难' : '一般困难'}，大一至大四均可申请，且**不与国家奖学金/国家励志奖学金互斥**（2024 秋季起全国平均提标至 3,700 元/年）。`,
      action: '每年 9 月按时完成学院困难认定复核，确保银行一卡通状态正常以便按月/分期发放。'
    };
  }

  if (prog.id === 'tuition_waiver') {
    if (!isSpecialNeed) {
      return { ...base, eligible: false, status: 'ineligible', amount: 0, potentialAmount: 2000, reason: '学费减免与绿色通道主要面向特别困难、建档立卡、孤儿或低保家庭学生。', action: '一般困难生如遇突发灾害或重病，可申请学校“临时困难补助”。' };
    }
    const amount = Math.min(profile.tuitionAnnual, 2000);
    return {
      ...base,
      eligible: true,
      status: 'conditional',
      amount,
      potentialAmount: amount,
      reason: '特别困难身份可走入学「绿色通道」先缓交学费报到，并叠加申请校内学费减免或路费/冬衣专项补助（参考折合 2,000 元/年）。',
      action: '报到前准备好低保/脱贫/困难佐证材料，到校直接前往“绿色通道”专窗办理。'
    };
  }

  if (prog.id === 'work_study') {
    const hrs = Math.min(40, profile.workStudyHoursMonth);
    if (hrs <= 0) {
      return { ...base, eligible: false, status: 'ineligible', amount: 0, potentialAmount: 3840, reason: '当前计划勤工助学工时为 0 小时/月。', action: '如需增加稳定现金流，可申请图书馆、教务处或学院助管岗（每月 ≤40 小时）。' };
    }
    const hourly = sig.hourlyWage && sig.hourlyWage >= 12 && sig.hourlyWage <= 35 ? sig.hourlyWage : 20;
    const annual = hrs * hourly * 8;
    return {
      ...base,
      eligible: true,
      status: 'eligible',
      amount: annual,
      potentialAmount: annual,
      reason: `按每月 ${hrs} 小时（符合教育部 ≤40 小时/月护栏）× 参考时薪 ${hourly} 元 × 8 个在校月测算，年收入约 ${annual.toLocaleString('zh-CN')} 元，可与全部奖助学金叠加。`,
      action: '优先申请校内官方勤工助学中心岗位（家庭困难生通常优先录用），严防校外非法付费兼职。'
    };
  }

  // student_loan
  const loanMax = 20000;
  const recommendedLoan = isNeed ? Math.min(loanMax, Math.max(profile.tuitionAnnual + 1200, 8000)) : 0;
  if (!isNeed) {
    return { ...base, eligible: false, status: 'ineligible', amount: 0, potentialAmount: loanMax, reason: '国家助学贷款面向家庭经济困难学生（本专科最高 20,000 元/年，在校全额贴息）。', action: '若家庭临时周转困难，也可凭困难说明向生源地县级资助中心申请。' };
  }
  return {
    ...base,
    eligible: true,
    status: 'eligible',
    amount: recommendedLoan,
    potentialAmount: loanMax,
    reason: `符合生源地/校园地国家助学贷款条件（最高可贷 20,000 元/年，在校期间财政全额贴息；按学费 ${profile.tuitionAnnual.toLocaleString('zh-CN')} 元 + 住宿费建议申贷 ${recommendedLoan.toLocaleString('zh-CN')} 元），与所有奖助学金完全兼容。`,
    action: '7–9 月在户籍地教育局学生资助管理中心（或国家开发银行线上系统）办理生源地贷款，开学将回执码交给学校即可抵扣学费。'
  };
}

export function runScholarshipAidAudit({ school = '', profile = {}, schoolRows = [] } = {}) {
  const norm = normalizeAidProfile(profile);
  const rows = Array.isArray(schoolRows) ? schoolRows : [];
  const cleanSchool = String(school || '').trim();
  const items = AID_PROGRAMS.map(prog => evaluateProgram(prog, norm, matchProgramRow(prog, rows, cleanSchool)));

  // Exact Mutual Exclusion Solver
  const conflicts = [];
  const excludedIds = new Set();
  let conflictSavedDelta = 0;

  const natSch = items.find(i => i.id === 'national_scholarship');
  const natIns = items.find(i => i.id === 'national_inspirational');
  const schMerit = items.find(i => i.id === 'school_merit');

  if (natSch?.eligible && natIns?.eligible) {
    excludedIds.add('national_inspirational');
    conflictSavedDelta += Math.max(0, natSch.amount - natIns.amount);
    conflicts.push({
      code: 'NAT_MUTEX',
      title: '国家奖学金 vs 国家励志奖学金互斥（已自动选优）',
      detail: `同一学年不可兼得国奖（${natSch.amount.toLocaleString('zh-CN')} 元）与国励志（${natIns.amount.toLocaleString('zh-CN')} 元）。系统已自动优先保留国家奖学金，比单申国励志多拿 ${(natSch.amount - natIns.amount).toLocaleString('zh-CN')} 元；若国奖差额落选，务必在同批次转报国励志保底。`
    });
  }

  if (schMerit?.eligible && (natSch?.eligible || natIns?.eligible)) {
    const topName = natSch?.eligible ? '国家奖学金' : '国家励志奖学金';
    if (schMerit.nonStackableMentioned) {
      excludedIds.add('school_merit');
      conflicts.push({
        code: 'SCHOOL_MUTEX',
        title: `校级奖学金与${topName}触发本校「就高不兼得」`,
        detail: `本校公开条文明确提到不可兼得/就高发放，系统已将校级奖学金从可叠加现金中剔除，避免虚高估算（部分高校仍会保留校级荣誉称号）。`
      });
    } else {
      conflicts.push({
        code: 'SCHOOL_MUTEX_HINT',
        title: `核实提示：确认本校校级奖学金是否可与${topName}兼得`,
        detail: `约 60% 高校规定校级综合奖学金与国家级奖学金“荣誉兼得、奖金就高”。当前未在本校库内检测到明确禁兼条款，请以学院当年评优细则为准。`
      });
    }
  }

  const optimalStack = items.map(it => ({
    ...it,
    selectedInOptimal: it.eligible && !excludedIds.has(it.id),
    excludedByMutex: excludedIds.has(it.id)
  }));

  const grantItems = optimalStack.filter(it => it.selectedInOptimal && (it.category === 'grant' || it.category === 'work'));
  const loanItems = optimalStack.filter(it => it.selectedInOptimal && it.category === 'loan');
  const maxGrantTotal = grantItems.reduce((s, it) => s + it.amount, 0);
  const loanTotal = loanItems.reduce((s, it) => s + it.amount, 0);
  const maxWithLoanTotal = maxGrantTotal + loanTotal;
  const officialMatchedCount = items.filter(it => it.hasOfficialRow).length;

  const timeline = [
    { window: '7 月—9 月', task: '办理生源地信用助学贷款（或准备绿色通道材料）', active: norm.familyTier !== 'none' },
    { window: '9 月上旬', task: '提交《家庭经济困难学生认定申请表》完成当学年定档', active: norm.familyTier !== 'none' },
    { window: '9 月中—10 月上', task: '冲刺国家奖学金 / 国家励志奖学金评审与答辩', active: norm.grade !== '大一' && norm.failedCount === 0 },
    { window: '10 月—11 月', task: '核对综测排名，申报校级奖学金与国家助学金', active: true },
    { window: '每学期第 1—3 周', task: '报名校内勤工助学岗位（严守每月 ≤40 小时护栏）', active: norm.workStudyHoursMonth > 0 }
  ];

  return {
    school: school || '未指定高校',
    generatedAt: new Date().toISOString().slice(0, 10),
    profile: norm,
    items: optimalStack,
    conflicts,
    conflictSavedDelta,
    maxGrantTotal,
    loanTotal,
    maxWithLoanTotal,
    officialMatchedCount,
    totalPrograms: items.length,
    timeline
  };
}

export function formatScholarshipAidMarkdown(report) {
  if (!report) return '';
  const p = report.profile || DEFAULT_AID_PROFILE;
  const lines = [
    `# ${report.school} · 奖助学金与勤工助学全额测算方案`,
    `> 生成日期：${report.generatedAt} ｜ 档案：${p.grade} · GPA ${p.gpa} · 专业前 ${p.rankPct}% · 挂科 ${p.failedCount} 门 · 困难档位 ${p.familyTier === 'special' ? '特别困难' : (p.familyTier === 'general' ? '一般困难' : '非困难')}`,
    `> **最高合规无偿奖助 + 勤工总额：¥${report.maxGrantTotal.toLocaleString('zh-CN')} / 年** ｜ 含全额贴息助学贷款可支配资金：**¥${report.maxWithLoanTotal.toLocaleString('zh-CN')} / 年**`,
    ''
  ];
  if (report.conflicts?.length) {
    lines.push('## 互斥冲突检测与选优提示');
    report.conflicts.forEach(c => lines.push(`- **${c.title}**：${c.detail}`));
    lines.push('');
  }
  lines.push('## 7 大资助通道逐项核验');
  report.items.forEach((it, idx) => {
    const tag = it.selectedInOptimal ? `✅ 纳入最优叠加（¥${it.amount.toLocaleString('zh-CN')}）` : (it.excludedByMutex ? '⚡ 互斥已自动舍弃（就高取优）' : '— 暂不符合');
    lines.push(`### ${idx + 1}. ${it.name} · ${tag}`);
    lines.push(`- 申请窗口：${it.monthWindow}`);
    lines.push(`- 核验结论：${it.reason}`);
    lines.push(`- 行动建议：${it.action}`);
    if (it.officialUrl) lines.push(`- 本校官网依据：[${it.officialTitle || '公开条文'}](${it.officialUrl})${it.sourceDate ? `（核验于 ${it.sourceDate}）` : ''}`);
    else lines.push('- 本校依据：暂未检索到本校该项专属公开条文，已按教育部/财政部 2024–2026 国家统一提标标准测算，请以本校资助中心当年通知为准。');
    lines.push('');
  });
  return maskSensitiveInput(lines.join('\n').trim());
}

export function buildScholarshipAidIcs(report, { referenceDate = new Date() } = {}) {
  if (!report) return '';
  const ref = referenceDate instanceof Date && !Number.isNaN(referenceDate.getTime()) ? referenceDate : new Date();
  const refYear = ref.getFullYear();
  const refUtc = Date.UTC(refYear, ref.getMonth(), ref.getDate());
  const pad2 = (n) => String(n).padStart(2, '0');
  const formatYmd = (utcMs) => {
    const dt = new Date(utcMs);
    return `${dt.getUTCFullYear()}${pad2(dt.getUTCMonth() + 1)}${pad2(dt.getUTCDate())}`;
  };
  const resolveNodeDates = (month, day) => {
    let targetYear = refYear;
    const candidateUtc = Date.UTC(refYear, month - 1, day);
    if (refUtc - candidateUtc > 7 * 86400000) targetYear = refYear + 1;
    const startUtc = Date.UTC(targetYear, month - 1, day);
    return { year: targetYear, date: formatYmd(startUtc), endDate: formatYmd(startUtc + 86400000) };
  };
  const schoolLabel = maskSensitiveInput(String(report.school || '本校'));
  const escIcs = (s) => maskSensitiveInput(String(s || '')).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const nodes = [
    { id: 'loan', month: 8, day: 15, title: `${schoolLabel} 生源地助学贷款办理窗口`, desc: '本专科生最高可贷 20,000 元/年，在校期间财政全额贴息。' },
    { id: 'need', month: 9, day: 10, title: `${schoolLabel} 家庭经济困难认定与绿色通道`, desc: '按时提交困难认定材料，解锁国家助学金与学费减免。' },
    { id: 'nat', month: 9, day: 25, title: `${schoolLabel} 国家奖学金 / 国励志评审冲刺`, desc: '注意：国奖与国励志同学年不可兼得，就高申报并备好保底。' },
    { id: 'merit', month: 10, day: 20, title: `${schoolLabel} 校级综合奖学金与国家助学金核对`, desc: '核对综测排名公示与一卡通银行卡状态。' }
  ];
  const dtStamp = `${formatYmd(refUtc)}T000000Z`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//WisdomCampus//Scholarship Aid Maximizer v18//CN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH'
  ];
  nodes.forEach(n => {
    const resolved = resolveNodeDates(n.month, n.day);
    lines.push(
      'BEGIN:VEVENT',
      `UID:wc-aid-${n.id}-${resolved.year}@wisdomcampus.local`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART;VALUE=DATE:${resolved.date}`,
      `DTEND;VALUE=DATE:${resolved.endDate}`,
      `SUMMARY:${escIcs(n.title)}`,
      `DESCRIPTION:${escIcs(`${n.desc}（最高可叠加测算：¥${report.maxGrantTotal}/年）`)}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'TRIGGER:-P3D',
      `DESCRIPTION:${escIcs(`提前 3 天提醒：${n.title}`)}`,
      'END:VALARM',
      'END:VEVENT'
    );
  });
  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

export function formatScholarshipAidPrintHtml(report) {
  if (!report) return '';
  const escH = (s) => maskSensitiveInput(String(s || '')).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rowsHtml = report.items.map(it => `
    <tr>
      <td><strong>${escH(it.name)}</strong><div style="font-size:11px;color:#6E6B63;">${escH(it.monthWindow)}</div></td>
      <td style="font-weight:700;color:${it.selectedInOptimal ? '#157347' : (it.excludedByMutex ? '#9A5B13' : '#6E6B63')};">${it.selectedInOptimal ? `¥${it.amount.toLocaleString('zh-CN')}` : (it.excludedByMutex ? '互斥舍弃' : '暂不符')}</td>
      <td>${escH(it.reason)}<div style="font-size:11px;color:#52504A;margin-top:4px;">建议：${escH(it.action)}</div>${it.officialUrl ? `<div style="font-size:11px;color:#C23B22;margin-top:3px;">官网依据：${escH(it.officialTitle)} (${escH(it.officialUrl)})</div>` : ''}</td>
    </tr>
  `).join('');
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>${escH(report.school)} 奖助学金全额测算方案</title>
  <style>
    body{font-family:"Noto Serif SC","PingFang SC",serif;background:#F7F6F2;color:#1A1A18;margin:0;padding:28px;line-height:1.65;}
    .sheet{max-width:860px;margin:0 auto;background:#FFFDF9;border:1px solid #DFDDD4;padding:28px 32px;}
    .kicker{color:#C23B22;font-size:12px;font-weight:700;letter-spacing:.08em;}
    h1{margin:6px 0 8px;font-size:24px;}
    .kpi-row{display:flex;gap:14px;margin:16px 0;}
    .kpi{flex:1;background:#F7F6F2;border:1px solid #DFDDD4;border-left:4px solid #C23B22;padding:12px 14px;}
    .kpi strong{display:block;font-size:22px;color:#C23B22;font-family:monospace;}
    table{width:100%;border-collapse:collapse;margin-top:14px;font-size:13px;}
    th,td{border:1px solid #DFDDD4;padding:10px;text-align:left;vertical-align:top;}
    th{background:#F2EFE8;}
    @media print{body{background:#fff;padding:0;}.sheet{border:none;}}
  </style></head><body><div class="sheet">
    <div class="kicker">WISDOMCAMPUS · 智识校园 · 奖助学金与勤工助学全额测算批注本</div>
    <h1>${escH(report.school)} 年度合规资助最大化方案</h1>
    <div style="font-size:12px;color:#6E6B63;">生成日期：${escH(report.generatedAt)} ｜ 档案：${escH(report.profile.grade)} · GPA ${escH(report.profile.gpa)} · 排名前 ${escH(report.profile.rankPct)}% · 挂科 ${escH(report.profile.failedCount)} 门</div>
    <div class="kpi-row">
      <div class="kpi"><span style="font-size:12px;">最高合规无偿奖助 + 勤工</span><strong>¥${report.maxGrantTotal.toLocaleString('zh-CN')} / 年</strong></div>
      <div class="kpi"><span style="font-size:12px;">含全额贴息助学贷款</span><strong>¥${report.maxWithLoanTotal.toLocaleString('zh-CN')} / 年</strong></div>
      <div class="kpi"><span style="font-size:12px;">命中本校官网依据</span><strong>${report.officialMatchedCount} / ${report.totalPrograms} 项</strong></div>
    </div>
    ${report.conflicts.length ? `<div style="background:#FFF5F2;border:1px solid #F3C4B8;padding:10px 14px;font-size:13px;margin-bottom:12px;"><strong>互斥冲突检测：</strong>${report.conflicts.map(c => escH(`${c.title}——${c.detail}`)).join('；')}</div>` : ''}
    <table><thead><tr><th style="width:24%;">资助项目与窗口</th><th style="width:14%;">测算金额</th><th>合规核验与行动建议</th></tr></thead><tbody>${rowsHtml}</tbody></table>
  </div></body></html>`;
}
