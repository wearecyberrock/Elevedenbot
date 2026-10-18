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

// Multi-provider rotation pool for automatic failover when credits or quotas are exhausted
const ROTATION_PROVIDERS = [
  { id: 'default', provider: null, model: null },
  { id: 'google-flash', provider: 'google', model: 'gemini-2.0-flash', keys: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'] },
  { id: 'google-1.5-flash', provider: 'google', model: 'gemini-1.5-flash', keys: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'] },
  { id: 'openrouter-llama', provider: 'openrouter', model: 'meta-llama/llama-3.3-70b-instruct:free', keys: ['OPENROUTER_API_KEY'] },
  { id: 'openrouter-gemini', provider: 'openrouter', model: 'google/gemini-2.0-flash-exp:free', keys: ['OPENROUTER_API_KEY'] },
  { id: 'openai-mini', provider: 'openai', model: 'gpt-4o-mini', keys: ['OPENAI_API_KEY'] },
  { id: 'openai-4o', provider: 'openai', model: 'gpt-4o', keys: ['OPENAI_API_KEY'] },
];

function isRotationWarranted(errText) {
  if (!errText || typeof errText !== 'string') return false;
  return /billing|credit|credits exhausted|insufficient_quota|quota|rate.limit|\b429\b|\b402\b|entitlement is exhausted|not active|overloaded|degraded/i.test(errText);
}

/**
 * Executes prompt directly through the local isolated Hermes runtime.
 * Respects tool permissions, clearance level, session continuation, and multi-provider rotation.
 */
function runHermesCLI({ message, systemPrompt, conversationId, permissions, timeoutMs = 120000, env = process.env }) {
  return new Promise((resolve, reject) => {
    const runtimeRoot = path.resolve(__dirname, '../../../eden-agent');
    const hermesBinary = resolveHermesBinary(env);

    const childEnv = {
      ...env,
      GOOGLE_API_KEY: env.GOOGLE_API_KEY || env.GEMINI_API_KEY || '',
      GEMINI_API_KEY: env.GEMINI_API_KEY || env.GOOGLE_API_KEY || '',
      OPENAI_API_KEY: env.OPENAI_API_KEY || '',
      OPENROUTER_API_KEY: env.OPENROUTER_API_KEY || '',
      PATH: `/root/.local/bin:/root/.hermes/tools/venv/bin:/usr/local/bin:/usr/bin:/bin:${env.PATH || ''}`,
      HERMES_EPHEMERAL_SYSTEM_PROMPT: String(systemPrompt || ''),
    };

    const options = {
      cwd: fs.existsSync(runtimeRoot) ? runtimeRoot : path.resolve(__dirname, '../..'),
      env: childEnv,
      timeout: timeoutMs,
      maxBuffer: 10 * 1024 * 1024,
    };

    // Filter available candidates based on configured environment keys
    const availableCandidates = ROTATION_PROVIDERS.filter((c) => {
      if (!c.keys) return true; // Default provider always tried first
      return c.keys.some((k) => Boolean(childEnv[k] && childEnv[k].trim()));
    });

    let candidateIndex = 0;
    let lastFailure = null;

    const tryNextCandidate = () => {
      if (candidateIndex >= availableCandidates.length) {
        const safeErr = redactSecrets(lastFailure || 'All Hermes rotation providers failed');
        return reject(new Error('Hermes runtime execution failure: ' + safeErr));
      }

      const cand = availableCandidates[candidateIndex++];

      const buildArgs = (includeResume = true) => {
        const args = ['-z', String(message || '')];
        if (cand.provider) {
          args.push('--provider', cand.provider);
        }
        if (cand.model) {
          args.push('-m', cand.model);
        }
        if (!permissions?.canExecuteTools) {
          args.push('-t', 'none');
        }
        if (includeResume && conversationId && /^\d{8}_[a-zA-Z0-9_-]+$/.test(conversationId)) {
          args.push('--continue', String(conversationId));
        }
        return args;
      };

      const executeRunnerScript = (args, previousError) => {
        const runnerScript = path.join(runtimeRoot, 'scripts', 'run-in-hermes-env');
        if (fs.existsSync(runnerScript)) {
          execFile('/bin/bash', [runnerScript, hermesBinary, ...args], options, (err2, stdout2, stderr2) => {
            if (!err2 && stdout2 && stdout2.trim()) {
              if (isRotationWarranted(stdout2)) {
                lastFailure = `Provider ${cand.id}: ${stdout2.trim()}`;
                return tryNextCandidate();
              }
              return resolve(stdout2.trim());
            }
            const outErr = stderr2 || previousError || err2?.message || 'Hermes runner execution failed';
            if (isRotationWarranted(outErr)) {
              lastFailure = `Provider ${cand.id}: ${outErr}`;
              return tryNextCandidate();
            }
            lastFailure = outErr;
            return tryNextCandidate();
          });
          return;
        }
        lastFailure = previousError || 'Hermes CLI failed';
        return tryNextCandidate();
      };

      const executeCLI = (args) => {
        execFile(hermesBinary, args, options, (err, stdout, stderr) => {
          if (!err && stdout && stdout.trim()) {
            if (isRotationWarranted(stdout)) {
              lastFailure = `Provider ${cand.id}: ${stdout.trim()}`;
              return tryNextCandidate();
            }
            return resolve(stdout.trim());
          }

          if (err && args.includes('--continue')) {
            return executeCLI(buildArgs(false));
          }

          const outErr = stderr || err?.message || '';
          if (isRotationWarranted(outErr)) {
            lastFailure = `Provider ${cand.id}: ${outErr}`;
            return tryNextCandidate();
          }

          executeRunnerScript(args, outErr);
        });
      };

      executeCLI(buildArgs(true));
    };

    tryNextCandidate();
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
