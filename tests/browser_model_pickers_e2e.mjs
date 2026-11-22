// Every picker shows and runs the full shared list (owner order 2026-11-22, item 1, second slice), in a real browser.
//
//   NODE_PATH=<a folder with playwright> node tests/browser_model_pickers_e2e.mjs [screenshot dir]
//   CHROMIUM=/path/to/chrome-headless-shell uses a browser already on the machine; CHANNEL=chrome uses Google Chrome.
//   PYTHON=/path/to/python picks the Python that runs the server (default webui/.venv/bin/python).
//
// It starts everything itself and stops it at the end: the stand-in ComfyUI (tests/comfyui_standin.py) for picture and
// video models, a stand-in speech engine (a few lines below: it answers the OpenAI speech request with a fixed block
// of bytes) for the audio model, and a real Assimilis server (webui/server.py) in a scratch state folder whose config
// names five text models. Then:
//   1. /api/models/all has text, code, image, video and audio models;
//   2. every picker in the World lists all of them, grouped by type, none greyed: the chat bar, an AI Brain, a TPU,
//      the Bot HQ card, the OpenCode card, the routing panel; the studio card lists its own kind and the other types;
//      Bot HQ's own page lists them all;
//   3. the audio model runs from an AI Brain (picked by name, and on Auto), from Bot HQ's page and from the studio
//      card: the engine is handed the words, and the reply plays the sound this server kept;
//   4. a TPU's pick is the model the AI it feeds is given;
//   5. the same list, and the same runs, through /api/public/assimilis/v1 (what OpenCode, Open Higgsfield's own app
//      and Open Design call), with the server's own key;
//   6. no page error in the whole run, and no console error and no 4xx or 5xx answer other than the ones a scratch
//      server on a machine with no engine and no control plane gives on any page (KNOWN below, counted and printed).
// What this does not show: a text model answering (no engine and no model key is on this machine), a sound a person
// could listen to (the stand-in's "MP3" is 604 bytes that are not sound), or OpenCode, Open Higgsfield's own app and
// Open Design themselves: none of them runs here, so their own pickers can only be seen on the live server.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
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
const KEY = 'asim_test_' + 'k'.repeat(32);                  // a key made here for this run's scratch server only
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

// The stand-in speech engine: POST /v1/audio/speech answers audio/mpeg with these bytes, and remembers what it was asked.
const MP3 = Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x00]), Buffer.alloc(600)]);
const spoken = [];
const speechEngine = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (d) => { raw += d; });
  req.on('end', () => {
    try { spoken.push(JSON.parse(raw || '{}')); } catch { spoken.push({}); }
    res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': MP3.length });
    res.end(MP3);
  });
});
await new Promise((r) => speechEngine.listen(0, '127.0.0.1', r));
const SPEECH = speechEngine.address().port;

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

async function startServer(comfy) {
  const port = await freePort();
  const state = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'assimilis-pickers-')));
  fs.mkdirSync(path.join(state, 'ws'));
  fs.writeFileSync(path.join(state, 'config.yaml'), CONFIG);
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(COMFYUI_|HERMES_|ASSIMILIS_)/.test(k) && !['MUAPI_API_KEY', 'FAL_KEY'].includes(k)));
  Object.assign(env, {
    HERMES_WEBUI_PORT: String(port), HERMES_WEBUI_HOST: '127.0.0.1', HERMES_WEBUI_STATE_DIR: state, HERMES_HOME: state,
    HERMES_BASE_HOME: state, HERMES_CONFIG_PATH: path.join(state, 'config.yaml'), HERMES_WEBUI_DEFAULT_WORKSPACE: path.join(state, 'ws'),
    HERMES_WEBUI_PASSWORD: '', HERMES_WEBUI_TEST_NETWORK_BLOCK: '1', AWS_EC2_METADATA_DISABLED: 'true', HERMES_WEBUI_SKIP_ONBOARDING: '1',
    COMFYUI_BASE_URL: `http://127.0.0.1:${comfy}`,
    ASSIMILIS_LOCAL_TTS_URL: `http://127.0.0.1:${SPEECH}`, ASSIMILIS_LOCAL_TTS_MODEL: 'standin-voice',
    ASSIMILIS_PROVIDER_KEY: KEY,
  });
  const log = path.join(state, 'server.log');
  const out = fs.openSync(log, 'w');
  const child = spawn(PYTHON, [path.join(WEBUI, 'server.py')], { cwd: WEBUI, env, stdio: ['ignore', out, out] });
  kids.push(child);
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) {
    try { if ((await fetch(base + '/health')).status === 200) return { base, state, log }; } catch { /* not up yet */ }
    if (child.exitCode !== null) break;
    await sleep(500);
  }
  throw new Error('the server did not start: ' + fs.readFileSync(log, 'utf8').slice(-2000));
}

const standin = await startStandin();
const srv = await startServer(standin.comfy);
const api = async (p, body) => (await fetch(srv.base + p, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
console.log(`     stand-in ComfyUI at 127.0.0.1:${standin.comfy}; stand-in speech engine at 127.0.0.1:${SPEECH}; Assimilis at ${srv.base}`);

const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : process.env.CHANNEL ? { channel: process.env.CHANNEL } : {});
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const errs = [], consoleErrs = [], bad = [], known = [];
  const completes = [], chats = [];
  const KNOWN = [
    [/^\/assimilis-api\//, 'the control plane is not running here'],
    [/^\/api\/skills$/, 'the engine is not installed here'],
    [/^\/static\/static\//, "the service worker's own list of files to keep"],
    [/^\/(bothq-app\.js|assimilis-jarvis\.js|vendor\/|brand\/)/, "the browser's look-ahead on /bothq, before the page's <base>"],
    [/^\/api\/opencode\//, 'OpenCode is not running here'],
  ];
  const why = (url) => { let p = url; try { p = new URL(url).pathname; } catch { /* not a URL */ } return (KNOWN.find(([re]) => re.test(p)) || [])[1] || ''; };
  const watch = (pg) => {
    pg.on('pageerror', (e) => errs.push(e.message));
    pg.on('console', (m) => {
      if (m.type() !== 'error') return;
      const at = (m.text().match(/https?:\/\/[^\s']+/) || [])[0] || m.location().url || '';
      if (!why(at)) consoleErrs.push(m.text() + ' @ ' + at);
    });
    pg.on('response', (r) => {
      if (r.status() < 400) return;
      const line = `${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`;
      if (why(r.url())) known.push(`${line} (${why(r.url())})`); else bad.push(line);
    });
    pg.on('request', (r) => {
      if (r.method() !== 'POST') return;
      const u = new URL(r.url());
      let body = null;
      try { body = JSON.parse(r.postData() || 'null'); } catch { return; }
      if (u.pathname === '/api/world/models/complete') completes.push(body);
      if (u.pathname === '/api/chat/start') chats.push(body);
    });
  };

  // 1. The list itself.
  const all = await api('/api/models/all?refresh=1');
  const count = (t) => all.models.filter((m) => m.type === t).length;
  const KINDS = ['Text', 'Code', 'Image', 'Video', 'Audio and voice'];
  const speech = all.models.find((m) => m.key === 'speech:local');
  ok(['text', 'code', 'image', 'video', 'audio'].every((t) => count(t) > 0) && !!speech && speech.label === 'Local speech (standin-voice)',
    `/api/models/all has ${all.models.length} models: ${['text', 'code', 'image', 'video', 'audio'].map((t) => `${count(t)} ${t}`).join(', ')}; the audio one is "${speech && speech.label}"`);

  // 2. Every picker in the World.
  const p = await ctx.newPage(); watch(p);
  await p.goto(srv.base + '/world', { waitUntil: 'networkidle' });
  await p.waitForFunction(() => window.AssimilisWorld && typeof window.AssimilisWorld.spawnObject === 'function');
  await p.waitForTimeout(1500);
  const menuOf = async (button) => {
    await p.click(button);
    await p.waitForSelector('#menuHost .aw-mm-item');
    const got = await p.evaluate(() => {
      const m = document.querySelector('#menuHost .aw-model-menu');
      const extras = [...m.querySelectorAll('.aw-mm-list > .aw-mm-group:first-child .aw-mm-item')];
      const groups = [...m.querySelectorAll('.aw-menu-label')].map((g) => g.textContent.replace(/\s*\d+$/, '').trim());
      return { kinds: [...new Set(groups.map((g) => g.split(' · ')[0]))], items: m.querySelectorAll('.aw-mm-item').length - extras.length,
        off: m.querySelectorAll('.aw-mm-item[disabled]').length, extras: extras.map((b) => b.querySelector('.aw-mm-name').textContent),
        speech: [...m.querySelectorAll('.aw-mm-item')].filter((b) => /Local speech/.test(b.textContent)).map((b) => b.dataset.v) };
    });
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !document.querySelector('#menuHost .aw-model-menu'));
    return got;
  };
  const full = (m) => KINDS.every((k) => m.kinds.includes(k)) && m.items === all.models.length && m.off === 0;
  const say = (m) => `${m.items} models in ${m.kinds.length} types, ${m.off} greyed, above them: ${m.extras.join(' / ')}`;

  await p.evaluate(() => { const c = window.AssimilisWorld.newConversation(); if (c && c.id) window.AssimilisWorld.openConversation(c.id); });
  await p.waitForSelector('#mp-conv', { state: 'visible' });
  await p.waitForTimeout(800);                                             // the bar fills its picker once the list is in
  const bar = await menuOf('#mp-conv');
  ok(full(bar) && bar.extras.includes('Auto'), 'the chat bar lists every model, grouped by type: ' + say(bar));

  const ai = await p.evaluate(() => { const o = window.AssimilisWorld.spawnObject('ai', 200, 200); window.AssimilisWorld.toggleMaximize(o.id); return o.id; });
  await p.waitForSelector(`#mp-ai-${ai}`);
  const brain = await menuOf(`#mp-ai-${ai}`);
  ok(full(brain) && brain.extras.includes('Auto') && brain.speech[0] === 'speech:local', 'an AI Brain lists every model: ' + say(brain));
  await p.evaluate((id) => window.AssimilisWorld.toggleMaximize(id), ai);

  const tpu = await p.evaluate(() => { const o = window.AssimilisWorld.spawnObject('tpu', 900, 200); window.AssimilisWorld.toggleMaximize(o.id); return o.id; });
  await p.waitForSelector(`#mp-tpu-${tpu}`);
  const tpuMenu = await menuOf(`#mp-tpu-${tpu}`);
  ok(full(tpuMenu) && tpuMenu.extras[0] === "The AI's own model" && tpuMenu.extras.includes('Auto') && await p.locator(`#body-${tpu} input[placeholder="default model"]`).count() === 0,
    'a TPU has the same picker in place of the box to type a model name into: ' + say(tpuMenu));
  await p.click(`#mp-tpu-${tpu}`);
  await p.fill('#menuHost input[type="search"]', 'opus');
  await p.click('#menuHost .aw-mm-item:not([hidden])');
  const tpuModel = await p.evaluate((id) => window.AssimilisWorld.getState().objects.find((x) => x.id === id).model, tpu);
  ok(tpuModel === 'claude-opus-4-6' && (await p.locator(`#mp-tpu-${tpu} .lbl`).innerText()) === 'Claude Opus 4 6', `picking in it sets the TPU's model (${tpuModel})`);
  await p.evaluate((id) => window.AssimilisWorld.toggleMaximize(id), tpu);

  const hqCard = await p.evaluate(() => { const o = window.AssimilisWorld.spawnObject('app', 300, 700, { appId: 'all-agents-in-one' }); window.AssimilisWorld.toggleMaximize(o.id); return o.id; });
  await p.waitForSelector(`#body-${hqCard} [id^="mp-aaio-"]`, { timeout: 30000 });
  const cardMenu = await menuOf(`#body-${hqCard} [id^="mp-aaio-"]`);
  ok(full(cardMenu) && cardMenu.extras.includes('Auto'), 'the Bot HQ card lists every model for a bot: ' + say(cardMenu));
  await p.evaluate((id) => window.AssimilisWorld.toggleMaximize(id), hqCard);

  const ocCard = await p.evaluate(() => { const o = window.AssimilisWorld.spawnObject('app', 900, 700, { appId: 'opencode' }); window.AssimilisWorld.toggleMaximize(o.id); return o.id; });
  const ocButton = `#mp-oc-${ocCard}`;
  const ocThere = await p.waitForSelector(ocButton, { timeout: 15000 }).then(() => true).catch(() => false);
  if (ocThere) {
    const ocMenu = await menuOf(ocButton);
    ok(full(ocMenu) && ocMenu.extras.includes('Auto') && ocMenu.extras.includes('Same as Assimilis chat'), 'the OpenCode card lists every model, with Auto: ' + say(ocMenu));
  } else {
    ok(false, 'the OpenCode card showed no model button (OpenCode is not running here)');
  }
  await p.evaluate((id) => window.AssimilisWorld.toggleMaximize(id), ocCard);

  await p.evaluate(() => window.AssimilisWorld.openModelRouting());
  await p.waitForSelector('#modalHost .aw-routing-row');
  const audioRow = await p.$eval('#modalHost .aw-routing-row[data-task="audio"]', (r) => [r.querySelector('.aw-model-btn .lbl').textContent, r.querySelector('.aw-routing-why').textContent]);
  ok(audioRow[0] === 'Automatic: Local speech (standin-voice)' && /Audio model: runs on your own speech engine/.test(audioRow[1]), `the routing panel's Audio row now has a model that runs: ${audioRow.join(' / ')}`);
  await p.click('#mp-route-audio');
  await p.waitForSelector('#menuHost .aw-mm-item');
  const audioChoices = await p.$$eval('#menuHost .aw-mm-item', (els) => els.map((b) => b.querySelector('.aw-mm-name').textContent));
  await p.keyboard.press('Escape');
  ok(audioChoices.length === 2 && audioChoices[1] === 'Local speech (standin-voice)', `and offers only audio models that run: ${audioChoices.join(' / ')}`);
  await p.evaluate(() => window.AssimilisWorld.closeModal());

  const studio = await p.evaluate(() => { const o = window.AssimilisWorld.spawnObject('plugin', 300, 200, { pluginId: 'open-higgsfield', title: 'Open Higgsfield' }); window.AssimilisWorld.toggleMaximize(o.id); return o.id; });
  await p.waitForSelector(`#body-${studio} .studio-model-btn`, { timeout: 30000 });
  await p.click(`#body-${studio} .studio-model-btn`);
  await p.waitForSelector(`#studio-picklist-${studio} .studio-model-row`);
  await p.waitForTimeout(1500);                                            // the other catalog arrives
  const groups = await p.$$eval(`#studio-picklist-${studio} .studio-picker-group`, (els) => els.map((e) => e.textContent.trim()));
  ok(groups.some((g) => /ComfyUI/.test(g)) && groups.some((g) => /^Image models/.test(g)) && groups.some((g) => /^Text models \(\d+\) · via Assimilis/.test(g))
    && groups.some((g) => /^Code models \(\d+\) · via Assimilis/.test(g)) && groups.some((g) => /^Audio and voice models \(\d+\) · via Assimilis/.test(g)),
    'the studio card lists its own kind and, below, the other types: ' + groups.map((g) => g.replace(/\s+/g, ' ').slice(0, 48)).join(' | '));
  await p.screenshot({ path: path.join(SHOTS, 'model-pickers-1-studio.png') });

  // 3d. The studio card runs the audio model: the tile plays what was said.
  await p.fill(`#studio-pickq-${studio}`, 'local speech');
  const speechRow = p.locator(`#studio-picklist-${studio} .studio-model-row:has-text("Local speech")`);
  ok(await speechRow.count() === 1 && /says the words you type/.test(await speechRow.innerText()), 'its row for the speech engine reads "says the words you type"');
  await speechRow.click();
  await p.fill(`#studio-prompt-${studio}`, 'The tide is out.');
  const before = spoken.length;
  await p.click(`#body-${studio} .studio-go button`);
  await p.waitForSelector(`#body-${studio} audio.studio-spoken`, { timeout: 60000 }).catch(() => {});
  const tileSrc = await p.$eval(`#body-${studio} audio.studio-spoken`, (a) => a.getAttribute('src')).catch(() => '');
  const heard = async (src) => { if (!src) return [0, '', 0]; const r = await fetch(new URL(src, srv.base + '/')); return [r.status, r.headers.get('content-type'), (await r.arrayBuffer()).byteLength]; };
  const tile = await heard(tileSrc);
  ok(spoken.length === before + 1 && spoken.at(-1).input === 'The tide is out.' && spoken.at(-1).model === 'standin-voice' && tile[0] === 200 && /^audio\/mpeg/.test(tile[1]) && tile[2] === MP3.length,
    `the studio card handed the engine the words, and its tile plays the sound this server kept (${tile.join(' ')} bytes)`);
  await p.evaluate((id) => window.AssimilisWorld.toggleMaximize(id), studio);

  // 3a, 3b. An AI Brain: the audio model picked by name, then Auto.
  await p.evaluate((id) => window.AssimilisWorld.toggleMaximize(id), ai);
  await p.waitForSelector(`#mp-ai-${ai}`);
  const ask = async (text) => {
    const n = await p.evaluate((aid) => window.AssimilisWorld.getState().objects.find((x) => x.id === aid).messages.length, ai);
    await p.fill(`#ai-input-${ai}`, text);
    await p.press(`#ai-input-${ai}`, 'Enter');
    await p.waitForFunction(([aid, k]) => { const o = window.AssimilisWorld.getState().objects.find((x) => x.id === aid); const m = o.messages.at(-1); return o.messages.length >= k + 2 && m.role === 'assistant' && !m.streaming; }, [ai, n], { timeout: 60000 }).catch(() => p.waitForTimeout(3000));
  };
  await p.click(`#mp-ai-${ai}`);
  await p.fill('#menuHost input[type="search"]', 'local speech');
  await p.click('#menuHost .aw-mm-item:not([hidden])');
  await ask('Welcome to the show.');
  const players = () => p.$$eval(`#body-${ai} .aw-out-audio audio`, (els) => els.map((a) => a.getAttribute('src')));
  let srcs = await players();
  const first = await heard(srcs[0]);
  ok(completes.at(-1).model === 'speech:local' && completes.at(-1).prompt === 'Welcome to the show.' && spoken.at(-1).input === 'Welcome to the show.'
    && srcs.length === 1 && first[0] === 200 && /^audio\/mpeg/.test(first[1]) && first[2] === MP3.length,
    `an AI Brain set to the speech engine handed it the words, and the reply has a player for the sound (${first.join(' ')} bytes)`);
  await p.click(`#mp-ai-${ai}`);
  await p.click('#menuHost .aw-mm-item[data-v="auto"]');
  await ask('Read this aloud: the kettle is on');
  srcs = await players();
  const note = await p.locator(`#body-${ai} .ai-routed`).last().innerText().catch(() => '');
  ok(spoken.at(-1).input === 'the kettle is on' && srcs.length === 2 && /^Auto · Audio · Local speech \(standin-voice\)$/.test(note) && chats.length === 0,
    `on Auto, "Read this aloud: ..." went to the speech engine without the instruction: it said "${spoken.at(-1).input}"; the reply reads "${note}"`);
  await p.screenshot({ path: path.join(SHOTS, 'model-pickers-2-brain-speech.png') });
  await p.evaluate((id) => window.AssimilisWorld.toggleMaximize(id), ai);

  // 4. A TPU's pick is the model the AI it feeds is given.
  const fed = await p.evaluate((tid) => {
    const W = window.AssimilisWorld, o = W.spawnObject('ai', 1500, 200);
    const st = W.getState();
    st.wires.push({ id: 'wire-test-tpu', from: tid, to: o.id, fromPort: 'out', toPort: 'in' });
    W.toggleMaximize(o.id);
    return o.id;
  }, tpu);
  await p.waitForSelector(`#ai-input-${fed}`);
  await p.fill(`#ai-input-${fed}`, 'What is in the notes?');
  await p.press(`#ai-input-${fed}`, 'Enter');
  for (let i = 0; i < 40 && !chats.length; i += 1) await p.waitForTimeout(250);
  ok(chats.length >= 1 && chats.at(-1).model === 'claude-opus-4-6', `the AI fed by the TPU was given the TPU's model: ${chats.length ? chats.at(-1).model : 'no chat was started'}`);
  await p.waitForTimeout(1500);

  // 2 (the rest). Bot HQ's own page, and 3c: a bot set to the audio model.
  const hq = await ctx.newPage(); watch(hq);
  await hq.goto(srv.base + '/bothq', { waitUntil: 'networkidle' });
  await hq.waitForSelector('.pinned__tile');
  await hq.waitForTimeout(1200);
  await hq.click('.pinned__tile');
  const modelSelect = 'select[aria-label^="Model for "]';
  await hq.waitForSelector(modelSelect);
  const hqList = await hq.$eval(modelSelect, (s) => ({ groups: [...new Set([...s.querySelectorAll('optgroup')].map((g) => g.label.split(' · ')[0]))],
    models: s.querySelectorAll('optgroup option').length, off: s.querySelectorAll('option[disabled]').length }));
  ok(KINDS.every((k) => hqList.groups.includes(k)) && hqList.models === all.models.length && hqList.off === 0,
    `Bot HQ's own page lists every model, grouped by type: ${hqList.models} models in ${hqList.groups.length} types, ${hqList.off} greyed`);
  await hq.selectOption(modelSelect, 'speech:local');
  await hq.waitForFunction((sel) => document.querySelector(sel).value === 'speech:local', modelSelect);
  await hq.fill('#bothq-input', 'Good evening, harbour.');
  await hq.press('#bothq-input', 'Enter');
  const HQ_AUDIO = '#bothq-transcript .bubble.is-agent .hq-media--audio audio';
  await hq.waitForSelector(HQ_AUDIO, { timeout: 60000 }).catch(() => {});
  const hqSrc = await hq.$eval(HQ_AUDIO, (a) => a.getAttribute('src')).catch(() => '');
  const hqHeard = await heard(hqSrc);
  ok(spoken.at(-1).input === 'Good evening, harbour.' && hqHeard[0] === 200 && /^audio\/mpeg/.test(hqHeard[1]),
    `a Bot HQ bot set to the speech engine said the goal alone ("${spoken.at(-1).input}"), and its reply has a player (${hqHeard.join(' ')} bytes)`);
  await hq.screenshot({ path: path.join(SHOTS, 'model-pickers-3-bothq-speech.png') });
  await hq.waitForTimeout(1200);

  // 5. The same list and the same runs through /api/public/assimilis/v1, as another agent on this server calls it.
  const v1 = async (what, body) => {
    const r = await fetch(srv.base + '/api/public/assimilis/v1' + what, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return [r.status, await r.json()];
  };
  const [ms, listed] = await v1('/models');
  const types = new Set(listed.data.map((m) => m.assimilis_type));
  ok(ms === 200 && listed.data[0].id === 'auto' && listed.data.length === all.models.length + 1 && ['text', 'code', 'image', 'video', 'audio'].every((t) => types.has(t)),
    `/api/public/assimilis/v1/models gives another agent "auto" and all ${listed.data.length - 1} models, every type`);
  const noKey = await fetch(srv.base + '/api/public/assimilis/v1/models');
  ok(noKey.status === 401, 'and nothing without the server\'s key (401)');
  const [ss, said] = await v1('/chat/completions', { model: 'assimilis-audio/speech:local', messages: [{ role: 'user', content: 'Mind the gap.' }] });
  const saidText = ss === 200 ? said.choices[0].message.content : '';
  ok(ss === 200 && /\[Listen\]\(api\/media\?path=[^)]+\.mp3\)/.test(saidText) && spoken.at(-1).input === 'Mind the gap.',
    'asked there for the audio model by OpenCode\'s name for it (assimilis-audio/speech:local), it says the words and answers with the link');
  const [ps, drawn] = await v1('/chat/completions', { model: 'auto', messages: [{ role: 'user', content: 'Make a picture of a lighthouse at dusk' }] });
  ok(ps === 200 && drawn.assimilis_routed && drawn.assimilis_routed.task === 'image' && /!\[[^\]]*\]\(api\/media\?path=/.test(drawn.choices[0].message.content),
    `asked there for "auto" with a picture task, a picture model answers (${drawn.assimilis_routed && drawn.assimilis_routed.model})`);
  const [as, sp] = await fetch(srv.base + '/api/public/assimilis/v1/audio/speech', { method: 'POST', headers: { Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: 'tts-1', input: 'Hello.', voice: 'alloy' }) })
    .then(async (r) => [r.status, (await r.arrayBuffer()).byteLength]);
  ok(as === 200 && sp === MP3.length, `and its OpenAI speech call (/audio/speech) answers with the sound (${sp} bytes)`);

  // 6. Nothing went wrong on the way.
  ok(errs.length === 0, 'no page error' + (errs.length ? ': ' + errs.join(' | ') : ''));
  ok(consoleErrs.length === 0, 'no console error' + (consoleErrs.length ? ': ' + consoleErrs.slice(0, 5).join(' | ') : ''));
  ok(bad.length === 0, 'no 4xx or 5xx answer' + (bad.length ? ': ' + [...new Set(bad)].join(' | ') : ''));
  console.log(`     set aside, ${new Set(known).size} answers a scratch server here gives on any page:`);
  [...new Set(known)].forEach((k) => console.log('       ' + k));
} finally {
  await browser.close();
  speechEngine.close();
  kids.forEach((k) => { try { k.kill('SIGTERM'); } catch { /* already gone */ } });
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
