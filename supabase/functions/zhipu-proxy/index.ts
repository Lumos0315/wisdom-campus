// Supabase Edge Function: zhipu-proxy (v9.3 · 上游超时 + max_tokens 1200 + 流式错误透传)
// 作用：
//   1) 智谱 Key 只放在服务端 Secret（ZHIPU_API_KEY），绝不进浏览器；
//   2) 双层每日限流：内存快速计数（按 device_id / IP）+ Postgres rate_limits 表兜底；
//      默认每设备每日 60 次，超限返回 429 与中文友好提示；
//   3) 支持纯文本（glm-4-flash）、SSE 流式转发（stream:true）及视觉识别（glm-4v-flash）；
//   4) 强制 max_tokens（默认 1200，保证长条款完整输出不被截断）与上游 30s 超时，防止异常循环拖慢响应。
// 部署：
//   supabase functions deploy zhipu-proxy --project-ref lwlbhfjfivczrhfmgwnw --no-verify-jwt
//   supabase secrets set ZHIPU_API_KEY=xxxxxxxx DAILY_AI_LIMIT=60
//   （可选）supabase secrets set AI_MAX_TOKENS=1200 UPSTREAM_TIMEOUT_MS=30000

// @ts-nocheck
const UPSTREAM = 'https://open.bigmodel.cn/api/paas/v4/chat/completions';
const DAILY_LIMIT = Math.max(5, Number(Deno.env.get('DAILY_AI_LIMIT') || 60));

// 上游超时：智谱不返回 max_tokens 时默认生成到 4096 token，
// 重复循环时单次请求可达 100s+，而前端 14s 就放弃。必须服务端先断。
const UPSTREAM_TIMEOUT_MS = Math.max(5000, Number(Deno.env.get('UPSTREAM_TIMEOUT_MS') || 30000));
// 输出上限：智谱默认 max_tokens=4096，收紧到 1200 既能避免长校规被截成半句，
// 又能配合 30s 上游超时挡住重复循环烧 token。
const DEFAULT_MAX_TOKENS = Math.max(64, Number(Deno.env.get('AI_MAX_TOKENS') || 1200));
const MAX_MAX_TOKENS = 2048;

// 第一层：实例内存日计数（零延迟拦截突发刷量，实例重启清零由 Postgres 兜底）
const memHits = new Map();

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function clientBucket(req) {
  const dev = (req.headers.get('x-wc-device') || '').trim().slice(0, 64);
  const fwd = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim().slice(0, 64);
  const ip = fwd || (req.headers.get('cf-connecting-ip') || '').trim().slice(0, 64) || 'unknown';
  return `ai:${dev || ip}`;
}

async function checkRateLimit(bucket) {
  const day = todayKey();
  const memKey = `${day}:${bucket}`;
  const localCount = (memHits.get(memKey) || 0) + 1;
  memHits.set(memKey, localCount);
  if (memHits.size > 4000) memHits.clear();
  if (localCount > DAILY_LIMIT) {
    return { allowed: false, count: localCount, remaining: 0 };
  }

  // 第二层：Postgres rate_limits RPC 兜底（已执行 migration-v7-living-campus.sql 时自动生效）
  const sbUrl = Deno.env.get('SUPABASE_URL');
  const sbKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_ANON_KEY');
  if (sbUrl && sbKey) {
    try {
      const res = await fetch(`${sbUrl}/rest/v1/rpc/consume_rate_limit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: sbKey,
          Authorization: `Bearer ${sbKey}`
        },
        body: JSON.stringify({ p_bucket_key: bucket, p_daily_limit: DAILY_LIMIT })
      });
      if (res.ok) {
        const rows = await res.json();
        const row = Array.isArray(rows) ? rows[0] : rows;
        if (row && typeof row.allowed === 'boolean') {
          memHits.set(memKey, Math.max(localCount, Number(row.current_count || localCount)));
          return { allowed: row.allowed, count: Number(row.current_count || localCount), remaining: Number(row.remaining || 0) };
        }
      }
    } catch {
      // 未部署限流表时降级使用内存计数，不阻断正常请求
    }
  }
  return { allowed: true, count: localCount, remaining: Math.max(0, DAILY_LIMIT - localCount) };
}

function origins() {
  const raw = Deno.env.get('ALLOWED_ORIGINS') || '*';
  return raw.split(',').map(s => s.trim()).filter(Boolean);
}
function corsHeaders(origin) {
  const allow = origins();
  const value = allow.includes('*') ? '*' : (allow.includes(origin) ? origin : (allow[0] || '*'));
  return {
    'Access-Control-Allow-Origin': value,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-wc-device',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400'
  };
}
function json(status, payload, origin, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(origin), ...extraHeaders }
  });
}

Deno.serve(async (req) => {
  const origin = req.headers.get('origin') || '';
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(origin) });
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' }, origin);

  const key = Deno.env.get('ZHIPU_API_KEY');
  if (!key) return json(500, { error: 'ZHIPU_API_KEY not configured' }, origin);

  const limit = await checkRateLimit(clientBucket(req));
  if (!limit.allowed) {
    return json(
      429,
      {
        error: '今天的 AI 使用次数已经用完，请明天再来。站内公开政策库与多校对比仍可无限次免费使用。',
        code: 'DAILY_LIMIT_EXCEEDED',
        limit: DAILY_LIMIT
      },
      origin,
      { 'X-RateLimit-Limit': String(DAILY_LIMIT), 'X-RateLimit-Remaining': '0' }
    );
  }

  let body;
  try { body = await req.json(); } catch { return json(400, { error: 'invalid JSON body' }, origin); }

  const messages = Array.isArray(body && body.messages) ? body.messages : null;
  if (!messages || !messages.length) return json(400, { error: 'messages is required' }, origin);
  if (messages.length > 12) return json(400, { error: 'too many messages' }, origin);
  if (!messages.every(m => m && typeof m === 'object' && !Array.isArray(m) && typeof m.role === 'string')) {
    return json(400, { error: 'invalid messages items' }, origin);
  }

  const hasImage = messages.some(m => Array.isArray(m.content) && m.content.some(p => p && p.type === 'image_url'));
  const textModels = ['glm-4-flash', 'glm-4-air', 'glm-4-plus'];
  const visionModels = ['glm-4v-flash', 'glm-4v-plus'];
  const allowed = hasImage ? visionModels : textModels;
  const model = allowed.includes(body.model) ? body.model : (hasImage ? 'glm-4v-flash' : 'glm-4-flash');

  const temperature = typeof body.temperature === 'number' ? Math.max(0, Math.min(1, body.temperature)) : 0.3;
  const stream = body.stream === true;

  // max_tokens 由前端按场景传，服务端只做收敛，绝不放大到 4096
  const asked = Number(body.max_tokens);
  const maxTokens = Number.isFinite(asked) && asked > 0
    ? Math.min(MAX_MAX_TOKENS, Math.max(16, Math.floor(asked)))
    : DEFAULT_MAX_TOKENS;

  // stop 序列透传：最多 4 个、每个不超过 32 字符，防止被用来绕过输出约束
  const stop = Array.isArray(body.stop)
    ? body.stop.filter(s => typeof s === 'string' && s.length > 0 && s.length <= 32).slice(0, 4)
    : undefined;

  const upstreamBody = { model, messages, temperature, stream, max_tokens: maxTokens };
  if (stop && stop.length) upstreamBody.stop = stop;

  const ac = new AbortController();
  const abortTimer = setTimeout(() => ac.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const upstream = await fetch(UPSTREAM, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify(upstreamBody),
      signal: ac.signal
    });
    const rlHeaders = {
      'X-RateLimit-Limit': String(DAILY_LIMIT),
      'X-RateLimit-Remaining': String(limit.remaining)
    };
    if (stream) {
      // 上游报错（401/429/额度耗尽）时返回的是 JSON，不能当 event-stream 转发，
      // 否则前端 SSE 解析器会拿到空流，只看到"内容为空"这种无信息错误。
      if (!upstream.ok) {
        const errText = await upstream.text();
        return new Response(errText, {
          status: upstream.status,
          headers: { 'Content-Type': 'application/json', ...corsHeaders(origin), ...rlHeaders }
        });
      }
      return new Response(upstream.body, {
        status: upstream.status,
        headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', ...corsHeaders(origin), ...rlHeaders }
      });
    }
    const text = await upstream.text();
    return new Response(text, {
      status: upstream.status,
      headers: { 'Content-Type': 'application/json', ...corsHeaders(origin), ...rlHeaders }
    });
  } catch (error) {
    if (error && error.name === 'AbortError') {
      return json(
        504,
        {
          error: `AI 模型在 ${Math.round(UPSTREAM_TIMEOUT_MS / 1000)} 秒内没有返回，已中止。站内公开政策库与多校对比仍可正常使用。`,
          code: 'UPSTREAM_TIMEOUT'
        },
        origin
      );
    }
    return json(502, { error: `upstream failed: ${(error && error.message) || String(error)}` }, origin);
  } finally {
    clearTimeout(abortTimer);
  }
});
