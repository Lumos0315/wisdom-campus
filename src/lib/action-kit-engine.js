import { extractDomain } from './format-utils.js';
export const extractDomainSafe = extractDomain;
function extractRowSourceMeta(row) {
  return {
    domain: extractDomainSafe(row?.source_url || ''),
    sourceDate: row?.source_date ? String(row.source_date).slice(0, 10) : ''
  };
}
function createStepCollector(prefix) {
  const list = [];
  const add = (phase, text, critical = false) => {
    const clean = String(text || '').trim();
    if (!clean || list.some(it => it.text === clean)) return;
    list.push({ id: `${prefix}-${list.length + 1}`, phase, text: clean, critical });
  };
  return { list, add };
}
export function maskSensitiveInput(text = '') {
  return String(text || '')
    .replace(/\b1[3-9]\d{9}\b/g, '[手机号已隐藏]')
    .replace(/\b[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx]\b/g, '[身份证号已隐藏]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[邮箱已隐藏]')
    .replace(/(?:学号|工号)\s*[:：]?\s*[A-Za-z0-9]{6,16}/g, '学号：[学号已隐藏]');
}
export function applyDraftPlaceholders(text = '', fields = {}) {
  const src = String(text || '');
  const f = fields && typeof fields === 'object' ? fields : {};
  const clean = (v) => String(v || '').trim();
  const name = clean(f.name);
  const college = clean(f.college);
  const major = clean(f.major);
  const studentId = clean(f.studentId);
  let out = src;
  if (name) out = out.replace(/\[你的姓名\]/g, name);
  if (college) out = out.replace(/\[你的学院\]/g, college);
  if (major) {
    out = out.replace(/\[你的年级\/专业\]/g, major);
    out = out.replace(/\[你的专业及班级\]/g, major);
  }
  if (studentId) out = out.replace(/\[你的学号\]/g, studentId);
  return out;
}
function uniqueNonEmpty(arr, max = 8) {
  const seen = new Set();
  const out = [];
  for (const raw of arr || []) {
    const val = String(raw || '').trim().replace(/^[，。；：、\s]+|[，。；：、\s]+$/g, '');
    if (!val || val.length < 2) continue;
    const key = val.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(val);
    if (out.length >= max) break;
  }
  return out;
}
const DEADLINE_PATTERNS = [
  /(?:20\d{2}\s*年\s*)?\d{1,2}\s*月\s*\d{1,2}\s*日(?:[（(][^）)]{1,8}[）)])?(?:\s*\d{1,2}[:：]\d{2})?(?:\s*(?:前|之前|截止|起至[^，。\n]{2,18}))?/g,
  /(?:截止(?:时间|日期)?|报名时间|申请时间|提交时间)\s*[:：]?\s*[^，。；\n]{3,28}/g,
  /(?:每[年学](?:春季|秋季)?(?:学期)?|大[一二三四](?:下|上)?学期?|开学后?\d+[周天]|考[试前]\d+[天日小时]|[0-9一二三四五六七八九十]+个?工作日内?)/g
];
const OFFICE_PATTERNS = [
  /(?:本科生院|研究生院|教务处|学生处|学工处|学工部|资助中心|宿管中心|后勤集团|保卫处|财务处|图书馆|校医院|心理健康中心|学院教务办|学院学工办|教学秘书|辅导员|班主任|宿管阿姨|楼栋宿管)/g,
  /(?:教务系统|学工系统|智慧校园|一站式办事大厅|今日校园|企业微信|官网通知栏)/g,
  /(?:[A-Za-z0-9\u4e00-\u9fa5]{1,8}(?:楼|馆|大厅|服务中心)\s*\d{3,4}(?:室|窗口)?)/g
];
const MATERIAL_PATTERNS = [
  /(?:(?:书面|纸质|电子)?(?:申请表|审批表|登记表|承诺书|情况说明|复核表))/g,
  /(?:(?:盖章版|教务处)?成绩单|绩点证明|排名证明|在读证明|学籍证明)/g,
  /(?:(?:二级甲等及以上|三甲|校)?医院(?:诊断证明|病历|休学证明|发票)|请假条)/g,
  /(?:学生证|身份证(?:复印件)?|校园卡|准考证|一寸照片|银行卡|贫困证明|家庭经济困难认定表)/g,
  /(?:辅导员(?:签字|审核|盖章)|学院(?:签字|盖章|审批)|任课教师(?:签字|同意)|家长(?:签字|知情同意书))/g
];
const RISK_PATTERNS = [
  /(?:逾期[^，。；\n]{0,18})/g,
  /(?:不得|严禁|禁止|不允许|不予受理|取消资格|记过|警告|退回)[^，。；\n]{0,22}/g,
  /(?:须先|必须|务必|缺一不可|原件与复印件|仅限一次|不可逆)[^，。；\n]{0,22}/g
];
export function extractStructuredSignals(text = '') {
  const src = String(text || '');
  const matchAll = (patterns) => {
    const hits = [];
    for (const re of patterns) {
      const copy = new RegExp(re.source, re.flags);
      let m;
      while ((m = copy.exec(src)) !== null) { hits.push(m[0]); }
    }
    return uniqueNonEmpty(hits, 8);
  };
  return {
    deadlines: matchAll(DEADLINE_PATTERNS),
    offices: matchAll(OFFICE_PATTERNS),
    materials: matchAll(MATERIAL_PATTERNS),
    risks: matchAll(RISK_PATTERNS)
  };
}
export function buildActionChecklist({ school = '', topicLabel = '', query = '', leadText = '', steps = [], row = null } = {}) {
  const combinedText = [query, leadText, row?.title || '', row?.answer || '', ...(steps || []).map(s => `${s.title || ''} ${s.detail || ''}`)].join('\n');
  const signals = extractStructuredSignals(combinedText);
  const { domain, sourceDate } = extractRowSourceMeta(row);
  const schoolName = school || row?.school || '本校';
  const topicName = topicLabel || row?.title || query || '该校园事项';
  const { list: items, add: pushItem } = createStepCollector('ak');
  pushItem('核对口径', domain ? `打开 ${schoolName} 官网原文（${domain}${sourceDate ? ` · ${sourceDate}` : ''}），确认当前学期细则是否有新修订` : `向 ${schoolName} ${signals.offices[0] || '教务办/辅导员'}确认「${topicName}」本学期最新书面通知`, true);
  if (signals.deadlines.length) pushItem('锁定时间', `核对关键时间节点：${signals.deadlines.slice(0, 3).join(' / ')}，建议提前 1–2 个工作日提交`, true);
  if (signals.materials.length) pushItem('备齐材料', `提前准备好并拍照留底：${signals.materials.slice(0, 5).join('、')}`, true);
  else pushItem('备齐材料', `准备好学生证/校园卡及与「${topicName}」相关的证明材料，纸质件拍照留底`, false);
  for (const st of (steps || []).slice(0, 3)) {
    const label = st.title ? `${st.title}：${st.detail || ''}` : (st.detail || '');
    if (label.trim().length >= 8) pushItem('按步办理', label.trim().slice(0, 110), false);
  }
  if (signals.offices.length) pushItem('提交受理', `对应受理部门/渠道：${signals.offices.slice(0, 3).join(' → ')}，提交后保留回执或系统截图`, false);
  if (signals.risks.length) pushItem('防跑空红线', `重点避坑：${signals.risks.slice(0, 2).join('；')}`, true);
  const verificationNote = sourceDate && Number(sourceDate.slice(0, 4)) <= 2023
    ? `当前命中的公开条款核验于 ${sourceDate}，属较早存档，正式提交前请务必核对本学期新通知。`
    : (domain ? `本清单依据 ${schoolName} 公开出处（${domain}${sourceDate ? `，核验于 ${sourceDate}` : ''}）生成，仅供办理准备参考。` : `本清单依据检索到的公开信息整理，实际办理以 ${schoolName} 主管部门最新书面口径为准。`);
  return { school: schoolName, topic: topicName, items, deadlines: signals.deadlines, offices: signals.offices, materials: signals.materials, risks: signals.risks, verificationNote };
}
export function computeActionKitReadiness(kit, checkedIds = new Set()) {
  const items = Array.isArray(kit?.items) ? kit.items : [];
  const doneSet = checkedIds instanceof Set ? checkedIds : new Set(checkedIds || []);
  const total = items.length;
  const done = items.filter(it => doneSet.has(it.id)).length;
  const criticalItems = items.filter(it => it.critical);
  const criticalTotal = criticalItems.length;
  const criticalDone = criticalItems.filter(it => doneSet.has(it.id)).length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const readyToSubmit = total > 0 && criticalDone === criticalTotal;
  const statusLabel = !total ? '暂无清单项'
    : (done === total ? '全部就绪 · 可直接提交'
      : (readyToSubmit ? '关键红线已核对 · 可提交' : `还有 ${criticalTotal - criticalDone} 项关键红线未核对`));
  return { done, total, pct, criticalDone, criticalTotal, readyToSubmit, statusLabel };
}
export function buildActionKitIcs(kit, { sourceUrl = '', referenceDate = null } = {}) {
  if (!kit) return '';
  const ref = referenceDate instanceof Date && !Number.isNaN(referenceDate.getTime()) ? referenceDate : new Date();
  const pad2 = (n) => String(n).padStart(2, '0');
  const escIcs = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
  let y = ref.getFullYear();
  let m = ref.getMonth() + 1;
  let d = ref.getDate() + 1;
  let hh = 9;
  let mm = 0;
  let hasExactDate = false;
  const rawDeadlines = (kit.deadlines || []).join(' ');
  const dm = rawDeadlines.match(/(?:(20\d{2})\s*年\s*)?(\d{1,2})\s*月\s*(\d{1,2})\s*日(?:\s*(\d{1,2})[:：](\d{2}))?/);
  if (dm) {
    y = dm[1] ? Number(dm[1]) : ref.getFullYear();
    m = Math.max(1, Math.min(12, Number(dm[2])));
    d = Math.max(1, Math.min(31, Number(dm[3])));
    hh = dm[4] != null ? Math.max(0, Math.min(23, Number(dm[4]))) : 9;
    mm = dm[5] != null ? Math.max(0, Math.min(59, Number(dm[5]))) : 0;
    hasExactDate = true;
  } else {
    const tmr = new Date(ref.getTime() + 86400e3);
    y = tmr.getFullYear(); m = tmr.getMonth() + 1; d = tmr.getDate();
  }
  const dtStart = `${y}${pad2(m)}${pad2(d)}T${pad2(hh)}${pad2(mm)}00`;
  const endH = Math.min(23, hh + 1);
  const dtEnd = `${y}${pad2(m)}${pad2(d)}T${pad2(endH)}${pad2(mm)}00`;
  const dtStamp = `${ref.getUTCFullYear()}${pad2(ref.getUTCMonth() + 1)}${pad2(ref.getUTCDate())}T${pad2(ref.getUTCHours())}${pad2(ref.getUTCMinutes())}00Z`;
  const summary = `${kit.school || '本校'} · ${kit.topic || '校园事项'}${hasExactDate ? '（截止提醒）' : '（待确认截止日）'}`;
  const descLines = [
    ...(kit.items || []).map((it, idx) => `${idx + 1}. [${it.phase}] ${it.text}`),
    kit.verificationNote || '',
    sourceUrl ? `官网原文：${sourceUrl}` : ''
  ].filter(Boolean);
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//WisdomCampus//ActionKit v11//ZH',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:wc-ak-${y}${pad2(m)}${pad2(d)}-${Math.abs(String(summary).split('').reduce((a, c) => ((a << 5) - a + c.charCodeAt(0)) | 0, 0))}@wisdomcampus`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${escIcs(summary)}`,
    `DESCRIPTION:${escIcs(descLines.join('\n'))}`,
    kit.offices?.[0] ? `LOCATION:${escIcs(`${kit.school || ''} ${kit.offices[0]}`.trim())}` : '',
    sourceUrl ? `URL:${sourceUrl}` : '',
    'BEGIN:VALARM',
    'TRIGGER:-P1D',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escIcs(`提前 1 天提醒：${summary}`)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  ].filter(Boolean).join('\r\n');
}
export function formatActionKitChecklistText(kit, checkedIds = new Set(), sourceUrl = '') {
  const done = checkedIds instanceof Set ? checkedIds : new Set(checkedIds || []);
  return [
    `【${kit?.school || '本校'} · ${kit?.topic || '校园事项'} 办事清单】`,
    ...(kit?.items || []).map(it => `${done.has(it.id) ? '[x]' : '[ ]'} [${it.phase}] ${it.text}`),
    '',
    kit?.verificationNote || '',
    sourceUrl ? `官网原文：${sourceUrl}` : ''
  ].filter(Boolean).join('\n');
}
export function buildCounselorMessage({ school = '', topicLabel = '', query = '', row = null, tone = 'apply' } = {}) {
  const schoolName = school || row?.school || '咱们学校';
  const topicName = topicLabel || row?.title || query || '校园事务';
  const { domain, sourceDate } = extractRowSourceMeta(row);
  const citeRef = domain ? `（我已查阅学校官网 ${domain}${sourceDate ? ` ${sourceDate} ` : ''}的相关规定）` : '';
  if (tone === 'appeal') {
    return [
      `老师您好，我是 [你的年级/专业] 的 [你的姓名]（学号：[你的学号]）。`,
      `关于「${topicName}」的审核/认定结果，我对照了 ${schoolName} 的公开细则${citeRef}，目前有一处客观情况希望申请复核：[用 1 句话写明时间与具体差异]。`,
      `我已整理好相关证明材料，请问方便在什么时间到办公室当面说明，或按哪个流程提交正式复核申请？谢谢老师！`
    ].join('\n');
  }
  if (tone === 'urgent') {
    return [
      `老师您好，我是 [你的年级/专业] 的 [你的姓名]（学号：[你的学号]），有紧急情况需向您报备。`,
      `因 [突发原因，如校医院/三甲医院急诊]，我需要尽快办理「${topicName}」${citeRef}，相关证明已先拍照留存。`,
      `请问现在应该先在系统提交还是直接去学院教务办/学生处补办手续？麻烦老师指点，非常感谢！`
    ].join('\n');
  }
  return [
    `老师您好，我是 [你的年级/专业] 的 [你的姓名]（学号：[你的学号]）。`,
    `我计划办理「${topicName}」，已提前查看 ${schoolName} 公开规定${citeRef}并开始准备材料。`,
    `想跟您确认两件事：① 本学期提交的最终截止时间；② 除了常规材料外，学院层面是否还需要额外签字或补充证明？谢谢老师！`
  ].join('\n');
}
export function buildFormalApplicationDraft({
  school = '',
  topicLabel = '',
  query = '',
  row = null,
  tone = 'apply',
  materials = [],
  offices = []
} = {}) {
  const schoolName = school || row?.school || '学校';
  const topicName = topicLabel || row?.title || query || '相关校园事项';
  const targetOffice = offices[0] || '教务处 / 所在学院';
  const { domain, sourceDate } = extractRowSourceMeta(row);
  const docTitle = tone === 'appeal'
    ? `关于「${topicName}」的复核申请书`
    : (tone === 'urgent' ? `关于紧急办理「${topicName}」的情况说明与申请` : `关于办理「${topicName}」的申请书`);
  const matLines = (materials.length ? materials : ['个人学生证/身份证明复印件', '与本事项直接相关的证明材料'])
    .slice(0, 5)
    .map((m, i) => `  ${i + 1}. ${m}`);
  const basisLine = domain
    ? `本人已查阅 ${schoolName} 公开文件《${row?.title || topicName}》（来源：${domain}${sourceDate ? `，核验日期：${sourceDate}` : ''}），确认自身情况符合相关申请前提。`
    : `本人已对照 ${schoolName} 公开规定，按要求整理相关说明与佐证材料。`;
  return [
    docTitle,
    '',
    `尊敬的 ${schoolName}${targetOffice} 各位领导、老师：`,
    '',
    `  您好！本人 [你的姓名]，系 [你的学院] [你的专业及班级] 在读学生，学号 [你的学号]。因 [简要写明真实客观原因，不夸大不隐瞒]，现特向贵部门提出「${topicName}」的正式${tone === 'appeal' ? '复核' : ''}申请。`,
    '',
    `  一、情况说明与依据`,
    `  ${basisLine}`,
    `  [补充 1–2 句具体事实、时间节点或客观依据]`,
    '',
    `  二、随附证明材料`,
    ...matLines,
    '',
    `  三、个人承诺`,
    `  本人郑重承诺上述情况及所附材料均真实有效，愿积极配合学院与学校主管部门的审核安排。恳请批准为盼！`,
    '',
    `此致`,
    `敬礼！`,
    '',
    `申请人：[你的姓名]`,
    `学  号：[你的学号]`,
    `联系方式：[你的手机号（提交前手填）]`,
    `日  期：[YYYY 年 MM 月 DD 日]`
  ].join('\n');
}
export const SAMPLE_CAMPUS_NOTICES = [
  {
    id: 'notice-transfer',
    label: '转专业群通知',
    schoolHint: '湖南文理学院',
    topicHint: '转专业',
    text: '【教务通知转发】请拟申请本学期转专业的 2025 级同学注意：3 月 12 日 17:00 前登录教务系统提交申请，并打印纸质《本科生转专业申请表》一式两份，先找本学院辅导员签字、教学院长盖章，连同教务处盖章版成绩单交至综合楼 208 室学院教务办。逾期不予受理，在校期间仅限转专业一次，有违纪处分者不得申请。'
  },
  {
    id: 'notice-defer',
    label: '期末缓考通知',
    schoolHint: '华南农业大学',
    topicHint: '缓考',
    text: '各位同学，期末周因突发疾病或不可抗力无法参加考试的，务必在考试前 24 小时内提交缓考申请：携带二级甲等及以上医院诊断证明与病历原件及复印件、填写《课程缓考申请表》，经任课教师签字和辅导员审核后，送交教务处学籍科窗口审批。未办理缓考擅自缺考按旷考处理，取消补考资格。'
  },
  {
    id: 'notice-dorm',
    label: '宿舍安全检查通知',
    schoolHint: '武汉大学',
    topicHint: '宿舍吹风机',
    text: '【宿管通知】本周四晚 19:30 将开展全楼栋冬季宿舍安全复查，重点检查违章大功率电器、私拉电线及插线板过载情况。请各寝室在 12 月 24 日前自查整改，确需使用吹风机等电器请核对学校宿舍管理规定，违规电器一经查获将暂扣登记并通报所在学院，影响文明寝室评比。'
  }
];
export function parseCampusNotice(rawText = '', { fallbackSchool = '', detectedSchools = [], detectedTopics = [] } = {}) {
  const safeText = maskSensitiveInput(String(rawText || '').trim());
  const signals = extractStructuredSignals(safeText);
  const school = detectedSchools[0] || fallbackSchool || '';
  const topic = detectedTopics[0] || '';
  const { list: checklist, add: addStep } = createStepCollector('na');
  if (signals.deadlines.length) addStep('截止倒计时', `锁定时间节点：${signals.deadlines.slice(0, 3).join(' / ')}`, true);
  if (signals.materials.length) addStep('备齐材料与签章', `逐项核对并准备：${signals.materials.slice(0, 6).join('、')}`, true);
  if (signals.offices.length) addStep('提交与办理地点', `按流程前往/登录：${signals.offices.slice(0, 4).join(' → ')}`, false);
  if (signals.risks.length) addStep('红线避坑提醒', `注意限制条件：${signals.risks.slice(0, 3).join('；')}`, true);
  if (!checklist.length && safeText) addStep('人工核对', '这段通知缺少明确的日期或材料字段，建议直接向发布通知的辅导员或学院办公室确认截止时间与所需材料。', true);
  return { sanitizedText: safeText, school, topic, deadlines: signals.deadlines, offices: signals.offices, materials: signals.materials, risks: signals.risks, checklist };
}
export function compareNoticeWithOfficialClause(parsedNotice, matchedRow = null) {
  if (!matchedRow) {
    return {
      status: 'no_official_clause',
      badge: '暂未匹配到本校官网明文',
      summary: parsedNotice.school
        ? `公开条款库暂未检索到「${parsedNotice.school}」对应的官网正式条文，系统不拼凑外校规定；建议保留通知原文并向学院核对最新口径。`
        : '通知中未写明具体高校，选择你的学校后可自动交叉核对 365 校官网正式条款。',
      findings: []
    };
  }
  const officialSignals = extractStructuredSignals(`${matchedRow.title || ''}\n${matchedRow.answer || ''}`);
  const noticeAll = parsedNotice.sanitizedText || '';
  const findings = [];
  const missedMaterials = officialSignals.materials.filter(m => !noticeAll.includes(m.slice(0, 3)));
  if (missedMaterials.length) {
    findings.push({
      type: 'gap',
      text: `官网原文额外提及材料/签章：${missedMaterials.slice(0, 3).join('、')}（群通知未写明，建议一并确认避免跑空）`
    });
  }
  const missedRisks = officialSignals.risks.filter(r => !noticeAll.includes(r.slice(0, 4)));
  if (missedRisks.length) {
    findings.push({
      type: 'warn',
      text: `官网原文另有硬性限制：${missedRisks.slice(0, 2).join('；')}`
    });
  }
  const { domain, sourceDate } = extractRowSourceMeta(matchedRow);
  findings.push({
    type: 'source',
    text: `已交叉核对 ${matchedRow.school} 公开条文《${matchedRow.title || '官方规定'}》（${domain || matchedRow.source_type || '学校官网'}${sourceDate ? ` · ${sourceDate}` : ''}）`
  });
  return {
    status: missedMaterials.length || missedRisks.length ? 'needs_attention' : 'verified',
    badge: missedMaterials.length || missedRisks.length ? '发现通知遗漏项 · 建议补充确认' : '已与本校官网条款交叉核对',
    summary: missedMaterials.length || missedRisks.length
      ? `对照 ${matchedRow.school} 官网原文，这条群通知可能省略了部分前提或材料要求，已为你标出防跑空提醒。`
      : `该通知核心要求与 ${matchedRow.school} 官网公开条文方向一致，可直接按下方清单准备办理。`,
    findings
  };
}
export function formatNoticeAuditMarkdown(parsed, audit, matchedRow = null) {
  if (!parsed) return '';
  const lines = [
    `【WisdomCampus 校园通知核验卡 · ${parsed.school || '校园'} · ${parsed.topic || '通知办理'}】`,
    audit?.badge ? `核验状态：${audit.badge}` : '',
    audit?.summary ? audit.summary : '',
    '',
    `· 截止时间：${parsed.deadlines?.length ? parsed.deadlines.join(' / ') : '通知未写明，务必向辅导员确认'}`,
    `· 受理窗口：${parsed.offices?.length ? parsed.offices.join(' · ') : '未写明，建议先问学院教务办'}`,
    `· 所需材料：${parsed.materials?.length ? parsed.materials.join('、') : '通知未列明'}`,
    `· 防跑空红线：${parsed.risks?.length ? parsed.risks.join('；') : '未检测到硬性否决词，仍建议提前 1 天提交'}`,
    '',
    ...(parsed.checklist || []).map(it => `[ ] [${it.phase}] ${it.text}`),
    matchedRow?.source_url ? `\n本校官网核验原文：${matchedRow.source_url}` : ''
  ].filter(Boolean);
  return lines.join('\n');
}
