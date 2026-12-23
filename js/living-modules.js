/* =====================================================================
   WisdomCampus v7.0 · 校园知识生命体四大引擎（WP3 / WP4 / WP5 / WP10）
   1. WP4 校历引擎与四年陪伴：
      - 7 大通用校历节点（开学 / 选课 / 期中 / 期末 / 奖学金季 / 保研季 / 毕业季）；
      - 节点前首页自动推送「学长问得最多的 5 个问题 + 手册包」（100% 库存，带新鲜度）；
      - 本机问题档案（按学期分组、标记已解决/未解决）+ 跨会话轻量摘要关联（仅本机可清空）；
   2. WP3 毕业交接仪式（MVP）：
      - 离校 90 天倒计时 + 「给下一届的三封信」（学业 / 生活 / 遗憾）+ 传承人认领与永久徽章；
      - 届别交接档案（含传承数据）；
   3. WP5 经验打捞器（粘贴文本 MVP）：
      - 粘贴群聊记录/长文 → 正则隐私匿名化清洗（抹除手机号/邮箱/学号/门牌并高亮复核）
      - AI 优先提炼 + 离线本地智能拆卡兜底，30 秒产出 ≥2 张结构化可编辑经验卡（默认 C 级待核验）；
   4. WP10 双轨身份（游客本机轨 + 邮箱 OTP 绑定积累轨，绝不收手机号）+ S4 反滥用本地限流。
   ===================================================================== */
(function (root) {
  'use strict';

  const GRAD_KEY = 'wc-grad-letters-v7';
  const ARCHIVE_KEY = 'wc-problem-archive-v7';
  const RATE_KEY = 'wc-post-rate-v7';
  const EMAIL_BIND_KEY = 'wc-email-account-v7';
  const CAL_OVERRIDE_KEY = 'wc-cal-node-v7';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function safeHttpUrl(u) {
    const s = String(u || '').trim();
    return /^https?:\/\//i.test(s) ? s : '';
  }
  function readJson(k, fb) {
    try {
      const v = JSON.parse(localStorage.getItem(k) || 'null');
      if (v == null) return fb;
      if (Array.isArray(fb)) return Array.isArray(v) ? v : fb;
      if (fb && typeof fb === 'object') return (typeof v === 'object' && !Array.isArray(v)) ? v : fb;
      return v;
    } catch { return fb; }
  }
  function writeJson(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }

  /* ==================== WP4：通用校历引擎 ==================== */
  const CALENDAR_NODES = [
    {
      id: 'finals',
      name: '期末复习与考试周',
      months: [12, 1, 6],
      lead: '期末周前 14 天 · 2022–2025 届学长高频踩坑预警',
      questions: ['挂科了怎么办', '缓考怎么申请', '考试时间冲突怎么处理', '图书馆几点闭馆', '成绩有异议怎么申请复核']
    },
    {
      id: 'course-select',
      name: '新学期选课与退补选',
      months: [2, 8],
      lead: '选课窗口前 7 天 · 先看学长总结的避坑与退补选节奏',
      questions: ['选课系统卡顿怎么办', '没抢到必修课怎么申请补选', '转专业怎么准备', '辅修和双学位值得报吗', '怎么看培养方案和毕业学分要求']
    },
    {
      id: 'opening',
      name: '开学季与新生报到',
      months: [9],
      lead: '迎新周 · 一站式报到动线与校园生活服务时刻',
      questions: ['新生报到当天怎么走不绕远路', '快递站几点关门', '校园卡丢了怎么补办', '宿舍作息矛盾怎么谈', '助学贷款回执怎么交']
    },
    {
      id: 'scholarship',
      name: '奖学金与综测资助季',
      months: [10],
      lead: '评奖评优窗口 · 材料清单与公式核对',
      questions: ['奖学金评定流程', '国家助学金和困难认定怎么申请', '综测加分材料怎么准备', '竞赛获奖怎么认定学分', '勤工助学岗位去哪里申请']
    },
    {
      id: 'midterm',
      name: '期中检查与四六级备考',
      months: [11, 4],
      lead: '期中节点 · 查漏补缺与论文/实验推进',
      questions: ['四六级怎么报名和准备', '收到学业预警怎么办', '小组作业有人划水怎么办', '数学题总是漏看定义域怎么训练', '如何高效准备课程展示 PPT']
    },
    {
      id: 'baoyan',
      name: '保研夏令营与秋招春招',
      months: [3, 5, 7],
      lead: '升学求职关键窗口 · 联系导师与简历复盘',
      questions: ['保研怎么提前准备', '如何给意向导师发第一封陶瓷邮件', '论文读完说不清结论和证据的关系', '实习通勤两小时值得继续吗', '简历项目经历怎么写才有说服力']
    },
    {
      id: 'graduation',
      name: '毕业离校与档案交接季',
      months: [5, 6],
      lead: '离校 90 天窗口 · 档案派遣与留给下一届的三封信',
      questions: ['毕业前档案和手续怎么安排不容易漏', '毕业论文查重和答辩注意什么', '离校前旧书和台灯怎么流转', '三方协议违约或改派怎么处理', '党团组织关系怎么转出']
    }
  ];

  function currentCalendarNode() {
    const manual = readJson(CAL_OVERRIDE_KEY, '');
    if (manual) {
      const hit = CALENDAR_NODES.find(n => n.id === manual);
      if (hit) return hit;
    }
    const m = new Date().getMonth() + 1;
    return CALENDAR_NODES.find(n => n.months.includes(m)) || CALENDAR_NODES[0];
  }

  function setCalendarNode(id) {
    writeJson(CAL_OVERRIDE_KEY, id || '');
  }

  function currentSemesterLabel() {
    const d = new Date();
    const y = d.getFullYear(), m = d.getMonth() + 1;
    return m >= 8 ? `${y} 秋季学期` : (m <= 1 ? `${y - 1} 秋季学期` : `${y} 春季学期`);
  }

  /* 本机问题档案（P1-08：保留 wc-problem-archive-v7 兼容读写，完整保存 answer/evidence/confidence/model 支持离线回放） */
  function loadProblemArchive() {
    const list = readJson(ARCHIVE_KEY, []);
    return Array.isArray(list) ? list : [];
  }
  function saveProblemArchive(list) { writeJson(ARCHIVE_KEY, (list || []).slice(0, 60)); }

  function getProblemById(id) {
    if (!id) return null;
    const clean = String(id).trim();
    return loadProblemArchive().find(x => String(x.id) === clean) || null;
  }

  function recordProblem(question, summary = '', snapshot = null) {
    const q = String(question || '').trim();
    if (q.length < 2) return null;
    const list = loadProblemArchive();
    const now = Date.now();
    const snap = snapshot && typeof snapshot === 'object' ? snapshot : null;

    // 精简并规范化证据快照（防止单条过大撑爆 localStorage）
    const normEvidence = snap && Array.isArray(snap.evidence)
      ? snap.evidence.slice(0, 6).map(r => ({
          id: String(r.id || ''),
          school: String(r.school || ''),
          question_no: Number(r.question_no) || 0,
          title: String(r.title || ''),
          grade: String(r.grade || r.effectiveGrade || 'B').toUpperCase(),
          trustScore: Number(r.trustScore || 0) || null,
          source_type: String(r.source_type || ''),
          source_url: safeHttpUrl(r.source_url),
          source_date: String(r.source_date || ''),
          answer: String(r.answer || '').slice(0, 420),
          caveat: String(r.caveat || '').slice(0, 200)
        }))
      : null;

    const normAnswer = snap && snap.answer
      ? (typeof snap.answer === 'string'
          ? { lead: snap.answer.slice(0, 600), steps: [] }
          : {
              lead: String(snap.answer.lead || '').slice(0, 500),
              steps: Array.isArray(snap.answer.steps)
                ? snap.answer.steps.slice(0, 6).map(st => ({
                    title: String(st.title || '').slice(0, 80),
                    detail: String(st.detail || '').slice(0, 320),
                    grade: String(st.grade || '').toUpperCase()
                  }))
                : []
            })
      : null;

    const targetSchool = snap && snap.school ? String(snap.school).slice(0, 40) : '';
    const exists = list.find(x => x.q === q && (x.school || '') === targetSchool);
    let savedItem = null;
    if (exists) {
      exists.updatedAt = now;
      if (summary) exists.summary = String(summary).slice(0, 140);
      if (snap) {
        exists.school = targetSchool;
        exists.refused = Boolean(snap.refused);
        exists.topicLabel = String(snap.topicLabel || '').slice(0, 60);
        exists.answer = normAnswer;
        exists.evidence = normEvidence || [];
        exists.confidence = snap.confidence ?? null;
        exists.model = String(snap.model || 'evidence-grounded').slice(0, 40);
      }
      // 置顶最近查询记录
      const idx = list.indexOf(exists);
      if (idx > 0) { list.splice(idx, 1); list.unshift(exists); }
      savedItem = exists;
    } else {
      savedItem = {
        id: 'pa-' + now.toString(36) + '-' + Math.random().toString(36).slice(2, 5),
        q: q.slice(0, 120),
        school: targetSchool,
        summary: String(summary || '').slice(0, 140),
        semester: currentSemesterLabel(),
        solved: false,
        refused: Boolean(snap && snap.refused),
        topicLabel: snap ? String(snap.topicLabel || '').slice(0, 60) : '',
        answer: normAnswer,
        evidence: normEvidence || [],
        confidence: snap ? (snap.confidence ?? null) : null,
        model: snap ? String(snap.model || 'evidence-grounded').slice(0, 40) : '',
        createdAt: now,
        updatedAt: now
      };
      list.unshift(savedItem);
    }
    saveProblemArchive(list);
    return savedItem;
  }

  function exportProblemArchiveJson() {
    return JSON.stringify({
      schema: 'wisdomcampus-problem-archive',
      version: 2,
      exportedAt: new Date().toISOString(),
      items: loadProblemArchive()
    }, null, 2);
  }

  function importProblemArchiveJson(rawText) {
    const parsed = JSON.parse(String(rawText || ''));
    const incoming = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.items) ? parsed.items : null);
    if (!incoming) throw new Error('JSON 格式无效，未找到问题档案数组');
    const current = loadProblemArchive();
    const byId = new Map(current.map(x => [String(x.id), x]));
    let added = 0;
    incoming.forEach(item => {
      if (!item || typeof item !== 'object' || Array.isArray(item) || !String(item.q || '').trim()) return;
      const id = String(item.id || `pa-imp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`);
      if (!byId.has(id)) added += 1;
      const cleanItem = {};
      for (const [k, v] of Object.entries(item)) {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        cleanItem[k] = v;
      }
      if (Array.isArray(cleanItem.evidence)) {
        cleanItem.evidence = cleanItem.evidence.slice(0, 6).map(ev => (ev && typeof ev === 'object' && !Array.isArray(ev)
          ? { ...ev, source_url: safeHttpUrl(ev.source_url) }
          : null)).filter(Boolean);
      }
      byId.set(id, {
        ...cleanItem,
        id,
        q: String(item.q).slice(0, 120),
        createdAt: Number(item.createdAt) || Date.now(),
        updatedAt: Number(item.updatedAt) || Date.now()
      });
    });
    const merged = Array.from(byId.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    saveProblemArchive(merged);
    return { total: merged.length, added };
  }

  function toggleProblemSolved(id) {
    const list = loadProblemArchive();
    const item = list.find(x => x.id === id);
    if (item) {
      item.solved = !item.solved;
      item.updatedAt = Date.now();
      saveProblemArchive(list);
    }
    return list;
  }

  function clearProblemArchive() {
    try { localStorage.removeItem(ARCHIVE_KEY); } catch {}
  }

  /* 跨会话关联提示：检索本机历史档案里与本次问题相关或最近未解决的记录 */
  function crossSessionSummary(currentQuestion) {
    const cur = String(currentQuestion || '').trim();
    const list = loadProblemArchive().filter(x => x.q !== cur);
    if (!list.length) return null;
    const tokens = cur.replace(/[^\u4e00-\u9fa5a-z0-9]/gi, ' ').split(/\s+/).filter(w => w.length >= 2);
    let related = list.find(x => tokens.some(t => x.q.includes(t)));
    if (!related) related = list.find(x => !x.solved) || list[0];
    if (!related) return null;
    return {
      recentCount: list.length,
      relatedQuestion: related.q,
      relatedSolved: !!related.solved,
      promptNote: `用户本机历史档案最近问过「${related.q}」（${related.solved ? '已解决' : '待跟进'}），如与本次问题相关可顺带衔接提醒。`
    };
  }

  /* ==================== WP3：毕业交接仪式（MVP） ==================== */
  const SEED_GRAD_LETTERS = [
    {
      id: 'grad-seed-1',
      author_name: '2025届计算机学长 · 林',
      cohort: '2025届',
      school_name: '湖南文理学院',
      study: '大二下的数据结构和操作系统千万别考前一周才背，自己把链表和进程调度手敲一遍，期末和秋招面试都能直接用。',
      life: '行政楼盖章避开 11:45–14:30 午休；图书馆西侧靠窗早 7:50 到几乎必有插座。',
      regret: '大三才开始整理自己的项目和实验代码仓库，如果大二就养成每周留档的习惯，求职会从容很多。',
      claimed_by_name: '2024级软件工程学弟',
      claimed_at: new Date(Date.now() - 11 * 86400e3).toISOString(),
      is_demo: true,
      created_at: new Date(Date.now() - 18 * 86400e3).toISOString()
    },
    {
      id: 'grad-seed-2',
      author_name: '2025届汉语言学姐 · 苏',
      cohort: '2025届',
      school_name: '全国通用',
      study: '写课程论文先在知网找 5 篇核心期刊看人家的目录框架，再定自己的一二级标题，能省一半返工时间。',
      life: '宿舍作息不同不要憋到矛盾爆发，开学第一周就用平和语气约好熄灯和静音底线，互相留台阶最好相处。',
      regret: '没有多去旁听两门跨院系的通识好课，也没在毕业前把校园四季的照片好好留一套。',
      claimed_by_name: '',
      claimed_at: null,
      is_demo: true,
      created_at: new Date(Date.now() - 9 * 86400e3).toISOString()
    }
  ];

  function listGradLetters() {
    const custom = readJson(GRAD_KEY, []);
    const merged = (Array.isArray(custom) ? custom : []).concat(SEED_GRAD_LETTERS);
    const seen = new Set();
    return merged.filter(x => { if (!x || !x.id || seen.has(x.id)) return false; seen.add(x.id); return true; });
  }

  function saveGradLetter(letter) {
    const study = String(letter && letter.study || '').trim();
    const life = String(letter && letter.life || '').trim();
    const regret = String(letter && letter.regret || '').trim();
    if ((study + life + regret).length < 15) throw new Error('三封信合计至少写 15 个字，给学弟学妹留点真东西吧');
    const custom = readJson(GRAD_KEY, []);
    const row = {
      id: 'grad-' + Date.now().toString(36),
      author_name: String(letter.author_name || '毕业生学长').slice(0, 24),
      cohort: String(letter.cohort || '2026届').slice(0, 12),
      school_name: String(letter.school_name || '全国通用').slice(0, 30),
      study: study.slice(0, 600),
      life: life.slice(0, 600),
      regret: regret.slice(0, 600),
      claimed_by_name: '',
      claimed_at: null,
      is_demo: false,
      created_at: new Date().toISOString()
    };
    writeJson(GRAD_KEY, [row].concat(Array.isArray(custom) ? custom : []));
    return row;
  }

  function claimGradLetter(id, claimerName) {
    const rawCustom = readJson(GRAD_KEY, []);
    const list = Array.isArray(rawCustom) ? rawCustom : [];
    let target = list.find(x => x && x.id === id);
    if (!target) {
      const seed = SEED_GRAD_LETTERS.find(x => x.id === id);
      if (!seed) throw new Error('未找到该交接信');
      target = { ...seed };
      list.unshift(target);
    }
    target.claimed_by_name = String(claimerName || '新一代传承同学').slice(0, 24);
    target.claimed_at = new Date().toISOString();
    writeJson(GRAD_KEY, list);
    return target;
  }

  function daysToGraduation() {
    const now = new Date();
    let target = new Date(now.getFullYear(), 5, 20); // 每年 6 月 20 日毕业季锚点
    if (now > target) target = new Date(now.getFullYear() + 1, 5, 20);
    return Math.max(1, Math.min(90, Math.ceil((target - now) / 86400e3)));
  }

  /* ==================== WP5：经验打捞器（粘贴文本 MVP） ==================== */
  /* 强隐私匿名化清洗（手机号 / 邮箱 / 学号长编号 / 宿舍门牌 / 微信QQ / 真实姓名称呼） */
  function sanitizeRawChat(raw) {
    let text = String(raw || '');
    const maskedCounts = { phone: 0, email: 0, idNum: 0, room: 0, handle: 0 };
    text = text.replace(/(?<!\d)1[3-9]\d{9}(?!\d)/g, () => { maskedCounts.phone++; return '[手机号已抹除]'; });
    text = text.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, () => { maskedCounts.email++; return '[邮箱已抹除]'; });
    text = text.replace(/(?<!\d)(?:20\d{6,10}|\d{15,18}[0-9Xx]?)(?!\d)/g, () => { maskedCounts.idNum++; return '[学号/证件号已抹除]'; });
    text = text.replace(/([A-Za-z0-9一二三四五六七八九十东南北西]{1,3}\s*(?:栋|幢|舍|寝|号楼)\s*\d{3,4}\s*(?:室|寝|房)?)/g, () => { maskedCounts.room++; return '[宿舍门牌已抹除]'; });
    text = text.replace(/(?:微信|vx|VX|qq|QQ)[:：]?\s*[A-Za-z0-9_-]{5,20}/g, () => { maskedCounts.handle++; return '[社交账号已抹除]'; });
    // 去掉常见群聊前缀如「张三 2026/12/06 14:22:」
    text = text.replace(/^[\u4e00-\u9fa5A-Za-z0-9_]{1,12}\s+\d{1,4}[-/年]\d{1,2}[-/月]\d{1,2}.*$/gm, '— 群聊发言 —');
    const totalMasked = Object.values(maskedCounts).reduce((a, b) => a + b, 0);
    return { cleaned: text.trim(), maskedCounts, totalMasked };
  }

  function detectTimeSensitiveCues(text) {
    const hits = String(text || '').match(/(?:今年|下周|明天|截至|截止|\d+月\d+日|\d+:\d+|每周[一二三四五六日天]|元\/|收费|涨价|搬到|改到|新通知|窗口)/g) || [];
    return Array.from(new Set(hits)).slice(0, 6);
  }

  /* 离线/降级本地智能拆卡器：保证无网络或 AI 限流时也能在 1 秒内把一段群聊拆成 ≥2 张可编辑经验卡 */
  function salvageLocally(cleanedText) {
    const blocks = cleanedText
      .split(/\n{2,}|— 群聊发言 —/)
      .map(s => s.replace(/\s+/g, ' ').trim())
      .filter(s => s.length >= 12);
    const lines = blocks.length >= 2 ? blocks : cleanedText.split(/[。！？\n]+/).map(s => s.trim()).filter(s => s.length >= 10);
    const cards = [];
    const chunkSize = Math.max(1, Math.ceil(lines.length / Math.min(3, Math.max(2, Math.ceil(lines.length / 2)))));
    for (let i = 0; i < lines.length && cards.length < 3; i += chunkSize) {
      const slice = lines.slice(i, i + chunkSize);
      const joined = slice.join('；');
      const head = slice[0].replace(/^[？?！!，,。.:\s]+/, '').slice(0, 32);
      const title = head.length >= 6 ? `${head}${head.endsWith('？') || head.endsWith('?') ? '' : '（群聊经验整理）'}` : `校园实操经验整理 #${cards.length + 1}`;
      const steps = slice.flatMap(s => s.split(/[；;，,]/).map(x => x.trim()).filter(x => x.length >= 6)).slice(0, 4);
      const cues = detectTimeSensitiveCues(joined);
      const decay = root.WCMetabolism ? root.WCMetabolism.inferDecayType({ title, body: joined }) : (cues.length ? 'operational' : 'annual');
      cards.push({
        title: title.slice(0, 60),
        summary: joined.slice(0, 160),
        steps: steps.length ? steps : [joined.slice(0, 80)],
        boundary: cues.length ? `含疑似时间敏感词（${cues.join('、')}），请以本校最新通知为准` : '来自群聊经验打捞，默认 C 级待同校同学核验',
        decay_type: decay,
        timeCues: cues,
        trust_grade: 'C'
      });
    }
    if (cards.length < 2 && cleanedText.length >= 15) {
      cards.push({
        title: '补充注意事项与避坑提示（群聊打捞）',
        summary: cleanedText.slice(-140),
        steps: ['先核对办理部门或场馆当前开放时间', '带上校园卡与必要证明材料减少跑空'],
        boundary: '默认 C 级待核验，欢迎同校同学补充细节',
        decay_type: 'annual',
        timeCues: detectTimeSensitiveCues(cleanedText),
        trust_grade: 'C'
      });
    }
    return cards;
  }

  async function salvageChatText(rawText) {
    const san = sanitizeRawChat(rawText);
    if (san.cleaned.length < 15) throw new Error('请至少粘贴 15 字以上的群聊记录或经验长文');
    let cards = null;
    let aiUsed = false;
    if (root.WCAI && root.WCAI.isConfigured && root.WCAI.isConfigured()) {
      try {
        const prompt = [
          { role: 'system', content: '你是校园经验打捞编辑。把用户粘贴的已脱敏群聊/长文提炼成 2–3 张可复用的结构化校园经验卡。严格只输出 JSON 数组：[{"title":"10-36字标题","summary":"20-120字结论","steps":["步骤1","步骤2"],"boundary":"适用边界与需核对点","decay_type":"permanent|annual|operational|cohort"}]。禁止包含任何个人姓名、手机号、微信号或宿舍号。' },
          { role: 'user', content: san.cleaned.slice(0, 2600) }
        ];
        const raw = await root.WCAI.chat(prompt, { timeout: 34000, temperature: 0.25 });
        const m = String(raw || '').match(/\[[\s\S]*\]/);
        if (m) {
          const arr = JSON.parse(m[0]);
          if (Array.isArray(arr) && arr.length) {
            cards = arr.slice(0, 3).map(c => ({
              title: String(c.title || '打捞经验卡').slice(0, 60),
              summary: String(c.summary || '').slice(0, 200),
              steps: (Array.isArray(c.steps) ? c.steps : []).map(x => String(x || '').trim()).filter(Boolean).slice(0, 5),
              boundary: String(c.boundary || '以本校最新通知为准').slice(0, 180),
              decay_type: ['permanent', 'annual', 'operational', 'cohort'].includes(c.decay_type) ? c.decay_type : 'annual',
              timeCues: detectTimeSensitiveCues(`${c.title || ''} ${c.summary || ''} ${(c.steps || []).join(' ')}`),
              trust_grade: 'C'
            }));
            aiUsed = true;
          }
        }
      } catch {}
    }
    if (!cards || !cards.length) cards = salvageLocally(san.cleaned);
    return { ...san, cards, aiUsed };
  }

  /* 打开「经验打捞器」模态弹窗 */
  function openSalvageModal(onPublished) {
    const old = document.querySelector('dialog.wc-salvage-dialog');
    if (old) { try { old.close(); } catch {} old.remove(); }
    const dialog = document.createElement('dialog');
    dialog.className = 'wc-salvage-dialog';
    dialog.setAttribute('closedby', 'any');
    dialog.setAttribute('aria-label', '校园经验打捞器');
    dialog.innerHTML = `<div class="ev-drawer-shell salvage-shell">
      <div class="ev-drawer-head">
        <div>
          <span class="ev-grade grade-c">WP5 · 群聊经验打捞器</span>
          <h1>把群聊里一闪而过的经验打捞成卡片</h1>
        </div>
        <button class="xhs-close" style="position:static" type="button" id="svClose" aria-label="关闭">✕</button>
      </div>
      <p class="muted" style="margin:0 0 10px">粘贴学长群聊或长文，系统先自动清洗手机号/邮箱/学号/宿舍门牌，再拆成 2–3 张可编辑经验卡，入库默认挂 C 级待本校同学核验。</p>
      <div class="sv-input-bar">
        <button type="button" class="btn ghost sm" id="svDemoFill">填入一段示例群聊</button>
      </div>
      <textarea class="field" id="svRaw" rows="5" placeholder="粘贴一段群聊记录或学长经验，例如转专业流程、图书馆插座攻略、快递站营业时间…"></textarea>
      <div class="sv-actions">
        <div id="svSchoolSlot" style="flex:1;min-width:220px"></div>
        <button type="button" class="btn primary sm" id="svExtract">清洗隐私并提炼经验卡</button>
      </div>
      <div id="svResult" class="sv-result" hidden></div>
    </div>`;
    document.body.appendChild(dialog);
    const schoolPicker = root.WCSchools ? root.WCSchools.mountSchoolPicker(dialog.querySelector('#svSchoolSlot'), { schools: root.SCHOOLS || [] }) : null;

    dialog.querySelector('#svClose').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => dialog.remove());
    dialog.querySelector('#svDemoFill').addEventListener('click', () => {
      dialog.querySelector('#svRaw').value =
        '王学长 2026/12/05 21:14:\n今年转专业千万别等教务处截止当天再交表！先去学院教务办拿绩点证明，再去行政楼二楼 204 盖章，平时 11:45 到 14:30 午休不开门。有急事可以联系我 13800138000 或者来东3栋502室拿历年面试题。\n\n李学姐 2026/12/05 21:18:\n补充一下菜鸟驿站晚上 20:30 关门，双十一延长到 21:30；图书馆三楼西侧靠窗每个桌子都有两个插座，早 7:50 排队最稳。学号 2023010402 亲测有效！';
    });

    dialog.querySelector('#svExtract').addEventListener('click', async () => {
      const raw = dialog.querySelector('#svRaw').value.trim();
      const btn = dialog.querySelector('#svExtract');
      const resBox = dialog.querySelector('#svResult');
      btn.disabled = true; btn.textContent = '清洗并提炼中…';
      try {
        const out = await salvageChatText(raw);
        if (!dialog.isConnected) return;
        resBox.hidden = false;
        const decayLabels = { permanent: '永久层', annual: '年度层', operational: '运营层', cohort: '届别层' };
        resBox.innerHTML = `<div class="sv-privacy-banner">
          <b>隐私清洗完成：</b>自动抹除 ${out.totalMasked} 处敏感信息（手机 ${out.maskedCounts.phone} · 邮箱 ${out.maskedCounts.email} · 学号/证件 ${out.maskedCounts.idNum} · 门牌 ${out.maskedCounts.room} · 社交号 ${out.maskedCounts.handle}），请人工复核下方每张卡片确认无隐私残留。
          <span class="muted">（${out.aiUsed ? 'AI 辅助提炼' : '本地智能拆卡'} · 默认 C 级待核验）</span>
        </div>` + out.cards.map((c, i) => `
          <div class="sv-card" data-sv-idx="${i}">
            <div class="sv-card-top">
              <span class="ev-grade grade-c">C 级待核验</span>
              <span class="meta-decay-tag decay-${String(c.decay_type || 'annual').replace(/[^a-z0-9_-]/gi, '')}">${decayLabels[c.decay_type] || '年度层'}</span>
              ${c.timeCues.length ? `<span class="sv-cue">疑似时间敏感：${esc(c.timeCues.join(' / '))}</span>` : ''}
            </div>
            <input class="field sv-title" value="${esc(c.title)}" maxlength="80">
            <textarea class="field sv-body" rows="3">${esc(c.summary + '\n步骤：' + c.steps.map((s, j) => `${j + 1}. ${s}`).join('；') + '\n边界：' + c.boundary)}</textarea>
            <div class="sv-card-foot">
              <label class="muted"><input type="checkbox" class="sv-confirm" checked> 已人工确认无个人隐私信息</label>
              <button type="button" class="btn primary sm sv-pub" data-sv-pub="${i}">发布入库（C 级）</button>
            </div>
          </div>`).join('');

        resBox.querySelectorAll('[data-sv-pub]').forEach(pBtn => pBtn.addEventListener('click', async () => {
          const cardEl = pBtn.closest('.sv-card');
          const confirmed = cardEl.querySelector('.sv-confirm').checked;
          if (!confirmed) { if (root.toast) root.toast('请先勾选确认无个人隐私残留'); return; }
          const title = cardEl.querySelector('.sv-title').value.trim();
          const body = cardEl.querySelector('.sv-body').value.trim();
          const idx = Number(pBtn.dataset.svPub);
          const metaCard = out.cards[idx] || {};
          if (title.length < 5 || body.length < 10) { if (root.toast) root.toast('标题至少 5 字，正文至少 10 字'); return; }
          pBtn.disabled = true; pBtn.textContent = '入库中…';
          try {
            const chosen = schoolPicker ? schoolPicker.getValue() : { id: '', name: '全国通用' };
            const created = await root.WCCommunity.createQuestion({
              title,
              body: root.WCCore && root.WCCore.maskPII ? root.WCCore.maskPII(body) : body,
              track: metaCard.decay_type === 'operational' ? 'life' : 'study',
              tags: ['群聊打捞', '在校生经验'],
              school_id: chosen.id || null,
              decay_type: metaCard.decay_type || 'annual',
              trust_grade: 'C',
              is_anonymous: true
            });
            if (!dialog.isConnected) return;
            pBtn.textContent = '✓ 已入库待核验';
            if (root.toast) root.toast('已打捞入库（默认 C 级待本校核验）');
            if (typeof onPublished === 'function') onPublished(created);
          } catch (err) {
            if (root.toast) root.toast('入库失败：' + ((err && err.message) || err));
            if (dialog.isConnected) { pBtn.disabled = false; pBtn.textContent = '发布入库（C 级）'; }
          }
        }));
      } catch (err) {
        if (root.toast) root.toast((err && err.message) || '提炼失败');
      } finally {
        if (dialog.isConnected) { btn.disabled = false; btn.textContent = '清洗隐私并提炼经验卡'; }
      }
    });

    if (typeof dialog.showModal === 'function') { try { dialog.showModal(); } catch { dialog.setAttribute('open', ''); } }
    else dialog.setAttribute('open', '');
  }

  /* ==================== S4：匿名反滥用本地限流护栏 ==================== */
  function checkPostGuard(title) {
    const today = new Date().toISOString().slice(0, 10);
    const data = readJson(RATE_KEY, { day: today, count: 0, lastAt: 0, recentTitles: [] });
    if (data.day !== today) { data.day = today; data.count = 0; data.recentTitles = []; }
    const normTitle = String(title || '').replace(/\s+/g, '').toLowerCase();
    if (data.count >= 20) throw new Error('今日发帖已达单设备上限（20 条），明天再来吧');
    if (Date.now() - Number(data.lastAt || 0) < 6000) throw new Error('发帖太快啦，请稍等几秒再提交');
    if (normTitle.length >= 5 && (data.recentTitles || []).includes(normTitle)) {
      throw new Error('你刚刚发布过几乎相同的标题，建议直接在原帖补充');
    }
    return () => {
      data.count += 1;
      data.lastAt = Date.now();
      if (normTitle.length >= 5) data.recentTitles = [normTitle].concat(data.recentTitles || []).slice(0, 15);
      writeJson(RATE_KEY, data);
    };
  }

  /* ==================== WP10：邮箱 OTP 双轨身份（仅邮箱，绝不收手机号） ==================== */
  function getBoundEmailAccount() {
    const raw = readJson(EMAIL_BIND_KEY, null);
    return raw && raw.email ? raw : null;
  }
  function setBoundEmailAccount(acc) {
    if (!acc || !acc.email) { try { localStorage.removeItem(EMAIL_BIND_KEY); } catch {} return; }
    writeJson(EMAIL_BIND_KEY, acc);
  }

  async function requestEmailOtp(email) {
    const clean = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) throw new Error('请输入有效的邮箱地址（本平台不收集手机号）');
    // 云端 Supabase Auth 优先发送真实邮箱 OTP
    if (root.WCCommunity && root.WCCommunity.sendEmailOtp && root.WC_COMMUNITY_MODE !== 'demo') {
      const ok = await root.WCCommunity.sendEmailOtp(clean);
      if (ok) return { mode: 'supabase', email: clean, demoCode: '' };
    }
    // 演示/离线模式生成一次性本机校验码供完整演示双轨迁移流程
    const code = String(100000 + Math.floor(Math.random() * 899999));
    try { sessionStorage.setItem('wc-demo-otp', JSON.stringify({ email: clean, code, at: Date.now() })); } catch {}
    return { mode: 'demo', email: clean, demoCode: code };
  }

  async function verifyEmailOtp(email, token, nickname) {
    const clean = String(email || '').trim().toLowerCase();
    const code = String(token || '').trim();
    if (code.length < 6) throw new Error('请输入 6 位邮箱验证码');
    if (root.WCCommunity && root.WCCommunity.verifyEmailOtp && root.WC_COMMUNITY_MODE !== 'demo') {
      const res = await root.WCCommunity.verifyEmailOtp(clean, code, nickname);
      if (res) {
        const acc = { email: clean, mode: 'supabase', boundAt: new Date().toISOString(), nickname: nickname || clean.split('@')[0] };
        setBoundEmailAccount(acc);
        return acc;
      }
    }
    let stored = null;
    try { stored = JSON.parse(sessionStorage.getItem('wc-demo-otp') || 'null'); } catch {}
    if (!stored || stored.email !== clean || stored.code !== code) {
      throw new Error('验证码不匹配，请核对刚刚收到的 6 位邮箱验证码');
    }
    const acc = { email: clean, mode: 'demo', boundAt: new Date().toISOString(), nickname: nickname || clean.split('@')[0] };
    setBoundEmailAccount(acc);
    return acc;
  }

  const api = {
    CALENDAR_NODES,
    currentCalendarNode,
    setCalendarNode,
    currentSemesterLabel,
    loadProblemArchive,
    saveProblemArchive,
    getProblemById,
    recordProblem,
    exportProblemArchiveJson,
    importProblemArchiveJson,
    toggleProblemSolved,
    clearProblemArchive,
    crossSessionSummary,
    listGradLetters,
    saveGradLetter,
    claimGradLetter,
    daysToGraduation,
    sanitizeRawChat,
    detectTimeSensitiveCues,
    salvageLocally,
    salvageChatText,
    openSalvageModal,
    checkPostGuard,
    getBoundEmailAccount,
    setBoundEmailAccount,
    requestEmailOtp,
    verifyEmailOtp
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.WCLiving = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
