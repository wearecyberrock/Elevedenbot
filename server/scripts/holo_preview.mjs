#!/usr/bin/env node
// Render a hologram spec from several angles, so it can be compared with reference photos (assimilis-holo-lab skill).
//
//   node server/scripts/holo_preview.mjs <spec.json | built-in name> [out-dir] [--views=front,side,rear,3/4,top] [--true-colour]
//
// Serves server/static with stub /api answers, opens the canvas in headless Chromium (Playwright), shows the spec as
// a Holo 3D object, saves one PNG per view and prints JSON: the measured size, the reference check and any page errors.
// Needs Playwright with Chromium (NODE_PATH=$(npm root -g) if it is installed globally).
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { console.error('Playwright is not installed (try NODE_PATH=$(npm root -g)).'); process.exit(2); }
const here = path.dirname(fileURLToPath(import.meta.url));
const STATIC = path.resolve(here, '..', 'static');

const args = process.argv.slice(2);
const flags = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => { const [k, v] = a.slice(2).split('='); return [k, v ?? true]; }));
const [what, outDir = 'holo-preview'] = args.filter((a) => !a.startsWith('--'));
if (!what) { console.error('usage: holo_preview.mjs <spec.json | human | armor | batsignal | sportscar> [out-dir] [--views=front,side,rear,3/4,top] [--true-colour]'); process.exit(2); }
const spec = fs.existsSync(what) ? JSON.parse(fs.readFileSync(what, 'utf8')) : { model: what };
const views = String(flags.views || 'front,side,rear,3/4').split(',').filter(Boolean);
fs.mkdirSync(outDir, { recursive: true });

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  if (p.startsWith('/api/')) { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(req.method === 'POST' ? '{"ok":true}' : '{}'); }
  const rel = p === '/' || p === '/world' ? 'notes.html' : decodeURIComponent(p.replace(/^\/static\//, '/').replace(/^\//, ''));
  const fp = path.resolve(STATIC, rel);
  if (!fp.startsWith(STATIC) || !fs.existsSync(fp) || !fs.statSync(fp).isFile()) { res.writeHead(404); return res.end('404'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
  fs.createReadStream(fp).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
page.on('console', (m) => { if (m.type() === 'error' && !/EventSource|404|Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)); });
const result = { spec: fs.existsSync(what) ? what : spec.model, shots: [], errors };
try {
  await page.goto(`${base}/world`, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.AssimilisWorld && window.AssimilisHoloObjects, null, { timeout: 30000 });
  const id = await page.evaluate(([s, tc]) => {
    const o = window.AssimilisHoloObjects.showHologram(s, {});
    o.spin = false; o.labels = true; o.trueColor = !!tc;
    window.AssimilisWorld.toggleMaximize(o.id);
    return o.id;
  }, [spec, !!(flags['true-colour'] || flags['true-color'])]);
  await page.waitForFunction((i) => { const e = document.querySelector(`#dom-${i} .h3-msg`); return e && e.hidden; }, id, { timeout: 90000 });
  await page.waitForTimeout(1500);
  for (const v of views) {
    await page.evaluate(([i, view]) => window.AssimilisHoloObjects.act(i, 'view', view), [id, v]);
    await page.waitForTimeout(1800);
    const file = path.join(outDir, `holo-${v.replace('/', '-')}.png`);
    await page.locator(`#dom-${id} .h3-stage`).screenshot({ path: file });
    result.shots.push(file);
  }
  Object.assign(result, await page.evaluate((i) => {
    const rt = window.AssimilisHoloObjects._test.rt(i) || {};
    return { measured: rt.measured || null, reference: (rt.spec && rt.spec.reference) || null, check: (document.querySelector(`#dom-${i} .h3-ref`) || {}).textContent || '' };
  }, id));
} catch (e) {
  errors.push(String(e.message || e));
} finally {
  await browser.close();
  server.close();
}
console.log(JSON.stringify(result, null, 1));
process.exit(errors.length ? 1 : 0);
