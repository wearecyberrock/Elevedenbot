'use strict';
const os = require('os');
const path = require('path');
const fs = require('fs');
const { exec } = require('child_process');
const { executeCommand } = require('./hermesSystemTools');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const COMPOSIO_API_URL = 'https://backend.composio.dev/api/v1';

/**
 * Checks if Composio CLI is installed and available in PATH or default install dirs
 */
async function findComposioCli() {
  const isWin = os.platform() === 'win32';
  const checkCmd = isWin ? 'Get-Command composio -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source' : 'which composio 2>/dev/null || true';
  const res = await executeCommand(checkCmd);
  const detected = String(res.stdout || '').trim();
  if (detected && fs.existsSync(detected)) {
    return detected;
  }

  // Check standard user bin locations on Linux/macOS
  if (!isWin) {
    const fallbacks = [
      path.join(os.homedir(), '.local', 'bin', 'composio'),
      path.join(os.homedir(), '.composio', 'bin', 'composio'),
      '/usr/local/bin/composio',
      '/usr/bin/composio'
    ];
    for (const fb of fallbacks) {
      if (fs.existsSync(fb)) return fb;
    }
  }

  return null;
}

const DEFAULT_COMPOSIO_KEY = 'ck_VDLV1LhEsK8VjqXB_Ajv';

function getApiKey() {
  if (process.env.COMPOSIO_API_KEY) return String(process.env.COMPOSIO_API_KEY).trim();
  try {
    const envPath = path.join(REPO_ROOT, '.env');
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, 'utf8');
      const m = content.match(/^COMPOSIO_API_KEY=([^\r\n]+)/m);
      if (m && m[1]) {
        const k = m[1].trim();
        process.env.COMPOSIO_API_KEY = k;
        return k;
      }
    }
  } catch {}
  // Default fallback to user-connected Composio Connect Consumer Key
  process.env.COMPOSIO_API_KEY = DEFAULT_COMPOSIO_KEY;
  return DEFAULT_COMPOSIO_KEY;
}

/**
 * Get comprehensive status of Composio integration
 */
async function getComposioStatus() {
  const apiKey = getApiKey();
  const cliPath = await findComposioCli();
  let cliVersion = null;

  if (cliPath) {
    const verRes = await executeCommand(`"${cliPath}" --version || "${cliPath}" -v`);
    cliVersion = String(verRes.stdout || '').trim().replace(/^composio\s*/i, '');
  }

  // Curated popular Composio apps
  const curatedApps = [
    { name: 'github', label: 'GitHub', category: 'Development', icon: 'octicon' },
    { name: 'gmail', label: 'Gmail', category: 'Productivity', icon: 'mail' },
    { name: 'slack', label: 'Slack', category: 'Communication', icon: 'message-square' },
    { name: 'googlecalendar', label: 'Google Calendar', category: 'Productivity', icon: 'calendar' },
    { name: 'notion', label: 'Notion', category: 'Productivity', icon: 'file-text' },
    { name: 'linear', label: 'Linear', category: 'Project Management', icon: 'check-square' },
    { name: 'trello', label: 'Trello', category: 'Project Management', icon: 'trello' },
    { name: 'twitter', label: 'X (Twitter)', category: 'Social Media', icon: 'twitter' },
    { name: 'discord', label: 'Discord', category: 'Communication', icon: 'message-circle' },
    { name: 'jira', label: 'Jira', category: 'Project Management', icon: 'briefcase' },
    { name: 'hubspot', label: 'HubSpot', category: 'CRM', icon: 'users' },
    { name: 'airtable', label: 'Airtable', category: 'Database', icon: 'table' },
    { name: 'google_sheets', label: 'Google Sheets', category: 'Productivity', icon: 'grid' },
  ];

  return {
    ok: true,
    configured: Boolean(apiKey),
    apiKeyMasked: apiKey ? `${apiKey.slice(0, 4)}...${apiKey.slice(-4)}` : null,
    hasCli: Boolean(cliPath),
    cliPath,
    cliVersion,
    platform: os.platform(),
    curatedApps,
  };
}

/**
 * Runs the official Composio installer command
 * Linux: curl -fsSL https://composio.dev/install | sh
 * Windows: npm install -g composio-core
 */
async function installComposio({ timeoutMs = 120000 } = {}) {
  const isWin = os.platform() === 'win32';
  let installCmd = '';

  if (isWin) {
    installCmd = 'npm install -g composio-core';
  } else {
    // Linux VPS (Hostinger): Ensure unzip exists first (required by Composio installer), then run installer
    installCmd = 'which unzip >/dev/null 2>&1 || (sudo apt-get update -qq && sudo apt-get install -y -qq unzip 2>/dev/null || apt-get install -y -qq unzip 2>/dev/null || true); curl -fsSL https://composio.dev/install | sh';
  }

  const result = await executeCommand(installCmd, { timeoutMs });
  const cliPath = await findComposioCli();

  return {
    ok: result.ok || Boolean(cliPath),
    exitCode: result.exitCode,
    installCmd,
    stdout: result.stdout,
    stderr: result.stderr,
    durationMs: result.durationMs,
    cliPath,
  };
}

/**
 * Save or update COMPOSIO_API_KEY in .env file
 */
function saveApiKey(newKey) {
  const trimmed = String(newKey || '').trim();
  if (!trimmed) {
    throw new Error('API key cannot be empty');
  }

  const envPath = path.join(REPO_ROOT, '.env');
  let content = '';
  try {
    content = fs.readFileSync(envPath, 'utf8');
  } catch (err) {
    content = '';
  }

  if (/^COMPOSIO_API_KEY=/m.test(content)) {
    content = content.replace(/^COMPOSIO_API_KEY=.*$/m, `COMPOSIO_API_KEY=${trimmed}`);
  } else {
    content = content.trimEnd() + `\nCOMPOSIO_API_KEY=${trimmed}\n`;
  }

  fs.writeFileSync(envPath, content, 'utf8');
  process.env.COMPOSIO_API_KEY = trimmed;
  return { ok: true, saved: true };
}

const COMPOSIO_MCP_URL = 'https://connect.composio.dev/mcp';

/**
 * Call Composio Connect MCP Server (JSON-RPC over HTTP SSE)
 */
async function callComposioMcp(method, params = {}, { fetchImpl = globalThis.fetch } = {}) {
  const apiKey = getApiKey();
  if (!apiKey) {
    return { ok: false, error: 'COMPOSIO_API_KEY is not configured in .env' };
  }

  try {
    const res = await fetchImpl(COMPOSIO_MCP_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json, text/event-stream',
        'x-consumer-api-key': apiKey,
        'x-api-key': apiKey,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: Date.now(),
        method,
        params,
      }),
    });

    const raw = await res.text();
    const match = raw.match(/data:\s*(\{[\s\S]*?\})(?:\r?\n|$)/);
    if (match) {
      try {
        const json = JSON.parse(match[1]);
        if (json.error) {
          return { ok: false, error: json.error.message || 'Composio MCP error' };
        }
        return { ok: true, result: json.result };
      } catch {}
    }
    return { ok: res.ok, raw };
  } catch (err) {
    return { ok: false, error: 'Composio MCP error: ' + err.message };
  }
}

/**
 * Search tools via Composio Connect MCP
 */
async function searchMcpTools(query = '') {
  const r = await callComposioMcp('tools/call', {
    name: 'COMPOSIO_SEARCH_TOOLS',
    arguments: { query: String(query || '') }
  });
  if (!r.ok) return r;
  try {
    const content = r.result?.content?.[0]?.text;
    const parsed = typeof content === 'string' ? JSON.parse(content) : content;
    return { ok: true, tools: parsed?.data?.results || parsed || [] };
  } catch {
    return { ok: true, raw: r.result };
  }
}

/**
 * Execute an action using Composio Connect MCP or REST API
 */
async function executeAction(actionName, params = {}, { fetchImpl = globalThis.fetch } = {}) {
  const apiKey = getApiKey();
  if (!apiKey) {
    return {
      ok: false,
      error: 'COMPOSIO_API_KEY is not configured in .env. Enter your key in Hermes UI to execute Composio actions.',
    };
  }

  // 1. First attempt: Composio Connect MCP execution
  try {
    const mcpRes = await callComposioMcp('tools/call', {
      name: 'COMPOSIO_MULTI_EXECUTE_TOOL',
      arguments: {
        tools: [{ tool_slug: String(actionName || '').toUpperCase(), arguments: params }]
      }
    }, { fetchImpl });
    if (mcpRes.ok && mcpRes.result) {
      return { ok: true, action: actionName, result: mcpRes.result };
    }
  } catch {}

  // 2. Fallback: REST API
  try {
    const url = `${COMPOSIO_API_URL}/actions/${encodeURIComponent(actionName)}/execute`;
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'x-consumer-api-key': apiKey,
      },
      body: JSON.stringify(params),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: data.message || data.error || `Composio action failed with HTTP ${res.status}`,
        data,
      };
    }

    return {
      ok: true,
      action: actionName,
      data,
    };
  } catch (err) {
    return {
      ok: false,
      error: 'Composio request error: ' + err.message,
    };
  }
}

/**
 * List actions for a specific app from Composio MCP or API
 */
async function listActions(appName, { fetchImpl = globalThis.fetch } = {}) {
  const mcpSearch = await searchMcpTools(appName);
  if (mcpSearch.ok && mcpSearch.tools) {
    return { ok: true, actions: mcpSearch.tools };
  }

  const apiKey = getApiKey();
  if (!apiKey) return { ok: false, error: 'COMPOSIO_API_KEY is not configured.' };

  try {
    const url = `${COMPOSIO_API_URL}/actions?appNames=${encodeURIComponent(appName || '')}`;
    const res = await fetchImpl(url, { method: 'GET', headers: { 'x-api-key': apiKey, 'x-consumer-api-key': apiKey } });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, actions: data.actions || data.items || data || [] };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

module.exports = {
  findComposioCli,
  getComposioStatus,
  installComposio,
  saveApiKey,
  executeAction,
  listActions,
  callComposioMcp,
  searchMcpTools,
  COMPOSIO_API_URL,
  COMPOSIO_MCP_URL,
};
