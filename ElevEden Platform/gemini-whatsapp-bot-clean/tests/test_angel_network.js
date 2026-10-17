'use strict';
// Angel Network: the live node map of Eden. Checks the graph is complete and honest (built only from reported state,
// "unknown" when nobody reported), the delegation layer (agents -> tasks -> where the work lands), both server modes,
// and the page in Chrome (layers, drill-down, line inspector, views, search). Eden's live state is a labelled
// TEST FIXTURE; the Angel board is a temporary file.
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'angel-network-'));
process.env.ANGEL_BOARD = path.join(dir, 'board.json');
process.env.ANGEL_CLOUD_SYNC = '0';
process.env.ANGEL_RUNNER = '0';
const t0 = Date.now();
fs.writeFileSync(process.env.ANGEL_BOARD, JSON.stringify({
  version: 1, createdAt: t0, updatedAt: t0, nextId: 5, memory: [], log: [],
  agents: {
    claude: { id: 'claude', name: 'Claude Code', role: 'Builder & reviewer', status: 'working', task: 'T-001', lastSeen: t0 - 60000 },
    codex: { id: 'codex', name: 'Codex (GPT Pro)', role: 'Builder', status: 'idle', task: null, lastSeen: 0 },
  },
  tasks: [
    { id: 'T-001', title: 'Speed up Nose lookups', status: 'claimed', owner: 'claude', priority: 'high', files: ['modules/chappa-bot/nose/service.js'], history: [] },
    { id: 'T-002', title: 'Tighten Burmonte follow-up wording', status: 'review', owner: 'codex', priority: 'normal', files: ['knowledge/playbook.md', 'modules/broadcast/checkupService.js'], history: [] },
    { id: 'T-003', title: 'Write Quantgent risk docs', status: 'open', owner: null, priority: 'low', files: [], history: [] },
    { id: 'T-004', title: 'Old finished task', status: 'done', owner: 'claude', files: [], history: [] },
  ],
}));
const { buildNetwork, areaForFile } = require('../angel/network');
const lib = require('../angel/lib');

const FIXTURE_EDEN = { // TEST FIXTURE: what Eden's snapshot reports
  version: '3.1.0-beta.1', uptimeSeconds: 7200,
  whatsapp: { ready: false, paired: true },
  providers: [{ id: 'business:primary:gemini', adapter: 'gemini', model: 'gemini-2.5-flash', enabled: true, configured: true }, { id: 'business:primary:openai', adapter: 'openai', model: 'gpt-4o-mini', enabled: true, configured: false }],
  bots: [{ id: 'business:primary', providers: ['business:primary:gemini', 'business:primary:openai'] }],
  businesses: [{ id: 'island-kitchen', label: 'Island Kitchen', connected: false }],
  chappaTools: [{ id: 'nmap', binary: 'nmap', state: 'ready' }, { id: 'exiftool', binary: 'exiftool', state: 'not_installed', reason: 'exiftool is not installed.' }],
  configVersions: [{ id: 'baseline-1', kind: 'baseline', current: false }, { id: 'ref-1', kind: 'reference', current: true }],
  hermes: { configured: false, healthy: false, version: 'v0.22.2' }, persona: true, rea: true,
  godsEye: { built: true }, quantgent: { mounted: true },
};
const runners = { agents: { claude: { enabled: true, running: true }, codex: { enabled: false, running: false }, hermes: { enabled: false, running: false } } };
const repo = { root: 'Desktop', branch: 'main', changed: 2, remote: 'https://github.com/wearecyberrock/Elevedenbot.git', commits: [{ hash: 'abc1234', subject: 'feat: something' }] };

(async () => {
  // 1. Graph integrity and honesty
  const net = buildNetwork({ board: lib.view(), runners, repo, eden: FIXTURE_EDEN });
  const ids = new Set(net.nodes.map((n) => n.id));
  assert.equal(ids.size, net.nodes.length, 'node ids are unique');
  assert.equal(net.edges.filter((e) => !ids.has(e.from) || !ids.has(e.to)).length, 0, 'every line connects two real nodes');
  const parentOf = new Map(net.edges.filter((e) => e.kind === 'contains').map((e) => [e.to, e.from]));
  for (const n of net.nodes) if (n.id !== 'eden') assert(parentOf.has(n.id), 'every node sits inside a layer: ' + n.id);
  const N = (id) => net.nodes.find((n) => n.id === id);
  const E = (from, to, kind) => net.edges.find((e) => e.from === from && e.to === to && (!kind || e.kind === kind));
  assert.equal(net.inEden, true);
  for (const id of ['whagwan', 'chappa', 'quantgent', 'angel', 'brain', 'models']) assert.equal(N(id).layer, 1, id + ' is a domain');
  assert.equal(N('bot:primary').state, 'warning', 'WhatsApp paired but not ready = needs attention');
  assert.equal(E('ext:whatsapp', 'bot:primary').state, 'down');
  assert.equal(N('provider:business:primary:openai').state, 'off', 'provider without a credential is "not set up"');
  assert.equal(N('provider:business:primary:gemini').state, 'ok');
  assert.equal(N('tool:nmap').state, 'ok'); assert.equal(N('tool:exiftool').state, 'off');
  assert.match(N('tool:exiftool').summary, /not installed/);
  assert.equal(N('brain:hermes').state, 'off', 'Hermes not configured is shown as not set up, not as working');
  assert.equal(N('brain:hermes').details['Vendored version'], 'v0.22.2');
  assert.equal(N('chappa:godseye').state, 'ok');
  assert.equal(N('bot:island-kitchen').state, 'off');
  assert.equal(N('whagwan:playbook').details['Approved reference'], 'available');
  assert.equal(E('chappa:redeye', 'chappa:godseye').label, 'Fused view: camera and location pins');
  console.log('  1. complete, connected graph; states come only from what Eden reported ✓');

  // 2. Delegation layer
  assert.equal(N('task:T-004'), undefined, 'finished tasks are not drawn');
  assert.equal(N('task:T-001').state, 'active');
  assert.equal(E('agent:claude', 'task:T-001', 'delegates').state, 'active', 'the agent working on a task has a live line to it');
  assert.equal(E('task:T-001', 'chappa:nose', 'changes').state, 'active', 'its work lands in Nose');
  assert.equal(N('task:T-002').state, 'warning'); assert.match(N('task:T-002').summary, /waiting for your approval/);
  assert(E('task:T-002', 'whagwan:playbook', 'changes') && E('task:T-002', 'whagwan:followups', 'changes'), 'a task touching two areas points at both');
  assert.equal(N('agent:claude').state, 'active', 'running agent');
  assert(N('agent:hermes'), 'the hermes runner agent appears even before it has board history');
  assert.equal(E('agent:hermes', 'brain:hermes', 'delegates').state, 'off');
  assert.match(N('angel:board').summary, /1 waiting for your review/);
  for (const [file, area] of [['modules/chappa-bot/nose/service.js', 'chappa:nose'], ['ElevEden Platform/gemini-whatsapp-bot-clean/modules/quantgent/x.js', 'quantgent'], ['knowledge/playbook.md', 'whagwan:playbook'], ['ElevEden Platform/eden-agent/agent/core.py', 'brain:hermes'], ['rea/src/x.ts', 'brain:rea'], ['README.md', 'eden']]) assert.equal(areaForFile(file), area, file);
  console.log('  2. delegation: agent → task → where the work lands; review tasks flagged for approval ✓');

  // 3. Outside Eden: nothing is guessed
  const alone = buildNetwork({ board: lib.view(), runners, repo, eden: null });
  assert.equal(alone.inEden, false);
  for (const id of ['eden', 'bot:primary', 'chappa:nose', 'brain:hermes']) assert.equal(alone.nodes.find((n) => n.id === id).state, 'unknown', id + ' is "not reported" outside Eden');
  console.log('  3. outside Eden, Eden\'s parts are "not reported", never invented ✓');

  // 4. Server: standalone and mounted inside Eden (with a snapshot, and with a failing snapshot)
  const { start, mount } = require('../angel/server');
  const alone2 = start({ port: 0 });
  await new Promise((r) => alone2.once('listening', r));
  const sbase = 'http://127.0.0.1:' + alone2.address().port;
  let r = await fetch(sbase + '/angel/network');
  assert.equal(r.status, 200); assert.match(await r.text(), /Angel · Network/);
  r = await fetch(sbase + '/api/angel/network'); let body = await r.json();
  assert.equal(body.inEden, false); assert(body.nodes.length > 20);
  alone2.close();
  const express = require('express');
  const app = express();
  let failSnapshot = false;
  app.use((req, res, next) => { req.actor = { username: 'admin', role: 'admin' }; next(); });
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
    try {
      const page = await browser.newPage(); const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.setViewport({ width: 1440, height: 900 });
      await page.evaluateOnNewDocument(() => { try { localStorage.clear(); } catch {} });
      await page.goto(base + '/angel/network');
      await page.waitForFunction(() => document.querySelectorAll('#nodes .node').length > 20, { timeout: 15000 });
      const count = await page.$$eval('#nodes .node', (n) => n.length);
      assert(count > 20, 'the whole system is drawn: ' + count + ' nodes');
      assert.equal(await page.$('#nodes .node[data-id^="task:"]'), null, 'tasks only appear in the Delegation view');
      // select a domain, then open its inner layer
      await page.click('#nodes .node[data-id="chappa"] .core');
      await page.waitForFunction(() => /Chappa/.test(document.querySelector('#inspector h2')?.textContent || ''));
      await page.click('#inspector [data-focus="chappa"]');
      await page.waitForFunction(() => document.querySelector('#crumbs .cur')?.textContent === 'Chappa');
      assert(await page.$('#nodes .node[data-id="chappa:nose"]'), 'inner layer shows Nose');
      assert(await page.$('#nodes .node[data-id="tool:nmap"]'), 'and the tools inside Chappa');
      // inspect a line
      await page.$eval('.ehit[data-eid="data:chappa:nose>chappa:redeye"]', (p) => p.dispatchEvent(new MouseEvent('click', { bubbles: true })));
      await page.waitForFunction(() => /Investigation results/.test(document.querySelector('#inspector')?.textContent || ''));
      assert.match(await page.$eval('#inspector', (n) => n.textContent), /Reported by\s*Nose/);
      // back up via the breadcrumb, switch to Delegation
      await page.click('#crumbs button[data-focus="eden"]');
      await page.waitForFunction(() => document.querySelector('#crumbs .cur')?.textContent === 'Eden');
      await page.select('#viewSel', 'delegation');
      await page.waitForSelector('#nodes .node[data-id="task:T-001"]');
      assert(await page.$('#nodes .node.ghost[data-id="chappa:nose"]'), 'where the work lands is shown at the rim (ghost node)');
      assert(await page.$('.edge.s-active[data-e="delegates:agent:claude>task:T-001"]'), 'a moving line for work in progress');
      // search and legend
      await page.select('#viewSel', 'system');
      await page.type('#search', 'burmonte');
      await page.waitForSelector('#nodes .node.match[data-id="bot:primary"]');
      await page.click('#legendBtn');
      assert.equal(await page.$eval('#legend', (n) => n.hidden), false);
      if (process.env.ANGEL_NETWORK_SHOT) {
        await page.$eval('#search', (n) => { n.value = ''; n.dispatchEvent(new Event('input')); });
        await page.click('#legendBtn');
        await page.click('#nodes .node[data-id="chappa:redeye"] .core');
        await new Promise((res) => setTimeout(res, 600));
        await page.screenshot({ path: process.env.ANGEL_NETWORK_SHOT });
      }
      assert.deepEqual(errors, [], 'no page errors');
      console.log('  5. page: layers, drill-down, breadcrumbs, line inspector, delegation view, search and legend work in Chrome ✓');
    } finally { await browser.close(); }
  }
  srv.close();
  console.log('PASS: Angel Network - honest live graph of Eden, delegation layer, both server modes, interactive page.');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
