/* ==========================================================================
   WisdomCampus v9.3 · 身份与授权（前端调用层 · 含 Token 自动续期）
   - 邮箱验证由 Supabase Auth OTP / 密码登录完成，未验证邮箱不具备任何角色；
   - 角色以服务端 user_roles 表为准；前端只做展示与请求，不自行授予权限；
   - 自动在 access_token 临近过期或返回 401 时使用 refresh_token 无感续期。
   ========================================================================== */

const SESSION_KEY = 'wc-auth-session-v1';
const EMAIL_ACCOUNT_KEY = 'wc-email-account-v7';

const SUPABASE_URL = () => String(window.WC_SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_KEY = () => String(window.WC_SUPABASE_ANON_KEY || '');

export function getAuthSession() {
  try {
    const raw = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    if (!raw || !raw.access_token) return null;
    return raw;
  } catch {
    return null;
  }
}

export function clearAuthSession() {
  try { localStorage.removeItem(SESSION_KEY); } catch {}
  try { localStorage.removeItem(EMAIL_ACCOUNT_KEY); } catch {}
}

export function getVerifiedEmail() {
  try {
    const acc = JSON.parse(localStorage.getItem(EMAIL_ACCOUNT_KEY) || 'null');
    return acc && acc.verified === true ? String(acc.email || '') : '';
  } catch {
    return '';
  }
}

/* 权限只认服务端 user_roles；不再使用前端邮箱白名单，避免把个人邮箱写进公开 bundle */
export function isSuperAdminEmail() {
  return false;
}

let refreshInflight = null;
export async function refreshAuthSession() {
  if (refreshInflight) return refreshInflight;
  const session = getAuthSession();
  const base = SUPABASE_URL();
  const key = SUPABASE_KEY();
  if (!session?.refresh_token || !base || !key) return null;

  refreshInflight = (async () => {
    try {
      const res = await fetch(`${base}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: { apikey: key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: session.refresh_token })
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
      try { localStorage.setItem(SESSION_KEY, JSON.stringify(next)); } catch {}
      return next;
    } catch {
      return null;
    } finally {
      refreshInflight = null;
    }
  })();
  return refreshInflight;
}

async function ensureFreshSession() {
  const session = getAuthSession();
  if (!session?.access_token) throw new Error('请先完成邮箱验证');
  const nowSec = Math.floor(Date.now() / 1000);
  if (session.expires_at && Number(session.expires_at) - nowSec < 60 && session.refresh_token) {
    const refreshed = await refreshAuthSession();
    if (refreshed?.access_token) return refreshed;
  }
  return session;
}

function buildAuthHeaders(session) {
  const key = SUPABASE_KEY();
  if (!session?.access_token || !key) throw new Error('请先完成邮箱验证');
  return {
    apikey: key,
    Authorization: `Bearer ${session.access_token}`,
    'Content-Type': 'application/json'
  };
}

async function request(path, options = {}, retried = false) {
  const base = SUPABASE_URL();
  if (!base) throw new Error('Supabase 未配置');
  const session = await ensureFreshSession();
  const res = await fetch(`${base}${path}`, {
    ...options,
    headers: { ...buildAuthHeaders(session), ...(options.headers || {}) }
  });

  if (res.status === 401 && !retried && session.refresh_token) {
    const refreshed = await refreshAuthSession();
    if (refreshed?.access_token) {
      return request(path, options, true);
    }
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
    // 兼容 user_id 为空（管理员提前写入或审批写入）与已关联 user_id 两种情况，RLS 仍强制隔离他人记录
    const filter = uid && email
      ? `or=(user_id.eq.${encodeURIComponent(uid)},email.ilike.${encodeURIComponent(email)})`
      : (email ? `email=ilike.${encodeURIComponent(email)}` : (uid ? `user_id=eq.${encodeURIComponent(uid)}` : ''));
    const qs = filter ? `&${filter}` : '';
    const rows = await request(`/rest/v1/user_roles?select=id,user_id,email,role,school,status,created_at${qs}`);
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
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
  // 补齐 user_id 字段，避免审批通过写入 user_roles 时丢失 user_id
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
