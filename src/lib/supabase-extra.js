/* ==========================================================================
   WisdomCampus v9.1.0 · 诚实众包与匿名使用统计引擎（零假认证/零假人名版）
   - 零预置假数据：无任何硬编码虚构计数、假排行榜人名、假大使或假纠错；
   - 当 Supabase 已执行 migration-v8-innovations.sql 且开启 WC_ENABLE_V8_TABLES 时，
     全量走云端 REST 真实读写，跨设备 100% 同步；
   - 未建云端扩展表时，明确标示「本机暂存态」，所有计数从真实的 0 起步，绝不造假。
   ========================================================================== */

import { bus } from './bus.js';
import { submitSchoolClaim } from './roles.js';

const KEY_VERIFS = 'wc-v85-verifications';
const KEY_MY_VOTES = 'wc-v85-my-votes';
const KEY_CORRECTIONS = 'wc-v85-corrections';
const KEY_AMBASSADORS = 'wc-v85-ambassadors';
const KEY_HEAT = 'wc-v85-session-heat';
const KEY_VOTER_ID = 'wc-v85-voter-key';

const SUPABASE_URL = () => String(window.WC_SUPABASE_URL || 'https://lwlbhfjfivczrhfmgwnw.supabase.co').replace(/\/+$/, '');
const SUPABASE_KEY = () => String(window.WC_SUPABASE_ANON_KEY || '');

function readLS(key, fallback) {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || 'null');
    return raw == null ? fallback : raw;
  } catch { return fallback; }
}
function writeLS(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
}

export function getVoterKey() {
  const bound = window.WCLiving?.getBoundEmailAccount ? window.WCLiving.getBoundEmailAccount() : null;
  if (bound && bound.email) return 'email:' + bound.email.toLowerCase();
  let id = '';
  try { id = localStorage.getItem(KEY_VOTER_ID) || ''; } catch {}
  if (!id) {
    id = 'dev:' + (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
    try { localStorage.setItem(KEY_VOTER_ID, id); } catch {}
  }
  return id;
}

export function isCloudSyncEnabled() {
  return Boolean(window.WC_ENABLE_V8_TABLES);
}

let cloudCountsByAnswerId = new Map(); // answer_id -> { up, down }
let cloudMyVoteByAnswerId = new Map();
let cloudCorrectionsCache = [];
let cloudAmbassadorsCache = [];
let cloudSyncedOnce = false;

export async function syncCloudExtraTables(force = false) {
  if (!isCloudSyncEnabled()) return { mode: 'local-only' };
  if (cloudSyncedOnce && !force) return { mode: 'cloud' };
  const base = SUPABASE_URL();
  const key = SUPABASE_KEY();
  if (!base || !key) return { mode: 'local-only' };
  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  const voterKey = getVoterKey();

  try {
    // 三个扩展表互不阻塞：任一端点网络抖动时，其余端点仍正常更新，避免核对数停在旧值
    const [vRes, cRes, aRes] = await Promise.all([
      fetch(`${base}/rest/v1/answer_verifications?select=answer_id,voter_key,vote&limit=5000`, { headers }).catch(() => null),
      fetch(`${base}/rest/v1/corrections?select=*&order=created_at.desc&limit=100`, { headers }).catch(() => null),
      fetch(`${base}/rest/v1/school_ambassadors?select=*&order=created_at.desc&limit=200`, { headers }).catch(() => null)
    ]);
    if (vRes && vRes.ok) {
      const vRows = await vRes.json();
      cloudCountsByAnswerId = new Map();
      cloudMyVoteByAnswerId = new Map();
      (vRows || []).forEach(r => {
        const cur = cloudCountsByAnswerId.get(r.answer_id) || { up: 0, down: 0 };
        if (r.vote === 1) cur.up += 1;
        else if (r.vote === -1) cur.down += 1;
        cloudCountsByAnswerId.set(r.answer_id, cur);
        if (r.voter_key === voterKey) cloudMyVoteByAnswerId.set(r.answer_id, r.vote);
      });
      // 把云端「我的核对」镜像到本机，保证 /#me 与公开透明账本即时可见
      const localVotes = readLS(KEY_MY_VOTES, {});
      cloudMyVoteByAnswerId.forEach((v, id) => { localVotes[id] = v; });
      writeLS(KEY_MY_VOTES, localVotes);
    }
    if (cRes && cRes.ok) {
      const cRows = await cRes.json();
      cloudCorrectionsCache = (cRows || []).map(r => ({
        id: r.id,
        answerId: r.answer_id,
        school: r.school || '全国高校',
        questionTitle: r.question_title || `第 ${r.question_no || '?'} 问`,
        reason: r.reason,
        suggestedAnswer: r.suggested_answer,
        author: r.author_name || '在校同学',
        status: r.status || 'pending',
        createdAt: String(r.created_at || '').slice(0, 10),
        synced: true
      }));
    }
    if (aRes && aRes.ok) {
      const aRows = await aRes.json();
      cloudAmbassadorsCache = (aRows || []).map(r => ({
        school: r.school_name,
        name: r.display_name,
        role: r.focus_area || '本校信息核验大使',
        verifiedCount: Number(r.verified_count) || 0,
        badge: '云端认证大使',
        synced: true
      }));
    }
    cloudSyncedOnce = true;
    bus.emit('cloud:synced');
    return { mode: 'cloud' };
  } catch {
    return { mode: 'local-only' };
  }
}

export function answerKeyOf(row) {
  return String(row?.id || `${row?.school || 'gen'}::${row?.question_no || 0}`);
}

export function getCurrentActor() {
  const bound = window.WCLiving?.getBoundEmailAccount ? window.WCLiving.getBoundEmailAccount() : null;
  if (bound && bound.email) {
    const verified = bound.verified === true || bound.mode === 'supabase';
    const isEdu = verified && /\.edu\.cn$/i.test(bound.email);
    if (verified) {
      return {
        mode: 'email',
        verified: true,
        name: bound.nickname || bound.email.split('@')[0],
        email: bound.email,
        userId: bound.userId || '',
        isEdu,
        badge: isEdu ? '高校邮箱已验证' : '邮箱已验证',
        badgeHint: isCloudSyncEnabled()
          ? '已登录：核对准确、纠错与社区发帖均同步到云端，可跨设备查看。'
          : '已登录：记录暂存本机，开启云端同步后可跨设备查看。'
      };
    }
    return {
      mode: 'guest-email',
      verified: false,
      name: bound.nickname || bound.email.split('@')[0],
      email: bound.email,
      isEdu: false,
      badge: '邮箱未验证',
      badgeHint: '邮箱尚未验证：个人记录仅保存在本机；完成邮箱验证码验证后可跨设备同步。'
    };
  }
  const localNick = (() => {
    try { return localStorage.getItem('wc-v8-guest-nick') || ''; } catch { return ''; }
  })();
  return {
    mode: 'guest',
    verified: false,
    name: localNick || '在校体验同学',
    email: '',
    isEdu: false,
    badge: '仅本机保存',
    badgeHint: '游客身份：提问历史与核对/纠错记录保存在本机浏览器；社区发帖与回复会同步到云端。登录并验证邮箱后可跨设备同步。'
  };
}

/* #14 获取真实学长认证统计（0 假数据！） */
export function getVerificationInfo(row) {
  const key = answerKeyOf(row);
  const localVotes = readLS(KEY_MY_VOTES, {});
  if (isCloudSyncEnabled() && row?.id) {
    const c = cloudCountsByAnswerId.get(row.id);
    const cloudVote = cloudMyVoteByAnswerId.get(row.id) || 0;
    if (c || cloudVote) {
      const counts = c ? { up: c.up, down: c.down } : { up: 0, down: 0 };
      const hasLocalVote = Object.prototype.hasOwnProperty.call(localVotes, key);
      const localVote = hasLocalVote ? localVotes[key] : cloudVote;
      // 本机回退票（如云端写入失败）叠加到云端计数上，避免点击后数字停在旧值
      if (localVote !== cloudVote) {
        if (cloudVote === 1) counts.up = Math.max(0, counts.up - 1);
        if (cloudVote === -1) counts.down = Math.max(0, counts.down - 1);
        if (localVote === 1) counts.up += 1;
        else if (localVote === -1) counts.down += 1;
      }
      return {
        key,
        up: counts.up,
        down: counts.down,
        myVote: localVote || cloudVote || 0,
        synced: localVote === cloudVote
      };
    }
    // 云端缓存尚无该条记录时，若本机有暂存票则先展示本机统计，避免数字停在 0
    if (cloudSyncedOnce) {
      const store = readLS(KEY_VERIFS, {});
      const localCur = store[key];
      if (localCur && (localCur.up || localCur.down || localVotes[key])) {
        return {
          key,
          up: localCur.up || 0,
          down: localCur.down || 0,
          myVote: localVotes[key] || 0,
          synced: false
        };
      }
      return { key, up: 0, down: 0, myVote: localVotes[key] || 0, synced: true };
    }
  }
  const store = readLS(KEY_VERIFS, {});
  const cur = store[key] || { up: 0, down: 0 };
  return {
    key,
    up: cur.up || 0,
    down: cur.down || 0,
    myVote: localVotes[key] || 0,
    synced: false
  };
}

/* 我的「核对准确」次数：云端与本地镜像合并统计，供 /#me 与透明账本统一读取 */
export function getMyVerificationCount() {
  const merged = { ...readLS(KEY_MY_VOTES, {}) };
  if (isCloudSyncEnabled()) {
    cloudMyVoteByAnswerId.forEach((v, id) => { merged[id] = v; });
  }
  return Object.values(merged).filter(v => v === 1).length;
}

/* 把最新票数同时写回本机镜像，保证离线/云端切换时统计一致 */
function mirrorVerificationToLocal(key, myVote, counts) {
  const myVotes = readLS(KEY_MY_VOTES, {});
  myVotes[key] = myVote;
  writeLS(KEY_MY_VOTES, myVotes);
  if (counts) {
    const store = readLS(KEY_VERIFS, {});
    store[key] = { up: counts.up || 0, down: counts.down || 0 };
    writeLS(KEY_VERIFS, store);
  }
}

/* #14 提交认证（云端表就绪则直接 upsert 跨设备持久化；否则诚实落本机并提示） */
export async function submitVerification(row, vote) {
  const v = vote === -1 ? -1 : 1;
  const key = answerKeyOf(row);
  const voterKey = getVoterKey();

  if (isCloudSyncEnabled() && row?.id && /^[0-9a-f-]{36}$/i.test(row.id)) {
    const prev = cloudMyVoteByAnswerId.get(row.id) || 0;
    if (prev === v) {
      return { changed: false, info: getVerificationInfo(row), message: '你已对这条条款提交过相同云端认证' };
    }
    try {
      const res = await fetch(`${SUPABASE_URL()}/rest/v1/answer_verifications?on_conflict=answer_id,voter_key`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_KEY(),
          Authorization: `Bearer ${SUPABASE_KEY()}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates'
        },
        body: JSON.stringify({
          answer_id: row.id,
          voter_key: voterKey,
          vote: v,
          cohort: getCurrentActor().name
        })
      });
      if (res.ok) {
        // 乐观更新内存计数：不等待全量同步返回，点击后立即从 (n) 变成 (n+1)
        const cur = cloudCountsByAnswerId.get(row.id) || { up: 0, down: 0 };
        const next = { up: cur.up, down: cur.down };
        if (prev === 1) next.up = Math.max(0, next.up - 1);
        if (prev === -1) next.down = Math.max(0, next.down - 1);
        if (v === 1) next.up += 1;
        else next.down += 1;
        cloudCountsByAnswerId.set(row.id, next);
        cloudMyVoteByAnswerId.set(row.id, v);
        mirrorVerificationToLocal(key, v, next);

        const info = getVerificationInfo(row);
        bus.emit('verification:updated', { key, info });
        // 后台静默与云端对账；即使对账请求失败也不影响已写入的计数
        syncCloudExtraTables(true).catch(() => {});
        return { changed: true, info, message: v === 1 ? `已写入云端认证，当前共 ${info.up} 人确认准确` : '已写入云端存疑标记，欢迎提交纠错' };
      }
    } catch {}
  }

  // 本机暂存回退（诚实告知尚未启用云端表同步）
  const store = readLS(KEY_VERIFS, {});
  const myVotes = readLS(KEY_MY_VOTES, {});
  const prev = myVotes[key] || 0;
  const cur = store[key] || { up: 0, down: 0 };
  if (prev === v) {
    return { changed: false, info: getVerificationInfo(row), message: '你已对这条条款投过相同认证' };
  }
  if (prev === 1) cur.up = Math.max(0, cur.up - 1);
  if (prev === -1) cur.down = Math.max(0, cur.down - 1);
  if (v === 1) cur.up += 1;
  else cur.down += 1;

  store[key] = cur;
  myVotes[key] = v;
  writeLS(KEY_VERIFS, store);
  writeLS(KEY_MY_VOTES, myVotes);

  const info = getVerificationInfo(row);
  bus.emit('verification:updated', { key, info });
  return {
    changed: true,
    info,
    message: v === 1
      ? `已记录认证（本机暂存，当前 ${info.up} 票；执行 v8 SQL 后跨设备同步）`
      : '已记录存疑反馈（本机暂存），建议顺手提交纠错'
  };
}

/* #15 答案纠错众包（零预设假数据） */
export function listCorrections() {
  const local = readLS(KEY_CORRECTIONS, []);
  if (isCloudSyncEnabled() && cloudSyncedOnce) return cloudCorrectionsCache;
  return local;
}

export async function submitCorrection({ row, reason, suggestedAnswer }) {
  const cleanReason = String(reason || '').trim();
  const cleanSuggested = String(suggestedAnswer || '').trim();
  if (cleanReason.length < 4) throw new Error('请说明至少 4 个字的问题或过期原因');
  if (cleanSuggested.length < 4) throw new Error('请填写至少 4 个字的建议正确内容');

  const actor = getCurrentActor();
  if (isCloudSyncEnabled() && row?.id && /^[0-9a-f-]{36}$/i.test(row.id)) {
    const res = await fetch(`${SUPABASE_URL()}/rest/v1/corrections`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY(),
        Authorization: `Bearer ${SUPABASE_KEY()}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        answer_id: row.id,
        school: row.school || '',
        question_no: row.question_no || null,
        question_title: row.title || '',
        author_name: actor.name,
        reason: cleanReason,
        suggested_answer: cleanSuggested
      })
    });
    if (res.ok) {
      await syncCloudExtraTables(true);
      bus.emit('corrections:updated');
      return { synced: true };
    }
  }

  const item = {
    id: 'corr-' + Date.now().toString(36),
    answerKey: answerKeyOf(row),
    school: row?.school || '高校条款',
    questionTitle: row?.title || '校园手册条目',
    reason: cleanReason,
    suggestedAnswer: cleanSuggested,
    author: actor.name,
    status: 'pending',
    createdAt: new Date().toISOString().slice(0, 10),
    synced: false
  };
  const local = readLS(KEY_CORRECTIONS, []);
  local.unshift(item);
  writeLS(KEY_CORRECTIONS, local);
  bus.emit('corrections:updated', item);
  return item;
}

export function reviewCorrection(id, nextStatus) {
  const local = readLS(KEY_CORRECTIONS, []);
  const hit = local.find(c => c.id === id);
  if (hit) {
    hit.status = nextStatus;
    writeLS(KEY_CORRECTIONS, local);
    bus.emit('corrections:updated', hit);
    return true;
  }
  return false;
}

/* #17 学校大使（零假名单，只返回云端或本机真实提交的认领记录） */
export function listAmbassadors() {
  if (isCloudSyncEnabled() && cloudSyncedOnce) return cloudAmbassadorsCache;
  return readLS(KEY_AMBASSADORS, []);
}

export function getAmbassadorForSchool(schoolName) {
  if (!schoolName) return null;
  return listAmbassadors().find(a => a.school === schoolName) || null;
}

export async function applySchoolAmbassador({ school, name, role }) {
  const cleanSchool = String(school || '').trim();
  const cleanName = String(name || '').trim();
  if (!cleanSchool) throw new Error('请选择要认领的学校');
  if (cleanName.length < 2) throw new Error('请填写至少 2 个字的称呼或届别昵称');

  const actor = getCurrentActor();
  if (!actor.verified) {
    throw new Error('请先在「我的」完成邮箱验证码验证；未验证邮箱不能认领学校大使');
  }
  const focus = String(role || '本校信息维护大使').trim();
  await submitSchoolClaim({
    school: cleanSchool,
    role: 'ambassador',
    note: `学校大使申请 · ${cleanName} · ${focus}`
  });
  bus.emit('ambassadors:updated');
  return { school: cleanSchool, name: cleanName, role: focus, pending: true };
}

/* #16 真实共建者榜单（不造假人名，完全由真实操作聚合产生） */
export function getRealContributors() {
  const myVotes = readLS(KEY_MY_VOTES, {});
  const corrections = listCorrections();
  const ambassadors = listAmbassadors();
  const map = new Map();

  const touch = (name, school) => {
    const k = name || '在校共建者';
    if (!map.has(k)) map.set(k, { name: k, school: school || '共建高校', verifications: 0, corrections: 0, ambassador: false });
    return map.get(k);
  };

  const voteN = getMyVerificationCount();
  if (voteN > 0) {
    const me = getCurrentActor();
    const row = touch(me.name, localStorage.getItem('wc-v8-school') || '共建高校');
    row.verifications += voteN;
  }

  corrections.forEach(c => {
    const row = touch(c.author, c.school);
    row.corrections += 1;
  });

  ambassadors.forEach(a => {
    const row = touch(a.name, a.school);
    row.ambassador = true;
    row.verifications += Number(a.verifiedCount) || 0;
  });

  return Array.from(map.values())
    .map(x => ({ ...x, score: x.corrections * 5 + x.verifications * 2 }))
    .sort((a, b) => b.score - a.score);
}

/* 会话级实时查询计数（叠加到真库年份×类别矩阵的 2026 列） */
export function recordQuestionHeat(category) {
  if (!category) return;
  const extra = readLS(KEY_HEAT, {});
  extra[category] = (extra[category] || 0) + 1;
  writeLS(KEY_HEAT, extra);
  bus.emit('heat:updated', extra);
}

export function getSessionHeatMap() {
  return readLS(KEY_HEAT, {});
}

/* ==================== H-5 匿名使用统计（仅 4 字段，零问题原文，零 PII） ==================== */
const KEY_QUERY_STATS = 'wc-v91-query-stats';

function isQueryStatsCloudEnabled() {
  return typeof window !== 'undefined' && window.WC_ENABLE_QUERY_STATS === true;
}

/**
 * 异步记录一次匿名提问统计（不阻塞页面、不保存任何问题原文或个人信息）
 * @param {{ school?: string|null, topicNo?: number|null, refused?: boolean }} payload
 */
export function recordAnonymousQueryStat({ school = null, topicNo = null, refused = false } = {}) {
  const row = {
    created_at: new Date().toISOString(),
    school: school ? String(school).trim().slice(0, 40) : null,
    topic_no: Number.isFinite(Number(topicNo)) && Number(topicNo) > 0 ? Number(topicNo) : null,
    refused: Boolean(refused)
  };

  // 本机保留近 7 天无 PII 匿名计数，便于单机透明账本立即可见
  try {
    const cutoff = Date.now() - 7 * 86400000;
    const prev = readLS(KEY_QUERY_STATS, []).filter(r => Date.parse(r.created_at) >= cutoff);
    prev.push(row);
    writeLS(KEY_QUERY_STATS, prev.slice(-500));
  } catch {}

  if (!isQueryStatsCloudEnabled() || !SUPABASE_URL() || !SUPABASE_KEY()) return;

  // 后台静默异步写入 Supabase query_stats，不阻塞前端渲染
  fetch(`${SUPABASE_URL()}/rest/v1/query_stats`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_KEY(),
      Authorization: `Bearer ${SUPABASE_KEY()}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal'
    },
    body: JSON.stringify(row),
    keepalive: true
  }).catch(() => {});
}

export async function fetchLast7dQueryStats() {
  if (isQueryStatsCloudEnabled() && SUPABASE_URL() && SUPABASE_KEY()) {
    try {
      const res = await fetch(`${SUPABASE_URL()}/rest/v1/rpc/query_stats_last_7d`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_KEY(),
          Authorization: `Bearer ${SUPABASE_KEY()}`,
          'Content-Type': 'application/json'
        },
        body: '{}'
      });
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data === 'object') {
          return {
            source: 'cloud',
            cloudAvailable: true,
            totalQueries: Number(data.total_queries) || 0,
            distinctSchools: Number(data.distinct_schools) || 0,
            refusedQueries: Number(data.refused_queries) || 0
          };
        }
      }
    } catch {}
  }

  const cutoff = Date.now() - 7 * 86400000;
  const local = readLS(KEY_QUERY_STATS, []).filter(r => Date.parse(r.created_at) >= cutoff);
  const schools = new Set(local.map(r => r.school).filter(Boolean));
  return {
    source: 'local',
    cloudAvailable: false,
    totalQueries: local.length,
    distinctSchools: schools.size,
    refusedQueries: local.filter(r => r.refused).length
  };
}
