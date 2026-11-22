// A model by task (owner order 2026-11-22, item 1; plan section 4, item 4), in a real browser.
//
//   NODE_PATH=<a folder with playwright> node tests/browser_model_routing_e2e.mjs [screenshot dir]
//   CHROMIUM=/path/to/chrome-headless-shell uses a browser already on the machine; CHANNEL=chrome uses Google Chrome.
//   PYTHON=/path/to/python picks the Python that runs the server (default webui/.venv/bin/python).
//
// It starts everything itself and stops it at the end: the stand-in ComfyUI (tests/comfyui_standin.py), so a picture
// task has a model that runs without a GPU, and a real Assimilis server (webui/server.py) in a scratch state folder
// whose config names five text models on a provider that is not there. Then:
//   1. an AI Brain's picker offers "Auto" above every agent's models, grouped by type, and a way to the routing panel;
//   2. on Auto, a picture task goes to a picture model (through /api/world/models/complete) and the picture shows;
//      a coding task goes to the code model (through /api/chat/start), and the reply says which model and why;
//   3. the routing panel lists every task with the automatic pick; the owner's choice for a task is used from then on;
//   4. the server is stopped and started again on the same state folder: the choice is still there;
//   5. "Auto in every chat with no model picked" makes a brain with no pick route by task;
//   6. Bot HQ's own page offers Auto, and a bot on Auto answers a picture goal with a picture;
//   7. the panel fits a phone (390 px wide);
//   8. no page error in the whole run, and no console error and no 4xx or 5xx answer other than the ones a scratch
//      server on a machine with no engine and no control plane gives on any page (KNOWN below, each with its reason;
//      they are counted and printed, not hidden).
// What this does not show: a text model answering. No engine and no model key is on this machine, so a chat turn
// here starts and then ends without text; the test reads which model the server gave the turn, not what it wrote.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEBUI = path.resolve(HERE, '../webui');
const PYTHON = process.env.PYTHON || path.join(WEBUI, '.venv/bin/python');
const SHOTS = process.argv[2] || os.tmpdir();
let failed = 0;
const ok = (c, w) => { console.log((c ? 'ok   ' : 'FAIL ') + w); if (!c) failed += 1; return !!c; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const kids = [];

const freePort = () => new Promise((done) => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); });
});

async function startStandin() {
  const child = spawn(PYTHON, [path.join(HERE, 'comfyui_standin.py'), WEBUI], { stdio: ['ignore', 'pipe', 'inherit'] });
  kids.push(child);
  const [line] = await once(child.stdout, 'data');
  return JSON.parse(String(line).trim().split('\n')[0]);
}

// Five text models on a provider nobody runs (port 9): they are listed, and a turn can be given one of them.
const CONFIG = `model:
  default: claude-sonnet-4-6
  provider: custom:standin
custom_providers:
  - name: standin
    base_url: http://127.0.0.1:9/v1
    api_key: standin-not-a-key
    model: claude-sonnet-4-6
    models:
      claude-sonnet-4-6: {}
      claude-opus-4-6: {}
      claude-haiku-4-5: {}
      gpt-5.3-codex: {}
      deepseek-r1-abliterated: {}
`;

function newState() {
  const state = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'assimilis-routing-')));
  fs.mkdirSync(path.join(state, 'ws'));
  fs.writeFileSync(path.join(state, 'config.yaml'), CONFIG);
  return state;
}

async function startServer(state, port, comfy) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(COMFYUI_|HERMES_|ASSIMILIS_)/.test(k) && !['MUAPI_API_KEY', 'FAL_KEY'].includes(k)));
  Object.assign(env, {
    HERMES_WEBUI_PORT: String(port), HERMES_WEBUI_HOST: '127.0.0.1', HERMES_WEBUI_STATE_DIR: state, HERMES_HOME: state,
    HERMES_BASE_HOME: state, HERMES_CONFIG_PATH: path.join(state, 'config.yaml'), HERMES_WEBUI_DEFAULT_WORKSPACE: path.join(state, 'ws'),
    HERMES_WEBUI_PASSWORD: '', HERMES_WEBUI_TEST_NETWORK_BLOCK: '1', AWS_EC2_METADATA_DISABLED: 'true', HERMES_WEBUI_SKIP_ONBOARDING: '1',
    COMFYUI_BASE_URL: `http://127.0.0.1:${comfy}`,
  });
  const log = path.join(state, 'server.log');
  const out = fs.openSync(log, 'a');
  const child = spawn(PYTHON, [path.join(WEBUI, 'server.py')], { cwd: WEBUI, env, stdio: ['ignore', out, out] });
  kids.push(child);
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) {
    try { if ((await fetch(base + '/health')).status === 200) return { base, state, log, child }; } catch { /* not up yet */ }
    if (child.exitCode !== null) break;
    await sleep(500);
  }
  throw new Error('the server did not start: ' + fs.readFileSync(log, 'utf8').slice(-2000));
}
async function stopServer(srv) {
  srv.child.kill('SIGTERM');
  for (let i = 0; i < 40 && srv.child.exitCode === null && srv.child.signalCode === null; i += 1) await sleep(250);
  if (srv.child.exitCode === null && srv.child.signalCode === null) srv.child.kill('SIGKILL');
  for (let i = 0; i < 40; i += 1) {                                         // until the port is free again
    try { await fetch(srv.base + '/health'); } catch { return; }
    await sleep(250);
  }
}

const standin = await startStandin();
const state = newState();
const port = await freePort();
let srv = await startServer(state, port, standin.comfy);
const api = async (p, body) => (await fetch(srv.base + p, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
console.log(`     stand-in ComfyUI at 127.0.0.1:${standin.comfy}; Assimilis at ${srv.base}; state in ${state}`);

const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : process.env.CHANNEL ? { channel: process.env.CHANNEL } : {});
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const errs = [], consoleErrs = [], bad = [], known = [];
  const routes = [], completes = [], chats = [], saves = [];
  let restarting = false;
  // What a scratch server on this machine answers on any page, with or without this change (seen on /world and /bothq
  // before any routing call is made):
  const KNOWN = [
    [/^\/assimilis-api\//, 'the control plane is not running here'],
    [/^\/api\/skills$/, 'the engine is not installed here'],
    [/^\/static\/static\//, "the service worker's own list of files to keep"],
    // bothq.html writes its <base> with a script; the browser's look-ahead asks for the page's files before that.
    [/^\/(bothq-app\.js|assimilis-jarvis\.js|vendor\/|brand\/)/, "the browser's look-ahead on /bothq, before the page's <base>"],
  ];
  const why = (url) => { let p = url; try { p = new URL(url).pathname; } catch { /* not a URL */ } return (KNOWN.find(([re]) => re.test(p)) || [])[1] || ''; };
  const watch = (pg) => {
    pg.on('pageerror', (e) => errs.push(e.message));
    pg.on('console', (m) => {
      if (m.type() !== 'error' || restarting) return;
      const at = (m.text().match(/https?:\/\/[^\s']+/) || [])[0] || m.location().url || '';
      if (!why(at)) consoleErrs.push(m.text() + ' @ ' + at);
    });
    pg.on('response', (r) => {
      if (r.status() < 400 || restarting) return;
      const line = `${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`;
      if (why(r.url())) known.push(`${line} (${why(r.url())})`); else bad.push(line);
    });
    pg.on('request', (r) => {
      if (r.method() !== 'POST') return;
      const u = new URL(r.url());
      let body = null;
      try { body = JSON.parse(r.postData() || 'null'); } catch { return; }
      if (u.pathname === '/api/models/route') routes.push(body);
      if (u.pathname === '/api/world/models/complete') completes.push(body);
      if (u.pathname === '/api/chat/start') chats.push(body);
      if (u.pathname === '/api/models/routing') saves.push(body);
    });
  };
  const openWorld = async (pg) => {
    await pg.goto(srv.base + '/world', { waitUntil: 'networkidle' });
    await pg.waitForFunction(() => window.AssimilisWorld && typeof window.AssimilisWorld.spawnObject === 'function');
    await pg.waitForTimeout(1500);
  };
  const newBrain = async (pg) => {
    const id = await pg.evaluate(() => { const o = window.AssimilisWorld.spawnObject('ai', 200, 200); window.AssimilisWorld.toggleMaximize(o.id); return o.id; });
    await pg.waitForSelector(`#mp-ai-${id}`);
    return id;
  };
  const ask = async (pg, id, text) => {
    const before = await pg.evaluate((aid) => window.AssimilisWorld.getState().objects.find((x) => x.id === aid).messages.length, id);
    await pg.fill(`#ai-input-${id}`, text);
    await pg.press(`#ai-input-${id}`, 'Enter');
    await pg.waitForFunction(([aid, n]) => { const o = window.AssimilisWorld.getState().objects.find((x) => x.id === aid); const m = o.messages.at(-1); return o.messages.length >= n + 2 && m.role === 'assistant' && !m.streaming; }, [id, before], { timeout: 60000 })
      .catch(() => pg.waitForTimeout(3000));
    return pg.evaluate((aid) => { const m = window.AssimilisWorld.getState().objects.find((x) => x.id === aid).messages.at(-1); return { routed: m.routed || null, content: String(m.content || ''), error: Boolean(m.error) }; }, id);
  };
  const noteOf = (pg, id) => pg.locator(`#body-${id} .ai-routed`).last().innerText().catch(() => '');
  const sessionModel = async (pg, id) => {
    const sid = await pg.evaluate((aid) => window.AssimilisWorld.getState().objects.find((x) => x.id === aid).sessionId, id);
    return (await api('/api/session?session_id=' + encodeURIComponent(sid) + '&messages=0')).session.model;
  };

  // 1. The picker: Auto above every agent's models, grouped by type.
  const p = await ctx.newPage(); watch(p);
  await openWorld(p);
  const ai = await newBrain(p);
  await p.click(`#mp-ai-${ai}`);
  await p.waitForSelector('#menuHost .aw-mm-item');
  const menu = await p.evaluate(() => ({
    extras: [...document.querySelectorAll('#menuHost .aw-mm-list > .aw-mm-group:first-child .aw-mm-item')].map((b) => [b.dataset.v, b.querySelector('.aw-mm-name').textContent, (b.querySelector('.aw-mm-sub') || {}).textContent || '']),
    groups: [...document.querySelectorAll('#menuHost .aw-menu-label')].map((g) => g.textContent.replace(/\s*\d+$/, '').trim()),
    off: document.querySelectorAll('#menuHost .aw-mm-item[disabled]').length,
    routing: (document.querySelector('#menuHost .aw-mm-routing') || {}).textContent || '',
  }));
  ok(menu.extras.length === 2 && menu.extras[0][0] === '' && menu.extras[0][1] === 'Default model' && menu.extras[1][0] === 'auto' && menu.extras[1][1] === 'Auto'
    && /picks the model for each task/.test(menu.extras[1][2]), 'the picker offers "Default model" and "Auto" above the list: ' + JSON.stringify(menu.extras));
  const kinds = new Set(menu.groups.map((g) => g.split(' · ')[0]));
  ok(['Text', 'Code', 'Image', 'Video'].every((k) => kinds.has(k)) && menu.off === 0, `the list is grouped by type (${[...kinds].join(', ')}) and nothing is greyed`);
  ok(/Routing by task/.test(menu.routing), 'and the menu has a way to "Routing by task"');
  await p.click('#menuHost .aw-mm-item[data-v="auto"]');
  ok((await p.locator(`#mp-ai-${ai} .lbl`).innerText()) === 'Auto', 'picking Auto shows "Auto" on the button');

  // 2. On Auto: a picture task goes to a picture model, a coding task to the code model.
  const pic = await ask(p, ai, 'Make a picture of a red fox in the snow');
  await p.waitForFunction((sel) => [...document.querySelectorAll(sel)].some((i) => i.complete && i.naturalWidth > 0), `#body-${ai} .aw-out-media img`, { timeout: 15000 }).catch(() => {});
  const shown = await p.$$eval(`#body-${ai} .aw-out-media img`, (els) => els.map((i) => [i.naturalWidth, i.naturalHeight]));
  ok(routes.length === 1 && routes[0].model === 'auto' && routes[0].prompt === 'Make a picture of a red fox in the snow' && routes[0].has_image === false,
    'the page asked the server for the route with the words that were typed: ' + JSON.stringify(routes[0]));
  ok(pic.routed && pic.routed.task === 'image' && completes.length === 1 && completes[0].model.startsWith('comfyui:') && completes[0].prompt === 'Make a picture of a red fox in the snow' && chats.length === 0,
    `a picture task went to ${completes[0] && completes[0].model} through /api/world/models/complete, with only the typed words, and not to chat`);
  ok(shown.length === 1 && shown[0][0] === 64 && shown[0][1] === 36, `and the picture it made shows in the reply (${JSON.stringify(shown)})`);
  const picNote = await noteOf(p, ai);
  ok(/^Auto · Image · /.test(picNote) && !/your choice/.test(picNote), `the reply says which model answered: "${picNote}"`);

  const code = await ask(p, ai, 'Fix the bug in app.py so the server starts again');
  ok(routes.length === 2 && code.routed && code.routed.task === 'coding' && chats.length === 1 && chats[0].model === 'gpt-5.3-codex',
    `a coding task went to chat with the code model: ${JSON.stringify({ model: chats[0] && chats[0].model, task: code.routed && code.routed.task })}`);
  ok(await sessionModel(p, ai) === 'gpt-5.3-codex', "and the server gave that turn's session gpt-5.3-codex");
  const codeNote = await noteOf(p, ai);
  ok(/^Auto · Coding · GPT 5\.3 Codex$/.test(codeNote), `the reply says so: "${codeNote}"`);
  const general = await ask(p, ai, 'What should I cook tonight with rice and eggs?');
  ok(general.routed && general.routed.task === 'general' && chats.at(-1).model === 'claude-sonnet-4-6' && await sessionModel(p, ai) === 'claude-sonnet-4-6',
    'a message that is no special task goes back to the model set in Settings (claude-sonnet-4-6), not the last turn\'s model');
  await p.screenshot({ path: path.join(SHOTS, 'model-routing-1-auto-replies.png') });

  // 3. The routing panel, and the owner's own choice.
  await p.click(`#mp-ai-${ai}`);
  await p.click('#menuHost .aw-mm-routing');
  await p.waitForSelector('#modalHost .aw-routing-row');
  const rows = await p.$$eval('#modalHost .aw-routing-row', (els) => els.map((r) => [r.dataset.task, r.querySelector('.aw-routing-task strong').textContent, r.querySelector('.aw-model-btn .lbl').textContent, r.querySelector('.aw-routing-why').textContent]));
  ok(JSON.stringify(rows.map((r) => r[0])) === JSON.stringify(['general', 'coding', 'reasoning', 'fast', 'vision', 'image', 'video', 'audio']), 'the panel lists every task: ' + rows.map((r) => r[1]).join(', '));
  const byTask = Object.fromEntries(rows.map((r) => [r[0], r]));
  ok(byTask.coding[2] === 'Automatic: GPT 5.3 Codex' && byTask.reasoning[2] === 'Automatic: Claude Opus 4 6' && byTask.fast[2] === 'Automatic: Claude Haiku 4 5'
    && byTask.general[2] === 'Automatic: Claude Sonnet 4 6' && byTask.vision[2] === 'Automatic: Claude Sonnet 4 6',
    `with the automatic pick for each: coding ${byTask.coding[2]}, reasoning ${byTask.reasoning[2]}, fast ${byTask.fast[2]}, vision ${byTask.vision[2]}`);
  ok(/No audio model runs on this server/.test(byTask.audio[3]) && /ComfyUI/.test(byTask.image[3]), `and it says why: image "${byTask.image[3]}"; audio "${byTask.audio[3]}"`);
  const panelText = await p.locator('#modalHost .aw-routing').innerText();
  ok(/No price or speed is used/.test(panelText) && !/\$\d|per token|tokens\/s/i.test(panelText), 'the panel says no price or speed is used, and shows none');
  await p.screenshot({ path: path.join(SHOTS, 'model-routing-2-panel.png') });

  await p.click('#mp-route-reasoning');
  await p.waitForSelector('#menuHost .aw-mm-item');
  const reasonMenu = await p.evaluate(() => {
    const m = document.querySelector('#menuHost .aw-model-menu'), r = m.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + 20);
    return { onTop: m.contains(top), kinds: [...new Set([...m.querySelectorAll('.aw-menu-label')].map((g) => g.textContent.split(' · ')[0].trim()))], first: m.querySelector('.aw-mm-item .aw-mm-name').textContent };
  });
  ok(reasonMenu.onTop && reasonMenu.kinds.every((k) => k === 'Text' || k === 'Code') && /^Automatic: /.test(reasonMenu.first),
    `a row's menu opens over the panel and lists only models that fit the task (${reasonMenu.kinds.join(', ')})`);
  await p.fill('#menuHost input[type="search"]', 'deepseek r1');
  await p.click('#menuHost .aw-mm-item:not([hidden])');
  await p.waitForFunction(() => /Saved\./.test((document.querySelector('#modalHost .aw-routing-note') || {}).textContent || ''));
  const after = await p.$eval('#modalHost .aw-routing-row[data-task="reasoning"]', (r) => [r.querySelector('.aw-model-btn .lbl').textContent, r.querySelector('.aw-routing-why').textContent]);
  ok(after[0] === 'Deepseek R1 Abliterated' && after[1] === 'Your choice.' && saves.at(-1).task === 'reasoning' && saves.at(-1).model === 'deepseek-r1-abliterated',
    `the owner's choice for Reasoning is saved and shown: ${after.join(' / ')}`);
  await p.click('#modalHost .aw-routing .o-btn.go');
  const think = await ask(p, ai, 'Think step by step about the trade-offs of these two plans');
  const thinkNote = await noteOf(p, ai);
  ok(think.routed && think.routed.task === 'reasoning' && think.routed.by === 'owner' && chats.at(-1).model === 'deepseek-r1-abliterated' && /your choice$/.test(thinkNote),
    `a reasoning task now goes to the owner's model: "${thinkNote}"`);

  // 4. A restart: the choice is on disk.
  const onDisk = JSON.parse(fs.readFileSync(path.join(state, 'model-routing.json'), 'utf8'));
  ok(onDisk.overrides.reasoning === 'deepseek-r1-abliterated' && (fs.statSync(path.join(state, 'model-routing.json')).mode & 0o777) === 0o600, 'the choice is in model-routing.json in the state folder, mode 0600');
  restarting = true;
  await p.goto('about:blank');
  await stopServer(srv);
  srv = await startServer(state, port, standin.comfy);
  restarting = false;
  const table = await api('/api/models/routing');
  const reasoning = table.tasks.find((t) => t.id === 'reasoning');
  ok(reasoning.override && reasoning.override.model === 'deepseek-r1-abliterated' && reasoning.chosen.model === 'deepseek-r1-abliterated' && reasoning.auto.model === 'claude-opus-4-6',
    'after the server was stopped and started again, Reasoning is still the owner\'s model');
  await openWorld(p);
  await p.evaluate(() => window.AssimilisWorld.openModelRouting());
  await p.waitForSelector('#modalHost .aw-routing-row');
  ok((await p.locator('#mp-route-reasoning .lbl').innerText()) === 'Deepseek R1 Abliterated', 'and the panel in a freshly loaded page shows it');

  // 5. Auto for every chat with no model picked.
  await p.check('#routingAutoDefault');
  await p.waitForFunction(() => /Saved\./.test((document.querySelector('#modalHost .aw-routing-note') || {}).textContent || ''));
  ok(saves.at(-1).auto_default === true && (await api('/api/models/routing')).auto_default === true, 'the switch "Use Auto in every chat with no model picked" is saved on the server');
  await p.click('#modalHost .aw-routing .o-btn.go');
  const ai2 = await newBrain(p);
  await p.click(`#mp-ai-${ai2}`);
  await p.waitForSelector('#menuHost .aw-mm-item');
  const first = await p.$eval('#menuHost .aw-mm-item', (b) => [b.dataset.v, b.querySelector('.aw-mm-name').textContent, b.querySelector('.aw-mm-sub').textContent]);
  await p.keyboard.press('Escape');
  ok(first[0] === '' && first[1] === 'Auto (default)' && /every chat with no model picked/.test(first[2]), `a brain with no pick now reads "${first[1]}"`);
  const n = routes.length;
  const quick = await ask(p, ai2, 'tl;dr of the moon landing in one line');
  ok(routes.length === n + 1 && quick.routed && quick.routed.task === 'fast' && chats.at(-1).model === 'claude-haiku-4-5',
    `with no model picked, a short ask was routed: ${quick.routed && quick.routed.task} to ${chats.at(-1).model}`);
  await api('/api/models/routing', { auto_default: false });
  const ai3 = await p.evaluate(() => window.AssimilisWorld.openModelRouting().then(() => window.AssimilisWorld.closeModal())).then(() => newBrain(p));
  const m = routes.length, c = chats.length;
  await ask(p, ai3, 'tl;dr of the moon landing in one line');
  ok(routes.length === m && chats.length === c + 1 && chats.at(-1).model === undefined, 'with the switch off again, a brain with no pick sends no model and asks for no route');
  await api('/api/models/routing', { task: 'reasoning', model: '' });
  ok((await api('/api/models/routing')).tasks.find((t) => t.id === 'reasoning').override === null, 'handing Reasoning back to "Automatic" clears the choice');

  // 6. Bot HQ's own page.
  const hq = await ctx.newPage(); watch(hq);
  await hq.goto(srv.base + '/bothq', { waitUntil: 'networkidle' });
  await hq.waitForSelector('.pinned__tile');
  await hq.waitForTimeout(1200);
  await hq.click('.pinned__tile');
  const modelSelect = 'select[aria-label^="Model for "]';
  await hq.waitForSelector(modelSelect);
  const opts = await hq.$$eval(`${modelSelect} option`, (els) => els.slice(0, 2).map((o) => [o.value, o.textContent]));
  ok(opts[0][0] === 'assimilis-hermes' && opts[1][0] === 'auto' && /^Auto · /.test(opts[1][1]), `Bot HQ's model list offers Auto second: "${opts[1][1]}"`);
  await hq.selectOption(modelSelect, 'auto');
  await hq.waitForFunction((sel) => document.querySelector(sel).value === 'auto', modelSelect);
  const before = completes.length;
  await hq.fill('#bothq-input', 'Draw a picture of a kite over a harbour');
  await hq.press('#bothq-input', 'Enter');
  const PIC = '#bothq-transcript .bubble.is-agent .hq-media--image img';
  await hq.waitForFunction((sel) => [...document.querySelectorAll(sel)].some((i) => i.complete && i.naturalWidth > 0), PIC, { timeout: 60000 }).catch(() => {});
  const hqPics = await hq.$$eval(PIC, (els) => els.filter((i) => i.complete && i.naturalWidth > 0).length);
  const hqRun = completes[before] || {};
  ok(hqPics === 1 && String(hqRun.model).startsWith('comfyui:') && hqRun.prompt === 'Draw a picture of a kite over a harbour',
    `a bot on Auto answered a picture goal with a picture, drawn from the goal alone (${hqRun.model})`);
  const stepLabel = await hq.evaluate(() => (document.querySelector('#bothq-transcript').textContent.match(/Auto: Image · [^\n]{1,60}/) || [''])[0]);
  console.log('     ' + (stepLabel ? `the run's step row reads "${stepLabel.trim()}"` : "the run's step row is folded away once the reply is in, so its label was not read"));
  await hq.screenshot({ path: path.join(SHOTS, 'model-routing-3-bothq.png') });
  await hq.waitForTimeout(1200);

  // 7. The panel on a phone.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const ph = await phone.newPage(); watch(ph);
  await openWorld(ph);
  await ph.evaluate(() => window.AssimilisWorld.openModelRouting());
  await ph.waitForSelector('#modalHost .aw-routing-row');
  const fit = await ph.evaluate(() => {
    const box = document.querySelector('#modalHost .aw-routing').getBoundingClientRect();
    const wide = [...document.querySelectorAll('#modalHost .aw-routing *')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 0.5).length;
    const btn = document.querySelector('#mp-route-coding').getBoundingClientRect();
    return { left: box.left, right: box.right, w: window.innerWidth, wide, scrollW: document.documentElement.scrollWidth, btnH: btn.height };
  });
  ok(fit.left >= 0 && fit.right <= fit.w + 0.5 && fit.wide === 0 && fit.scrollW <= fit.w, `at 390 px the panel is inside the page and nothing runs off the side (${JSON.stringify(fit)})`);
  await ph.screenshot({ path: path.join(SHOTS, 'model-routing-4-phone.png') });
  await phone.close();

  // 8. Nothing went wrong on the way.
  ok(errs.length === 0, 'no page error' + (errs.length ? ': ' + errs.join(' | ') : ''));
  ok(consoleErrs.length === 0, 'no console error' + (consoleErrs.length ? ': ' + consoleErrs.slice(0, 5).join(' | ') : ''));
  ok(bad.length === 0, 'no 4xx or 5xx answer' + (bad.length ? ': ' + [...new Set(bad)].join(' | ') : ''));
  console.log(`     set aside, ${new Set(known).size} answers a scratch server here gives on any page:`);
  [...new Set(known)].forEach((k) => console.log('       ' + k));
} finally {
  await browser.close();
  kids.forEach((k) => { try { k.kill('SIGTERM'); } catch { /* already gone */ } });
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
