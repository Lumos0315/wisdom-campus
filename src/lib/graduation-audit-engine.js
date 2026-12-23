import { extractDomain } from './format-utils.js';
import { normalizeGrade } from './grading.js';
import { maskSensitiveInput } from './text-signals.js';

const safeHttpUrl = (u) => {
  const s = String(u || '').trim();
  return /^https?:\/\//i.test(s) ? s : '';
};

export const GRAD_AUDIT_STORAGE_KEY = 'wc-grad-audit-profile-v17';

export const DEFAULT_STUDENT_PROFILE = {
  grade: '大三',
  gpa: 3.42,
  rankPct: 18,
  failedCredits: 0,
  cet4: 518,
  cet6: 465,
  peScore: 76,
  thesisDupPct: 14,
  hasDisciplineRecord: false
};

export const STUDENT_AUDIT_PRESETS = [
  {
    id: 'baoyan-sprint',
    label: '大三冲刺保研党',
    desc: '高绩点 + 无挂科 + 六级已过，检查本校推免硬杠杠与竞争力',
    profile: { grade: '大三', gpa: 3.86, rankPct: 6, failedCredits: 0, cet4: 592, cet6: 524, peScore: 82, thesisDupPct: 10, hasDisciplineRecord: false }
  },
  {
    id: 'credit-alert',
    label: '大二挂科补救警戒线',
    desc: '累计挂科 11 学分 + 四级未过 + 体测偏低，排查学业警告与学位红线',
    profile: { grade: '大二', gpa: 2.08, rankPct: 78, failedCredits: 11, cet4: 398, cet6: 0, peScore: 54, thesisDupPct: 18, hasDisciplineRecord: false }
  },
  {
    id: 'senior-final',
    label: '大四毕业临门一脚',
    desc: '查重 26% + 体测 48 分 + 曾有 2 学分补考，逐条扫描毕业一票否决项',
    profile: { grade: '大四', gpa: 2.55, rankPct: 55, failedCredits: 2, cet4: 446, cet6: 380, peScore: 48, thesisDupPct: 26, hasDisciplineRecord: false }
  }
];

export const GRAD_AUDIT_DIMENSIONS = [
  { id: 'degree', label: '学位授予与绩点底线', short: '学位绩点', weight: 22, simScenario: 'transfer', keywords: ['学位授予', '学士学位', '平均学分绩点', '绩点', '学位证'] },
  { id: 'credits', label: '挂科重修与学业警告', short: '挂科红线', weight: 22, simScenario: 'defer', keywords: ['学业警告', '退学', '不及格', '重修', '挂科', '补考'] },
  { id: 'cet', label: '四六级与学位/保研挂钩', short: '四六级', weight: 16, simScenario: 'cet', keywords: ['四六级', '大学英语四级', '英语四级', 'CET', '外语水平'] },
  { id: 'pe', label: '体质健康测试毕业红线', short: '体测达标', weight: 14, simScenario: 'pe', keywords: ['体质健康', '体测', '体育测试', '50分', '免测'] },
  { id: 'baoyan', label: '推免保研硬性门槛', short: '推免保研', weight: 14, simScenario: 'baoyan', keywords: ['推荐免试', '推免', '保研', '免试攻读'] },
  { id: 'thesis', label: '毕业论文查重与答辩', short: '毕业论文', weight: 12, simScenario: 'defer', keywords: ['毕业论文', '毕业设计', '查重', '重复率', '文字复制比', '盲审'] }
];

export function normalizeStudentProfile(raw = {}) {
  const clamp = (val, min, max, fallback) => {
    if (val === '' || val === null || val === undefined || (typeof val === 'string' && !val.trim())) return fallback;
    const n = Number(val);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };
  const validGrades = ['大一', '大二', '大三', '大四'];
  return {
    grade: validGrades.includes(raw.grade) ? raw.grade : DEFAULT_STUDENT_PROFILE.grade,
    gpa: Number(clamp(raw.gpa, 0, 5, DEFAULT_STUDENT_PROFILE.gpa).toFixed(2)),
    rankPct: Math.round(clamp(raw.rankPct, 1, 100, DEFAULT_STUDENT_PROFILE.rankPct)),
    failedCredits: Number(clamp(raw.failedCredits, 0, 60, DEFAULT_STUDENT_PROFILE.failedCredits).toFixed(1)),
    cet4: Math.round(clamp(raw.cet4, 0, 710, DEFAULT_STUDENT_PROFILE.cet4)),
    cet6: Math.round(clamp(raw.cet6, 0, 710, DEFAULT_STUDENT_PROFILE.cet6)),
    peScore: Math.round(clamp(raw.peScore, 0, 100, DEFAULT_STUDENT_PROFILE.peScore)),
    thesisDupPct: Math.round(clamp(raw.thesisDupPct, 0, 100, DEFAULT_STUDENT_PROFILE.thesisDupPct)),
    hasDisciplineRecord: Boolean(raw.hasDisciplineRecord)
  };
}

export function matchDimensionOfficialRow(dim, schoolRows = [], targetSchool = '') {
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
    for (const kw of dim.keywords) {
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

export function extractOfficialThresholds(text = '') {
  const s = String(text || '');
  const gpaMatch = s.match(/(?:平均学分绩点|绩点|GPA)[^\d]{0,12}(\d(?:\.\d{1,2})?)/i);
  const creditWarnMatch = s.match(/(?:累计|一学期|单学期)?(?:不及格|挂科|未通过)[^\d]{0,14}(\d{1,2}(?:\.\d)?)\s*学分/);
  const dupMatch = s.match(/(?:查重|重复率|文字复制比|相似比)[^\d]{0,14}(\d{1,2}(?:\.\d)?)\s*%/);
  const peMatch = s.match(/(?:体测|体质健康|测试成绩)[^\d]{0,14}(\d{2})\s*分/);
  const cetDecoupled = /(?:不与|不再与|脱钩|取消)[^。；\n]{0,18}(?:学位|毕业)/.test(s) && /(?:四级|四六级|CET)/i.test(s);
  const cetLinked = /(?:须通过|必须通过|达到|不少于)[^。；\n]{0,18}(?:四级|425)/.test(s) && !cetDecoupled;
  const zeroFailBaoyan = /(?:无不及格|不得有不及格|无挂科|无重修)/.test(s);
  const cet6BaoyanMatch = s.match(/六级[^\d]{0,12}(4\d{2}|5\d{2})/);
  return {
    gpaMin: gpaMatch ? Number(gpaMatch[1]) : null,
    warnCredits: creditWarnMatch ? Number(creditWarnMatch[1]) : null,
    dupMaxPct: dupMatch ? Number(dupMatch[1]) : null,
    peMinScore: peMatch ? Number(peMatch[1]) : null,
    cetDecoupled,
    cetLinked,
    zeroFailBaoyan,
    cet6BaoyanMin: cet6BaoyanMatch ? Number(cet6BaoyanMatch[1]) : null
  };
}

function evaluateSingleDimension(dim, profile, row) {
  const rawText = row ? `${row.title || ''} ${row.answer || ''}` : '';
  const th = extractOfficialThresholds(rawText);
  const sourceUrl = row ? safeHttpUrl(row.source_url) : '';
  const domain = sourceUrl ? extractDomain(sourceUrl) : '';
  const sourceDate = row?.source_date ? String(row.source_date).slice(0, 10) : '';
  const base = {
    id: dim.id,
    label: dim.label,
    short: dim.short,
    weight: dim.weight,
    simScenario: dim.simScenario,
    row,
    domain,
    sourceDate,
    sourceUrl,
    officialExcerpt: row ? String(row.answer || '').slice(0, 160) : '',
    thresholds: th
  };

  if (!row) {
    return {
      ...base,
      status: 'unverified',
      badge: '待核实官网',
      score: 70,
      headline: '本校真库暂未收录该项公开细则（诚实拒判，绝不套用外校）',
      detail: '请以本校教务处/学工部当年最新文件为准，或在首页提交纠错补充本校条款。',
      action: `前往本校教务处官网检索「${dim.keywords[0]}」最新实施细则`
    };
  }

  if (dim.id === 'degree') {
    const gpaMin = th.gpaMin != null && th.gpaMin >= 1.5 && th.gpaMin <= 3.5 ? th.gpaMin : 2.0;
    const minNote = th.gpaMin != null ? `官网明确绩点底线 ${gpaMin}` : '按常规学位绩点底线 2.0 参考（请核对下方原文）';
    if (profile.hasDisciplineRecord) {
      return { ...base, status: 'block', badge: '学位一票否决风险', score: 25, headline: '存在违纪处分记录，极易触发学位授予否决条款', detail: `${minNote}；当前 GPA ${profile.gpa}，但多数高校对未解除的记过及以上处分限制授位。`, action: '立即核对处分解除条件与学位申诉/补授流程，切勿等到大四下学期' };
    }
    if (profile.gpa < gpaMin) {
      return { ...base, status: 'block', badge: '未达绩点红线', score: 30, headline: `当前 GPA ${profile.gpa} 低于底线 ${gpaMin}`, detail: `${minNote}，存在毕业拿不到学士学位证的高风险。`, action: `优先重修高学分低绩点必修课，将 GPA 拉升至 ${gpaMin} 以上` };
    }
    if (profile.gpa < gpaMin + 0.35) {
      return { ...base, status: 'warn', badge: '绩点临界', score: 72, headline: `当前 GPA ${profile.gpa} 略高于底线 ${gpaMin}，缓冲空间偏窄`, detail: `${minNote}，后续任意核心课失手都可能跌破红线。`, action: '下学期严控专业必修课成绩，留出 0.4 以上安全边际' };
    }
    return { ...base, status: 'pass', badge: '学位稳妥', score: 100, headline: `当前 GPA ${profile.gpa} 稳定高于底线 ${gpaMin}`, detail: `${minNote}，且无违纪处分记录。`, action: '继续保持核心课绩点优势' };
  }

  if (dim.id === 'credits') {
    const warnLimit = th.warnCredits != null && th.warnCredits >= 6 && th.warnCredits <= 30 ? th.warnCredits : 12;
    const limNote = th.warnCredits != null ? `官网提及学业警示阈值约 ${warnLimit} 学分` : '按常见 12 学分学业警示线参考（详见官网原文）';
    if (profile.failedCredits >= warnLimit) {
      return { ...base, status: 'block', badge: '触发学业警示红线', score: 20, headline: `累计挂科 ${profile.failedCredits} 学分，已触及 ${warnLimit} 学分高危线`, detail: `${limNote}，可能触发学业警告、降级试读或退学预警。`, action: '立刻制定重修清欠表并联系学业导师/辅导员备案' };
    }
    if (profile.failedCredits > 0) {
      return { ...base, status: 'warn', badge: '存在未清挂科', score: 68, headline: `当前累计挂科 ${profile.failedCredits} 学分（警示线 ${warnLimit} 学分）`, detail: `${limNote}；虽未触及退学线，但会影响推免、评优与按期毕业审查。`, action: '尽早报名跟班重修或补考，确保大四上学期前全部清零' };
    }
    return { ...base, status: 'pass', badge: '零挂科安全', score: 100, headline: '当前累计 0 挂科学分，学业进度健康', detail: `${limNote}，无重修积压。`, action: '继续保持零挂科记录，稳住评优与保研底牌' };
  }

  if (dim.id === 'cet') {
    if (th.cetDecoupled) {
      return { ...base, status: 'pass', badge: '官网已脱钩学位', score: profile.cet6 >= 425 ? 100 : 90, headline: `本校条款显示四级已与学位脱钩（当前四级 ${profile.cet4} / 六级 ${profile.cet6}）`, detail: '不影响正常毕业授位，但六级高分仍是推免夏令营与秋招硬通货。', action: profile.cet6 < 425 ? '建议尽早通过六级 425+ 提升保研/求职竞争力' : '英语硬件已达标' };
    }
    if (th.cetLinked && profile.cet4 < 425) {
      return { ...base, status: 'block', badge: '四级挂钩风险', score: 35, headline: `当前四级 ${profile.cet4} 分（< 425），本校条文存在挂钩要求`, detail: '务必核对本校是否允许校内英语学位考试替代方案。', action: '立刻报名最近一次四级考试，并同步确认校内替代考核窗口' };
    }
    if (profile.cet4 < 425) {
      return { ...base, status: 'warn', badge: '建议尽快过四级', score: 66, headline: `当前四级 ${profile.cet4} 分（未满 425），需确认本校是否提供替代考核`, detail: '即便部分高校已脱钩学位，未过四级仍会限制保研与部分院系评优。', action: '优先拿下四级 425+，再冲六级' };
    }
    return { ...base, status: 'pass', badge: '外语达标', score: profile.cet6 >= 425 ? 100 : 88, headline: `四级 ${profile.cet4} 分已通过${profile.cet6 >= 425 ? `，六级 ${profile.cet6} 分同步达标` : ''}`, detail: '满足绝大多数毕业与基础推免外语门槛。', action: profile.cet6 >= 425 ? '外语成绩具备竞争优势' : '建议冲刺六级 425+ 备战推免/考研复试' };
  }

  if (dim.id === 'pe') {
    const peMin = th.peMinScore != null && th.peMinScore >= 50 && th.peMinScore <= 70 ? th.peMinScore : 50;
    if (profile.peScore < peMin) {
      return { ...base, status: 'block', badge: '体测一票否决红线', score: 22, headline: `体测成绩 ${profile.peScore} 分低于毕业底线 ${peMin} 分`, detail: '教育部及绝大多数高校规定体测不达标按结业/肄业处理，除非经校医院审批免测。', action: '立即确认补测时间；若有伤病史，马上准备三甲医院诊断书走免测审批' };
    }
    if (profile.peScore < 60) {
      return { ...base, status: 'warn', badge: '体测及格预警', score: 70, headline: `体测 ${profile.peScore} 分（在 50–59 临界区间）`, detail: '虽过 50 分结业红线，但部分高校奖学金、三好学生与推免要求体测 60 分以上。', action: '本学年针对性提升 50 米/引体向上/耐力跑，冲上 60 分安全线' };
    }
    return { ...base, status: 'pass', badge: '体测达标', score: 100, headline: `体测成绩 ${profile.peScore} 分，满足毕业与评优要求`, detail: `高于底线 ${peMin} 分，无结业风险。`, action: '按学年如期完成体测打卡即可' };
  }

  if (dim.id === 'baoyan') {
    const cet6Min = th.cet6BaoyanMin || 425;
    const blockers = [];
    if (profile.hasDisciplineRecord) blockers.push('存在违纪处分记录');
    if (profile.failedCredits > 0 && (th.zeroFailBaoyan || profile.failedCredits >= 2)) blockers.push(`存在 ${profile.failedCredits} 学分挂科记录`);
    if (profile.rankPct > 30) blockers.push(`专业排名 ${profile.rankPct}% 偏靠后`);
    if (blockers.length) {
      return { ...base, status: 'block', badge: '保研硬杠杠受阻', score: 28, headline: `推免资格受阻：${blockers.join('、')}`, detail: `当前 GPA ${profile.gpa}（前 ${profile.rankPct}%），需重点核对本校学院推免细则是否允许补考后参评或破格通道。`, action: '同步启动考研/留学/秋招备选方案，避免单一路径踏空' };
    }
    if (profile.rankPct > 15 || profile.cet6 < cet6Min) {
      return { ...base, status: 'warn', badge: '保研边缘冲刺区', score: 72, headline: `专业前 ${profile.rankPct}% / 六级 ${profile.cet6} 分，处于推免冲刺边界`, detail: `多数高校推免名额集中在专业前 10%–20%，且常要求六级 ≥ ${cet6Min} 分。`, action: profile.cet6 < cet6Min ? `优先刷过六级 ${cet6Min}+ 并争取核心科研/竞赛加分` : '冲刺科研论文/A类学科竞赛加分，将综合排名推进前 12%' };
    }
    return { ...base, status: 'pass', badge: '保研强竞争力', score: 98, headline: `GPA ${profile.gpa}（前 ${profile.rankPct}%）+ 零挂科 + 六级 ${profile.cet6} 分，第一梯队稳健`, detail: '核心硬件已满足多数高校推免入围线，可重点准备夏令营与预推免材料。', action: '整理成绩单、排名证明与科研成果，对照学年日历 5–7 月冲刺夏令营' };
  }

  // thesis
  const dupMax = th.dupMaxPct != null && th.dupMaxPct >= 8 && th.dupMaxPct <= 35 ? th.dupMaxPct : 20;
  const dupNote = th.dupMaxPct != null ? `官网明确查重上限 ${dupMax}%` : '按本科常见 20% 查重上限参考（详见官网原文）';
  if (profile.thesisDupPct > dupMax) {
    return { ...base, status: 'block', badge: '查重超红线风险', score: 26, headline: `当前预估查重率 ${profile.thesisDupPct}% 超过上限 ${dupMax}%`, detail: `${dupNote}，超线将直接取消首次答辩资格或触发延期毕业。`, action: '立即对高重复章节进行结构性重写，严禁使用违规降重代写工具' };
  }
  if (profile.thesisDupPct > dupMax - 5) {
    return { ...base, status: 'warn', badge: '查重临界', score: 74, headline: `当前预估查重率 ${profile.thesisDupPct}% 贴近上限 ${dupMax}%`, detail: `${dupNote}，不同检测系统算法差异可能带来 3%–5% 波动。`, action: '提前预留 5% 以上安全缓冲，并核对引用格式规范' };
  }
  return { ...base, status: 'pass', badge: '论文查重安全', score: 100, headline: `预估查重率 ${profile.thesisDupPct}% 稳定低于上限 ${dupMax}%`, detail: `${dupNote}，可安心推进导师审阅与盲审准备。`, action: '按学院节点提交开题、中期与定稿查重材料' };
}

export function runGraduationAudit({ school = '', profile = {}, schoolRows = [] } = {}) {
  const cleanProfile = normalizeStudentProfile(profile);
  const rawSchool = String(school || '').trim();
  const targetSchool = rawSchool || '当前高校';
  const items = GRAD_AUDIT_DIMENSIONS.map(dim => evaluateSingleDimension(dim, cleanProfile, matchDimensionOfficialRow(dim, schoolRows, rawSchool)));

  const gradDims = items.filter(it => it.id !== 'baoyan');
  const gradWeightSum = gradDims.reduce((s, it) => s + it.weight, 0) || 1;
  const graduationScore = Math.round(gradDims.reduce((s, it) => s + it.score * it.weight, 0) / gradWeightSum);

  const baoyanItem = items.find(it => it.id === 'baoyan');
  const baoyanRaw = baoyanItem ? baoyanItem.score : 50;
  const baoyanBonus = (cleanProfile.cet6 >= 500 ? 6 : 0) + (cleanProfile.rankPct <= 10 ? 6 : 0) - (cleanProfile.hasDisciplineRecord ? 40 : 0);
  const baoyanScore = Math.max(0, Math.min(100, Math.round(baoyanRaw * 0.75 + graduationScore * 0.25 + baoyanBonus)));

  const blockers = items.filter(it => it.status === 'block');
  const warnings = items.filter(it => it.status === 'warn');
  const passed = items.filter(it => it.status === 'pass');
  const unverified = items.filter(it => it.status === 'unverified');

  const overallLevel = blockers.length > 0
    ? 'block'
    : (warnings.length > 0
      ? 'warn'
      : (unverified.length === items.length ? 'unverified' : (unverified.length > 0 ? 'warn' : 'pass')));
  const overallLabel = blockers.length > 0
    ? `发现 ${blockers.length} 项高危一票否决红线`
    : (warnings.length > 0
      ? `毕业总体可控，有 ${warnings.length} 项临界预警`
      : (unverified.length === items.length
        ? '本校真库暂未收录这 6 维公开条文（诚实拒判，请核对官网）'
        : (unverified.length > 0 ? `已核验 ${passed.length}/${items.length} 维稳妥，另有 ${unverified.length} 维待核实官网` : '6 维毕业与保研底线全面稳妥')));

  const priorityActions = [
    ...blockers.map(it => ({ level: 'block', dimId: it.id, dimLabel: it.short, text: it.action, simScenario: it.simScenario })),
    ...warnings.map(it => ({ level: 'warn', dimId: it.id, dimLabel: it.short, text: it.action, simScenario: it.simScenario })),
    ...unverified.slice(0, 2).map(it => ({ level: 'unverified', dimId: it.id, dimLabel: it.short, text: it.action, simScenario: it.simScenario }))
  ];

  return {
    school: targetSchool,
    profile: cleanProfile,
    graduationScore,
    baoyanScore,
    overallLevel,
    overallLabel,
    counts: { pass: passed.length, warn: warnings.length, block: blockers.length, unverified: unverified.length },
    officialMatchedCount: items.filter(it => Boolean(it.row)).length,
    items,
    priorityActions,
    generatedAt: new Date().toISOString().slice(0, 10)
  };
}

export function runCrossSchoolAudit({ profile = {}, schoolRowsMap = {} } = {}) {
  const cleanProfile = normalizeStudentProfile(profile);
  const schools = Object.keys(schoolRowsMap || {}).filter(Boolean);
  const reports = schools.map(school => runGraduationAudit({ school, profile: cleanProfile, schoolRows: schoolRowsMap[school] || [] }));
  reports.sort((a, b) => b.graduationScore - a.graduationScore || b.baoyanScore - a.baoyanScore);
  return {
    profile: cleanProfile,
    schools: reports,
    easiestSchool: reports[0]?.school || '',
    strictestSchool: reports[reports.length - 1]?.school || ''
  };
}

export function computeGraduationRemediationPlan(report, schoolRows = null) {
  if (!report || !Array.isArray(report.items)) {
    return { hasGap: false, steps: [], projectedProfile: normalizeStudentProfile({}), projectedGradScore: 0, projectedBaoyanScore: 0, gradScoreGain: 0, baoyanScoreGain: 0 };
  }
  const p = normalizeStudentProfile(report.profile || DEFAULT_STUDENT_PROFILE);
  const next = { ...p };
  const steps = [];
  for (const it of report.items) {
    if (!it || (it.status !== 'block' && it.status !== 'warn')) continue;
    const th = it.thresholds || {};
    if (it.id === 'degree') {
      const gpaMin = th.gpaMin != null && th.gpaMin >= 1.5 && th.gpaMin <= 3.5 ? th.gpaMin : 2.0;
      const safeGpa = Number(Math.min(5, gpaMin + 0.35).toFixed(2));
      if (p.hasDisciplineRecord) {
        next.hasDisciplineRecord = false;
        steps.push({ dimId: 'degree', level: 'block', label: '解除违纪处分记录', delta: '完成处分解除与学位补授申诉' });
      }
      if (p.gpa < safeGpa) {
        const diff = Number((safeGpa - p.gpa).toFixed(2));
        next.gpa = safeGpa;
        steps.push({ dimId: 'degree', level: it.status, label: '拉升均绩 GPA', delta: `GPA 提升 +${diff} 至 ${safeGpa}（稳过底线 ${gpaMin}）` });
      }
    } else if (it.id === 'credits' && p.failedCredits > 0) {
      next.failedCredits = 0;
      steps.push({ dimId: 'credits', level: it.status, label: '清零未过学分', delta: `通过重修/补考清零 ${p.failedCredits} 学分挂科` });
    } else if (it.id === 'cet' && p.cet4 < 425) {
      next.cet4 = 425;
      steps.push({ dimId: 'cet', level: it.status, label: '攻克英语四级', delta: `四级提分 +${425 - p.cet4} 分至 425 合格线` });
    } else if (it.id === 'pe') {
      const peMin = th.peMinScore != null && th.peMinScore >= 50 && th.peMinScore <= 70 ? th.peMinScore : 50;
      const targetPe = Math.max(60, peMin);
      if (p.peScore < targetPe) {
        next.peScore = targetPe;
        steps.push({ dimId: 'pe', level: it.status, label: '体测冲刺安全线', delta: `体测提分 +${targetPe - p.peScore} 分至 ${targetPe} 分` });
      }
    } else if (it.id === 'baoyan') {
      const cet6Min = th.cet6BaoyanMin || 425;
      if (p.hasDisciplineRecord) next.hasDisciplineRecord = false;
      if (p.failedCredits > 0) next.failedCredits = 0;
      if (p.rankPct > 15) {
        const shift = p.rankPct - 15;
        next.rankPct = 15;
        steps.push({ dimId: 'baoyan', level: it.status, label: '推进专业排名', delta: `专业排名需前移 ${shift}% 至前 15%` });
      }
      if (p.cet6 < cet6Min) {
        next.cet6 = cet6Min;
        steps.push({ dimId: 'baoyan', level: it.status, label: '达标推免六级线', delta: `六级提分 +${cet6Min - p.cet6} 分至 ${cet6Min}+` });
      }
    } else if (it.id === 'thesis') {
      const dupMax = th.dupMaxPct != null && th.dupMaxPct >= 8 && th.dupMaxPct <= 35 ? th.dupMaxPct : 20;
      const safeDup = Math.max(5, dupMax - 5);
      if (p.thesisDupPct > safeDup) {
        next.thesisDupPct = safeDup;
        steps.push({ dimId: 'thesis', level: it.status, label: '压降论文重复率', delta: `论文查重压降 -${p.thesisDupPct - safeDup}% 至 ≤ ${safeDup}%` });
      }
    }
  }
  steps.sort((a, b) => (a.level === 'block' ? 0 : 1) - (b.level === 'block' ? 0 : 1));
  const simRows = Array.isArray(schoolRows) ? schoolRows : report.items.map(it => it?.row).filter(Boolean);
  const simReport = runGraduationAudit({ school: report.school, profile: next, schoolRows: simRows });
  return {
    hasGap: steps.length > 0,
    steps,
    projectedProfile: next,
    projectedGradScore: simReport.graduationScore,
    projectedBaoyanScore: simReport.baoyanScore,
    gradScoreGain: Math.max(0, simReport.graduationScore - Number(report.graduationScore || 0)),
    baoyanScoreGain: Math.max(0, simReport.baoyanScore - Number(report.baoyanScore || 0))
  };
}

export function formatGraduationAuditMarkdown(report) {
  if (!report) return '';
  const p = report.profile || DEFAULT_STUDENT_PROFILE;
  const safeSchool = maskSensitiveInput(report.school || '当前高校');
  const rem = computeGraduationRemediationPlan(report);
  const lines = [
    `# ${safeSchool} · 毕业与保研资格全景预警体检单`,
    `> 生成日期：${report.generatedAt} ｜ 官网真库命中：${report.officialMatchedCount}/${report.items.length} 维 ｜ 数据仅在本地推演`,
    '',
    `## 核心仪表盘`,
    `- **总体研判**：${report.overallLabel}`,
    `- **毕业稳妥度**：${report.graduationScore} / 100 ｜ **保研就绪度**：${report.baoyanScore} / 100`,
    `- **当前档案**：${p.grade} · GPA ${p.gpa}（前 ${p.rankPct}%）· 挂科 ${p.failedCredits} 学分 · 四级 ${p.cet4} / 六级 ${p.cet6} · 体测 ${p.peScore} 分 · 论文查重预估 ${p.thesisDupPct}%${p.hasDisciplineRecord ? ' · 有处分记录' : ''}`,
    ''
  ];
  if (rem.hasGap) {
    lines.push(`## 红线逆转路径与提分预测`);
    lines.push(`- **预估跃升**：毕业稳妥度 ${report.graduationScore} → **${rem.projectedGradScore}**（+${rem.gradScoreGain}） ｜ 保研就绪度 ${report.baoyanScore} → **${rem.projectedBaoyanScore}**（+${rem.baoyanScoreGain}）`);
    rem.steps.forEach((st, i) => lines.push(`${i + 1}. **${st.label}**：${st.delta}`));
    lines.push('');
  }
  lines.push(`## 六维官网红线逐条批注`);
  for (const it of report.items || []) {
    const icon = it.status === 'pass' ? '✅' : (it.status === 'block' ? '🚨' : (it.status === 'warn' ? '⚠️' : '🔎'));
    const safeUrl = safeHttpUrl(it.sourceUrl);
    lines.push(`### ${icon} ${it.label}（${it.badge} · ${it.score} 分）`);
    lines.push(`- 研判：${maskSensitiveInput(it.headline)}`);
    lines.push(`- 依据：${maskSensitiveInput(it.detail)}`);
    if (safeUrl) lines.push(`- 官网原文：${safeUrl}${it.sourceDate ? `（${it.sourceDate}）` : ''}`);
    lines.push(`- 行动建议：${it.action}`);
    lines.push('');
  }
  return lines.join('\n').trim();
}

export function formatGraduationAuditPrintHtml(report) {
  if (!report) return '';
  const escHtml = (v) => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const p = report.profile || DEFAULT_STUDENT_PROFILE;
  const safeSchool = maskSensitiveInput(report.school || '当前高校');
  const rem = computeGraduationRemediationPlan(report);
  const statusColor = (st) => (st === 'pass' ? '#1B6B46' : (st === 'block' ? '#C23B22' : (st === 'warn' ? '#9E5B08' : '#53514A')));
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>${escHtml(safeSchool)} · 毕业与保研全景预警体检单</title><style>
    body{font-family:"Noto Serif SC","Songti SC",serif;background:#F7F6F2;color:#1A1A18;margin:0;padding:28px;line-height:1.6;}
    .sheet{max-width:780px;margin:0 auto;background:#FDFBF7;border:1px solid rgba(22,21,19,.14);padding:28px 32px;border-radius:10px;}
    .kicker{font-size:12px;letter-spacing:.08em;color:#C23B22;font-weight:700;text-transform:uppercase;}
    h1{margin:6px 0 8px;font-size:24px;color:#1A1A18;}
    .meta{font-size:13px;color:#53514A;margin-bottom:16px;}
    .kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:16px 0;}
    .kpi{background:#F7F6F2;border:1px solid rgba(22,21,19,.1);border-radius:8px;padding:12px;}
    .kpi strong{display:block;font-size:22px;color:#C23B22;margin-top:4px;}
    .rem{background:#FBF4F2;border-left:3px solid #C23B22;padding:10px 14px;border-radius:6px;margin:14px 0;font-size:13px;}
    .item{border-top:1px solid rgba(22,21,19,.1);padding:12px 0;}
    .badge{display:inline-block;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:700;color:#fff;}
    .src{font-size:12px;color:#53514A;word-break:break-all;}
    @media print{body{background:#fff;padding:0}.sheet{border:none;padding:0;max-width:none}}
  </style></head><body><div class="sheet">
    <div class="kicker">WisdomCampus · 批注本学业体检报告</div>
    <h1>${escHtml(safeSchool)} · 毕业与保研资格全景预警单</h1>
    <div class="meta">生成日期：${escHtml(report.generatedAt)} · 档案：${escHtml(p.grade)} / GPA ${escHtml(p.gpa)}（前 ${escHtml(p.rankPct)}%）/ 挂科 ${escHtml(p.failedCredits)} 学分 / 四级 ${escHtml(p.cet4)} / 六级 ${escHtml(p.cet6)} / 体测 ${escHtml(p.peScore)} 分</div>
    <div class="kpis">
      <div class="kpi"><span>毕业稳妥度</span><strong>${escHtml(report.graduationScore)} / 100</strong></div>
      <div class="kpi"><span>保研就绪度</span><strong>${escHtml(report.baoyanScore)} / 100</strong></div>
      <div class="kpi"><span>官网真库命中</span><strong>${escHtml(report.officialMatchedCount)} / ${escHtml(report.items.length)} 维</strong></div>
    </div>
    ${rem.hasGap ? `<div class="rem"><strong>红线逆转路径（预估毕业稳妥度 ${escHtml(report.graduationScore)} → ${escHtml(rem.projectedGradScore)}，保研就绪度 ${escHtml(report.baoyanScore)} → ${escHtml(rem.projectedBaoyanScore)}）：</strong><ol style="margin:6px 0 0;padding-left:18px;">${rem.steps.map(st => `<li><strong>${escHtml(st.label)}</strong>：${escHtml(st.delta)}</li>`).join('')}</ol></div>` : ''}
    ${(report.items || []).map(it => {
      const safeUrl = safeHttpUrl(it.sourceUrl);
      return `<div class="item">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <strong>${escHtml(it.label)}</strong>
        <span class="badge" style="background:${statusColor(it.status)}">${escHtml(it.badge)} · ${escHtml(it.score)}分</span>
      </div>
      <p style="margin:6px 0 4px;">${escHtml(maskSensitiveInput(it.headline))}</p>
      <p style="margin:0 0 4px;font-size:13px;color:#53514A;">${escHtml(maskSensitiveInput(it.detail))}</p>
      <p style="margin:0 0 4px;font-size:13px;"><strong>行动建议：</strong>${escHtml(it.action)}</p>
      ${safeUrl ? `<div class="src">官网原文：${escHtml(safeUrl)}</div>` : ''}
    </div>`;
    }).join('')}
  </div></body></html>`;
}
