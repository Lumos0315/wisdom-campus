import { readLS, removeLS, writeLS } from './format-utils.js';
import { getSupabaseAnonKey, getSupabaseUrl } from './supabase-config.js';
const SESSION_KEY = 'wc-auth-session-v1';
const EMAIL_ACCOUNT_KEY = 'wc-email-account-v7';
export function getAuthSession() {
  const raw = readLS(SESSION_KEY, null);
  return raw && typeof raw === 'object' && !Array.isArray(raw) && raw.access_token ? raw : null;
}
export function clearAuthSession() {
  removeLS(SESSION_KEY);
  removeLS(EMAIL_ACCOUNT_KEY);
}
export function getVerifiedEmail() {
  const acc = readLS(EMAIL_ACCOUNT_KEY, null);
  return acc && typeof acc === 'object' && !Array.isArray(acc) && acc.verified === true ? String(acc.email || '') : '';
}
export function isSuperAdminEmail() { return false; }
let refreshInflight = null;
export async function refreshAuthSession() {
  if (refreshInflight) return refreshInflight;
  const session = getAuthSession();
  const base = getSupabaseUrl();
  const key = getSupabaseAnonKey();
  if (!session?.refresh_token || !base || !key) return null;
  refreshInflight = (async () => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    try {
      const res = await fetch(`${base}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: { apikey: key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: session.refresh_token }),
        signal: ctrl.signal
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (!data?.access_token) return null;
      const next = {
        access_token: data.access_token,
        refresh_token: data.refresh_token || session.refresh_token,
        expires_at: data.expires_at || Math.floor(Date.now() / 1000) + 3600,
        user: data.user || session.user || null
      };
      writeLS(SESSION_KEY, next);
      return next;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      refreshInflight = null;
    }
  })();
  return refreshInflight;
}
async function ensureFreshSession() {
  const session = getAuthSession();
  if (!session?.access_token) throw new Error('请先完成邮箱验证');
  const nowSec = Math.floor(Date.now() / 1000);
  if (session.expires_at && Number(session.expires_at) - nowSec < 60 && session.refresh_token) { const refreshed = await refreshAuthSession(); if (refreshed?.access_token) return refreshed; }
  return session;
}
function buildAuthHeaders(session) {
  const key = getSupabaseAnonKey();
  if (!session?.access_token || !key) throw new Error('请先完成邮箱验证');
  return {
    apikey: key,
    Authorization: `Bearer ${session.access_token}`,
    'Content-Type': 'application/json'
  };
}
async function request(path, options = {}, retried = false) {
  const base = getSupabaseUrl();
  if (!base) throw new Error('Supabase 未配置');
  const session = await ensureFreshSession();
  const ctrl = options.signal ? null : new AbortController();
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 15000) : null;
  let res;
  try {
    res = await fetch(`${base}${path}`, {
      ...options,
      signal: options.signal || ctrl.signal,
      headers: { ...buildAuthHeaders(session), ...(options.headers || {}) }
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
  if (res.status === 401 && !retried && session.refresh_token) {
    const refreshed = await refreshAuthSession();
    if (refreshed?.access_token) { return request(path, options, true); }
    const err = new Error('登录状态已过期，请重新验证邮箱');
    err.status = 401;
    throw err;
  }
  if (!res.ok) {
    let payload = null;
    try { payload = await res.json(); } catch {}
    const msg = payload?.message || payload?.error_description || payload?.error || `请求失败（${res.status}）`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  if (res.status === 204) return null;
  return res.json();
}
export async function fetchMyRoles() {
  const session = getAuthSession();
  if (!session?.access_token) return [];
  try {
    const uid = session.user?.id || '';
    const email = (session.user?.email || getVerifiedEmail() || '').toLowerCase();
    const filter = uid && email
      ? `or=(user_id.eq.${encodeURIComponent(uid)},email.ilike.${encodeURIComponent(email)})`
      : (email ? `email=ilike.${encodeURIComponent(email)}` : (uid ? `user_id=eq.${encodeURIComponent(uid)}` : ''));
    const qs = filter ? `&${filter}` : '';
    const rows = await request(`/rest/v1/user_roles?select=id,user_id,email,role,school,status,created_at${qs}`);
    return Array.isArray(rows) ? rows : [];
  } catch { return []; }
}
export async function submitSchoolClaim({ school, role, note }) {
  const email = getVerifiedEmail();
  if (!email) throw new Error('请先完成邮箱验证');
  const session = await ensureFreshSession();
  const body = [{
    user_id: session.user?.id || null,
    email,
    school: String(school || '').trim(),
    role_requested: String(role || 'school_admin'),
    note: String(note || '').trim().slice(0, 500),
    status: 'pending'
  }];
  const rows = await request('/rest/v1/school_claims', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(body)
  });
  return Array.isArray(rows) ? rows[0] : rows;
}
export async function listPendingClaims() {
  const rows = await request('/rest/v1/school_claims?select=id,user_id,email,school,role_requested,note,status,created_at&status=eq.pending&order=created_at.asc');
  return Array.isArray(rows) ? rows : [];
}
export async function reviewSchoolClaim(claim, action) {
  const status = action === 'approve' ? 'approved' : 'rejected';
  await request(`/rest/v1/school_claims?id=eq.${encodeURIComponent(claim.id)}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ status, reviewed_at: new Date().toISOString() })
  });
  if (action === 'approve') {
    const body = [{
      user_id: claim.user_id || null,
      email: claim.email,
      role: claim.role_requested === 'school_admin'
        ? 'school_admin'
        : (claim.role_requested === 'ambassador' ? 'ambassador' : 'moderator'),
      school: claim.school,
      status: 'active'
    }];
    await request('/rest/v1/user_roles?on_conflict=email,role,school', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(body)
    });
  }
  return { status };
}
export function roleLabel(role) {
  const map = {
    super_admin: '超级管理员',
    school_admin: '学校授权人',
    ambassador: '学校大使',
    moderator: '纠错审核人',
    user: '普通用户'
  };
  return map[role] || '普通用户';
}
