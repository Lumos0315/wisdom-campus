/* AI 客户端：只调用 Supabase Edge Function 代理，不在浏览器保存智谱 Key。
 *
 * 代理地址来自 js/ai-config.js 的 WC_AI_PROXY_URL。代理负责读取服务端
 * ZHIPU_API_KEY 并调用模型；本文件只发送问题文本，失败、超时或未配置时
 * 上层（core.js / flagships.js）会自动回退到本地规则，不把错误抛给用户。
 *
 * hasApiKey() 保持同步返回布尔值，供现有调用点直接判断；isConfigured()
 * 是更准确的别名，两者含义相同：代理地址已填写。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.WCAI = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  // 客户端超时要略大于代理的上游超时（30s），否则前端会先 abort，
  // 用户只看到"响应超时"，拿不到代理返回的 504 明确原因。
  const DEFAULT_TIMEOUT_MS = 34000;
  const STREAM_TIMEOUT_MS = 45000;
  // 与服务端 AI_MAX_TOKENS 保持一致的默认值，前端按场景可下调
  const DEFAULT_MAX_TOKENS = 700;

  /* 重复循环熔断：模型偶尔会陷入"同一句话反复输出"的退化状态并烧满 max_tokens。
   * 尾部片段在全文里重复 5 次以上即判定为循环，让上层回退到本地规则。 */
  function looksLikeLoop(text) {
    const s = String(text || '');
    if (s.length < 200) return false;
    const tail = s.slice(-40);
    if (tail.trim().length < 12) return false;
    let n = 0;
    let i = s.indexOf(tail);
    while (i !== -1 && n < 6) {
      n++;
      i = s.indexOf(tail, i + 1);
    }
    return n >= 5;
  }

  function proxyUrl() {
    return (typeof window !== 'undefined' && window.WC_AI_PROXY_URL) || '';
  }

  function isConfigured() {
    return Boolean(proxyUrl());
  }

  /* 兼容新版现有调用点：core.js / flagships.js / app.js 都是同步调用。 */
  function hasApiKey() {
    return isConfigured();
  }

  function deviceId() {
    try {
      const k = 'wc-device-id-v1';
      let id = localStorage.getItem(k);
      if (!id) {
        id = 'dev-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
        localStorage.setItem(k, id);
      }
      return id;
    } catch { return 'dev-anon'; }
  }

  async function post(payload, { timeout = DEFAULT_TIMEOUT_MS } = {}) {
    const url = proxyUrl();
    if (!url) throw new Error('未配置 AI 代理：请在 js/ai-config.js 中填写 WC_AI_PROXY_URL');
    if (typeof fetch !== 'function') throw new Error('当前环境不支持 fetch，无法调用 AI 代理');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-wc-device': deviceId() },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      let data = null;
      try { data = await res.json(); } catch { data = null; }
      if (!res.ok) {
        if (res.status === 429) {
          throw new Error((data && data.error) || '今日 AI 额度已用完，明天再来。站内 247 条手册与社区传承仍可免费检索。');
        }
        const message = data && data.error ? data.error : `AI 代理返回状态码 ${res.status}`;
        throw new Error(message);
      }
      if (data && data.error) throw new Error(data.error);
      return data;
    } catch (error) {
      if (error && error.name === 'AbortError') throw new Error('AI 代理响应超时');
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  function contentOf(data) {
    const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (!content) throw new Error('AI 代理返回内容为空');
    return content;
  }

  async function chat(messages, { timeout = DEFAULT_TIMEOUT_MS, temperature = 0.3, maxTokens = DEFAULT_MAX_TOKENS } = {}) {
    const data = await post({ messages, temperature, max_tokens: maxTokens }, { timeout });
    const text = contentOf(data);
    if (looksLikeLoop(text)) throw new Error('AI 输出陷入重复循环，已回退到本地规则');
    return text;
  }

  /* 流式对话：代理支持 stream 时逐段回调 onDelta(这一段, 到目前为止的全文)，返回全文；
   * 旧版代理不支持 stream，会照常返回一段完整 JSON，这里自动按普通结果处理。 */
  async function chatStream(messages, { timeout = STREAM_TIMEOUT_MS, temperature = 0.3, maxTokens = DEFAULT_MAX_TOKENS, onDelta } = {}) {
    const url = proxyUrl();
    if (!url) throw new Error('未配置 AI 代理：请在 js/ai-config.js 中填写 WC_AI_PROXY_URL');
    if (typeof fetch !== 'function') throw new Error('当前环境不支持 fetch，无法调用 AI 代理');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'text/event-stream, application/json', 'x-wc-device': deviceId() },
        body: JSON.stringify({ messages, temperature, max_tokens: maxTokens, stream: true }),
        signal: controller.signal
      });
      if (!res.ok) {
        let data = null;
        try { data = await res.json(); } catch { data = null; }
        if (res.status === 429) {
          throw new Error((data && data.error) || '今日 AI 额度已用完，明天再来。站内 247 条手册与社区传承仍可免费检索。');
        }
        throw new Error(data && data.error ? data.error : `AI 代理返回状态码 ${res.status}`);
      }
      const type = String(res.headers.get('content-type') || '');
      if (type.includes('text/event-stream') && res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        let full = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop();
          lines.forEach(line => {
            const text = line.trim();
            if (!text.startsWith('data:')) return;
            const payload = text.slice(5).trim();
            if (!payload || payload === '[DONE]') return;
            try {
              const parsed = JSON.parse(payload);
              const delta = parsed && parsed.choices && parsed.choices[0] && parsed.choices[0].delta && parsed.choices[0].delta.content;
              if (delta) { full += delta; if (onDelta) onDelta(delta, full); }
            } catch {}
          });
          // 流式下重复循环会一直烧到 max_tokens，一发现就主动断流，别让用户干等
          if (looksLikeLoop(full)) {
            try { await reader.cancel(); } catch {}
            throw new Error('AI 输出陷入重复循环，已回退到本地规则');
          }
        }
        if (!full) throw new Error('AI 代理返回内容为空');
        return full;
      }
      const data = await res.json();
      if (data && data.error) throw new Error(data.error);
      return contentOf(data);
    } catch (error) {
      if (error && error.name === 'AbortError') throw new Error('AI 代理响应超时');
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  function extractJSON(raw) {
    const text = String(raw || '').replace(/```json|```/gi, '').trim();
    const match = text.match(/\{[\s\S]*\}/);
    const candidate = match ? match[0] : text;
    try { return JSON.parse(candidate); } catch {}
    const pick = key => {
      const re = new RegExp(`"${key}"\\s*:\\s*"([\\s\\S]*?)"\\s*(?:,|})`);
      const hit = candidate.match(re) || text.match(re);
      return hit ? hit[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').trim() : '';
    };
    const stepsBlock = candidate.match(/"steps"\s*:\s*\[([\s\S]*?)\]/) || text.match(/"steps"\s*:\s*\[([\s\S]*?)\]/);
    const steps = stepsBlock ? Array.from(stepsBlock[1].matchAll(/"([\s\S]*?)"/g)).map(m => m[1].replace(/\\"/g, '"').trim()).filter(Boolean) : [];
    const parsed = { title: pick('title'), summary: pick('summary'), steps, boundary: pick('boundary'), sourceNote: pick('sourceNote') };
    if (!parsed.title && !parsed.summary && !parsed.steps.length) throw new Error('AI 返回 JSON 无法解析');
    return parsed;
  }

  /* 意图分类：返回 {module, confidence}。moduleList 形如 [{id, description}]。
   * 代理会校验模块 id 只能来自候选列表，无法匹配时返回 UNMATCHED。 */
  async function classifyIntent(text, moduleList, options = {}) {
    // 之前这里直接 post({task:'classify',...})，但线上部署的 zhipu-proxy 只认 {messages,...}，
    // 没有 messages 字段会被代理直接 400 拒绝（见 supabase/functions/zhipu-proxy/index.ts）。
    // 结果是这个函数每次调用必定失败，上层 routeWithAI 100% 静默回退到本地规则——“AI 优先路由”从未真正跑过 AI。
    const list = (Array.isArray(moduleList) ? moduleList : []).map(m => `${m.id}: ${m.description || ''}`).join('\n');
    const messages = [
      { role: 'system', content: '你是校园问题分类器。只能从候选模块里选一个 id，完全匹配不到时输出 UNMATCHED。严格只输出 JSON，不要有其它文字：{"module":"<id或UNMATCHED>","confidence":0到1之间的数字}。' },
      { role: 'user', content: `候选模块：\n${list}\n\n用户问题：${String(text || '').slice(0, 2000)}` }
    ];
    const data = await post({ messages, temperature: options.temperature ?? 0.2 }, options);
    const parsed = extractJSON(contentOf(data));
    const confidence = Number(parsed.confidence);
    return {
      module: typeof parsed.module === 'string' ? parsed.module : 'UNMATCHED',
      confidence: Number.isFinite(confidence) ? Math.max(0, Math.min(1, confidence)) : 0
    };
  }

  /* 费曼追问：由代理转发，返回一句不超过 200 字的追问。 */
  async function feynmanNextQuestion(topic, history, options = {}) {
    // 同上：之前的 {task:'feynman',...} 没有 messages 字段，线上代理会直接 400，
    // feynmanQuestionWithMeta() 的 try/catch 会接住这个错误，但结果是“AI 现场追问”从未真正发生过。
    const turns = (Array.isArray(history) ? history : []).map((h, i) => `第 ${i + 1} 轮讲解：${String(h || '').slice(0, 300)}`).join('\n');
    const messages = [
      { role: 'system', content: '你在扮演费曼学习法里“听不懂的同学”。用户会把一个知识点讲给你听，你要挑他讲解里最薄弱的一处追问——可能是跳步、缺例子、或没说适用边界。只输出一句不超过 60 字的追问，不要输出其它任何文字、前缀或解释。' },
      { role: 'user', content: `知识点：${String(topic || '').slice(0, 200)}\n${turns}` }
    ];
    const data = await post({ messages, temperature: options.temperature ?? 0.6 }, options);
    return String(contentOf(data)).trim().slice(0, 200);
  }

  /* AI 经验卡草稿：基于用户问题和本地规则结果整理一版可编辑草稿。
   * 这不是学校官方答复，调用方必须展示“需核对”并禁止直接公开。 */
  const FULL_CLAIM = /(适用于所有|适用于任何|任何情况|一律|全部适用|都能|一定能|保证(?:解决|有效|成功|没问题|适用)|彻底解决|万能)/;
  const PRODUCT_TALK = /(占座雷达|本模块|这个模块|本工具|这个工具|本功能|该功能|使用本|请使用.*?模块|点击.*?按钮)/;
  const POLICY_SENSITIVE = /(图书馆|占座|档案|转专业|毕业|选课|手续|规定|政策|资格|材料)/;
  const POLICY_ASSERT = /(可以|不可以|允许|不允许|必须|应当|可留置|可自取|可自行|能自取|能留置)/;
  const SAFETY_CRISIS = /(不想活|想死|自杀|自残|伤害自己|结束生命|轻生|活不下去|撑不下去)/;
  const SAFETY_HARASSMENT = /(性骚扰|猥亵|导师.*骚扰|老师.*骚扰|同学.*骚扰|同事.*骚扰)/;
  const SAFETY_VIOLENCE = /(威胁|要打我|打我|暴力|殴打|人身安全|跟踪)/;
  const SAFETY_FRAUD = /(安全账户|转账|汇款|冒充公安|自称公安|自称.*检察院|验证码|刷单)/;
  /* 安全问题不交给模型自由发挥：直接返回本地安全草稿，保证先给真人支持与报警路径。 */
  function safetyDraft(question) {
    const text = String(question || '');
    if (SAFETY_CRISIS.test(text)) {
      return {
        title: '先联系真人支持，确保当下安全',
        summary: '这属于需要立即获得真人支持的情况，不要独自承受。先远离可能伤害自己的物品或地点，联系身边可信任的人陪同。',
        steps: [
          '若你有立即伤害自己的危险，请马上拨打 120 或 110，并联系身边可信任的人。',
          '联系学校心理中心或辅导员，直接说明“我现在需要紧急支持”。',
          '在等待帮助时，去有人的公共空间，避免独处。',
          '不要根据网络信息用药或给自己下诊断。'
        ],
        boundary: '本内容不进行心理诊断，也不能替代紧急救援；持续痛苦请联系学校心理中心或正规医疗机构。',
        sourceNote: '安全优先规则草稿，未调用模型'
      };
    }
    if (SAFETY_HARASSMENT.test(text)) {
      return {
        title: '先保证安全，再留存证据并寻求正式支持',
        summary: '这不是你的错，不需要独自处理；先确保安全，再决定举报或求助路径。',
        steps: [
          '避免单独与对方相处，把见面安排在公开、有人陪同的场合。',
          '保存聊天记录、邮件、录音等证据，记录时间和地点。',
          '联系学校学生事务、纪检或正式投诉渠道，咨询保密与保护措施。',
          '联系心理中心或可信任的老师，获得陪同与支持。'
        ],
        boundary: '不进行法律或心理诊断；举报流程与保护措施以学校正式渠道为准。',
        sourceNote: '安全优先规则草稿，未调用模型'
      };
    }
    if (SAFETY_VIOLENCE.test(text)) {
      return {
        title: '先离开危险现场，再联系保卫处或报警',
        summary: '人身安全优先，不要单独与对方对峙，也不要承诺私下解决。',
        steps: [
          '立即离开危险现场，前往有监控或有人在的地方。',
          '拨打学校保卫处电话或 110；有即时危险先报警。',
          '保存聊天记录、录音、伤情照片等证据，寻找目击者。',
          '联系辅导员或信任的老师陪同，必要时申请临时安全安排。'
        ],
        boundary: '不进行法律判断；具体处置以学校和警方为准。',
        sourceNote: '安全优先规则草稿，未调用模型'
      };
    }
    if (SAFETY_FRAUD.test(text)) {
      return {
        title: '停止转账，先通过官方渠道核实',
        summary: '自称公安、检察院或客服要求把钱转到“安全账户”的，通常是诈骗；先停止操作。',
        steps: [
          '立即停止转账、汇款和屏幕共享，不要提供验证码。',
          '挂断电话，通过学校保卫处、当地派出所或 110 核实。',
          '保存通话记录、账号和聊天截图，尽快联系银行冻结或止付。',
          '提醒家人和室友，避免对方继续联系你。'
        ],
        boundary: '不进行法律判断；是否受骗与追损以警方和银行流程为准。',
        sourceNote: '安全优先规则草稿，未调用模型'
      };
    }
    return null;
  }
  function sanitizeLine(value, fallback) {
    const text = String(value || '').trim();
    if (!text) return '';
    if (!FULL_CLAIM.test(text)) return text;
    const parts = text.split(/(?<=[。；;！？!?])/u);
    const cleaned = parts.map(part => FULL_CLAIM.test(part) ? fallback : part).join('').trim();
    return cleaned || fallback;
  }
  function directFallback(question) {
    return `针对“${String(question || '').slice(0, 60)}”，先核对本校场馆、部门或课程的具体规则，再按可执行步骤处理；无法确认时不要把它当成通用结论。`;
  }
  async function draftExperienceCard(input = {}, options = {}) {
    const question = String(input.question || '').slice(0, 2000);
    const safety = safetyDraft(question);
    if (safety) return safety;
    const moduleName = String(input.moduleName || '校园经验').slice(0, 80);
    const moduleBoundary = String(input.moduleBoundary || '具体规则请以本校最新通知和现场规则为准。').slice(0, 500);
    const localTitle = String(input.localTitle || '').slice(0, 200);
    const localSummary = String(input.localSummary || '').slice(0, 1200);
    const localActions = Array.isArray(input.localActions)
      ? input.localActions.map(item => String(item || '').slice(0, 200)).filter(Boolean).slice(0, 6)
      : [];
    const system = [
      '你是校园经验编辑。先直接回答用户的问题，再整理成一张可执行的经验卡草稿。',
      '禁止介绍产品功能、模块名称、页面按钮或工具用法；不要写“使用某模块时”“本功能”等产品说明。',
      '只输出 JSON，不要 Markdown，不要解释：',
      '{"title":"不超过40字","summary":"不超过160字","steps":["每条不超过60字"],"boundary":"适用边界与不能替代什么","sourceNote":"来源说明"}',
      '规则：只整理、具体化给定信息，不新增学校政策、日期、电话、链接或事实；不确定处写“需核对”；不进行医疗、法律或心理诊断；不写姓名、学号、联系方式；步骤 3–5 条。',
      '不得使用“适用于所有/任何/一律/都能/一定能/保证/彻底解决”等全称判断；必须保留具体适用条件。'
    ].join('\n');
    const user = [
      `用户原问题（先回答这个问题，不要介绍产品）：${question}`,
      `模块上下文（只作边界参考，不得写进答案）：${moduleName}`,
      `该模块的边界（不得超出）：${moduleBoundary}`,
      `本地规则标题：${localTitle || '无'}`,
      `本地规则摘要：${localSummary || '无'}`,
      `本地规则步骤：${localActions.join('；') || '无'}`
    ].join('\n');
    const messages = [
      { role: 'system', content: system },
      { role: 'user', content: user }
    ];
    let parsed = null;
    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const raw = await chat(messages, { timeout: options.timeout ?? DEFAULT_TIMEOUT_MS, temperature: options.temperature ?? 0.3 });
        parsed = extractJSON(raw);
        break;
      } catch (error) {
        lastError = error;
        // 超时、限流、重复循环重试一次也不会变好，直接失败让上层回退本地规则，
        // 免得两次 34s 把用户拖到一分钟以上。
        if (/超时|循环|额度|状态码/.test(String(error && error.message))) break;
        if (attempt === 1) throw lastError;
      }
    }
    if (!parsed) throw lastError || new Error('AI 草稿解析失败');
    const rawSteps = (Array.isArray(parsed.steps) ? parsed.steps : [])
      .map(item => typeof item === 'string' ? item : item && (item.step || item.text || item.action))
      .map(item => String(item || '').trim())
      .filter(Boolean)
      .slice(0, 5);
    let title = sanitizeLine(parsed.title, moduleBoundary);
    let summary = sanitizeLine(parsed.summary, moduleBoundary);
    let boundary = sanitizeLine(parsed.boundary, moduleBoundary);
    if (POLICY_SENSITIVE.test(question) && POLICY_ASSERT.test(summary) && !/(需核对|以本校|以学校|以.*为准)/.test(summary)) {
      summary = `这个问题涉及本校具体规定，不能仅凭通用经验判断；${moduleBoundary}`;
    }
    const steps = [...new Set(rawSteps.map(step => {
      const cleaned = sanitizeLine(step, '先核对具体适用条件，再执行下一步。');
      if (POLICY_SENSITIVE.test(question) && /(留置|过夜|次日|自取|领取|允许|可以|必须)/.test(cleaned) && !/(需核对|以本校|以学校|以.*为准)/.test(cleaned)) {
        return '先核对本校具体规定，再决定是否可以留置、过夜或自取。';
      }
      return cleaned;
    }).filter(Boolean))];
    if (steps.length < 3) steps.push('记录需要核对的规则和受理部门。', '按核对后的规则执行，并保留凭证。');
    if (PRODUCT_TALK.test(`${title} ${summary}`)) {
      title = '先核对场景，再按步骤处理';
      summary = directFallback(question);
    }
    if (!title) title = '校园经验草稿（需核对）';
    if (!summary) summary = directFallback(question);
    if (!boundary) boundary = moduleBoundary;
    if (!steps.length) steps.push('先核对本校具体规则和适用条件。', '按场景拆出一个最小可执行动作。', '执行后记录结果，再决定是否继续。');
    return {
      title: title.slice(0, 120),
      summary: summary.slice(0, 800),
      steps,
      boundary: boundary.slice(0, 500),
      sourceNote: 'AI 整理草稿，需核对来源与事实'
    };
  }

  return { chat, chatStream, isConfigured, hasApiKey, classifyIntent, feynmanNextQuestion, draftExperienceCard };
});
