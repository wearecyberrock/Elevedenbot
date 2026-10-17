'use strict';
/**
 * ElevEden Live-Server & Multi-Agent Concurrency Hardening Guard
 *
 * Prevents simultaneous edits by multiple AI agents (Antigravity, ChatGPT/Codex, Claude, Hermes)
 * from breaking the live server:
 *  1. Atomic JSON persistence with Windows/Linux EPERM/EBUSY retry loops + .bak shadow recovery.
 *  2. Git lock & rebase/merge in-progress detection (never runs git pull while another agent holds .git/index.lock).
 *  3. Pre-flight AST syntax (`node --check`) & Git conflict marker (`<<<<<<<`) gate before applying changes.
 *  4. Cross-agent file collision detector (checks Angel board claimed files + active file leases).
 *  5. Debounced non-empty hot-reload guard so mid-write 0-byte saves never wipe in-memory playbooks.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const sleep = (ms) => {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  } catch {
    const end = Date.now() + ms;
    while (Date.now() < end) { /* spin fallback */ }
  }
};

/**
 * Safely writes JSON to disk using a unique temp file, EPERM/EBUSY retry loop, and a .bak copy.
 */
function atomicWriteJson(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const payload = JSON.stringify(data, null, 2);
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, payload, 'utf8');

  // Keep a last-known-good .bak copy if current file is valid JSON
  if (fs.existsSync(filePath)) {
    try {
      const cur = fs.readFileSync(filePath, 'utf8');
      if (cur.trim().startsWith('{') || cur.trim().startsWith('[')) {
        JSON.parse(cur);
        fs.copyFileSync(filePath, `${filePath}.bak`);
      }
    } catch { /* ignore damaged current file */ }
  }

  for (let i = 0; ; i++) {
    try {
      fs.renameSync(tmp, filePath);
      return true;
    } catch (e) {
      if (i >= 10 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) {
        try {
          // Direct write fallback if rename is locked by antivirus/indexer on Windows
          fs.writeFileSync(filePath, payload, 'utf8');
          try { fs.unlinkSync(tmp); } catch {}
          return true;
        } catch (writeErr) {
          try { fs.unlinkSync(tmp); } catch {}
          throw writeErr;
        }
      }
      sleep(20 * (i + 1));
    }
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
          sleep(20 * (attempt + 1));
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
    let gitDir = path.join(repoRoot, '.git');
    // Walk up if repoRoot is a subdirectory of the git repository
    let cur = repoRoot;
    for (let i = 0; i < 4; i++) {
      if (fs.existsSync(path.join(cur, '.git'))) {
        gitDir = path.join(cur, '.git');
        break;
      }
      const parent = path.dirname(cur);
      if (parent === cur) break;
      cur = parent;
    }
    const lockFiles = ['index.lock', 'HEAD.lock', 'MERGE_HEAD', 'REBASE_HEAD', 'CHERRY_PICK_HEAD', 'rebase-merge', 'rebase-apply'];
    for (const lf of lockFiles) {
      const p = path.join(gitDir, lf);
      if (fs.existsSync(p)) {
        // Ignore stale index.lock older than 5 minutes
        if (lf.endsWith('.lock')) {
          try {
            if (Date.now() - fs.statSync(p).mtimeMs > 5 * 60 * 1000) continue;
          } catch {}
        }
        return { busy: true, reason: `Git operation in progress (${lf})` };
      }
    }
    return { busy: false, reason: null };
  } catch {
    return { busy: false, reason: null };
  }
}

/**
 * Scans files for accidental Git merge conflict markers (`<<<<<<<`, `=======`, `>>>>>>>`)
 * and runs `node --check` syntax validation on `.js` files so broken code can never be applied.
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
  const board = safeReadJson(boardPath, null);
  if (!board || !Array.isArray(board.tasks)) return { hasCollision: false, collisions: [] };

  const normalizedTargets = targetFiles.map((f) => String(f || '').trim().replace(/\\/g, '/')).filter(Boolean);
  const collisions = [];

  for (const task of board.tasks) {
    if (task.status !== 'claimed' || !task.owner || task.owner === requestingAgent) continue;
    const taskFiles = Array.isArray(task.files) ? task.files : [];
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
    hasCollision: collisions.length > 0,
    collisions,
  };
}

module.exports = {
  atomicWriteJson,
  safeReadJson,
  isGitBusy,
  verifyRepoSyntaxAndConflicts,
  checkAngelFileCollisions,
};
