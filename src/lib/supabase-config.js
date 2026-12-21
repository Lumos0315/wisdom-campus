export const DEFAULT_SUPABASE_URL = 'https://lwlbhfjfivczrhfmgwnw.supabase.co';
export const DEFAULT_SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx3bGJoZmpmaXZjenJoZm1nd253Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzMDA5MjMsImV4cCI6MjExMTg3NjkyM30.aeA5Yr9PgmIcw74UQEMnfnMqCQrbPJfTwtizLhmKH9c';

export function getSupabaseUrl() {
  const raw = typeof window !== 'undefined' && window.WC_SUPABASE_URL
    ? window.WC_SUPABASE_URL
    : DEFAULT_SUPABASE_URL;
  return String(raw || '').trim().replace(/\/+$/, '');
}

export function getSupabaseAnonKey() {
  const raw = typeof window !== 'undefined' && window.WC_SUPABASE_ANON_KEY
    ? window.WC_SUPABASE_ANON_KEY
    : DEFAULT_SUPABASE_ANON_KEY;
  return String(raw || '').trim();
}

export function getSupabaseHeaders(extra = {}) {
  const key = getSupabaseAnonKey();
  return { apikey: key, Authorization: `Bearer ${key}`, ...extra };
}

export function isSupabaseFeatureEnabled(flagName, defaultVal = true) {
  if (typeof window === 'undefined') return false;
  if (window.WC_COMMUNITY_MODE === 'demo') return false;
  if (flagName && typeof window[flagName] === 'boolean') return window[flagName];
  return Boolean(defaultVal);
}
