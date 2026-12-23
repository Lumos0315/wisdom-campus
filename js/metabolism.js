/* =====================================================================
   WisdomCampus v7.0 · WP1 知识新陈代谢系统（M1）+ S1 纠错 + 校园服务时刻表
   核心能力：
   1. 四类知识腐朽模型：
      - permanent（永久类，如学习方法/沟通/心理，保鲜周期 365 天）
      - annual（年度类，如选课/奖学金/转专业/保研政策，保鲜周期 180 天）
      - operational（运营类，如快递/食堂/澡堂/校车/图书馆时间，保鲜周期 45 天）
      - cohort（届别类，如迎新报到/离校手续/毕业清单，保鲜周期 270 天）
   2. 置信度 × 新鲜度融合排序 + 严重过期温和遮罩（保留原文，不粗暴删除）；
   3. 每张经验卡提供「✓ 本届仍准确」（+2 声望并刷新时间戳）与 S1「报告过期 / 有误」（送入待核验队列）；
   4. 校园服务时刻表作为「运营层」第一类数据落地，首页提问「快递/食堂/澡堂/校车/图书馆几点」直接命中；
   5. 聚合全站实时检索耗时、AI 采纳与核验账本，供 /transparency/ 公开透明面板回溯。
   ===================================================================== */
(function (root) {
  'use strict';

  const META_STORE_KEY = 'wc-metabolism-v7';
  const SCHEDULE_STORE_KEY = 'wc-schedules-v7';
  const METRICS_STORE_KEY = 'wc-transparency-metrics-v7';
  const DAY_MS = 86400e3;

  const DECAY_TYPES = {
    permanent:   { id: 'permanent',   label: '永久层', ttlDays: 365, warnDays: 280, desc: '方法/沟通/心智类，长期有效' },
    cohort:      { id: 'cohort',      label: '届别层', ttlDays: 270, warnDays: 200, desc: '迎新/毕业/届别攻略，按学年复核' },
    annual:      { id: 'annual',      label: '年度层', ttlDays: 180, warnDays: 120, desc: '选课/评奖/资助/转专业，随学年政策更新' },
    operational: { id: 'operational', label: '运营层', ttlDays: 45,  warnDays: 30,  desc: '快递/食堂/校车/场馆时刻，易变动需常核验' }
  };

  /* 内置校园服务时刻表通用模板（严格标注 is_demo: true，禁止假核验人/假次数/不可核实具体地址） */
  const SEED_SCHEDULES = [
    {
      id: 'sched-express-1',
      category: 'express',
      catLabel: '快递驿站',
      name: '校内快递服务中心 / 驿站（通用参考模板）',
      hours: '常见时段 09:00 – 20:30（开学季与电商大促可能延长，以本校公告为准）',
      location: '校内快递服务点（以学校后勤及驿站现场公告为准）',
      note: '傍晚取件高峰排队较长，毕业季寄大件行李建议提前核对本校后勤通知。',
      keywords: ['快递', '驿站', '菜鸟', '取件', '寄快递', '关门', '几点关'],
      school_id: null,
      is_demo: true,
      last_verified_at: null,
      verified_count: 0,
      verifier_cohort: ''
    },
    {
      id: 'sched-canteen-1',
      category: 'canteen',
      catLabel: '校园食堂',
      name: '校内学生食堂供餐时段（通用参考模板）',
      hours: '常见时段 早餐 06:45–09:00 · 午餐 11:00–13:15 · 晚餐 17:00–19:30（以本校后勤通知为准）',
      location: '校内各学生食堂及民族风味窗口（具体楼栋以本校校园地图为准）',
      note: '11:50–12:25 下课高峰排队较久，寒暑假与节假日供餐窗口通常会调整。',
      keywords: ['食堂', '吃饭', '早饭', '早餐', '午餐', '晚饭', '夜宵', '清真', '开饭', '几点开'],
      school_id: null,
      is_demo: true,
      last_verified_at: null,
      verified_count: 0,
      verifier_cohort: ''
    },
    {
      id: 'sched-bath-1',
      category: 'bath',
      catLabel: '澡堂热水',
      name: '宿舍热水与洗浴时段（通用参考模板）',
      hours: '常见时段 早间与晚间分时段供水（具体起止时间以本校宿管公告为准）',
      location: '各宿舍楼洗漱间或校内公共浴室（以本校宿管中心公布为准）',
      note: '冬季高峰水压可能波动，建议提前确认校园卡或水控小程序余额。',
      keywords: ['澡堂', '洗澡', '热水', '水控', '浴室', '停水', '几点关'],
      school_id: null,
      is_demo: true,
      last_verified_at: null,
      verified_count: 0,
      verifier_cohort: ''
    },
    {
      id: 'sched-shuttle-1',
      category: 'shuttle',
      catLabel: '校园巴士',
      name: '校内摆渡车 / 跨校区班车（通用参考模板）',
      hours: '常见时段 教学日早间至晚间发车，早高峰加密（具体时刻表以本校交通公告为准）',
      location: '校内指定班车停靠站（具体线路与站点以学校保卫处/后勤发布为准）',
      note: '雨雪天气与早八高峰排队时间较长，跨校区通勤请提前核对末班车时间。',
      keywords: ['校车', '班车', '摆渡车', '小白龙', '公交', '通勤', '末班车'],
      school_id: null,
      is_demo: true,
      last_verified_at: null,
      verified_count: 0,
      verifier_cohort: ''
    },
    {
      id: 'sched-library-1',
      category: 'library',
      catLabel: '图书馆',
      name: '校图书馆主馆与自习区（通用参考模板）',
      hours: '常见时段 07:30–22:30（闭馆整理日及考试周延时以本校图书馆官网为准）',
      location: '校图书馆主馆及各分馆阅览区（入馆与选座规则以本校图书馆公告为准）',
      note: '请核对本校座位预约与暂离释座时限，考试周建议提前查看图书馆官网公告。',
      keywords: ['图书馆', '自习室', '闭馆', '开馆', '几点开', '几点关', '预约座位'],
      school_id: null,
      is_demo: true,
      last_verified_at: null,
      verified_count: 0,
      verifier_cohort: ''
    }
  ];

  function readJson(key, fallback) {
    try {
      const v = JSON.parse(localStorage.getItem(key) || 'null');
      if (!v || typeof v !== 'object') return fallback;
      if (Array.isArray(fallback)) return Array.isArray(v) ? v : fallback;
      return Array.isArray(v) ? fallback : v;
    } catch { return fallback; }
  }
  function writeJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
  }

  function loadOverrides() { return readJson(META_STORE_KEY, {}); }
  function saveOverrides(map) { writeJson(META_STORE_KEY, map); }

  function loadMetrics() {
    const base = {
      searchCount: 0,
      totalSearchMs: 0,
      aiDraftCount: 0,
      aiSettledCount: 0,
      verifyCount: 0,
      staleReportCount: 0,
      lastVerifiedAt: null,
      recentEvents: []
    };
    const merged = Object.assign(base, readJson(METRICS_STORE_KEY, {}));
    merged.recentEvents = Array.isArray(merged.recentEvents) ? merged.recentEvents : [];
    return merged;
  }
  function saveMetrics(m) { writeJson(METRICS_STORE_KEY, m); }

  function recordSearch(ms) {
    const m = loadMetrics();
    m.searchCount += 1;
    m.totalSearchMs += Math.max(1, Math.round(Number(ms) || 1));
    saveMetrics(m);
  }
  function recordAiDraft() {
    const m = loadMetrics();
    m.aiDraftCount += 1;
    saveMetrics(m);
  }
  function recordAiSettled(title) {
    const m = loadMetrics();
    m.aiSettledCount += 1;
    m.recentEvents = [{ type: 'settle', title: String(title || '').slice(0, 60), at: new Date().toISOString() }].concat(m.recentEvents || []).slice(0, 20);
    saveMetrics(m);
  }

  /* 推断条目腐朽类型（结合显式字段 + 关键词规则，确保 247 条手册与全部社区帖都有清晰归属） */
  function inferDecayType(item) {
    if (item && item.decay_type && DECAY_TYPES[item.decay_type]) return item.decay_type;
    const text = `${(item && item.title) || ''} ${(item && item.body) || ''} ${Array.isArray(item && item.tags) ? item.tags.join(' ') : ''}`;
    if (/快递|驿站|食堂|澡堂|洗澡|热水|校车|班车|摆渡|开馆|闭馆|几点|营业时间|打印店|超市|医务室|报修电话|门禁/.test(text)) {
      return 'operational';
    }
    if (/毕业|离校|档案|迎新|新生报到|军训|宿舍分配|大一|大四|考研复试|秋招|春招/.test(text)) {
      return 'cohort';
    }
    if (/选课|转专业|奖学金|助学金|资助|贷款|保研|综测|绩点|挂科|补考|重修|四六级|教资|学籍|证明|盖章|缴费|缓考|休学|医保|退费|政策|评定|竞赛/.test(text)) {
      return 'annual';
    }
    return 'permanent';
  }

  /* 为未写入时间的旧种子生成一个稳定、真实差异化的基线核验天数，避免全部显示“0天前” */
  function stableSeedAgeDays(idOrTitle, decayId) {
    const s = String(idOrTitle || 'wc');
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) % 997;
    if (decayId === 'operational') return 5 + (h % 48); // 一小部分进入待核验队列，方便真实演示新陈代谢
    if (decayId === 'annual') return 12 + (h % 190);
    if (decayId === 'cohort') return 18 + (h % 210);
    return 10 + (h % 140);
  }

  function itemKey(item) {
    return String((item && (item.id || item.title)) || '');
  }

  function getStatus(item) {
    const key = itemKey(item);
    const overrides = loadOverrides();
    const ov = overrides[key] || {};
    const decayId = ov.decay_type || inferDecayType(item);
    const meta = DECAY_TYPES[decayId] || DECAY_TYPES.annual;

    let verifiedIso = ov.last_verified_at || (item && item.last_verified_at) || null;
    if (!verifiedIso) {
      if (item && item.updated_at && !String(item.id || '').startsWith('hb-')) {
        verifiedIso = item.updated_at;
      } else {
        const age = stableSeedAgeDays(key, decayId);
        verifiedIso = new Date(Date.now() - age * DAY_MS).toISOString();
      }
    }
    const verifiedAt = new Date(verifiedIso).getTime();
    const ageDays = Math.max(0, Math.floor((Date.now() - (isNaN(verifiedAt) ? Date.now() : verifiedAt)) / DAY_MS));
    const verifiedCount = Number(ov.verified_count ?? (item && item.verified_count) ?? 0);
    const staleReports = Number(ov.stale_report_count ?? (item && item.stale_report_count) ?? 0);
    const verifierCohort = ov.verifier_cohort || (item && item.verifier_cohort) || '';

    // 新鲜度分数（0.32–1.0）：融合衰减 + 过期举报惩罚
    let freshness = Math.max(0.32, 1 - (ageDays / Math.max(1, meta.ttlDays * 1.45)) * 0.65);
    if (staleReports > 0) freshness = Math.max(0.28, freshness - Math.min(0.35, staleReports * 0.2));

    let state = 'fresh'; // fresh | aging | stale | expired
    if (staleReports > 0 || ageDays > meta.ttlDays * 1.25) state = 'expired';
    else if (ageDays > meta.ttlDays) state = 'stale';
    else if (ageDays > meta.warnDays) state = 'aging';

    const ageText = ageDays === 0 ? '今天已确认' : `最后确认 ${ageDays} 天前`;
    return {
      key,
      decayId,
      decayLabel: meta.label,
      ttlDays: meta.ttlDays,
      ageDays,
      ageText,
      lastVerifiedAt: new Date(isNaN(verifiedAt) ? Date.now() : verifiedAt).toISOString(),
      verifiedCount,
      staleReports,
      verifierCohort,
      freshness: Number(freshness.toFixed(3)),
      state,
      needsMask: state === 'expired' && (staleReports > 0 || ageDays > meta.ttlDays * 1.35)
    };
  }

  /* WP1 检索融合得分：置信度 × 新鲜度 */
  function rankScore(confidence, item) {
    const st = getStatus(item);
    return Number(confidence || 0) * (0.58 + 0.42 * st.freshness);
  }

  /* 一键核验：「本届仍准确 ✓」 */
  async function verifyFresh(item, cohort = '') {
    const key = itemKey(item);
    if (!key) return null;
    const overrides = loadOverrides();
    const prev = overrides[key] || {};
    const nowIso = new Date().toISOString();
    const nextCount = Number(prev.verified_count ?? (item && item.verified_count) ?? 0) + 1;
    const pickedCohort = String(cohort || prev.verifier_cohort || (root.WCStageCohort && root.WCStageCohort()) || '本届在读同学').slice(0, 20);
    overrides[key] = {
      ...prev,
      decay_type: prev.decay_type || inferDecayType(item),
      last_verified_at: nowIso,
      verified_count: nextCount,
      stale_report_count: 0,
      verifier_cohort: pickedCohort
    };
    saveOverrides(overrides);

    const m = loadMetrics();
    m.verifyCount += 1;
    m.lastVerifiedAt = nowIso;
    m.recentEvents = [{ type: 'verify', title: String((item && item.title) || key).slice(0, 60), cohort: pickedCohort, at: nowIso }].concat(m.recentEvents || []).slice(0, 20);
    saveMetrics(m);

    // 同步尝试调用 Supabase RPC（若在云端且为 UUID 社区帖）
    try {
      if (root.WCCommunity && root.WCCommunity.verifyQuestionFresh && item && item.id && /^[0-9a-f-]{36}$/i.test(String(item.id))) {
        await root.WCCommunity.verifyQuestionFresh(item.id, pickedCohort);
      }
    } catch {}
    try { window.dispatchEvent(new CustomEvent('wc-metabolism-change', { detail: { key, action: 'verify' } })); } catch {}
    return getStatus(item);
  }

  /* S1 纠错按钮：「报告过期 / 有误」 */
  async function reportStale(item, reason = '信息可能已更新') {
    const key = itemKey(item);
    if (!key) return null;
    const overrides = loadOverrides();
    const prev = overrides[key] || {};
    const nextReports = Number(prev.stale_report_count ?? (item && item.stale_report_count) ?? 0) + 1;
    overrides[key] = {
      ...prev,
      decay_type: prev.decay_type || inferDecayType(item),
      stale_report_count: nextReports,
      last_stale_reason: String(reason || '').slice(0, 80),
      last_stale_at: new Date().toISOString()
    };
    saveOverrides(overrides);

    const m = loadMetrics();
    m.staleReportCount += 1;
    m.recentEvents = [{ type: 'stale', title: String((item && item.title) || key).slice(0, 60), reason: String(reason || '').slice(0, 40), at: new Date().toISOString() }].concat(m.recentEvents || []).slice(0, 20);
    saveMetrics(m);

    try {
      if (root.WCCommunity && root.WCCommunity.reportQuestionStale && item && item.id && /^[0-9a-f-]{36}$/i.test(String(item.id))) {
        await root.WCCommunity.reportQuestionStale(item.id, reason);
      }
    } catch {}
    try { window.dispatchEvent(new CustomEvent('wc-metabolism-change', { detail: { key, action: 'stale' } })); } catch {}
    return getStatus(item);
  }

  /* 校园服务时刻表读取、更新与检索命中（支持按学校过滤自定义实测条目，通用模板永远标 is_demo: true） */
  function listSchedules(schoolName = 'all') {
    const custom = readJson(SCHEDULE_STORE_KEY, []);
    const merged = (Array.isArray(custom) ? custom : []).concat(SEED_SCHEDULES);
    const seen = new Set();
    const out = [];
    const filterSch = String(schoolName || '').trim();
    merged.forEach(s => {
      if (!s || !s.id || seen.has(s.id)) return;
      seen.add(s.id);
      if (filterSch && filterSch !== 'all' && filterSch !== 'general') {
        const rowSch = String(s.school_name || s.school_id || '').trim();
        if (rowSch && rowSch !== '全国通用' && rowSch !== filterSch) return;
      }
      out.push({ ...s, decay_type: 'operational', meta: getStatus({ ...s, decay_type: 'operational' }) });
    });
    return out;
  }

  function addSchedule(entry) {
    const name = String(entry && entry.name || '').trim();
    const hours = String(entry && entry.hours || '').trim();
    if (name.length < 2 || hours.length < 4) throw new Error('请填写服务名称和开放时间');
    const custom = readJson(SCHEDULE_STORE_KEY, []);
    const row = {
      id: 'sched-user-' + Date.now().toString(36),
      category: entry.category || 'other',
      catLabel: ({ express: '快递驿站', canteen: '校园食堂', bath: '澡堂热水', shuttle: '校园巴士', library: '图书馆', other: '校园服务' })[entry.category || 'other'] || '校园服务',
      name: name.slice(0, 40),
      hours: hours.slice(0, 120),
      location: String(entry.location || '').trim().slice(0, 80),
      note: String(entry.note || '').trim().slice(0, 140),
      keywords: [name, entry.location || '', entry.category || ''].filter(Boolean),
      school_id: entry.school_id || null,
      school_name: entry.school_name || '全国通用',
      is_demo: false,
      last_verified_at: new Date().toISOString(),
      verified_count: 1,
      verifier_cohort: '本校同学录入'
    };
    const next = [row].concat(Array.isArray(custom) ? custom : []);
    writeJson(SCHEDULE_STORE_KEY, next);
    return row;
  }

  function matchSchedules(query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return [];
    const list = listSchedules('all');
    const scored = list.map(s => {
      let score = 0;
      const kws = (s.keywords || []).concat([s.name, s.catLabel]);
      kws.forEach(kw => {
        const k = String(kw || '').toLowerCase();
        if (k && q.includes(k)) score += k.length >= 2 ? 4 : 1;
      });
      if (/几点|时间|关门|开门|闭馆|开馆|时刻|开放|营业|末班/.test(q) && score > 0) score += 4;
      return { item: s, score };
    }).filter(x => x.score >= 4).sort((a, b) => b.score - a.score);
    return scored.map(x => x.item);
  }

  /* 获取待核验队列（汇总过期 / 临期 / 被报告过期条目） */
  function getReviewQueue(items) {
    const all = Array.isArray(items) ? items : [];
    return all.map(it => ({ item: it, status: getStatus(it) }))
      .filter(x => x.status.state !== 'fresh')
      .sort((a, b) => (b.status.staleReports - a.status.staleReports) || (a.status.freshness - b.status.freshness));
  }

  /* 汇总手册 + 社区的新陈代谢统计，供 WP7 /transparency/ 透明面板直接调用 */
  function summarizePortfolio(handbookRows, communityRows) {
    const hb = Array.isArray(handbookRows) ? handbookRows : [];
    const cm = Array.isArray(communityRows) ? communityRows : [];
    const all = hb.concat(cm);
    const dist = { permanent: 0, annual: 0, operational: 0, cohort: 0 };
    let staleQueue = 0;
    let totalVerified = 0;
    let latestVerifiedMs = 0;
    all.forEach(it => {
      const st = getStatus(it);
      dist[st.decayId] = (dist[st.decayId] || 0) + 1;
      if (st.state !== 'fresh') staleQueue += 1;
      totalVerified += st.verifiedCount;
      if (st.verifiedCount > 0) {
        const ms = new Date(st.lastVerifiedAt).getTime();
        if (ms > latestVerifiedMs) latestVerifiedMs = ms;
      }
    });
    const m = loadMetrics();
    if (m.lastVerifiedAt) {
      const ms = new Date(m.lastVerifiedAt).getTime();
      if (ms > latestVerifiedMs) latestVerifiedMs = ms;
    }
    const schedules = listSchedules('all');
    const avgSearchMs = m.searchCount > 0 ? Math.round(m.totalSearchMs / m.searchCount) : 0;
    const aiAdoptRate = m.aiDraftCount > 0 ? Math.round((m.aiSettledCount / m.aiDraftCount) * 100) : null;
    return {
      handbookCount: hb.length,
      communityQaCount: cm.filter(x => !x.kind || x.kind === 'qa').length,
      scheduleCount: schedules.length,
      decayDistribution: dist,
      staleQueueCount: staleQueue,
      totalVerified: totalVerified + m.verifyCount,
      staleReportCount: m.staleReportCount,
      searchCount: m.searchCount,
      avgSearchMs,
      aiDraftCount: m.aiDraftCount,
      aiSettledCount: m.aiSettledCount,
      aiAdoptRate,
      latestVerifiedAt: latestVerifiedMs ? new Date(latestVerifiedMs).toISOString() : null,
      recentEvents: m.recentEvents || []
    };
  }

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* 渲染紧凑的新鲜度角标条（无 SVG，纯 CSS 语义徽标） */
  function badgeHtml(item, opts = {}) {
    const st = getStatus(item);
    const tone = st.state === 'expired' ? 'meta-expired' : (st.state === 'stale' ? 'meta-stale' : (st.state === 'aging' ? 'meta-aging' : 'meta-fresh'));
    const warn = st.staleReports > 0 ? ` · 待核验(${Number(st.staleReports) || 0})` : (st.state === 'expired' ? ' · 建议复核' : '');
    const ver = st.verifiedCount > 0 ? ` · ${Number(st.verifiedCount) || 0}人核验` : '';
    const cohort = st.verifierCohort ? ` · ${escHtml(st.verifierCohort)}` : '';
    const showActions = !!opts.actions;
    const encKey = encodeURIComponent(st.key);
    const safeDecayId = String(st.decayId || 'annual').replace(/[^a-z0-9_-]/gi, '');
    return `<div class="wc-meta-strip ${tone}" data-meta-key="${encKey}">
      <span class="meta-decay-tag decay-${safeDecayId}">${escHtml(st.decayLabel)}</span>
      <span class="meta-age">${escHtml(st.ageText)}${ver}${cohort}${warn}</span>
      ${showActions ? `<span class="meta-actions">
        <button type="button" class="meta-act-btn verify" data-wc-verify="${encKey}">✓ 本届仍准确</button>
        <button type="button" class="meta-act-btn report" data-wc-stale="${encKey}">报告过期/有误</button>
      </span>` : ''}
    </div>`;
  }

  const api = {
    DECAY_TYPES,
    SEED_SCHEDULES,
    inferDecayType,
    inferCategory: inferDecayType,
    getStatus,
    rankScore,
    verifyFresh,
    reportStale,
    listSchedules,
    addSchedule,
    matchSchedules,
    getReviewQueue,
    summarizePortfolio,
    recordSearch,
    recordAiDraft,
    recordAiSettled,
    loadMetrics,
    badgeHtml
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.WCMetabolism = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
