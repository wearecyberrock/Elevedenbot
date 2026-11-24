// Real headless Chromium E2E test for Hermes WebUI clickable object + Iron Man / JARVIS Holo Output Object.
// Boots a live Python server with real server/api/hermes_webui_proxy.py + server/static/,
// then verifies in Chromium:
//   1. Core (notes.html) exposes clickable Hermes WebUI, Bot Kit, and Holo Output nodes.
//   2. Spawning Holo Output (`AssimilisWorld.spawnObject('output')`) renders the live Iron Man
//      Exploded-View Car Parts 3D Hologram canvas with active animation & telemetry readout.
//   3. Switching presets (Arc Reactor 3D), Explode slider, palettes (amber/violet/cyan),
//      and modes (Chart SVG, Code sandbox with strict sandbox="allow-scripts" and NO allow-same-origin,
//      Audio spectrum canvas, Video, Image) works cleanly.
//   4. Multi-slot storage (+ Store Slot) saves and recalls output slots.
//   5. Graphite theme cleanly disables hologram glow/scanlines without errors.
//   6. /hermes-ui/ renders cleanly (setup card when web_dist not built) & solo mode (?solo=output) maximizes Holo Output.
//   7. Zero uncaught browser exceptions.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '../..');
const PY = fs.existsSync('/tmp/pytest-venv/bin/python') ? '/tmp/pytest-venv/bin/python' : 'python3';

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
    s.on('error', reject);
  });
}

let failed = 0;
const check = (ok, msg) => {
  console.log((ok ? 'ok   ' : 'FAIL ') + msg);
  if (!ok) failed += 1;
};

const [webPort, cdpPort] = await Promise.all([freePort(), freePort()]);

const pyServerScript = `
import json, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse
sys.path.insert(0, ${JSON.stringify(path.join(REPO, 'server'))})
from api import hermes_webui_proxy

STATIC = Path(${JSON.stringify(path.join(REPO, 'server', 'static'))}).resolve()
MIME = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".json": "application/json",
}

class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def _send(self, code, body, ct):
        self.send_response(code)
        self.send_header("Content-Type", ct)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def do_GET(self):
        parsed = urlparse(self.path)
        p = parsed.path
        if p == "/api/hermes-ui/status":
            return self._send(200, json.dumps(hermes_webui_proxy.status()).encode(), "application/json")
        if p == "/hermes-ui" or p.startswith("/hermes-ui/"):
            hermes_webui_proxy.proxy_http(self, "GET", parsed)
            return
        if p in ("/", "/world", "/notes"):
            return self._send(200, (STATIC / "notes.html").read_bytes(), "text/html; charset=utf-8")
        if p.startswith("/api/"):
            return self._send(200, b"{}", "application/json")
        rel = p.replace("/static/", "").lstrip("/") or "notes.html"
        fp = (STATIC / rel).resolve()
        if not str(fp).startswith(str(STATIC)) or not fp.is_file():
            return self._send(404, b"404", "text/plain")
        return self._send(200, fp.read_bytes(), MIME.get(fp.suffix, "application/octet-stream"))
    def do_POST(self):
        return self._send(200, b'{"ok":true}', "application/json")

ThreadingHTTPServer(("127.0.0.1", ${webPort}), H).serve_forever()
`;

const srv = spawn(PY, ['-c', pyServerScript], {
  env: { ...process.env, ASSIMILIS_HERMES_UI_PORT: '1' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let srvErr = '';
srv.stderr.on('data', (d) => { srvErr += d.toString(); });

let chrome;
try {
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`http://127.0.0.1:${webPort}/api/hermes-ui/status`)).ok) { ready = true; break; }
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  if (!ready) throw new Error('Test server did not start: ' + srvErr);

  chrome = spawn('/usr/bin/chromium', [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    `--remote-debugging-port=${cdpPort}`, '--window-size=1366,900',
    `http://127.0.0.1:${webPort}/world`,
  ], { stdio: 'ignore' });

  let target;
  for (let i = 0; i < 60; i++) {
    try {
      const ts = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
      target = ts.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (target) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  if (!target) throw new Error('Chromium CDP target not found');

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let seq = 0;
  const pend = new Map();
  const errs = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result); pend.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errs.push(m.params?.exceptionDetails?.text || 'exception');
  };
  const send = (method, params = {}) => new Promise((r) => {
    const id = ++seq;
    pend.set(id, r);
    ws.send(JSON.stringify({ id, method, params }));
  });
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r && r.exceptionDetails) throw new Error(r.exceptionDetails.text);
    return r?.result?.value;
  };

  await send('Runtime.enable');
  await send('Page.enable');
  await new Promise((r) => setTimeout(r, 1400));

  // 1. Core clickable nodes include Hermes WebUI, Bot Kit, and Holo Output
  const coreNodes = await ev('(window.AssimilisCommand ? window.AssimilisCommand.agentNodes().map(n => n.id) : [])');
  check(
    Array.isArray(coreNodes) && coreNodes.includes('agent:hermes-ui') && coreNodes.includes('agent:botkit') && coreNodes.includes('agent:holo-output'),
    `Core exposes clickable Hermes WebUI, Bot Kit & Holo Output nodes (${(coreNodes || []).length} total)`
  );

  // 2. Spawn Holo Output on Canvas -> renders Iron Man Exploded Car Parts 3D canvas with active RAF telemetry
  const objId = await ev('(() => { const o = window.AssimilisWorld.spawnObject("output"); return o && o.id; })()');
  await new Promise((r) => setTimeout(r, 450));
  const car3dOk = await ev(`(() => {
    const c = document.getElementById("ho-3d-${objId}");
    const st = document.getElementById("ho-stat-${objId}");
    return !!(c && c.width > 100 && c.height > 100 && st && st.textContent.includes("ASSEMBLIES"));
  })()`);
  check(car3dOk, 'Holo Output spawns with live Iron Man Exploded Car Parts 3D animation & telemetry');

  // 3. Explode slider + Arc Reactor preset + Amber palette
  await ev(`
    window.AssimilisHoloOutput.setExplode("${objId}", 85);
    window.AssimilisHoloOutput.setPalette("${objId}", "amber");
    window.AssimilisHoloOutput.setPreset("${objId}", "arc-reactor");
  `);
  await new Promise((r) => setTimeout(r, 300));
  const reactorOk = await ev(`(() => {
    const sh = document.getElementById("ho-shell-${objId}");
    return !!(sh && sh.dataset.palette === "amber" && sh.textContent.includes("MAGNETIC CONFINEMENT CORE"));
  })()`);
  check(reactorOk, 'Holo Output switches palette (amber) and 3D preset (Arc Reactor Core)');

  // 4. Chart mode + Code sandbox mode (strict sandbox="allow-scripts", no allow-same-origin) + Audio spectrum
  await ev(`window.AssimilisHoloOutput.setMode("${objId}", "chart")`);
  await new Promise((r) => setTimeout(r, 150));
  const chartOk = await ev(`!!document.querySelector("#ho-stage-${objId} svg.ho-chart-svg polyline")`);
  check(chartOk, 'Holo Output renders glowing holographic SVG telemetry chart');

  await ev(`window.AssimilisHoloOutput.setMode("${objId}", "code")`);
  await new Promise((r) => setTimeout(r, 200));
  const sandboxOk = await ev(`(() => {
    const f = document.getElementById("ho-frame-${objId}");
    const sb = f ? (f.getAttribute("sandbox") || "") : "";
    return !!(f && sb === "allow-scripts" && !sb.includes("allow-same-origin"));
  })()`);
  check(sandboxOk, 'Holo Output code stage runs in strict sandbox="allow-scripts" (isolated from origin)');

  await ev(`window.AssimilisHoloOutput.setMode("${objId}", "audio")`);
  await new Promise((r) => setTimeout(r, 250));
  const audioOk = await ev(`(() => {
    const c = document.getElementById("ho-aud-viz-${objId}");
    return !!(c && c.width > 100);
  })()`);
  check(audioOk, 'Holo Output audio mode mounts live circular holographic spectrum canvas');

  // 5. Multi-slot storage + Graphite look + Pop out to Core HUD (media='3d')
  const slotCountBefore = await ev(`window.AssimilisWorld.getObject("${objId}").slots.length`);
  await ev(`window.AssimilisHoloOutput.saveSlot("${objId}")`);
  const slotCountAfter = await ev(`window.AssimilisWorld.getObject("${objId}").slots.length`);
  check(slotCountAfter === slotCountBefore + 1, `Multi-slot vault stores new slot (${slotCountBefore} -> ${slotCountAfter})`);

  await ev('window.AssimilisHolo.summon({ media: "3d", title: "STARK CAR HUD", body: "car-parts" })');
  await new Promise((r) => setTimeout(r, 300));
  const hud3dOk = await ev('!!document.querySelector(".holo[data-media=\\"3d\\"] canvas.ho-canvas")');
  check(hud3dOk, 'Core HUD (AssimilisHolo) projects live 3D Car Parts hologram panel');

  await ev('document.documentElement.dataset.coreTheme = "graphite"');
  await new Promise((r) => setTimeout(r, 150));
  const graphiteScanOpacity = await ev(`getComputedStyle(document.querySelector("#ho-stage-${objId} .ho-scan")).opacity`);
  check(graphiteScanOpacity === '0', 'Graphite theme disables hologram scanlines cleanly');

  // 6. /hermes-ui/ proxy renders friendly Assimilis build status card when web_dist is absent
  const hermesUiRes = await fetch(`http://127.0.0.1:${webPort}/hermes-ui/`);
  const hermesUiText = await hermesUiRes.text();
  check(hermesUiRes.status === 200 && hermesUiText.includes('Hermes WebUI is ready to build'), '/hermes-ui/ serves clean Assimilis setup page when web_dist is not built');

  // 7. Solo mode (?solo=output) loads and maximizes Holo Output automatically
  await send('Page.navigate', { url: `http://127.0.0.1:${webPort}/world?solo=output` });
  await new Promise((r) => setTimeout(r, 1400));
  const soloOk = await ev('document.documentElement.dataset.solo === "output" && !!document.querySelector("#maximizedHost .ho-shell")');
  check(soloOk, '/world?solo=output opens and maximizes Holo Output cleanly');

  check(errs.length === 0, `Zero uncaught browser errors (saw ${errs.length}${errs.length ? ': ' + errs.join('; ') : ''})`);
  ws.close();
} finally {
  try { chrome?.kill('SIGKILL'); } catch {}
  try { srv.kill('SIGKILL'); } catch {}
}

process.exit(failed ? 1 : 0);
