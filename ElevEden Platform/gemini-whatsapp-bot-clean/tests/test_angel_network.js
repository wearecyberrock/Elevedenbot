'use strict';
// Angel Network: the live node map of Eden. Checks the graph is complete and honest (built only from reported state,
// "unknown" when nobody reported), Eden and its brain as one centre, delegation and upgrade states, both server
// modes, and the page in Chrome: the angel face and its moods, line colours, layers and drill-down, the line
// inspector, the Delegation / Proposals / Activity tabs, approving a proposal, and the prompt bar (Ask Eden and
// Send to the team). Eden's live state is a labelled TEST FIXTURE; Eden's chat reply is a labelled TEST DOUBLE; the
// Angel board is a temporary file.
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'angel-network-'));
process.env.ANGEL_BOARD = path.join(dir, 'board.json');
process.env.ANGEL_CLOUD_SYNC = '0';
process.env.ANGEL_RUNNER = '0';
const t0 = Date.now();
const task = (id, title, status, owner, files, extra = {}) => ({ id, title, status, owner, priority: 'normal', files, history: [], ...extra });
fs.writeFileSync(process.env.ANGEL_BOARD, JSON.stringify({
  version: 1, createdAt: t0, updatedAt: t0, nextId: 6, memory: [], log: [],
  agents: {
    claude: { id: 'claude', name: 'Claude Code', role: 'Builder & reviewer', status: 'working', task: 'T-001', lastSeen: t0 - 60000 },
    codex: { id: 'codex', name: 'Codex (GPT Pro)', role: 'Builder', status: 'working', task: 'T-005', lastSeen: t0 - 30000 },
  },
  tasks: [
    task('T-001', 'Speed up Nose lookups', 'claimed', 'claude', ['modules/chappa-bot/nose/service.js']),
    task('T-002', 'Tighten Burmonte follow-up wording', 'review', 'codex', ['knowledge/playbook.md', 'modules/broadcast/checkupService.js'],
      { history: [{ at: t0 - 5000, by: 'codex', action: 'review', note: 'Shortened the follow-up; test_burmonte_sales passes.' }] }),
    task('T-003', 'Write Quantgent risk docs', 'open', null, []),
    task('T-004', 'Old finished task', 'done', 'claude', []),
    task('T-005', 'Update the God\'s Eye build', 'claimed', 'codex', ['modules/chappa-bot/viewer/gods-eye-build/index.html']),
  ],
}));
const { buildNetwork, areaForFile } = require('../../../components/angel/network');
const lib = require('../../../components/angel/lib');

const FIXTURE_EDEN = { // TEST FIXTURE: what Eden's snapshot reports
  version: '3.1.0-beta.1', uptimeSeconds: 7200,
  whatsapp: { ready: false, paired: true },
  providers: [{ id: 'business:primary:gemini', adapter: 'gemini', model: 'gemini-2.5-flash', enabled: true, configured: true }, { id: 'business:primary:openai', adapter: 'openai', model: 'gpt-4o-mini', enabled: true, configured: false }],
  bots: [{ id: 'business:primary', providers: ['business:primary:gemini', 'business:primary:openai'] }],
  businesses: [{ id: 'island-kitchen', label: 'Island Kitchen', connected: false }],
  chappaTools: [{ id: 'nmap', binary: 'nmap', state: 'ready' }, { id: 'exiftool', binary: 'exiftool', state: 'not_installed', reason: 'exiftool is not installed.' }],
  configVersions: [{ id: 'baseline-1', kind: 'baseline', current: false }, { id: 'ref-1', kind: 'reference', current: true }],
  hermes: { configured: false, healthy: false, version: 'v0.22.2' }, persona: true, rea: true,
  godsEye: { built: true }, quantgent: { mounted: true }, evolving: false,
};
const runners = { agents: { claude: { enabled: true, running: true }, codex: { enabled: false, running: false }, hermes: { enabled: false, running: false } } };
const repo = { root: 'Desktop', branch: 'main', changed: 2, remote: 'https://github.com/wearecyberrock/Elevedenbot.git', commits: [{ hash: 'abc1234', subject: 'feat: something', author: 'wearecyberrock', when: '1 hour ago' }] };

(async () => {
  // 1. Graph integrity, honesty, and Eden as one centre with its brain
  const net = buildNetwork({ board: lib.view(), runners, repo, eden: FIXTURE_EDEN });
  const ids = new Set(net.nodes.map((n) => n.id));
  assert.equal(ids.size, net.nodes.length, 'node ids are unique');
  assert.equal(net.edges.filter((e) => !ids.has(e.from) || !ids.has(e.to)).length, 0, 'every line connects two real nodes');
  const parentOf = new Map(net.edges.filter((e) => e.kind === 'contains').map((e) => [e.to, e.from]));
  for (const n of net.nodes) if (n.id !== 'eden') assert(parentOf.has(n.id), 'every node sits inside a layer: ' + n.id);
  const N = (id) => net.nodes.find((n) => n.id === id);
  const E = (from, to, kind) => net.edges.find((e) => e.from === from && e.to === to && (!kind || e.kind === kind));
  assert.equal(net.inEden, true);
  for (const id of ['whagwan', 'chappa', 'quantgent', 'angel', 'models']) assert.equal(N(id).layer, 1, id + ' is a domain');
  assert.equal(N('brain'), undefined, 'Eden and its brain are one centre node, not a separate domain');
  for (const id of ['brain:hermes', 'brain:persona', 'brain:rea']) { assert.equal(parentOf.get(id), 'eden', id + ' belongs to Eden'); assert.equal(N(id).inner, true); }
  assert.match(N('eden').details.Brain, /usual AI model/, 'Eden says which brain is answering');
  assert.equal(N('bot:primary').state, 'warning', 'WhatsApp paired but not ready = needs attention');
  assert.equal(E('ext:whatsapp', 'bot:primary').state, 'warning', 'a session that is starting is amber, not red');
  assert.equal(N('provider:business:primary:openai').state, 'off', 'provider without a credential is "not set up"');
  assert.equal(N('provider:business:primary:gemini').state, 'ok');
  assert.equal(N('tool:nmap').state, 'ok'); assert.equal(N('tool:exiftool').state, 'off');
  assert.equal(N('brain:hermes').state, 'off', 'Hermes not configured is shown as not set up, not as working');
  assert.equal(E('chappa:redeye', 'chappa:godseye').label, 'Fused view: camera and location pins');
  assert(net.nodes.every((n) => typeof n.doing === 'string' && n.doing.length > 0), 'every node has a descriptive doing property');
  assert.match(N('eden').doing, /Supervising platform/, 'Eden reports what it is doing');
  assert.match(N('agent:claude').doing, /Working on T-001/, 'active agent reports its current task');
  assert.match(N('agent:codex').doing, /Upgrading: T-005/, 'agent on upgrade task reports upgrade activity');
  console.log('  1. complete, connected graph; Eden and its brain are one centre; states come only from what Eden reported ✓');

  // 2. Delegation, upgrades and the face's mood
  assert.equal(N('task:T-004'), undefined, 'finished tasks are not drawn');
  assert.equal(N('task:T-001').state, 'active'); assert.equal(N('task:T-001').owner, 'claude');
  assert.equal(E('agent:claude', 'task:T-001', 'delegates').state, 'active', 'the agent working on a task has a live line to it');
  assert.equal(E('eden', 'agent:claude', 'delegates').state, 'active', 'Eden delegates to the agent (Delegation view)');
  assert.equal(E('eden', 'agent:claude', 'delegates').view, 'delegation');
  assert.equal(E('task:T-001', 'chappa:nose', 'changes').state, 'active', 'its work lands in Nose');
  assert.equal(N('task:T-002').state, 'warning'); assert.match(N('task:T-002').summary, /waiting for your approval/);
  assert(E('task:T-002', 'whagwan:playbook', 'changes') && E('task:T-002', 'whagwan:followups', 'changes'), 'a task touching two areas points at both');
  assert.equal(N('task:T-005').state, 'upgrading', 'an update task being worked on is "upgrading"');
  assert.equal(E('task:T-005', 'chappa:godseye', 'changes').state, 'upgrading');
  assert.equal(E('agent:codex', 'task:T-005', 'delegates').state, 'upgrading');
  assert.deepEqual(net.mood, { delegating: true, upgrading: true, alarm: false }, 'the face shows delegating and upgrading, no alarm');
  const evolving = buildNetwork({ board: lib.view(), runners, repo, eden: { ...FIXTURE_EDEN, evolving: true } });
  assert.equal(evolving.nodes.find((n) => n.id === 'whagwan:playbook').state, 'upgrading', 'Evolve running = the playbook is upgrading');
  const down = buildNetwork({ board: lib.view(), runners, repo, eden: { ...FIXTURE_EDEN, whatsapp: { ready: false, paired: false } } });
  assert.equal(down.mood.alarm, true, 'WhatsApp down raises the alarm on the face');
  assert.equal(down.edges.find((e) => e.from === 'ext:whatsapp' && e.to === 'bot:primary').state, 'down', 'and its line turns red');
  for (const [file, area] of [['modules/chappa-bot/nose/service.js', 'chappa:nose'], ['ElevEden Platform/gemini-whatsapp-bot-clean/modules/quantgent/x.js', 'quantgent'], ['knowledge/playbook.md', 'whagwan:playbook'], ['ElevEden Platform/eden-agent/agent/core.py', 'brain:hermes'], ['rea/src/x.ts', 'brain:rea'], ['README.md', 'eden']]) assert.equal(areaForFile(file), area, file);
  console.log('  2. delegation (Eden → agent → task → where the work lands), upgrades and alarms from real signals ✓');

  // 3. Outside Eden: nothing is guessed
  const alone = buildNetwork({ board: lib.view(), runners, repo, eden: null });
  assert.equal(alone.inEden, false);
  for (const id of ['eden', 'bot:primary', 'chappa:nose', 'brain:hermes']) assert.equal(alone.nodes.find((n) => n.id === id).state, 'unknown', id + ' is "not reported" outside Eden');
  console.log('  3. outside Eden, Eden\'s parts are "not reported", never invented ✓');

  // 4. Server: standalone and mounted inside Eden (with a snapshot, and with a failing snapshot)
  const { start, mount } = require('../../../components/angel/server');
  const alone2 = start({ port: 0 });
  await new Promise((r) => alone2.once('listening', r));
  const sbase = 'http://127.0.0.1:' + alone2.address().port;
  let r = await fetch(sbase + '/angel/network');
  assert.equal(r.status, 200); assert.match(await r.text(), /Angel · Network/);
  let body = await (await fetch(sbase + '/api/angel/network')).json();
  assert.equal(body.inEden, false); assert(body.nodes.length > 20);
  alone2.close();
  const express = require('express');
  const app = express();
  let failSnapshot = false;
  app.use((req, res, next) => { req.actor = { username: 'admin', role: 'admin' }; next(); });
  const chats = [];
  app.post('/api/eden/chat', express.json(), (req, res) => { chats.push(req.body); res.json({ reply: 'At your service. Everything is in order.' }); }); // TEST DOUBLE for Eden's chat
  mount(app, { snapshot: async () => { if (failSnapshot) throw new Error('snapshot exploded'); return FIXTURE_EDEN; } });
  const srv = app.listen(0, '127.0.0.1'); await new Promise((res) => srv.once('listening', res));
  const base = 'http://127.0.0.1:' + srv.address().port;
  body = await (await fetch(base + '/api/angel/network')).json();
  assert.equal(body.inEden, true); assert.equal(body.snapshotError, null);
  failSnapshot = true;
  body = await (await fetch(base + '/api/angel/network')).json();
  assert.equal(body.inEden, false); assert.equal(body.snapshotError, 'snapshot exploded', 'a failing snapshot is reported, and the map still loads');
  failSnapshot = false;
  console.log('  4. served standalone and inside Eden; a failing snapshot is reported, not hidden ✓');

  // 5. The page in Chrome
  const CHROME = process.env.PUPPETEER_EXECUTABLE_PATH || ['/usr/bin/chromium', '/usr/bin/google-chrome', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].find((p) => fs.existsSync(p));
  if (!CHROME) { console.log('  5. SKIPPED: no Chrome found for the page check'); }
  else {
    const puppeteer = require('puppeteer');
    const browser = await puppeteer.launch({ headless: true, executablePath: CHROME, args: ['--no-sandbox'] });
    let page;
    const shot = (name) => process.env.ANGEL_NETWORK_SHOT ? page.screenshot({ path: process.env.ANGEL_NETWORK_SHOT.replace(/\.png$/, '') + '-' + name + '.png' }) : null;
    try {
      page = await browser.newPage(); const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.setViewport({ width: 1440, height: 900 });
      await page.evaluateOnNewDocument(() => { try { localStorage.clear(); } catch {} });
      await page.goto(base + '/angel/network');
      await page.waitForFunction(() => document.querySelectorAll('#nodes .node').length > 20, { timeout: 15000 });
      // the angel face at the centre, with its mood
      await page.waitForSelector('#face.angel');
      assert.equal(await page.$('#nodes .node[data-id="eden"]'), null, 'Eden is drawn as the face, not a plain node');
      assert(await page.$('#face.delegating'), 'face glows while work is delegated');
      assert(await page.$('#face.upgrading'), 'the halo pulses while an upgrade runs');
      assert.equal(await page.$('#face.alarm'), null);
      assert.equal(await page.$$eval('#face .feather', (f) => f.length), 0, 'wings removed from face');
      assert.equal(await page.$$eval('#face .coil', (c) => c.length), 10, 'ten arc-reactor coil segments');
      assert.match(await page.$eval('#gStatus', (n) => n.textContent), /System status/i, 'HUD system status gauge');
      assert.match(await page.$eval('#gNet', (n) => n.textContent), /Network.*ms/i, 'HUD network latency gauge');
      assert.match(await page.$eval('#gWork', (n) => n.textContent), /Delegation.*2.*open tasks/i, 'HUD delegation gauge');
      assert.match(await page.$eval('#gProps', (n) => n.textContent), /Proposals.*1.*waiting for you/i, 'HUD proposals gauge');
      assert.match(await page.$eval('#term', (n) => n.textContent), /DIAGNOSTIC TERMINAL.*E\.D\.E\.N\. ONLINE/i, 'HUD diagnostic terminal');
      assert(await page.$('#nodes .node[data-id="brain:hermes"]'), 'the brain\'s parts orbit Eden');
      assert.equal(await page.$('#nodes .node[data-id^="task:"]'), null, 'tasks only appear in the Delegation view');
      assert(await page.$('.edge.c-amber[data-e="data:ext:whatsapp>bot:primary"]'), 'a reconnecting connection is an amber line');
      assert(await page.$('#doingToggle'), 'What they are doing toggle exists');
      assert(await page.$('#nodes .node text.node-doing'), 'nodes display what they are doing on the web map');
      await shot('map');
      // select a domain, then open its inner layer
      await page.click('#nodes .node[data-id="chappa"] .core');
      await page.waitForFunction(() => /Chappa/.test(document.querySelector('#inspector h2')?.textContent || ''));
      assert(await page.$('#inspector .doing-card'), 'inspector displays dedicated What it is doing card');
      await page.click('#inspector [data-focus="chappa"]');
      await page.waitForFunction(() => document.querySelector('#crumbs .cur')?.textContent === 'Chappa');
      assert(await page.$('#nodes .node[data-id="tool:nmap"]'), 'the inner layer shows the tools inside Chappa');
      assert.equal(await page.$eval('#faceLayer', (n) => n.style.display), 'none', 'the face belongs to Eden\'s own layer');
      // inspect a line
      await page.$eval('.ehit[data-eid="data:chappa:nose>chappa:redeye"]', (p) => p.dispatchEvent(new MouseEvent('click', { bubbles: true })));
      await page.waitForFunction(() => /Investigation results/.test(document.querySelector('#inspector')?.textContent || ''));
      assert.match(await page.$eval('#inspector', (n) => n.textContent), /Reported by\s*Nose/);
      await page.click('#crumbs button[data-focus="eden"]');
      await page.waitForFunction(() => document.querySelector('#crumbs .cur')?.textContent === 'Eden');
      // Delegation tab: Eden → agents → tasks, green for work in progress, pulsing for upgrades
      await page.click('.tabs [data-tab="delegation"]');
      await page.waitForSelector('#nodes .node[data-id="task:T-001"]');
      assert(await page.$('.edge.c-green[data-e="delegates:eden>agent:claude"]'), 'Eden → agent line is green while the agent works');
      assert(await page.$('.edge.c-green.flow[data-e="delegates:agent:claude>task:T-001"]'), 'and moves');
      assert(await page.$('.edge.c-pulse[data-e="delegates:agent:codex>task:T-005"]'), 'an upgrade pulses');
      assert(await page.$('#nodes .node.ghost[data-id="chappa:nose"]'), 'where the work lands is shown at the rim');
      await shot('delegation');
      // Proposals: approve the waiting task
      assert.equal(await page.$eval('#propCount', (n) => n.textContent), '1');
      await page.click('.tabs [data-tab="proposals"]');
      await page.waitForSelector('.prop[data-task="T-002"]');
      assert.match(await page.$eval('.prop[data-task="T-002"] .note', (n) => n.textContent), /test_burmonte_sales passes/, 'the agent\'s review note is shown');
      await page.click('.prop[data-task="T-002"] [data-reject]');
      await page.waitForFunction(() => /Write what needs fixing/.test(document.querySelector('.prop[data-task="T-002"] .msg')?.textContent || ''));
      await page.type('.prop[data-task="T-002"] textarea', 'Looks good.');
      await page.click('.prop[data-task="T-002"] [data-approve]');
      await page.waitForFunction(() => !document.querySelector('.prop[data-task="T-002"]'), { timeout: 10000 });
      assert.equal(lib.view().tasks.find((t) => t.id === 'T-002').status, 'done', 'approving in Proposals completes the task on the board');
      // Activity
      await page.click('.tabs [data-tab="activity"]');
      await page.waitForFunction(() => /approved/.test(document.querySelector('#panel')?.textContent || ''));
      assert.match(await page.$eval('#panel', (n) => n.textContent), /[0-9a-f]{7,} [a-z]/, 'the real repository commits are listed');
      // The prompt bar: Ask Eden, then Send to the team
      await page.click('.tabs [data-tab="map"]');
      await page.type('#prompt', 'How is everything?');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => /At your service/.test(document.querySelector('#msgs')?.textContent || ''));
      assert.equal(chats.length, 1); assert.equal(chats[0].message, 'How is everything?');
      await page.click('[data-mode="goal"]');
      await page.type('#prompt', 'Add review cards with diffs');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => /Sent to the team as T-/.test(document.querySelector('#msgs')?.textContent || ''));
      assert(lib.view().tasks.some((t) => /^Goal: Add review cards with diffs/.test(t.title)), 'the goal is on the board for the manager agent');
      await shot('chat');
      // search and legend
      await page.type('#search', 'burmonte');
      await page.waitForSelector('#nodes .node.match[data-id="bot:primary"]');
      await page.click('#legendBtn');
      assert.equal(await page.$eval('#legend', (n) => n.hidden), false);
      assert.deepEqual(errors, [], 'no page errors');
      console.log('  5. page: angel face and moods, line colours, layers, line inspector, Delegation/Proposals/Activity tabs, approve, Ask Eden and Send to the team ✓');
    } finally { await browser.close(); }
  }
  srv.close();
  console.log('PASS: Angel Network - honest live graph with Eden at the centre, delegation and upgrades, both server modes, interactive page with tabs, approvals and the prompt bar.');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
