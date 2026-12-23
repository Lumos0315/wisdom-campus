import { extractStructuredSignals, maskSensitiveInput } from './text-signals.js';
import { esc } from './bus.js';
import { extractDomain } from './format-utils.js';
import { iconSvg } from './icons.js';
import { detectSchools } from './school-mention.js';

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
  { re: /报到|迎新|新生/, items: [['报到要带哪些材料', '新生报到材料清单'], ['校园卡与一卡通', '校园卡办理与挂失'], ['宿舍物品与床铺尺寸', '宿舍床铺尺寸规定']] },
  { re: /休学|复学|退学|保留学籍/, items: [['休学最长可以多久', '休学期限与申请条件'], ['复学要提前多久申请', '复学办理流程与材料'], ['因病休学医院证明要求', '因病休学诊断证明']] },
  { re: /毕业|学位|论文|查重/, items: [['学位证授予绩点要求', '学士学位授予条件'], ['毕业论文查重率红线', '毕业论文查重率要求'], ['挂科影响拿学位证吗', '补考重修影响学位证吗']] },
  { re: /心理|咨询|失眠|情绪/, items: [['校心理中心怎么预约', '心理中心预约方式'], ['心理咨询会记入档案吗', '心理咨询保密与档案规定'], ['校外就医医保怎么报销', '大学生医保校外就医报销']] },
  { re: /助学贷款|助学金|勤工|资助/, items: [['生源地贷款回执怎么交', '助学贷款回执单提交'], ['家庭经济困难认定材料', '家庭经济困难学生认定'], ['勤工助学岗位怎么申请', '勤工助学报名条件与流程']] }
];

export function buildRelatedFollowUpQuestions({ school = '', topicLabel = '', query = '', row = null } = {}) {
  const safeQuery = maskSensitiveInput(query || '');
  const hay = `${topicLabel || ''} ${row?.title || ''} ${safeQuery}`;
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
  const list = Array.isArray(matchedRows) ? matchedRows.filter(Boolean) : [];
  const top = list.find(r => !r.superseded_by && String(r.effectiveGrade || r.grade || '').toUpperCase() !== 'D') || null;
  if (!top) {
    return {
      lead: '暂未检索到可核验的公开条文，不编造外校或未经核实的口径。',
      steps: [],
      via: 'evidence-grounded',
      model: 'evidence-grounded'
    };
  }
  const rawAnswer = String(top.answer || '').replace(/\r\n/g, '\n').trim();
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
  const safeTopic = maskSensitiveInput(topicLabel || '');
  const safeQuery = maskSensitiveInput(query || '');
  return [
    `已核查学校：${school || (isArchive ? '全国高校' : '全国高校（未指定单校）')}`,
    isArchive
      ? `已核查议题：${safeTopic || safeQuery}`
      : `问题类型：${intentLabel || '校园规定'}${safeTopic ? ` · ${safeTopic}` : ''}`,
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
  const hay = maskSensitiveInput([row?.title || '', row?.answer || '', row?.caveat || '', leadText || ''].filter(Boolean).join('\n'));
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
export function buildEvidenceVerificationMeta(rows = [], { school = '', referenceDate = '' } = {}) {
  const active = (Array.isArray(rows) ? rows : []).filter(r => r && !r.superseded_by);
  const officialDomains = new Set();
  let gradeACount = 0;
  let crossVerifiedCount = 0;
  const dates = [];
  for (const r of active) {
    const grade = String(r.effectiveGrade || r.grade || '').toUpperCase();
    if (grade === 'A') gradeACount += 1;
    if (r.cross?.uniqueSources >= 3) crossVerifiedCount += 1;
    const safeUrl = (r.source_url && /^https?:\/\//i.test(String(r.source_url).trim())) ? String(r.source_url).trim() : '';
    const dom = extractDomain(safeUrl).toLowerCase();
    if (dom && (r.sourceTrust?.official || /\.(edu|gov)\.cn$/i.test(dom))) officialDomains.add(dom);
    const dt = String(r.source_date || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(dt)) dates.push(dt);
  }
  dates.sort();
  const oldestDate = dates[0] || '';
  const latestDate = dates[dates.length - 1] || '';
  const refStr = /^\d{4}-\d{2}-\d{2}$/.test(String(referenceDate || '').slice(0, 10))
    ? String(referenceDate).slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  let staleDays = 0;
  let hasStaleRisk = false;
  let staleYears = 0;
  if (latestDate) {
    const refMs = Date.parse(`${refStr}T00:00:00Z`);
    const latMs = Date.parse(`${latestDate}T00:00:00Z`);
    if (Number.isFinite(refMs) && Number.isFinite(latMs) && refMs > latMs) {
      staleDays = Math.floor((refMs - latMs) / 86400000);
      if (staleDays > 730) {
        hasStaleRisk = true;
        staleYears = Math.max(2, Math.floor(staleDays / 365));
      }
    }
  }
  const officialDomainCount = officialDomains.size;
  let summaryBadge = '';
  if (!active.length) {
    summaryBadge = school ? `暂未检索到 ${school} 现行有效官网条文` : '暂未检索到现行有效官网条文';
  } else if (hasStaleRisk) {
    summaryBadge = `需复核当年新规（最近核验 ${latestDate}，距今约 ${staleYears} 年）`;
  } else if (officialDomainCount > 0 && latestDate) {
    summaryBadge = `${officialDomainCount} 个官方域名可查 · 最近核验 ${latestDate}`;
  } else if (latestDate) {
    summaryBadge = `共 ${active.length} 条有效条文 · 最近核验 ${latestDate}`;
  } else {
    summaryBadge = `共 ${active.length} 条有效条文可查`;
  }
  return {
    activeCount: active.length,
    gradeACount,
    officialDomainCount,
    crossVerifiedCount,
    latestDate,
    oldestDate,
    staleDays,
    staleYears,
    hasStaleRisk,
    summaryBadge
  };
}
export function formatAnswerCitationMarkdown({ query = '', school = '', topicLabel = '', leadText = '', steps = [], evidenceList = [] } = {}) {
  const safeQ = maskSensitiveInput(query || '');
  const safeSchool = maskSensitiveInput(school || '');
  const safeTopic = maskSensitiveInput(topicLabel || '');
  const safeLead = maskSensitiveInput(cleanAiLeadText(leadText || ''));
  const activeRefs = (Array.isArray(evidenceList) ? evidenceList : []).filter(ev => ev && !ev.superseded_by && (ev.source_url || ev.title));
  const verifyMeta = buildEvidenceVerificationMeta(activeRefs, { school: safeSchool });
  const lines = [
    `## ${safeSchool ? `【${safeSchool}】` : ''}${safeQ || safeTopic || '校规核验结论'}`,
    `- **核验范围**：${safeSchool || '全国高校'}${safeTopic ? ` · ${safeTopic}` : ''}`,
    verifyMeta.activeCount ? `- **核验状态**：${verifyMeta.summaryBadge}` : '',
    safeLead ? `\n> ${safeLead}` : ''
  ];
  const stList = Array.isArray(steps) ? steps.slice(0, 5) : [];
  if (stList.length) {
    lines.push('', '### 办理要点');
    stList.forEach((st, i) => lines.push(`${i + 1}. **${maskSensitiveInput(st.title || `要点 ${i + 1}`)}**：${maskSensitiveInput(st.detail || '')}`));
  }
  const refs = activeRefs.slice(0, 3);
  if (refs.length) {
    lines.push('', '### 官网出处');
    refs.forEach((ev, i) => {
      const safeUrl = (ev.source_url && /^https?:\/\//i.test(String(ev.source_url).trim())) ? String(ev.source_url).trim() : '';
      const dom = extractDomain(safeUrl) || ev.source_type || '公开渠道';
      const dt = ev.source_date ? `（${String(ev.source_date).slice(0, 10)}）` : '';
      lines.push(`${i + 1}. ${maskSensitiveInput(ev.school || safeSchool)}《${maskSensitiveInput(ev.title || '公开条文')}》— ${dom}${dt}${safeUrl ? ` ${safeUrl}` : ''}`);
    });
  }
  lines.push('', `> 来源：WisdomCampus 365 校公开校规批注本（关键政策请以官网最新通知为准）`);
  return lines.filter(x => x !== undefined && x !== null).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
function extractFirstJsonObject(str) {
  const s = String(str || '');
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidates = fence ? [fence[1], s] : [s];
  for (const cand of candidates) {
    let depth = 0;
    let start = -1;
    let inStr = false;
    let escaped = false;
    for (let i = 0; i < cand.length; i++) {
      const ch = cand[i];
      if (inStr) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') { inStr = true; continue; }
      if (ch === '{') {
        if (depth === 0) start = i;
        depth += 1;
      } else if (ch === '}' && depth > 0) {
        depth -= 1;
        if (depth === 0 && start >= 0) {
          try {
            return JSON.parse(cand.slice(start, i + 1));
          } catch {
            start = -1;
          }
        }
      }
    }
  }
  return null;
}

export function parseAiEnhancementPayload(data) {
  const content = data?.choices?.[0]?.message?.content || data?.content || '';
  const parsed = extractFirstJsonObject(content);
  if (parsed && typeof parsed.lead === 'string' && parsed.lead.trim() && Array.isArray(parsed.steps)) {
    const cleanSteps = parsed.steps
      .slice(0, 6)
      .map((st, idx) => {
        if (typeof st === 'string' && st.trim()) return { title: `步骤 ${idx + 1}`, detail: st.trim(), grade: 'B' };
        if (st && typeof st === 'object' && String(st.detail || st.title || '').trim()) {
          return {
            title: String(st.title || `步骤 ${idx + 1}`).trim(),
            detail: String(st.detail || st.title || '').trim(),
            grade: ['A', 'B', 'C'].includes(String(st.grade || '').toUpperCase()) ? String(st.grade).toUpperCase() : 'B'
          };
        }
        return null;
      })
      .filter(Boolean);
    if (cleanSteps.length) {
      return { ok: true, lead: parsed.lead.trim(), steps: cleanSteps, via: 'ai-proxy', model: data?.model || 'glm-4-flash' };
    }
  }
  return { ok: false, reason: 'parse', message: 'AI 返回内容格式异常，未采用未经核对的内容' };
}

export function summarizeMultiSchoolConsensus(items = []) {
  const list = Array.isArray(items) ? items.filter(Boolean) : [];
  const matched = list.filter(it => it?.row && !it.row.superseded_by);
  const missingSchools = list.filter(it => (!it?.row || it.row.superseded_by) && it?.school).map(it => maskSensitiveInput(it.school));
  if (!matched.length) {
    return {
      matchedCount: 0,
      totalCount: list.length,
      missingSchools,
      sharedSignals: [],
      perSchoolHighlights: [],
      summaryText: missingSchools.length
        ? `本次对比的 ${missingSchools.join('、')} 暂未收录该议题官网原文，系统不拼凑外校条款。`
        : '暂无可对比的官网条款。'
    };
  }
  const THRESHOLD_RE = /(?:绩点|GPA)\s*[≥>=不低于达到]*\s*\d+(?:\.\d+)?|前\s*\d+(?:\.\d+)?%|零门槛|转出无限制|不设门槛|无挂科|不得挂科|\d{1,2}[:：]\d{2}\s*(?:断电|熄灯)|不断电|\d{3,4}\s*[Ww瓦]|(?:四级|六级|CET-?[46])\s*[≥>=达到]*\s*\d{3}\s*分?|\d+\s*元/;
  const officeCounts = new Map();
  const perSchoolHighlights = matched.map(it => {
    const r = it.row;
    const rawText = maskSensitiveInput(String(r.answer || '').replace(/\s+/g, ' ').trim());
    const sig = extractStructuredSignals(rawText);
    (sig.offices || []).forEach(o => officeCounts.set(o, (officeCounts.get(o) || 0) + 1));
    const thMatch = rawText.match(THRESHOLD_RE);
    const point = thMatch ? thMatch[0].trim() : (sig.risks[0] || sig.deadlines[0] || sig.offices[0] || '详见官网原文');
    return { school: maskSensitiveInput(it.school), grade: String(r.effectiveGrade || r.grade || 'B').toUpperCase(), highlight: point };
  });
  const sharedSignals = Array.from(officeCounts.entries())
    .filter(([, cnt]) => cnt >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([label]) => label);
  const parts = [];
  parts.push(`已独立核对 ${matched.length}/${list.length} 校官网原文`);
  if (perSchoolHighlights.length) {
    parts.push(`核心口径：${perSchoolHighlights.map(h => `${h.school}（${h.highlight}）`).join(' vs ')}`);
  }
  if (sharedSignals.length) parts.push(`共性受理部门：${sharedSignals.join('、')}`);
  if (missingSchools.length) parts.push(`未收录留白：${missingSchools.join('、')}`);
  return {
    matchedCount: matched.length,
    totalCount: list.length,
    missingSchools,
    sharedSignals,
    perSchoolHighlights,
    summaryText: `${parts.join('；')}。`
  };
}

export function formatMultiSchoolCompareMarkdown({ query = '', topicLabel = '', items = [] } = {}) {
  const list = Array.isArray(items) ? items : [];
  const safeQ = maskSensitiveInput(String(query || '').trim());
  const schools = list.map(it => maskSensitiveInput(it?.school || '')).filter(Boolean);
  const matchedCount = list.filter(it => it?.row && !it.row.superseded_by).length;
  const consensus = summarizeMultiSchoolConsensus(list);
  const lines = [
    `# 跨校批注对照：${schools.join(' vs ') || '多校对比'}`,
    topicLabel ? `- 核对议题：${maskSensitiveInput(topicLabel)}（已命中 ${matchedCount}/${list.length} 校）` : `- 命中进度：${matchedCount}/${list.length} 校`,
    safeQ ? `- 原始提问：${safeQ}` : '',
    consensus.summaryText ? `- 跨校核验速览：${consensus.summaryText}` : '',
    ''
  ];
  list.forEach((it, idx) => {
    const sch = maskSensitiveInput(it?.school || '') || `高校 ${idx + 1}`;
    const r = (it?.row && !it.row.superseded_by) ? it.row : null;
    if (!r) {
      lines.push(`## ${idx + 1}. ${sch}（暂未收录）`, '公开条款库暂未收录该校此议题的官网原文，不混入外校条款。', '');
      return;
    }
    const grade = String(r.effectiveGrade || r.grade || 'B').toUpperCase();
    const safeUrl = (r.source_url && /^https?:\/\//i.test(String(r.source_url).trim())) ? String(r.source_url).trim() : '';
    const dom = extractDomain(safeUrl) || r.source_type || '学校官网';
    const dt = r.source_date ? ` · ${String(r.source_date).slice(0, 10)}` : '';
    const excerpt = maskSensitiveInput(String(r.answer || '').replace(/\s+/g, ' ').trim()).slice(0, 220);
    lines.push(
      `## ${idx + 1}. ${sch}（${grade} 级出处）`,
      excerpt || '请点击下方官网原文查看完整条款。',
      `- 官网来源：${dom}${dt}${safeUrl ? ` ${safeUrl}` : ''}`,
      ''
    );
  });
  lines.push('> 来源：WisdomCampus 365 校公开校规批注本（各校原文独立核对，绝不交叉混写）');
  return lines.filter(x => x !== undefined && x !== null).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function extractUrlsFromText(text = '') {
  const matches = String(text || '').match(/https?:\/\/[^\s<>"'\]）)】、，。；;]+/gi) || [];
  return matches.map(u => u.replace(/[.,;:!?)]+$/, '')).filter(Boolean);
}

export function extractCriticalThresholds(text = '') {
  const s = String(text || '').replace(/：/g, ':');
  const out = new Map();
  for (const m of s.matchAll(/(?:平均学分)?(?:绩点|GPA)[^\d\n]{0,8}?(\d+(?:\.\d+)?)/gi)) {
    const v = parseFloat(m[1]);
    if (Number.isFinite(v) && v > 0 && v <= 5.5) out.set(`gpa:${v.toFixed(2)}`, m[0].trim());
  }
  for (const m of s.matchAll(/(\d+(?:\.\d+)?)\s*(kW|千瓦|瓦|W)(?![A-Za-z])/gi)) {
    const rawVal = parseFloat(m[1]);
    const unit = m[2].toLowerCase();
    const watts = (unit === 'kw' || unit === '千瓦') ? Math.round(rawVal * 1000) : Math.round(rawVal);
    if (Number.isFinite(watts) && watts >= 50 && watts <= 10000) out.set(`power:${watts}W`, m[0].trim());
  }
  for (const m of s.matchAll(/(\d+(?:\.\d+)?)\s*%/g)) {
    const v = parseFloat(m[1]);
    if (Number.isFinite(v) && v >= 0 && v <= 100) out.set(`pct:${v.toFixed(1)}%`, m[0].trim());
  }
  for (const m of s.matchAll(/(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?!\d)/g)) {
    const hh = String(Number(m[1])).padStart(2, '0');
    out.set(`time:${hh}:${m[2]}`, `${hh}:${m[2]}`);
  }
  for (const m of s.matchAll(/(?:四级|六级|CET-?[46]|体测|总分|成绩|分数)[^\d\n]{0,8}?(\d{2,3}(?:\.\d+)?)\s*分?/gi)) {
    const v = parseFloat(m[1]);
    if (Number.isFinite(v) && v >= 30 && v <= 750) out.set(`score:${v.toFixed(1)}`, m[0].trim());
  }
  return out;
}

export function validateAiEnhancementAgainstEvidence(aiRes, matchedRows = [], { activeSchool = '' } = {}) {
  if (!aiRes || !aiRes.ok) return aiRes || { ok: false, reason: 'invalid', message: 'AI 补答结果无效' };
  const rows = (Array.isArray(matchedRows) ? matchedRows : []).filter(r => r && !r.superseded_by && String(r.effectiveGrade || r.grade || '').toUpperCase() !== 'D');
  const allowedSchools = new Set();
  const allowedDomains = new Set();
  const allowedMetrics = new Map();
  const addAllowed = (name) => {
    const clean = String(name || '').trim();
    if (clean) allowedSchools.add(clean);
  };
  const addAllowedUrl = (url) => {
    const dom = String(extractDomain(url) || '').toLowerCase().replace(/^www\./, '');
    if (dom) allowedDomains.add(dom);
  };
  addAllowed(activeSchool);
  rows.forEach(r => {
    addAllowed(r.school);
    const evText = `${r.title || ''} ${r.answer || ''} ${r.caveat || ''}`;
    const inEv = detectSchools(evText);
    (inEv.schools || []).forEach(addAllowed);
    if (r.source_url) addAllowedUrl(r.source_url);
    extractUrlsFromText(`${r.answer || ''} ${r.caveat || ''}`).forEach(addAllowedUrl);
    for (const [k, label] of extractCriticalThresholds(evText).entries()) {
      if (!allowedMetrics.has(k)) allowedMetrics.set(k, label);
    }
  });

  const safeLead = maskSensitiveInput(String(aiRes.lead || '').trim());
  const safeSteps = (Array.isArray(aiRes.steps) ? aiRes.steps : []).map((st, idx) => ({
    ...st,
    title: maskSensitiveInput(String(st?.title || `步骤 ${idx + 1}`).trim()),
    detail: maskSensitiveInput(String(st?.detail || '').trim())
  })).filter(st => st.detail);

  if (!safeLead || !safeSteps.length) {
    return { ok: false, reason: 'empty', message: 'AI 补答内容为空，已保留 100% 官网原文摘录' };
  }

  const aiText = [safeLead, ...safeSteps.map(s => `${s.title} ${s.detail}`)].join('\n');
  if (allowedSchools.size > 0) {
    const mentioned = detectSchools(aiText, Array.from(allowedSchools)).schools || [];
    const leakedSchools = mentioned.filter(s => !allowedSchools.has(s));
    if (leakedSchools.length) {
      return {
        ok: false,
        reason: 'cross-school',
        leakedSchools,
        message: `防串校防火墙已拦截 AI 补答（疑似混入外校：${leakedSchools.join('、')}），当前保留 100% 官网原文摘录。`
      };
    }
  }

  const emittedUrls = extractUrlsFromText(aiText);
  if (emittedUrls.length) {
    const allowedDomList = Array.from(allowedDomains);
    const leakedUrls = emittedUrls.filter(u => {
      const host = String(extractDomain(u) || '').toLowerCase().replace(/^www\./, '');
      if (!host) return true;
      return !allowedDomList.some(d => host === d || host.endsWith(`.${d}`));
    });
    if (leakedUrls.length) {
      return {
        ok: false,
        reason: 'fabricated-url',
        leakedUrls,
        message: `防幻觉链接防火墙已拦截 AI 编造的未核验网址（${leakedUrls.slice(0, 2).join('、')}），当前保留 100% 官网原文摘录。`
      };
    }
  }

  if (rows.length > 0) {
    const emittedMetrics = extractCriticalThresholds(aiText);
    const fabricatedMetrics = [];
    for (const [k, label] of emittedMetrics.entries()) {
      if (!allowedMetrics.has(k)) fabricatedMetrics.push(label);
    }
    if (fabricatedMetrics.length) {
      return {
        ok: false,
        reason: 'fabricated-metric',
        fabricatedMetrics,
        message: `防幻觉数值防火墙已拦截 AI 编造的未核实门槛数字（${fabricatedMetrics.slice(0, 3).join('、')}），当前保留 100% 官网原文摘录。`
      };
    }
  }

  return { ...aiRes, ok: true, lead: safeLead, steps: safeSteps };
}
