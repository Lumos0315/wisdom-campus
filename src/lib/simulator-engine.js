import { extractDomainSafe } from './action-kit-engine.js';
export const SIMULATOR_SCENARIOS = [
  {
    id: 'transfer',
    label: '转专业资格推演',
    topicQuery: '转专业',
    questionNo: 52,
    tagline: '根据本校转专业公开办法，核对年级、挂科、处分与考核门槛',
    fields: [
      { key: 'grade', label: '当前年级', options: ['大一', '大二', '大三及以上'], defaultVal: '大一' },
      { key: 'failed', label: '必修课挂科情况', options: ['无挂科', '有 1 门挂科', '多门挂科'], defaultVal: '无挂科' },
      { key: 'discipline', label: '违纪处分记录', options: ['无处分', '有处分/未解除'], defaultVal: '无处分' },
      { key: 'gpa', label: '专业成绩排名', options: ['前 15%', '前 30%', '中等及以下'], defaultVal: '前 30%' }
    ]
  },
  {
    id: 'cet',
    label: '四六级报名资格',
    topicQuery: '四六级报名',
    questionNo: 44,
    tagline: '核对大一是否允许报考四级、六级前置 425 分要求与限报规则',
    fields: [
      { key: 'grade', label: '当前年级', options: ['大一上学期', '大一下学期', '大二及以上'], defaultVal: '大一上学期' },
      { key: 'targetLevel', label: '想报科目', options: ['英语四级 CET-4', '英语六级 CET-6'], defaultVal: '英语四级 CET-4' },
      { key: 'cet4Score', label: '四级最高分', options: ['未考 / <425', '已过 >=425'], defaultVal: '未考 / <425' }
    ]
  },
  {
    id: 'defer',
    label: '缓考 / 补考路径',
    topicQuery: '缓考',
    questionNo: 42,
    tagline: '核对突发疾病或冲突场景下能否办缓考、缺什么证明、会不会变旷考',
    fields: [
      { key: 'timing', label: '申请时机', options: ['考前已提交', '考试当天突发', '已考完补办'], defaultVal: '考前已提交' },
      { key: 'proof', label: '手头证明材料', options: ['校医院/二乙以上病历', '仅有药店小票/无证明'], defaultVal: '校医院/二乙以上病历' },
      { key: 'reason', label: '缓考原因', options: ['突发疾病住院/急诊', '重大竞赛/考试冲突', '个人私事/旅游'], defaultVal: '突发疾病住院/急诊' }
    ]
  },
  {
    id: 'dorm',
    label: '宿舍电器合规检查',
    topicQuery: '宿舍吹风机',
    questionNo: 125,
    tagline: '核对吹风机/小电器功率是否触发本校限电或违禁电器通报红线',
    fields: [
      { key: 'appliance', label: '电器类型', options: ['普通吹风机', '电煮锅/小太阳/卷发棒', '台灯/充电器'], defaultVal: '普通吹风机' },
      { key: 'wattage', label: '标称功率', options: ['<= 500W', '500W - 1000W', '> 1000W'], defaultVal: '500W - 1000W' },
      { key: 'where', label: '使用位置', options: ['寝室内插座', '楼层公共吹风区'], defaultVal: '寝室内插座' }
    ]
  },
  { id: 'scholarship', label: '奖学金评定资格', topicQuery: '奖学金 评定', questionNo: 6, tagline: '依据本校评奖评优公开办法，核对挂科一票否决、专业排位与体测/违纪红线', fields: [
      { key: 'tier', label: '目标奖项', options: ['国家奖学金 / 国家励志', '校级一等 / 二等奖学金', '单项 / 专项奖学金'], defaultVal: '校级一等 / 二等奖学金' },
      { key: 'rank', label: '专业综合排名', options: ['前 10%', '前 30%', '30% 以后'], defaultVal: '前 10%' },
      { key: 'failed', label: '本学年挂科情况', options: ['零挂科', '补考后及格', '仍有未通过课程'], defaultVal: '零挂科' },
      { key: 'discipline', label: '违纪与体测记录', options: ['无违纪且体测达标', '体测未达标', '有纪律处分'], defaultVal: '无违纪且体测达标' }
  ] }
];
function extractSentenceSnippet(text = '', pattern) {
  const sentences = String(text || '').split(/(?<=[。！？；\n])/).map(s => s.trim()).filter(Boolean);
  const hit = sentences.find(s => pattern.test(s));
  return hit ? hit.slice(0, 110) : '';
}
export function extractPolicyThresholds(clauseText = '') {
  const txt = String(clauseText || '');
  const wattMatch = txt.match(/(\d{3,4})\s*[Ww瓦]/);
  const rankMatch = txt.match(/前\s*(\d{1,2})\s*%/);
  return {
    blocksFreshmanCet: /(?:大一(?:上学期|第一学期|上)?(?:不|禁止|严禁|暂不|限报)|二年级起|大二起|大二方可)/.test(txt),
    allowsFreshmanCet: /(?:大一(?:下)?(?:可|允许|开放)|在校生均可)/.test(txt),
    requiresNoDiscipline: /(?:无违纪|未受.*处分|遵纪守法|无纪律处分)/.test(txt),
    requiresNoFail: /(?:无挂科|无不及格|全部及格|不得有不及格)/.test(txt),
    allowsFreshmanTransfer: /(?:一、二年级|大一.*大二|一年级)/.test(txt),
    blocksUpperTransfer: /(?:大三.*不|毕业班.*不|一、二年级)/.test(txt),
    requiresExamAssessment: /(?:笔试|面试|考核|测试|择优)/.test(txt),
    requiresHospitalProof: /(?:二级甲等|三甲|校医院|诊断证明|病历)/.test(txt),
    requiresBeforeExam: /(?:考前|考试前|开考前|提前)/.test(txt),
    bansHighPower: /(?:严禁|禁止|不得|违章电器|大功率|热得快|电煮锅)/.test(txt),
    requiresPePass: /(?:体测|体质健康|体育成绩).{0,8}(?:达标|合格|及格|良好)/.test(txt),
    maxWatts: wattMatch ? Number(wattMatch[1]) : null,
    rankPct: rankMatch ? Number(rankMatch[1]) : null
  };
}
const BENCHMARK_STRICT_RULES = {
  cet: (t) => t.blocksFreshmanCet,
  transfer: (t) => Boolean(t.requiresNoFail || t.rankPct),
  dorm: (t) => Boolean(t.bansHighPower || (t.maxWatts && t.maxWatts <= 800)),
  defer: (t) => Boolean(t.requiresHospitalProof && t.requiresBeforeExam),
  scholarship: (t) => Boolean(t.requiresNoFail || t.requiresNoDiscipline || t.rankPct)
};
export function computeNationalBenchmark(scenarioId, peerRows = []) {
  const rows = Array.isArray(peerRows) ? peerRows : [];
  if (!rows.length) return { totalPeers: 0, strictCount: 0, flexibleCount: 0, strictPct: 0, flexiblePct: 0, insight: '暂未拉取到全国同题对比切片' };
  const isStrict = BENCHMARK_STRICT_RULES[scenarioId];
  const strictCount = isStrict ? rows.filter(r => isStrict(extractPolicyThresholds(`${r.title || ''} ${r.answer || ''}`))).length : 0;
  const totalPeers = rows.length;
  const strictPct = Math.round((strictCount / totalPeers) * 100);
  const flexiblePct = 100 - strictPct;
  const labelMap = {
    cet: `在全国已收录的 ${totalPeers} 所高校中，约 ${strictPct}% 对大一首学期报考设限，约 ${flexiblePct}% 相对宽松。`,
    transfer: `在 ${totalPeers} 所高校公开办法中，约 ${strictPct}% 明确写入成绩排名或零挂科硬门槛，其余多以转入学院笔面试考核为主。`,
    dorm: `在 ${totalPeers} 所高校宿舍规定中，约 ${strictPct}% 明确禁用高功率发热电器或设限电阈值（常见 500W–800W）。`,
    defer: `在 ${totalPeers} 所高校缓考细则中，约 ${strictPct}% 同时要求「考前申请 + 医院诊断证明」，缺一项极易按旷考处理。`,
    scholarship: `在 ${totalPeers} 所高校奖学金评定细则中，约 ${strictPct}% 明确写入「零挂科 / 无处分 / 排名比例」硬门槛。`
  };
  return { totalPeers, strictCount, flexibleCount: Math.max(0, totalPeers - strictCount), strictPct, flexiblePct, insight: labelMap[scenarioId] || `已对照全国 ${totalPeers} 所高校同题公开规定。` };
}
export function evaluateScenario({ scenarioId, school = '', userInputs = {}, officialRow = null, peerRows = [] } = {}) {
  const scenario = SIMULATOR_SCENARIOS.find(s => s.id === scenarioId) || SIMULATOR_SCENARIOS[0];
  const benchmark = computeNationalBenchmark(scenario.id, peerRows);
  const domain = extractDomainSafe(officialRow?.source_url || '');
  const sourceDate = officialRow?.source_date ? String(officialRow.source_date).slice(0, 10) : '';
  if (!officialRow) {
    return {
      scenario,
      school: school || '未指定学校',
      verdict: 'unknown',
      verdictTitle: '本校暂未收录公开细则（诚实拒判）',
      verdictSummary: `公开条款库暂未收录「${school || '该校'}」关于「${scenario.label}」的官网原文。为避免误导，沙盘不套用外校门槛替你下结论。`,
      checks: [],
      actionPath: [
        `优先前往「${school || '本校'}」教务处/学生处官网检索「${scenario.topicQuery}」最新通知。`,
        '直接向学院辅导员或教务办确认本学期书面口径，避免凭外校经验做决定。'
      ],
      benchmark,
      officialMeta: null
    };
  }
  const txt = `${officialRow.title || ''}\n${officialRow.answer || ''}`;
  const t = extractPolicyThresholds(txt);
  const checks = [];
  const addCheck = (label, status, reason, quotePattern) => {
    checks.push({
      label,
      status, // 'pass' | 'warn' | 'blocker'
      reason,
      officialQuote: quotePattern ? extractSentenceSnippet(txt, quotePattern) : ''
    });
  };
  if (scenario.id === 'transfer') {
    if (userInputs.grade === '大三及以上') {
      addCheck('年级资格', 'blocker', '绝大多数高校（含本校办法）仅面向大一、大二本科生开放转专业，大三及以上通常不予受理。', /(?:年级|大一|大二|大三|毕业)/);
    } else {
      addCheck('年级资格', 'pass', `当前为 ${userInputs.grade}，落在常规转专业受理年级窗口内。`, /(?:年级|大一|大二)/);
    }
    if (userInputs.discipline === '有处分/未解除') {
      addCheck('纪律红线', t.requiresNoDiscipline ? 'blocker' : 'warn', '官网办法通常要求在校期间未受纪律处分，有未解除处分大概率直接被一票否决。', /(?:处分|违纪|遵纪)/);
    } else { addCheck('纪律红线', 'pass', '无违纪处分记录，满足基本品行前提。', /(?:处分|违纪|遵纪)/); }
    if (userInputs.failed === '无挂科') {
      addCheck('学业/挂科检查', 'pass', '当前无挂科记录，不会触发不及格课程限制。', /(?:挂科|不及格|成绩|绩点)/);
    } else if (t.requiresNoFail) {
      addCheck('学业/挂科检查', 'blocker', '本校公开条文提及不及格/挂科限制，存在挂科可能直接失去报名资格。', /(?:挂科|不及格|成绩)/);
    } else { addCheck('学业/挂科检查', 'warn', '虽未见「一刀切」禁报字样，但转入学院笔面试往往重点核查成绩单与挂科记录。', /(?:考核|面试|笔试|成绩)/); }
    if (t.rankPct && userInputs.gpa === '中等及以下') {
      addCheck('成绩排名门槛', 'warn', `官网条文出现「前 ${t.rankPct}%」相关比例要求，建议核对目标学院是否设绩点硬杠。`, /前\s*\d{1,2}\s*%/);
    } else { addCheck('考核录取环节', t.requiresExamAssessment ? 'warn' : 'pass', '通过初审后仍需参加转入学院组织的笔试或面试考核，择优公示录取。', /(?:笔试|面试|考核|择优)/); }
  } else if (scenario.id === 'cet') {
    if (userInputs.targetLevel === '英语六级 CET-6' && userInputs.cet4Score !== '已过 >=425') {
      addCheck('六级前置条件', 'blocker', '全国统一规定：英语四级成绩达到 425 分及以上方可报考六级，未达标无法同时报考。', /(?:425|六级|四级)/);
    } else { addCheck('科目报考资格', 'pass', '科目层级符合全国大学英语四六级基本报考顺序。', /(?:四级|六级|425)/); }
    if (userInputs.grade === '大一上学期') {
      if (t.blocksFreshmanCet) {
        addCheck('大一首学期限制', 'blocker', `${school} 公开条文对大一首学期报考有限制，通常需等到大一下或大二方可报名。`, /(?:大一|一年级|二年级|大二|限报)/);
      } else { addCheck('大一首学期限制', 'warn', '各校对大一上学期是否开放四级名额存在考位限制，建议以本学期教务处报名通知为准。', /(?:大一|报名|考位)/); }
    } else {
      addCheck('年级窗口', 'pass', `${userInputs.grade} 属于常规开放报考年级，重点关注考位抢报与学籍照片核对时间。`, /(?:报名|学籍|照片)/);
    }
  } else if (scenario.id === 'defer') {
    if (userInputs.reason === '个人私事/旅游') {
      addCheck('缓考事由红线', 'blocker', '高校缓考仅限突发疾病、住院或重大不可抗力/考试时间冲突，个人私事通常不予批准。', /(?:疾病|不可抗力|冲突|缓考)/);
    } else {
      addCheck('缓考事由', 'pass', `「${userInputs.reason}」属于常规可申请缓考的合理事由。`, /(?:疾病|住院|冲突|缓考)/);
    }
    if (userInputs.proof !== '校医院/二乙以上病历' && userInputs.reason === '突发疾病住院/急诊') {
      addCheck('证明材料红线', 'blocker', '药店小票或口头请假无法通过教务处审核，必须提供校医院或二级甲等及以上医院诊断证明与病历。', /(?:医院|诊断|病历|证明)/);
    } else { addCheck('证明材料', 'pass', '证明材料方向符合教务处核验要求，务必保留原件并拍照留底。', /(?:医院|诊断|病历|证明)/); }
    if (userInputs.timing === '已考完补办') {
      addCheck('提交时机红线', 'blocker', '绝大多数高校要求考试前办理缓考；考后补办极易被认定为旷考并取消正常补考资格，需立即联系学院教务办走特批说明。', /(?:考前|考试前|提前|旷考)/);
    } else if (userInputs.timing === '考试当天突发') {
      addCheck('提交时机', 'warn', '考试当天突发需立刻电话报备辅导员与任课老师，并在规定小时内补交医院急诊证明。', /(?:考前|突发|补交|小时)/);
    } else { addCheck('提交时机', 'pass', '考前提前走完审批流程，最稳妥。', /(?:考前|提前|审批)/); }
  } else if (scenario.id === 'dorm') {
    if (userInputs.where === '楼层公共吹风区' && userInputs.appliance === '普通吹风机') {
      addCheck('使用区域', 'pass', '在宿舍楼公共吹风区合规使用吹风机，通常不触发寝室违禁红线。', /(?:公共|吹风|宿舍)/);
    } else if (userInputs.appliance === '电煮锅/小太阳/卷发棒') {
      addCheck('电器品类红线', 'blocker', '纯发热类违章电器在绝大多数高校均属严禁品，一经查获面临暂扣与纪律通报风险。', /(?:严禁|禁止|违章|大功率|热得快)/);
    } else if (userInputs.wattage === '> 1000W' && (t.bansHighPower || (t.maxWatts && t.maxWatts < 1000))) {
      addCheck('功率阈值红线', 'blocker', `标称功率超过 1000W，极易触发寝室智能限电跳闸${t.maxWatts ? `（官网提及阈值约 ${t.maxWatts}W）` : ''}。`, /(?:\d{3,4}\s*[Ww瓦]|限电|大功率|跳闸)/);
    } else if (userInputs.wattage === '500W - 1000W') {
      addCheck('功率风险提示', 'warn', `该功率段处于多校限电临界区${t.maxWatts ? `（本校条文提及 ${t.maxWatts}W）` : ''}，建议优先在公共区使用或换低功率款。`, /(?:\d{3,4}\s*[Ww瓦]|吹风机|限电)/);
    } else { addCheck('功率与合规性', 'pass', '低功率常规电器风险较低，注意人走断电、不使用无 3C 认证插线板。', /(?:安全|插线板|断电|功率)/); }
  } else if (scenario.id === 'scholarship') {
    if (userInputs.failed === '零挂科') {
      addCheck('零挂科底线', 'pass', '本学年所有课程一次通过，满足综合奖学金最核心的学业底线。', /(?:挂科|不及格|全部及格|成绩)/);
    } else if (userInputs.tier !== '单项 / 专项奖学金') {
      addCheck('零挂科底线', 'blocker', '国家及校级综合奖学金普遍实行「零挂科一票否决」，即使补考及格通常也会失去当年参评资格。', /(?:挂科|不及格|补考|一票否决)/);
    } else { addCheck('单科/专项资格', 'warn', '部分竞赛或进步类单项奖学金口径相对灵活，但仍需核对本院是否要求无不及格课程。', /(?:单项|专项|竞赛|不及格)/); }
    if (userInputs.discipline === '有纪律处分') {
      addCheck('纪律处分红线', 'blocker', '受警告及以上纪律处分者在处分期内通常取消各类奖学金与评优资格。', /(?:处分|违纪|取消|一票否决)/);
    } else if (userInputs.discipline === '体测未达标') {
      addCheck('体测达标门槛', t.requiresPePass ? 'blocker' : 'warn', '多所高校将体质健康测试达标列为评奖评优前置条件，未达标需核查是否已办合规免测。', /(?:体测|体育|免测|达标)/);
    } else { addCheck('纪律与体测', 'pass', '无违纪记录且体测达标，品行与素质前提符合常规要求。', /(?:处分|违纪|体测|综合素质)/); }
    if (userInputs.tier === '国家奖学金 / 国家励志' && userInputs.rank !== '前 10%') {
      addCheck('专业排位门槛', 'blocker', '国家奖学金国家口径要求学业成绩与综合考评均在专业前 10%（特殊突出者放宽至前 30%），当前排位需重点核对破格条件。', /(?:10%|前\s*\d{1,2}\s*%|排名|综合考评)/);
    } else if (userInputs.rank === '30% 以后' && userInputs.tier !== '单项 / 专项奖学金') {
      addCheck('专业排位门槛', 'warn', `当前排位处于 30% 以后${t.rankPct ? `（本校条文提及前 ${t.rankPct}%）` : ''}，建议优先关注单项/竞赛专项奖学金。`, /(?:前\s*\d{1,2}\s*%|排名|综测)/);
    } else { addCheck('专业排位门槛', 'pass', `当前「${userInputs.rank}」具备申报「${userInputs.tier}」的常规竞争力，注意按时提交综测加分证明。`, /(?:排名|综测|评审|公示)/); }
  }
  const blockers = checks.filter(c => c.status === 'blocker');
  const warns = checks.filter(c => c.status === 'warn');
  const verdict = blockers.length > 0 ? 'blocked' : (warns.length > 0 ? 'conditional' : 'eligible');
  const verdictTitle = verdict === 'blocked'
    ? `触发 ${blockers.length} 项官网硬性红线（高概率被退回）`
    : (verdict === 'conditional'
      ? `基本可行，但有 ${warns.length} 处关键卡点需提前确认`
      : '条件匹配良好，可立即准备材料办理');
  const verdictSummary = verdict === 'blocked'
    ? `对照 ${school} 公开条文，你当前组合存在硬性阻断项（${blockers.map(b => b.label).join('、')}），建议先解决卡点或当面向学院确认是否有例外条款。`
    : (verdict === 'conditional'
      ? `你的基础条件与 ${school} 公开规定方向一致，重点核对「${warns.map(w => w.label).join('、')}」即可大幅降低跑空概率。`
      : `依据 ${school} 当前收录的公开规定，你的各项核心条件均在合规范围内，可以直接生成本校办事包按步骤推进。`);
  const actionPath = verdict === 'blocked'
    ? [
        `先处理阻断项：${blockers.map(b => `${b.label}（${b.reason.slice(0, 36)}…）`).join('；')}`,
        `点击下方「按此生成办事包」，切到「复核申诉 / 突发急办」话术先向辅导员核实例外口径。`
      ]
    : [
        `点击官网原文（${domain || officialRow.source_type || '公开渠道'}）复核本学期最新截止日期。`,
        `直接点击下方「按此生成本校办事包」，导出可勾选材料清单与辅导员沟通模板。`
      ];
  return {
    scenario,
    school,
    verdict,
    verdictTitle,
    verdictSummary,
    checks,
    actionPath,
    benchmark,
    officialMeta: {
      title: officialRow.title || scenario.label,
      domain: domain || officialRow.source_type || '学校官网',
      sourceUrl: officialRow.source_url || '',
      sourceDate: sourceDate || '近期核验',
      row: officialRow
    }
  };
}
export function formatSimulatorMarkdownReport(res) {
  if (!res) return '';
  const lines = [
    `【WisdomCampus 资格决策沙盘 · ${res.school || '目标高校'} · ${res.scenario?.label || '校规推演'}】`,
    `综合结论：${res.verdictTitle}`,
    res.verdictSummary || ''
  ];
  if (Array.isArray(res.checks) && res.checks.length) {
    lines.push('', ...res.checks.map((c, i) => `${i + 1}. [${c.status === 'pass' ? '通过' : (c.status === 'blocker' ? '红线' : '待确认')}] ${c.label}：${c.reason}`));
  }
  if (res.officialMeta?.sourceUrl) lines.push('', `官网依据：${res.officialMeta.sourceUrl}`);
  return lines.filter(Boolean).join('\n');
}
const VERDICT_RANK = { unknown: 0, blocked: 1, conditional: 2, eligible: 3 };
export function computeCounterfactualHints({ scenarioId, school, userInputs = {}, officialRow = null, peerRows = [] }) {
  if (!officialRow || !officialRow.answer) return [];
  const base = evaluateScenario({ scenarioId, school, userInputs, officialRow, peerRows });
  const baseRank = VERDICT_RANK[base.verdict] || 0;
  if (baseRank >= VERDICT_RANK.eligible) return [];
  const baseBlockers = base.checks.filter(c => c.status === 'blocker').length;
  const hints = [];
  for (const field of base.scenario.fields || []) {
    const curVal = userInputs[field.key];
    let best = null;
    for (const opt of field.options || []) {
      if (opt === curVal) continue;
      const alt = evaluateScenario({ scenarioId, school, userInputs: { ...userInputs, [field.key]: opt }, officialRow, peerRows });
      const altRank = VERDICT_RANK[alt.verdict] || 0;
      const altBlockers = alt.checks.filter(c => c.status === 'blocker').length;
      if (altRank > baseRank || altBlockers < baseBlockers) {
        const score = altRank * 10 - altBlockers;
        if (!best || score > best.score) {
          const reduced = Math.max(0, baseBlockers - altBlockers);
          const summary = alt.verdict === 'eligible'
            ? `改为「${opt}」→ 直接符合办理条件`
            : (alt.verdict === 'conditional' ? `改为「${opt}」→ 解除红线（仅余待确认项）` : `改为「${opt}」→ 消除 ${reduced} 项红线`);
          best = { score, fieldKey: field.key, fieldLabel: field.label, fromVal: curVal, toVal: opt, nextVerdict: alt.verdict, summary };
        }
      }
    }
    if (best) hints.push(best);
  }
  return hints.sort((a, b) => b.score - a.score).slice(0, 3).map(({ score, ...rest }) => rest);
}
