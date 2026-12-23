import { extractDomain } from './format-utils.js';
import { normalizeGrade } from './grading.js';
import { extractStructuredSignals } from './text-signals.js';

export const POLICY_CALENDAR_STORAGE_KEY = 'wc-policy-cal-v16';

export const CALENDAR_EVENTS = [
  {
    id: 'cal-transfer',
    month: 3,
    windowLabel: '3月 · 春季窗口',
    title: '校内转专业申请窗口',
    category: '学籍异动',
    priority: 'critical',
    simId: 'transfer',
    topicRe: /转专业/,
    query: '转专业 条件 绩点',
    fallbackTip: '请留意本校教务处春季学期第 1–4 周通知。'
  },
  {
    id: 'cal-cet-spring',
    month: 3,
    windowLabel: '3月 · 考季抢位',
    title: '上半年四六级网报与缴费',
    category: '考试考级',
    priority: 'critical',
    simId: 'cet',
    topicRe: /四六级|四级|六级|CET/i,
    query: '四六级 报名',
    fallbackTip: '通常于 3 月中下旬开放全国统一网报。'
  },
  {
    id: 'cal-pe-spring',
    month: 4,
    windowLabel: '4月 · 春季体测',
    title: '体测免测 / 保健班申请',
    category: '体质健康',
    priority: 'high',
    simId: 'pe',
    topicRe: /体测|体质健康|免测/,
    query: '体测 免测',
    fallbackTip: '因病申请免测须在测试前准备医院证明。'
  },
  {
    id: 'cal-grad-audit',
    month: 5,
    windowLabel: '5月 · 毕业收官',
    title: '毕业资格与学士学位审核',
    category: '毕业学位',
    priority: 'critical',
    simId: '',
    topicRe: /毕业.*学位|学位授予|毕业资格|毕业学分/,
    query: '毕业 学位 授予',
    fallbackTip: '重点核查通识学分、论文抽检与处分记录。'
  },
  {
    id: 'cal-defer-spring',
    month: 6,
    windowLabel: '6月 · 期末周',
    title: '期末缓考与补考申请红线',
    category: '考试成绩',
    priority: 'critical',
    simId: 'defer',
    topicRe: /缓考|补考/,
    query: '缓考 申请 医院',
    fallbackTip: '突发患病须在考前提交申请，切勿直接缺考。'
  },
  {
    id: 'cal-baoyan',
    month: 6,
    windowLabel: '6–9月 · 推免季',
    title: '保研夏令营与推免资格核查',
    category: '升学推免',
    priority: 'high',
    simId: 'baoyan',
    topicRe: /保研|推免|免试攻读/,
    query: '保研 推免',
    fallbackTip: '提前核对挂科重修与六级分数硬指标。'
  },
  {
    id: 'cal-dorm-check',
    month: 9,
    windowLabel: '9月 · 开学红线',
    title: '宿舍违章电器与安全红线自查',
    category: '住宿安全',
    priority: 'critical',
    simId: 'dorm',
    topicRe: /违章电器|吹风机|宿舍.*(?:电器|功率|断电)|用电/,
    query: '违章电器 吹风机 功率',
    fallbackTip: '开学迎新查寝最严，请核对限电功率瓦数。'
  },
  {
    id: 'cal-cet-fall',
    month: 9,
    windowLabel: '9月 · 秋季考季',
    title: '下半年四六级报名与大一限制核对',
    category: '考试考级',
    priority: 'high',
    simId: 'cet',
    topicRe: /四六级|四级|六级|CET/i,
    query: '四六级 大一',
    fallbackTip: '大一新生需确认本校是否放开首考资格。'
  },
  {
    id: 'cal-scholarship',
    month: 10,
    windowLabel: '10月 · 评奖季',
    title: '国家/校级奖学金与综合测评评定',
    category: '评奖资助',
    priority: 'critical',
    simId: 'scholarship',
    topicRe: /奖学金|国奖|励志|评优/,
    query: '奖学金 评定',
    fallbackTip: '提前备齐成绩单、体测与志愿时长证明。'
  },
  {
    id: 'cal-dorm-change',
    month: 11,
    windowLabel: '11–12月 · 学期末',
    title: '换寝调宿与冬季考试周缓考预案',
    category: '住宿学业',
    priority: 'normal',
    simId: 'defer',
    topicRe: /换宿舍|调宿|缓考|退宿/,
    query: '换宿舍 调宿',
    fallbackTip: '涉及跨楼栋调宿须经双方辅导员与宿管审批。'
  },
  {
    id: 'cal-military',
    month: 12,
    windowLabel: '12–2月 · 征兵季',
    title: '上半年征兵报名与保留学籍办理',
    category: '征兵入伍',
    priority: 'high',
    simId: '',
    topicRe: /征兵|入伍|应征|保留学籍|退伍/,
    query: '征兵 入伍 保留学籍',
    fallbackTip: '全国征兵网上半年报名通常贯穿 12 月至次年 2 月，入伍可申请保留学籍与学费补偿。'
  },
  {
    id: 'cal-winter-vacation',
    month: 1,
    windowLabel: '1月 · 寒假离校',
    title: '寒假离校去向登记与火车票学生优惠核验',
    category: '假期出行',
    priority: 'high',
    simId: '',
    topicRe: /寒假|火车票|学生优惠|假期去向|离校登记|离校报备|离校申请/,
    query: '寒假 离校 学生优惠',
    fallbackTip: '离校前按学院要求完成去向登记，并在 12306 核验学生优惠资质。'
  },
  {
    id: 'cal-spring-register',
    month: 2,
    windowLabel: '2–3月 · 春季开学',
    title: '春季学期开学报到、注册与缓补考安排',
    category: '开学注册',
    priority: 'critical',
    simId: 'defer',
    topicRe: /开学|报到|注册|缴费|缓考|补考|教材/,
    query: '开学 报到 注册 补考',
    fallbackTip: '开学初按学院通知完成报到注册与教材领取，缓补考一般安排在开学前两周。'
  },
  {
    id: 'cal-thesis',
    month: 4,
    windowLabel: '4–5月 · 毕业季',
    title: '毕业论文（设计）查重与答辩安排',
    category: '毕业设计',
    priority: 'high',
    simId: '',
    topicRe: /毕业论文|毕业设计|论文答辩|查重|答辩/,
    query: '毕业论文 答辩 查重',
    fallbackTip: '关注学院查重比例、答辩资格与盲审时间节点，提前留存过程稿。'
  },
  {
    id: 'cal-minor',
    month: 5,
    windowLabel: '5月 · 辅修报名',
    title: '辅修专业 / 微专业 / 双学位报名',
    category: '辅修培养',
    priority: 'normal',
    simId: '',
    topicRe: /辅修|微专业|双学位|第二学士学位/,
    query: '辅修 微专业 双学位',
    fallbackTip: '辅修通常在大一或大二春季开放报名，留意学分要求与学费口径。'
  },
  {
    id: 'cal-archive',
    month: 6,
    windowLabel: '6–7月 · 离校派遣',
    title: '毕业生档案转递、户口迁移与党团关系转接',
    category: '毕业离校',
    priority: 'high',
    simId: '',
    topicRe: /档案|户口|派遣|报到证|党团关系|组织关系/,
    query: '档案 转递 户口 组织关系',
    fallbackTip: '毕业前确认档案接收单位地址、户口迁移证与党团组织关系去向。'
  },
  {
    id: 'cal-summer',
    month: 7,
    windowLabel: '7–8月 · 暑期',
    title: '暑期留校住宿、社会实践与实习安全',
    category: '暑期安全',
    priority: 'normal',
    simId: '',
    topicRe: /暑假|暑期|留校|社会实践|实习|三下乡/,
    query: '暑期 留校 社会实践',
    fallbackTip: '暑期留校须按学校通知申请集中住宿，社会实践与实习注意人身与财产安全。'
  },
  {
    id: 'cal-fall-return',
    month: 8,
    windowLabel: '8–9月 · 秋季返校',
    title: '秋季学期返校报到与缓补考准备',
    category: '开学注册',
    priority: 'high',
    simId: 'defer',
    topicRe: /返校|报到|开学|缓考|补考/,
    query: '返校 报到 缓考 补考',
    fallbackTip: '返校前完成行程报备与学费缴纳，需缓补考的同学提前联系学院确认考场。'
  },
  {
    id: 'cal-aid-loan',
    month: 9,
    windowLabel: '9月 · 资助入学',
    title: '国家助学贷款、绿色通道与家庭经济困难认定',
    category: '资助入学',
    priority: 'critical',
    simId: '',
    topicRe: /助学贷款|绿色通道|家庭经济困难|助学金|贫困认定|困难认定/,
    query: '助学贷款 绿色通道 困难认定',
    fallbackTip: '入学绿色通道与家庭经济困难认定通常与迎新同步开放，提前备齐证明材料。'
  }
];

const PRIORITY_RANK = { critical: 0, high: 1, normal: 2 };
const PRIORITY_LABEL = { critical: '红线必办', high: '重要节点', normal: '常规准备' };

function normalizeMonth(val) {
  const n = Math.floor(Number(val));
  if (Number.isFinite(n) && n >= 1 && n <= 12) return n;
  return new Date().getMonth() + 1;
}

function pickBestRowForEvent(rows = [], topicRe, targetSchool = '') {
  const cleanTarget = String(targetSchool || '').trim();
  let best = null;
  let bestRank = -1;
  for (const r of (Array.isArray(rows) ? rows : [])) {
    if (!r || !r.answer || r.superseded_by) continue;
    const grade = normalizeGrade(r.effectiveGrade || r.grade);
    if (grade === 'D') continue;
    const rowSchool = String(r.school || '').trim();
    if (cleanTarget && rowSchool && rowSchool !== cleanTarget) continue;
    const title = String(r.title || '');
    const hay = `${title} ${r.answer}`;
    if (!topicRe.test(hay)) continue;
    let rank = 0;
    if (topicRe.test(title)) rank += 5;
    if (r.source_url && /^https?:\/\//i.test(r.source_url)) rank += 3;
    if (grade === 'A') rank += 2;
    else if (grade === 'B') rank += 1;
    if (rank > bestRank) {
      bestRank = rank;
      best = r;
    }
  }
  return best;
}

export function buildSchoolPolicyCalendar({
  school = '湖南文理学院',
  rows = [],
  currentMonth = new Date().getMonth() + 1,
  completedIds = []
} = {}) {
  const cleanSchool = String(school || '本校').trim() || '本校';
  const curMonth = normalizeMonth(currentMonth);
  const doneSet = new Set((Array.isArray(completedIds) ? completedIds : []).map(String));

  let coveredCount = 0;
  let officialCount = 0;
  let doneCount = 0;
  let upcomingCount = 0;

  const items = CALENDAR_EVENTS.map((ev) => {
    const row = pickBestRowForEvent(rows, ev.topicRe, cleanSchool === '本校' ? '' : cleanSchool);
    const monthsAway = (ev.month - curMonth + 12) % 12;
    const phase = monthsAway <= 1 ? 'upcoming' : (monthsAway <= 7 ? 'later' : 'next-cycle');
    const done = doneSet.has(ev.id);
    if (done) doneCount += 1;
    if (phase === 'upcoming') upcomingCount += 1;

    if (!row) {
      return {
        ...ev,
        priorityLabel: PRIORITY_LABEL[ev.priority] || '常规准备',
        monthsAway,
        phase,
        done,
        covered: false,
        hasOfficialLink: false,
        grade: '—',
        domain: '',
        sourceUrl: '',
        sourceDate: '',
        row: null,
        deadlines: [],
        offices: [],
        materials: [],
        risks: [],
        summary: `公开库暂未收录「${cleanSchool}」该节点专属条文，绝不套用外校口径。${ev.fallbackTip}`
      };
    }

    coveredCount += 1;
    const sourceUrl = String(row.source_url || '').trim();
    const hasOfficialLink = /^https?:\/\//i.test(sourceUrl);
    if (hasOfficialLink) officialCount += 1;
    const signals = extractStructuredSignals(row.answer || '');
    const cleanText = String(row.answer || '').replace(/\s+/g, ' ').trim();
    const sentences = cleanText.split(/[。！？；]+/).map(s => s.trim()).filter(Boolean);
    const focusSentence = sentences.find(s => ev.topicRe.test(s)) || cleanText;
    const summary = focusSentence.length > 110 ? `${focusSentence.slice(0, 110)}…` : focusSentence;

    return {
      ...ev,
      priorityLabel: PRIORITY_LABEL[ev.priority] || '常规准备',
      monthsAway,
      phase,
      done,
      covered: true,
      hasOfficialLink,
      grade: normalizeGrade(row.effectiveGrade || row.grade),
      domain: hasOfficialLink ? extractDomain(sourceUrl) : '',
      sourceUrl: hasOfficialLink ? sourceUrl : '',
      sourceDate: row.source_date ? String(row.source_date).slice(0, 10) : '',
      row,
      deadlines: signals.deadlines.slice(0, 2),
      offices: signals.offices.slice(0, 2),
      materials: signals.materials.slice(0, 3),
      risks: signals.risks.slice(0, 2),
      summary
    };
  });

  items.sort((a, b) => {
    if (a.monthsAway !== b.monthsAway) return a.monthsAway - b.monthsAway;
    return (PRIORITY_RANK[a.priority] ?? 2) - (PRIORITY_RANK[b.priority] ?? 2);
  });

  const total = items.length;
  return {
    school: cleanSchool,
    currentMonth: curMonth,
    total,
    coveredCount,
    officialCount,
    officialRate: total ? Math.round((officialCount / total) * 100) : 0,
    doneCount,
    upcomingCount,
    pct: total ? Math.round((doneCount / total) * 100) : 0,
    items
  };
}

function escapeIcsText(val = '') {
  return String(val || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function buildPolicyCalendarIcs(calendar, { year = new Date().getFullYear(), onlyPending = false } = {}) {
  if (!calendar || !Array.isArray(calendar.items)) return { content: '', eventCount: 0 };
  const parsedYear = (year === '' || year === null || year === undefined) ? NaN : Math.floor(Number(year));
  const baseYear = (Number.isInteger(parsedYear) && parsedYear >= 2000 && parsedYear <= 2100) ? parsedYear : new Date().getFullYear();
  const curMonth = normalizeMonth(calendar.currentMonth);
  const now = new Date();
  const dtStamp = `${now.getUTCFullYear()}${pad2(now.getUTCMonth() + 1)}${pad2(now.getUTCDate())}T${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}${pad2(now.getUTCSeconds())}Z`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//WisdomCampus//PolicyCalendar v16//CN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(`${calendar.school} 学年政策日历`)}`,
    'X-WR-TIMEZONE:Asia/Shanghai'
  ];

  let eventCount = 0;
  for (const it of calendar.items) {
    if (!it || (onlyPending && it.done)) continue;
    const m = normalizeMonth(it.month);
    const evYear = m < curMonth ? baseYear + 1 : baseYear;
    const datePrefix = `${evYear}${pad2(m)}01`;
    const descParts = [
      `学校：${calendar.school}`,
      `窗口期：${it.windowLabel || `${m}月`}（${it.priorityLabel || '常规准备'}）`
    ];
    if (it.deadlines?.length) descParts.push(`官网时间线索：${it.deadlines.join(' / ')}`);
    if (it.offices?.length) descParts.push(`受理部门：${it.offices.join(' / ')}`);
    if (it.risks?.length) descParts.push(`防跑空红线：${it.risks.join('；')}`);
    if (it.summary) descParts.push(`要点：${it.summary}`);
    const safeUrl = /^https?:\/\//i.test(String(it.sourceUrl || '').trim()) ? String(it.sourceUrl).trim() : '';
    if (safeUrl) descParts.push(`官网原文：${safeUrl}`);

    lines.push(
      'BEGIN:VEVENT',
      `UID:wc-pc-${String(it.id || eventCount).replace(/[^a-zA-Z0-9_-]/g, '')}-${evYear}@wisdomcampus`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART;TZID=Asia/Shanghai:${datePrefix}T090000`,
      `DTEND;TZID=Asia/Shanghai:${datePrefix}T100000`,
      `SUMMARY:${escapeIcsText(`[${calendar.school}] ${it.title || '政策核查节点'}`)}`,
      `DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`,
      'BEGIN:VALARM',
      'TRIGGER:-P3D',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(`政策节点提醒：${calendar.school} · ${it.title || '校规核查'}`)}`,
      'END:VALARM',
      'END:VEVENT'
    );
    eventCount += 1;
  }

  lines.push('END:VCALENDAR');
  return { content: `${lines.join('\r\n')}\r\n`, eventCount };
}

export function formatPolicyCalendarMarkdown(calendar) {
  if (!calendar || !Array.isArray(calendar.items) || !calendar.items.length) return '';
  const lines = [
    `# ${calendar.school} · 学年政策日历与防踩坑清单`,
    `> 参考月份：${calendar.currentMonth} 月 ｜ 官网直链覆盖：${calendar.officialCount}/${calendar.total} 项（${calendar.officialRate}%） ｜ 已核对进度：${calendar.doneCount}/${calendar.total} 项（${calendar.pct}%）`,
    ''
  ];

  const groups = [
    { key: 'upcoming', label: '本月及下月紧迫必办' },
    { key: 'later', label: '本学年后续节点' },
    { key: 'next-cycle', label: '下学年提前参考' }
  ];

  for (const g of groups) {
    const list = calendar.items.filter(it => it.phase === g.key);
    if (!list.length) continue;
    lines.push(`## ${g.label}`, '');
    for (const it of list) {
      lines.push(`- [${it.done ? 'x' : ' '}] **${it.windowLabel} · ${it.title}**（${it.priorityLabel}${it.covered ? '' : ' · 暂未收录'}）`);
      if (it.deadlines?.length) lines.push(`  - 时间线索：${it.deadlines.join(' / ')}`);
      if (it.offices?.length) lines.push(`  - 受理部门：${it.offices.join(' / ')}`);
      if (it.risks?.length) lines.push(`  - 防跑空红线：${it.risks.join('；')}`);
      const safeUrl = /^https?:\/\//i.test(String(it.sourceUrl || '').trim()) ? String(it.sourceUrl).trim() : '';
      if (safeUrl) lines.push(`  - 官网原文：${safeUrl}${it.sourceDate ? `（${it.sourceDate}）` : ''}`);
      else if (!it.covered) lines.push(`  - 说明：${it.summary}`);
    }
    lines.push('');
  }

  lines.push('> 生成自 WisdomCampus · 关键政策与具体截止日期请务必以本校教务处/学生处最新书面通知为准。');
  return lines.join('\n').trim();
}
