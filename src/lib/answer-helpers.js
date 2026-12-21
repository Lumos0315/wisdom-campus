import { extractStructuredSignals } from './action-kit-engine.js';
import { esc } from './bus.js';
import { extractDomain } from './format-utils.js';
import { iconSvg } from './icons.js';

export function cleanAiLeadText(text) {
  return String(text || '').replace(/\r\n/g, '\n')
    .replace(/\n+\s*((?:\[\d+\]\s*)+)(?=\n|$)/g, ' $1')
    .replace(/^\s*((?:\[\d+\]\s*)+)\s*\n+/g, '$1')
    .replace(/\n+/g, ' ').trim();
}
export function inferSimulatorScenario(text = '') {
  const q = String(text || '');
  if (/(保研|推免|免试攻读)/.test(q)) return 'baoyan';
  if (/(体测|体质健康|免测)/.test(q)) return 'pe';
  if (/(奖学金|国奖|励志|评优)/.test(q)) return 'scholarship';
  if (/(四六级|四级|六级)/.test(q)) return 'cet';
  if (/(缓考|补考|旷考)/.test(q)) return 'defer';
  if (/(宿舍|寝室|吹风机|电器)/.test(q)) return 'dorm';
  return 'transfer';
}

const FOLLOW_UP_MAP = [
  { re: /转专业/, items: [['绩点与排名怎么算', '转专业绩点排名要求'], ['挂科了还能转吗', '挂科可以转专业吗'], ['转专业后怎么补修课程', '转专业学分认定与补修']] },
  { re: /四六级|四级|六级/, items: [['缺考会停考下次吗', '四六级缺考停考规定'], ['报名费与缴费时间', '四六级报名费用'], ['口试怎么报考', '四六级口试报考条件']] },
  { re: /缓考|补考/, items: [['缓考成绩怎么计算', '缓考成绩计算方式'], ['需要哪级医院证明', '缓考医院诊断证明要求'], ['补考没过怎么办', '补考不及格重修规定']] },
  { re: /宿舍|寝室|吹风机|电器|断电/, items: [['几点断电熄灯', '宿舍几点断电熄灯'], ['违章电器怎么处分', '宿舍违章电器处分规定'], ['如何申请换宿舍', '怎么申请换宿舍']] },
  { re: /奖学金|国奖|评优/, items: [['挂科补考影响评奖吗', '挂科补考能评奖学金吗'], ['体测未达标能评优吗', '体测没过影响奖学金吗'], ['助学金能和奖学金兼得吗', '国家助学金和奖学金兼得']] },
  { re: /保研|推免|夏令营/, items: [['推免外语六级门槛', '保研六级分数要求'], ['重修课程影响推免吗', '挂科重修影响保研吗'], ['竞赛加分怎么认定', '保研科研竞赛加分细则']] },
  { re: /体测|免测/, items: [['体测不及格影响毕业吗', '体测没过能毕业吗'], ['免测需要什么材料', '体测免测申请材料'], ['体测缓测怎么预约', '体测缓测申请流程']] },
  { re: /选课|退课|学分/, items: [['退课截止时间', '选课退课截止时间'], ['每学期学分上限', '每学期选课学分上限'], ['重修怎么选课', '课程重修报名流程']] },
  { re: /报到|迎新|新生/, items: [['报到要带哪些材料', '新生报到材料清单'], ['校园卡与一卡通', '校园卡办理与挂失'], ['宿舍物品与床铺尺寸', '宿舍床铺尺寸规定']] }
];

export function buildRelatedFollowUpQuestions({ school = '', topicLabel = '', query = '', row = null } = {}) {
  const hay = `${topicLabel || ''} ${row?.title || ''} ${query || ''}`;
  const sch = String(school || '').trim();
  const matched = FOLLOW_UP_MAP.find(g => g.re.test(hay));
  const pool = matched ? matched.items : [
    ['转专业要什么条件', '转专业条件'],
    ['四六级大一能考吗', '四六级报名条件'],
    ['缓考怎么申请', '缓考申请流程'],
    ['宿舍违章电器红线', '宿舍吹风机功率限制']
  ];
  const normQ = String(query || '').replace(/\s+/g, '');
  const out = [];
  for (const [label, qCore] of pool) {
    const fullQ = sch ? `${sch} ${qCore}` : qCore;
    if (normQ && fullQ.replace(/\s+/g, '') === normQ) continue;
    if (normQ && normQ.includes(qCore.slice(0, 4)) && !matched) continue;
    out.push({ label, query: fullQ });
    if (out.length >= 4) break;
  }
  return out;
}

export function renderSampleSchoolNotice(school) {
  if (!school) return '';
  return `<div class="surface-paper row-between" id="askSampleSchoolNotice"><span class="caption-3">你没有指定学校：以下结论以「<strong>${esc(school)}</strong>」作为样例校展示，不代表你所在学校的规定。</span> <button type="button" class="btn ghost sm shrink-0" id="askPickSampleSchoolBtn">换一所学校</button> </div>`;
}
export function buildResultEvidenceChainStates({ school, fromQuerySchool, topicLabel, row, refused = false }) {
  const domain = row ? (extractDomain(row.source_url) || row.source_type || '学校公开渠道') : '';
  const date = row?.source_date || '';
  const grade = row ? String(row.effectiveGrade || row.grade || 'B').toUpperCase() : '';
  if (refused) {
    return [
      { status: 'done', detail: school ? `锁定学校：${school}${fromQuerySchool ? '（来自你的提问）' : ''}` : '已在全部学校范围检索' },
      { status: 'done', detail: topicLabel ? `识别议题：${topicLabel}` : '已提取问题关键词' },
      { status: 'warn', detail: '未找到对应的学校官网公开页面' },
      { status: 'warn', detail: '暂无满足可信标准的公开规定（不拼凑外校内容）' },
      { status: 'warn', detail: '如实说明查不到，并为你保留向本校同学求助的入口' }
    ];
  }
  return [
    { status: 'done', detail: school ? `锁定学校：${school}${fromQuerySchool ? '（来自你的提问）' : ''}` : '按相关性匹配公开规定' },
    { status: 'done', detail: topicLabel ? `定位议题：${topicLabel}` : `命中条目 ${row?.title || ''}` },
    { status: 'done', detail: `找到官网出处：${row?.source_type || '学校官网'}`, domain, date: date || '近期核验' },
    { status: 'done', detail: `核对时效与来源：${grade} 级出处 · ${row?.trafficLight?.label || '处于有效核验期'}` },
    { status: 'done', detail: '整理要点并附上官网原文链接' }
  ];
}

export function renderScheduleHitBox(scheduleHit) {
  if (!scheduleHit) return '';
  const isDemo = scheduleHit.is_demo !== false;
  return `<div class="surface-paper stack-xs mt-sm"><div class="row-between"><span class="caption-3 text-accent">${iconSvg('clock', 'sm')} 校园服务时间 · ${esc(scheduleHit.catLabel || '生活服务')}</span> <span class="caption-5">${isDemo ? '通用参考模板' : `${esc(scheduleHit.school_name || '本校')}实测`}</span> </div><strong class="title-2">${esc(scheduleHit.name)}</strong> <p class="body-2 text-primary"><strong>${esc(scheduleHit.hours)}</strong></p><p class="caption-3">位置：${esc(scheduleHit.location)} · ${esc(scheduleHit.note)}</p></div>`;
}

const STEP_TITLE_RULES = [
  [/(申请条件|基本条件|报名条件|报考资格|报名资格|准入条件|门槛|绩点|成绩要求|全日制|已满一学期|限报|资格)/, '申请条件与资格'],
  [/(材料|证件|证明|照片|复印件|表格|盖章|成绩单|申请表)/, '准备申请材料'],
  [/(系统|教务网|平台|网站|入口|线上|网报|登录|提交申请|填报)/, '办理入口与流程'],
  [/(截止|报名时间|申请时间|考试时间|工作日|春季学期|秋季学期|每学年|每学期|\d+月|\d+日|窗口期|起止|前完成)/, '关注时间节点'],
  [/(考核|笔试|面试|遴选|审核|审批|公示|录取)/, '考核与审核环节'],
  [/(费用|缴费|收费|\d+元)/, '费用说明'],
  [/(统筹|负责|教务处|本科生院|招生办公室|学籍科|学生处|学院|辅导员|宿管|联系|咨询|电话)/, '主管部门与咨询'],
  [/(依据|办法|规定|条例|通知|实施细则|适用范围|适用对象)/, '政策依据与范围']
];

export function buildGroundedDraft(matchedRows, opts = {}) {
  const top = matchedRows[0];
  const rawAnswer = String(top?.answer || '').replace(/\r\n/g, '\n').trim();
  const chunks = rawAnswer.split(/(?<=[。！？])|\n+/).map(s => s.trim()).filter(s => s.length >= 4);
  const refined = [];
  for (const c of chunks) {
    if (!c.includes('：') && !c.includes(':') && /[；;]/.test(c)) {
      const sub = c.split(/[；;]+/).map(x => x.trim()).filter(x => x.length >= 6);
      if (sub.length > 1) { refined.push(...sub); continue; }
    }
    refined.push(c);
  }
  const stepTitleFor = (text, used) => {
    const colonMatch = text.match(/^([\u4e00-\u9fa5A-Za-z0-9]{2,10})[：:]/);
    if (colonMatch) { const rawHead = colonMatch[1].trim(); if (rawHead && !used.has(rawHead)) return rawHead; }
    for (const [re, title] of STEP_TITLE_RULES) { if (re.test(text) && !used.has(title)) return title; }
    const lead = String(text || '').replace(/^[，。；：、\s]+/, '');
    const parts = lead.split(/[，。；;！？!?、\n：:]/).map(x => x.replace(/[，。；;！？!?、：:\s]+$/, '').trim()).filter(x => x.length >= 4);
    let clause = parts[0] || lead.replace(/[，。；;！？!?、：:\s]+$/, '').trim();
    if (clause.length > 24) {
      const shorter = clause.split(/[，。；;！？!?、\s]/).map(x => x.trim()).find(x => x.length >= 4 && x.length <= 24);
      clause = shorter || clause.slice(0, 24).replace(/[，。；;！？!?、：:\s]+$/, '');
    }
    return clause && !used.has(clause) ? clause : '';
  };
  const usedTitles = new Set();
  const steps = refined.slice(0, 4).map((s) => {
    const title = stepTitleFor(s, usedTitles);
    usedTitles.add(title);
    let detail = (detail => detail.startsWith(`${title}：`) || detail.startsWith(`${title}:`) ? detail.slice(title.length + 1).trim() : detail)(s);
    detail += /[。！？]$/.test(detail) ? '' : '。';
    return { title, detail, grade: top.effectiveGrade };
  });
  if (!steps.length) steps.push({ title: '核对本校官网原文', detail: rawAnswer || '请查看右侧学校官网原文。', grade: top.effectiveGrade });
  else if (top.caveat && steps.length < 4) steps.push({ title: '适用边界与复核', detail: String(top.caveat), grade: top.effectiveGrade });
  const sourceBrief = top.source_type ? `依据「${top.source_type}」` : '依据学校官网公开文件';
  const dateBrief = top.source_date ? `（${top.source_date}）` : '';
  const gradeBrief = opts.gradeContext ? ` · ${opts.gradeContext}` : '';
  const lead = `已为你核对 ${top.school}「${top.title}」${gradeBrief}：${sourceBrief}${dateBrief}整理出以下 ${steps.length} 项关键口径，右侧可直接打开官网原文复核。`;
  return { lead, steps, via: 'evidence-grounded', model: 'evidence-grounded' };
}
export function buildRefusalHelpDraft({ school = '', topicLabel = '', query = '', intentLabel = '', isArchive = false } = {}) {
  return [
    `已核查学校：${school || (isArchive ? '全国高校' : '全国高校（未指定单校）')}`,
    isArchive
      ? `已核查议题：${topicLabel || query}`
      : `问题类型：${intentLabel || '校园规定'}${topicLabel ? ` · ${topicLabel}` : ''}`,
    isArchive ? '已查可靠出处：0 条（未检索到官网公开规定）' : '已查公开出处：0 条（暂未找到官网明文规定）',
    isArchive ? '希望本校同学补充：最新书面口径、办理窗口或官网通知链接。' : '想请本校同学补充：当前学期的实际要求、办理窗口或官方公告链接。'
  ].join('\n');
}
export function renderQuerySchoolText(querySchool, activeSchool = '') {
  const qSch = String(querySchool || '').trim();
  if (!qSch) return '';
  const topSch = String(activeSchool || '').trim();
  if (topSch && topSch !== qSch) return `<span class="article-crumb-school" id="askActiveSchoolBadge">本次查询：${esc(qSch)}（当前学校：${esc(topSch)}）</span>`;
  return `<span class="article-crumb-school" id="askActiveSchoolBadge">${!topSch ? '本次查询：' : ''}${esc(qSch)}</span>`;
}
export function resolveCompareTopic(query = '', topicRes = {}) {
  const q = String(query || '');
  const topicNo = topicRes?.topicNos?.[0] || (/(宿舍|寝室|住宿)/.test(q) ? 125 : (/(缓考)/.test(q) ? 42 : 44));
  const topicLabel = topicRes?.matched?.[0]?.label || (topicNo === 42 ? '缓考申请' : (topicNo === 125 ? '换宿舍' : '四六级报名'));
  return { topicNo, topicLabel };
}
export function formatAiEnhancementError(status, serverMsg = '') {
  const msg = String(serverMsg || '').trim();
  const message = status === 429
    ? '今日 AI 补答次数已用完，可明天再试；上方官网条款与证据链不受影响。'
    : `AI 补答服务返回异常（${status}）${msg ? `：${msg}` : ''}`;
  return { ok: false, reason: 'http', status, message };
}
export function extractAnswerKeyBadges(row = null, leadText = '') {
  const hay = [row?.title || '', row?.answer || '', row?.caveat || '', leadText || ''].filter(Boolean).join('\n');
  if (!hay.trim()) return [];
  const signals = extractStructuredSignals(hay);
  const clip = (s) => {
    const clean = String(s || '').replace(/\s+/g, ' ').trim();
    return clean.length > 24 ? `${clean.slice(0, 24)}…` : clean;
  };
  const out = [];
  if (signals.deadlines.length) out.push({ kind: 'deadline', label: '关键节点', value: clip(signals.deadlines[0]) });
  if (signals.offices.length) out.push({ kind: 'office', label: '受理部门', value: clip(signals.offices[0]) });
  if (signals.materials.length) out.push({ kind: 'material', label: '核心材料', value: clip(signals.materials.slice(0, 2).join('、')) });
  if (signals.risks.length) out.push({ kind: 'risk', label: '防跑空红线', value: clip(signals.risks[0]) });
  return out.slice(0, 4);
}
export function formatAnswerCitationMarkdown({ query = '', school = '', topicLabel = '', leadText = '', steps = [], evidenceList = [] } = {}) {
  const lines = [
    `## ${school ? `【${school}】` : ''}${query || topicLabel || '校规核验结论'}`,
    `- **核验范围**：${school || '全国高校'}${topicLabel ? ` · ${topicLabel}` : ''}`,
    leadText ? `\n> ${cleanAiLeadText(leadText)}` : ''
  ];
  const stList = Array.isArray(steps) ? steps.slice(0, 5) : [];
  if (stList.length) {
    lines.push('', '### 办理要点');
    stList.forEach((st, i) => lines.push(`${i + 1}. **${st.title || `要点 ${i + 1}`}**：${st.detail || ''}`));
  }
  const refs = (Array.isArray(evidenceList) ? evidenceList : []).filter(ev => ev?.source_url || ev?.title).slice(0, 3);
  if (refs.length) {
    lines.push('', '### 官网出处');
    refs.forEach((ev, i) => {
      const dom = extractDomain(ev.source_url || '') || ev.source_type || '公开渠道';
      const dt = ev.source_date ? `（${String(ev.source_date).slice(0, 10)}）` : '';
      lines.push(`${i + 1}. ${ev.school || school}《${ev.title || '公开条文'}》— ${dom}${dt}${ev.source_url ? ` ${ev.source_url}` : ''}`);
    });
  }
  lines.push('', `> 来源：WisdomCampus 365 校公开校规批注本（关键政策请以官网最新通知为准）`);
  return lines.filter(x => x !== undefined && x !== null).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
export function parseAiEnhancementPayload(data) {
  const content = data?.choices?.[0]?.message?.content || data?.content || '';
  const m = String(content).match(/\{[\s\S]*\}/);
  if (m) {
    try {
      const parsed = JSON.parse(m[0]);
      if (parsed.lead && Array.isArray(parsed.steps) && parsed.steps.length) {
        return { ok: true, ...parsed, via: 'ai-proxy', model: data?.model || 'glm-4-flash' };
      }
    } catch {}
  }
  return { ok: false, reason: 'parse', message: 'AI 返回内容格式异常，未采用未经核对的内容' };
}
