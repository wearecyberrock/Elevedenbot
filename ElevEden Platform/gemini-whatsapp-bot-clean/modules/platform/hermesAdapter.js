'use strict';
/**
 * ============================================================================
 * Production Hermes Adapter for ElevEden
 * ============================================================================
 * Responsibility:
 * - Accept an Eden message and authenticated user context.
 * - Manage Hermes conversation sessions.
 * - Dispatch to the real Hermes runtime (HTTP Daemon or Local Agent CLI).
 * - Maintain correlation IDs, user IDs, conversation IDs, and timestamps.
 * - Enforce security clearance & permission boundaries.
 * - Return structured response with proveable `backend_route`.
 * - Never use invisible fallback; provide safe error reporting.
 */

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

// Secrets scrubbing pattern
const SECRET_REGEX = /(?:sk-[a-zA-Z0-9_-]{20,}|AQ\.[a-zA-Z0-9_-]{30,}|AIza[0-9A-Za-z-_]{35}|Bearer\s+[a-zA-Z0-9._-]+|(?:password|passwd|secret|token|api_key|apikey)["':=\s]+["']?[^"',\s]+["']?)/gi;

function redactSecrets(text) {
  if (typeof text !== 'string') return text;
  return text.replace(SECRET_REGEX, '[REDACTED_SECRET]');
}

// In-memory telemetry for observability
const adapterMetrics = {
  totalRequests: 0,
  successfulRequests: 0,
  failedRequests: 0,
  lastSuccessfulAt: null,
  lastRouteUsed: null,
  lastError: null,
  activeRequests: 0,
};

/**
 * Checks connectivity to the real Hermes runtime.
 * Finds an executable CLI without treating it as a healthy model runtime.
 */
function resolveHermesBinary(env = process.env) {
  // An explicit path is authoritative; a broken override must not silently select
  // another user's installation. Presence alone does not establish executability.
  const candidates = env.HERMES_CLI_PATH ? [env.HERMES_CLI_PATH] : [
    path.resolve(__dirname, '../../../eden-agent/.hermes/bin/hermes'),
    '/root/.local/bin/hermes',
    '/usr/local/bin/hermes',
    '/usr/bin/hermes',
    ...String(env.PATH || '').split(path.delimiter).filter(Boolean).map(dir => path.join(dir, 'hermes'))
  ];
  for (const c of candidates) {
    try {
      if (!fs.statSync(c).isFile()) continue;
      fs.accessSync(c, fs.constants.X_OK);
      return path.resolve(c);
    } catch {}
  }
  return null;
}

/**
 * Checks connectivity to the real Hermes runtime.
 * Authenticates to the gateway's non-inference readiness endpoint. CLI file
 * availability is reported separately and never makes the API healthy.
 */
async function checkHermesHealth({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const start = Date.now();
  const url = String(env.HERMES_API_URL || 'http://127.0.0.1:8642').trim().replace(/\/+$/, '').replace(/\/v1$/, '');
  const key = String(env.HERMES_API_KEY || '').trim();
  // The authenticated detailed endpoint verifies gateway/storage/config/model
  // readiness, not merely an open port. No inference or tools run in this probe.
  let httpHealthy = false;
  let httpStatus = 0;
  let reason = 'Hermes API is not configured';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2000);
  try {
    if (key && /^https?:\/\//.test(url)) {
      const resp = await fetchImpl(url + '/health/detailed', {
        signal: controller.signal,
        redirect: 'error',
        headers: { Authorization: 'Bearer ' + key },
      });
      httpStatus = resp.status;
      const data = resp.ok ? await resp.json() : null;
      httpHealthy = Boolean(resp.ok && data?.platform === 'hermes-agent' && data?.readiness?.status === 'ok');
      reason = httpHealthy ? null : 'Hermes API readiness failed';
    }
  } catch {
    reason = 'Hermes API is unreachable or returned invalid health data';
  } finally {
    clearTimeout(timeout);
  }

  const resolvedCli = resolveHermesBinary(env);
  const latencyMs = Date.now() - start;

  return {
    healthy: httpHealthy,
    transport: httpHealthy ? 'http' : 'none',
    httpEndpoint: url,
    httpHealthy,
    httpStatus,
    cliAvailable: Boolean(resolvedCli),
    cliReady: false, // File access is not a successful CLI/provider invocation.
    cliPath: resolvedCli,
    inferenceVerified: false,
    reason,
    latencyMs,
    timestamp: new Date().toISOString()
  };
}

/** Shared primary transport, with an explicitly labelled read-only backup for
 * server-verified dashboard administrators only. */
async function sendToHermes({ userId, conversationId = 'default', message, permissions = {}, requestId = null,
  systemPrompt = '', history = [], abortSignal = null, env = process.env, fetchImpl = globalThis.fetch, fallbackImpl }) {
  const start = Date.now();
  adapterMetrics.totalRequests++;
  adapterMetrics.activeRequests++;
  const correlationId = requestId || `req_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const metadata = () => ({ requestId: correlationId, userId, conversationId, timestamp: new Date().toISOString(), durationMs: Date.now() - start });
  try {
    if (typeof message !== 'string' || !message.trim()) throw new Error('Message payload cannot be empty.');
    let backupResult;
    const isAdmin = permissions.role === 'admin';
    const trustedFallbackContext = isAdmin ? { source: 'dashboard', authorizedAdmin: true, isGroup: false } : undefined;
    // Lazy require avoids the binary resolver's dependency cycle.
    const reply = await require('./hermesBrain').askHermes({
      message, system: systemPrompt, history,
      env: { ...env, HERMES_API_URL: env.HERMES_API_URL || 'http://127.0.0.1:8642/v1', HERMES_API_KEY: env.HERMES_API_KEY || 'hermes-local' },
      fetchImpl: (url, options) => fetchImpl(url, {
        ...options,
        headers: { ...options.headers, 'X-Correlation-Id': correlationId, 'X-User-Id': String(userId || ''), 'X-Conversation-Id': String(conversationId || '') },
        body: JSON.stringify({ ...JSON.parse(options.body), user: String(userId || 'anonymous') }),
      }),
      signal: abortSignal,
      canExecuteTools: Boolean(permissions.canManageSystem || isAdmin || permissions.isCreator),
      trustedFallbackContext,
      fallbackImpl: async input => {
        const run = fallbackImpl || require('./antigravityFallback').runAntigravityFallback;
        backupResult = await run(input);
        return backupResult;
      },
    });
    const route = backupResult ? 'antigravity' : 'hermes';
    adapterMetrics.successfulRequests++;
    adapterMetrics.lastSuccessfulAt = new Date().toISOString();
    adapterMetrics.lastRouteUsed = route;
    return { success: true, reply, backend_route: route, ...(backupResult?.model ? { model: backupResult.model } : {}), ...metadata() };
  } catch (error) {
    const cleanError = redactSecrets(error.message || 'Hermes runtime service unavailable.');
    adapterMetrics.failedRequests++;
    adapterMetrics.lastError = cleanError;
    adapterMetrics.lastRouteUsed = 'error';
    return { success: false, reply: `[Eden System Warning] The real Hermes Agent backend is currently unavailable (${cleanError}). No alternate AI response was produced.`, backend_route: 'error', error: cleanError, ...metadata() };
  } finally { adapterMetrics.activeRequests--; }
}

module.exports = {
  resolveHermesBinary,
  sendToHermes,
  checkHermesHealth,
  redactSecrets,
  getMetrics: () => ({ ...adapterMetrics })
};
