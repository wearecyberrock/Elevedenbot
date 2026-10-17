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
  return '';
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
    // Linux VPS (Hostinger): official curl installer
    installCmd = 'curl -fsSL https://composio.dev/install | sh';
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

/**
 * Execute an action using Composio REST API
 */
async function executeAction(actionName, params = {}, { fetchImpl = globalThis.fetch } = {}) {
  const apiKey = getApiKey();
  if (!apiKey) {
    return {
      ok: false,
      error: 'COMPOSIO_API_KEY is not configured in .env. Enter your key in Hermes UI or Settings to execute Composio actions.',
    };
  }

  try {
    const url = `${COMPOSIO_API_URL}/actions/${encodeURIComponent(actionName)}/execute`;
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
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
 * List actions for a specific app from Composio API
 */
async function listActions(appName, { fetchImpl = globalThis.fetch } = {}) {
  const apiKey = getApiKey();
  if (!apiKey) {
    return { ok: false, error: 'COMPOSIO_API_KEY is not configured.' };
  }

  try {
    const url = `${COMPOSIO_API_URL}/actions?appNames=${encodeURIComponent(appName || '')}`;
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: { 'x-api-key': apiKey }
    });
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
  COMPOSIO_API_URL,
};
