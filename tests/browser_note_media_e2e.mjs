// A note takes pictures, videos and sounds (owner, 2026-11-21: "the note object can't handle images, video, audio
// being pasted"). Run against a started Assimilis server:
//   BASE=http://127.0.0.1:8790 node tests/browser_note_media_e2e.mjs <dir with wide.png clip.mp4 tone.mp3> [screenshot dir]
// Checks: a pasted picture, a dropped video and a dropped sound land in the note at the caret, are kept in the vault
// (not as raw data in the note), fit the page, play (the video seeks), and are still there after a reload.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = (process.env.BASE || 'http://127.0.0.1:8790').replace(/\/$/, '');
const MEDIA = process.argv[2] || '/tmp';
const SHOTS = process.argv[3] || '/tmp';
let failed = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) failed += 1; };
const b64 = (f) => fs.readFileSync(MEDIA + '/' + f).toString('base64');
const browser = await chromium.launch();
try {
  const page = await (await browser.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE + '/world', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);
  const id = await page.evaluate(() => { const o = window.AssimilisWorld.spawnObject('note'); window.AssimilisWorld.toggleMaximize(o.id); return o.id; });
  await page.waitForTimeout(800);
  const ed = `#body-${id} .note-editor`;
  await page.click(ed);
  await page.keyboard.type('Darnell video analysis');
  await page.keyboard.press('Enter');
  // Paste a picture the way a browser does after a screenshot: a ClipboardEvent with an image file.
  await page.evaluate(async ([sel, data]) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], 'image.png', { type: 'image/png' }));
    document.querySelector(sel).dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, [ed, b64('wide.png')]);
  await page.waitForSelector(`${ed} img.note-media`, { timeout: 15000 });
  const drop = async (file, type) => page.evaluate(async ([sel, data, name, t]) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], name, { type: t }));
    const el = document.querySelector(sel); const r = el.getBoundingClientRect();
    el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.left + 20, clientY: r.bottom - 10 }));
  }, [ed, b64(file), file, type]);
  await drop('clip.mp4', 'video/mp4');
  await page.waitForSelector(`${ed} video.note-media`, { timeout: 15000 });
  await drop('tone.mp3', 'audio/mpeg');
  await page.waitForSelector(`${ed} audio.note-media`, { timeout: 15000 });
  await page.waitForTimeout(1000);
  const fit = await page.evaluate((sel) => {
    const ed = document.querySelector(sel); const er = ed.getBoundingClientRect();
    return [...ed.querySelectorAll('.note-media')].every((m) => m.getBoundingClientRect().right <= er.right + 1);
  }, ed);
  check(fit, 'a 2400 px picture, a video and a sound all fit the page');
  const html = await page.$eval(ed, (e) => e.innerHTML);
  check(!/src="data:/.test(html) && (html.match(/api\/world\/vault\/file\?path=attachments%2FPasted%20/g) || []).length === 3, 'kept in the vault\'s attachments, not as raw data in the note');
  check(await page.$eval(`${ed} img.note-media`, (i) => i.complete && i.naturalWidth === 2400), 'the picture shows');
  const vid = await page.$eval(`${ed} video.note-media`, (v) => new Promise((res) => {
    const done = () => res([v.readyState, Math.round(v.duration)]);
    if (v.readyState >= 1) return done();
    v.addEventListener('loadedmetadata', done, { once: true }); setTimeout(done, 8000);
  }));
  check(vid[0] >= 1 && vid[1] === 2, 'the video loads (2 s): ' + vid.join(','));
  const ranged = await page.evaluate(async (src) => { const r = await fetch(src, { headers: { Range: 'bytes=100-199' } }); return [r.status, (await r.arrayBuffer()).byteLength, r.headers.get('Content-Range')]; },
    await page.$eval(`${ed} video.note-media`, (v) => v.src));
  check(ranged[0] === 206 && ranged[1] === 100, 'video is served in ranges (seeking works): ' + ranged.join(' '));
  const aud = await page.$eval(`${ed} audio.note-media`, (a) => new Promise((res) => { if (a.readyState >= 1) return res(a.readyState); a.addEventListener('loadedmetadata', () => res(a.readyState), { once: true }); setTimeout(() => res(a.readyState), 8000); }));
  check(aud >= 1, 'the sound loads');
  await page.screenshot({ path: SHOTS + '/note-media.png' });
  const bad = await page.evaluate(async () => { const r = await fetch('api/world/vault/attach?name=x.svg'.replace(/^/, location.pathname.replace(/world.*$/, '')), { method: 'POST', body: '<svg/>' }); return r.status; });
  check(bad === 400 || bad === 403, 'an SVG (it can carry script) is refused: ' + bad);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);
  await page.evaluate((i) => window.AssimilisWorld.toggleMaximize(i), id);
  await page.waitForTimeout(800);
  check(await page.$$eval(`${ed} .note-media`, (m) => m.length) === 3, 'still there after a reload');
  check(!errors.length, 'no page errors: ' + errors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
