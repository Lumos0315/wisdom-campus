import { extractDomain } from './format-utils.js';
import { normalizeGrade } from './grading.js';
import { maskSensitiveInput } from './text-signals.js';

const safeHttpUrl = (u) => {
  const s = String(u || '').trim();
  return /^https?:\/\//i.test(s) ? s : '';
};

export const APPEAL_DRAFT_STORAGE_KEY = 'wc-campus-appeal-draft-v18';

export const APPEAL_SCENARIOS = [
  {
    id: 'grade_review',
    label: '期末挂科 / 成绩复核',
    short: '成绩复核',
    windowDays: 7,
    office: '开课学院教务办 / 校教务处学籍科',
    statuteRef: '《普通高等学校学生管理规定》（教育部令第 41 号）及各校课程考核与成绩复查办法',
    keywords: ['成绩复核', '成绩复查', '查卷', '缓考', '补考', '考试', '成绩'],
    defaultRelief: '申请由开课学院教务办与非原阅卷教师共同核查该课程试卷合分、登分及平时成绩占比构成，并书面告知复核结果。',
    evidenceChecklist: [
      { id: 'ev_grade_shot', label: '教务系统原始成绩单截图（含发布时间）', required: true },
      { id: 'ev_syllabus', label: '课程教学大纲 / 平时分权重说明', required: true },
      { id: 'ev_attendance', label: '出勤、作业提交与期中测验记录截图', required: true },
      { id: 'ev_teacher_chat', label: '与任课教师核对平时分的沟通记录', required: false }
    ]
  },
  {
    id: 'discipline_appeal',
    label: '违纪处分 / 误判听证申诉',
    short: '违纪申诉',
    windowDays: 10,
    office: '学校学生申诉处理委员会（学生处 / 依法治校办）',
    statuteRef: '《普通高等学校学生管理规定》（教育部令第 41 号）第 55 条（陈述申辩权）、第 60–64 条（10 日内申诉与 15 日内复查）',
    keywords: ['违纪', '处分', '申诉', '听证', '考试违纪', '学籍'],
    defaultRelief: '依据教育部令第 41 号第 61 条，在收到处分决定书 10 日内提出书面申诉，请求召开复查听证会，重新核查事实认定与程序合规性并撤销或减轻原处分决定。',
    evidenceChecklist: [
      { id: 'ev_decision_doc', label: '书面处分决定书及签收日期凭证', required: true },
      { id: 'ev_timeline', label: '事发全过程客观时间线与现场佐证', required: true },
      { id: 'ev_witness', label: '同场同学/老师书面情况说明或监控调取申请', required: true },
      { id: 'ev_procedure', label: '处分前是否履行告知与陈述申辩程序的核对记录', required: false }
    ]
  },
  {
    id: 'scholarship_dispute',
    label: '奖助学金 / 综测评定异议',
    short: '评奖异议',
    windowDays: 5,
    office: '学院奖助评审工作小组 / 校学生资助管理中心',
    statuteRef: '《本专科生国家奖学金评审办法》公示期异议条款（不少于 5 个工作日）及本校综测细则',
    keywords: ['奖学金', '助学金', '综测', '公示', '评优', '资助'],
    defaultRelief: '在学院公示期内提出书面异议，请求核对本人综测加分项与成绩排名计算口径，并在复议后重新公示更正结果。',
    evidenceChecklist: [
      { id: 'ev_public_notice', label: '学院奖助学金 / 综测公示原件截图（含截止日期）', required: true },
      { id: 'ev_award_cert', label: '遗漏核算的竞赛证书、论文录用函或志愿时长证明', required: true },
      { id: 'ev_rule_clause', label: '当学年学院综测加分细则对应条款截图', required: true },
      { id: 'ev_rank_calc', label: '自算分值与公示分值的逐项对照表', required: false }
    ]
  },
  {
    id: 'dorm_fee_dispute',
    label: '宿舍调换 / 住宿费退费争议',
    short: '宿舍退费',
    windowDays: 10,
    office: '后勤保障部宿舍管理中心 / 财务处 / 学工部',
    statuteRef: '国家发改委与教育部关于高校学费住宿费按月计退指导意见及本校宿舍管理办法',
    keywords: ['宿舍', '退宿', '退费', '住宿费', '调换宿舍', '外宿'],
    defaultRelief: '请求依据本校住宿管理与退费规定，核准宿舍调换或按实际未住宿月份核算退还住宿费，并出具书面办理回执。',
    evidenceChecklist: [
      { id: 'ev_fee_receipt', label: '财政电子缴费票据（学费/住宿费）', required: true },
      { id: 'ev_reason_proof', label: '调宿或退宿原因证明（医院诊断/实习证明/休学批文）', required: true },
      { id: 'ev_dorm_key', label: '宿舍验收单或钥匙退还签字记录', required: false },
      { id: 'ev_counselor_sign', label: '辅导员与学院分管副书记沟通记录', required: false }
    ]
  },
  {
    id: 'dropout_hearing',
    label: '学业警告 / 退学处理陈述申辩',
    short: '学业听证',
    windowDays: 10,
    office: '教务处学籍科 / 校长办公会前置听证 / 校申诉委员会',
    statuteRef: '《普通高等学校学生管理规定》（教育部令第 41 号）第 30 条（退学须经校长办公会研究）、第 55 条、第 61 条',
    keywords: ['退学', '学业警告', '留级', '降级', '重修', '学籍'],
    defaultRelief: '依法行使处分/退学处理前的陈述与申辩权，提交不可抗力/健康/补救学习计划佐证，申请降级试读、休学调整或重新核定累计挂科学分。',
    evidenceChecklist: [
      { id: 'ev_warn_notice', label: '学业警告书或拟退学告知书（含送达日期）', required: true },
      { id: 'ev_credit_audit', label: '教务系统历年成绩单与挂科学分逐科核对表', required: true },
      { id: 'ev_medical_or_plan', label: '特殊困难/三甲医院诊断证明或可量化重修补救计划', required: true },
      { id: 'ev_parent_note', label: '家长知情沟通与学业帮扶承诺书', required: false }
    ]
  }
];

export const DEFAULT_APPEAL_DRAFT = {
  scenarioId: 'grade_review',
  eventDate: '',
  college: '',
  factSummary: '',
  requestedRelief: '',
  checkedIds: ['ev_grade_shot', 'ev_syllabus']
};

export function normalizeAppealDraft(raw = {}) {
  const sc = APPEAL_SCENARIOS.find(s => s.id === raw.scenarioId) || APPEAL_SCENARIOS[0];
  const validEvIds = new Set(sc.evidenceChecklist.map(e => e.id));
  const rawChecked = Array.isArray(raw.checkedIds) ? raw.checkedIds : [];
  const checkedIds = Array.from(new Set(rawChecked.filter(id => validEvIds.has(id))));
  const rawDate = String(raw.eventDate || '').trim();
  let dateStr = '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
    const [y, m, d] = rawDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d) {
      dateStr = rawDate;
    }
  }
  return {
    scenarioId: sc.id,
    eventDate: dateStr,
    college: maskSensitiveInput(String(raw.college || '').trim()).slice(0, 48),
    factSummary: maskSensitiveInput(String(raw.factSummary || '').trim()).slice(0, 1200),
    requestedRelief: maskSensitiveInput(String(raw.requestedRelief || '').trim()).slice(0, 600),
    checkedIds
  };
}

export function computeAppealDeadlineInfo(scenario, eventDateStr = '', nowDate = new Date()) {
  const windowDays = Number(scenario?.windowDays) || 10;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(eventDateStr || ''))) {
    return {
      hasDate: false,
      windowDays,
      deadlineDate: '',
      daysLeft: null,
      urgency: 'unknown',
      summary: `法定/惯例窗口约 ${windowDays} 日内，请填写通知送达或公示日期以计算精确倒计时。`
    };
  }
  const [y, m, d] = eventDateStr.split('-').map(Number);
  const start = new Date(y, m - 1, d);
  if (start.getFullYear() !== y || start.getMonth() !== m - 1 || start.getDate() !== d) {
    return {
      hasDate: false,
      windowDays,
      deadlineDate: '',
      daysLeft: null,
      urgency: 'unknown',
      summary: `日期格式无效，请重新选择有效的通知送达或公示日期以计算 ${windowDays} 日倒计时。`
    };
  }
  const deadline = new Date(y, m - 1, d + windowDays);
  const todayUtc = Date.UTC(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
  const deadlineUtc = Date.UTC(deadline.getFullYear(), deadline.getMonth(), deadline.getDate());
  const daysLeft = Math.round((deadlineUtc - todayUtc) / 86400000);
  const pad = (n) => String(n).padStart(2, '0');
  const deadlineDate = `${deadline.getFullYear()}-${pad(deadline.getMonth() + 1)}-${pad(deadline.getDate())}`;

  if (daysLeft < 0) {
    return {
      hasDate: true,
      windowDays,
      deadlineDate,
      daysLeft,
      urgency: 'expired',
      summary: `常规 ${windowDays} 日窗口已于 ${deadlineDate} 届满（逾期 ${Math.abs(daysLeft)} 天）；如存在不可抗力或未依法告知申诉权，仍可附情况说明请求受理。`
    };
  }
  if (daysLeft <= 3) {
    return {
      hasDate: true,
      windowDays,
      deadlineDate,
      daysLeft,
      urgency: 'urgent',
      summary: `距离截止日 ${deadlineDate} 仅剩 ${daysLeft} 天！请务必今日完成书面材料签收留痕（邮寄 EMS 或现场双份盖章留底）。`
    };
  }
  return {
    hasDate: true,
    windowDays,
    deadlineDate,
    daysLeft,
    urgency: 'active',
    summary: `仍在有效申诉窗口内，截止日约 ${deadlineDate}（剩余 ${daysLeft} 天），建议预留 2 天补齐证据原件。`
  };
}

function matchAppealOfficialRows(scenario, schoolRows = [], targetSchool = '') {
  const rows = Array.isArray(schoolRows) ? schoolRows : [];
  const cleanTarget = String(targetSchool || '').trim();
  const scored = [];
  for (const r of rows) {
    if (!r || r.superseded_by) continue;
    if (normalizeGrade(r.effectiveGrade || r.grade) === 'D') continue;
    const rowSchool = String(r.school || '').trim();
    if (cleanTarget && rowSchool && rowSchool !== cleanTarget) continue;
    const title = String(r.title || '');
    const body = String(r.answer || '');
    let score = 0;
    for (const kw of scenario.keywords) {
      if (title.includes(kw)) score += 6;
      else if (body.includes(kw)) score += 2;
    }
    if (score > 0 && safeHttpUrl(r.source_url)) score += 2;
    if (score >= 4) scored.push({ row: r, score });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, 3).map(x => x.row);
}

export function buildAppealDossier({ school = '', draft = {}, schoolRows = [], nowDate = new Date() } = {}) {
  const norm = normalizeAppealDraft(draft);
  const scenario = APPEAL_SCENARIOS.find(s => s.id === norm.scenarioId) || APPEAL_SCENARIOS[0];
  const matchedRows = matchAppealOfficialRows(scenario, schoolRows, school);
  const deadline = computeAppealDeadlineInfo(scenario, norm.eventDate, nowDate);
  const checkedSet = new Set(norm.checkedIds);
  const checklist = scenario.evidenceChecklist.map(item => ({ ...item, checked: checkedSet.has(item.id) }));

  const reqTotal = checklist.filter(x => x.required).length;
  const reqDone = checklist.filter(x => x.required && x.checked).length;
  const optTotal = checklist.filter(x => !x.required).length;
  const optDone = checklist.filter(x => !x.required && x.checked).length;
  const readinessScore = Math.min(100, Math.round((reqTotal ? (reqDone / reqTotal) * 80 : 80) + (optTotal ? (optDone / optTotal) * 20 : 20)));

  const targetSchool = school || '本校';
  const reliefText = norm.requestedRelief || scenario.defaultRelief;
  const factText = norm.factSummary || `（请在此补充客观时间线：于 ${norm.eventDate || '____年__月__日'} 收到相关通知/成绩公示，经核对发现……）`;
  const todayStr = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}-${String(nowDate.getDate()).padStart(2, '0')}`;

  const officialClauseLines = matchedRows.length
    ? matchedRows.map((r, i) => {
      const url = safeHttpUrl(r.source_url);
      return `${i + 1}. ${targetSchool}公开条文《${r.title}》${url ? `（${url}）` : ''}`;
    })
    : [`1. 本校暂未在公开库命中该项专属细则，优先援引国家上位法：${scenario.statuteRef}`];

  const formalLetterText = maskSensitiveInput([
    `书面申诉 / 复核申请书（${scenario.label}）`,
    '',
    `致：${targetSchool} ${scenario.office}`,
    '',
    `申请人：[本人姓名] ｜ 学院与专业：${norm.college || '[填写学院与专业]'} ｜ 学号：[现场手填，本工具已自动脱敏]`,
    `申请日期：${todayStr}`,
    '',
    '一、请求事项',
    reliefText,
    '',
    '二、事实经过与客观理由',
    factText,
    '',
    '三、国家上位法与本校公开规定依据',
    `- 上位法依据：${scenario.statuteRef}`,
    ...officialClauseLines.map(l => `- ${l}`),
    '',
    '四、随附证据清单（按序编号）',
    ...checklist.map((ev, idx) => `${idx + 1}. [${ev.checked ? '已备齐' : '待补充'}] ${ev.label}${ev.required ? '（核心必备）' : '（增强佐证）'}`),
    '',
    '此致',
    '敬礼！',
    '',
    '申请人签名：____________    日期：____________'
  ].join('\n'));

  const communicationScripts = [
    {
      role: '致辅导员 / 学院教务办（理性协商版）',
      text: `老师您好，我是${norm.college || '本院'}学生。关于近期「${scenario.label}」一事，我已经对照了${scenario.statuteRef}和学校公开规定，并整理好了客观时间线和 ${reqDone}/${reqTotal} 项核心佐证材料。方便约个 10 分钟当面提交书面复核申请，并麻烦老师告知正式受理窗口和预计回复时间吗？谢谢老师！`
    },
    {
      role: '致校学生申诉处理委员会（正式递交留痕版）',
      text: `老师您好，根据教育部令第 41 号第 61 条及学校申诉办法，现就「${scenario.label}」在规定时限内提交书面申诉申请书及证据清单（一式两份）。烦请您核收后在本人留存联上签署收件日期，并告知复查决定书的送达方式，非常感谢！`
    }
  ];

  const escalationSteps = [
    { step: 1, title: '第一级：学院 / 业务部门书面复核', desc: `向 ${scenario.office} 提交一式两份书面申请，务必保留带日期签收联或教务系统工单截图。` },
    { step: 2, title: '第二级：校学生申诉处理委员会正式申诉', desc: '对学院复核或处分决定不服，自收到决定书之日起 10 日内向校申诉委员会书面申诉；委员会应于 15 日内作出复查结论。' },
    { step: 3, title: '第三级：省级教育行政部门书面申诉', desc: '依据教育部令第 41 号第 64 条，对学校复查决定仍有异议的，在接到复查决定书之日起 15 个工作日内，可向学校所在地省级教育厅（教委）提出书面申诉。' }
  ];

  return {
    school: targetSchool,
    generatedAt: todayStr,
    scenario,
    draft: norm,
    deadline,
    checklist,
    reqDone,
    reqTotal,
    readinessScore,
    matchedRows: matchedRows.map(r => {
      const url = safeHttpUrl(r.source_url);
      return { ...r, source_url: url, domain: url ? extractDomain(url) : '' };
    }),
    formalLetterText,
    communicationScripts,
    escalationSteps
  };
}

export function formatAppealDossierMarkdown(dossier) {
  if (!dossier) return '';
  const lines = [
    `# ${dossier.school} · 校园权益申诉与维权证据卷宗（${dossier.scenario.label}）`,
    `> 生成日期：${dossier.generatedAt} ｜ 证据链完备度：**${dossier.readinessScore}%**（核心必备 ${dossier.reqDone}/${dossier.reqTotal}）`,
    `> 时限提醒：${dossier.deadline.summary}`,
    '',
    '## 一、正式书面申诉申请书（可直接打印签字）',
    '```text',
    dossier.formalLetterText,
    '```',
    '',
    '## 二、理性沟通话术',
    ...dossier.communicationScripts.map(s => `- **${s.role}**：${s.text}`),
    '',
    '## 三、三级法定救济路线图',
    ...dossier.escalationSteps.map(st => `${st.step}. **${st.title}**：${st.desc}`)
  ];
  if (dossier.matchedRows.length) {
    lines.push('', '## 四、命中的本校公开条文依据');
    dossier.matchedRows.forEach(r => {
      const url = safeHttpUrl(r.source_url);
      lines.push(url ? `- [${r.title}](${url})（${r.domain || '公开库'}）` : `- ${r.title}（${r.domain || '公开库'}）`);
    });
  }
  return maskSensitiveInput(lines.join('\n').trim());
}

export function buildAppealDeadlineIcs(dossier, { referenceDate = new Date() } = {}) {
  const deadlineStr = String(dossier?.deadline?.deadlineDate || '').trim();
  if (!dossier?.deadline?.hasDate || !/^\d{4}-\d{2}-\d{2}$/.test(deadlineStr)) return '';
  const [y, m, d] = deadlineStr.split('-').map(Number);
  const startUtc = Date.UTC(y, m - 1, d);
  const check = new Date(startUtc);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return '';
  const endDt = new Date(startUtc + 86400000);
  const ref = referenceDate instanceof Date && !Number.isNaN(referenceDate.getTime()) ? referenceDate : new Date();
  const pad2 = (n) => String(n).padStart(2, '0');
  const dtStart = `${y}${pad2(m)}${pad2(d)}`;
  const dtEnd = `${endDt.getUTCFullYear()}${pad2(endDt.getUTCMonth() + 1)}${pad2(endDt.getUTCDate())}`;
  const dtStamp = `${ref.getUTCFullYear()}${pad2(ref.getUTCMonth() + 1)}${pad2(ref.getUTCDate())}T000000Z`;
  const escIcs = (s) => maskSensitiveInput(String(s || '')).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const schoolLabel = maskSensitiveInput(String(dossier.school || '本校'));
  const scenario = dossier.scenario || APPEAL_SCENARIOS[0];
  const summary = `${schoolLabel} · ${scenario.short || scenario.label}法定申诉截止日`;
  const missingReq = (dossier.checklist || []).filter(item => item.required && !item.checked).map(item => item.label);
  const descParts = [
    `受理窗口：${scenario.office}`,
    `时限状态：${dossier.deadline.summary}`,
    `证据完备度：${dossier.readinessScore ?? 0}%（核心必备 ${dossier.reqDone ?? 0}/${dossier.reqTotal ?? 0}）`,
    missingReq.length ? `待补必备证据：${missingReq.join('；')}` : '核心必备证据已全部核齐，请一式两份签收留痕或 EMS 寄送。',
    `上位法依据：${scenario.statuteRef}`
  ];
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//WisdomCampus//Campus Appeal Deadline v18//CN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:wc-appeal-${scenario.id || 'general'}-${dtStart}@wisdomcampus.local`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART;VALUE=DATE:${dtStart}`,
    `DTEND;VALUE=DATE:${dtEnd}`,
    `SUMMARY:${escIcs(summary)}`,
    `DESCRIPTION:${escIcs(descParts.join('\n'))}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'TRIGGER:-P2D',
    `DESCRIPTION:${escIcs(`提前 2 天核齐原件：${summary}`)}`,
    'END:VALARM',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'TRIGGER:-PT6H',
    `DESCRIPTION:${escIcs(`最后 6 小时留痕递交：${summary}`)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  ];
  return `${lines.join('\r\n')}\r\n`;
}

export function formatAppealDossierPrintHtml(dossier) {
  if (!dossier) return '';
  const escH = (s) => maskSensitiveInput(String(s || '')).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>${escH(dossier.school)} ${escH(dossier.scenario.label)} 书面申诉卷宗</title>
  <style>
    body{font-family:"Noto Serif SC","Songti SC",serif;background:#F7F6F2;color:#1A1A18;margin:0;padding:28px;line-height:1.75;}
    .sheet{max-width:820px;margin:0 auto;background:#FFFDF9;border:1px solid #DFDDD4;padding:34px 40px;}
    .kicker{color:#C23B22;font-size:12px;font-weight:700;letter-spacing:.08em;}
    h1{margin:6px 0 12px;font-size:22px;border-bottom:2px solid #C23B22;padding-bottom:8px;}
    pre{white-space:pre-wrap;font-family:inherit;font-size:14px;background:#F7F6F2;border:1px solid #DFDDD4;padding:18px;margin:14px 0;}
    .box{background:#FFF5F2;border:1px solid #F3C4B8;padding:10px 14px;font-size:12.5px;margin-bottom:14px;}
    @media print{body{background:#fff;padding:0;}.sheet{border:none;padding:12px 20px;}}
  </style></head><body><div class="sheet">
    <div class="kicker">WISDOMCAMPUS · 智识校园 · 校园权益申诉正式卷宗（已自动本地脱敏）</div>
    <h1>${escH(dossier.school)} · ${escH(dossier.scenario.label)}</h1>
    <div class="box"><strong>时限护栏：</strong>${escH(dossier.deadline.summary)} ｜ <strong>证据完备度：</strong>${dossier.readinessScore}%（核心 ${dossier.reqDone}/${dossier.reqTotal}）</div>
    <pre>${escH(dossier.formalLetterText)}</pre>
    <div style="font-size:12px;color:#52504A;margin-top:14px;"><strong>提示：</strong>本卷宗依据国家教育部令第 41 号与学校公开规定自动生成，仅供理性合规维权参考；递交时请一式两份并请受理老师签署收件日期。</div>
  </div></body></html>`;
}
