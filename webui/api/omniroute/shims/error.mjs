// Ours: a stand-in for OmniRoute's open-sse/utils/error.ts, which the self-hosted gateway imports for three helpers.
// The original reaches the whole application through its logging and feature flags, so only what the gateway needs
// is here, with the same OpenAI-shaped answers. Its status table and default messages are OmniRoute's own
// (config/errorConfig.ts, generated next to the gateway). Two things are left out on purpose: provider bodies are
// never echoed back (the original sanitizes them into `upstream_details`; here they are dropped), and the
// provider-specific error envelopes (ClinePass, Tencent) aren't unwrapped.
import { getErrorInfo, getDefaultErrorMessage } from '../engine/open-sse/config/errorConfig.mjs';

const MAX_ERROR_BODY = 64 * 1024;

/** One line, no stack trace, no key-looking strings, at most 500 characters. */
function clean(message) {
  return String(message ?? '').split('\n')[0]
    .replace(/\b(sk|pk|rk|key|ghp|xox[abp])[-_][A-Za-z0-9_-]{8,}/g, '[hidden]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [hidden]')
    .slice(0, 500).trim();
}

export function buildErrorBody(statusCode, message, _upstreamDetails, classification) {
  const info = getErrorInfo(statusCode);
  return {
    error: {
      message: clean(message) || getDefaultErrorMessage(statusCode),
      type: (classification && classification.type) || info.type,
      code: (classification && classification.code) || info.code,
    },
  };
}

export function errorResponse(statusCode, message, classification) {
  return new Response(JSON.stringify(buildErrorBody(statusCode, message, undefined, classification)),
    { status: statusCode, headers: { 'Content-Type': 'application/json' } });
}

/** {statusCode, message, retryAfterMs, responseBody: null} from a provider's error answer. */
export async function parseUpstreamError(response, _provider = null) {
  let message = `Upstream error: ${response.status}`;
  try {
    const text = (await response.text()).slice(0, MAX_ERROR_BODY);
    try {
      const parsed = JSON.parse(text);
      const json = (Array.isArray(parsed) ? parsed[0] : parsed) || {};
      const err = json.error;
      const found = typeof err === 'string' ? err : (err && typeof err.message === 'string' ? err.message
        : (typeof json.message === 'string' ? json.message : null));
      if (found) message = found;
    } catch {
      if (text.trim()) message = text;
    }
  } catch { /* the status is enough */ }
  let retryAfterMs = null;
  const header = response.headers && response.headers.get && response.headers.get('retry-after');
  if (header) {
    const secs = Number.parseInt(header, 10);
    if (Number.isFinite(secs) && secs > 0) retryAfterMs = Math.min(secs * 1000, 24 * 3600 * 1000);
  }
  return { statusCode: response.status, message: clean(message), retryAfterMs, responseBody: null };
}
