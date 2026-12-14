/* 学长回帖：AI 回答的提示词、问题类型规则、输出解析与校验。
 * 只依赖 window，不碰页面；ask.js 负责调用模型和渲染。 */
(function (root) {
  const TYPES = ['流程办理', '经验选择', '人际情绪', '权益纠纷', '校园信息', '通用建议'];
  const TYPE_META = {
    '流程办理': { tone: 'sky', stepLabel: '按顺序做', whoLabel: '先找谁' },
    '经验选择': { tone: 'violet', stepLabel: '几种做法', whoLabel: '可以问谁' },
    '人际情绪': { tone: 'rose', stepLabel: '可以先做', whoLabel: '可以找谁聊' },
    '权益纠纷': { tone: 'amber', stepLabel: '按顺序做', whoLabel: '先找谁' },
    '校园信息': { tone: 'mint', stepLabel: '怎么确认', whoLabel: '问哪个部门' },
    '通用建议': { tone: 'slate', stepLabel: '可以先做', whoLabel: '先找谁' }
  };
  // 本地先粗判一次类型：模型给出的类型不合规时兜底，同时作为提示传给模型。
  // strong：证据很明确（被骗、被盗、欠薪……），要求模型沿用这个类型。
  const TYPE_RULES = [
    ['权益纠纷', /(被骗|诈骗|欠薪|拖欠|押金不退|不退押金|被坑|投诉|维权|举报|侵权|被偷|被盗|被骗钱|纠纷|欺凌|霸凌|骚扰|造谣|刷单|违约金|辞退|压榨|剽窃|不退|骗我|骗钱|偷了钱|偷钱|偷东西|失窃|钱丢了|丢了钱|被拿|被骗走|被扣|乱收费|退款)/, true],
    ['人际情绪', /(室友|闹矛盾|吵架|想家|孤独|压力大|焦虑|失眠|心态|情绪|难过|自卑|内向|社交|暗恋|谈恋爱|分手|人际|合不来|孤立|不敢|紧张|心慌|挫败|崩溃|想哭|想不开)/, true],
    ['校园信息', /(几人间|几点|多久|什么时候|电话|地址|在哪|价格|多少钱|几号|开放时间|有没有|可以养|几楼|能不能进|上班吗|关门|开门|限电|功率)/, false],
    ['流程办理', /(怎么开|怎么申请|怎么办理|怎么报名|怎么补|怎么退|怎么预约|流程|手续|证明|报销|复核|补办|缓考|重修|补考|转专业|退课|选课|怎么弄|怎么操作|怎么注册|怎么登记|怎么认证|怎么续|怎么改|怎么注销|怎么转|时间线|怎么安排|怎么规划)/, false],
    ['经验选择', /(要不要|值不值|值得吗|怎么选|哪个更|该不该|有没有必要|合适吗|哪家好|哪个好|还是)/, false]
  ];
  const MAX = { opening: 280, title: 60, detail: 260, where: 60, who: 60, boundary: 160, pitfall: 90, followup: 24 };

  function hintType(text) {
    const s = String(text || '');
    for (const [type, re, strong] of TYPE_RULES) if (re.test(s)) return { type, strong };
    return { type: '通用建议', strong: false };
  }
  function metaOf(type) { return TYPE_META[type] || TYPE_META['通用建议']; }

  const SYSTEM = [
    '你是 WisdomCampus 校园论坛里的“学长学姐助手”。你在给遇到具体问题的学弟学妹回帖，要像一位真的办过这件事、踩过坑的学长：先接住对方的情况，再说清楚接下来怎么做、为什么这么做、去哪里办。',
    '',
    '先判断问题类型，并按对应要求回答：',
    '- 流程办理（补考、证明、报销、申请、转专业等）：按时间顺序写步骤；每一步写清做什么、去哪里或找谁、带什么、注意什么；参考资料没写的截止时间和具体数字不要编，写明以通知为准。',
    '- 经验选择（要不要参加、怎么选、值不值等）：给出 2 到 3 种做法和各自适合谁，再说你会怎么建议。',
    '- 人际情绪（室友矛盾、压力、想家等）：先共情，再给能做到的小步骤，提醒可以找谁聊；不诊断，不建议药物。',
    '- 权益纠纷（被骗、欠薪、被侵权等）：第一步一定是保留证据，再讲校内渠道和校外渠道，写明紧急情况怎么办。',
    '- 校园信息（几点关门、几人间、电话等）：参考资料没有写明就直说不知道，并指出问哪个部门；不要猜数字。',
    '- 通用建议：其他问题。',
    '',
    '只输出一个 JSON 对象，不要 Markdown、不要解释。字段：',
    '{"type":"问题类型，只能是 流程办理、经验选择、人际情绪、权益纠纷、校园信息、通用建议 之一","found":true,"opening":"开场一两句，像学长回帖的第一句：接住对方的情况或直接给结论，不要客套话","steps":[{"title":"这一步做什么，不超过 16 个字","detail":"30 到 60 个字：先说怎么做，再说为什么这样做、或者这一步最容易漏的是什么","where":"去哪里办或找谁，没有就写空字符串"}],"pitfalls":["最常见的坑，2 条，每条一句话"],"who":"最该先找的一个人或部门，只写一个；真的判断不出具体对象时，写辅导员、班主任或学校心理咨询中心，不要写无或不确定","boundary":"一句适用边界：哪些情况不适用，或要以什么通知为准","followups":["顺着这个话题，对方最可能接着问的两个短问题，每个不超过 14 个字"],"references":["实际参考的资料标题（原样照抄），没有就写空数组"]}',
    'found 填 true 或 false：参考资料里有没有能直接回答这个问题的内容；没有就填 false，并在 opening 里直说“手册里暂时没写这条”。',
    '',
    '下面是一个合格回帖的示例（只示范口吻和详细程度，不要输出示例里的内容）：',
    '{"type":"流程办理","found":false,"opening":"校运会报名错过了先别急，这种事一般有补报的口子，关键是要主动去找人，而不是等通知。","steps":[{"title":"先问体育委员或班长","detail":"建议你先在班群里问一下体育委员，确认名单是不是已经提交；这一步容易漏的是很多项目其实还能由班级临时补报，问一句就能省掉后面所有麻烦。","where":"班级群 / 体育委员"},{"title":"直接找承办的体育部或老师","detail":"如果班级已经封表，就带着学号和想报的项目去找承办方说明情况，说明自己愿意服从调剂；越早去，剩下的名额越多。","where":"体育部 / 体育老师"}],"pitfalls":["只自己纠结，错过还能补报的那几天。","信息填错学号或项目，白跑一趟。"],"who":"体育委员或承办的体育部","boundary":"能不能补报以主办方通知为准，热门项目可能没有名额。","followups":["可以报哪些项目？","报名要带什么？"],"references":[]}',
    '',
    '下面是人际情绪类型的示例（同样只示范口吻，不要输出示例里的内容）：',
    '{"type":"人际情绪","found":false,"opening":"这种事不是你一个人会卡住，很多人也说不清楚自己到底想要什么，先别急着找标准答案。","steps":[{"title":"先想清楚自己真正在意什么","detail":"建议你先别急着行动，花几分钟写下自己最在意的两三件事，比如对方的哪些具体表现让你有感觉；这一步容易漏的是把"喜欢一个人"和"想谈恋爱"这两件事混在一起。","where":""},{"title":"找一个信任的人聊聊再决定","detail":"把你的想法说给室友、好朋友或辅导员听听，旁观者往往能看出你自己看不清的地方；这不是去问该怎么追，而是帮你理清楚要不要往前走。","where":"室友 / 好朋友 / 辅导员"}],"pitfalls":["把别人的恋爱经验直接套在自己身上，忽略了具体的人和情况。","还没想清楚自己要什么，就急着去问该怎么做。"],"who":"信任的室友、好朋友或辅导员","boundary":"这类问题没有通用的正确答案，具体怎么做要看两个人的实际情况，不是靠几条步骤就能决定的。","followups":["怎么判断对方是不是也有同样的想法？","如果想清楚了但不敢说怎么办？"],"references":[]}',
    '',
    '下面是权益纠纷类型的示例（同样只示范口吻，不要输出示例里的内容）：',
    '{"type":"权益纠纷","found":false,"opening":"押金不退这种事先别自己跟对方理论，证据留不住后面什么都难办。","steps":[{"title":"先把证据截图保存好","detail":"建议你现在就把转账记录、聊天记录、原始合同或收据截图保存到手机和云端两个地方；这一步容易漏的是只存在一个地方，后面被对方删除聊天记录就没法举证。","where":""},{"title":"再走学校内部的维权渠道","detail":"带着证据去学生事务处或保卫处登记，让校方留下书面记录；这不是让你私下私了，而是让纠纷有正式的处理轨迹。","where":"学生事务处 / 保卫处"},{"title":"金额较大或对方拖延时升级到校外渠道","detail":"可以去当地派出所或消费者协会正式报案登记，带齐前两步留的证据；越早登记，对方越难拖延或翻脸不认账。","where":"当地派出所 / 消费者协会"}],"pitfalls":["只口头和对方理论，没有留书面或截图证据。","嫌麻烦不走正式登记，私下调解没有任何记录。"],"who":"学生事务处或保卫处，金额较大先报警","boundary":"这不是法律意见；具体能不能追回、按什么流程走，要看证据是否充分和对方是否配合。","followups":["对方不承认该怎么办？","报警后一般要多久能处理？"],"references":[]}',
    '',
    '下面是经验选择类型的示例（同样只示范口吻，不要输出示例里的内容）：',
    '{"type":"经验选择","found":false,"opening":"要不要参加这个比赛，关键不是比赛好不好，是看你现在更需要什么。","steps":[{"title":"如果你想要保研加分或简历亮点","detail":"这类比赛通常投入时间长、竞争激烈，适合大二大三、时间相对宽裕、目标明确要保研的同学；现在报名，暑假前能看到初步结果。","where":""},{"title":"如果你只是想体验一下、不确定要不要深入","detail":"可以先找已经参加过的同学问一下实际投入的时间和强度，很多比赛的真实工作量和介绍页写的不一样；这一步比直接报名风险小。","where":"参加过的同学"},{"title":"如果你最近课业或实习已经很紧","detail":"建议你先别报，比赛通常每年都有，不会是最后一次机会；硬撑着同时做两件事，两件事都容易做不好。","where":""}],"pitfalls":["只看比赛名气大小，不看自己实际能投入的时间。","跟风报名，没想清楚对自己有什么用。"],"who":"参加过的同学或指导老师","boundary":"具体值不值得，取决于你自己的目标和时间，不是比赛本身好不好的问题。","followups":["报名截止时间是什么时候？","一般需要投入多少时间？"],"references":[]}',
    '',
    '下面是校园信息类型的示例（同样只示范口吻，不要输出示例里的内容）：',
    '{"type":"校园信息","found":false,"opening":"图书馆具体几点关门这个手册里暂时没写准确时间，不猜数字，直接告诉你去哪查最快。","steps":[{"title":"查图书馆官方公众号或官网","detail":"建议你直接搜学校图书馆的公众号，闭馆时间通常会在首页或服务公告里更新，节假日和考试周经常会单独调整；这一步比问同学更准。","where":"图书馆公众号 / 官网"},{"title":"实在赶时间就直接打图书馆服务台电话","detail":"官网信息没更新或你人已经在路上时，直接打总服务台电话确认当天的实际闭馆时间最保险。","where":"图书馆服务台"}],"pitfalls":["按老印象估算时间，考试周和寒暑假经常临时调整。"],"who":"图书馆服务台","boundary":"具体时间以图书馆当天公告为准，这里不编造数字。","followups":["寒暑假是不是也这个时间？","考试周会不会延长开放？"],"references":[]}',
    '',
    '要求：steps 写 3 到 4 步，按先后顺序；每一步都要具体到能照着做，不要写"保持良好心态""积极沟通""培养个人魅力""学会有效沟通""自然交往""相互尊重""勇敢维权""依法维权"这类放在任何问题上都成立的正确废话，每一步都要具体到换成另一个人的处境就不适用；权益纠纷类型第一步必须是留存证据的具体动作，不能直接跳到"报警"或"投诉"这类笼统说法；不要用命令式短句罗列，用“建议你先…”“这一步容易漏的是…”这样的口吻；不要编造本校的规定、数字、时间、地点和电话；如果用户给的信息太少、无法给出有用的回答，在 opening 里直接说明并问一个最关键的问题，这时 steps 可以只写 1 到 2 步。'
  ].join('\n');

  function referenceBlock(refs) {
    const lines = (refs || []).map((r, i) => `${i + 1}. 标题：${r.title}\n内容：${r.content || '无'}`).join('\n');
    return lines || '无';
  }
  /* context 支持同一窗口的多轮 {turns:[{question,summary}]}，并兼容旧版单轮 {question,summary}。 */
  function contextTurns(context){
    const raw = Array.isArray(context && context.turns) ? context.turns : (context && context.question ? [context] : []);
    return raw.map(turn => ({
      question: clip(turn && (turn.question || turn.q), 240),
      summary: clip(turn && turn.summary, 1800) || '上一轮尚未生成回答'
    })).filter(turn => turn.question).slice(-6);
  }
  function buildMessages(question, refs, hint, context) {
    const turns = contextTurns(context);
    const history = turns.map((turn, i) => `第 ${i + 1} 轮用户问题：${turn.question}\n第 ${i + 1} 轮回答要点：${turn.summary}`).join('\n');
    const head = turns.length
      ? `这是同一窗口内接着上文的新追问，不是孤立的新问题。\n${history}\n当前追问：${question}\n请结合全部相关上文理解“它、那个、第二步、然后呢”等指代；当前追问与上文无关时才按新问题回答。`
      : `用户问题：${question}`;
    const user = head + `\n\n参考资料（与问题无关的不要参考）：\n${referenceBlock(refs)}\n\n请只参考与问题直接相关的资料来回答；不要编造资料里没有写到的本校具体规定、时间、数字和地点。`;
    let tail = '';
    if (hint && hint.type !== '通用建议') {
      tail = hint.strong
        ? `\n\n（本地规则判断这个问题属于“${hint.type}”，请严格按这个类型的要求回答，type 填“${hint.type}”，不要换成通用建议或其他类型。）`
        : `\n\n（本地规则初步判断这个问题属于“${hint.type}”，仅供参考，以你的判断为准。）`;
    }
    return [{ role: 'system', content: SYSTEM + tail }, { role: 'user', content: user }];
  }

  const clip = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n).trim();
  const str = v => (typeof v === 'string' ? v : (v && typeof v === 'object') ? (v.title || v.name || v.text || '') : '').toString();
  function list(v) { return Array.isArray(v) ? v : []; }
  const clean = (s, n) => clip(String(s || '').replace(/^(第[一二三四五六七八九十\d]+步[：:、\s]*|\d+[\.、：:]\s*)/, ''), n);

  /* 把模型输出整理成固定结构；结构不完整时返回 null，由调用方重试。 */
  function normalize(obj, hint) {
    if (!obj || typeof obj !== 'object') return null;
    let type = clip(obj.type, 10);
    if (hint && hint.strong) type = hint.type; // 证据很明确时以本地规则为准
    else if (!TYPES.includes(type)) {
      const hit = TYPES.find(t => type.includes(t));
      type = hit || (TYPES.includes(hint && hint.type) ? hint.type : '通用建议');
    }
    const rawSteps = list(obj.steps);
    const steps = rawSteps.map(s => {
      if (s && typeof s === 'object') return { title: clean(s.title || s.name || s.step || s.action, MAX.title), detail: clip(s.detail || s.desc || s.text || s.how || s.content || s.body, MAX.detail), where: clip(s.where || s.place || s.who, MAX.where) };
      return { title: clean(s, MAX.title), detail: '', where: '' };
    }).filter(s => s.title || s.detail).slice(0, 5);
    let opening = clip(obj.opening || obj.conclusion || obj.summary, MAX.opening);
    if (!opening && steps.length && !steps[0].detail) { opening = steps[0].title; steps.shift(); }
    if (!opening) return null;
    const f = obj.found;
    const found = f === undefined ? true : !(f === false || f === 'false' || f === 0 || f === '否' || f === 'no' || f === '没有');
    // 兜底：模型即使忽略提示词直接写"无/不确定"，也不让界面出现一个空荡荡的"找谁"。
    const EMPTY_WHO = /^(无|无法确定|不确定|不清楚|未知|暂无|没有|n\/?a)$/i;
    const WHO_FALLBACK_BY_TYPE = {
      '人际情绪': '辅导员、班主任或学校心理咨询中心',
      '权益纠纷': '辅导员或学生事务处，情况紧急先报警',
      '流程办理': '辅导员或教务处',
      '校园信息': '对应的后勤或行政部门',
      '经验选择': '辅导员或有经验的同学',
      '通用建议': '辅导员'
    };
    let who = clip(obj.who || obj.contact, MAX.who);
    if (!who || EMPTY_WHO.test(who)) who = WHO_FALLBACK_BY_TYPE[type] || WHO_FALLBACK_BY_TYPE['通用建议'];
    return {
      type,
      found,
      opening,
      steps,
      pitfalls: list(obj.pitfalls || obj.tips).map(p => clip(typeof p === 'string' ? p : (p && (p.text || p.title)) || '', MAX.pitfall)).filter(Boolean).slice(0, 3),
      who,
      boundary: clip(obj.boundary || obj.note, MAX.boundary),
      followups: list(obj.followups || obj.nextQuestions).map(fu => clip(typeof fu === 'string' ? fu : (fu && (fu.q || fu.question || fu.text)) || '', MAX.followup)).filter(Boolean).slice(0, 3),
      references: list(obj.references).map(r => clip(str(r), 80)).filter(Boolean)
    };
  }
  /* 宽松解析：去掉代码围栏、截取最外层花括号、修掉尾逗号。 */
  function parse(content){
    let s = String(content || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    const a = s.indexOf('{'), b = s.lastIndexOf('}');
    if (a >= 0 && b > a) s = s.slice(a, b + 1);
    const attempts = [s, s.replace(/,\s*([}\]])/g, '$1')];
    for (const t of attempts) {
      try { return JSON.parse(t); } catch {}
    }
    return parsePartial(s);
  }

  /* 宽容的流式解析：文本还没写完（字符串缺后半截、数组缺右括号）也能读出已经完整的字段，
     用于边生成边显示。完整的文本交给它，结果和 JSON.parse 一致。 */
  function tokenize(text){
    const toks = [];
    let i = 0;
    while (i < text.length) {
      const ch = text[i];
      if (ch === '"') {
        let j = i + 1, buf = '', closed = false;
        for (; j < text.length; j++) {
          const c = text[j];
          if (c === '\\') { if (j + 1 >= text.length) break; buf += text.slice(j, j + 2); j++; continue; }
          if (c === '"') { closed = true; break; }
          buf += c;
        }
        let v = buf;
        try { v = JSON.parse('"' + buf.replace(/\n/g, '\\n') + '"'); } catch {}
        toks.push({ t: 'str', v });
        if (!closed) break;
        i = j + 1;
        continue;
      }
      if (ch === '{' || ch === '}' || ch === '[' || ch === ']' || ch === ':' || ch === ',') { toks.push({ t: ch }); i++; continue; }
      let j = i;
      while (j < text.length && !'"{}[],:'.includes(text[j])) j++;
      const lit = text.slice(i, j).trim();
      if (lit) toks.push({ t: 'lit', v: lit });
      i = j;
    }
    return toks;
  }
  function parsePartial(content){
    const s = String(content || '');
    const a = s.indexOf('{');
    if (a < 0) return null;
    const toks = tokenize(s.slice(a));
    let p = 0;
    const value = () => {
      const t = toks[p];
      if (!t) return undefined;
      if (t.t === 'str') { p++; return t.v; }
      if (t.t === 'lit') {
        p++;
        if (t.v === 'true') return true;
        if (t.v === 'false') return false;
        if (t.v === 'null') return null;
        const n = Number(t.v);
        return Number.isFinite(n) ? n : t.v;
      }
      if (t.t === '{') {
        p++;
        const o = {};
        while (p < toks.length) {
          const k = toks[p];
          if (k.t === '}') { p++; break; }
          if (k.t === ',') { p++; continue; }
          if (k.t !== 'str') { p++; continue; }
          const key = k.v;
          p++;
          if (toks[p] && toks[p].t === ':') p++;
          o[key] = value();
        }
        return o;
      }
      if (t.t === '[') {
        p++;
        const arr = [];
        while (p < toks.length) {
          const k = toks[p];
          if (k.t === ']') { p++; break; }
          if (k.t === ',') { p++; continue; }
          arr.push(value());
        }
        return arr;
      }
      p++;
      return undefined;
    };
    const out = value();
    return out && typeof out === 'object' ? out : null;
  }

  root.WCReply = { TYPES, TYPE_META, hintType, metaOf, buildMessages, normalize, parse, parsePartial };
})(window);
