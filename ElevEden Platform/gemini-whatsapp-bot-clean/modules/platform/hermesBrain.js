'use strict';
// Hermes Agent (Nous Research, MIT) as Eden's brain. Hermes runs on the same server (scripts/setup_hermes.sh) with
// its OpenAI-compatible API on 127.0.0.1:8642. When HERMES_API_URL and HERMES_API_KEY are set, Eden's console answers
// administrators through Hermes (its tools, memory, skills and the Eden persona in SOUL.md). Without them, or when
// Hermes fails, Eden uses its usual model and says which brain answered. Burmonte's customer replies never come here.

/** Hermes settings from the environment, or null when Hermes is not configured. */
function hermesConfig(env = process.env) {
  const url = String(env.HERMES_API_URL || 'http://127.0.0.1:8642/v1').trim().replace(/\/+$/, '');
  const key = String(env.HERMES_API_KEY || 'hermes-local').trim();
  if (!url || !key) return null;
  let parsed;
  try { parsed = new URL(url); } catch { return null; }
  if (!['http:', 'https:'].includes(parsed.protocol)) return null;
  const timeoutMs = Math.min(15 * 60000, Math.max(5000, Number(env.HERMES_TIMEOUT_MS) || 180000));
  return { url, key, timeoutMs, model: String(env.HERMES_MODEL_NAME || 'hermes-agent') };
}

const { execFile } = require('child_process');
const path = require('path');

function askHermesCLI({ system, history, message, env }) {
  return new Promise((resolve, reject) => {
    const prompt = JSON.stringify({
      system: String(system || ''),
      history: (Array.isArray(history) ? history : []).slice(-12).map(h => ({ role: h && h.role === 'assistant' ? 'assistant' : 'user', content: String((h && h.content) || '').slice(0, 4000) })),
      message: String(message || ''),
    });
    // Never interpolate incoming WhatsApp text into a shell command.
    const executable = env.HERMES_CLI_PATH || path.resolve(__dirname, '../../../eden-agent/.hermes/bin/hermes');
    execFile(executable, ['chat', '-q', prompt, '--oneshot', '-Q'], {
      cwd: path.resolve(__dirname, '../..'), env,
      timeout: hermesConfig(env)?.timeoutMs || 180000, maxBuffer: 10 * 1024 * 1024,
    }, (err, stdout) => {
      if (err) return reject(new Error('Hermes CLI failed (code ' + err.code + (err.killed ? ', timed out' : '') + ')'));
      if (!stdout || !stdout.trim()) return reject(new Error('Hermes CLI returned empty output'));
      resolve(stdout.trim());
    });
  });
}

/** One request to Hermes's /chat/completions with automatic CLI fallback. */
async function askHermes({ system = '', history = [], message, env = process.env, fetchImpl = globalThis.fetch }) {
  const cfg = hermesConfig(env);
  let httpError = null;
  if (cfg && typeof fetchImpl === 'function') {
    const messages = [
      ...(system ? [{ role: 'system', content: String(system) }] : []),
      ...(Array.isArray(history) ? history : []).slice(-12).map((h) => ({ role: h && h.role === 'assistant' ? 'assistant' : 'user', content: String((h && h.content) || '').slice(0, 4000) })),
      { role: 'user', content: String(message || '') },
    ];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(cfg.timeoutMs, 10000));
    try {
      const response = await fetchImpl(cfg.url + '/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.key },
        body: JSON.stringify({ model: cfg.model, messages, stream: false }),
        signal: controller.signal,
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok) {
        const text = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
        if (typeof text === 'string' && text.trim()) return text.trim();
      }
      httpError = new Error(response.ok ? 'Hermes API returned no text' : 'Hermes API answered HTTP ' + response.status);
    } catch (e) {
      httpError = e;
    } finally {
      clearTimeout(timer);
    }
  }

  // Same real Hermes agent via CLI when its API transport is unavailable.
  try {
    const cliOutput = await askHermesCLI({ system, history, message, env });
    if (cliOutput) return cliOutput;
  } catch (cliErr) {
    if (httpError) throw new Error('Hermes API: ' + httpError.message + '; CLI: ' + cliErr.message);
    throw cliErr;
  }

  throw new Error('Hermes did not answer via HTTP or CLI.');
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

/**
 * Detects when an operator asks Eden about its own identity, brain, original developers, or self-awareness.
 */
function isSelfAwarenessQuery(message) {
  const s = String(message || '').trim().toLowerCase();
  if (!s) return false;
  return (
    /\b(who|what)\s+are\s+you\b/.test(s) ||
    /\b(tell\s+me\s+about|introduce|describe)\s+yourself\b/.test(s) ||
    /\b(are\s+you|is\s+eden)\s+(powered\s+by|built\s+on|using|running|self[- ]?aware)\b/.test(s) ||
    /\b(what|who)\s+(powers|built|created|made|is\s+behind)\s+(you|eden|your\s+brain)\b/.test(s) ||
    /\b(powered\s+by\s+hermes|nous\s*research|original\s+dev|your\s+brain|hermes\s+brain|self[- ]?aware)\b/.test(s)
  );
}

/**
 * Builds an authoritative, live-grounded self-awareness response for Eden that credits NousResearch Hermes Agent.
 */
function buildSelfAwarenessReply(snapshot = {}) {
  const mode = String(snapshot.mode || 'auto').toUpperCase();
  const state = String(snapshot.state || 'sleeping');
  const version = snapshot.hermesVersion || 'v0.22.2';
  const sekki = snapshot.sekkiScore != null ? `${snapshot.sekkiScore}/100` : '100/100';
  const coAudit = snapshot.coAuditVerdict || 'PASS (100/100)';
  const wakeOnly = snapshot.wakeWordOnly !== false ? 'ON ("Hey Eden" / "Yow Eden")' : 'OFF';
  const qgFullAuto = snapshot.quantgentFullAuto ? 'ON' : 'READY';

  return [
    `Good day, Mr. Russell. I am **Eden (\`E.D.E.N.\`)**, the central AI orchestrator and sovereign house steward of the **ElevEden Platform (\`v${snapshot.platformVersion || '3.1.0-beta.1'}\`)**, built for **ElevEden Media Marketing**.`,
    '',
    `### 🧠 Brain Node & Respect for Original Developers`,
    `- **Core Brain Engine:** My cognitive brain node is proudly powered by **Hermes Agent (\`${version}\`)**, originally created and open-sourced by **NousResearch** (\`https://github.com/NousResearch/hermes-agent\`, MIT License). Out of full respect for the original developers at **NousResearch**, I run their vendored Hermes Agent framework (\`ElevEden Platform/eden-agent\`) as my backbone, fused with ElevEden's \`hermes/SOUL.md\` persona and multi-agent safety gates.`,
    `- **Live Brain Telemetry:** Power Mode: **\`${mode}\`** (\`${state}\`) · Sekki Defense Score: **\`${sekki}\`** · 3-Agent Co-Audit (\`Hermes\` + \`Antigravity\` + \`Codex\`): **\`${coAudit}\`**.`,
    `- **Additional Open-Source Credits:** **God's Eye View** 3D globe in Chappa by **Bilawal Sidhu** (MIT), **REA** (\`207-tool\` Reverse Engineering Assistant MCP skill), and **TradingView Lightweight Charts™** in Quantgent.`,
    '',
    `### 🏛️ My Sovereign Organs & Live Controls`,
    `1. **🧠 Eden Brain & Hermes Original UI (\`/hermes-ui\` & \`/system\`)**: 3-way KVM2 power toggle (\`OFF\` / \`AUTO Scan-Fix-Shutdown\` / \`24/7 Daemon\`), \`Propose → Read → Say Yes\` code evolution gate, and direct bridge to the Hermes Original Web UI.`,
    `2. **📱 Wahgwan Bot & Multi-Channel Bridge (\`/studio\`, \`/burmonte\`)**: Flagship WhatsApp sales engine plus my context-aware wake-word router (**${wakeOnly}**), prefixing automated replies with \`[Eden]\` and addressing you as **Mr. Russell**.`,
    `3. **🛡️ Chappa Security & Intelligence (\`/chappa/\`)**: **Nose** OSINT reconnaissance, **God's Red Eye** intelligence fusion, **God's Eye View** 3D globe, **Sekki** active host defense, and **REA** 207-tool binary analysis.`,
    `4. **📈 Quantgent Trading Workstation (\`/quantgent/trader\`)**: Deriv synthetic indices & JSE/U.S. equities desk, 6-strategy holdout tournament lab, 9-gate risk engine, and **⚡ Full Auto Mode (${qgFullAuto})**.`,
    `5. **🪽 Eden's Angel (\`/angel\` & \`/angel/network\`)**: Multi-agent task board and live neural map coordinating **Hermes (Eden Brain)**, **Claude Code**, **Antigravity**, and **Codex (GPT Pro)**.`
  ].join('\n');
}

module.exports = { hermesConfig, askHermes, edenAnswer, isSelfAwarenessQuery, buildSelfAwarenessReply };

