/* ==========================================================================
   WisdomCampus v9.3 · 社区双轨存储引擎（发帖乐观更新 + 超时降级 + 缓存兜底）
   - 云端可用时直连 Supabase public.community_posts；
   - 发帖成功后把新帖记入「刚刚发布」缓存，列表刷新失败也不会消失；
   - 所有请求带超时，网络卡住时最多等 12–15 秒即降级到本机，不会无限禁用按钮；
   - 云端不可用时诚实降级到 localStorage，并明确提示「仅本机可见」。
   ========================================================================== */

import { getVoterKey } from './supabase-extra.js';

const FORUM_POSTS_KEY = 'wc-v8-forum-posts';
const PLAZA_POSTS_KEY = 'wc-v8-plaza-posts';
const MY_POSTS_KEY = 'wc-v8-my-posts';
const REPORTS_KEY = 'wc-v8-community-reports';
const RECENT_TTL = 10 * 60 * 1000;
const LIST_CACHE_TTL = 10 * 60 * 1000;

const SUPABASE_URL = () => String(window.WC_SUPABASE_URL || 'https://lwlbhfjfivczrhfmgwnw.supabase.co').replace(/\/+$/, '');
const SUPABASE_KEY = () => String(window.WC_SUPABASE_ANON_KEY || '');

// 刚刚创建成功的云端帖子：即使随后的列表请求失败/被缓存，也先展示出来
const recentCreated = [];
const lastGoodRows = new Map();

function rememberCreated(row) {
  if (!row || !row.id) return;
  recentCreated.push({ row, at: Date.now() });
  while (recentCreated.length > 30) recentCreated.shift();
}

function relevantToChannel(row, ch) {
  const rowChannel = row?.channel || 'forum';
  if (ch === 'plaza') return rowChannel === 'plaza' || (rowChannel === 'forum' && row?.post_type === 'help');
  return rowChannel === 'forum';
}

function recentRows(ch) {
  const now = Date.now();
  return recentCreated
    .filter(x => now - x.at < RECENT_TTL && relevantToChannel(x.row, ch))
    .map(x => x.row);
}

function mergeRecent(rows, ch) {
  const list = Array.isArray(rows) ? rows.slice() : [];
  const ids = new Set(list.map(r => String(r?.id ?? '')));
  for (const r of recentRows(ch)) {
    const id = String(r?.id ?? '');
    if (id && !ids.has(id)) {
      list.unshift(r);
      ids.add(id);
    }
  }
  return list;
}

function readLS(key, fb) {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || 'null');
    return raw == null ? fb : raw;
  } catch {
    return fb;
  }
}

/* 记录本机发布过的帖子 ID：用于展示「删除」入口（云端表通过 owner_key 校验归属） */
function rememberMyPost(id) {
  if (!id) return;
  const list = readLS(MY_POSTS_KEY, []);
  const next = [String(id), ...(Array.isArray(list) ? list : []).filter(x => String(x) !== String(id))].slice(0, 100);
  writeLS(MY_POSTS_KEY, next);
}

export function isMyCommunityPost(id) {
  if (!id) return false;
  const list = readLS(MY_POSTS_KEY, []);
  return Array.isArray(list) && list.some(x => String(x) === String(id));
}

function removeLocalPost(id) {
  for (const key of [FORUM_POSTS_KEY, PLAZA_POSTS_KEY]) {
    const list = readLS(key, []);
    if (!Array.isArray(list)) continue;
    const next = list.filter(x => String(x?.id) !== String(id));
    if (next.length !== list.length) writeLS(key, next);
  }
  const mine = readLS(MY_POSTS_KEY, []);
  if (Array.isArray(mine)) writeLS(MY_POSTS_KEY, mine.filter(x => String(x) !== String(id)));
  for (let i = recentCreated.length - 1; i >= 0; i -= 1) {
    if (String(recentCreated[i]?.row?.id) === String(id)) recentCreated.splice(i, 1);
  }
  lastGoodRows.clear();
}

function writeLS(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
    return true;
  } catch {
    return false;
  }
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function isCommunityCloudConfigured() {
  return typeof window !== 'undefined' && window.WC_ENABLE_COMMUNITY_CLOUD === true && Boolean(SUPABASE_URL() && SUPABASE_KEY());
}

function lsKeyFor(channel) {
  return channel === 'plaza' ? PLAZA_POSTS_KEY : FORUM_POSTS_KEY;
}

export function normalizeTextNewlines(s) {
  return String(s || '').replace(/\\r\\n/g, '\n').replace(/\\n/g, '\n').replace(/\r\n/g, '\n').trim();
}

function normalizePost(raw, channel) {
  const replies = Array.isArray(raw?.replies)
    ? raw.replies.map(rep => ({ ...rep, body: normalizeTextNewlines(rep?.body) }))
    : [];
  const postType = raw?.post_type || raw?.kind || (channel === 'plaza' ? 'chitchat' : 'guide');
  const created = raw?.created_at || raw?.date || new Date().toISOString().slice(0, 10);
  const dateStr = /^\d{4}-\d{2}-\d{2}/.test(String(created)) ? String(created).slice(0, 10) : String(created);
  return {
    id: String(raw?.id || `local-${Date.now().toString(36)}`),
    channel: raw?.channel || channel,
    postType,
    kind: postType,
    school: String(raw?.school || '全国高校通用').trim() || '全国高校通用',
    title: String(raw?.title || '').trim(),
    body: normalizeTextNewlines(raw?.body),
    author: String(raw?.author_name || raw?.author || '匿名同学').trim() || '匿名同学',
    authorBadge: String(raw?.author_badge || raw?.authorBadge || '').trim(),
    sourceNote: String(raw?.source_note || raw?.sourceNote || '').trim(),
    yearLabel: String(raw?.year_label || raw?.yearLabel || dateStr.slice(0, 4) || new Date().getFullYear()),
    isDemo: Boolean(raw?.is_demo || raw?.isDemo),
    verified: Number(raw?.verified_count ?? raw?.verified ?? 0),
    likes: Number(raw?.likes ?? 0),
    replyCount: Number(raw?.reply_count ?? raw?.replyCount ?? replies.length),
    replies,
    ownerKey: String(raw?.owner_key || raw?.ownerKey || '').trim(),
    date: dateStr,
    synced: Boolean(raw?.synced)
  };
}

function readLocalChannelItems(ch) {
  const localForum = readLS(FORUM_POSTS_KEY, []);
  const localPlaza = readLS(PLAZA_POSTS_KEY, []);
  if (ch === 'plaza') {
    const helpFromForum = (Array.isArray(localForum) ? localForum : [])
      .filter(p => (p.postType || p.post_type || p.kind) === 'help')
      .map(p => normalizePost({ ...p, channel: 'forum', post_type: 'help', synced: false }, 'forum'));
    const ownPlaza = (Array.isArray(localPlaza) ? localPlaza : [])
      .map(p => normalizePost({ ...p, synced: false }, 'plaza'));
    const seen = new Set();
    const merged = [];
    for (const item of [...ownPlaza, ...helpFromForum]) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      merged.push(item);
    }
    return merged;
  }
  return (Array.isArray(localForum) ? localForum : [])
    .map(p => normalizePost({ ...p, synced: false }, 'forum'));
}

export async function listCommunityPosts(channel = 'forum') {
  const ch = channel === 'plaza' ? 'plaza' : 'forum';
  const localItems = readLocalChannelItems(ch);
  if (isCommunityCloudConfigured()) {
    try {
      const base = SUPABASE_URL();
      const key = SUPABASE_KEY();
      const filterQs = ch === 'plaza'
        ? 'or=(channel.eq.plaza,and(channel.eq.forum,post_type.eq.help))'
        : `channel=eq.${encodeURIComponent(ch)}`;
      // 列表读取脱敏视图（不含 owner_key 设备标识）
      const url = `${base}/rest/v1/community_posts_public?${filterQs}&order=created_at.desc&limit=100`;
      const res = await fetchWithTimeout(url, {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
        cache: 'no-store'
      }, 12000);
      if (res.ok) {
        const rows = await res.json();
        const cleanRows = Array.isArray(rows) ? rows : [];
        lastGoodRows.set(ch, { rows: cleanRows, at: Date.now() });
        const merged = mergeRecent(cleanRows, ch);
        const cloudItems = merged.map(r => normalizePost({ ...r, synced: true }, r?.channel || ch));
        const cloudIds = new Set(cloudItems.map(x => x.id));
        const pendingLocal = localItems.filter(x => !cloudIds.has(x.id));
        return {
          mode: 'cloud',
          items: [...pendingLocal, ...cloudItems]
        };
      }
    } catch {}

    // 列表请求失败时：优先用最近一次成功的云端列表 + 刚刚发布的帖子，避免整页退回「还没有人发帖」
    const cached = lastGoodRows.get(ch);
    if (cached && Date.now() - cached.at < LIST_CACHE_TTL) {
      const merged = mergeRecent(cached.rows, ch);
      if (merged.length) {
        const cloudItems = merged.map(r => normalizePost({ ...r, synced: true }, r?.channel || ch));
        const cloudIds = new Set(cloudItems.map(x => x.id));
        const pendingLocal = localItems.filter(x => !cloudIds.has(x.id));
        return {
          mode: 'cloud',
          stale: true,
          items: [...pendingLocal, ...cloudItems]
        };
      }
    }
  }

  const mergedLocal = readLocalChannelItems(ch);
  return { mode: 'local', items: mergedLocal.length ? mergedLocal : localItems };
}

export async function createCommunityPost(channel, payload) {
  const ch = channel === 'plaza' ? 'plaza' : 'forum';
  const title = String(payload?.title || '').trim();
  const body = String(payload?.body || '').trim();
  const school = String(payload?.school || '').trim() || '全国高校通用';
  const postType = String(payload?.postType || payload?.kind || (ch === 'plaza' ? 'chitchat' : 'guide'));
  const author = String(payload?.author || '匿名同学').trim() || '匿名同学';
  const authorBadge = String(payload?.authorBadge || '').trim();
  const sourceNote = String(payload?.sourceNote || '').trim();
  const safeBody = window.WCCore?.maskPII ? window.WCCore.maskPII(body) : body;
  const safeTitle = window.WCCore?.maskPII ? window.WCCore.maskPII(title) : title;

  if (isCommunityCloudConfigured()) {
    try {
      const base = SUPABASE_URL();
      const key = SUPABASE_KEY();
      // 原表已收回匿名 SELECT，插入改用 return=minimal + 客户端生成 UUID，避免回读整行失败
      const newId = (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
            const r = Math.random() * 16 | 0;
            return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
          });
      const payload = {
        id: newId,
        channel: ch,
        post_type: postType,
        school,
        title: safeTitle,
        body: safeBody,
        author_name: author,
        source_note: sourceNote,
        year_label: String(new Date().getFullYear()),
        is_demo: false,
        owner_key: getVoterKey()
      };
      if (authorBadge) payload.author_badge = authorBadge;
      const opts = {
        method: 'POST',
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal'
        },
        cache: 'no-store',
        body: JSON.stringify(payload)
      };
      let res = await fetchWithTimeout(`${base}/rest/v1/community_posts`, opts, 15000);
      if (!res.ok && res.status === 400) {
        // 身份/归属字段迁移尚未执行时，自动退回不带扩展字段的请求，保证发帖不被阻断
        let errText = '';
        try { errText = await res.text(); } catch {}
        if (/author_badge|owner_key|column/i.test(errText)) {
          delete payload.author_badge;
          delete payload.owner_key;
          res = await fetchWithTimeout(`${base}/rest/v1/community_posts`, { ...opts, body: JSON.stringify(payload) }, 15000);
        }
      }
      if (res.ok) {
        const created = {
          ...payload,
          author_name: author,
          author_badge: authorBadge,
          verified_count: 0,
          likes: 0,
          reply_count: 0,
          replies: [],
          created_at: new Date().toISOString()
        };
        rememberCreated(created);
        rememberMyPost(created.id);
        return { mode: 'cloud', item: normalizePost({ ...created, synced: true }, ch) };
      }
    } catch {}
  }

  const key = lsKeyFor(ch);
  const list = readLS(key, []);
  const row = {
    id: `${ch === 'plaza' ? 'pl' : 'fp'}-${Date.now().toString(36)}`,
    channel: ch,
    postType,
    kind: postType,
    school,
    title: safeTitle,
    body: safeBody,
    author,
    authorBadge,
    sourceNote,
    yearLabel: String(new Date().getFullYear()),
    isDemo: false,
    verified: 0,
    likes: 0,
    replyCount: 0,
    replies: [],
    date: new Date().toISOString().slice(0, 10),
    synced: false
  };
  list.unshift(row);
  const saved = writeLS(key, Array.isArray(list) ? list : [row]);
  if (!saved) {
    return { mode: 'failed', error: '浏览器存储不可用，请检查隐私模式或存储权限后重试' };
  }
  rememberMyPost(row.id);
  return { mode: 'local', item: normalizePost(row, ch) };
}

/* 删除帖子：云端仅允许删除本机发布（owner_key 校验）；本机帖子直接移除 */
export async function deleteCommunityPost(channel, postId) {
  const ch = channel === 'plaza' ? 'plaza' : 'forum';
  const id = String(postId || '');
  if (!id) return { mode: 'local', ok: false, error: '缺少帖子编号' };

  if (isCommunityCloudConfigured() && /^[0-9a-f-]{36}$/i.test(id)) {
    try {
      const base = SUPABASE_URL();
      const key = SUPABASE_KEY();
      const res = await fetchWithTimeout(`${base}/rest/v1/rpc/delete_own_post`, {
        method: 'POST',
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json'
        },
        cache: 'no-store',
        body: JSON.stringify({ p_id: id, p_owner_key: getVoterKey() })
      }, 12000);
      if (res.ok) {
        const ok = await res.json().catch(() => false);
        if (ok === true) {
          removeLocalPost(id);
          return { mode: 'cloud', ok: true };
        }
        return { mode: 'cloud', ok: false, error: '只能删除本机发布的云端帖子' };
      }
    } catch {}
  }

  const existedLocally = readLocalChannelItems(ch).some(x => String(x.id) === id)
    || [FORUM_POSTS_KEY, PLAZA_POSTS_KEY].some(k => (readLS(k, []) || []).some(x => String(x?.id) === id));
  removeLocalPost(id);
  return existedLocally
    ? { mode: 'local', ok: true }
    : { mode: 'local', ok: false, error: '删除失败：仅支持删除本机发布或本人发布的帖子' };
}

/* 举报帖子：云端写入 community_reports；未配置/失败时落本机待核查队列 */
export async function reportCommunityPost({ post, reason = '其他', detail = '' } = {}) {
  const cleanReason = String(reason || '其他').trim().slice(0, 40) || '其他';
  const cleanDetail = String(detail || '').trim().slice(0, 500);
  const rawId = String(post?.id || '');
  const row = {
    post_id: /^[0-9a-f-]{36}$/i.test(rawId) ? rawId : null,
    post_title: String(post?.title || '').slice(0, 120),
    post_school: String(post?.school || '').slice(0, 60),
    reason: cleanReason,
    detail: cleanDetail,
    reporter_key: getVoterKey()
  };

  if (isCommunityCloudConfigured()) {
    try {
      const base = SUPABASE_URL();
      const key = SUPABASE_KEY();
      const res = await fetchWithTimeout(`${base}/rest/v1/community_reports`, {
        method: 'POST',
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal'
        },
        cache: 'no-store',
        body: JSON.stringify(row)
      }, 12000);
      if (res.ok) return { mode: 'cloud', ok: true };
    } catch {}
  }

  const list = readLS(REPORTS_KEY, []);
  const next = Array.isArray(list) ? list : [];
  next.unshift({ ...row, id: 'report-' + Date.now().toString(36), created_at: new Date().toISOString() });
  writeLS(REPORTS_KEY, next.slice(0, 100));
  return { mode: 'local', ok: true };
}

export async function bumpCommunityCounter(channel, postId, field = 'likes') {
  const ch = channel === 'plaza' ? 'plaza' : 'forum';
  if (isCommunityCloudConfigured() && /^[0-9a-f-]{36}$/i.test(String(postId))) {
    try {
      const base = SUPABASE_URL();
      const key = SUPABASE_KEY();
      const res = await fetchWithTimeout(`${base}/rest/v1/rpc/bump_community_counter`, {
        method: 'POST',
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json'
        },
        cache: 'no-store',
        body: JSON.stringify({ p_post_id: postId, p_field: field })
      }, 12000);
      if (res.ok) return { mode: 'cloud', ok: true };
    } catch {}
  }

  for (const key of [lsKeyFor(ch), FORUM_POSTS_KEY, PLAZA_POSTS_KEY]) {
    const list = readLS(key, []);
    if (!Array.isArray(list)) continue;
    const hit = list.find(x => String(x.id) === String(postId));
    if (hit) {
      if (field === 'verified') hit.verified = Number(hit.verified || 0) + 1;
      else if (field === 'likes') hit.likes = Number(hit.likes || 0) + 1;
      writeLS(key, list);
      return { mode: 'local', ok: true };
    }
  }
  return { mode: 'local', ok: false };
}

export async function replyCommunityPost(channel, postId, { author = '匿名同学', body = '' } = {}) {
  const cleanBody = String(body || '').trim();
  if (cleanBody.length < 4) throw new Error('回复内容至少需要 4 个字');
  const safeBody = window.WCCore?.maskPII ? window.WCCore.maskPII(cleanBody) : cleanBody;
  const cleanAuthor = String(author || '匿名同学').trim().slice(0, 24) || '匿名同学';

  if (isCommunityCloudConfigured() && /^[0-9a-f-]{36}$/i.test(String(postId))) {
    try {
      const base = SUPABASE_URL();
      const key = SUPABASE_KEY();
      const res = await fetchWithTimeout(`${base}/rest/v1/rpc/add_community_reply`, {
        method: 'POST',
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json'
        },
        cache: 'no-store',
        body: JSON.stringify({
          p_post_id: postId,
          p_author: cleanAuthor,
          p_body: safeBody
        })
      }, 12000);
      if (res.ok) return { mode: 'cloud', ok: true };
    } catch {}
  }

  for (const key of [lsKeyFor(channel), FORUM_POSTS_KEY, PLAZA_POSTS_KEY]) {
    const list = readLS(key, []);
    if (!Array.isArray(list)) continue;
    const hit = list.find(x => String(x.id) === String(postId));
    if (hit) {
      hit.replies = Array.isArray(hit.replies) ? hit.replies : [];
      hit.replies.push({
        id: 'rep-' + Date.now().toString(36),
        author: cleanAuthor,
        body: safeBody,
        date: new Date().toISOString().slice(0, 16).replace('T', ' ')
      });
      hit.replyCount = hit.replies.length;
      hit.reply_count = hit.replies.length;
      writeLS(key, list);
      return { mode: 'local', ok: true };
    }
  }
  return { mode: 'local', ok: false };
}
