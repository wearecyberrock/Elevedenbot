'use strict';
// Angel: the shared task board for AI agents. Rules (claim, handoff, review, dependencies),
// safety under simultaneous writers, a damaged board file, the CLI, and the dashboard's local-only security.
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { spawn, spawnSync } = require('child_process');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'angel-'));
const board = path.join(dir, 'board.json');
process.env.ANGEL_BOARD = board;
const ROOT = path.join(__dirname, '..');
const lib = require('../../../components/angel/lib');
const CLI = path.join(ROOT, '..', '..', 'components', 'angel', 'angel.js');
const throws = (fn, re, msg) => assert.throws(fn, re, msg);

async function main() {
  // ---- 1. a fresh board knows the four agents; a new one registers itself on first check ----
  let b = lib.view();
  assert.deepEqual(Object.keys(b.agents).sort(), ['antigravity', 'claude', 'codex']);
  const first = lib.apply('check', {}, 'newbot');
  assert.equal(first.agent.id, 'newbot'); assert.equal(first.agent.role, 'Agent');
  console.log('  1. fresh board, seeded agents, auto-register ✓');

  // ---- 2. claiming rules ----
  const t1 = lib.apply('add', { title: 'Build the API', detail: 'Goal: endpoint. Files: api.js', priority: 'high', role: 'Builder', for: 'codex' }, 'claude');
  const t2 = lib.apply('add', { title: 'Review the API', dependsOn: [t1.id], role: 'Reviewer' }, 'claude');
  assert.equal(t1.id, 'T-001'); assert.equal(t1.handoffTo, 'codex');
  throws(() => lib.apply('claim', { task: t1.id }, 'antigravity'), /handed to codex/, 'a task handed to codex cannot be taken by someone else');
  throws(() => lib.apply('claim', { task: t2.id }, 'claude'), /waiting on T-001/, 'a task cannot be claimed before its dependency is done');
  lib.apply('claim', { task: t1.id }, 'codex');
  throws(() => lib.apply('claim', { task: t1.id }, 'claude'), /cannot be claimed|owner: codex/, 'no double claim');
  throws(() => lib.apply('claim', { task: t1.id }, 'you'), /agent can claim/, 'only agents claim');
  assert.equal(lib.view().agents.codex.status, 'working'); assert.equal(lib.view().agents.codex.task, 'T-001');
  for (let i = 0; i < 3; i++) lib.apply('add', { title: 'Extra ' + i }, 'claude');
  lib.apply('claim', { task: 'T-003' }, 'antigravity'); lib.apply('claim', { task: 'T-004' }, 'antigravity'); lib.apply('claim', { task: 'T-005' }, 'antigravity');
  lib.apply('add', { title: 'Fourth' }, 'claude');
  throws(() => lib.apply('claim', { task: 'T-006' }, 'antigravity'), /already hold 3/, 'at most 3 claimed tasks per agent');
  console.log('  2. claim rules: handed-to, dependencies, no double claim, 3-task cap ✓');

  // ---- 3. work, review, approval ----
  throws(() => lib.apply('done', { task: t1.id, text: 'x' }, 'claude'), /not yours/, 'only the owner finishes a task');
  lib.apply('note', { task: t1.id, text: 'halfway there' }, 'claude'); // anyone may comment
  lib.apply('review', { task: t1.id, text: 'Done in api.js, tests pass' }, 'codex');
  throws(() => lib.apply('approve', { task: t1.id }, 'codex'), /own work/, 'no approving your own work');
  lib.apply('reject', { task: t1.id, text: 'add input validation' }, 'claude');
  assert.equal(lib.view().tasks.find((t) => t.id === 'T-001').status, 'claimed', 'sent back to its owner');
  lib.apply('review', { task: t1.id, text: 'validation added' }, 'codex');
  const chk = lib.apply('check', {}, 'claude');
  assert(chk.toReview.some((t) => t.id === 'T-001'), 'the reviewer sees it waiting');
  lib.apply('approve', { task: t1.id, text: 'looks good' }, 'claude');
  assert.equal(lib.view().tasks.find((t) => t.id === 'T-001').status, 'done');
  assert.equal(lib.view().agents.codex.status, 'idle', 'agent is free again');
  const unlocked = lib.apply('check', {}, 'claude').open.map((t) => t.id);
  assert(unlocked.includes('T-002'), 'finishing a task unlocks the task that was waiting on it');
  console.log('  3. review loop: note, review, send back, approve, unlock ✓');

  // ---- 4. handoff and blocking ----
  lib.apply('release', { task: 'T-003', text: 'not mine after all' }, 'antigravity');
  lib.apply('handoff', { task: 'T-004', to: 'scout', text: 'needs research first' }, 'antigravity');
  const gp = lib.apply('check', {}, 'scout');
  assert.equal(gp.open[0].id, 'T-004', 'a handed-over task comes first for its new agent');
  throws(() => lib.apply('handoff', { task: 'T-005', to: 'codex', text: '' }, 'antigravity'), /Handoff note is required/);
  lib.apply('block', { task: 'T-005', text: 'waiting for credentials from the user' }, 'antigravity');
  assert.equal(lib.view().tasks.find((t) => t.id === 'T-005').status, 'blocked');
  console.log('  4. release, handoff, block ✓');

  // ---- 5. manager plans ----
  const made = lib.apply('plan', { tasks: [
    { title: 'Design schema', detail: 'tables for orders', for: 'scout', role: 'Researcher' },
    { title: 'Build endpoints', for: 'codex', role: 'Builder', after: [0] },
    { title: 'Write tests', for: 'antigravity', after: [1], priority: 'high' }] }, 'claude');
  assert.equal(made.length, 3); assert.deepEqual(made[2].dependsOn, [made[1].id]);
  throws(() => lib.apply('plan', { tasks: [{ title: 'a', after: [0] }] }, 'claude'), /earlier task/, '"after" must point backwards');
  throws(() => lib.apply('plan', { tasks: Array.from({ length: 51 }, (_, i) => ({ title: 't' + i })) }, 'claude'), /at most 50/);
  throws(() => lib.apply('plan', { tasks: [] }, 'claude'), /list of tasks/);
  const before = lib.view().tasks.length;
  throws(() => lib.apply('plan', { tasks: [{ title: 'ok one' }, { title: '' }] }, 'claude'), /Title is required/);
  assert.equal(lib.view().tasks.length, before, 'a bad plan creates nothing');
  assert(lib.apply('check', {}, 'codex').waiting.some((t) => t.id === made[1].id), 'blocked-by-dependency tasks show as waiting');
  console.log('  5. manager plan: batch create, dependencies, all-or-nothing ✓');

  // ---- 6. validation and who-can-do-what ----
  throws(() => lib.apply('add', { title: 'x'.repeat(141) }, 'claude'), /too long/);
  throws(() => lib.apply('add', { title: '   ' }, 'claude'), /required/);
  throws(() => lib.apply('check', {}, 'Bad Name!'), /Agent id/);
  throws(() => lib.apply('note', { task: 'nonsense', text: 'x' }, 'claude'), /Task id/);
  throws(() => lib.apply('note', { task: 'T-999', text: 'x' }, 'claude'), /No task T-999/);
  throws(() => lib.apply('remove', { task: 'T-003' }, 'claude'), /Only you/, 'agents cannot delete tasks');
  throws(() => lib.apply('assign', { task: 'T-003', to: 'codex' }, 'claude'), /Only you/);
  throws(() => lib.apply('setAgent', { id: 'codex', role: 'Boss' }, 'claude'), /only edit your own/, 'an agent cannot rewrite another agent');
  lib.apply('setAgent', { id: 'claude', role: 'Manager' }, 'claude');
  lib.apply('assign', { task: 'T-003', to: 'codex' }, 'you');
  assert.equal(lib.view().tasks.find((t) => t.id === 'T-003').handoffTo, 'codex');
  lib.apply('remove', { task: 'T-003' }, 'you');
  assert(!lib.view().tasks.some((t) => t.id === 'T-003'));
  console.log('  6. input limits, agent-vs-you permissions ✓');

  // ---- 6b. file-overlap warnings and shared memory ----
  const f1 = lib.apply('add', { title: 'Edit the router', files: 'src/router.js, src/util.js' }, 'claude');
  const f2 = lib.apply('add', { title: 'Also edit the router', files: ['src/router.js'] }, 'claude');
  assert.deepEqual(f1.files, ['src/router.js', 'src/util.js']);
  assert.deepEqual(lib.apply('claim', { task: f1.id }, 'codex').warnings, [], 'no warning when nothing overlaps');
  const w = lib.apply('claim', { task: f2.id }, 'antigravity').warnings;
  assert.equal(w.length, 1); assert(w[0].startsWith(f1.id + ' (codex) also touches src/router.js'), 'warns who holds the same file: ' + w[0]);
  throws(() => lib.apply('add', { title: 'bad', files: '../secrets.txt' }, 'claude'), /inside the repo/, 'files cannot escape the repo');
  throws(() => lib.apply('add', { title: 'bad', files: 'C:/Windows/x' }, 'claude'), /inside the repo/);
  throws(() => lib.apply('add', { title: 'bad', files: '/etc/passwd' }, 'claude'), /inside the repo/);
  throws(() => lib.apply('add', { title: 'bad', files: Array.from({ length: 21 }, (_, i) => 'f' + i + '.js') }, 'claude'), /At most 20/);
  lib.apply('remember', { text: 'Tests need Chrome via PUPPETEER_EXECUTABLE_PATH' }, 'antigravity');
  assert(lib.apply('check', {}, 'scout').memory.some((m) => /PUPPETEER/.test(m.text) && m.by === 'antigravity'), 'another agent sees the shared memory');
  throws(() => lib.apply('remember', { text: '' }, 'claude'), /required/);
  throws(() => lib.apply('remember', { text: 'x'.repeat(501) }, 'claude'), /too long/);
  for (let i = 0; i < 105; i++) lib.apply('remember', { text: 'fact ' + i }, 'claude');
  assert(lib.view().memory.length <= 100, 'memory is capped');
  console.log('  6b. file-overlap warnings, repo-only paths, shared memory ✓');

  // ---- 6c. a goal typed by the user goes to the manager ----
  lib.apply('setAgent', { id: 'claude', role: 'Builder & reviewer' }, 'you'); // earlier in this test Claude was made Manager
  lib.apply('setAgent', { id: 'scout', role: 'Manager' }, 'you');
  const goal = lib.apply('goal', { text: 'Build the OSINT dashboard\nWith severity colours and a PDF report.' }, 'you');
  assert.equal(goal.kind, 'goal'); assert.equal(goal.handoffTo, 'scout', 'goes to the agent whose role is Manager'); assert.equal(goal.priority, 'high');
  assert.match(goal.title, /^Goal: Build the OSINT dashboard$/); assert.match(goal.detail, /BETTER plan/); assert.match(goal.detail, /PDF report/);
  assert.equal(lib.apply('check', {}, 'scout').open[0].id, goal.id, 'the manager sees the goal first');
  const picked = lib.apply('goal', { text: 'Fix the login page', manager: 'claude' }, 'you'); assert.equal(picked.handoffTo, 'claude', 'the user can pick the manager');
  throws(() => lib.apply('goal', { text: 'sneaky' }, 'codex'), /Goals come from you/, 'agents cannot post goals as the user');
  throws(() => lib.apply('goal', { text: '   ' }, 'you'), /Goal is required/);
  throws(() => lib.apply('goal', { text: 'x'.repeat(3500) }, 'you'), /too long/);
  assert.match(lib.exportMarkdown(), /Goal: Build the OSINT dashboard/);
  console.log('  6c. goals from the user: routed to the manager, with a plan-better instruction ✓');

  // ---- 7. many agents writing at the same moment ----
  const startCount = lib.view().tasks.length;
  const runs = Array.from({ length: 24 }, (_, i) => new Promise((resolve) => {
    const p = spawn(process.execPath, [CLI, 'add', 'agent' + (i % 4), 'Parallel task ' + i], { env: { ...process.env, ANGEL_BOARD: board } });
    let err = ''; p.stderr.on('data', (d) => { err += d; }); p.on('close', (code) => resolve({ code, err }));
  }));
  const results = await Promise.all(runs);
  assert(results.every((r) => r.code === 0), 'every writer succeeded: ' + results.filter((r) => r.code).map((r) => r.err).join(' | '));
  const all = lib.view().tasks, ids = all.map((t) => t.id);
  assert.equal(all.length, startCount + 24, 'no write was lost');
  assert.equal(new Set(ids).size, ids.length, 'every task id is unique');
  assert(!fs.existsSync(board + '.lock'), 'lock released');
  console.log('  7. 24 agents writing at once: nothing lost, ids unique, lock cleared ✓');

  // ---- 8. a damaged board is refused, never overwritten ----
  const good = fs.readFileSync(board, 'utf8');
  fs.writeFileSync(board, '{ this is not json');
  throws(() => lib.apply('check', {}, 'claude'), /damaged/);
  assert.equal(fs.readFileSync(board, 'utf8'), '{ this is not json', 'the damaged file was left alone for you to fix');
  assert(!fs.existsSync(board + '.lock'), 'lock released after the error');
  fs.writeFileSync(board, good);
  console.log('  8. damaged board: clear error, file untouched ✓');

  // ---- 9. the CLI agents actually use ----
  const cli = (...args) => spawnSync(process.execPath, [CLI, ...args], { env: { ...process.env, ANGEL_BOARD: board }, encoding: 'utf8' });
  let r = cli('check', 'codex');
  assert.equal(r.status, 0); assert.match(r.stdout, /ANGEL · Codex \(GPT Pro\) \(codex\)/); assert.match(r.stdout, /Next:/); assert.match(r.stdout, /Other agents:/);
  r = cli('remember', 'codex', 'CLI memory works'); assert.equal(r.status, 0);
  r = cli('check', 'claude'); assert.match(r.stdout, /Shared memory/); assert.match(r.stdout, /CLI memory works/);
  r = cli('memory'); assert.equal(r.status, 0); assert.match(r.stdout, /CLI memory works/);
  r = cli('check', 'scout'); assert.match(r.stdout, /GOAL FROM USER/); assert.match(r.stdout, /The user sent a goal/);
  r = cli('claim', 'codex', 'T-999'); assert.equal(r.status, 1); assert.match(r.stderr, /No task T-999/);
  const planFile = path.join(dir, 'plan.json');
  fs.writeFileSync(planFile, JSON.stringify([{ title: 'From a file', for: 'claude' }, { title: 'Then this', after: [0] }]));
  r = cli('plan', 'scout', planFile); assert.equal(r.status, 0); assert.match(r.stdout, /Plan created: 2 tasks/);
  r = cli('plan', 'scout', path.join(dir, 'nope.json')); assert.equal(r.status, 1);
  fs.writeFileSync(planFile, 'not json'); r = cli('plan', 'scout', planFile); assert.equal(r.status, 1); assert.match(r.stderr, /must be JSON/);
  r = cli('status'); assert.equal(r.status, 0); assert.match(r.stdout, /AGENTS/);
  r = cli('export'); assert.equal(r.status, 0);
  const md = lib.exportMarkdown(); assert.match(md, /# Angel task board/); assert.match(md, /\| T-001 \| done/);
  assert(fs.existsSync(path.join(path.dirname(process.env.ANGEL_BOARD), 'TASKS.md')), 'export writes next to the board in use, never into the real angel/ folder');
  console.log('  9. CLI: check output, errors, plan from file, status, export ✓');

  // ---- 10. dashboard server: local only, writes need the header ----
  const { start } = require('../../../components/angel/server');
  const server = start({ port: 0 });
  await new Promise((res) => server.once('listening', res));
  const port = server.address().port;
  const call = (method, p, { headers = {}, body } = {}) => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: p, method, headers: { host: '127.0.0.1:' + port, ...headers } }, (res) => { let d = ''; res.on('data', (c) => { d += c; }); res.on('end', () => resolve({ status: res.statusCode, body: d })); });
    req.on('error', reject); if (body) req.write(body); req.end();
  });
  assert.equal((await call('GET', '/')).status, 200); assert.match((await call('GET', '/')).body, /Angel/);
  const page = (await call('GET', '/')).body, inline = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert(inline.length >= 1); for (const code of inline) new Function(code); // the dashboard's own script must parse, or the page stays blank
  const api = await call('GET', '/api/board'); assert.equal(api.status, 200);
  const data = JSON.parse(api.body); assert(data.board.agents.claude); assert(data.repo === null || Array.isArray(data.repo.commits));
  assert.equal((await call('GET', '/', { headers: { host: 'evil.example.com' } })).status, 403, 'wrong Host refused (DNS-rebinding protection)');
  const post = { 'content-type': 'application/json' };
  assert.equal((await call('POST', '/api/op', { headers: post, body: JSON.stringify({ op: 'add', args: { title: 'x' } }) })).status, 403, 'writes need the X-Angel header');
  assert.equal((await call('POST', '/api/op', { headers: { ...post, 'x-angel': '1', origin: 'https://evil.example.com' }, body: JSON.stringify({ op: 'add', args: { title: 'x' } }) })).status, 403, 'other websites refused');
  assert.equal((await call('POST', '/api/op', { headers: { 'x-angel': '1', 'content-type': 'text/plain' }, body: '{}' })).status, 415);
  assert.equal((await call('POST', '/api/op', { headers: { ...post, 'x-angel': '1' }, body: 'nope' })).status, 400);
  assert.equal((await call('POST', '/api/op', { headers: { ...post, 'x-angel': '1' }, body: JSON.stringify({ op: 'add', args: { title: 'y'.repeat(40000) } }) })).status, 413, 'oversized body refused');
  const ok = await call('POST', '/api/op', { headers: { ...post, 'x-angel': '1', origin: 'http://127.0.0.1:' + port }, body: JSON.stringify({ op: 'add', args: { title: 'From the dashboard', for: 'claude' } }) });
  assert.equal(ok.status, 200); assert.equal(JSON.parse(ok.body).result.createdBy, 'you');
  const bad = await call('POST', '/api/op', { headers: { ...post, 'x-angel': '1' }, body: JSON.stringify({ op: 'add', args: { title: '' } }) });
  assert.equal(bad.status, 400); assert.match(JSON.parse(bad.body).error, /required/);
  const sent = await call('POST', '/api/op', { headers: { ...post, 'x-angel': '1', origin: 'http://127.0.0.1:' + port }, body: JSON.stringify({ op: 'goal', args: { text: 'Send box works', manager: 'claude' } }) });
  assert.equal(sent.status, 200); assert.equal(JSON.parse(sent.body).result.kind, 'goal');
  assert.equal((await call('POST', '/api/op', { headers: { ...post, 'x-angel': '1' }, body: JSON.stringify({ op: 'goal', args: { text: '' } }) })).status, 400);
  assert.equal((await call('GET', '/nothing')).status, 404);
  server.closeAllConnections(); await new Promise((res) => server.close(res));
  console.log('  10. dashboard: local-only host/origin checks, write header, size limit, working add ✓');

  console.log('PASS: Angel — agent task board with claim/handoff/review/dependency rules, manager batch plans, safe simultaneous writers, damaged-file protection, the CLI, and a locked-down local dashboard.');
}
main().then(() => { fs.rmSync(dir, { recursive: true, force: true }); }).catch((e) => { console.error(e); fs.rmSync(dir, { recursive: true, force: true }); process.exitCode = 1; });
