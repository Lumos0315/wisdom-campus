import { maskSensitiveInput } from './text-signals.js';
import { readLS, writeLS } from './format-utils.js';
import { getSupabaseAnonKey, getSupabaseHeaders, getSupabaseUrl, isSupabaseFeatureEnabled } from './supabase-config.js';
import { getVoterKey } from './supabase-extra.js';
const FORUM_POSTS_KEY = 'wc-v8-forum-posts';
const PLAZA_POSTS_KEY = 'wc-v8-plaza-posts';
const MY_POSTS_KEY = 'wc-v8-my-posts';
const REPORTS_KEY = 'wc-v8-community-reports';
const RECENT_TTL = 10 * 60 * 1000;
const LIST_CACHE_TTL = 10 * 60 * 1000;
const UUID_RE = /^[0-9a-f-]{36}$/i;
const maskSafe = (s) => (typeof window !== 'undefined' && window.WCCore?.maskPII) ? window.WCCore.maskPII(s) : maskSensitiveInput(s);
const recentCreated = [];
const lastGoodRows = new Map();
function rememberCreated(row) {
  if (!row?.id) return;
  recentCreated.push({ row, at: Date.now() });
  while (recentCreated.length > 30) recentCreated.shift();
}
function relevantToChannel(row, ch) {
  const rowChannel = row?.channel || 'forum';
  return ch === 'plaza' ? (rowChannel === 'plaza' || (rowChannel === 'forum' && row?.post_type === 'help')) : rowChannel === 'forum';
}
function mergeRecent(rows, ch) {
  const now = Date.now();
  const list = Array.isArray(rows) ? rows.slice() : [];
  const ids = new Set(list.map(r => String(r?.id ?? '')));
  for (const x of recentCreated) {
    if (now - x.at >= RECENT_TTL || !relevantToChannel(x.row, ch)) continue;
    const id = String(x.row?.id ?? '');
    if (id && !ids.has(id)) { list.unshift(x.row); ids.add(id); }
  }
  return list;
}
function rememberMyPost(id) {
  if (!id) return;
  const list = readLS(MY_POSTS_KEY, []);
  writeLS(MY_POSTS_KEY, [String(id), ...(Array.isArray(list) ? list : []).filter(x => String(x) !== String(id))].slice(0, 100));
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
  for (let i = recentCreated.length - 1; i >= 0; i -= 1) { if (String(recentCreated[i]?.row?.id) === String(id)) recentCreated.splice(i, 1); }
  lastGoodRows.clear();
}
async function supaRequest(path, { method = 'GET', body, prefer, timeoutMs = 16000 } = {}) {
  const headers = getSupabaseHeaders();
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (prefer) headers.Prefer = prefer;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(`${getSupabaseUrl()}/rest/v1/${path}`, {
      method, headers, cache: 'no-store', signal: controller.signal,
      ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {})
    });
  } finally { clearTimeout(timer); }
}
export function isCommunityCloudConfigured() { return isSupabaseFeatureEnabled('WC_ENABLE_COMMUNITY_CLOUD', true) && Boolean(getSupabaseUrl() && getSupabaseAnonKey()); }
const lsKeyFor = (channel) => (channel === 'plaza' ? PLAZA_POSTS_KEY : FORUM_POSTS_KEY);
export function normalizeTextNewlines(s) { return String(s || '').replace(/\\r\\n/g, '\n').replace(/\\n/g, '\n').replace(/\r\n/g, '\n').trim(); }
export function normalizePost(raw, channel = 'forum') {
  const replies = Array.isArray(raw?.replies) ? raw.replies.map(rep => ({ ...rep, body: normalizeTextNewlines(rep?.body) })) : [];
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
    verified: Math.max(0, Number(raw?.verified_count ?? raw?.verified ?? 0) || 0),
    likes: Math.max(0, Number(raw?.likes ?? 0) || 0),
    replyCount: Math.max(0, Number(raw?.reply_count ?? raw?.replyCount ?? replies.length) || 0),
    replies,
    ownerKey: String(raw?.owner_key || raw?.ownerKey || '').trim(),
    date: dateStr,
    synced: Boolean(raw?.synced)
  };
}
function readLocalChannelItems(ch) {
  const localForum = readLS(FORUM_POSTS_KEY, []);
  const forumArr = Array.isArray(localForum) ? localForum : [];
  if (ch !== 'plaza') return forumArr.map(p => normalizePost({ ...p, synced: false }, 'forum'));
  const localPlaza = readLS(PLAZA_POSTS_KEY, []);
  const ownPlaza = (Array.isArray(localPlaza) ? localPlaza : []).map(p => normalizePost({ ...p, synced: false }, 'plaza'));
  const helpFromForum = forumArr
    .filter(p => (p.postType || p.post_type || p.kind) === 'help')
    .map(p => normalizePost({ ...p, channel: 'forum', post_type: 'help', synced: false }, 'forum'));
  const seen = new Set();
  return [...ownPlaza, ...helpFromForum].filter(item => !seen.has(item.id) && seen.add(item.id));
}
function mergeCloudWithLocal(rows, ch, localItems) {
  const cloudItems = mergeRecent(rows, ch).map(r => normalizePost({ ...r, synced: true }, r?.channel || ch));
  const cloudIds = new Set(cloudItems.map(x => x.id));
  return [...localItems.filter(x => !cloudIds.has(x.id)), ...cloudItems];
}
function mutateLocalPost(channel, postId, updater) {
  for (const key of [lsKeyFor(channel), FORUM_POSTS_KEY, PLAZA_POSTS_KEY]) {
    const list = readLS(key, []);
    if (!Array.isArray(list)) continue;
    const hit = list.find(x => String(x.id) === String(postId));
    if (hit) { updater(hit); writeLS(key, list); return true; }
  }
  return false;
}
export async function listCommunityPosts(channel = 'forum') {
  const ch = channel === 'plaza' ? 'plaza' : 'forum';
  const localItems = readLocalChannelItems(ch);
  if (isCommunityCloudConfigured()) {
    const filterQs = ch === 'plaza' ? 'or=(channel.eq.plaza,and(channel.eq.forum,post_type.eq.help))' : `channel=eq.${encodeURIComponent(ch)}`;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const res = await supaRequest(`community_posts_public?${filterQs}&order=created_at.desc&limit=100`);
        if (res.ok) {
          const rows = await res.json();
          const cleanRows = Array.isArray(rows) ? rows : [];
          lastGoodRows.set(ch, { rows: cleanRows, at: Date.now() });
          return { mode: 'cloud', items: mergeCloudWithLocal(cleanRows, ch, localItems) };
        }
      } catch {}
      if (attempt === 0) await new Promise(r => setTimeout(r, 700));
    }
    const cached = lastGoodRows.get(ch);
    if (cached && Date.now() - cached.at < LIST_CACHE_TTL) {
      const items = mergeCloudWithLocal(cached.rows, ch, localItems);
      if (items.length) return { mode: 'cloud', stale: true, items };
    }
  }
  const mergedLocal = readLocalChannelItems(ch);
  return { mode: 'local', items: mergedLocal.length ? mergedLocal : localItems };
}
export async function createCommunityPost(channel, payload) {
  const ch = channel === 'plaza' ? 'plaza' : 'forum';
  const safeTitle = maskSafe(String(payload?.title || '').trim());
  const safeBody = maskSafe(String(payload?.body || '').trim());
  const school = String(payload?.school || '').trim() || '全国高校通用';
  const postType = String(payload?.postType || payload?.kind || (ch === 'plaza' ? 'chitchat' : 'guide'));
  const author = String(payload?.author || '匿名同学').trim() || '匿名同学';
  const authorBadge = String(payload?.authorBadge || '').trim();
  const sourceNote = maskSafe(String(payload?.sourceNote || '').trim());
  if (isCommunityCloudConfigured()) {
    try {
      const newId = (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16); });
      const bodyObj = {
        id: newId, channel: ch, post_type: postType, school, title: safeTitle, body: safeBody,
        author_name: author, source_note: sourceNote, year_label: String(new Date().getFullYear()),
        is_demo: false, owner_key: getVoterKey(), ...(authorBadge ? { author_badge: authorBadge } : {})
      };
      let res = await supaRequest('community_posts', { method: 'POST', body: bodyObj, prefer: 'return=minimal', timeoutMs: 15000 });
      if (!res.ok && res.status === 400) {
        const errText = await res.text().catch(() => '');
        if (/author_badge|owner_key|column/i.test(errText)) {
          delete bodyObj.author_badge;
          delete bodyObj.owner_key;
          res = await supaRequest('community_posts', { method: 'POST', body: bodyObj, prefer: 'return=minimal', timeoutMs: 15000 });
        }
      }
      if (res.ok) {
        const created = { ...bodyObj, author_name: author, author_badge: authorBadge, verified_count: 0, likes: 0, reply_count: 0, replies: [], created_at: new Date().toISOString() };
        rememberCreated(created);
        rememberMyPost(created.id);
        return { mode: 'cloud', item: normalizePost({ ...created, synced: true }, ch) };
      }
    } catch {}
  }
  const key = lsKeyFor(ch);
  const rawList = readLS(key, []);
  const list = Array.isArray(rawList) ? rawList : [];
  const row = {
    id: `${ch === 'plaza' ? 'pl' : 'fp'}-${Date.now().toString(36)}`,
    channel: ch, postType, kind: postType, school, title: safeTitle, body: safeBody,
    author, authorBadge, sourceNote, yearLabel: String(new Date().getFullYear()),
    isDemo: false, verified: 0, likes: 0, replyCount: 0, replies: [],
    date: new Date().toISOString().slice(0, 10), synced: false
  };
  list.unshift(row);
  if (!writeLS(key, list)) {
    return { mode: 'failed', error: '浏览器存储不可用，请检查隐私模式或存储权限后重试' };
  }
  rememberMyPost(row.id);
  return { mode: 'local', item: normalizePost(row, ch) };
}
export async function deleteCommunityPost(channel, postId) {
  const ch = channel === 'plaza' ? 'plaza' : 'forum';
  const id = String(postId || '');
  if (!id) return { mode: 'local', ok: false, error: '缺少帖子编号' };
  if (isCommunityCloudConfigured() && UUID_RE.test(id)) {
    try {
      const res = await supaRequest('rpc/delete_own_post', { method: 'POST', body: { p_id: id, p_owner_key: getVoterKey() } });
      if (res.ok) {
        if ((await res.json().catch(() => false)) === true) { removeLocalPost(id); return { mode: 'cloud', ok: true }; }
        return { mode: 'cloud', ok: false, error: '只能删除本机发布的云端帖子' };
      }
    } catch {}
  }
  const existedLocally = readLocalChannelItems(ch).some(x => String(x.id) === id)
    || [FORUM_POSTS_KEY, PLAZA_POSTS_KEY].some(k => (readLS(k, []) || []).some(x => String(x?.id) === id));
  removeLocalPost(id);
  return existedLocally ? { mode: 'local', ok: true } : { mode: 'local', ok: false, error: '删除失败：仅支持删除本机发布或本人发布的帖子' };
}
export async function reportCommunityPost({ post, reason = '其他', detail = '' } = {}) {
  const rawId = String(post?.id || '');
  const row = {
    post_id: UUID_RE.test(rawId) ? rawId : null,
    post_title: String(post?.title || '').slice(0, 120),
    post_school: String(post?.school || '').slice(0, 60),
    reason: String(reason || '其他').trim().slice(0, 40) || '其他',
    detail: maskSafe(String(detail || '').trim()).slice(0, 500),
    reporter_key: getVoterKey()
  };
  if (isCommunityCloudConfigured()) {
    try {
      const res = await supaRequest('community_reports', { method: 'POST', body: row, prefer: 'return=minimal' });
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
  if (isCommunityCloudConfigured() && UUID_RE.test(String(postId))) {
    try {
      const res = await supaRequest('rpc/bump_community_counter', { method: 'POST', body: { p_post_id: postId, p_field: field } });
      if (res.ok) return { mode: 'cloud', ok: true };
    } catch {}
  }
  const ok = mutateLocalPost(ch, postId, (hit) => {
    if (field === 'verified') hit.verified = Number(hit.verified || 0) + 1;
    else if (field === 'likes') hit.likes = Number(hit.likes || 0) + 1;
  });
  return { mode: 'local', ok };
}
export async function replyCommunityPost(channel, postId, { author = '匿名同学', body = '' } = {}) {
  const cleanBody = String(body || '').trim();
  if (cleanBody.length < 4) throw new Error('回复内容至少需要 4 个字');
  const safeBody = maskSafe(cleanBody);
  const cleanAuthor = String(author || '匿名同学').trim().slice(0, 24) || '匿名同学';
  if (isCommunityCloudConfigured() && UUID_RE.test(String(postId))) {
    try {
      const res = await supaRequest('rpc/add_community_reply', { method: 'POST', body: { p_post_id: postId, p_author: cleanAuthor, p_body: safeBody } });
      if (res.ok) return { mode: 'cloud', ok: true };
    } catch {}
  }
  const ok = mutateLocalPost(channel, postId, (hit) => {
    hit.replies = Array.isArray(hit.replies) ? hit.replies : [];
    hit.replies.push({ id: 'rep-' + Date.now().toString(36), author: cleanAuthor, body: safeBody, date: new Date().toISOString().slice(0, 16).replace('T', ' ') });
    hit.replyCount = hit.replies.length;
    hit.reply_count = hit.replies.length;
  });
  return { mode: 'local', ok };
}
export function mergeCommunityFeeds(forumItems = [], plazaItems = []) {
  const merged = new Map();
  const push = (it, ch) => {
    const key = String(it?.id ?? '');
    if (!key || merged.has(key)) return;
    const normKind = (it.postType === 'help' || it.kind === 'help')
      ? 'help'
      : (['trade', 'team', 'chitchat'].includes(it.kind) ? it.kind : 'guide');
    merged.set(key, { ...it, _kind: normKind, _channel: ch });
  };
  (forumItems || []).forEach(it => push(it, 'forum'));
  (plazaItems || []).forEach(it => push(it, 'plaza'));
  return Array.from(merged.values()).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
}
export function filterCommunityFeed(items = [], { activeScope = '', activeKind = 'all' } = {}) {
  const scoped = activeScope ? (items || []).filter(p => p.school === activeScope || p.school === '全国高校通用') : (items || []);
  if (!activeKind || activeKind === 'all') return scoped;
  return scoped.filter(p => p._kind === activeKind || (activeKind === 'trade' && p._kind === 'chitchat'));
}
