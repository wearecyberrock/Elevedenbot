'use strict';
// Angel auto-launch runner (starts AI agents when work is waiting) and Angel mounted inside Eden at /angel.
// Uses fake "agents" (tiny node scripts), so nothing real is launched and nothing is spent.
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const express = require('express');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'angel-run-'));
process.env.ANGEL_BOARD = path.join(dir, 'board.json');
process.env.ANGEL_CLOUD_SYNC = '0';
process.env.ANGEL_RUNNERS_FILE = path.join(dir, 'runners.json');
const ROOT = path.join(__dirname, '..'), CLI = path.join(ROOT, '..', '..', 'components', 'angel', 'angel.js');
const lib = require('../../../components/angel/lib');
const runnerLib = require('../../../components/angel/runner');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 15000, msg = 'condition') => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return; await sleep(50); } throw new Error('Timed out waiting for ' + msg); };

// A fake agent: runs the real Angel CLI the way an AI would (check, claim, review).
const fakeAgent = path.join(dir, 'fake-agent.js');
fs.writeFileSync(fakeAgent, `
const { spawnSync } = require('child_process');
const id = process.env.ANGEL_AGENT, cli = ${JSON.stringify(CLI)};
const run = (...a) => spawnSync(process.execPath, [cli, ...a], { encoding: 'utf8', env: process.env });
const chk = JSON.parse(run('check', id, '--json').stdout);
for (const t of chk.open) { run('claim', id, t.id); run('review', id, t.id, 'done by ' + id + ' (prompt had ' + process.argv[2].length + ' chars)'); }
`);
const writeCfg = (agents, extra = {}) => fs.writeFileSync(process.env.ANGEL_RUNNERS_FILE, JSON.stringify({ minGapSeconds: 0, maxAttemptsPerTask: 2, maxRunsPerHour: 6, runTimeoutMinutes: 1, retryAfterMissingCommandMinutes: 5, agents, ...extra }));
const node = process.execPath;
let runner, server;
const sleeperAgent = path.join(dir, 'sleeper-agent.js');
fs.writeFileSync(sleeperAgent, `
require('fs').writeFileSync(require('path').join(__dirname, process.env.ANGEL_AGENT + '.pid'), String(process.pid));
setInterval(() => {}, 1000);
`);
const startedPid = async (id) => {
  const file = path.join(dir, id + '.pid');
  await until(() => fs.existsSync(file), 5000, id + ' fixture process to execute');
  const pid = Number(fs.readFileSync(file, 'utf8'));
  assert(Number.isInteger(pid) && pid > 0);
  assert.doesNotThrow(() => process.kill(pid, 0), 'the fixture child really started');
  return pid;
};
const assertExited = (pid) => assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' }, 'the owned fixture child actually exited');

async function main() {
  // ---- 1. defaults are safe: everything off, Codex has no launch command ----
  const defaults = runnerLib.loadConfig();
  assert(Object.values(defaults.agents).every((a) => a.enabled === false), 'every agent starts switched off');
  assert.equal(defaults.agents.codex.command, '', 'Codex runs in ChatGPT (cloud), so it cannot be launched from here');
  assert(defaults.agents.antigravity.command === 'agy' && defaults.agents.antigravity.args.every((a) => !/dangerously/i.test(a)), 'no "approve everything" flag by default');
  const prompt = runnerLib.buildPrompt('antigravity');
  assert.match(prompt, /"antigravity" agent/); assert.match(prompt, /do NOT commit and do NOT push/); assert.match(prompt, /node components\/angel\/angel\.js check antigravity/);
  console.log('  1. safe defaults: all off, no auto-approve flag, no-commit prompt, Codex is cloud-only ✓');

  // ---- 2. a switched-on agent is launched, does the work, and the board shows it ----
  lib.apply('setAgent', { id: 'fakeok', role: 'Builder' }, 'you');
  lib.apply('add', { title: 'Task for the runner', for: 'fakeok' }, 'claude');
  lib.apply('add', { title: 'Task for a disabled agent', for: 'fakeoff' }, 'claude');
  writeCfg({ fakeok: { enabled: true, command: node, args: [fakeAgent, '{prompt}'] }, fakeoff: { enabled: false, command: node, args: [fakeAgent, '{prompt}'] } });
  runner = runnerLib.create({ repoRoot: dir });
  runner.tick();
  assert.equal(runner.status().agents.fakeok.running, true, 'launched because work was waiting');
  await until(() => lib.view().tasks.find((t) => t.title === 'Task for the runner').status === 'review', 15000, 'the fake agent to finish the task');
  await until(() => !runner.status().agents.fakeok.running, 5000, 'the run to end');
  const b = lib.view();
  assert.match(b.tasks.find((t) => t.title === 'Task for the runner').history.at(-1).text, /done by fakeok/);
  assert(b.log.some((e) => e.by === 'runner' && /started fakeok/.test(e.text)) && b.log.some((e) => e.by === 'runner' && /finished \(exit 0\)/.test(e.text)), 'the runner reports start and finish on the board');
  assert.equal(runner.status().agents.fakeoff.runsLastHour, 0, 'a switched-off agent is never launched');
  assert.equal(b.tasks.find((t) => t.title === 'Task for a disabled agent').status, 'open');
  assert(fs.readdirSync(path.join(dir, 'runs')).some((f) => f.startsWith('fakeok-')), 'every run leaves a log file');
  assert(!b.agents.runner, 'the runner never registers itself as a fake agent');
  console.log('  2. launches only enabled agents with work, tracks the run, logs to the board and a file ✓');

  // ---- 3. an agent that never finishes gets a limited number of attempts, then a clear note ----
  lib.apply('setAgent', { id: 'idle', role: 'Builder' }, 'you');
  const stuck = lib.apply('add', { title: 'A task nobody finishes', for: 'idle' }, 'claude');
  writeCfg({ idle: { enabled: true, command: node, args: ['-e', 'process.exit(0)'] } });
  for (let i = 0; i < 6; i++) { runner.tick(); await until(() => !runner.status().agents.idle.running, 5000, 'the idle run to end'); }
  assert.equal(runner.status().agents.idle.runsLastHour, 2, 'attempts per task are capped (2)');
  assert(lib.view().tasks.find((t) => t.id === stuck.id).history.some((h) => h.by === 'runner' && /tried 2 times/.test(h.text)), 'it says plainly that it gave up');
  console.log('  3. attempt cap: stops after 2 tries and tells you on the task ✓');

  // ---- 4. missing command: clear error, no retry storm ----
  lib.apply('add', { title: 'Needs a tool that is not installed', for: 'ghost' }, 'claude');
  writeCfg({ ghost: { enabled: true, command: 'definitely-not-installed-xyz', args: ['{prompt}'] } });
  runner.tick(); await until(() => /Command not found/.test(runner.status().agents.ghost.lastError), 5000, 'the missing-command error');
  runner.tick(); runner.tick();
  assert.equal(runner.status().agents.ghost.runsLastHour, 1, 'no repeated launches while it is blocked');
  console.log('  4. missing command: readable error, backs off instead of retrying in a loop ✓');

  // ---- 5. hourly cap ----
  lib.apply('setAgent', { id: 'capped', role: 'Builder' }, 'you');
  for (let i = 0; i < 3; i++) lib.apply('add', { title: 'Capped task ' + i, for: 'capped' }, 'claude');
  writeCfg({ capped: { enabled: true, command: node, args: ['-e', 'process.exit(0)'] } }, { maxRunsPerHour: 1, maxAttemptsPerTask: 99 });
  runner.tick(); await until(() => !runner.status().agents.capped.running, 5000, 'the capped run');
  runner.tick();
  assert.equal(runner.status().agents.capped.runsLastHour, 1, 'hourly limit holds'); assert.match(runner.status().agents.capped.lastError, /Hourly limit/);
  console.log('  5. hourly run limit holds ✓');

  // ---- 6. stop all kills a running agent; toggling is saved ----
  lib.apply('setAgent', { id: 'sleeper', role: 'Builder' }, 'you');
  lib.apply('add', { title: 'A long job', for: 'sleeper' }, 'claude');
  writeCfg({ sleeper: { enabled: true, command: node, args: [sleeperAgent] } });
  runner.tick(); await until(() => runner.status().agents.sleeper.running, 5000, 'the long job to start');
  const stoppedPid = await startedPid('sleeper');
  runner.stopAll(); await until(() => !runner.status().agents.sleeper.running, 8000, 'stop-all to kill it');
  assertExited(stoppedPid);
  assert.match(runner.status().agents.sleeper.lastError, /stopped by you/);
  runner.tick(); assert.equal(runner.status().agents.sleeper.running, false, 'it stays stopped for a minute after stop-all');
  runner.setEnabled('sleeper', false); assert.equal(JSON.parse(fs.readFileSync(process.env.ANGEL_RUNNERS_FILE, 'utf8')).agents.sleeper.enabled, false, 'the switch is saved');
  fs.unlinkSync(path.join(dir, 'sleeper.pid'));
  runner.setEnabled('sleeper', true); runner.tick();
  const disabledPid = await startedPid('sleeper');
  runner.setEnabled('sleeper', false);
  await until(() => !runner.status().agents.sleeper.running, 8000, 'disable to kill the active child');
  assertExited(disabledPid);
  assert.equal(JSON.parse(fs.readFileSync(process.env.ANGEL_RUNNERS_FILE, 'utf8')).agents.sleeper.enabled, false);
  lib.apply('setAgent', { id: 'timed', role: 'Builder' }, 'you');
  lib.apply('add', { title: 'A bounded fixture run', for: 'timed' }, 'claude');
  writeCfg({ timed: { enabled: true, command: node, args: [sleeperAgent] } }, { runTimeoutMinutes: 1 / 60 });
  runner.tick(); const timedPid = await startedPid('timed');
  await until(() => !runner.status().agents.timed.running, 8000, 'the run timeout to kill the child');
  assertExited(timedPid);
  assert.match(runner.status().agents.timed.lastError, /stopped after/);
  assert.throws(() => runner.setEnabled('nobody', true), /Unknown agent/);
  assert.throws(() => lib.apply('add', { title: 'x' }, 'runner'), /only write notes/, 'the runner cannot create or change tasks');
  console.log('  6. stop-all, disabling and timeout terminate real owned children; saved switches, runner limited to notes and logs ✓');

  // ---- 7. Angel inside Eden: admin only ----
  const { AccessService } = require('../modules/access/accessService');
  const { mount } = require('../../../components/angel/server');
  const access = new AccessService({ file: path.join(dir, 'users.json'), env: { SEED_DEMO_USERS: "true",  DASHBOARD_USER: 'boss', DASHBOARD_PASS: 'boss-pass-123' } });
  access.upsert({ username: 'shopstaff', password: 'staff-pass-123', role: 'staff', instances: ['primary'] });
  access.upsert({ username: 'bigclient', password: 'client-pass-123', role: 'client', instances: ['*'] });
  access.upsert({ username: 'smallclient', password: 'small-pass-123', role: 'client', instances: ['primary'] });
  const app = express(); access.install(app); mount(app);
  server = http.createServer(app); await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const as = (u, p, extra = {}) => ({ authorization: 'Basic ' + Buffer.from(u + ':' + p).toString('base64'), 'content-type': 'application/json', ...extra });
  const req = async (method, p, headers, body) => { const r = await fetch(base + p, { method, headers, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' }); return { status: r.status, text: await r.text(), location: r.headers.get('location') }; };
  const boss = as('boss', 'boss-pass-123');

  assert.equal((await req('GET', '/angel', boss)).status, 200); assert.match((await req('GET', '/angel', boss)).text, /Angel/);
  const board = await req('GET', '/api/angel/board', boss); assert.equal(board.status, 200);
  const parsed = JSON.parse(board.text); assert(parsed.board.agents.claude && parsed.runners.agents.antigravity, 'board and runner status both served');
  assert.equal((await req('POST', '/api/angel/op', boss, { op: 'add', args: { title: 'No header' } })).status, 403, 'writes still need X-Angel');
  const added = await req('POST', '/api/angel/op', { ...boss, 'x-angel': '1' }, { op: 'goal', args: { text: 'Goal sent from inside Eden', manager: 'claude' } });
  assert.equal(added.status, 200); assert.equal(JSON.parse(added.text).result.kind, 'goal');
  const toggled = await req('POST', '/api/angel/op', { ...boss, 'x-angel': '1' }, { op: 'runner.toggle', args: { id: 'antigravity', enabled: false } });
  assert.equal(toggled.status, 200);
  assert.equal((await req('POST', '/api/angel/op', { ...boss, 'x-angel': '1' }, { op: 'runner.explode', args: {} })).status, 400, 'unknown runner actions refused');

  assert.equal((await fetch(base + '/angel', { redirect: 'manual' })).status, 302, 'not signed in: sent to the login page');
  assert.equal((await fetch(base + '/api/angel/board')).status, 401, 'not signed in: API refuses');
  for (const [who, pw] of [['shopstaff', 'staff-pass-123'], ['smallclient', 'small-pass-123']]) {
    assert.equal((await req('GET', '/api/angel/board', as(who, pw))).status, 403, who + ' cannot use Angel');
    assert.equal((await req('POST', '/api/angel/op', as(who, pw, { 'x-angel': '1' }), { op: 'add', args: { title: 'sneaky' } })).status, 403, who + ' cannot write to Angel');
  }
  const big = await req('GET', '/api/angel/board', as('bigclient', 'client-pass-123'));
  assert.equal(big.status, 403, 'a client with every business still cannot reach Angel (it is a System tool)');
  assert.notEqual((await req('GET', '/angel', as('bigclient', 'client-pass-123'))).status, 200);
  server.closeAllConnections(); await new Promise((r) => server.close(r));
  console.log('  7. inside Eden at /angel: admins only; staff, clients and signed-out visitors blocked ✓');

  runner.stop();
  console.log('PASS: Angel runner — safe defaults, launches only enabled agents with work, attempt and hourly caps, missing-command backoff, stop-all, notes-only runner, and Angel inside Eden for administrators only.');
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(async () => {
  try {
    runner?.stop();
    if (runner) await until(() => !Object.values(runner.status().agents).some((a) => a.running), 5000, 'fixture processes to stop');
  } finally {
    try {
      if (server?.listening) { server.closeAllConnections(); await new Promise((r) => server.close(r)); }
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }
}).catch((e) => { console.error(e); process.exitCode = 1; });
