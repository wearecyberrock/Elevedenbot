'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const guard = require(process.argv[2] || '../modules/platform/liveHardeningGuard');

const scratch = path.join(__dirname, '..', 'work');
fs.mkdirSync(scratch, { recursive: true });
const lab = fs.mkdtempSync(path.join(scratch, 'live-guard-'));
try {
  const state = path.join(lab, 'state.json');
  guard.atomicWriteJson(state, { revision: 1 });
  const before = fs.readFileSync(state, 'utf8');
  const rename = fs.renameSync;
  try {
    fs.renameSync = (src, dst) => {
      if (dst === state) throw Object.assign(new Error('Fixture busy destination'), { code: 'EBUSY' });
      return rename(src, dst);
    };
    assert.throws(() => guard.atomicWriteJson(state, { revision: 2 }), /busy/);
  } finally { fs.renameSync = rename; }
  assert.equal(fs.readFileSync(state, 'utf8'), before, 'failed rename cannot truncate/replace original state');
  assert(!fs.readdirSync(lab).some(name => name.endsWith('.tmp')), 'owned temporaries are cleaned');

  const repo = path.join(lab, 'repo');
  fs.mkdirSync(repo);
  const git = args => execFileSync('git', args, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git(['init', '-b', 'main']);
  git(['config', 'user.name', 'Hardening Test Fixture']);
  git(['config', 'user.email', 'fixture@example.invalid']);
  fs.writeFileSync(path.join(repo, 'index.js'), 'module.exports = 1;\n');
  git(['add', 'index.js']); git(['commit', '-m', 'fixture base']);
  const base = git(['rev-parse', 'HEAD']);
  assert.equal(guard.isGitBusy(repo).busy, false);
  const indexLock = path.join(repo, '.git', 'index.lock');
  fs.writeFileSync(indexLock, '');
  const old = new Date(Date.now() - 20 * 60 * 1000);
  fs.utimesSync(indexLock, old, old);
  assert.equal(guard.isGitBusy(repo).busy, true, 'lock age cannot establish that an operation ended');
  fs.unlinkSync(indexLock);

  const linked = path.join(lab, 'linked worktree');
  git(['worktree', 'add', '--detach', linked, base]);
  const linkedLock = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-path', 'index.lock'], { cwd: linked, encoding: 'utf8' }).trim();
  fs.writeFileSync(linkedLock, '');
  assert.equal(guard.isGitBusy(linked).busy, true, 'gitdir files resolve to their owning worktree locks');
  fs.unlinkSync(linkedLock);

  fs.writeFileSync(path.join(repo, 'bad name.js'), 'function broken( { return 1; }\n');
  git(['add', 'bad name.js']); git(['commit', '-m', 'fixture invalid candidate']);
  const bad = git(['rev-parse', 'HEAD']);
  git(['checkout', '--detach', base]);
  assert.equal(guard.verifyGitRevisionSyntaxAndConflicts(repo, bad).ok, false);
  assert.equal(git(['rev-parse', 'HEAD']), base, 'preflight does not apply an invalid candidate');
  assert(!fs.existsSync(path.join(repo, 'bad name.js')));
  assert.equal(guard.isGitBusy(path.join(lab, 'missing')).busy, true);
  console.log('PASS: failed atomic writes preserve data; old/worktree Git locks defer; incoming syntax is checked without changing the live tree.');
} finally { fs.rmSync(lab, { recursive: true, force: true }); }
