'use strict';
/**
 * Angel — the shared task board every AI agent (Claude Code, Antigravity, Codex — the same agent as GPT Pro) checks.
 * State lives in one local file (board.json). Angel moved from the old bot folder to components/angel;
 * stateFile() keeps reading a board that is still in the old folder, so moving the code loses nothing. Every write takes a lock and
 * saves atomically, so several agents on the same computer can update it at the same time safely.
 * No network, no secrets: nothing here should ever contain a password or API key.
 */
const fs = require('fs');
const path = require('path');

// Where local state lives: an explicit environment path, else beside this code, else the old bot folder
// (where the live board stayed when Angel moved), else beside this code for a fresh start.
const LEGACY_DIR = path.join(__dirname, '..', '..', 'ElevEden Platform', 'gemini-whatsapp-bot-clean', 'angel');
function stateFile(name, envName) {
  if (envName && process.env[envName]) return process.env[envName];
  const here = path.join(__dirname, name), old = path.join(LEGACY_DIR, name);
  if (fs.existsSync(here) || !fs.existsSync(old)) return here;
  return old;
}
const boardFile = () => stateFile('board.json', 'ANGEL_BOARD');
const PRIORITY = ['low', 'normal', 'high'];
const LIMITS = { title: 140, detail: 4000, note: 2000, memory: 500, file: 200, role: 60, name: 40, device: 40 };
const MAX_AGENTS = 20, MAX_CLAIMED = 3, MAX_PLAN = 50, MAX_FILES = 20, MAX_MEMORY = 100;

// Starting roles are sensible guesses. Change them in the dashboard or with `angel agent`.
const SEED = {
  claude: { name: 'Claude Code', role: 'Builder & reviewer', device: 'this computer' },
  antigravity: { name: 'Antigravity', role: 'Builder', device: 'this computer' },
  codex: { name: 'Codex (GPT Pro)', role: 'Builder & researcher', device: 'cloud' }
};

const now = () => Date.now();
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function emptyBoard() {
  const agents = {};
  for (const [id, a] of Object.entries(SEED)) agents[id] = { id, ...a, status: 'idle', task: null, lastSeen: 0, note: '' };
  return { version: 1, createdAt: now(), updatedAt: now(), nextId: 1, agents, tasks: [], log: [], memory: [] };
}

function load() {
  const f = boardFile();
  if (!fs.existsSync(f)) return emptyBoard();
  try {
    const b = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (!b || typeof b !== 'object' || !b.agents || !Array.isArray(b.tasks)) throw new Error('shape');
    b.memory ||= []; b.log ||= [];
    return b;
  } catch {
    throw new Error('board.json is damaged. Fix it by hand, or delete it to start fresh: ' + f);
  }
}

function save(b) {
  const f = boardFile();
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(b, null, 2));
  for (let i = 0; ; i++) { // Windows can briefly refuse a rename while another process is reading
    try { fs.renameSync(tmp, f); return; } catch (e) { if (i >= 8 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e; sleep(15); }
  }
}

function lock() {
  const f = boardFile() + '.lock', end = now() + 5000;
  fs.mkdirSync(path.dirname(f), { recursive: true });
  for (;;) {
    try { fs.closeSync(fs.openSync(f, 'wx')); return f; }
    catch (e) {
      // Windows reports EPERM/EACCES/EBUSY (not EEXIST) while another process is deleting the lock file: wait and retry.
      if (!['EEXIST', 'EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      try { if (now() - fs.statSync(f).mtimeMs > 10000) fs.unlinkSync(f); } catch { /* another process already cleared it */ }
      if (now() > end) throw new Error('The board is busy. Try again in a moment.');
      sleep(25);
    }
  }
}

function mutate(fn) {
  const f = lock();
  try { const b = load(); const r = fn(b); refreshAgents(b); b.updatedAt = now(); save(b); return r; }
  finally { try { fs.unlinkSync(f); } catch { /* lock already gone */ } }
}

// ---------- validation helpers ----------
function text(v, max, label, required = true) {
  const s = String(v ?? '').trim();
  if (required && !s) throw new Error(label + ' is required.');
  if (s.length > max) throw new Error(label + ' is too long (max ' + max + ' characters).');
  return s;
}
function agentId(v) {
  const s = String(v ?? '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{1,23}$/.test(s)) throw new Error('Agent id must be 2-24 letters, numbers, - or _ (got "' + s + '").');
  return s;
}
function taskKey(v) {
  const m = String(v ?? '').trim().match(/^(?:t-?)?0*(\d{1,6})$/i);
  if (!m) throw new Error('Task id looks like T-001.');
  return 'T-' + String(m[1]).padStart(3, '0');
}
function ensureAgent(b, id) {
  if (id === 'you') return null;
  if (!b.agents[id]) {
    if (Object.keys(b.agents).length >= MAX_AGENTS) throw new Error('Too many agents on the board.');
    b.agents[id] = { id, name: id, role: 'Agent', device: 'unknown', status: 'idle', task: null, lastSeen: 0, note: '' };
  }
  return b.agents[id];
}
function findTask(b, key) {
  const id = taskKey(key), t = b.tasks.find((x) => x.id === id);
  if (!t) throw new Error('No task ' + id + '.');
  return t;
}
function record(b, t, by, action, note) {
  const e = { at: now(), by, action, text: note || '' };
  (t.history ||= []).push(e); if (t.history.length > 100) t.history.shift();
  b.log.unshift({ ...e, task: t.id, title: t.title }); if (b.log.length > 300) b.log.length = 300;
  t.updated = e.at;
}
const depsDone = (b, t) => (t.dependsOn || []).every((id) => b.tasks.find((x) => x.id === id)?.status === 'done');
function refreshAgents(b) {
  for (const a of Object.values(b.agents)) {
    const mine = b.tasks.filter((t) => t.owner === a.id && t.status === 'claimed');
    a.task = mine[0]?.id || null; a.status = mine.length ? 'working' : 'idle';
  }
}
const needOwner = (t, by) => { if (by !== 'you' && t.owner !== by) throw new Error(t.id + ' is not yours (owner: ' + (t.owner || 'nobody') + ').'); };

function fileList(v) {
  const raw = Array.isArray(v) ? v : String(v ?? '').split(',');
  const files = [...new Set(raw.map((f) => String(f).trim().replace(/\\/g, '/')).filter(Boolean))];
  if (files.length > MAX_FILES) throw new Error('At most ' + MAX_FILES + ' files per task.');
  for (const f of files) { if (f.length > LIMITS.file || f.startsWith('/') || /^[a-z]:/i.test(f) || f.split('/').includes('..')) throw new Error('Files must be paths inside the repo, like src/api.js (got "' + f.slice(0, 60) + '").'); }
  return files;
}
function newTask(b, a, by, extra = {}) {
  const priority = PRIORITY.includes(a.priority) ? a.priority : 'normal';
  const dependsOn = [...new Set((a.dependsOn || []).map(taskKey))];
  for (const d of dependsOn) findTask(b, d);
  const forAgent = a.for ? agentId(a.for) : null;
  if (forAgent) ensureAgent(b, forAgent);
  const t = { id: 'T-' + String(b.nextId++).padStart(3, '0'), title: text(a.title, LIMITS.title, 'Title'), detail: text(a.detail, LIMITS.detail, 'Detail', false),
    priority, roleNeeded: text(a.role, LIMITS.role, 'Role', false), files: fileList(a.files), handoffTo: forAgent, owner: null, status: 'open', dependsOn,
    created: now(), updated: now(), createdBy: by, history: [], ...extra };
  record(b, t, by, 'created', forAgent ? 'assigned to ' + forAgent : '');
  b.tasks.push(t);
  return t;
}

const rank = (a, t) => (t.handoffTo === a.id ? 0 : 2) + ((t.roleNeeded && a.role.toLowerCase().includes(t.roleNeeded.toLowerCase())) ? 0 : 1);
const prio = (t) => PRIORITY.indexOf(t.priority);

// ---------- the operations (used by the CLI and the dashboard) ----------
function apply(op, a = {}, byRaw = 'you') {
  const by = byRaw === 'you' || byRaw === 'runner' ? byRaw : agentId(byRaw);
  if (by === 'runner' && !['note', 'runlog'].includes(op)) throw new Error('The runner can only write notes and run logs.');
  return mutate((b) => {
    if (by !== 'you' && by !== 'runner') { const me = ensureAgent(b, by); me.lastSeen = now(); }
    switch (op) {
      case 'check': {
        const me = ensureAgent(b, by);
        const open = b.tasks.filter((t) => t.status === 'open' && (!t.handoffTo || t.handoffTo === by) && depsDone(b, t))
          .sort((x, y) => rank(me, x) - rank(me, y) || prio(y) - prio(x) || x.id.localeCompare(y.id));
        return { agent: { ...me }, mine: b.tasks.filter((t) => t.owner === by && ['claimed', 'blocked', 'review'].includes(t.status)),
          open, waiting: b.tasks.filter((t) => t.status === 'open' && !depsDone(b, t)),
          toReview: b.tasks.filter((t) => t.status === 'review' && t.owner !== by).slice(0, 10), memory: b.memory.slice(-8), others: Object.values(b.agents).filter((x) => x.id !== by).map((x) => ({ id: x.id, name: x.name, role: x.role, task: x.task })) };
      }
      case 'heartbeat': { const me = ensureAgent(b, by); if (a.note !== undefined) me.note = text(a.note, 200, 'Note', false); return { ok: true }; }
      case 'goal': { // the user types what they want; a manager agent turns it into a better plan and delegates
        if (by !== 'you') throw new Error('Goals come from you. Agents add tasks or plans.');
        const body = text(a.text, LIMITS.detail - 600, 'Goal');
        let mgr = a.manager ? agentId(a.manager) : Object.values(b.agents).find((x) => /manager/i.test(x.role))?.id || 'claude';
        ensureAgent(b, mgr);
        const instructions = 'GOAL FROM THE USER. Read it, work out what is unclear or missing, and write a BETTER plan than the one below. '
          + 'Then claim this task, create the plan with "node angel/angel.js plan <you> plan.json" (assign each task to the right agent by role, '
          + 'with clear detail and the files it touches), and mark this task done with a short summary. Do not start building before the plan is on the board.';
        const t = newTask(b, { title: 'Goal: ' + body.split('\n')[0].slice(0, 120), priority: 'high', role: 'Manager', for: mgr,
          detail: instructions + '\n\nWHAT THE USER ASKED FOR:\n' + body }, by, { kind: 'goal' });
        return t;
      }
      case 'runlog': { b.log.unshift({ at: now(), by: 'runner', task: '', title: '', action: 'ran', text: text(a.text, LIMITS.note, 'Text') }); if (b.log.length > 300) b.log.length = 300; return { ok: true }; }
      case 'remember': { const m = { at: now(), by, text: text(a.text, LIMITS.memory, 'Memory') }; b.memory.push(m); if (b.memory.length > MAX_MEMORY) b.memory.shift(); b.log.unshift({ at: m.at, by, task: '', title: '', action: 'remembered', text: m.text }); return m; }
      case 'add': return newTask(b, a, by);
      case 'plan': {
        const items = a.tasks;
        if (!Array.isArray(items) || !items.length) throw new Error('A plan needs a list of tasks.');
        if (items.length > MAX_PLAN) throw new Error('A plan can have at most ' + MAX_PLAN + ' tasks.');
        const made = [];
        items.forEach((it, i) => {
          const after = (it.after || []).map((n) => { if (!Number.isInteger(n) || n < 0 || n >= i) throw new Error('Task ' + (i + 1) + ': "after" must point to an earlier task in the plan.'); return made[n].id; });
          made.push(newTask(b, { ...it, dependsOn: [...(it.dependsOn || []), ...after] }, by));
        });
        return made;
      }
      case 'claim': {
        if (by === 'you') throw new Error('Only an agent can claim a task.');
        const t = findTask(b, a.task);
        if (t.status !== 'open') throw new Error(t.id + ' is ' + t.status + (t.owner ? ' (owner: ' + t.owner + ')' : '') + ', so it cannot be claimed.');
        if (t.handoffTo && t.handoffTo !== by) throw new Error(t.id + ' was handed to ' + t.handoffTo + '.');
        if (!depsDone(b, t)) throw new Error(t.id + ' is waiting on ' + t.dependsOn.filter((d) => b.tasks.find((x) => x.id === d)?.status !== 'done').join(', ') + '.');
        if (b.tasks.filter((x) => x.owner === by && x.status === 'claimed').length >= MAX_CLAIMED) throw new Error('You already hold ' + MAX_CLAIMED + ' tasks. Finish one first.');
        // Two agents editing the same file at once is how commits collide, so warn when claimed work overlaps.
        const warnings = [];
        for (const o of b.tasks) if (o !== t && o.owner && o.owner !== by && o.status === 'claimed') {
          const shared = (t.files || []).filter((f) => (o.files || []).includes(f));
          if (shared.length) warnings.push(o.id + ' (' + o.owner + ') also touches ' + shared.join(', ') + '. Coordinate with them before editing, and commit only your own files.');
        }
        t.owner = by; t.status = 'claimed'; t.handoffTo = null; record(b, t, by, 'claimed', text(a.text, LIMITS.note, 'Note', false)); return { ...t, warnings };
      }
      case 'note': { const t = findTask(b, a.task); record(b, t, by, 'note', text(a.text, LIMITS.note, 'Note')); return t; }
      case 'review': { const t = findTask(b, a.task); needOwner(t, by); if (t.status !== 'claimed') throw new Error(t.id + ' is ' + t.status + '.'); t.status = 'review'; record(b, t, by, 'review', text(a.text, LIMITS.note, 'What you did')); return t; }
      case 'done': { const t = findTask(b, a.task); needOwner(t, by); if (!['claimed', 'review'].includes(t.status)) throw new Error(t.id + ' is ' + t.status + '.'); t.status = 'done'; record(b, t, by, 'done', text(a.text, LIMITS.note, 'What you did')); return t; }
      case 'block': { const t = findTask(b, a.task); needOwner(t, by); t.status = 'blocked'; record(b, t, by, 'blocked', text(a.text, LIMITS.note, 'Why it is blocked')); return t; }
      case 'release': { const t = findTask(b, a.task); needOwner(t, by); t.owner = null; t.status = 'open'; record(b, t, by, 'released', text(a.text, LIMITS.note, 'Note', false)); return t; }
      case 'handoff': {
        const t = findTask(b, a.task); needOwner(t, by);
        const to = agentId(a.to); ensureAgent(b, to);
        t.owner = null; t.status = 'open'; t.handoffTo = to; record(b, t, by, 'handoff', 'to ' + to + ': ' + text(a.text, LIMITS.note, 'Handoff note')); return t;
      }
      case 'approve': { // someone other than the owner checks the work
        const t = findTask(b, a.task);
        if (t.status !== 'review') throw new Error(t.id + ' is not waiting for review.');
        if (by !== 'you' && t.owner === by) throw new Error('You cannot approve your own work.');
        t.status = 'done'; record(b, t, by, 'approved', text(a.text, LIMITS.note, 'Note', false)); return t;
      }
      case 'reject': {
        const t = findTask(b, a.task);
        if (t.status !== 'review') throw new Error(t.id + ' is not waiting for review.');
        if (by !== 'you' && t.owner === by) throw new Error('You cannot reject your own work.');
        t.status = 'claimed'; record(b, t, by, 'sent back', text(a.text, LIMITS.note, 'What needs fixing')); return t;
      }
      case 'assign': { if (by !== 'you') throw new Error('Only you can assign from the dashboard. Agents use handoff.'); const t = findTask(b, a.task); if (t.status !== 'open') throw new Error(t.id + ' is ' + t.status + '.'); const to = a.to ? agentId(a.to) : null; if (to) ensureAgent(b, to); t.handoffTo = to; record(b, t, by, 'assigned', to ? 'to ' + to : 'to anyone'); return t; }
      case 'reopen': { if (by !== 'you') throw new Error('Only you can reopen a task.'); const t = findTask(b, a.task); t.owner = null; t.status = 'open'; record(b, t, by, 'reopened', ''); return t; }
      case 'remove': { if (by !== 'you') throw new Error('Only you can delete a task.'); const t = findTask(b, a.task); b.tasks = b.tasks.filter((x) => x !== t); b.log.unshift({ at: now(), by, task: t.id, title: t.title, action: 'deleted', text: '' }); return { removed: t.id }; }
      case 'setAgent': {
        const id = agentId(a.id); if (by !== 'you' && by !== id) throw new Error('You can only edit your own agent entry.');
        const me = ensureAgent(b, id);
        if (a.name !== undefined) me.name = text(a.name, LIMITS.name, 'Name'); if (a.role !== undefined) me.role = text(a.role, LIMITS.role, 'Role'); if (a.device !== undefined) me.device = text(a.device, LIMITS.device, 'Device');
        return { ...me };
      }
      default: throw new Error('Unknown action "' + op + '".');
    }
  });
}

// Read-only view for the dashboard. Presence is worked out from when each agent last checked in.
function view() {
  const b = load(), t = now();
  for (const a of Object.values(b.agents)) a.presence = !a.lastSeen ? 'never' : t - a.lastSeen < 5 * 60e3 ? 'active' : t - a.lastSeen < 20 * 60e3 ? 'idle' : 'offline';
  return b;
}

// A plain-text snapshot other tools (or cloud agents reading the repo) can read.
function exportMarkdown() {
  const b = view(), L = ['# Angel task board', '', '_Snapshot ' + new Date(b.updatedAt).toISOString() + '. The live board is angel/board.json (local)._', '', '## Agents', '', '| Agent | Role | Device | Working on |', '| --- | --- | --- | --- |'];
  for (const a of Object.values(b.agents)) L.push('| ' + a.name + ' | ' + a.role + ' | ' + a.device + ' | ' + (a.task || '-') + ' |');
  L.push('', '## Tasks', '', '| ID | Status | Priority | Owner | Title |', '| --- | --- | --- | --- | --- |');
  for (const t of b.tasks) L.push('| ' + t.id + ' | ' + t.status + ' | ' + t.priority + ' | ' + (t.owner || t.handoffTo || '-') + ' | ' + t.title.replace(/\|/g, '/') + ' |');
  // Full details for unfinished work, so an agent that cannot reach the live board (Codex in ChatGPT) can still do the job.
  const live = b.tasks.filter((t) => t.status !== 'done');
  if (live.length) {
    L.push('', '## Task details (unfinished work)');
    for (const t of live) {
      L.push('', '### ' + t.id + ' — ' + t.title, '', '- Status: ' + t.status + ' · Priority: ' + t.priority + ' · For: ' + (t.owner || t.handoffTo || 'anyone') + (t.roleNeeded ? ' · Role: ' + t.roleNeeded : ''));
      if (t.dependsOn && t.dependsOn.length) L.push('- Wait for: ' + t.dependsOn.join(', '));
      if (t.files && t.files.length) L.push('- Files: ' + t.files.join(', '));
      L.push('', t.detail || '(no details)');
    }
  }
  if (b.memory && b.memory.length) { L.push('', '## Shared memory', ''); for (const m of b.memory.slice(-15)) L.push('- ' + m.text + ' (' + m.by + ')'); }
  return L.join('\n') + '\n';
}

module.exports = { apply, view, exportMarkdown, boardFile, stateFile, PRIORITY, LIMITS };
