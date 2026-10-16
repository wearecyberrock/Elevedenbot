'use strict';
// Hermes Agent (Nous Research, MIT) as Eden's brain. Hermes runs on the same server (scripts/setup_hermes.sh) with
// its OpenAI-compatible API on 127.0.0.1:8642. When HERMES_API_URL and HERMES_API_KEY are set, Eden's console answers
// administrators through Hermes (its tools, memory, skills and the Eden persona in SOUL.md). Without them, or when
// Hermes fails, Eden uses its usual model and says which brain answered. Burmonte's customer replies never come here.

/** Hermes settings from the environment, or null when Hermes is not configured. */
function hermesConfig(env = process.env) {
  const url = String(env.HERMES_API_URL || '').trim().replace(/\/+$/, '');
  const key = String(env.HERMES_API_KEY || '').trim();
  if (!url || !key) return null;
  let parsed;
  try { parsed = new URL(url); } catch { return null; }
  if (!['http:', 'https:'].includes(parsed.protocol)) return null;
  const timeoutMs = Math.min(15 * 60000, Math.max(5000, Number(env.HERMES_TIMEOUT_MS) || 180000));
  return { url, key, timeoutMs, model: String(env.HERMES_MODEL_NAME || 'hermes-agent') };
}

/** One request to Hermes's /chat/completions. Throws with a readable reason on any failure; never invents text. */
async function askHermes({ system = '', history = [], message, env = process.env, fetchImpl = globalThis.fetch }) {
  const cfg = hermesConfig(env);
  if (!cfg) throw new Error('Hermes is not configured (HERMES_API_URL and HERMES_API_KEY).');
  if (typeof fetchImpl !== 'function') throw new Error('This Node.js has no fetch; use Node 18 or newer.');
  const messages = [
    ...(system ? [{ role: 'system', content: String(system) }] : []),
    ...(Array.isArray(history) ? history : []).slice(-12).map((h) => ({ role: h && h.role === 'assistant' ? 'assistant' : 'user', content: String((h && h.content) || '').slice(0, 4000) })),
    { role: 'user', content: String(message || '') },
  ];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
  try {
    const response = await fetchImpl(cfg.url + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.key },
      body: JSON.stringify({ model: cfg.model, messages, stream: false }),
      signal: controller.signal,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error('Hermes answered HTTP ' + response.status + (data && data.error && data.error.message ? ': ' + String(data.error.message).slice(0, 200) : ''));
    const text = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (typeof text !== 'string' || !text.trim()) throw new Error('Hermes returned no text.');
    return text.trim();
  } catch (e) {
    if (e && e.name === 'AbortError') throw new Error('Hermes did not answer within ' + Math.round(cfg.timeoutMs / 1000) + ' s.');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Eden's console answer. allowed=false (non-administrators) never reaches Hermes, because Hermes can change Eden's
 * code and run commands on the server. Returns { reply, brain: 'hermes' | 'fallback' | 'default', reason? }.
 */
async function edenAnswer({ system, history, message, env = process.env, fetchImpl, fallback, allowed = true, log = () => {} }) {
  const configured = !!hermesConfig(env);
  if (configured && allowed) {
    try {
      return { reply: await askHermes({ system, history, message, env, fetchImpl }), brain: 'hermes' };
    } catch (e) {
      log('Hermes unavailable, using the usual model: ' + e.message);
      return { reply: await fallback(), brain: 'fallback', reason: e.message };
    }
  }
  return { reply: await fallback(), brain: 'default' };
}

module.exports = { hermesConfig, askHermes, edenAnswer };
