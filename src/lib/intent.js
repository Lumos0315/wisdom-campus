/* #19 问题意图识别引擎：自动识别办事/时间/政策/比较/情绪/危机意图并路由不同检索策略 */

export const INTENT_META = {
  crisis: {
    id: 'crisis',
    label: '安全护航',
    strategy: '本地安全规则前置接管，严禁进入 AI 或公开社区',
    badgeClass: 'grade-d',
    icon: 'lifebuoy'
  },
  emotion: {
    id: 'emotion',
    label: '情绪关怀',
    strategy: '进入情绪关怀与私密心理支持，保护隐私不公开',
    badgeClass: 'grade-c',
    icon: 'sparkles'
  },
  compare: {
    id: 'compare',
    label: '跨校/方案比较类',
    strategy: '联动全国高校冲突地图并排对比口径与选项差异',
    badgeClass: 'grade-b',
    icon: 'arrows-left-right'
  },
  time: {
    id: 'time',
    label: '时间与节点类',
    strategy: '优先置顶运营层服务时刻表、校历截止日与红绿灯时效校验',
    badgeClass: 'grade-a',
    icon: 'clock'
  },
  policy: {
    id: 'policy',
    label: '政策与资格类',
    strategy: '优先检索 A 级高校官网制度条款，缺学校/年级时触发反向提问',
    badgeClass: 'grade-a',
    icon: 'shield-check'
  },
  procedure: {
    id: 'procedure',
    label: '办事与操作类',
    strategy: '优先输出 4 步实操路线、办理窗口、材料清单与边界提示',
    badgeClass: 'grade-b',
    icon: 'compass'
  }
};

export function classifyIntent(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return { ...INTENT_META.procedure, confidence: 0.5, matchedCue: '默认检索' };

  // 1. 优先对接核心安全检测
  if (window.WCCore && typeof window.WCCore.detectSafety === 'function') {
    const risk = window.WCCore.detectSafety(text);
    if (risk === 'crisis' || risk === 'health') {
      return { ...INTENT_META.crisis, confidence: 0.99, matchedCue: risk === 'crisis' ? '安全危机词' : '健康风险词' };
    }
  }

  // 2. 情绪关怀
  if (/(好累|想哭|焦虑|失眠|不想说话|情绪|难过|崩溃|压力好大|心情)/.test(text) && !/(怎么申请|怎么办|流程|时间|补考|断电)/.test(text)) {
    return { ...INTENT_META.emotion, confidence: 0.92, matchedCue: '情绪表达词' };
  }

  // 3. 比较类
  if (/(区别|对比|哪个好|还是|差异|不同学校|和.*比|vs|VS|优缺点)/.test(text)) {
    return { ...INTENT_META.compare, confidence: 0.91, matchedCue: '比较/差异关键词' };
  }

  // 4. 时间类
  if (/(几点|什么时候|截止|日期|时间|多久|几号|关门|开门|断电|熄灯|开放时间|报名时间)/.test(text)) {
    return { ...INTENT_META.time, confidence: 0.93, matchedCue: '时间/截点关键词' };
  }

  // 5. 政策资格类
  if (/(能不能|可不可以|可以吗|允许|会不会|影响|条件|门槛|要求|资格|算不算|覆盖|免修|保研|挂科|补考|缓考|处分|违禁)/.test(text)) {
    return { ...INTENT_META.policy, confidence: 0.90, matchedCue: '资格/规则判定词' };
  }

  // 6. 办事操作类
  if (/(怎么|如何|去哪|哪里办|流程|材料|步骤|申请|办理|打印|盖章|报修|挂失|预约|转专业)/.test(text)) {
    return { ...INTENT_META.procedure, confidence: 0.89, matchedCue: '流程/办理动词' };
  }

  return { ...INTENT_META.procedure, confidence: 0.78, matchedCue: '通用校园检索' };
}
