import { bus } from './bus.js';
import { readLS, readLSString, writeLS, writeLSString } from './format-utils.js';
import { submitSchoolClaim } from './roles.js';
import { getSupabaseAnonKey, getSupabaseHeaders, getSupabaseUrl, isSupabaseFeatureEnabled } from './supabase-config.js';
import { maskSensitiveInput } from './text-signals.js';
const KEY_VERIFS = 'wc-v85-verifications';
const KEY_MY_VOTES = 'wc-v85-my-votes';
const KEY_CORRECTIONS = 'wc-v85-corrections';
const KEY_AMBASSADORS = 'wc-v85-ambassadors';
const KEY_HEAT = 'wc-v85-session-heat';
const KEY_VOTER_ID = 'wc-v85-voter-key';
const KEY_QUERY_STATS = 'wc-v91-query-stats';
const UUID_RE = /^[0-9a-f-]{36}$/i;
const supaPost = (path, body, { prefer, keepalive } = {}) => fetch(`${getSupabaseUrl()}/rest/v1/${path}`, {
  method: 'POST',
  headers: getSupabaseHeaders({ 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) }),
  body: typeof body === 'string' ? body : JSON.stringify(body),
  ...(keepalive ? { keepalive: true } : {})
});
const readRecentQueryStats = () => {
  const cutoff = Date.now() - 7 * 86400000;
  const raw = readLS(KEY_QUERY_STATS, []);
  return (Array.isArray(raw) ? raw : []).filter(r => Date.parse(r?.created_at) >= cutoff);
};
export function applyVoteDelta(counts = { up: 0, down: 0 }, prevVote = 0, nextVote = 0) {
  const next = { up: Number(counts?.up) || 0, down: Number(counts?.down) || 0 };
  if (prevVote === nextVote) return next;
  if (prevVote === 1) next.up = Math.max(0, next.up - 1);
  if (prevVote === -1) next.down = Math.max(0, next.down - 1);
  if (nextVote === 1) next.up += 1;
  else if (nextVote === -1) next.down += 1;
  return next;
}
export function getVoterKey() {
  const bound = typeof window !== 'undefined' && window.WCLiving?.getBoundEmailAccount ? window.WCLiving.getBoundEmailAccount() : null;
  if (bound && bound.email) return 'email:' + bound.email.toLowerCase();
  let id = readLSString(KEY_VOTER_ID, '');
  if (!id) {
    id = 'dev:' + (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
    writeLSString(KEY_VOTER_ID, id);
  }
  return id;
}
export function isCloudSyncEnabled() { return isSupabaseFeatureEnabled('WC_ENABLE_V8_TABLES', true); }
let cloudCountsByAnswerId = new Map(); // answer_id -> { up, down }
let cloudMyVoteByAnswerId = new Map();
let cloudCorrectionsCache = [];
let cloudAmbassadorsCache = [];
let cloudSyncedOnce = false;
export async function syncCloudExtraTables(force = false) {
  if (!isCloudSyncEnabled()) return { mode: 'local-only' };
  if (cloudSyncedOnce && !force) return { mode: 'cloud' };
  const base = getSupabaseUrl();
  if (!base || !getSupabaseAnonKey()) return { mode: 'local-only' };
  const headers = getSupabaseHeaders();
  const voterKey = getVoterKey();
  try {
    const [vRes, cRes, aRes] = await Promise.all([
      fetch(`${base}/rest/v1/answer_verifications?select=answer_id,voter_key,vote&limit=5000`, { headers }).catch(() => null),
      fetch(`${base}/rest/v1/corrections?select=*&order=created_at.desc&limit=100`, { headers }).catch(() => null),
      fetch(`${base}/rest/v1/school_ambassadors?select=*&order=created_at.desc&limit=200`, { headers }).catch(() => null)
    ]);
    if (vRes?.ok) {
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
      const localVotes = readLS(KEY_MY_VOTES, {});
      cloudMyVoteByAnswerId.forEach((v, id) => { localVotes[id] = v; });
      writeLS(KEY_MY_VOTES, localVotes);
    }
    if (cRes?.ok) {
      cloudCorrectionsCache = ((await cRes.json()) || []).map(r => ({
        id: r.id, answerId: r.answer_id, school: r.school || '全国高校',
        questionTitle: r.question_title || `第 ${r.question_no || '?'} 问`,
        reason: r.reason, suggestedAnswer: r.suggested_answer, author: r.author_name || '在校同学',
        status: r.status || 'pending', createdAt: String(r.created_at || '').slice(0, 10), synced: true
      }));
    }
    if (aRes?.ok) {
      cloudAmbassadorsCache = ((await aRes.json()) || []).map(r => ({
        school: r.school_name, name: r.display_name, role: r.focus_area || '本校信息核验大使',
        verifiedCount: Number(r.verified_count) || 0, badge: '云端认证大使', synced: true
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
  const bound = typeof window !== 'undefined' && window.WCLiving?.getBoundEmailAccount ? window.WCLiving.getBoundEmailAccount() : null;
  if (bound && bound.email) {
    const verified = bound.verified === true || bound.mode === 'supabase';
    const isEdu = verified && /\.edu\.cn$/i.test(bound.email);
    const name = bound.nickname || bound.email.split('@')[0];
    if (verified) {
      return {
        mode: 'email', verified: true, name, email: bound.email, userId: bound.userId || '', isEdu,
        badge: isEdu ? '高校邮箱已验证' : '邮箱已验证',
        badgeHint: isCloudSyncEnabled()
          ? '已登录：核对准确、纠错与社区发帖均同步到云端，可跨设备查看。'
          : '已登录：记录暂存本机，开启云端同步后可跨设备查看。'
      };
    }
    return {
      mode: 'guest-email', verified: false, name, email: bound.email, isEdu: false,
      badge: '邮箱未验证',
      badgeHint: '邮箱尚未验证：个人记录仅保存在本机；完成邮箱验证码验证后可跨设备同步。'
    };
  }
  const localNick = readLSString('wc-v8-guest-nick', '');
  return {
    mode: 'guest', verified: false, name: localNick || '在校体验同学', email: '', isEdu: false,
    badge: '仅本机保存',
    badgeHint: '游客身份：提问历史与核对/纠错记录保存在本机浏览器；社区发帖与回复会同步到云端。登录并验证邮箱后可跨设备同步。'
  };
}
export function getVerificationInfo(row) {
  const key = answerKeyOf(row);
  const localVotes = readLS(KEY_MY_VOTES, {});
  if (isCloudSyncEnabled() && row?.id) {
    const c = cloudCountsByAnswerId.get(row.id);
    const cloudVote = cloudMyVoteByAnswerId.get(row.id) || 0;
    if (c || cloudVote) {
      const hasLocalVote = Object.prototype.hasOwnProperty.call(localVotes, key);
      const localVote = hasLocalVote ? localVotes[key] : cloudVote;
      const counts = applyVoteDelta(c || { up: 0, down: 0 }, cloudVote, localVote);
      return { key, up: counts.up, down: counts.down, myVote: localVote || cloudVote || 0, synced: localVote === cloudVote };
    }
    if (cloudSyncedOnce) {
      const localCur = readLS(KEY_VERIFS, {})[key];
      if (localCur && (localCur.up || localCur.down || localVotes[key])) {
        return { key, up: localCur.up || 0, down: localCur.down || 0, myVote: localVotes[key] || 0, synced: false };
      }
      return { key, up: 0, down: 0, myVote: localVotes[key] || 0, synced: true };
    }
  }
  const cur = readLS(KEY_VERIFS, {})[key] || { up: 0, down: 0 };
  return { key, up: cur.up || 0, down: cur.down || 0, myVote: localVotes[key] || 0, synced: false };
}
export function getMyVerificationCount() {
  const merged = { ...readLS(KEY_MY_VOTES, {}) };
  if (isCloudSyncEnabled()) cloudMyVoteByAnswerId.forEach((v, id) => { merged[id] = v; });
  return Object.values(merged).filter(v => v === 1).length;
}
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
export async function submitVerification(row, vote) {
  const v = vote === -1 ? -1 : 1;
  const key = answerKeyOf(row);
  const voterKey = getVoterKey();
  if (isCloudSyncEnabled() && row?.id && UUID_RE.test(row.id)) {
    const prev = cloudMyVoteByAnswerId.get(row.id) || 0;
    if (prev === v) return { changed: false, info: getVerificationInfo(row), message: '你已对这条条款提交过相同云端认证' };
    try {
      const res = await supaPost('answer_verifications?on_conflict=answer_id,voter_key', {
        answer_id: row.id, voter_key: voterKey, vote: v, cohort: getCurrentActor().name
      }, { prefer: 'resolution=merge-duplicates' });
      if (res.ok) {
        const next = applyVoteDelta(cloudCountsByAnswerId.get(row.id), prev, v);
        cloudCountsByAnswerId.set(row.id, next);
        cloudMyVoteByAnswerId.set(row.id, v);
        mirrorVerificationToLocal(key, v, next);
        const info = getVerificationInfo(row);
        bus.emit('verification:updated', { key, info });
        syncCloudExtraTables(true).catch(() => {});
        return { changed: true, info, message: v === 1 ? `已写入云端认证，当前共 ${info.up} 人确认准确` : '已写入云端存疑标记，欢迎提交纠错' };
      }
    } catch {}
  }
  const store = readLS(KEY_VERIFS, {});
  const myVotes = readLS(KEY_MY_VOTES, {});
  const prev = myVotes[key] || 0;
  if (prev === v) return { changed: false, info: getVerificationInfo(row), message: '你已对这条条款投过相同认证' };
  store[key] = applyVoteDelta(store[key], prev, v);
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
export function listCorrections() {
  return (isCloudSyncEnabled() && cloudSyncedOnce) ? cloudCorrectionsCache : readLS(KEY_CORRECTIONS, []);
}
export async function submitCorrection({ row, reason, suggestedAnswer }) {
  const cleanReason = maskSensitiveInput(String(reason || '').trim());
  const cleanSuggested = maskSensitiveInput(String(suggestedAnswer || '').trim());
  if (cleanReason.length < 4) throw new Error('请说明至少 4 个字的问题或过期原因');
  if (cleanSuggested.length < 4) throw new Error('请填写至少 4 个字的建议正确内容');
  const actor = getCurrentActor();
  if (isCloudSyncEnabled() && row?.id && UUID_RE.test(row.id)) {
    try {
      const res = await supaPost('corrections', {
        answer_id: row.id, school: row.school || '', question_no: row.question_no || null,
        question_title: row.title || '', author_name: actor.name, reason: cleanReason, suggested_answer: cleanSuggested
      });
      if (res.ok) {
        await syncCloudExtraTables(true);
        bus.emit('corrections:updated');
        return { synced: true };
      }
    } catch {}
  }
  const item = {
    id: 'corr-' + Date.now().toString(36), answerKey: answerKeyOf(row),
    school: row?.school || '高校条款', questionTitle: row?.title || '校园手册条目',
    reason: cleanReason, suggestedAnswer: cleanSuggested, author: actor.name,
    status: 'pending', createdAt: new Date().toISOString().slice(0, 10), synced: false
  };
  const rawLocal = readLS(KEY_CORRECTIONS, []);
  const local = Array.isArray(rawLocal) ? rawLocal : [];
  local.unshift(item);
  writeLS(KEY_CORRECTIONS, local);
  bus.emit('corrections:updated', item);
  return item;
}
export function reviewCorrection(id, nextStatus) {
  const local = readLS(KEY_CORRECTIONS, []);
  const hit = local.find(c => c.id === id);
  if (!hit) return false;
  hit.status = nextStatus;
  writeLS(KEY_CORRECTIONS, local);
  bus.emit('corrections:updated', hit);
  return true;
}
export function listAmbassadors() { return (isCloudSyncEnabled() && cloudSyncedOnce) ? cloudAmbassadorsCache : readLS(KEY_AMBASSADORS, []); }
export function getAmbassadorForSchool(schoolName) {
  return schoolName ? (listAmbassadors().find(a => a.school === schoolName) || null) : null;
}
export async function applySchoolAmbassador({ school, name, role }) {
  const cleanSchool = String(school || '').trim();
  const cleanName = String(name || '').trim();
  if (!cleanSchool) throw new Error('请选择要认领的学校');
  if (cleanName.length < 2) throw new Error('请填写至少 2 个字的称呼或届别昵称');
  if (!getCurrentActor().verified) throw new Error('请先在「我的」完成邮箱验证码验证；未验证邮箱不能认领学校大使');
  const focus = String(role || '本校信息维护大使').trim();
  await submitSchoolClaim({ school: cleanSchool, role: 'ambassador', note: `学校大使申请 · ${cleanName} · ${focus}` });
  bus.emit('ambassadors:updated');
  return { school: cleanSchool, name: cleanName, role: focus, pending: true };
}
export function getRealContributors() {
  const map = new Map();
  const touch = (name, school) => {
    const k = name || '在校共建者';
    if (!map.has(k)) map.set(k, { name: k, school: school || '共建高校', verifications: 0, corrections: 0, ambassador: false });
    return map.get(k);
  };
  const voteN = getMyVerificationCount();
  if (voteN > 0) {
    const me = getCurrentActor();
    touch(me.name, readLSString('wc-v8-school', '共建高校')).verifications += voteN;
  }
  listCorrections().forEach(c => { touch(c.author, c.school).corrections += 1; });
  listAmbassadors().forEach(a => {
    const row = touch(a.name, a.school);
    row.ambassador = true;
    row.verifications += Number(a.verifiedCount) || 0;
  });
  return Array.from(map.values())
    .map(x => ({ ...x, score: x.corrections * 5 + x.verifications * 2 }))
    .sort((a, b) => b.score - a.score);
}
export function recordQuestionHeat(category) {
  if (!category) return;
  const extra = readLS(KEY_HEAT, {});
  extra[category] = (extra[category] || 0) + 1;
  writeLS(KEY_HEAT, extra);
  bus.emit('heat:updated', extra);
}
export function getSessionHeatMap() { return readLS(KEY_HEAT, {}); }
function isQueryStatsCloudEnabled() { return isSupabaseFeatureEnabled('WC_ENABLE_QUERY_STATS', true); }
export function recordAnonymousQueryStat({ school = null, topicNo = null, refused = false } = {}) {
  const row = {
    created_at: new Date().toISOString(),
    school: school ? String(school).trim().slice(0, 40) : null,
    topic_no: Number.isFinite(Number(topicNo)) && Number(topicNo) > 0 ? Number(topicNo) : null,
    refused: Boolean(refused)
  };
  try {
    const prev = readRecentQueryStats();
    prev.push(row);
    writeLS(KEY_QUERY_STATS, prev.slice(-500));
  } catch {}
  if (!isQueryStatsCloudEnabled() || !getSupabaseUrl() || !getSupabaseAnonKey()) return;
  supaPost('query_stats', row, { prefer: 'return=minimal', keepalive: true }).catch(() => {});
}
export async function fetchLast7dQueryStats() {
  if (isQueryStatsCloudEnabled() && getSupabaseUrl() && getSupabaseAnonKey()) {
    try {
      const res = await supaPost('rpc/query_stats_last_7d', '{}');
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data === 'object') {
          return {
            source: 'cloud', cloudAvailable: true,
            totalQueries: Number(data.total_queries) || 0,
            distinctSchools: Number(data.distinct_schools) || 0,
            refusedQueries: Number(data.refused_queries) || 0
          };
        }
      }
    } catch {}
  }
  const local = readRecentQueryStats();
  return {
    source: 'local', cloudAvailable: false, totalQueries: local.length,
    distinctSchools: new Set(local.map(r => r.school).filter(Boolean)).size,
    refusedQueries: local.filter(r => r.refused).length
  };
}
