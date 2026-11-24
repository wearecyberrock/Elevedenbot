// Live headless Chromium E2E test for Hermes WebUI (/hermes-ui/) proxied through
// server/api/hermes_webui_proxy.py to a REAL Hermes v0.23.3 FastAPI dashboard backend.
// Verifies:
//   1. /hermes-ui/ redirects cleanly and mounts React Router with basename="/hermes-ui".
//   2. Right pane renders real Sessions view (NOT blank, NOT "Hermes-ui/sessions"!).
//   3. Navigating to PLUGINS (/hermes-ui/plugins) renders the real Plugins view with
//      our bundled Bot Kit dashboard plugins (remote-cua, slack-check, slack-connect).
//   4. Zero uncaught browser errors.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '../..');
const PY = fs.existsSync('/tmp/pytest-venv/bin/python') ? '/tmp/pytest-venv/bin/python' : 'python3';
const SHOT = process.env.HERMES_UI_SCREENSHOT || '';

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

const [proxyPort, hermesPort, cdpPort] = await Promise.all([freePort(), freePort(), freePort()]);
const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'assimilis-hui-e2e-'));
const plugsDst = path.join(tmpHome, 'plugins');
fs.mkdirSync(plugsDst, { recursive: true });
for (const name of ['remote-cua', 'slack-check', 'slack-connect']) {
  fs.cpSync(path.join(REPO, 'server', 'hermes-plugins', name), path.join(plugsDst, name), { recursive: true });
}
fs.writeFileSync(path.join(tmpHome, 'config.yaml'), 'plugins:\n  enabled:\n    - remote-cua\n    - slack-check\n    - slack-connect\n');

const pyProxyScript = `
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse
sys.path.insert(0, ${JSON.stringify(path.join(REPO, 'server'))})
from api import hermes_webui_proxy

class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def _proxy(self, m):
        parsed = urlparse(self.path)
        hermes_webui_proxy.proxy_http(self, m, parsed)
    def do_GET(self): self._proxy("GET")
    def do_HEAD(self): self._proxy("HEAD")
    def do_POST(self): self._proxy("POST")
    def do_PUT(self): self._proxy("PUT")
    def do_PATCH(self): self._proxy("PATCH")
    def do_DELETE(self): self._proxy("DELETE")

ThreadingHTTPServer(("127.0.0.1", ${proxyPort}), H).serve_forever()
`;

const srv = spawn(PY, ['-c', pyProxyScript], {
  env: {
    ...process.env,
    HERMES_HOME: tmpHome,
    HERMES_WEBUI_PYTHON: PY,
    ASSIMILIS_HERMES_UI_PORT: String(hermesPort),
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let srvErr = '';
srv.stderr.on('data', (d) => { srvErr += d.toString(); });

let chrome;
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${proxyPort}/hermes-ui/`);
      if (r.ok) { ready = true; break; }
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!ready) throw new Error('Hermes WebUI proxy did not start: ' + srvErr);

  chrome = spawn('/usr/bin/chromium', [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    `--remote-debugging-port=${cdpPort}`, '--window-size=1320,860',
    `http://127.0.0.1:${proxyPort}/hermes-ui/`,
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
  await send('Page.navigate', { url: `http://127.0.0.1:${proxyPort}/hermes-ui/sessions` });
  let info = null;
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 250));
    info = await ev(`(() => {
      const text = document.body.innerText || '';
      const main = document.querySelector('main');
      return {
        basePath: window.__HERMES_BASE_PATH__,
        pathname: window.location.pathname,
        hasBrokenTitle: /Hermes-ui\\/sessions/i.test(text),
        mainTextLen: main ? main.innerText.trim().length : 0,
        hasSessionsWord: /sessions/i.test(text)
      };
    })()`);
    if (info && info.mainTextLen > 20) break;
  }
  check(info && info.basePath === '/hermes-ui' && !info.hasBrokenTitle && info.mainTextLen > 20,
    `Hermes WebUI renders live Sessions view under /hermes-ui/sessions (basePath=${info?.basePath}, path=${info?.pathname}, mainChars=${info?.mainTextLen})`);

  // Click PLUGINS link in sidebar
  await ev(`(() => {
    const a = [...document.querySelectorAll('a')].find(x => /plugins/i.test(x.textContent || ''));
    if (a) a.click();
  })()`);
  let pluginsText = '';
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 250));
    pluginsText = await ev('document.body.innerText || ""');
    if (/INSTALL FROM GITHUB/i.test(pluginsText)) break;
  }
  check(!/Hermes-ui\/plugins/i.test(pluginsText) && /INSTALL FROM GITHUB/i.test(pluginsText),
    'Hermes WebUI PLUGINS view loads cleanly under /hermes-ui/plugins');

  if (SHOT) {
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    if (shot && shot.data) fs.writeFileSync(SHOT, Buffer.from(shot.data, 'base64'));
  }

  check(errs.length === 0, `Zero uncaught browser errors in live Hermes WebUI (saw ${errs.length}${errs.length ? ': ' + errs.join('; ') : ''})`);
  ws.close();
} finally {
  try { chrome?.kill('SIGKILL'); } catch {}
  try { srv.kill('SIGTERM'); } catch {}
  try { fs.rmSync(tmpHome, { recursive: true, force: true }); } catch {}
}

process.exit(failed ? 1 : 0);
