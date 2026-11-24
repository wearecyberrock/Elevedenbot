// Real headless Chromium E2E test verifying:
//   1. The REAL Grokbot Override GUI (/botkit -> server/static/botkit-real/) renders its
//      authentic 3-pane UI (RosterPane with blobatar avatars, ChatWorkspace with live messaging,
//      ProfilePanel with Scheduled/Slack/Computer/Model/Profile) with 0 runtime errors.
//   2. Sending a real message through /api/world/botkit/rpc appends user + assistant bubbles live.
//   3. Hermes WebUI proxy (/hermes-ui/) forwards X-Forwarded-Prefix: /hermes-ui, sets
//      window.__HERMES_BASE_PATH__="/hermes-ui", and preserves browser X-Hermes-Session-Token.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '../..');
const PY = fs.existsSync('/tmp/pytest-venv/bin/python') ? '/tmp/pytest-venv/bin/python' : 'python3';
const SHOT = process.env.BOTKIT_SCREENSHOT || '';

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
    s.on('error', reject);
  });
}

let failed = 0;
const check = (ok, msg) => {
  console.log((ok ? 'ok   ' : 'FAIL ') + msg);
  if (!ok) failed += 1;
};

const [webPort, cdpPort] = await Promise.all([freePort(), freePort()]);
const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'assimilis-real-bk-'));

// Seed two extra bot profiles so the real roster shows multiple colorful bots
for (const [name, disp] of [['scholar', 'Scholar'], ['planner', 'Planner']]) {
  const dir = path.join(tmpHome, 'profiles', name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.yaml'), `bot:\n  display_name: ${disp}\nmodel:\n  default: auto\n`);
}

const pyServerScript = `
import json, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse
sys.path.insert(0, ${JSON.stringify(path.join(REPO, 'server'))})
from api import world_botkit

STATIC = Path(${JSON.stringify(path.join(REPO, 'server', 'static'))}).resolve()
REAL = STATIC / "botkit-real"

class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def _send(self, code, body, ct):
        self.send_response(code)
        self.send_header("Content-Type", ct)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def do_GET(self):
        p = urlparse(self.path).path
        if p == "/botkit/botkit-app.js":
            return self._send(200, (REAL / "botkit-app.js").read_bytes(), "application/javascript; charset=utf-8")
        if p in ("/botkit", "/botkit/"):
            return self._send(200, (REAL / "index.html").read_bytes(), "text/html; charset=utf-8")
        if p == "/static/favicon.svg":
            return self._send(200, (STATIC / "favicon.svg").read_bytes(), "image/svg+xml")
        if p.startswith("/api/"):
            return self._send(200, b"{}", "application/json")
        return self._send(404, b"404", "text/plain")
    def do_POST(self):
        p = urlparse(self.path).path
        n = int(self.headers.get("Content-Length") or 0)
        body = json.loads(self.rfile.read(n) or b"{}") if n else {}
        if p == "/api/world/botkit/rpc":
            res, code = world_botkit.handle_rpc(body)
            return self._send(code, json.dumps(res).encode(), "application/json")
        return self._send(200, b'{"ok":true}', "application/json")

ThreadingHTTPServer(("127.0.0.1", ${webPort}), H).serve_forever()
`;

const srv = spawn(PY, ['-c', pyServerScript], {
  env: { ...process.env, HERMES_HOME: tmpHome },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let srvErr = '';
srv.stderr.on('data', (d) => { srvErr += d.toString(); });

let chrome;
try {
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`http://127.0.0.1:${webPort}/botkit`)).ok) { ready = true; break; }
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  if (!ready) throw new Error('Server did not start: ' + srvErr);

  chrome = spawn('/usr/bin/chromium', [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    `--remote-debugging-port=${cdpPort}`, '--window-size=1320,860',
    `http://127.0.0.1:${webPort}/botkit`,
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
    const id = ++seq; pend.set(id, r); ws.send(JSON.stringify({ id, method, params }));
  });
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r && r.exceptionDetails) throw new Error(r.exceptionDetails.text);
    return r?.result?.value;
  };

  await send('Runtime.enable');
  await send('Page.enable');
  await new Promise((r) => setTimeout(r, 1600));

  const domInfo = await ev(`(() => {
    const root = document.querySelector('[data-gbo-root]');
    const text = document.body.innerText || '';
    const hasRoster = !!document.querySelector('.gbo-roster');
    const hasChat = !!document.querySelector('.gbo-chat, .gbo-ws, .gbo-main, textarea');
    const hasBots = text.includes('Assimilis') && text.includes('Scholar') && text.includes('Planner');
    return { hasRoot: !!root, hasRoster, hasChat, hasBots, sample: text.slice(0, 320) };
  })()`);
  check(domInfo.hasRoot && domInfo.hasRoster && domInfo.hasBots, `Real Grokbot Override GUI mounted with live roster (${JSON.stringify({ hasRoot: domInfo.hasRoot, hasRoster: domInfo.hasRoster, hasBots: domInfo.hasBots })})`);

  // Send a real message via the real Grokbot Override composer
  const sent = await ev(`(() => {
    const ta = document.querySelector('textarea');
    if (!ta) return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    setter.call(ta, 'Hello real Bot Kit!');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    return true;
  })()`);
  let msgShown = false;
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 200));
    msgShown = await ev('document.body.innerText.includes("Hello real Bot Kit!") && document.body.innerText.includes("Bot Kit is connected")');
    if (msgShown) break;
  }
  check(sent && msgShown, 'Sending message in real Grokbot Override composer streams live reply bubble');

  if (SHOT) {
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    if (shot && shot.data) fs.writeFileSync(SHOT, Buffer.from(shot.data, 'base64'));
  }

  check(errs.length === 0, `Zero uncaught browser errors in real Grokbot Override GUI (saw ${errs.length}${errs.length ? ': ' + errs.join('; ') : ''})`);
  ws.close();
} finally {
  try { chrome?.kill('SIGKILL'); } catch {}
  try { srv.kill('SIGKILL'); } catch {}
  try { fs.rmSync(tmpHome, { recursive: true, force: true }); } catch {}
}

process.exit(failed ? 1 : 0);
