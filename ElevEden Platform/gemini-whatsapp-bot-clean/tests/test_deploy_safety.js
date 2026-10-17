'use strict';
// Real local Git revisions and the real deploy script. Service commands are
// explicit test doubles; no system service or remote network is touched.
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
if (process.platform === 'win32') {
  console.log('SKIP: VPS deployment script requires POSIX/bash; covered on Linux.');
  process.exit(0);
}
const root = path.resolve(__dirname, '..');
fs.mkdirSync(path.join(root, 'work'), { recursive: true });
const lab = fs.mkdtempSync(path.join(root, 'work', 'deploy-safety-'));
const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
try {
  const remote = path.join(lab, 'remote.git'), seed = path.join(lab, 'seed');
  fs.mkdirSync(seed);
  git(lab, ['init', '--bare', remote]);
  git(seed, ['init', '-b', 'main']);
  git(seed, ['config', 'user.name', 'Deployment Test Fixture']);
  git(seed, ['config', 'user.email', 'fixture@example.invalid']);
  for (const relative of ['scripts/deploy_cloud.sh', 'modules/platform/liveHardeningGuard.js']) {
    fs.mkdirSync(path.dirname(path.join(seed, relative)), { recursive: true });
    fs.copyFileSync(path.join(root, relative), path.join(seed, relative));
  }
  fs.writeFileSync(path.join(seed, 'index.js'), 'module.exports = 1;\n');
  git(seed, ['add', '.']); git(seed, ['commit', '-m', 'fixture base']);
  const base = git(seed, ['rev-parse', 'HEAD']);
  git(seed, ['remote', 'add', 'origin', remote]);
  git(seed, ['push', '-u', 'origin', 'main']);
  git(remote, ['symbolic-ref', 'HEAD', 'refs/heads/main']);
  const live = path.join(lab, 'live');
  git(lab, ['clone', remote, live]);

  const bin = path.join(lab, 'bin'); fs.mkdirSync(bin);
  const scripts = {
    sudo: '#!/bin/sh\nprintf "service restart\\n" >> "$DEPLOY_FIXTURE_LOG"\nexit 0\n',
    sleep: '#!/bin/sh\nexit 0\n',
    systemctl: '#!/bin/sh\nif [ -f "$DEPLOY_FIXTURE_FAIL" ]; then\n rm "$DEPLOY_FIXTURE_FAIL"\n if [ "$DEPLOY_FIXTURE_EDIT" = "1" ]; then printf "module.exports = \\"concurrent edit\\";\\n" > "$DEPLOY_FIXTURE_LIVE/index.js"; fi\n exit 1\nfi\nexit 0\n',
  };
  for (const [name, content] of Object.entries(scripts)) fs.writeFileSync(path.join(bin, name), content, { mode: 0o755 });
  const log = path.join(lab, 'service.log'), fail = path.join(lab, 'health-failure');
  const env = { ...process.env, PATH: bin + path.delimiter + process.env.PATH,
    DEPLOY_FIXTURE_LOG: log, DEPLOY_FIXTURE_FAIL: fail, FORCE_RESTART: '0' };
  const deploy = (cwd, extra = {}) => spawnSync('bash', ['scripts/deploy_cloud.sh'], { cwd, env: { ...env, DEPLOY_FIXTURE_LIVE: cwd, ...extra }, encoding: 'utf8', timeout: 30000 });
  fs.writeFileSync(path.join(seed, 'bad name.js'), 'function broken( { return 1; }\n');
  git(seed, ['add', 'bad name.js']); git(seed, ['commit', '-m', 'fixture broken syntax']); git(seed, ['push']);
  const rejected = deploy(live);
  assert.notEqual(rejected.status, 0, rejected.stdout + rejected.stderr);
  assert.equal(git(live, ['rev-parse', 'HEAD']), base, 'invalid incoming syntax never reaches the live tree');
  assert(!fs.existsSync(log), 'invalid revision never restarts service');

  git(seed, ['rm', 'bad name.js']);
  fs.writeFileSync(path.join(seed, 'index.js'), 'module.exports = 2;\n');
  fs.writeFileSync(path.join(seed, 'browser module.mjs'), 'export const marker = 7;\n');
  git(seed, ['add', 'index.js', 'browser module.mjs']); git(seed, ['commit', '-m', 'fixture valid candidate']); git(seed, ['push']);
  const candidate = git(seed, ['rev-parse', 'HEAD']);
  fs.writeFileSync(fail, 'fixture');
  const recovered = deploy(live);
  assert.notEqual(recovered.status, 0, 'deployment reports health failure even when rollback recovers');
  assert.equal(git(live, ['rev-parse', 'HEAD']), base, 'clean rollback restores previous revision: ' + recovered.stdout + recovered.stderr);
  assert.equal(fs.readFileSync(path.join(live, 'index.js'), 'utf8'), 'module.exports = 1;\n');

  fs.writeFileSync(fail, 'fixture');
  const concurrent = deploy(live, { DEPLOY_FIXTURE_EDIT: '1' });
  assert.notEqual(concurrent.status, 0);
  assert.equal(git(live, ['rev-parse', 'HEAD']), candidate, 'rollback refuses to discard conflicting editor changes');
  assert(fs.readFileSync(path.join(live, 'index.js'), 'utf8').includes('concurrent edit'));
  assert(!fs.existsSync(path.join(live, '.git', 'eleveden-deploy.lock')));
  console.log('PASS: invalid incoming code is rejected before checkout/restart; health failure rolls back cleanly; concurrent edits survive refused rollback.');
} finally { fs.rmSync(lab, { recursive: true, force: true }); }
