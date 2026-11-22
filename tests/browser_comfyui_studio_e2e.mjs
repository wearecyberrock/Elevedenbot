// The studio card offers and runs the local ComfyUI models, in a real browser (plan section 4 item 1, the pages).
//
//   NODE_PATH=<a folder with playwright> node tests/browser_comfyui_studio_e2e.mjs [screenshot dir]
//   CHROMIUM=/path/to/chrome-headless-shell uses a browser already on the machine; CHANNEL=chrome uses Google Chrome.
//   PYTHON=/path/to/python picks the Python that runs the server (default webui/.venv/bin/python).
//
// It starts everything itself and stops it at the end:
//   * the stand-in ComfyUI from webui/tests/test_comfyui.py (tests/comfyui_standin.py runs its Box and Handler);
//   * a real Assimilis server (webui/server.py) with COMFYUI_BASE_URL pointing at it, in a scratch state folder;
//   * a second real server with no COMFYUI_BASE_URL, to see that nothing is offered without one.
// Then, in the World (/world), on an Open Higgsfield studio card:
//   1. the model picker lists the ComfyUI models in their own group, and none of it without a ComfyUI;
//   2. a picture: Flux.1 schnell, a shape the server offers, Make, and the picture shows in the gallery;
//   3. a video with a camera move from a gallery picture: the lengths and the camera settings come from the server;
//   4. a video from a picture file chosen on this device, and a file over 14 MB is refused in the page;
//   5. the stand-in is switched off: the failed tile shows the server's message whole, the picker says not reachable;
//      switched on again, the picker offers the models as up and Retry makes the picture;
//   6. an AI Brain that picks a ComfyUI model hands it to /api/world/models/complete, not to chat;
//   7. Bot HQ's own page lists the ComfyUI models; a bot set to one makes a picture and then a video, and the
//      transcript shows the picture loaded and a player for the video, each with Open and Download that are served.
// The stand-in is not ComfyUI: no model is loaded and no GPU is used. Its "picture" is one small real PNG and its
// "video" is bytes no browser can play, so this checks the pages and the calls, not what a model makes.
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
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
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

// A real server.py in its own scratch state folder; comfy is the stand-in's port, or 0 for no ComfyUI at all.
async function startServer(comfy) {
  const port = await freePort();
  const state = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'assimilis-comfy-pages-')));
  fs.mkdirSync(path.join(state, 'ws'));
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(COMFYUI_|HERMES_|ASSIMILIS_)/.test(k) && !['MUAPI_API_KEY', 'FAL_KEY'].includes(k)));
  Object.assign(env, {
    HERMES_WEBUI_PORT: String(port), HERMES_WEBUI_HOST: '127.0.0.1', HERMES_WEBUI_STATE_DIR: state, HERMES_HOME: state,
    HERMES_BASE_HOME: state, HERMES_CONFIG_PATH: path.join(state, 'config.yaml'), HERMES_WEBUI_DEFAULT_WORKSPACE: path.join(state, 'ws'),
    HERMES_WEBUI_PASSWORD: '', HERMES_WEBUI_TEST_NETWORK_BLOCK: '1', AWS_EC2_METADATA_DISABLED: 'true', HERMES_WEBUI_SKIP_ONBOARDING: '1',
  });
  if (comfy) env.COMFYUI_BASE_URL = `http://127.0.0.1:${comfy}`;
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
const AT = `127.0.0.1:${standin.comfy}`;
const control = async (method, what, body) => (await fetch(`http://127.0.0.1:${standin.control}${what}`, { method, body: body ? JSON.stringify(body) : undefined })).json();
const asked = async () => (await control('GET', '/asked')).asked;
const [srv, bare] = await Promise.all([startServer(standin.comfy), startServer(0)]);
console.log(`     stand-in ComfyUI at ${AT}; Assimilis at ${srv.base} (with it) and ${bare.base} (without)`);

const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : process.env.CHANNEL ? { channel: process.env.CHANNEL } : {});
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const errs = [];
  // What the page sent: every studio "start", and every model handed to /api/world/models/complete or to chat.
  const starts = [], completes = [], chats = [], jobErrors = [];
  const watch = (pg) => {
    pg.on('pageerror', (e) => errs.push(e.message));
    pg.on('request', (r) => {
      if (r.method() !== 'POST') return;
      const u = new URL(r.url());
      let body = null;
      try { body = JSON.parse(r.postData() || 'null'); } catch { return; }
      if (u.pathname === '/api/world/studio' && body && body.op === 'start') starts.push(body);
      if (u.pathname === '/api/world/models/complete') completes.push(body);
      if (u.pathname === '/api/chat/start') chats.push(body);
    });
    pg.on('response', async (r) => {
      if (new URL(r.url()).pathname !== '/api/world/studio' || r.request().method() !== 'POST') return;
      try {
        const sent = JSON.parse(r.request().postData() || '{}');
        if (sent.op !== 'jobs') return;
        for (const j of (await r.json()).jobs || []) if (j.status === 'failed') jobErrors.push(j.error);
      } catch { /* a response that was not read in time */ }
    });
  };
  const openCard = async (pg) => {
    await pg.goto(pg.__base + '/world', { waitUntil: 'networkidle' });
    await pg.waitForFunction(() => window.AssimilisWorld && typeof window.AssimilisWorld.spawnObject === 'function');
    await pg.waitForTimeout(1500);
    const id = await pg.evaluate(() => {
      const o = window.AssimilisWorld.spawnObject('plugin', 300, 200, { pluginId: 'open-higgsfield', title: 'Open Higgsfield' });
      window.AssimilisWorld.toggleMaximize(o.id);
      return o.id;
    });
    await pg.waitForSelector(`#body-${id} .studio-model-btn`, { timeout: 30000 });
    return id;
  };

  // 0. Without a ComfyUI set, the picker is as it was.
  const plain = await ctx.newPage(); plain.__base = bare.base; watch(plain);
  const plainId = await openCard(plain);
  await plain.click(`#body-${plainId} .studio-model-btn`);
  await plain.waitForSelector(`#studio-picklist-${plainId} .studio-model-row`);
  await plain.waitForTimeout(1500);                                      // the shared list and the other catalog arrive
  const plainText = await plain.locator(`#studio-picklist-${plainId}`).innerText();
  ok(!/comfyui/i.test(plainText) && /This server's model/.test(plainText), 'with no ComfyUI set, the picker has no ComfyUI group and no ComfyUI model');
  await plain.close();

  const p = await ctx.newPage(); p.__base = srv.base; watch(p);
  const id = await openCard(p);
  const card = `#body-${id}`;
  const list = `#studio-picklist-${id}`;
  // What the server offers for each model, asked of the server itself: the card must show exactly this.
  const status = await (await fetch(srv.base + '/api/world/studio', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'status' }) })).json();
  const offered = Object.fromEntries(status.comfyui.models.map((m) => [m.id, m]));
  const groups = () => p.$$eval(`${list} .studio-picker-group`, (els) => els.map((e) => e.textContent.trim()));
  const openPicker = async () => {
    if (!(await p.$(list))) await p.click(`${card} .studio-model-btn`);
    await p.waitForSelector(`${list} .studio-model-row`);
  };
  const pick = async (label) => {
    await openPicker();
    await p.locator(`${list} .studio-model-row`, { has: p.locator('.studio-model-name', { hasText: new RegExp('^' + label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }) }).click();
    await p.waitForSelector(list, { state: 'detached' });
  };
  const optionsOf = (label) => p.$$eval(`${card} .studio-bar select[aria-label="${label}"] option`, (els) => els.map((e) => e.value));
  const make = async (word) => { await p.click(`${card} .studio-go button:has-text("Make the ${word}")`); };
  const tiles = (what) => p.locator(`${card} .studio-masonry figure.studio-run:not(.studio-pending) ${what}`).count();
  const note = () => p.locator(`${card} .studio-note`).innerText();

  // 1. The picker lists the ComfyUI models in their own group.
  await openPicker();
  await p.waitForFunction((sel) => /ComfyUI/.test(document.querySelector(sel).textContent), list);
  // The models come with the shared list and the GPU box's address with the studio's status: two calls, and on a
  // busy machine the list can be drawn before the second answers. The card draws again when it does.
  await p.waitForFunction((sel) => /ComfyUI at /.test((document.querySelector(sel) || {}).textContent || ''), list, { timeout: 20000 }).catch(() => {});
  let heads = await groups();
  ok(heads[0] === `2 image models · ComfyUI at ${AT}, run locally`, `the picker's first group is ComfyUI's image models, with the GPU box named: "${heads[0]}"`);
  const firstRows = await p.$$eval(`${list} .studio-model-row`, (els) => els.slice(0, 3).map((e) => [e.querySelector('.studio-model-name').textContent, !!e.querySelector('.studio-model-away')]));
  ok(same(firstRows.slice(0, 2), [['Flux.1 dev', false], ['Flux.1 schnell', false]]) && firstRows[2][0] === "This server's model", 'under it: Flux.1 dev and Flux.1 schnell, both up, and then the list as it was');
  await p.fill(`#studio-pickq-${id}`, 'schnell');
  await p.waitForFunction((sel) => /1 of 2/.test(document.querySelector(sel).textContent), list);
  ok((await groups())[0].startsWith('1 of 2 image models · ComfyUI'), 'searching "schnell" finds one of the two');

  // 2. A picture.
  await pick('Flux.1 schnell');
  ok((await p.locator(`${card} .studio-model-btn`).innerText()).startsWith('Flux.1 schnell'), 'the card shows the picked model');
  ok(same(await optionsOf('Shape'), offered['comfyui:flux-schnell'].aspects), `its shapes are the ones the server offers (${offered['comfyui:flux-schnell'].aspects.join(', ')})`);
  ok((await optionsOf('Seconds')).length === 0 && (await optionsOf('Resolution')).length === 0, 'a picture model shows no length and no resolution');
  let said = await note();
  ok(said.includes(`runs locally on ComfyUI at ${AT}`) && said.includes('has not been run on a real ComfyUI yet'), `the note says where it runs and that the workflow is untested: "${said}"`);
  await p.selectOption(`${card} .studio-bar select[aria-label="Shape"]`, '16:9');
  await p.fill(`#studio-prompt-${id}`, 'a red fox in snow');
  await make('image');
  await p.waitForFunction((sel) => [...document.querySelectorAll(sel)].some((i) => i.complete && i.naturalWidth > 0), `${card} .studio-masonry figure.studio-run img`, { timeout: 60000 });
  ok(same(starts.at(-1), { op: 'start', kind: 'image', prompt: 'a red fox in snow', model: 'comfyui:flux-schnell', count: 1, aspect: '16:9' }), 'the page sent ' + JSON.stringify(starts.at(-1)));
  const pic = await p.$eval(`${card} .studio-masonry figure.studio-run img`, (i) => ({ w: i.naturalWidth, h: i.naturalHeight, src: i.getAttribute('src'), ratio: i.style.aspectRatio }));
  ok(pic.w === 64 && pic.h === 36 && pic.src.includes('api/media?path=') && pic.ratio.replace(/\s/g, '') === '16/9', `the picture is in the gallery, loaded from this server (${pic.w}x${pic.h}, shape ${pic.ratio})`);
  let sent = (await asked()).filter((a) => a.method === 'POST' && a.path === '/prompt').at(-1).body.nodes;
  const latent = Object.values(sent).find((n) => n.class_type === 'EmptySD3LatentImage').inputs;
  const [w169, h169] = offered['comfyui:flux-schnell'].sizes['16:9'];
  ok(latent.width === w169 && latent.height === h169 && Object.values(sent).some((n) => n.inputs.text === 'a red fox in snow'), `ComfyUI was sent the workflow with the prompt at ${w169}x${h169}`);
  await p.click(`${card} .studio-masonry figure.studio-run .studio-open`);
  const facts = await p.locator(`${card} .studio-facts`).innerText();
  ok(/Model\s+Flux\.1 schnell · ComfyUI\s/.test(facts + '\n') && /Seed\s+\d+/.test(facts) && !/ComfyUI \(/.test(facts), 'the viewer names the model once and gives the seed');
  await p.screenshot({ path: path.join(SHOTS, 'comfyui-studio-1-picture.png') });
  await p.click(`${card} .studio-view button[aria-label="Close"]`);

  // 3. A video with a camera move, from the gallery picture.
  await p.click(`${card} .studio-kinds button:has-text("Video")`);
  await openPicker();
  heads = await groups();
  ok(heads[0] === `7 video models · ComfyUI at ${AT}, run locally`, `the video picker's first group: "${heads[0]}"`);
  const startsFrom = await p.$$eval(`${list} .studio-model-row`, (els) => els.slice(0, 7).filter((e) => /starts from a picture/.test(e.querySelector('.studio-model-desc').textContent)).length);
  ok(startsFrom === 4, 'four of the seven say they start from a picture');
  const camId = 'comfyui:wan-2.1-camera', cam = offered[camId];
  await pick(cam.label);
  ok(same((await optionsOf('Seconds')).map(Number), cam.seconds.choices) && await p.$eval(`${card} select[aria-label="Seconds"]`, (s) => Number(s.value)) === cam.seconds.default,
    `its lengths are the server's (${cam.seconds.choices.join(', ')} s, starting on ${cam.seconds.default})`);
  ok(same(await optionsOf('Camera'), cam.options.camera.choices) && await p.$eval(`${card} select[aria-label="Camera"]`, (s) => s.value) === cam.options.camera.default,
    `its camera moves are the server's nine, starting on ${cam.options.camera.default}`);
  const speed = `${card} input[aria-label="Camera speed"]`;
  ok(await p.$eval(speed, (i) => [i.value, i.min, i.max].join(' ')) === [cam.options.camera_speed.default, cam.options.camera_speed.min, cam.options.camera_speed.max].join(' '), 'and its camera speed, with the range the server gives');
  ok(await p.locator(`${card} .studio-from`).isVisible() && (await p.locator(`${card} .studio-from`).innerText()).includes('PNG, JPEG or WebP, up to 14 MB'), 'the card asks for a start picture');
  await p.fill(`#studio-prompt-${id}`, 'the fox turns its head');
  const before = starts.length;
  await make('video');
  await p.waitForSelector('.aw-toast');
  ok(starts.length === before && (await p.locator('.aw-toast').innerText()).includes('starts from a picture: choose one first'), 'Make without a start picture sends nothing and says to choose one');
  const fromRuns = await p.$$eval(`${card} select[aria-label="Start from a gallery picture"] option`, (els) => els.map((e) => [e.value, e.textContent]));
  ok(fromRuns.length === 2 && fromRuns[1][1] === 'a red fox in snow', 'the gallery picture is offered as a start picture');
  await p.selectOption(`${card} select[aria-label="Start from a gallery picture"]`, fromRuns[1][0]);
  await p.waitForSelector(`${card} img.studio-from-thumb`);
  await p.selectOption(`${card} .studio-bar select[aria-label="Shape"]`, '9:16');
  await p.selectOption(`${card} select[aria-label="Seconds"]`, '3');
  await p.selectOption(`${card} select[aria-label="Camera"]`, 'Pan Left');
  await p.fill(speed, '2');
  await p.press(speed, 'Tab');                                             // leaving the field is what commits a typed number
  await p.waitForFunction((sel) => document.querySelector(sel).value === '2', speed);
  const videosBefore = await tiles('video');
  await make('video');
  await p.waitForFunction(([sel, n]) => document.querySelectorAll(sel).length > n, [`${card} .studio-masonry figure.studio-run:not(.studio-pending) video`, videosBefore], { timeout: 60000 });
  ok(same(starts.at(-1), { op: 'start', kind: 'video', prompt: 'the fox turns its head', model: camId, count: 1, aspect: '9:16', duration: 3,
    settings: { camera: 'Pan Left', camera_speed: 2 }, image_run: fromRuns[1][0] }), 'the page sent ' + JSON.stringify(starts.at(-1)));
  let all = await asked();
  const upload = all.filter((a) => a.path === '/upload/image').at(-1);
  sent = all.filter((a) => a.method === 'POST' && a.path === '/prompt').at(-1).body.nodes;
  const camNode = Object.values(sent).find((n) => n.class_type === 'WanCameraEmbedding').inputs;
  const [w916, h916] = cam.sizes['9:16'];
  ok(upload && upload.body.image.png === true, 'ComfyUI was given the gallery picture as the start picture');
  ok(camNode.camera_pose === 'Pan Left' && camNode.speed === 2 && camNode.length === 49 && camNode.width === w916 && camNode.height === h916,
    `and the workflow with the camera move, the speed, 49 frames (3 s) at ${w916}x${h916}`);
  const video = await p.$eval(`${card} .studio-masonry figure.studio-run video`, (v) => v.getAttribute('src'));
  const served = await p.evaluate(async (src) => { const r = await fetch(src); return [r.status, r.headers.get('content-type')]; }, video);
  ok(served[0] === 200 && served[1] === 'video/mp4', 'the video tile is in the gallery and its file is served by this server as video/mp4');

  // 4. A video from a picture file chosen on this device.
  const i2v = offered['comfyui:wan-2.1-i2v'];
  await pick(i2v.label);
  const fileInput = `${card} .studio-from-file input[type="file"]`;
  await p.setInputFiles(fileInput, { name: 'huge.png', mimeType: 'image/png', buffer: Buffer.alloc(15 * 1024 * 1024) });
  await p.waitForSelector('.aw-toast');
  ok((await p.locator('.aw-toast').innerText()).includes('A start picture can be up to 14 MB'), 'a 15 MB file is refused in the page, with the limit');
  const png = Buffer.from(await (await fetch(srv.base + '/' + pic.src.replace(/^.*?(api\/media)/, '$1'))).arrayBuffer());
  await p.setInputFiles(fileInput, { name: 'fox.png', mimeType: 'image/png', buffer: png });
  await p.waitForSelector(`${card} img.studio-from-thumb`);
  ok((await p.locator(`${card} .studio-from-text b`).innerText()) === 'fox.png', 'the chosen file is shown as the start picture');
  const uploadsBefore = (await asked()).filter((a) => a.path === '/upload/image').length;
  const videosNow = await tiles('video');
  await make('video');
  await p.waitForFunction(([sel, n]) => document.querySelectorAll(sel).length > n, [`${card} .studio-masonry figure.studio-run:not(.studio-pending) video`, videosNow], { timeout: 60000 });
  const fileRun = starts.at(-1);
  ok(fileRun.model === 'comfyui:wan-2.1-i2v' && fileRun.image === 'data:image/png;base64,' + png.toString('base64') && !('image_run' in fileRun)
    && fileRun.duration === i2v.seconds.default && !('settings' in fileRun), `the page sent the file as a data: URL, with the model's own length (${i2v.seconds.default} s) and no settings`);
  all = await asked();
  ok(all.filter((a) => a.path === '/upload/image').length === uploadsBefore + 1 && all.filter((a) => a.path === '/upload/image').at(-1).body.image.bytes === png.length, 'ComfyUI was given that file');
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(400);
  const fits = await p.$eval(`${card} .studio-from`, (e) => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= window.innerWidth + 1);
  ok(fits, 'at phone width the start-picture row fits the card');
  await p.screenshot({ path: path.join(SHOTS, 'comfyui-studio-2-video-phone.png') });
  await p.setViewportSize({ width: 1440, height: 900 });

  // 5. ComfyUI is switched off.
  await control('POST', '/off');
  await p.click(`${card} .studio-kinds button:has-text("Image")`);
  await pick('Flux.1 schnell');
  await p.fill(`#studio-prompt-${id}`, 'a lighthouse at dusk');
  await make('image');
  await p.waitForSelector(`${card} .studio-masonry .studio-fail`, { timeout: 60000 });
  const tile = await p.$eval(`${card} .studio-masonry .studio-fail`, (e) => ({ head: e.querySelector('b').textContent, text: e.querySelector('span').textContent,
    whole: e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1, clip: getComputedStyle(e.querySelector('span')).textOverflow }));
  ok(jobErrors.length >= 1 && tile.text === jobErrors.at(-1) && tile.head === 'Failed' && tile.whole && tile.clip !== 'ellipsis',
    `the failed tile is headed "${tile.head}" and shows the server's message as it is, whole: "${tile.text}"` + (tile.whole ? '' : ' (cut off)') + (jobErrors.length ? '' : ' (no failed job was seen)'));
  ok(new RegExp(`^ComfyUI at ${AT.replace(/\./g, '\\.')} did not answer \\(`).test(tile.text), 'the message names the GPU box and says it did not answer');
  await p.waitForFunction((sel) => /not reachable now/.test(document.querySelector(sel).textContent), `${card} .studio-note`, { timeout: 15000 });
  said = await note();
  ok(said.includes(`Flux.1 schnell is not reachable now: ComfyUI at ${AT} did not answer`) && said.endsWith('Make asks it again.'), `the note under Make says so too: "${said}"`);
  ok(!(await p.locator(`${card} .studio-go button`).isDisabled()), 'Make stays usable, so a box that is back can be tried');
  await openPicker();
  await p.waitForSelector(`${list} .studio-picker-down`);
  const down = await p.locator(`${list} .studio-picker-down`).innerText();
  const chips = await p.$$eval(`${list} .studio-model-row`, (els) => els.slice(0, 2).map((e) => (e.querySelector('.studio-model-away') || {}).textContent || ''));
  ok(down.startsWith(`Not reachable now: ComfyUI at ${AT} did not answer`) && same(chips, ['Not reachable', 'Not reachable']), `the picker says why, in the server's words, and marks both models: "${down}"`);
  await p.screenshot({ path: path.join(SHOTS, 'comfyui-studio-3-switched-off.png') });
  await p.click(`${card} .studio-picker button[aria-label="Close"]`);

  // Switched on again: the picker asks again, and Retry makes the picture.
  await control('POST', '/on');
  await p.waitForTimeout(5500);                                           // a "not reachable" is kept 5 s on the server
  await openPicker();
  await p.waitForFunction((sel) => !document.querySelector(sel + ' .studio-picker-down') && !document.querySelector(sel + ' .studio-model-away[title]'), list, { timeout: 15000 });
  ok(true, 'switched on again, opening the picker asks the server again and the models are offered as up');
  await p.click(`${card} .studio-picker button[aria-label="Close"]`);
  const picsBefore = await tiles('img');
  await p.click(`${card} .studio-masonry figure.studio-run:has(.studio-fail) button:has-text("Retry")`);
  await p.waitForFunction(([sel, n]) => [...document.querySelectorAll(sel)].filter((i) => i.complete && i.naturalWidth > 0).length > n, [`${card} .studio-masonry figure.studio-run img`, picsBefore], { timeout: 60000 });
  const retry = starts.at(-1);
  ok(same(retry, { op: 'start', kind: 'image', prompt: 'a lighthouse at dusk', model: 'comfyui:flux-schnell', aspect: '16:9', settings: {}, count: 1 })
    && await p.locator(`${card} .studio-masonry .studio-fail`).count() === 0, 'Retry on the failed tile sends the same model, prompt and shape, and the picture replaces the tile: ' + JSON.stringify(retry));

  // 6. An AI Brain that picks a ComfyUI model hands it to /api/world/models/complete.
  await p.evaluate((cardId) => window.AssimilisWorld.toggleMaximize(cardId), id);
  const ai = await p.evaluate(() => { const o = window.AssimilisWorld.spawnObject('ai', 200, 200); window.AssimilisWorld.toggleMaximize(o.id); return o.id; });
  await p.waitForSelector(`#mp-ai-${ai}`);
  await p.click(`#mp-ai-${ai}`);
  await p.waitForSelector('#menuHost .aw-mm-item');
  await p.fill('#menuHost input[type="search"]', 'comfyui flux dev');
  const item = p.locator('#menuHost .aw-mm-item:not([hidden])');
  ok(await item.count() === 1 && await item.getAttribute('data-v') === 'comfyui:flux-dev' && (await item.locator('.aw-mm-sub').innerText()).includes('ComfyUI')
    && !(await item.isDisabled()), "the AI Brain's model menu lists Flux.1 dev from ComfyUI, selectable");
  await item.click();
  await p.fill(`#ai-input-${ai}`, 'a paper boat on a pond');
  await p.press(`#ai-input-${ai}`, 'Enter');
  await p.waitForFunction((aid) => { const o = window.AssimilisWorld.getObject ? window.AssimilisWorld.getObject(aid) : null; const m = o && o.messages && o.messages.at(-1); return m && m.role === 'assistant' && !m.streaming && m.content; }, ai, { timeout: 60000 })
    .catch(() => p.waitForTimeout(8000));
  await p.waitForFunction((sel) => [...document.querySelectorAll(sel)].some((i) => i.complete && i.naturalWidth > 0), `#body-${ai} .aw-out-media img`, { timeout: 15000 }).catch(() => {});
  const reply = await p.$eval(`#body-${ai}`, (e) => ({ imgs: [...e.querySelectorAll('.aw-out-media img')].map((i) => ({ src: i.getAttribute('src') || '', w: i.naturalWidth, h: i.naturalHeight })),
    open: [...e.querySelectorAll('.aw-out-media a.aw-out-btn')].map((a) => a.href) }));
  ok(completes.length === 1 && completes[0].model === 'comfyui:flux-dev' && completes[0].prompt.includes('a paper boat on a pond') && chats.length === 0,
    'the brain sent comfyui:flux-dev to /api/world/models/complete, and nothing to chat');
  const shown = reply.imgs[0] || { src: '', w: 0, h: 0 };
  ok(reply.imgs.length === 1 && shown.w === 64 && shown.h === 36 && /api\/media\?path=/.test(shown.src) && !/api%2Fmedia/i.test(shown.src),
    `the brain shows the picture it got back, loaded from this server (${shown.w}x${shown.h})`);
  const opened = reply.open.length === 1 ? await p.evaluate(async (u) => { const r = await fetch(u); return [r.status, r.headers.get('content-type')]; }, reply.open[0]) : [0, ''];
  ok(opened[0] === 200 && opened[1] === 'image/png', `and its Open link is served as a picture (${opened.join(' ')})`);
  const lastPrompt = (await asked()).filter((a) => a.method === 'POST' && a.path === '/prompt').at(-1).body.nodes;
  ok(Object.values(lastPrompt).some((n) => n.class_type === 'UNETLoader' && n.inputs.unet_name === 'flux1-dev.safetensors'), 'and ComfyUI ran the Flux.1 dev workflow for it');
  await p.screenshot({ path: path.join(SHOTS, 'comfyui-studio-4-ai-brain.png') });

  // 7. Bot HQ's own page lists them, and a bot set to one shows what it made in its transcript.
  const hq = await ctx.newPage(); watch(hq);
  await hq.goto(srv.base + '/bothq', { waitUntil: 'networkidle' });
  await hq.waitForTimeout(1500);
  const hqHas = await hq.evaluate(() => [...document.querySelectorAll('select option')].filter((o) => o.value.startsWith('comfyui:')).map((o) => [o.value, o.disabled]));
  ok(hqHas.length === 9 && hqHas.every(([, off]) => !off), `Bot HQ's model lists have the nine ComfyUI models, none greyed (${hqHas.length})`);

  const served200 = (u) => hq.evaluate(async (url) => { const r = await fetch(url); return [r.status, r.headers.get('content-type'), (r.headers.get('content-disposition') || '').split(';')[0]]; }, u);
  const say = async (text) => {
    await hq.fill('#bothq-input', text);
    await hq.press('#bothq-input', 'Enter');
  };
  const modelSelect = 'select[aria-label^="Model for "]';
  const before7 = completes.length, chats7 = chats.length;
  await hq.click('.pinned__tile');                                         // the lead bot on its own, not the room
  await hq.waitForSelector(modelSelect);
  const botName = (await hq.getAttribute(modelSelect, 'aria-label')).replace('Model for ', '');
  await hq.selectOption(modelSelect, 'comfyui:flux-schnell');
  await hq.waitForFunction((sel) => document.querySelector(sel).value === 'comfyui:flux-schnell', modelSelect);
  await say('a kite over a harbour');
  const hqPic = '#bothq-transcript .bubble.is-agent .hq-media--image img';
  await hq.waitForFunction((sel) => [...document.querySelectorAll(sel)].some((i) => i.complete && i.naturalWidth > 0), hqPic, { timeout: 60000 }).catch(() => {});
  const hqSent = completes.slice(before7);
  ok(hqSent.length === 1 && hqSent[0].model === 'comfyui:flux-schnell' && hqSent[0].prompt.includes('a kite over a harbour') && chats.length === chats7,
    `Bot HQ's bot "${botName}" sent comfyui:flux-schnell to /api/world/models/complete, and nothing to chat`);
  const drawn = await hq.evaluate((sel) => {
    const imgs = [...document.querySelectorAll(sel)];
    const box = imgs[0] ? imgs[0].closest('.hq-media') : null;
    const links = box ? Object.fromEntries([...box.querySelectorAll('.hq-media__foot a')].map((a) => [a.textContent, { href: a.href, download: a.getAttribute('download') }])) : {};
    return { n: imgs.length, src: imgs[0] ? imgs[0].getAttribute('src') : '', w: imgs[0] ? imgs[0].naturalWidth : 0, h: imgs[0] ? imgs[0].naturalHeight : 0, links,
      view: box ? box.querySelector('a.hq-media__view').href : '',
      text: [...document.querySelectorAll('#bothq-transcript .bubble.is-agent')].at(-1).innerText };
  }, hqPic);
  ok(drawn.n === 1 && drawn.w === 64 && drawn.h === 36 && drawn.src.startsWith(srv.base + '/api/media?path=') && !/api%2Fmedia/i.test(drawn.src),
    `its transcript shows the picture it got back, loaded from this server (${drawn.w}x${drawn.h})`);
  ok(!drawn.text.includes('![') && drawn.text.includes('Generated image with Flux.1 schnell'), 'and the reply reads as text around it, with no picture markup left showing');
  const picOpen = drawn.links.Open ? await served200(drawn.links.Open.href) : [0, '', ''];
  ok(picOpen[0] === 200 && picOpen[1] === 'image/png' && picOpen[2] === 'inline' && drawn.view === drawn.links.Open.href, `its Open link, and the picture itself, open the file as a picture (${picOpen.join(' ')})`);
  ok(drawn.links.Download && drawn.links.Download.href === drawn.links.Open.href && /\.png$/.test(drawn.links.Download.download || ''), `and Download keeps it as ${drawn.links.Download ? drawn.links.Download.download : '?'}`);
  const hqPrompt = (await asked()).filter((a) => a.method === 'POST' && a.path === '/prompt').at(-1).body.nodes;
  ok(Object.values(hqPrompt).some((n) => n.class_type === 'CheckpointLoaderSimple' && n.inputs.ckpt_name === 'flux1-schnell-fp8.safetensors')
    && Object.values(hqPrompt).some((n) => typeof n.inputs.text === 'string' && n.inputs.text.includes('a kite over a harbour')), 'ComfyUI ran the Flux.1 schnell workflow for it');
  // The page is drawn whole on every change (the "Finished" notice going away is one): the picture stays the element it was.
  await hq.evaluate((sel) => { document.querySelector(sel).__sameElement = true; }, hqPic);
  await hq.waitForSelector('.toast', { state: 'detached', timeout: 10000 }).catch(() => {});
  await hq.click('button[title^="Toggle sidebar"]');
  await hq.click('button[title^="Toggle sidebar"]');
  ok(await hq.evaluate((sel) => { const i = document.querySelector(sel); return !!i && i.__sameElement === true && i.complete && i.naturalWidth === 64; }, hqPic), 'drawing the page again keeps the same picture element (it is not loaded a second time)');
  await hq.screenshot({ path: path.join(SHOTS, 'comfyui-studio-5-bothq-picture.png') });

  // A video comes back as a link to the same kind of address: the transcript gives it a player.
  const t2v = 'comfyui:wan-2.1-t2v';                                       // a video model that needs no start picture
  await hq.selectOption(modelSelect, t2v);
  await say('the kite dips and climbs');
  const hqVid = '#bothq-transcript .bubble.is-agent .hq-media--video video';
  await hq.waitForSelector(hqVid, { timeout: 60000 }).catch(() => {});
  const player = await hq.evaluate((sel) => {
    const v = document.querySelector(sel), box = v ? v.closest('.hq-media') : null;
    const links = box ? Object.fromEntries([...box.querySelectorAll('.hq-media__foot a')].map((a) => [a.textContent, { href: a.href, download: a.getAttribute('download') }])) : {};
    return { src: v ? v.src : '', controls: !!v && v.controls, links, pics: document.querySelectorAll('#bothq-transcript .hq-media--image img').length,
      text: v ? v.closest('.bubble').innerText : '' };
  }, hqVid);
  const vidSent = completes.at(-1) || {};
  ok(completes.length === before7 + 2 && vidSent.model === t2v && chats.length === chats7, `the bot sent ${vidSent.model} to the same call for a video`);
  const vidPlay = player.src ? await served200(player.src) : [0, '', ''];
  ok(player.controls && player.src.startsWith(srv.base + '/api/media?path=') && !/api%2Fmedia/i.test(player.src) && vidPlay[0] === 200 && vidPlay[1] === 'video/mp4' && vidPlay[2] === 'inline',
    `its transcript shows a player whose file this server sends for playing (${vidPlay.join(' ')})`);
  const vidOpen = player.links.Open ? await served200(player.links.Open.href) : [0, '', ''];
  ok(vidOpen[0] === 200 && vidOpen[1] === 'video/mp4' && vidOpen[2] === 'inline' && player.links.Download && /\.mp4$/.test(player.links.Download.download || ''),
    `with an Open link that opens the video (${vidOpen.join(' ')}) and Download that keeps it as ${player.links.Download ? player.links.Download.download : '?'}`);
  ok(!player.text.includes('[Open generated video]') && !player.text.includes('](') && player.pics === 1, 'no link markup is left showing, and the picture above it is still there');
  await hq.evaluate((sel) => { document.querySelector(sel).__sameElement = true; }, hqVid);
  await hq.waitForSelector('.toast', { state: 'detached', timeout: 10000 }).catch(() => {});
  await hq.click('button[title^="Toggle sidebar"]');
  await hq.click('button[title^="Toggle sidebar"]');
  ok(await hq.evaluate((sel) => { const v = document.querySelector(sel); return !!v && v.__sameElement === true; }, hqVid), 'drawing the page again keeps the same player (a video that is playing is not started over)');
  await hq.screenshot({ path: path.join(SHOTS, 'comfyui-studio-6-bothq-video.png') });
  // What the page keeps is what it draws from: after a reload the picture and the player are there again.
  await hq.reload({ waitUntil: 'networkidle' });
  await hq.waitForFunction((sel) => [...document.querySelectorAll(sel)].some((i) => i.complete && i.naturalWidth > 0), hqPic, { timeout: 20000 }).catch(() => {});
  ok(await hq.locator(hqPic).count() === 1 && await hq.locator(hqVid).count() === 1, 'after a reload the saved transcript shows the picture and the player again');
  await hq.close();

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  // A bare local server has no Hermes agent installed, so the World's own GET /api/skills fails there. It is printed,
  // not counted; any other failed call in the server's log is counted.
  const failedCalls = fs.readFileSync(srv.log, 'utf8').split('\n').map((l) => /^\[webui\] ERROR (\S+ \S+)/.exec(l)).filter(Boolean).map((m) => m[1]);
  const mine = failedCalls.filter((c) => c !== 'GET /api/skills');
  if (failedCalls.length !== mine.length) console.log('     not counted: GET /api/skills failed (no Hermes agent on this machine)');
  ok(mine.length === 0, `no failed call in the server's log (${srv.log})` + (mine.length ? ': ' + [...new Set(mine)].join(', ') : ''));
} catch (e) {
  ok(false, 'the test stopped: ' + (e && e.stack ? e.stack.split('\n').slice(0, 4).join(' / ') : e));
} finally {
  await browser.close().catch(() => {});
  for (const k of kids) { try { k.kill('SIGTERM'); } catch { /* already gone */ } }
}
console.log(failed ? `${failed} FAILED` : 'ALL PASS');
process.exit(failed ? 1 : 0);
