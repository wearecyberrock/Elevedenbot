'use strict';
/**
 * Hermes Code Change Proposals:
 * Before Hermes changes any code on the server, it must submit what it plans to do as a Proposal.
 * Each proposal is:
 *  1) Written to angel/PROPOSALS.md (and optionally committed/pushed to Git so the owner can read it in Git),
 *  2) Shown in Agent Evolution -> Eden Proposal Output in the dashboard (where the owner can read and click Yes / No),
 *  3) Linked to a "review" task on the Angel board (so it also appears in Angel Network's Proposals tab).
 *
 * Hermes is never allowed to approve its own proposal or touch protected data/secret files.
 * Only after the owner approves ("says Yes") is Hermes authorized to apply the change on the server,
 * run the tests, commit/push, and restart eleveden.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const angelLib = require('./angelHome').requireAngel('lib');
const { askHermes, hermesConfig } = require('./hermesBrain');
const { atomicWriteJson, checkAngelFileCollisions } = require('./liveHardeningGuard');

const FORBIDDEN_PATTERNS = [
  /^\.env($|\.)/i,
  /(^|\/)\.env($|\.)/i,
  /^config\/gemini-fallback\.env$/i,
  /^data(\/|$)/i,
  /^sessions(\/|$)/i,
  /^sessions_backup(\/|$)/i,
  /^chat_memory\.json$/i,
  /^contacts\.json$/i,
  /^angel\/board\.json$/i,
  /^components\/angel\/board\.json$/i,
  /(^|\/)\.git(\/|$)/i,
];

const proposalsFile = () => process.env.HERMES_PROPOSALS_FILE || path.join(__dirname, '..', '..', 'data', 'hermes-proposals.json');
const proposalsMarkdownFile = () => process.env.HERMES_PROPOSALS_MD || path.join(require('./angelHome').angelHome(), 'PROPOSALS.md');

function cleanText(v, max, label, required = true) {
  const s = String(v ?? '').trim();
  if (required && !s) throw new Error(label + ' is required.');
  if (s.length > max) throw new Error(label + ' is too long (max ' + max + ' characters).');
  return s;
}

function validateFiles(rawFiles) {
  const list = Array.isArray(rawFiles) ? rawFiles : String(rawFiles ?? '').split(',');
  const files = [...new Set(list.map((f) => String(f).trim().replace(/\\/g, '/').replace(/^\.\//, '')).filter(Boolean))];
  if (!files.length) throw new Error('List at least one file that the proposal will change.');
  if (files.length > 20) throw new Error('A proposal can touch at most 20 files.');
  for (const f of files) {
    if (f.length > 200 || f.includes('\0') || f.startsWith('/') || /^[a-z]:/i.test(f) || f.split('/').some(part => part === '..' || part === '.')) {
      throw new Error('Files must be relative paths inside the repository (got "' + f.slice(0, 60) + '").');
    }
    if (FORBIDDEN_PATTERNS.some((re) => re.test(f))) {
      throw new Error('Protected file "' + f + '" can never be modified by Hermes.');
    }
  }
  return files;
}

function loadStore() {
  const f = proposalsFile();
  let raw;
  try { raw = fs.readFileSync(f, 'utf8'); }
  catch (e) {
    if (e.code === 'ENOENT') return { version: 1, nextId: 1, proposals: [] };
    throw new Error('Cannot read Hermes proposals; existing file left unchanged.');
  }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.proposals) || !Number.isSafeInteger(parsed.nextId) || parsed.nextId < 1) throw new Error('shape');
    return parsed;
  } catch {
    throw new Error('Hermes proposals file is damaged; restore its backup before continuing. Existing file left unchanged.');
  }
}

function saveStore(store) {
  const file = proposalsFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const owner = fs.statSync(path.dirname(file));
  atomicWriteJson(file, store);
  // Root CLI writes must not lock the service out of its own private metadata.
  // Match the state directory owner; never follow a replacement symlink as root.
  if (process.getuid?.() === 0) {
    for (const target of [file, file + '.bak']) {
      let fd;
      try {
        fd = fs.openSync(target, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
        if (!fs.fstatSync(fd).isFile()) throw new Error('Invalid proposal metadata file.');
        fs.fchownSync(fd, owner.uid, owner.gid);
        fs.fchmodSync(fd, 0o600);
      } catch (error) { if (error.code !== 'ENOENT') throw error; }
      finally { if (fd !== undefined) fs.closeSync(fd); }
    }
  }
  try { writeMarkdown(store); }
  catch (error) {
    // Git may own the documentation checkout; persisted approval state remains
    // authoritative. A documentation permission error must not lose approval.
    if (!['EACCES', 'EPERM'].includes(error.code)) throw error;
  }
}

function renderMarkdown(store = loadStore()) {
  const lines = [
    '# Eden / Hermes Code Change Proposals',
    '',
    '_Before Hermes changes any code on the server, its plan is written here and in the Agent Evolution / Angel Proposals dashboard so the owner can read it and say Yes (Approve) or No (Reject)._',
    '',
  ];
  if (!store.proposals.length) {
    lines.push('No code change proposals yet.', '');
    return lines.join('\n');
  }
  lines.push('| ID | Status | By | Title | Files | Task |', '| --- | --- | --- | --- | --- | --- |');
  for (const p of store.proposals) {
    lines.push('| ' + p.id + ' | ' + p.status + ' | ' + p.by + ' | ' + p.title.replace(/\|/g, '/') + ' | `' + p.files.join('`, `') + '` | ' + (p.taskId || '-') + ' |');
  }
  for (const p of store.proposals) {
    lines.push(
      '',
      '## ' + p.id + ' — ' + p.title,
      '',
      '- **Status:** `' + p.status + '`' + (p.decidedBy ? ' (by ' + p.decidedBy + ' at ' + new Date(p.decidedAt).toISOString() + ')' : ''),
      '- **Proposed by:** `' + p.by + '` at ' + new Date(p.createdAt).toISOString(),
      '- **Angel task:** ' + (p.taskId || 'none'),
      '- **Files to change:** `' + p.files.join('`, `') + '`',
      '- **Tests to run:** `' + p.tests + '`',
      '',
      '### What Hermes plans to do',
      '',
      p.plan
    );
    if (p.decisionNote) lines.push('', '### Owner note', '', p.decisionNote);
    if (p.executionResult) lines.push('', '### Execution result', '', p.executionResult);
  }
  lines.push('');
  return lines.join('\n');
}

function writeMarkdown(store = loadStore()) {
  const mdFile = proposalsMarkdownFile();
  fs.mkdirSync(path.dirname(mdFile), { recursive: true });
  fs.writeFileSync(mdFile, renderMarkdown(store));
}

function pushProposalToGit({ repoRoot = path.join(__dirname, '..', '..'), proposalId }) {
  try {
    const mdRel = path.relative(repoRoot, proposalsMarkdownFile()).replace(/\\/g, '/');
    const tasksFile = path.join(path.dirname(angelLib.boardFile()), 'TASKS.md');
    fs.writeFileSync(tasksFile, angelLib.exportMarkdown());
    const tasksRel = path.relative(repoRoot, tasksFile).replace(/\\/g, '/');
    execFileSync('git', ['add', '--', mdRel, tasksRel], { cwd: repoRoot, stdio: 'pipe', timeout: 10000 });
    execFileSync('git', ['commit', '-m', `docs(hermes): proposal ${proposalId} awaiting owner approval`], { cwd: repoRoot, stdio: 'pipe', timeout: 10000 });
    execFileSync('git', ['push', 'origin', 'HEAD'], { cwd: repoRoot, stdio: 'pipe', timeout: 25000 });
    return { pushed: true };
  } catch (e) {
    return { pushed: false, error: String(e.message || e).slice(0, 200) };
  }
}

/**
 * Create a code change proposal BEFORE Hermes touches server code.
 */
function propose({ title, files, plan, tests = 'npm test', by = 'hermes', gitPush = false, repoRoot } = {}) {
  const cleanBy = String(by || 'hermes').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{1,23}$/.test(cleanBy)) throw new Error('Invalid agent id "' + cleanBy + '".');
  const cleanTitle = cleanText(title, 140, 'Proposal title');
  const cleanFiles = validateFiles(files);
  const cleanPlan = cleanText(plan, 3200, 'Proposal plan');
  const cleanTests = cleanText(tests, 300, 'Test command');

  const store = loadStore();
  const id = 'P-' + String(store.nextId++).padStart(3, '0');
  const now = Date.now();

  // Also register on the Angel board in "review" state so it appears in Angel Network -> Proposals.
  let taskId = null;
  try {
    const t = angelLib.apply('add', {
      title: `[Proposal ${id}] ${cleanTitle}`.slice(0, 140),
      detail: `PROPOSAL ${id} (awaiting owner approval before changing server code)\n\nFiles: ${cleanFiles.join(', ')}\nTests: ${cleanTests}\n\nWhat Hermes plans to do:\n${cleanPlan}`,
      priority: 'high',
      role: 'Builder',
      for: cleanBy,
      files: cleanFiles,
    }, cleanBy);
    angelLib.apply('claim', { task: t.id, text: 'Prepared server code change proposal ' + id }, cleanBy);
    angelLib.apply('review', {
      task: t.id,
      text: `PROPOSAL ${id} — Waiting for your YES before changing server code.\nPlan: ${cleanPlan}\nFiles: ${cleanFiles.join(', ')}\nTests to run after approval: ${cleanTests}`,
    }, cleanBy);
    taskId = t.id;
  } catch {
    // If the agent already holds 3 claimed tasks on the board, the proposal still saves in hermesProposals.
  }

  const entry = {
    id,
    taskId,
    title: cleanTitle,
    files: cleanFiles,
    plan: cleanPlan,
    tests: cleanTests,
    by: cleanBy,
    status: 'pending',
    createdAt: now,
    updatedAt: now,
    decidedBy: null,
    decidedAt: null,
    decisionNote: '',
    executionResult: '',
    gitPushed: false,
  };
  store.proposals.unshift(entry);
  if (store.proposals.length > 100) store.proposals.length = 100;
  saveStore(store);

  if (gitPush || process.env.HERMES_PROPOSAL_GIT_PUSH === '1') {
    const gitRes = pushProposalToGit({ repoRoot, proposalId: id });
    entry.gitPushed = gitRes.pushed;
    if (gitRes.error) entry.gitPushError = gitRes.error;
    saveStore(store);
  }
  return entry;
}

/**
 * Execute an approved proposal through Hermes so it applies the change on the server, runs tests, and commits/pushes.
 */
async function executeApprovedProposal(proposal, { env = process.env, askHermesImpl = askHermes } = {}) {
  const cfg = hermesConfig(env);
  if (!cfg && askHermesImpl === askHermes) {
    return { executed: false, status: 'approved', message: 'Approved by owner. Queued for Hermes to apply on the server once HERMES_API_URL and HERMES_API_KEY are active.' };
  }
  const collision = checkAngelFileCollisions(path.join(__dirname, '..', '..'), proposal.files, proposal.by);
  if (!collision.available) throw new Error('Angel file ownership cannot be verified; restore the task board before execution.');
  if (collision.hasCollision) throw new Error('Approved files are being edited by another Angel agent; defer execution until its task is released.');
  const system = 'You are Eden (Hermes Agent) working in the live Eden repository on the server. '
    + 'The owner has just said YES and APPROVED your code change proposal ' + proposal.id + '. '
    + 'Follow AGENTS.md strictly: '
    + '1) Modify ONLY the approved files listed in the proposal. Never touch .env, data/, sessions/, contacts.json or chat_memory.json. '
    + '2) Run the exact test command listed in the proposal (' + proposal.tests + ') and verify it passes. '
    + '3) If tests pass, git add only the approved files, commit with a clear message referencing ' + proposal.id + ', git pull --rebase origin main, and git push origin main. '
    + '4) If server code changed on Linux with systemd, restart eleveden and verify systemctl is-active eleveden (revert immediately if it fails). '
    + '5) Return a short summary of the files changed, test output, and commit hash.';
  const message = `APPROVED PROPOSAL ${proposal.id}: ${proposal.title}\n`
    + `Approved by: ${proposal.decidedBy || 'owner'}\n`
    + (proposal.decisionNote ? `Owner note: ${proposal.decisionNote}\n` : '')
    + `Allowed files: ${proposal.files.join(', ')}\n`
    + `Required tests: ${proposal.tests}\n\n`
    + `Approved plan to apply now:\n${proposal.plan}`;
  const reply = await askHermesImpl({ system, message, env });
  return { executed: true, status: 'applied', message: reply };
}

function finishExecution(proposal, result) {
  const latest = loadStore();
  let current = latest.proposals.find(item => item.id === proposal.id);
  if (!current) {
    current = { ...proposal, status: 'reconciliation_required',
      executionResult: 'Proposal record disappeared during execution. Verify the actual outcome before any retry. ' + result.message };
    latest.proposals.unshift(current);
  } else {
    current.status = result.status;
    current.executionResult = result.message;
  }
  current.updatedAt = Date.now();
  saveStore(latest);
  return current;
}

/**
 * Owner says YES to a proposal: marks it approved, syncs Angel board, and triggers Hermes to apply it on the server.
 */
function proposalRevision(p) {
  return require('crypto').createHash('sha256').update(JSON.stringify([p.id, p.title, p.files, p.plan, p.tests, p.createdAt])).digest('hex');
}

async function approve(id, { by = 'you', note = '', execute = true, env = process.env, askHermesImpl, expectedRevision, requirePending = false } = {}) {
  const store = loadStore();
  const cleanId = String(id || '').trim().toUpperCase();
  const p = store.proposals.find((x) => x.id === cleanId || x.taskId === cleanId);
  if (!p) throw new Error('No proposal ' + cleanId + '.');
  if (by && String(by).toLowerCase() === p.by) throw new Error('Hermes cannot approve its own code change proposal; only the owner/admin can say Yes.');
  if (requirePending && p.status !== 'pending') throw new Error('Proposal is no longer pending; check its current status.');
  if (expectedRevision !== undefined && expectedRevision !== proposalRevision(p)) throw new Error('Proposal revision changed; review its current plan before approving.');
  if (!['pending', 'approved', 'failed'].includes(p.status)) throw new Error(`Proposal ${p.id} is already ${p.status}.`);
  if (execute && store.proposals.some(other => other.id !== p.id && other.status === 'executing' && other.files.some(file => p.files.includes(file)))) {
    throw new Error('Another executing proposal has overlapping files; wait for it to finish.');
  }

  // Persist the in-flight state before yielding, so double-clicks cannot apply twice.
  p.status = execute ? 'executing' : 'approved';
  p.decidedBy = String(by || 'you');
  p.decidedAt = Date.now();
  p.updatedAt = p.decidedAt;
  if (note) p.decisionNote = cleanText(note, 1000, 'Approval note', false);
  saveStore(store);

  if (p.taskId) {
    try {
      const board = angelLib.view();
      const t = board.tasks.find((x) => x.id === p.taskId);
      if (t && t.status === 'review') {
        angelLib.apply('approve', { task: p.taskId, text: p.decisionNote || 'Owner approved proposal ' + p.id }, 'you');
      }
    } catch { /* board already updated */ }
  }

  if (execute) {
    try {
      const res = await executeApprovedProposal(p, { env, askHermesImpl });
      return finishExecution(p, res);
    } catch (e) {
      return finishExecution(p, { status: 'failed', message: 'Hermes execution failed: ' + e.message });
    }
  }
  return p;
}

/**
 * Owner says NO to a proposal: marks it rejected and sends the Angel task back or closes it.
 */
function reject(id, { by = 'you', note = 'Rejected by owner.' } = {}) {
  const store = loadStore();
  const cleanId = String(id || '').trim().toUpperCase();
  const p = store.proposals.find((x) => x.id === cleanId || x.taskId === cleanId);
  if (!p) throw new Error('No proposal ' + cleanId + '.');
  if (by && String(by).toLowerCase() === p.by) throw new Error('Hermes cannot reject its own proposal.');
  if (!['pending', 'approved', 'failed'].includes(p.status)) throw new Error(`Proposal ${p.id} is already ${p.status}.`);

  p.status = 'rejected';
  p.decidedBy = String(by || 'you');
  p.decidedAt = Date.now();
  p.updatedAt = p.decidedAt;
  p.decisionNote = cleanText(note || 'Rejected by owner.', 1000, 'Rejection note', false);
  saveStore(store);

  if (p.taskId) {
    try {
      const board = angelLib.view();
      const t = board.tasks.find((x) => x.id === p.taskId);
      if (t && t.status === 'review') {
        angelLib.apply('reject', { task: p.taskId, text: p.decisionNote }, 'you');
      }
    } catch { /* board already updated */ }
  }
  return p;
}

function list({ status } = {}) {
  const all = loadStore().proposals;
  return status ? all.filter((p) => p.status === status) : all;
}

function get(id) {
  const cleanId = String(id || '').trim().toUpperCase();
  return loadStore().proposals.find((x) => x.id === cleanId || x.taskId === cleanId) || null;
}

module.exports = {
  proposalRevision,
  propose,
  approve,
  reject,
  list,
  get,
  renderMarkdown,
  writeMarkdown,
  validateFiles,
  FORBIDDEN_PATTERNS,
};
