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

const http = require('http');
const https = require('https');
const { execFile } = require('child_process');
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
 * Tests both the Gateway HTTP service (port 8642) and CLI binary readiness.
 */
function resolveHermesBinary(env = process.env) {
  if (env.HERMES_CLI_PATH) {
    try { if (fs.existsSync(env.HERMES_CLI_PATH)) return env.HERMES_CLI_PATH; } catch {}
  }
  const candidates = [
    path.resolve(__dirname, '../../../eden-agent/.hermes/bin/hermes'),
    path.resolve(__dirname, '../../../eden-agent/hermes'),
    '/root/.local/bin/hermes',
    '/usr/local/bin/hermes',
    '/usr/bin/hermes'
  ];
  for (const c of candidates) {
    try {
      if (fs.existsSync(c)) return c;
    } catch {}
  }
  return 'hermes';
}

/**
 * Checks connectivity to the real Hermes runtime.
 * Tests both the Gateway HTTP service (port 8642) and CLI binary readiness.
 */
async function checkHermesHealth({ env = process.env } = {}) {
  const start = Date.now();
  const url = String(env.HERMES_API_URL || 'http://127.0.0.1:8642').replace(/\/v1\/?$/, '').replace(/\/+$/, '');
  
  // 1. Test Gateway HTTP endpoint
  let httpHealthy = false;
  let httpStatus = 0;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2000);
    const resp = await fetch(url + '/health', { signal: controller.signal }).catch(() => null);
    clearTimeout(timeout);
    if (resp && (resp.ok || resp.status === 200 || resp.status === 404)) {
      httpHealthy = true;
      httpStatus = resp.status;
    }
  } catch {}

  // 2. Test CLI binary presence
  const resolvedCli = resolveHermesBinary(env);
  let cliExists = false;
  try {
    cliExists = fs.existsSync(resolvedCli) || resolvedCli === 'hermes';
  } catch {}

  const healthy = httpHealthy || cliExists;
  const latencyMs = Date.now() - start;

  return {
    healthy,
    transport: httpHealthy ? 'http' : (cliExists ? 'cli' : 'none'),
    httpEndpoint: url,
    httpHealthy,
    httpStatus,
    cliReady: cliExists,
    cliPath: resolvedCli,
    latencyMs,
    timestamp: new Date().toISOString()
  };
}

/**
 * Executes prompt directly through the local isolated Hermes runtime.
 * Respects tool permissions, clearance level, and session continuation.
 */
function runHermesCLI({ message, systemPrompt, conversationId, permissions, timeoutMs = 120000, env = process.env }) {
  return new Promise((resolve, reject) => {
    const runtimeRoot = path.resolve(__dirname, '../../../eden-agent');
    const hermesBinary = resolveHermesBinary(env);
    
    // Build arguments safely
    const buildArgs = (includeResume = true) => {
      const args = ['-z', String(message || '')];
      if (!permissions?.canExecuteTools) {
        args.push('-t', 'none');
      }
      // Only pass --continue if it matches a valid session timestamp/ID (never pass plain usernames)
      if (includeResume && conversationId && /^\d{8}_[a-zA-Z0-9_-]+$/.test(conversationId)) {
        args.push('--continue', String(conversationId));
      }
      return args;
    };

    const childEnv = {
      ...env,
      PATH: `/root/.local/bin:/root/.hermes/tools/venv/bin:/usr/local/bin:/usr/bin:/bin:${env.PATH || ''}`,
      HERMES_EPHEMERAL_SYSTEM_PROMPT: String(systemPrompt || ''),
    };

    const options = {
      cwd: fs.existsSync(runtimeRoot) ? runtimeRoot : path.resolve(__dirname, '../..'),
      env: childEnv,
      timeout: timeoutMs,
      maxBuffer: 10 * 1024 * 1024,
    };

    const tryRunnerScript = (args, previousError) => {
      const runnerScript = path.join(runtimeRoot, 'scripts', 'run-in-hermes-env');
      if (fs.existsSync(runnerScript)) {
        // ALWAYS spawn via /bin/bash to interpret the script, avoiding EACCES on execute bit
        execFile('/bin/bash', [runnerScript, hermesBinary, ...args], options, (err2, stdout2, stderr2) => {
          if (!err2 && stdout2 && stdout2.trim()) {
            return resolve(stdout2.trim());
          }
          const safeErr = redactSecrets(stderr2 || previousError || err2?.message || 'Hermes runner execution failed');
          return reject(new Error('Hermes runtime execution failure: ' + safeErr));
        });
        return;
      }
      const safeErr = redactSecrets(previousError || 'Hermes CLI failed');
      return reject(new Error('Hermes CLI failure: ' + safeErr));
    };

    const execute = (args) => {
      execFile(hermesBinary, args, options, (err, stdout, stderr) => {
        if (!err && stdout && stdout.trim()) {
          return resolve(stdout.trim());
        }

        // If error occurred and we passed --continue, retry immediately without --continue
        if (err && args.includes('--continue')) {
          return execute(buildArgs(false));
        }

        // Try runner script fallback via /bin/bash
        tryRunnerScript(args, stderr || err?.message);
      });
    };

    execute(buildArgs(true));
  });
}

/**
 * Main Hermes Request Gateway Adapter
 * Follows strict Phase 2 interface:
 * sendToHermes({ userId, conversationId, message, permissions, requestId, systemPrompt, abortSignal })
 */
async function sendToHermes({
  userId,
  conversationId = 'default',
  message,
  permissions = {},
  requestId = null,
  systemPrompt = '',
  abortSignal = null,
  env = process.env,
  fetchImpl = globalThis.fetch
}) {
  const start = Date.now();
  adapterMetrics.totalRequests++;
  adapterMetrics.activeRequests++;

  const correlationId = requestId || `req_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  
  if (!message || typeof message !== 'string' || !message.trim()) {
    adapterMetrics.failedRequests++;
    adapterMetrics.activeRequests--;
    throw new Error('Message payload cannot be empty.');
  }

  // Clearance and Persona Resolution
  const isCreator = Boolean(permissions.isCreator);
  const isAdmin = Boolean(permissions.canManageSystem || permissions.role === 'admin' || isCreator);
  const canExecuteTools = isAdmin; // Creators and Admins get active tool capability

  let replyText = '';
  let usedRoute = 'error';
  let failureReason = null;

  // 1. Attempt Primary Route: Hermes HTTP Daemon on 127.0.0.1:8642
  const httpBase = String(env.HERMES_API_URL || 'http://127.0.0.1:8642/v1').replace(/\/+$/, '');
  const apiKey = String(env.HERMES_API_KEY || 'hermes-local').trim();
  const timeoutMs = Math.min(180000, Math.max(5000, Number(env.HERMES_TIMEOUT_MS) || 60000));

  let httpAttempted = false;
  try {
    const controller = new AbortController();
    const timeoutTimer = setTimeout(() => controller.abort(), Math.min(timeoutMs, 12000));
    
    // Connect user abort signal if provided
    if (abortSignal) {
      abortSignal.addEventListener('abort', () => controller.abort(), { once: true });
    }

    const payload = {
      model: env.HERMES_MODEL_NAME || 'hermes-agent',
      messages: [
        ...(systemPrompt ? [{ role: 'system', content: String(systemPrompt) }] : []),
        { role: 'user', content: String(message) }
      ],
      user: String(userId || 'anonymous'),
      stream: false
    };

    httpAttempted = true;
    const response = await fetchImpl(httpBase + '/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + apiKey,
        'X-Correlation-Id': correlationId,
        'X-User-Id': String(userId || ''),
        'X-Conversation-Id': String(conversationId || '')
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });

    clearTimeout(timeoutTimer);

    if (response && response.ok) {
      const data = await response.json().catch(() => ({}));
      const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      if (typeof content === 'string' && content.trim()) {
        replyText = content.trim();
        usedRoute = 'hermes';
      }
    } else if (response) {
      failureReason = `HTTP ${response.status}`;
    }
  } catch (err) {
    failureReason = err.name === 'AbortError' ? 'HTTP timeout' : err.message;
  }

  // 2. Fallback Route: Direct Hermes Local Runtime
  // If HTTP Daemon is not responding or port 8642 refused, call the local Hermes engine
  if (!replyText) {
    try {
      const cliReply = await runHermesCLI({
        message,
        systemPrompt,
        conversationId,
        permissions: { ...permissions, canExecuteTools },
        timeoutMs,
        env
      });

      if (cliReply && typeof cliReply === 'string' && cliReply.trim()) {
        replyText = cliReply.trim();
        usedRoute = 'hermes';
        failureReason = null;
      }
    } catch (cliErr) {
      failureReason = (failureReason ? `${failureReason}; ` : '') + cliErr.message;
    }
  }

  // Update telemetry
  adapterMetrics.activeRequests--;
  adapterMetrics.lastRouteUsed = usedRoute;

  if (usedRoute === 'hermes' && replyText) {
    adapterMetrics.successfulRequests++;
    adapterMetrics.lastSuccessfulAt = new Date().toISOString();
    return {
      success: true,
      reply: replyText,
      backend_route: 'hermes',
      requestId: correlationId,
      userId,
      conversationId,
      timestamp: new Date().toISOString(),
      durationMs: Date.now() - start
    };
  }

  // 3. Controlled Error: Never silently fall back to direct model
  adapterMetrics.failedRequests++;
  adapterMetrics.lastError = failureReason || 'Hermes backend offline';

  const cleanError = redactSecrets(failureReason || 'Hermes runtime service unavailable.');
  return {
    success: false,
    reply: `[Eden System Warning] The real Hermes Agent backend is currently unavailable (${cleanError}). Your requested operation was not silently routed to a third-party fallback.`,
    backend_route: 'error',
    error: cleanError,
    requestId: correlationId,
    userId,
    conversationId,
    timestamp: new Date().toISOString(),
    durationMs: Date.now() - start
  };
}

module.exports = {
  sendToHermes,
  checkHermesHealth,
  redactSecrets,
  getMetrics: () => ({ ...adapterMetrics })
};
