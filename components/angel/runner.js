'use strict';
/**
 * Angel runner: starts AI agents by itself when the board has work for them.
 *
 * Safety (this spends your AI accounts' time and money, so it is deliberately boxed in):
 *  - every agent is OFF until you switch it on (dashboard toggle or runners.json)
 *  - one run per agent at a time, a minimum gap between runs, and a cap on runs per hour
 *  - a task is attempted at most `maxAttemptsPerTask` times, then the runner gives up and says so on the board
 *  - runs are killed after `runTimeoutMinutes`; "Stop all agents" kills everything immediately
 *  - agents are told NOT to commit or push: they leave changes in the working tree for the manager to review
 *  - only commands written in runners.json can ever be started (never anything sent over HTTP)
 */
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const lib = require('./lib');

const configFile = () => require('./lib').stateFile('runners.json', 'ANGEL_RUNNERS_FILE');
const lockFile = () => configFile() + '.lock';
const runsDir = () => path.join(path.dirname(configFile()), 'runs');

const DEFAULTS = {
  pollSeconds: 8, minGapSeconds: 20, maxRunsPerHour: 6, runTimeoutMinutes: 30, maxAttemptsPerTask: 3, retryAfterMissingCommandMinutes: 5,
  agents: {
    antigravity: { enabled: false, command: 'agy', args: ['--mode', 'accept-edits', '--print={prompt}'], note: 'Log in once first: run "agy" and sign in. Headless runs also need allow-rules for commands in the Antigravity settings.' },
    claude: { enabled: false, command: 'claude', args: ['-p', '{prompt}', '--permission-mode', 'acceptEdits', '--allowedTools', 'Bash(node components/angel/angel.js:*)', 'Bash(node --check:*)', 'Bash(node tests/:*)', 'Bash(git status:*)', 'Bash(git diff:*)'], note: 'Needs the Claude Code command-line tool ("claude") on PATH.' },
    codex: { enabled: false, command: '', args: [], note: 'Codex runs in ChatGPT (cloud) and cannot be started from this computer. Give it tasks from angel/TASKS.md in the repo.' },
    hermes: { enabled: false, command: process.execPath, args: [path.join(__dirname, 'hermes_run.js'), '{prompt}'], note: 'Eden\'s brain: Hermes Agent on the server, reached through its API. Needs HERMES_API_URL and HERMES_API_KEY in .env (see README, Hermes section).' }
  }
};

function loadConfig() {
  let user = {};
  try { user = JSON.parse(fs.readFileSync(configFile(), 'utf8')); } catch { /* none yet: defaults apply */ }
  const cfg = { ...DEFAULTS, ...user, agents: {} };
  for (const id of new Set([...Object.keys(DEFAULTS.agents), ...Object.keys(user.agents || {})])) cfg.agents[id] = { ...(DEFAULTS.agents[id] || {}), ...((user.agents || {})[id] || {}) };
  return cfg;
}
function saveConfig(cfg) { fs.mkdirSync(path.dirname(configFile()), { recursive: true }); fs.writeFileSync(configFile(), JSON.stringify(cfg, null, 2)); }

// What work is waiting for this agent right now? (read-only: it never changes the board)
function pendingFor(board, id, attempts, maxAttempts) {
  const a = board.agents[id]; if (!a) return [];
  const done = (t) => (t.dependsOn || []).every((d) => board.tasks.find((x) => x.id === d)?.status === 'done');
  const isManager = /manager/i.test(a.role || '');
  const list = [
    ...board.tasks.filter((t) => t.status === 'open' && t.handoffTo === id && done(t)),
    ...board.tasks.filter((t) => t.status === 'claimed' && t.owner === id),
    ...(isManager ? board.tasks.filter((t) => t.status === 'review' && t.owner !== id) : [])
  ];
  return list.filter((t) => (attempts.get(id + '|' + t.id) || 0) < maxAttempts);
}

function buildPrompt(id) {
  return 'You are the "' + id + '" agent on the Angel task board for this repository (your current folder). Read AGENTS.md first. '
    + 'Then run: node components/angel/angel.js check ' + id + ' . Do the work it shows. '
    + 'This is an AUTOMATIC run: do NOT commit and do NOT push; leave your changes in the working tree for the manager to review. '
    + 'Never put secrets on the board. When a task is finished run: node components/angel/angel.js review ' + id + ' <task> "what you did, the files you changed, how you tested it". '
    + 'If you cannot finish, run: node components/angel/angel.js block ' + id + ' <task> "why". Then run check once more and stop.';
}

function create({ repoRoot = path.join(__dirname, '..', '..'), now = Date.now } = {}) {
  const state = {}; // id -> { running, pid, startedAt, lastRunAt, lastExit, lastError, blockedUntil, runs: [] }
  const attempts = new Map();
  let timer = null, owner = false;
  const st = (id) => (state[id] ||= { running: false, pid: null, startedAt: 0, lastRunAt: 0, lastExit: null, lastError: '', blockedUntil: 0, runs: [] });

  function takeLock() {
    try { const p = JSON.parse(fs.readFileSync(lockFile(), 'utf8')).pid; if (p && p !== process.pid) { process.kill(p, 0); return false; } } catch { /* no lock, or its owner is gone */ }
    fs.mkdirSync(path.dirname(lockFile()), { recursive: true }); fs.writeFileSync(lockFile(), JSON.stringify({ pid: process.pid })); return true;
  }

  function killTree(child) {
    if (!Number.isInteger(child?.pid) || child.pid <= 0) return;
    // Stop/disable paths hold an owned PID, not a ChildProcess instance.
    try { if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }); else process.kill(child.pid, 'SIGKILL'); } catch { /* already gone */ }
  }

  function launch(id, cfg, pending) {
    const s = st(id), a = cfg.agents[id];
    for (const t of pending) attempts.set(id + '|' + t.id, (attempts.get(id + '|' + t.id) || 0) + 1);
    s.lastRunAt = now(); s.runs.push(s.lastRunAt); s.running = true; s.lastError = '';
    fs.mkdirSync(runsDir(), { recursive: true });
    const logPath = path.join(runsDir(), id + '-' + new Date(s.lastRunAt).toISOString().replace(/[:.]/g, '-') + '.log');
    const log = fs.createWriteStream(logPath); let written = 0;
    const sink = (d) => { if (written < 1e6) { written += d.length; log.write(d); } };
    const prompt = buildPrompt(id);
    let child;
    try { child = spawn(a.command, (a.args || []).map((x) => String(x).replace('{prompt}', prompt)), { cwd: repoRoot, env: { ...process.env, ANGEL_AGENT: id }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); }
    catch (e) { s.running = false; s.lastError = e.message; log.end(); return; }
    s.pid = child.pid; s.startedAt = now();
    lib.apply('runlog', { text: 'started ' + id + ' for ' + pending.map((t) => t.id).join(', ') }, 'runner');
    child.stdout.on('data', sink); child.stderr.on('data', sink);
    const killer = setTimeout(() => { s.lastError = 'stopped after ' + cfg.runTimeoutMinutes + ' minutes'; killTree(child); }, cfg.runTimeoutMinutes * 60000);
    child.on('error', (e) => { clearTimeout(killer); s.running = false; s.pid = null; s.lastError = e.code === 'ENOENT' ? 'Command not found: ' + a.command + '. Install it or fix runners.json.' : e.message; s.blockedUntil = now() + cfg.retryAfterMissingCommandMinutes * 60000; log.end(); });
    child.on('close', (code) => {
      clearTimeout(killer); log.end(); s.running = false; s.pid = null; s.lastExit = code;
      if (code !== 0 && !s.lastError) s.lastError = 'exited with code ' + code + ' (see ' + path.basename(logPath) + ')';
      try { lib.apply('runlog', { text: id + ' finished (exit ' + code + ')' + (s.lastError ? ': ' + s.lastError : '') }, 'runner'); } catch { /* board busy: not critical */ }
    });
  }

  function tick() {
    const cfg = loadConfig(), board = lib.view(), t = now();
    for (const [id, a] of Object.entries(cfg.agents)) {
      const s = st(id);
      if (!a.enabled || !a.command || s.running || t < s.blockedUntil || t - s.lastRunAt < cfg.minGapSeconds * 1000) continue;
      s.runs = s.runs.filter((x) => t - x < 3600e3);
      if (s.runs.length >= cfg.maxRunsPerHour) { s.lastError = 'Hourly limit reached (' + cfg.maxRunsPerHour + ' runs). Raise maxRunsPerHour in runners.json if that is intended.'; continue; }
      // Tasks that used up their attempts get a clear message instead of silently looping.
      for (const task of board.tasks) {
        const k = id + '|' + task.id;
        if ((attempts.get(k) || 0) >= cfg.maxAttemptsPerTask && !attempts.has(k + '|said') && (task.owner === id || task.handoffTo === id)) {
          attempts.set(k + '|said', 1); lib.apply('note', { task: task.id, text: 'The automatic runner tried ' + cfg.maxAttemptsPerTask + ' times and stopped. Please check the agent, or say "check Angel" to it.' }, 'runner');
        }
      }
      const pending = pendingFor(board, id, attempts, cfg.maxAttemptsPerTask);
      if (pending.length) launch(id, cfg, pending);
    }
  }

  return {
    tick,
    start() { owner = takeLock(); if (!owner || timer) return owner; timer = setInterval(() => { try { tick(); } catch { /* keep polling */ } }, loadConfig().pollSeconds * 1000); timer.unref?.(); return true; },
    stopAll() { for (const s of Object.values(state)) s.blockedUntil = now() + 60000; this._kill(); },
    _kill() { for (const [id, s] of Object.entries(state)) if (s.running && s.pid) { s.lastError = 'stopped by you'; killTree({ pid: s.pid }); } },
    stop() { if (timer) clearInterval(timer); timer = null; this._kill(); try { if (owner) fs.unlinkSync(lockFile()); } catch { /* gone */ } owner = false; },
    setEnabled(id, enabled) { const cfg = loadConfig(); if (!cfg.agents[id]) throw new Error('Unknown agent "' + id + '".'); cfg.agents[id].enabled = !!enabled; saveConfig({ ...cfg }); if (!enabled) { const s = st(id); if (s.running && s.pid) killTree({ pid: s.pid }); } if (enabled) { st(id).blockedUntil = 0; st(id).lastError = ''; } return this.status(); },
    status() {
      const cfg = loadConfig(), t = now(), out = {};
      for (const [id, a] of Object.entries(cfg.agents)) { const s = st(id); out[id] = { enabled: !!a.enabled, running: s.running, lastRunAt: s.lastRunAt, lastExit: s.lastExit, lastError: s.lastError, runsLastHour: s.runs.filter((x) => t - x < 3600e3).length, maxRunsPerHour: cfg.maxRunsPerHour, command: a.command, note: a.note || '' }; }
      return { active: owner, agents: out };
    }
  };
}

module.exports = { create, loadConfig, pendingFor, buildPrompt, DEFAULTS };
