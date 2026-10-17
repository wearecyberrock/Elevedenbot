'use strict';
/**
 * ElevEden Live-Server & Multi-Agent Concurrency Hardening Guard
 *
 * Prevents simultaneous edits by multiple AI agents (Antigravity, ChatGPT/Codex, Claude, Hermes)
 * from breaking the live server:
 *  1. Atomic JSON persistence and backups; busy destinations fail without truncation.
 *  2. Git lock & rebase/merge in-progress detection (never runs git pull while another agent holds .git/index.lock).
 *  3. Pre-flight AST syntax (`node --check`) & Git conflict marker (`<<<<<<<`) gate before applying changes.
 *  4. Cross-agent file collision detector for claimed files on the Angel board.
 *  5. Debounced non-empty hot-reload guard so mid-write 0-byte saves never wipe in-memory playbooks.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { randomUUID } = require('crypto');

/**
 * Writes JSON and its backup by rename, without a direct-write fallback.
 */
function atomicWriteJson(filePath, data) {
  const payload = JSON.stringify(data, null, 2);
  if (payload === undefined) throw new Error('JSON state must be serializable.');
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const suffix = '.' + process.pid + '.' + randomUUID() + '.tmp';
  const tmp = filePath + suffix, backupTmp = filePath + '.bak' + suffix;
  try {
    fs.writeFileSync(tmp, payload, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    let previous;
    try { previous = fs.readFileSync(filePath, 'utf8'); }
    catch (e) { if (e.code !== 'ENOENT') throw e; }
    let valid = false;
    if (previous !== undefined) {
      try { JSON.parse(previous); valid = true; } catch { /* Preserve the existing known-good backup. */ }
    }
    if (valid) {
      fs.writeFileSync(backupTmp, previous, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
      fs.renameSync(backupTmp, filePath + '.bak');
    }
    fs.renameSync(tmp, filePath);
    return true;
  } finally {
    // A busy destination stays unchanged. Direct truncation would defeat atomicity.
    fs.rmSync(tmp, { force: true });
    fs.rmSync(backupTmp, { force: true });
  }
}

/**
 * Safely reads JSON from disk, falling back to `.bak` if a concurrent write was interrupted.
 */
function safeReadJson(filePath, fallback = {}) {
  for (const candidate of [filePath, `${filePath}.bak`]) {
    if (!fs.existsSync(candidate)) continue;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const raw = fs.readFileSync(candidate, 'utf8');
        if (!raw.trim()) break;
        return JSON.parse(raw);
      } catch (e) {
        if (['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) {
          continue;
        }
        break;
      }
    }
  }
  return typeof fallback === 'function' ? fallback() : fallback;
}

/**
 * Checks whether Git is currently busy (another agent is committing, rebasing, or merging).
 */
function isGitBusy(repoRoot) {
  try {
    const lockFiles = ['index.lock', 'HEAD.lock', 'MERGE_HEAD', 'REBASE_HEAD', 'CHERRY_PICK_HEAD', 'rebase-merge', 'rebase-apply', 'eleveden-deploy.lock'];
    for (const lf of lockFiles) {
      // Git resolves linked worktrees, gitdir files and ancestor repositories.
      const p = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-path', lf], {
        cwd: repoRoot, encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'pipe'],
      }).trim();
      if (fs.existsSync(p)) {
        return { busy: true, reason: `Git operation in progress (${lf})` };
      }
    }
    return { busy: false, reason: null };
  } catch {
    return { busy: true, reason: 'Git operation state could not be verified.' };
  }
}

/** Check incoming Git blobs before updating the live working tree. */
function verifyGitRevisionSyntaxAndConflicts(repoRoot, revision) {
  const options = { cwd: repoRoot, encoding: 'utf8', timeout: 10000, maxBuffer: 16 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] };
  const issues = [];
  let files;
  try {
    files = execFileSync('git', ['diff', '--name-only', '--diff-filter=ACMRT', '-z', 'HEAD', revision, '--', '.'], options).split('\0').filter(Boolean);
  } catch {
    return { ok: false, checkedCount: 0, issues: [{ type: 'git_error', message: 'Cannot inspect incoming Git revision.' }] };
  }
  for (const file of files) {
    if (!/\.(?:c?js|mjs)$/i.test(file)) continue;
    try {
      const content = execFileSync('git', ['show', revision + ':' + file], options);
      if (/^(?:<{7}\s|={7}\s*$|>{7}\s)/m.test(content)) {
        issues.push({ file, type: 'conflict_marker', message: 'Incoming file contains merge conflict markers.' });
        continue;
      }
      const modes = file.endsWith('.cjs') ? ['commonjs'] : file.endsWith('.mjs') ? ['module'] : ['commonjs', 'module'];
      let valid = false;
      for (const mode of modes) {
        try {
          execFileSync(process.execPath, ['--check', '--input-type=' + mode], { ...options, input: content });
          valid = true;
          break;
        } catch { /* Try the other supported JS source form. */ }
      }
      if (!valid) throw new Error('Invalid JavaScript syntax');
    } catch {
      issues.push({ file, type: 'syntax_error', message: 'Incoming file cannot be read or fails JavaScript syntax validation.' });
    }
  }
  return { ok: issues.length === 0, checkedCount: files.length, issues };
}

/**
 * Scans files for accidental Git merge conflict markers (`<<<<<<<`, `=======`, `>>>>>>>`)
 * and runs `node --check` syntax validation on `.js` files to catch syntax errors before an update.
 */
function verifyRepoSyntaxAndConflicts(repoRoot, relativeFiles = ['index.js']) {
  const issues = [];
  const conflictRegex = /^(?:<{7}\s|={7}\s*$|>{7}\s)/m;

  for (const rel of relativeFiles) {
    const abs = path.resolve(repoRoot, rel);
    if (!fs.existsSync(abs) || fs.statSync(abs).isDirectory()) continue;

    try {
      const content = fs.readFileSync(abs, 'utf8');
      if (conflictRegex.test(content)) {
        issues.push({ file: rel, type: 'conflict_marker', message: `Unresolved Git merge conflict marker detected in ${rel}` });
        continue;
      }
    } catch (e) {
      issues.push({ file: rel, type: 'read_error', message: e.message });
      continue;
    }

    if (/\.(?:c?js|mjs)$/i.test(rel)) {
      try {
        execFileSync(process.execPath, ['--check', abs], { stdio: 'pipe', timeout: 10000, windowsHide: true });
      } catch (e) {
        const stderr = String(e.stderr || e.message || '').trim().split('\n').slice(0, 4).join(' | ');
        issues.push({ file: rel, type: 'syntax_error', message: `Syntax error in ${rel}: ${stderr}` });
      }
    }
  }

  return {
    ok: issues.length === 0,
    checkedCount: relativeFiles.length,
    issues,
  };
}

/**
 * Checks whether any of the target files are currently claimed by another active agent on the Angel board.
 */
function checkAngelFileCollisions(repoRoot, targetFiles = [], requestingAgent = 'hermes') {
  const boardPath = process.env.ANGEL_BOARD || path.join(repoRoot, 'angel', 'board.json');
  let board;
  try { board = JSON.parse(fs.readFileSync(boardPath, 'utf8')); }
  catch { return { available: false, hasCollision: false, collisions: [] }; }
  if (!board || !Array.isArray(board.tasks)) return { available: false, hasCollision: false, collisions: [] };

  const normalize = f => path.posix.normalize(String(f || '').trim().replace(/\\/g, '/')).replace(/^ElevEden Platform\/gemini-whatsapp-bot-clean\//, '');
  const normalizedTargets = targetFiles.map(normalize).filter(Boolean);
  const collisions = [];

  for (const task of board.tasks) {
    if (task.status !== 'claimed' || !task.owner || task.owner === requestingAgent) continue;
    const taskFiles = Array.isArray(task.files) ? task.files.map(normalize) : [];
    const overlap = normalizedTargets.filter((tf) => taskFiles.includes(tf));
    if (overlap.length) {
      collisions.push({
        taskId: task.id,
        owner: task.owner,
        title: task.title,
        overlappingFiles: overlap,
      });
    }
  }

  return {
    available: true,
    hasCollision: collisions.length > 0,
    collisions,
  };
}

module.exports = {
  atomicWriteJson,
  safeReadJson,
  isGitBusy,
  verifyRepoSyntaxAndConflicts,
  verifyGitRevisionSyntaxAndConflicts,
  checkAngelFileCollisions,
};
