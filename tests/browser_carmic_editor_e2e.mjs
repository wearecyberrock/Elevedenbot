// Carmic's editor in a real browser: export sizes, longer scenes, and a long export sent in pieces (plan section 6.1).
// Run against a started Assimilis server:
//   BASE=http://127.0.0.1:8790 node tests/browser_carmic_editor_e2e.mjs [folder for screenshots and the exports]
// Checks: the navbar's Carmic tab opens the editor; the header offers 9:16, 1:1 and 16:9, 720p to 4K, and 24, 30 and
// 60 fps; a scene is made and exported at 1080p vertical and 16:9 (and square, 1440p and 4K), and every MP4 is
// decoded (by this browser, and by ffprobe and ffmpeg when they are on the machine) to check its size, frame rate,
// length and that its frames differ; a scene of ten minutes, 60 fps, 1,000 layers and several MB saves and loads
// again; a scene past the limits is refused; an export the browser should not attempt says it needs the server
// render queue and does not start; an export over 16 MiB goes to the server in ordered pieces and decodes;
// a save held past the editor's deadline keeps its message on screen while saving is paused, is accepted when it
// lands, and saving works again; a browser that has never opened the tab gets a working editor on its first load,
// with no reload, when the server's copy of the canvas arrives while its first Carmic object is still starting;
// no page errors and no failed calls.
//   LONG=1 also exports a whole ten-minute scene (720x1280, 30 fps, 18,000 frames): many minutes.
//   PIECES_SECONDS=12 fixes the length of the export that is sent in pieces (1920x1080, 60 fps, moving noise).
//   Left unset, the test exports two seconds first and picks a length that this browser's encoder makes over 24 MB.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const B = (process.env.BASE || 'http://127.0.0.1:8790').replace(/\/$/, '');
const SHOTS = process.argv[2] || '/tmp';
const LONG = process.env.LONG === '1';
const PIECES_SECONDS = Number(process.env.PIECES_SECONDS || 0);
const WAIT = Number(process.env.WAIT_MS || 900000);
let failed = 0;
const ok = (c, w) => { console.log((c ? 'ok   ' : 'FAIL ') + w); if (!c) failed += 1; };
const has = (tool) => { try { execFileSync(tool, ['-version'], { stdio: 'ignore' }); return true; } catch (_) { return false; } };
const FFPROBE = has('ffprobe') && has('ffmpeg');
mkdirSync(SHOTS, { recursive: true });

// CHROMIUM=/path/to/chrome-headless-shell uses a browser already on the machine; CHANNEL=chrome uses Google Chrome.
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : process.env.CHANNEL ? { channel: process.env.CHANNEL } : {});
try {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  p.setDefaultTimeout(Number(process.env.STEP_MS || 180000)); // one step; a loaded machine saves and reads back slowly
  // Every failed call and console error is counted, except these, which are printed instead of hidden:
  //  * calls the World itself makes that a bare local server has nothing behind: the control plane (/assimilis-api/,
  //    a separate service on the real server) and the skills list (needs the Hermes agent installed);
  //  * the editor asking for a file that is not there yet: the Design Library's index while the Library is empty,
  //    and a new project's scene.yaml and the project list before the first save (the editor reads first to learn
  //    whether to create or save, and the file API answers 404 for a file that is not there);
  //  * the server's report-only security policy noting that a page was framed (it blocks nothing).
  // None of them is an export call. OTHER_CALLS=1 counts them all. Every page error is counted.
  const ALL = process.env.OTHER_CALLS === '1';
  const errs = [], bad = [], other = new Set(), calls = [];
  const note = (line, url, status) => {
    const path = url.searchParams.get('path') || '';
    const here = /^\/assimilis-api\/|^\/api\/skills$/.test(url.pathname)
      || (url.pathname === '/api/file' && path === '.assimilis-library/index.json')
      || (status === 404 && url.pathname === '/api/file/raw' && /^carmic-projects\/(index\.json|[A-Za-z0-9_.-]+\/scene\.yaml)$/.test(path));
    if (here && !ALL) other.add(line); else bad.push(line);
  };
  const watch = (pg) => {
    pg.on('pageerror', (e) => errs.push(e.message));
    pg.on('dialog', (d) => d.accept());
    pg.on('console', (m) => {
      if (m.type() !== 'error' || /^Failed to load resource/.test(m.text())) return;
      if (!ALL && /report-only Content Security Policy/.test(m.text())) other.add('console: report-only policy noted a framed page');
      else errs.push('console: ' + m.text());
    });
    pg.on('response', (r) => {
      const u = new URL(r.url());
      if (u.pathname.startsWith('/api/world/carmic/export') || u.pathname === '/api/workspace/upload') calls.push([r.request().method(), u.pathname, r.status()]);
      if (r.status() >= 400) note(r.status() + ' ' + r.request().method() + ' ' + u.pathname, u, r.status());
    });
    pg.on('requestfailed', (r) => { const why = (r.failure() || {}).errorText || '', u = new URL(r.url()); if (!/ERR_ABORTED/.test(why)) note('failed ' + r.method() + ' ' + u.pathname + ' ' + why, u, 0); });
  };
  watch(p);

  // 1. The navbar's Carmic tab, and the editor inside it.
  await p.goto(B + '/', { waitUntil: 'load', timeout: 120000 });
  await p.waitForFunction(() => window.AssimilisShell && window.AssimilisShell.tabs, null, { timeout: 120000 });
  await p.waitForTimeout(3000);
  const tabs = await p.evaluate(() => window.AssimilisShell && window.AssimilisShell.tabs());
  ok(Array.isArray(tabs) && tabs.includes('carmic'), 'the navbar has a Carmic tab');
  const openTab = async (pg) => {
    if (await pg.$eval('#asBar', (x) => getComputedStyle(x).display !== 'none')) await pg.click('#as-tab-carmic');
    else { if (await pg.$eval('#asDropMenu', (m) => m.hidden)) await pg.click('#asDropHandle'); await pg.click('.as-drop-item[data-tab="carmic"]'); }
  };
  const frame = async (pg, part, tries = 240) => { for (let i = 0; i < tries; i += 1) { const f = pg.frames().find((x) => x.url().includes(part)); if (f) return f; await pg.waitForTimeout(250); } return null; };
  await openTab(p);
  const world = await frame(p, 'solo=carmic');
  ok(!!world, 'the Carmic tab frames a World that shows only Carmic');
  await world.waitForSelector('.carmic-tabs', { timeout: 60000 });
  // The editor to drive is one whose save is accepted and read back in a few seconds, twice in a row. Right after
  // a page load the World and its service worker are still fetching and caching their files, and the editor's calls
  // queue behind them. A person would not have clicked yet; the test waits the same way.
  const saveMs = (f) => f.evaluate(async () => {
    if (!window.CarmicEditor || document.body.hasAttribute('aria-busy')) return -1;
    const t0 = performance.now();
    try { await CarmicEditor.save(); return performance.now() - t0; } catch (_) { return -1; }
  }).catch(() => -1);
  const quick = (ms) => ms >= 0 && ms < 4000;
  const liveEditor = async (pg, seconds) => {
    for (const until = Date.now() + seconds * 1000; Date.now() < until;) {
      for (const f of pg.frames().filter((x) => x.url().includes('static/carmic/index.html'))) {
        if (!quick(await saveMs(f))) continue;
        await pg.waitForTimeout(1500);
        if (!f.isDetached() && quick(await saveMs(f))) return f;
      }
      await pg.waitForTimeout(1000);
    }
    return null;
  };
  // This load is the first (the browser is new), and the page is never loaded again: section 10 forces the order of
  // calls that used to leave the editor refused until a reload.
  const e = await liveEditor(p, 120);
  ok(!!e, 'the editor opens in its workspace session on the first load');
  const sid = new URL(e.url()).searchParams.get('session_id');

  // 2. What the header offers.
  const options = (id) => e.$$eval('#' + id + ' option', (els) => els.map((o) => o.value));
  const project = 'e2e-limits-' + Date.now().toString(36);
  await e.evaluate((name) => CarmicEditor.load(name), project);
  ok((await e.evaluate(() => CarmicEditor.state().project)) === project, 'a new project opens: ' + project);
  ok(JSON.stringify(await options('fmt')) === JSON.stringify(['proof', 'vertical', 'square', 'horizontal']), 'shapes: proof, 9:16, 1:1 and 16:9');
  await e.selectOption('#fmt', 'vertical');
  await e.waitForFunction(() => CarmicEditor.scene().format === 'vertical' && !CarmicEditor.state().dirty);
  ok(JSON.stringify(await options('quality')) === JSON.stringify(['720p', '1080p', '1440p', '4k']), 'export sizes: 720p, 1080p, 1440p and 4K');
  const labels = await e.$$eval('#quality option', (els) => els.map((o) => o.textContent));
  ok(labels[1].includes('1080×1920') && labels[3].includes('2160×3840'), 'each size says its pixels: ' + labels.join(' | '));
  ok((await options('fps')).filter((f) => ['24', '30', '60'].includes(f)).length === 3, 'frame rates: 24, 30 and 60');
  const lim = await e.evaluate(() => CarmicEditor.limits);
  ok(lim.duration >= 600 && lim.fps >= 60 && lim.layers >= 1000 && lim.sceneChars >= 2e6, `limits: ${lim.duration} s, ${lim.fps} fps, ${lim.layers} layers, ${lim.keys} keys, a ${(lim.sceneChars / 1e6).toFixed(0)} MB scene`);

  // 3. Make a scene: a speech bubble from the toolbar, then a title that moves and turns, and a colour change.
  await e.click('#addText');
  await e.waitForFunction(() => CarmicEditor.scene().layers.length >= 1 && !CarmicEditor.state().busy && !CarmicEditor.state().dirty);
  ok(true, 'the toolbar adds a speech bubble to the scene');
  const setScene = (more) => e.evaluate(async (more) => {
    const s = CarmicEditor.scene(), d = more.duration;
    Object.assign(s, { background: '#10182d' }, more);
    const bubble = s.layers.find((l) => l.type === 'text') || { id: 'bubble', type: 'text', text: 'Hello' };
    s.layers = [
      // The turning is by the second, not by the scene, so every frame differs however long the scene is.
      { id: 'back', name: 'Back', type: 'rect', w: 1400, h: 1400, color: '#1b2a6b', color2: '#3d8c6e', keys: [{ t: 0, rot: 0, scale: 1 }, { t: d, rot: 45 * d, scale: 1.4, ease: 'linear' }] },
      { ...bubble, text: 'CARMIC', keys: [{ t: 0, x: -150, y: -200, rot: -10 }, { t: d, x: 150, y: 200, rot: 10, ease: 'linear' }] },
      { id: 'title', name: 'Title', type: 'text', text: 'ASSIMILIS', size: 72, bubble: false, color: '#ffffff', keys: [{ t: 0, x: 200, y: 120, rot: 0 }, { t: d, x: -200, y: -120, rot: 180 * d, ease: 'linear' }] },
    ];
    await CarmicEditor.updateScene(s);
  }, more);

  // Read an export back from the server and decode it: here in the browser, and with ffprobe and ffmpeg.
  const raw = (rel) => B + '/api/file/raw?' + new URLSearchParams({ session_id: sid, path: 'carmic-projects/' + project + '/' + rel });
  const decode = async (rel, want) => {
    const seen = await p.evaluate(async ([url, d]) => {
      const blob = await (await fetch(url, { credentials: 'same-origin' })).blob();
      const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(blob);
      await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = () => rej(Error('this browser cannot decode the export')); });
      const c = document.createElement('canvas'); c.width = 96; c.height = Math.round(96 * v.videoHeight / v.videoWidth); const g = c.getContext('2d', { willReadFrequently: true });
      const at = async (t) => { await new Promise((res) => { v.onseeked = res; v.currentTime = t; }); g.drawImage(v, 0, 0, c.width, c.height); return Array.from(g.getImageData(0, 0, c.width, c.height).data).reduce((a, x, i) => (a + x * (i % 251 + 1)) % 2147483647, 7); };
      const a = await at(d * 0.1), z = await at(d * 0.8);
      const out = { width: v.videoWidth, height: v.videoHeight, duration: v.duration, differ: a !== z, bytes: blob.size, boxes: [] };
      // The file's top-level boxes, in order: "moov" before "mdat" was laid out in memory; after it, written as it was encoded.
      for (let at = 0; at + 16 <= blob.size && out.boxes.length < 8;) {
        const h = new DataView(await blob.slice(at, at + 16).arrayBuffer()), size = h.getUint32(0) === 1 ? Number(h.getBigUint64(8)) : h.getUint32(0);
        out.boxes.push(String.fromCharCode(h.getUint8(4), h.getUint8(5), h.getUint8(6), h.getUint8(7))); if (size < 8) break; at += size;
      }
      const made = v.src; v.removeAttribute('src'); v.load(); URL.revokeObjectURL(made); return out;
    }, [raw(rel), want.duration]);
    const what = `${want.width}×${want.height}, ${want.fps} fps, ${want.duration} s`;
    ok(seen.width === want.width && seen.height === want.height, `${rel}: the browser decodes it at ${seen.width}×${seen.height} (wanted ${want.width}×${want.height})`);
    ok(Math.abs(seen.duration - want.duration) < 0.15, `${rel}: it is ${seen.duration.toFixed(2)} s long (wanted ${want.duration})`);
    ok(seen.differ, `${rel}: a frame near the start and one near the end differ`);
    if (FFPROBE) {
      const res = await ctx.request.get(raw(rel));
      const file = SHOTS + '/' + project + '-' + rel; writeFileSync(file, await res.body());
      const meta = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height,r_frame_rate,nb_read_frames,duration', '-of', 'json', file], { maxBuffer: 1e8 }).toString()).streams[0];
      const frames = want.fps * want.duration;
      ok(meta.codec_name === 'h264' && meta.width === want.width && meta.height === want.height && meta.r_frame_rate === want.fps + '/1' && Number(meta.nb_read_frames) === frames && Math.abs(Number(meta.duration) - want.duration) < 0.05,
        `${rel}: ffprobe reads H.264 ${what}, ${frames} frames (got ${meta.codec_name} ${meta.width}×${meta.height} ${meta.r_frame_rate} ${meta.nb_read_frames} frames ${Number(meta.duration).toFixed(3)} s)`);
      const rows = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-an', '-f', 'framemd5', '-'], { maxBuffer: 1e9 }).toString().split('\n').filter((x) => x && !x.startsWith('#'));
      const distinct = new Set(rows.map((x) => x.split(',').pop().trim())).size;
      ok(rows.length === frames && distinct >= frames * 0.95, `${rel}: ffmpeg decodes all ${rows.length} frames and ${distinct} of them differ`);
    } else console.log('     ffprobe and ffmpeg are not on this machine: frame rate and frame count not checked for ' + rel);
    return seen;
  };
  // Pick a shape, size and frame rate in the header, press Export, and wait for the editor to say where it saved it.
  const exportAs = async (format, quality, fps, duration, title) => {
    await setScene({ duration });
    await e.selectOption('#fmt', format); await e.selectOption('#quality', quality); await e.selectOption('#fps', String(fps));
    await e.waitForFunction(([f, q, r]) => { const s = CarmicEditor.scene(); return s.format === f && s.quality === q && s.fps === r && !CarmicEditor.state().busy; }, [format, quality, fps]);
    const plan = await e.evaluate(() => CarmicEditor.exportPlan());
    const can = await e.evaluate((p) => VideoEncoder.isConfigSupported({ codec: p.codec, width: p.width, height: p.height, bitrate: p.bitrate, framerate: p.fps }).then((r) => r.supported), plan);
    if (!can) { console.log(`     this browser cannot encode H.264 at ${plan.width}×${plan.height}, ${fps} fps: ${title} not exported`); return null; }
    const before = await e.$eval('#status', (x) => x.textContent), t0 = Date.now();
    await e.click('#export', { timeout: 120000, noWaitAfter: true });
    await e.waitForFunction((old) => { const s = document.getElementById('status').textContent; return s !== old && (/^Exported projects\//.test(s) || /retry or reopen/.test(s)); }, before, { timeout: WAIT });
    const status = await e.$eval('#status', (x) => x.textContent), m = status.match(/^Exported projects\/[^/]+\/(\S+) · (\d+)×(\d+), (\d+) fps/);
    ok(!!m && Number(m[2]) === plan.width && Number(m[3]) === plan.height, `${title}: exported in ${((Date.now() - t0) / 1000).toFixed(1)} s (${status})`);
    if (!m) return null;
    return { rel: m[1], plan, status, seen: await decode(m[1], { width: plan.width, height: plan.height, fps, duration }) };
  };

  // 4. The exports the slice is about: 1080p vertical and 16:9; then square, 1440p and 4K.
  const vertical = await exportAs('vertical', '1080p', 30, 2, '1080p vertical, 30 fps');
  ok(!!vertical && vertical.plan.width === 1080 && vertical.plan.height === 1920, '1080p vertical is 1080×1920');
  await p.screenshot({ path: SHOTS + '/carmic-editor-exported.png' });
  const wide = await exportAs('horizontal', '1080p', 60, 2, '1080p 16:9, 60 fps');
  ok(!!wide && wide.plan.width === 1920 && wide.plan.height === 1080, '1080p 16:9 is 1920×1080');
  const square = await exportAs('square', '1080p', 24, 2, '1080p square, 24 fps');
  ok(!!square && square.plan.width === 1080 && square.plan.height === 1080, '1080p square is 1080×1080');
  const qhd = await exportAs('horizontal', '1440p', 30, 1, '1440p 16:9, 30 fps');
  ok(!qhd || (qhd.plan.width === 2560 && qhd.plan.height === 1440), qhd ? '1440p 16:9 is 2560×1440' : '1440p: not encodable in this browser (said above)');
  const uhd = await exportAs('horizontal', '4k', 30, 1, '4K 16:9, 30 fps');
  ok(!uhd || (uhd.plan.width === 3840 && uhd.plan.height === 2160), uhd ? '4K 16:9 is 3840×2160' : '4K: not encodable in this browser (said above)');
  ok(calls.filter((c) => c[1] === '/api/workspace/upload' && c[2] === 200).length >= 3 && !calls.some((c) => c[1].startsWith('/api/world/carmic/export')), 'short exports still go up in one upload');
  ok(!!vertical && vertical.seen.boxes.indexOf('moov') < vertical.seen.boxes.indexOf('mdat'), 'and are laid out for the web, as before (boxes: ' + (vertical ? vertical.seen.boxes.join(', ') : '') + ')');
  const names = [vertical, wide, square, qhd, uhd].filter(Boolean).map((x) => x.rel);
  ok(new Set(names).size === names.length, 'no export overwrote another: ' + names.join(', '));

  // 5. Longer scenes: ten minutes, 60 fps, 1,000 layers, several MB; and past the limits is refused.
  const refused = await e.evaluate(async (lim) => {
    const base = CarmicEditor.scene(), out = {};
    for (const [k, v] of Object.entries({ duration: { duration: lim.duration + 1 }, fps: { fps: lim.fps + 1 }, layers: { layers: Array.from({ length: lim.layers + 1 }, (_, i) => ({ id: 'l' + i, type: 'group', keys: [] })) }, quality: { quality: '8k' }, format: { format: 'cinema' } })) {
      try { await CarmicEditor.updateScene({ ...base, ...v }); out[k] = 'accepted'; } catch (err) { out[k] = err.message; }
    }
    await CarmicEditor.save(); // the editor shows a refused edit until the next save that is read back
    out.kept = JSON.stringify(CarmicEditor.scene()) === JSON.stringify(base) && !CarmicEditor.state().error;
    return out;
  }, lim);
  ok(Object.values(refused).every((m) => m !== 'accepted') && /600s, 60fps, 1000 layers/.test(refused.duration) && refused.kept === true, 'a scene past the limits is refused and the scene stays as it was: ' + JSON.stringify(refused));
  const t1 = Date.now();
  const big = await e.evaluate(async () => {
    const s = CarmicEditor.scene();
    Object.assign(s, { duration: 600, fps: 60, format: 'vertical', quality: '1080p' });
    s.layers = Array.from({ length: 1000 }, (_, i) => ({ id: 'l' + i, name: 'Layer ' + i, type: i % 50 === 0 ? 'text' : 'group', text: 'Layer ' + i, bubble: false, size: 30,
      keys: Array.from({ length: 60 }, (_, k) => ({ t: k * 10, x: (i % 40) * 15 - 300 + k * 2.25, y: (i % 25) * 40 - 500 - k * 1.5, rot: k * 6 })) }));
    await CarmicEditor.updateScene(s);
    return { chars: JSON.stringify(s).length, state: CarmicEditor.state() };
  });
  ok(big.chars > 2e6 && !big.state.dirty && !big.state.error, `a ten-minute, 60 fps, 1,000-layer scene of ${(big.chars / 1e6).toFixed(1)} MB saves, read back from the server (${((Date.now() - t1) / 1000).toFixed(1)} s)`);
  const onDisk = await ctx.request.get(raw('scene.yaml'));
  const yaml = await onDisk.body();
  ok(onDisk.status() === 200 && yaml.length > 400000, `its scene.yaml on the server is ${(yaml.length / 1e6).toFixed(1)} MB (the old text route stopped at 0.4 MB)`);
  await e.evaluate((name) => CarmicEditor.load(name), project);
  const again = await e.evaluate(() => { const s = CarmicEditor.scene(); return [s.duration, s.fps, s.layers.length, s.layers[999].keys.length, s.layers[999].keys[59].t]; });
  ok(JSON.stringify(again) === JSON.stringify([600, 60, 1000, 60, 590]), 'and it loads again whole: ' + again.join(', '));
  ok((await e.$$eval('#timeline .tick', (els) => els.length)) <= 12, 'the timeline of a ten-minute scene is ruled in minutes');

  // 6. An export the browser should not attempt says so, and does not start.
  const hint = await e.$eval('#export', (x) => [x.title, x.classList.contains('over')]);
  const before = calls.length, statusBefore = await e.$eval('#status', (x) => x.textContent);
  await e.click('#export');
  await p.waitForTimeout(500);
  const notice = await e.$eval('#notice', (x) => [x.hidden, x.textContent]);
  ok(hint[1] && /server render queue/.test(hint[0]) && !notice[0] && /server render queue/.test(notice[1]) && /not built yet/.test(notice[1]), 'ten minutes of 1080p at 60 fps: the editor says it needs the server render queue (' + notice[1].slice(0, 90) + '…)');
  ok(calls.length === before && (await e.$eval('#status', (x) => x.textContent)) === statusBefore && (await e.evaluate(() => CarmicEditor.state().busy)) === null, 'and nothing was started or sent');
  const viaApi = await e.evaluate(async () => { let said = ''; try { await CarmicEditor.exportMp4(); } catch (err) { said = err.message; } return [said, CarmicEditor.state()]; });
  ok(/server render queue/.test(viaApi[0]) && !viaApi[1].error && viaApi[1].busy === null && calls.length === before, 'an agent calling the export gets the same answer, and the editor is left clean');
  await e.selectOption('#quality', '720p'); await e.selectOption('#fps', '30');
  await e.waitForFunction(() => CarmicEditor.scene().fps === 30 && !CarmicEditor.state().busy);
  const allowed = await e.$eval('#export', (x) => [x.title, x.classList.contains('over')]);
  ok(!allowed[1] && /720×1280, 30 fps, 18000 frames/.test(allowed[0]) && (await e.$eval('#notice', (x) => x.hidden)), 'the same ten minutes at 720p and 30 fps is inside the browser export: ' + allowed[0]);

  // 7. A long export goes to the server in ordered pieces: fine moving noise at 1080p and 60 fps, so the file is
  // large. How large depends on the encoder (a hardware one keeps near the bitrate asked for, Chromium's software
  // one goes far over on noise), so two seconds are exported first and the length is picked from what they weigh.
  await setScene({ duration: 2, format: 'horizontal', quality: '1080p', fps: 60 });
  const noisy = (seconds) => e.evaluate(async (seconds) => {
    let s = CarmicEditor.scene();
    if (!s.layers.some((l) => l.src)) {
      const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'), d = g.createImageData(1024, 1024);
      for (let i = 0; i < d.data.length; i += 1) d.data[i] = i % 4 === 3 ? 255 : Math.floor(Math.random() * 256);
      g.putImageData(d, 0, 0);
      await CarmicEditor.importImage(await new Promise((res) => c.toBlob(res, 'image/png')), 'noise.png');
      s = CarmicEditor.scene();
    }
    const noise = s.layers.find((l) => l.src);
    Object.assign(s, { duration: seconds, format: 'horizontal', quality: '1080p', fps: 60 });
    noise.scale = 2; noise.keys = [{ t: 0, x: -300, y: -80, rot: 0 }, { t: seconds, x: 300, y: 80, rot: 90 * seconds, ease: 'linear' }];
    s.layers = [noise];
    await CarmicEditor.updateScene(s);
  }, seconds);
  // exportAs sets the scene's length through setScene, which rebuilds the layers; here the noise scene is kept.
  const exportNoise = async (seconds, title) => {
    await noisy(seconds);
    const plan = await e.evaluate(() => CarmicEditor.exportPlan());
    const before = await e.$eval('#status', (x) => x.textContent), t0 = Date.now();
    await e.click('#export', { timeout: 120000, noWaitAfter: true });
    await e.waitForFunction((old) => { const s = document.getElementById('status').textContent; return s !== old && (/^Exported projects\//.test(s) || /retry or reopen/.test(s)); }, before, { timeout: WAIT });
    const status = await e.$eval('#status', (x) => x.textContent), m = status.match(/^Exported projects\/[^/]+\/(\S+) · (\d+)×(\d+), (\d+) fps, ([\d.]+) MB/);
    ok(!!m, `${title}: exported in ${((Date.now() - t0) / 1000).toFixed(1)} s (${status})`);
    return m ? { rel: m[1], plan, mb: Number(m[5]) } : null;
  };
  let seconds = PIECES_SECONDS;
  if (!seconds) {
    const probe = await exportNoise(2, 'two seconds of noise at 1080p, 60 fps, to weigh this encoder');
    // Long enough to weigh 24 MB, and at least 9 seconds so the editor's own estimate is over 16 MiB too.
    seconds = probe ? Math.min(90, Math.max(9, Math.ceil(24 / (probe.mb / 2)))) : 12;
    console.log(`     this encoder makes about ${probe ? (probe.mb / 2).toFixed(1) : '?'} MB a second of this scene: the long export is ${seconds} s`);
  }
  await noisy(seconds); // the noise picture is in the project before the calls are counted (PIECES_SECONDS skips the two seconds above)
  const piecesBefore = calls.length;
  const made = await exportNoise(seconds, `${seconds} s of noise at 1080p, 60 fps`);
  const long = made ? { ...made, seen: await decode(made.rel, { width: 1920, height: 1080, fps: 60, duration: seconds }) } : null;
  const sent = calls.slice(piecesBefore), chunks = sent.filter((c) => c[1] === '/api/world/carmic/export/chunk');
  if (long) {
    const mb = long.seen.bytes / 1048576;
    ok(long.seen.bytes > lim.pieceUploadOver, `the export is ${mb.toFixed(1)} MB, over the ${lim.pieceUploadOver / 1048576} MiB where pieces start`);
    ok(chunks.length === Math.ceil(long.seen.bytes / 8388608) && chunks.every((c) => c[2] === 200), `it went to the server in ${chunks.length} ordered pieces`);
    ok(sent.filter((c) => c[1] === '/api/world/carmic/export' && c[2] === 200).length === 2 && !sent.some((c) => c[1] === '/api/workspace/upload'), 'one call started it and one finished it (the server read the saved file back); no single upload was used');
    ok(/^export(-\d+)?\.mp4$/.test(long.rel), 'it is saved in the project as ' + long.rel);
    ok(long.plan.bytes > lim.pieceUploadOver && long.seen.boxes.indexOf('mdat') >= 0 && long.seen.boxes.indexOf('mdat') < long.seen.boxes.indexOf('moov'),
      `it was written to the browser's private file store as it was encoded, not held in memory (boxes: ${long.seen.boxes.join(', ')})`);
  }
  const left = await e.evaluate(async () => { const out = []; for await (const [name] of (await navigator.storage.getDirectory()).entries()) out.push(name); return out; });
  ok(!left.some((n) => /^carmic-export-/.test(n)), "nothing is left in the browser's private file store");

  // 8. LONG=1: a whole ten-minute export.
  if (LONG) {
    await setScene({ duration: 600, format: 'vertical', quality: '720p', fps: 30 });
    const ten = await exportAs('vertical', '720p', 30, 600, 'ten minutes at 720×1280, 30 fps');
    ok(!!ten, 'a ten-minute scene exports in the browser');
  } else console.log('     a whole ten-minute export was not run (LONG=1 runs it)');

  // 9. A save that lands after the editor's deadline (15 seconds for a small scene). The call that writes the scene
  // is held here, as a slow connection would hold it. While it is out the editor refuses to save and says so; when
  // it lands the save is accepted, the message goes, and saving works again, with nothing reopened.
  const lateProject = 'e2e-late-' + Date.now().toString(36);
  await e.evaluate((name) => CarmicEditor.load(name), lateProject);
  await e.click('#addText');
  await e.waitForFunction(() => CarmicEditor.scene().layers.length >= 1 && !CarmicEditor.state().busy && !CarmicEditor.state().dirty);
  let letGo, heldSaves = 0;
  const gate = new Promise((r) => { letGo = r; });
  const holdSave = async (route) => { heldSaves += 1; await gate; await route.continue(); };
  await p.route('**/api/file/save', holdSave);
  const trySave = () => e.evaluate(() => CarmicEditor.save().then(() => 'saved', (x) => String(x.message)));
  const statusLine = () => e.$eval('#status', (x) => x.textContent);
  const t9 = Date.now(), first = await trySave();
  ok(/^Save deadline exceeded/.test(first), `a save held past the deadline is reported after ${((Date.now() - t9) / 1000).toFixed(1)} s: ${first}`);
  let st = await e.evaluate(() => CarmicEditor.state());
  ok(st.paused === true && /^Save deadline exceeded/.test(st.error) && st.dirty === true, 'saving is paused, and the editor knows it has unsaved work');
  ok(/Save deadline exceeded/.test(await statusLine()), 'the status line says so: ' + (await statusLine()));
  const second = await trySave();
  ok(/^Save deadline exceeded/.test(second) && heldSaves === 1, 'a second save is refused with the same message, and no second write is started');
  await p.waitForTimeout(3000);
  ok(/Save deadline exceeded/.test(await statusLine()) && (await e.evaluate(() => CarmicEditor.state().paused)), 'the message stays while the save is still out');
  letGo();
  await e.waitForFunction(() => !CarmicEditor.state().paused && !CarmicEditor.state().dirty && !CarmicEditor.state().error, null, { timeout: 60000 });
  st = await e.evaluate(() => CarmicEditor.state());
  ok(st.paused === false && st.error === '' && st.dirty === false && (await statusLine()) === 'Saved', 'when the late save lands it is accepted: the message goes and nothing is left unsaved');
  await p.unroute('**/api/file/save', holdSave);
  ok((await trySave()) === 'saved', 'saving works again without reopening the editor');
  await e.click('#addText');
  await e.waitForFunction(() => CarmicEditor.scene().layers.length >= 2 && !CarmicEditor.state().busy && !CarmicEditor.state().dirty);
  const lateOnDisk = await p.evaluate(async (url) => (await (await fetch(url, { credentials: 'same-origin', cache: 'no-store' })).text()), B + '/api/file/raw?' + new URLSearchParams({ session_id: sid, path: 'carmic-projects/' + lateProject + '/scene.yaml' }));
  ok((lateOnDisk.match(/type: text/g) || []).length === 2, 'an edit made afterwards is saved: the scene on the server has both layers');

  // 10. A browser that has never opened the Carmic tab. Its World makes a Carmic object, then takes the server's
  // copy of the tab's canvas and drops its own. The calls are put in the order that used to break it: the server's
  // copy is let through only once the first object's session is being named, and that call is held until the kept
  // object's editor has saved. The dropped object then wakes up, and must not take the editor's lease with it.
  const canvasNow = async () => JSON.parse((await (await p.request.post(B + '/api/world/canvas', { data: { op: 'get', id: 'solo-carmic' } })).json()).data || '{}');
  let kept = null;
  for (let i = 0; i < 30 && !kept; i += 1) { kept = ((await canvasNow()).objects || []).find((o) => o.type === 'app' && o.appId === 'carmic') || null; if (!kept) await p.waitForTimeout(1000); }
  ok(!!kept, "the server holds this tab's canvas with its Carmic object, so a new browser will drop its own");
  const ctx2 = await b.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    await ctx2.addInitScript(() => {
      if (!/[?&]solo=carmic/.test(location.search)) return;
      window.__carmicPanes = [];
      new MutationObserver(() => { for (const n of document.querySelectorAll('[id^="carmic-editor-"]')) if (!window.__carmicPanes.includes(n.id)) window.__carmicPanes.push(n.id); }).observe(document, { childList: true, subtree: true });
    });
    const p2 = await ctx2.newPage();
    p2.setDefaultTimeout(Number(process.env.STEP_MS || 180000));
    const errsBefore = errs.length;
    watch(p2);
    const order = [];
    let sawRename, endRename, sessionsMade = 0;
    const renameSeen = new Promise((r) => { sawRename = r; }), renameGate = new Promise((r) => { endRename = r; });
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    p2.on('response', (r) => { if (new URL(r.url()).pathname === '/api/session/new') sessionsMade += 1; });
    await p2.route('**/api/session/rename', async (route) => { order.push('naming the session started'); sawRename(); await Promise.race([renameGate, wait(120000)]); order.push('naming the session finished'); await route.continue(); });
    await p2.route('**/api/world/canvas', async (route) => {
      const body = route.request().postData() || '';
      if (/"op":\s*"get"/.test(body) && /solo-carmic/.test(body)) { await Promise.race([renameSeen, wait(60000)]); order.push("the server's canvas arrived"); }
      await route.continue();
    });
    await p2.goto(B + '/', { waitUntil: 'load', timeout: 120000 });
    await p2.waitForFunction(() => window.AssimilisShell && window.AssimilisShell.tabs, null, { timeout: 120000 });
    await p2.waitForTimeout(3000);
    await openTab(p2);
    const world2 = await frame(p2, 'solo=carmic');
    const e2 = await liveEditor(p2, 120);
    ok(!!e2, 'a new browser: the editor opens and saves on the first load');
    order.push('the editor saved');
    const panes = await world2.evaluate(() => window.__carmicPanes || []);
    ok(panes.length === 2 && panes[1] === 'carmic-editor-' + kept.id, `the World made its own Carmic object and dropped it for the server's (${panes.join(' then ')})`);
    ok(order.join(', ') === "naming the session started, the server's canvas arrived, the editor saved", 'the order was the one that broke it: ' + order.join(', '));
    endRename();
    await p2.waitForTimeout(4000); // the dropped object's start-up finishes now
    const after = e2 ? await e2.evaluate(() => CarmicEditor.save().then(() => 'saved', (x) => String(x.message))).catch((x) => String(x.message).split('\n')[0]) : 'no editor';
    ok(after === 'saved', "after the dropped object's start-up finishes, the editor still saves: " + after);
    ok(order.includes('naming the session finished'), 'the held call was let through before that save');
    const end = e2 ? await e2.evaluate(() => ({ error: CarmicEditor.state().error, status: document.getElementById('status').textContent })) : {};
    ok(end.error === '' && !/lease|owner workspace/i.test(end.status || ''), 'the editor shows no lease message: ' + JSON.stringify(end));
    ok((await world2.evaluate(() => [...document.querySelectorAll('[id^="carmic-editor-"]')].map((n) => n.id))).join() === 'carmic-editor-' + kept.id, 'one editor pane is left, the kept object\'s');
    ok(p2.frames().filter((x) => x.url().includes('static/carmic/index.html')).length === 1 && new URL(e2.url()).searchParams.get('session_id'), 'one editor frame, never reloaded');
    ok(sessionsMade === 1, `one workspace session was made for the conversation (${sessionsMade})`);
    ok(errs.length === errsBefore, 'no page errors in the new browser' + (errs.length > errsBefore ? ': ' + errs.slice(errsBefore, errsBefore + 5).join(' | ') : ''));
    await p2.screenshot({ path: SHOTS + '/carmic-editor-first-load.png' });
  } finally { await ctx2.close(); }

  await p.screenshot({ path: SHOTS + '/carmic-editor-end.png' });
  for (const line of other) console.log('     (not counted) ' + line);
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 5).join(' | ') : ''));
  ok(bad.length === 0, 'no failed calls' + (bad.length ? ': ' + [...new Set(bad)].slice(0, 8).join(' | ') : ''));
} finally {
  await b.close();
}
console.log(failed ? `\n${failed} check(s) FAILED` : '\nall checks passed');
process.exit(failed ? 1 : 0);
