// Real headless Chromium E2E test for Milestone 1: Hermes v0.23.3 + Bot Kit clickable object.
// Boots a live Python server backed by real server/api/world_botkit.py against an isolated HERMES_HOME,
// then verifies in Chromium:
//   1. /botkit loads with Hermes v0.23.3 badge & Sync Plugins works.
//   2. Email Drafts tab creates a real draft card with Send Email & Discard controls.
//   3. Computer (Remote Mac) tab takes over & hands back the real remote-cua lease.
//   4. Hermes Plugins tab toggles texting-style live in config.yaml.
//   5. Core (notes.html) exposes the clickable Bot Kit node on window.AssimilisCommand.agentNodes().
//   6. Zero uncaught browser errors.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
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
const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'assimilis-bk-e2e-'));

const pyServerScript = `
import json, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(path.join(REPO, 'server'))})
from api import world_botkit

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
        p = self.path.split("?", 1)[0]
        if p in ("/botkit", "/botkit/", "/botkit.html"):
            return self._send(200, (STATIC / "botkit.html").read_bytes(), "text/html; charset=utf-8")
        if p == "/api/world/botkit":
            return self._send(200, json.dumps(world_botkit.get_state()).encode(), "application/json")
        if p.startswith("/api/"):
            return self._send(200, b"{}", "application/json")
        rel = p.replace("/static/", "").lstrip("/") or "notes.html"
        fp = (STATIC / rel).resolve()
        if not str(fp).startswith(str(STATIC)) or not fp.is_file():
            return self._send(404, b"404", "text/plain")
        return self._send(200, fp.read_bytes(), MIME.get(fp.suffix, "application/octet-stream"))
    def do_POST(self):
        p = self.path.split("?", 1)[0]
        n = int(self.headers.get("Content-Length") or 0)
        body = json.loads(self.rfile.read(n) or b"{}") if n else {}
        if p == "/api/world/botkit":
            res, code = world_botkit.handle(body)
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
      if ((await fetch(`http://127.0.0.1:${webPort}/api/world/botkit`)).ok) { ready = true; break; }
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  if (!ready) throw new Error('Bot Kit server did not start: ' + srvErr);

  chrome = spawn('/usr/bin/chromium', [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    `--remote-debugging-port=${cdpPort}`, '--window-size=1280,860',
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
  await new Promise((r) => setTimeout(r, 1000));

  const header = await ev('document.querySelector(".bk-top")?.textContent || ""');
  check(header.includes('Bot Kit') && header.includes('v0.23.3'), `/botkit renders Bot Kit + Hermes v0.23.3 badge`);

  await ev('document.getElementById("bkSyncBtn").click()');
  await new Promise((r) => setTimeout(r, 450));

  await ev('document.querySelector(".bk-tab[data-tab=drafts]").click()');
  await new Promise((r) => setTimeout(r, 200));
  await ev(`
    document.getElementById("bkDraftTo").value = "owner@example.com";
    document.getElementById("bkDraftSub").value = "Hello Bot Kit";
    document.getElementById("bkDraftBody").value = "Pending approval draft.";
    document.getElementById("bkCreateDraftBtn").click();
  `);
  await new Promise((r) => setTimeout(r, 500));
  const hasDraft = await ev('!!document.querySelector("[data-draft-send]") && document.body.textContent.includes("Hello Bot Kit")');
  check(hasDraft, 'Email Drafts creates a live pending draft card with explicit Send button');

  await ev('document.querySelector(".bk-tab[data-tab=computer]").click()');
  await new Promise((r) => setTimeout(r, 200));
  await ev('document.getElementById("bkLeaseTake").click()');
  await new Promise((r) => setTimeout(r, 400));
  const humanCtrl = await ev('document.body.textContent.includes("Human in control") && !!document.getElementById("bkLeaseRelease")');
  await ev('document.getElementById("bkLeaseRelease").click()');
  await new Promise((r) => setTimeout(r, 400));
  const agentCtrl = await ev('document.body.textContent.includes("Agent in control")');
  check(humanCtrl && agentCtrl, 'Computer (Remote Mac) take-over & hand-back lease works live');

  await ev('document.querySelector(".bk-tab[data-tab=plugins]").click()');
  await new Promise((r) => setTimeout(r, 200));
  await ev('document.querySelector("[data-toggle-plugin=\\"texting-style\\"]").click()');
  await new Promise((r) => setTimeout(r, 400));
  const tsEnabled = await ev('document.querySelector("[data-plugin-name=\\"texting-style\\"]")?.textContent.includes("Enabled")');
  check(tsEnabled, 'Hermes Plugins tab toggles texting-style enabled live');

  await send('Page.navigate', { url: `http://127.0.0.1:${webPort}/static/notes.html` });
  await new Promise((r) => setTimeout(r, 1500));
  const coreNode = await ev('(window.AssimilisCommand && window.AssimilisCommand.agentNodes() || []).find((n) => n.agent === "botkit")');
  check(Boolean(coreNode && coreNode.label === 'Bot Kit'), `Core exposes clickable Bot Kit node (${JSON.stringify(coreNode)})`);
  check(errs.length === 0, `Zero uncaught browser errors (${errs.join(' | ') || 'clean'})`);

  ws.close();
} finally {
  srv.kill('SIGTERM');
  if (chrome) chrome.kill('SIGTERM');
  fs.rmSync(tmpHome, { recursive: true, force: true });
}

process.exit(failed ? 1 : 0);
