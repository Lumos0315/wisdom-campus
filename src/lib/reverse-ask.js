/* ==========================================================================
   #9 反向提问多轮状态机（按计划书 A-5 & A-8 升级）
   - A-5：将「转学」从「转专业」规则里拆出，成为独立规则 transfer-school
   - A-8：接收问题中识别出的学校，直接预填并不再询问"你在哪所学校"
   ========================================================================== */

const REVERSE_RULES = [
  {
    id: 'makeup-exam',
    pattern: /(补考|重修|挂科|清考|学业预警)/,
    exclude: /(缓考)/,
    reason: '不同高校和年级的补考资格、重修覆盖绩点规则差异极大，先确认你的情况才能给出本校精准条款。',
    questions: [
      { key: 'school', label: '你在哪所学校？', type: 'school', required: true },
      { key: 'grade', label: '你现在大几？', type: 'choice', options: ['大一', '大二', '大三', '大四 / 毕业班', '研究生'] },
      { key: 'college', label: '涉及课程类型或学院方向', type: 'choice', options: ['公共必修课（高数/大英等）', '专业核心课', '公共选修课', '实验/体育课'] }
    ]
  },
  {
    id: 'change-major',
    pattern: /(转专业|辅修|双学位)/,
    exclude: /(转学)/,
    reason: '各校对大一/大二转出门槛、是否降级和跨院考核标准不同，补充以下信息可直达本校细则。',
    questions: [
      { key: 'school', label: '你在哪所学校？', type: 'school', required: true },
      { key: 'grade', label: '你目前所在年级？', type: 'choice', options: ['大一上', '大一下', '大二', '大三及以上'] },
      { key: 'college', label: '打算转入方向', type: 'choice', options: ['理工/计算机类', '经管/法学类', '人文/外语类', '医农/艺术类'] }
    ]
  },
  {
    id: 'transfer-school',
    pattern: /(转学|跨校转学|转去外校|转到别的学校)/,
    reason: '跨校转学涉及省级教育行政部门备案、原校与目标校双边同意及高考分数线限制，先确认你的具体情况。',
    questions: [
      { key: 'school', label: '你在哪所学校？', type: 'school', required: true },
      { key: 'grade', label: '目前在读阶段', type: 'choice', options: ['大一（未满一学期）', '大一下 / 大二', '大三及以上', '研究生'] },
      { key: 'college', label: '主要转学事由', type: 'choice', options: ['因病或身体原因', '确有特殊困难', '跨省转回生源地', '同省校际转学'] }
    ]
  },
  {
    id: 'scholarship',
    pattern: /(奖学金|助学金|困难认定|综测|资助|保研|推免)/,
    reason: '评奖与保研细则按学校、学院和年级分层制定，先明确你的背景避免套错比例与加分项。',
    questions: [
      { key: 'school', label: '你在哪所学校？', type: 'school', required: true },
      { key: 'grade', label: '当前年级', type: 'choice', options: ['大一', '大二', '大三', '大四', '研究生'] },
      { key: 'college', label: '更关注哪个维度？', type: 'choice', options: ['绩点排名门槛', '竞赛/论文综测加分', '困难认定与资助', '挂科一票否决边界'] }
    ]
  },
  {
    id: 'dorm-policy',
    pattern: /(换宿舍|断电|熄灯|违禁电器|空调|门禁|外宿|走读)/,
    exclude: /(养猫|养狗|养宠物|养蛇|报修)/,
    reason: '本科生/研究生公寓与不同校区楼栋的后勤规定差别明显，确认后精准匹配本校口径。',
    questions: [
      { key: 'school', label: '你在哪所学校？', type: 'school', required: true },
      { key: 'grade', label: '住宿身份', type: 'choice', options: ['本科生宿舍', '研究生公寓', '新生待分配'] },
      { key: 'college', label: '最关心哪项细则？', type: 'choice', options: ['断电熄灯时间', '电器功率限制', '调换宿舍审批', '晚归/门禁规则'] }
    ]
  }
];

/* 检测是否应该触发反向提问（A-8：若问题里已明确校名，预填该校并不再询问"你在哪所学校"） */
export function matchReverseAsk(query, currentSchool = '', alreadyClarified = false, opts = {}) {
  if (alreadyClarified) return null;
  const text = String(query || '').trim();
  if (!text || text.length < 3) return null;

  const detectedFromQuery = String(opts.detectedSchool || '').trim();
  const hasExplicitSchool = Boolean(detectedFromQuery) || /[\u4e00-\u9fa5]{2,10}(大学|学院)/.test(text);
  const hasExplicitGrade = /(大一|大二|大三|大四|研一|研二|研究生|本科)/.test(text);
  if (hasExplicitSchool && hasExplicitGrade) return null;

  const rule = REVERSE_RULES.find(r => r.pattern.test(text) && !(r.exclude && r.exclude.test(text)));
  if (!rule) return null;

  const prefill = detectedFromQuery || currentSchool || '';
  const schoolLockedFromQuery = Boolean(detectedFromQuery);

  return {
    ruleId: rule.id,
    originalQuery: text,
    reason: rule.reason,
    prefillSchool: prefill,
    schoolLockedFromQuery,
    questions: schoolLockedFromQuery
      ? rule.questions.filter(q => q.key !== 'school')
      : rule.questions
  };
}

export function buildClarifiedQuery(originalQuery, answers) {
  const parts = [];
  if (answers.school) parts.push(answers.school);
  if (answers.grade) parts.push(answers.grade);
  if (answers.college) parts.push(answers.college);
  const prefix = parts.length ? `[${parts.join(' · ')}] ` : '';
  return {
    displayQuery: `${prefix}${originalQuery}`,
    school: answers.school || '',
    grade: answers.grade || '',
    college: answers.college || '',
    searchQuery: originalQuery
  };
}
