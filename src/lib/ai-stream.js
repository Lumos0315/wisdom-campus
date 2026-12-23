import { readLSString, writeLSString } from './format-utils.js';

export function getClientDeviceId() {
  const key = 'wc-device-id-v9';
  let id = readLSString(key, '');
  if (!id) {
    id = 'wc-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    writeLSString(key, id);
  }
  return id;
}

export function parseSseLines(buffer) {
  const lines = String(buffer || '').split(/\r?\n/);
  const rest = lines.pop() || '';
  let delta = '';
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    try {
      const parsed = JSON.parse(payload);
      const chunk = parsed?.choices?.[0]?.delta?.content ?? parsed?.choices?.[0]?.message?.content ?? '';
      if (chunk) delta += chunk;
    } catch {}
  }
  return { delta, rest };
}

export async function streamAiCompletion({
  messages,
  model = 'glm-4-flash',
  temperature = 0.4,
  maxTokens = 900,
  stream = true,
  timeoutMs = 26000,
  onDelta,
  externalSignal,
  messagesMap = {}
} = {}) {
  if (externalSignal?.aborted) return { ok: false, reason: 'user_cancelled', message: '已停止生成。' };
  const proxyUrl = (typeof window !== 'undefined' && window.WC_AI_PROXY_URL) ? String(window.WC_AI_PROXY_URL).trim() : '';
  if (!proxyUrl) return { ok: false, reason: 'unconfigured', message: messagesMap.unconfigured || 'AI 服务暂未配置。' };
  const controller = new AbortController();
  const timer = timeoutMs ? setTimeout(() => controller.abort(), timeoutMs) : 0;
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener?.('abort', onExternalAbort, { once: true });
  try {
    const res = await fetch(proxyUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-wc-device': getClientDeviceId() },
      body: JSON.stringify({ model, temperature, max_tokens: maxTokens, stream: Boolean(stream), messages }),
      signal: controller.signal
    });
    if (res.status === 429) {
      return { ok: false, status: 429, reason: 'rate_limit', message: messagesMap.rateLimit || '今天的 AI 使用次数已经用完，请明天再来。站内公开条款仍可无限次免费查询。' };
    }
    if (!res.ok) {
      let serverMsg = messagesMap.httpError || 'AI 服务暂时繁忙，请稍后再试。';
      try { const errJson = await res.json(); if (errJson?.error && typeof errJson.error === 'string') serverMsg = errJson.error; } catch {}
      return { ok: false, status: res.status, reason: 'http_error', message: serverMsg };
    }
    const ct = String(res.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('text/event-stream') || !res.body?.getReader) {
      const data = await res.json().catch(() => null);
      const content = data?.choices?.[0]?.message?.content?.trim() || '';
      if (!content) return { ok: false, reason: 'empty', message: messagesMap.empty || 'AI 暂未返回有效内容，请调整描述后重试。' };
      onDelta?.(content);
      return { ok: true, content, streamed: false, model: data?.model || model };
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let fullText = '';
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        const { delta, rest } = parseSseLines(buffer + decoder.decode(value, { stream: true }));
        buffer = rest;
        if (delta) { fullText += delta; onDelta?.(fullText); }
      }
      const tail = buffer + decoder.decode();
      if (tail.trim()) {
        const { delta } = parseSseLines(`${tail}\n`);
        if (delta) { fullText += delta; onDelta?.(fullText); }
      }
    } catch (streamErr) {
      try { reader.cancel().catch(() => {}); } catch {}
      throw streamErr;
    } finally {
      try { reader.releaseLock(); } catch {}
    }
    if (!fullText.trim()) return { ok: false, reason: 'empty', message: messagesMap.empty || 'AI 暂未返回有效内容，请调整描述后重试。' };
    return { ok: true, content: fullText.trim(), streamed: true, model };
  } catch (err) {
    if (externalSignal?.aborted) return { ok: false, reason: 'user_cancelled', message: '已停止生成。' };
    const isAbort = err && err.name === 'AbortError';
    return { ok: false, reason: isAbort ? 'timeout' : 'network', message: isAbort ? 'AI 响应超时，请稍后再试。' : '当前网络环境暂无法连接 AI 服务，请稍后重试。' };
  } finally {
    if (timer) clearTimeout(timer);
    externalSignal?.removeEventListener?.('abort', onExternalAbort);
  }
}
