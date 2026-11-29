// Real headless Chromium E2E for the Holo objects (static/assimilis-holo-objects.js, api/holo_browser.py, api/holo_data.py).
// Boots a small Python server: the real /api/holo/* modules, stubs for the rest of /api. Then in Chromium:
//   1. All six objects are in the registry and spawn on the canvas.
//   2. Live Browser streams a real Chromium tab (JPEG frames) and reads its text.
//   3. Live Data Feed draws the server-health gauge; Holo 3D starts three.js; Sound Lab renders an effect;
//      Mission Control lists the other objects; "arrange" places objects by name.
//   4. An agent hologram (hud panel 'hologram') opens as Holo 3D and passes its reference check.
//   5. No uncaught page errors.
// Run: node server/tests/browser_holo_objects_e2e.mjs   (needs Playwright with Chromium)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { console.log('skip: playwright is not installed'); process.exit(0); }
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER = path.resolve(__dirname, '..');
const port = await new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });

const py = `
import sys, json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs
sys.path.insert(0, ${JSON.stringify(SERVER)})
from api import holo_browser, holo_data
STATIC = Path(${JSON.stringify(path.join(SERVER, 'static'))}).resolve()
MIME = {".html": "text/html; charset=utf-8", ".js": "application/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json"}
PAGE = b"<!doctype html><title>Holo Page</title><body><h1>Hello from a real tab</h1></body>"
class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(self, *a): pass
    def _send(self, code, body, ct):
        self.send_response(code); self.send_header("Content-Type", ct); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        u = urlparse(self.path); p = u.path
        if p in ("/", "/world"): return self._send(200, (STATIC / "notes.html").read_bytes(), MIME[".html"])
        if p == "/testpage": return self._send(200, PAGE, "text/html")
        if p == "/api/holo/browser/frame":
            q = parse_qs(u.query); return holo_browser.send_frame(self, q.get("id", [""])[0], int(q.get("since", ["0"])[0]))
        if p == "/api/system/health": return self._send(200, b'{"cpu": {"percent": 37.5}}', "application/json")
        if p.startswith("/api/"): return self._send(200, b"{}", "application/json")
        fp = (STATIC / (p.replace("/static/", "").lstrip("/") or "notes.html")).resolve()
        if not str(fp).startswith(str(STATIC)) or not fp.is_file(): return self._send(404, b"404", "text/plain")
        return self._send(200, fp.read_bytes(), MIME.get(fp.suffix, "application/octet-stream"))
    def do_POST(self):
        p = urlparse(self.path).path
        n = int(self.headers.get("Content-Length") or 0); body = json.loads(self.rfile.read(n) or b"{}")
        if p == "/api/holo/browser": out, code = holo_browser.handle(body); return self._send(code, json.dumps(out).encode(), "application/json")
        if p == "/api/holo/data": out, code = holo_data.handle(body); return self._send(code, json.dumps(out).encode(), "application/json")
        return self._send(200, b'{"ok":true}', "application/json")
try:
    ThreadingHTTPServer(("127.0.0.1", ${port}), H).serve_forever()
finally:
    holo_browser.HUB.stop()
`;
const srv = spawn('python3', ['-c', py], { stdio: ['ignore', 'ignore', 'pipe'] });
let failed = 0;
const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) failed += 1; };
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  await new Promise((r) => setTimeout(r, 1500));
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:${port}/world`, { waitUntil: 'load', timeout: 60000 });
  await page.waitForTimeout(4000);
  const types = await page.evaluate(() => window.AssimilisHoloObjects.menu().map((m) => m.type));
  check(JSON.stringify(types) === JSON.stringify(['browser', 'datafeed', 'holo3d', 'soundlab', 'stream', 'mission']), 'registry has all six Holo objects');
  const show = async (type, extra, wait) => {
    const id = await page.evaluate(([t, x]) => window.AssimilisWorld.spawnObject(t, 100, 100, x).id, [type, extra]);
    await page.evaluate((i) => window.AssimilisWorld.toggleMaximize(i), id);
    await page.waitForTimeout(wait);
    return id;
  };
  const b = await show('browser', { url: `http://127.0.0.1:${port}/testpage` }, 7000);
  const img = await page.evaluate((id) => { const i = document.querySelector(`#dom-${id} .hb-screen`); return [i.naturalWidth, i.naturalHeight]; }, b);
  check(img[0] > 600 && img[1] > 400, `Live Browser streams the real tab (${img.join('x')})`);
  const text = await page.evaluate(async (id) => (await (await fetch('/api/holo/browser', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'read', id }) })).json()).text, b);
  check(/Hello from a real tab/.test(text || ''), 'Live Browser reads the page text');
  await page.evaluate((i) => window.AssimilisWorld.toggleMaximize(i), b);
  const d = await show('datafeed', {}, 3000);
  check(/Updated/.test(await page.evaluate((id) => document.querySelector(`#dom-${id} .hdf-status`).textContent, d)), 'Live Data Feed reads the health feed');
  await page.evaluate((i) => window.AssimilisWorld.toggleMaximize(i), d);
  const h = await show('holo3d', {}, 5000);
  check(await page.evaluate((id) => !!document.querySelector(`#dom-${id} .h3-stage canvas`) && document.querySelector(`#dom-${id} .h3-msg`).hidden, h), 'Holo 3D starts three.js');
  await page.evaluate((i) => window.AssimilisWorld.toggleMaximize(i), h);
  // An agent's hologram (holo_model -> hud panel 'hologram') opens on the canvas and passes its reference check.
  const ah = await page.evaluate(() => { const o = window.AssimilisHolo.summon({ media: 'hologram', title: 'Coupe', body: JSON.stringify({ model: 'sportscar', title: 'Coupe', labels: [] }) }); return o && o.id; });
  check(!!ah, 'a hologram panel opens a Holo 3D object');
  await page.waitForFunction((i) => { const e = document.querySelector(`#dom-${i} .h3-ref`); return e && /REF/.test(e.textContent); }, ah, { timeout: 90000 }).catch(() => {});
  check(/REF ✓/.test(await page.evaluate((i) => document.querySelector(`#dom-${i} .h3-ref`).textContent, ah)), 'the coupé matches its reference dimensions (REF ✓)');
  const s = await show('soundlab', { mode: 'effects' }, 1500);
  await page.evaluate((id) => window.AssimilisHoloObjects.act(id, 'make'), s);
  await page.waitForTimeout(2500);
  check((await page.evaluate((id) => document.querySelector(`#dom-${id} .sl-audio`).src, s)).startsWith('blob:'), 'Sound Lab renders an effect');
  await page.evaluate((i) => window.AssimilisWorld.toggleMaximize(i), s);
  const m = await show('mission', {}, 2000);
  check(await page.evaluate((id) => document.querySelectorAll(`#dom-${id} .mc-obj`).length, m) === 5, 'Mission Control lists the other objects');
  await page.evaluate((i) => window.AssimilisWorld.toggleMaximize(i), m);
  const r = await page.evaluate(() => window.AssimilisHoloObjects.arrange('live browser left, sound lab top-right, nothing here bottom'));
  check(r.done.length === 2 && r.missed.length === 1, 'arrange places named objects and reports the rest');
  const before = await page.evaluate(() => { const o = window.AssimilisWorld.getState().objects.find((x) => x.type === 'holo3d'); return [o.x, o.y, o.w]; });
  await page.fill('#cmdInput', 'arrange holo 3d bottom-left, mission control right');
  await page.press('#cmdInput', 'Enter');
  await page.waitForTimeout(800);
  const after = await page.evaluate(() => { const o = window.AssimilisWorld.getState().objects.find((x) => x.type === 'holo3d'); return [o.x, o.y, o.w]; });
  check(JSON.stringify(before) !== JSON.stringify(after) && (await page.inputValue('#cmdInput')) === '', 'typing "arrange …" in the command bar moves objects (no AI call)');
  check(errors.length === 0, 'no uncaught page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
} finally {
  await browser.close();
  srv.kill();
}
process.exit(failed ? 1 : 0);
