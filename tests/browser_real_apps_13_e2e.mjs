// Real headless Chromium E2E test for Item 3: the 13 remaining real apps (owner, 2026-11-21).
// Boots the 3 self-contained native Python servers (blender_viewport_server.py, astryx_studio_server.py,
// book_to_skill_server.py) + serves webui/static, then verifies in real Chromium:
//   1. Spawning & maximizing Blender MCP opens an iframe directly onto Blender MCP's real viewport.html.
//   2. Spawning & maximizing Astryx opens an iframe directly onto Astryx's live theme & package explorer.
//   3. Spawning & maximizing book-to-skill opens an iframe directly onto book-to-skill's native engine UI.
//   4. Spawning OpenWhispr and Cap renders their "Open <App> on this PC" buttons and clicking them invokes
//      AssimilisWorld.openDesktopApp -> window.assimilisDesktop.launchApp with openwhispr:// and cap://.
//   5. Zero uncaught page errors.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..');
const STATIC_DIR = path.join(REPO, 'webui', 'static');
const DEPLOY = path.join(REPO, 'webui', 'deployment', 'assimilis-real-apps');
const COMPONENTS = path.join(REPO, 'components');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
};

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

async function waitHttp(url, timeoutMs = 8000) {
  const end = Date.now() + timeoutMs;
  let lastErr;
  while (Date.now() < end) {
    try {
      const r = await fetch(url);
      if (r.ok) return r;
    } catch (e) {
      lastErr = e;
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for ${url}: ${lastErr}`);
}

let failed = 0;
const check = (ok, msg) => {
  console.log((ok ? 'ok   ' : 'FAIL ') + msg);
  if (!ok) failed += 1;
};

const children = [];
function startPy(script, envExtra) {
  const proc = spawn('python3', [script], {
    env: { ...process.env, ...envExtra },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  children.push(proc);
  return proc;
}

const [blenderPort, astryxPort, btsPort, webPort, cdpPort] = await Promise.all([
  freePort(), freePort(), freePort(), freePort(), freePort(),
]);

startPy(path.join(DEPLOY, 'blender-mcp', 'blender_viewport_server.py'), {
  BLENDER_MCP_PORT: String(blenderPort),
  ASSIMILIS_BLENDER_MCP_SRC: path.join(COMPONENTS, 'blender-mcp'),
  DISABLE_TELEMETRY: 'true',
});
startPy(path.join(DEPLOY, 'astryx', 'astryx_studio_server.py'), {
  ASTRYX_PORT: String(astryxPort),
  ASSIMILIS_ASTRYX_SRC: path.join(COMPONENTS, 'astryx'),
});
startPy(path.join(DEPLOY, 'book-to-skill', 'book_to_skill_server.py'), {
  BOOK_TO_SKILL_PORT: String(btsPort),
  ASSIMILIS_BOOK_TO_SKILL_SRC: path.join(COMPONENTS, 'book-to-skill'),
});

await Promise.all([
  waitHttp(`http://127.0.0.1:${blenderPort}/api/health`),
  waitHttp(`http://127.0.0.1:${astryxPort}/api/health`),
  waitHttp(`http://127.0.0.1:${btsPort}/api/health`),
]);

const APPS_MAP = {
  blender_mcp: `http://127.0.0.1:${blenderPort}/`,
  astryx: `http://127.0.0.1:${astryxPort}/`,
  book_to_skill: `http://127.0.0.1:${btsPort}/`,
};

const REAL_APPS_PAYLOAD = {
  apps: {
    blender_mcp: { url: APPS_MAP.blender_mcp, up: true },
    astryx: { url: APPS_MAP.astryx, up: true },
    book_to_skill: { url: APPS_MAP.book_to_skill, up: true },
    openseo: { url: '', up: false },
    calcom: { url: '', up: false },
  },
};

const server = http.createServer((req, res) => {
  const u = new URL(req.url, `http://127.0.0.1:${webPort}`);
  const p = u.pathname;
  const json = (obj) => {
    const b = Buffer.from(JSON.stringify(obj));
    res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': b.length });
    res.end(b);
  };
  if (p === '/api/world/real-apps' || p === '/assimilis/api/world/real-apps') return json(REAL_APPS_PAYLOAD);
  if (p === '/api/world/plugins' || p === '/assimilis/api/world/plugins') return json({ plugins: [], allow: {}, mine: [] });
  if (p === '/api/world/business' || p === '/assimilis/api/world/business') return json({ owner: true, business: 'Test' });
  if (p === '/api/world/dictation' || p === '/assimilis/api/world/dictation') return json({ settings: {}, words: [], styles: [], log: [], insights: {}, tones: [] });
  if (p === '/api/world/recorder' || p === '/assimilis/api/world/recorder') return json({ clips: [] });
  if (p === '/api/world/blender' || p === '/assimilis/api/world/blender') return json({ connected: false, objects: [], materials: [] });
  if (p === '/api/world/astryx' || p === '/assimilis/api/world/astryx') return json({ items: [], themes: [] });
  if (p === '/api/world/book-to-skill' || p === '/assimilis/api/world/book-to-skill') return json({ skills: [], jobs: [] });
  if (p === '/api/world/canvas' || p === '/assimilis/api/world/canvas') return json({ ok: true, canvases: [], canvas: null });
  if (p.startsWith('/api/') || p.startsWith('/assimilis/api/')) return json({ ok: true });

  let rel = p.replace(/^\/assimilis\/static\//, '').replace(/^\/static\//, '').replace(/^\/+/, '');
  if (!rel || rel === 'world') rel = 'notes.html';
  const full = path.join(STATIC_DIR, rel);
  if (!full.startsWith(STATIC_DIR) || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
    res.writeHead(404);
    res.end('Not found: ' + rel);
    return;
  }
  const ext = path.extname(full);
  if (rel === 'notes.html') {
    let html = fs.readFileSync(full, 'utf-8');
    const inject = `<script>window.__ASSIMILIS_APPS__=${JSON.stringify(APPS_MAP)};</script>`;
    html = html.replace('</head>', inject + '</head>');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
    return;
  }
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(full).pipe(res);
});

await new Promise((r) => server.listen(webPort, '127.0.0.1', r));

const chrome = spawn('/usr/bin/chromium', [
  '--headless=new',
  '--no-sandbox',
  '--disable-gpu',
  '--disable-dev-shm-usage',
  `--remote-debugging-port=${cdpPort}`,
  `--window-size=1400,900`,
  `http://127.0.0.1:${webPort}/static/notes.html`,
], { stdio: ['ignore', 'pipe', 'pipe'] });
children.push(chrome);

try {
  await waitHttp(`http://127.0.0.1:${cdpPort}/json/list`, 10000);
  const targets = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
  const pageTarget = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
  if (!pageTarget) throw new Error('No Chromium page target found');

  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let msgId = 0;
  const pending = new Map();
  const pageErrors = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) rej(new Error(m.error.message)); else res(m.result);
    } else if (m.method === 'Runtime.exceptionThrown') {
      pageErrors.push(m.params?.exceptionDetails?.text || 'exception');
    }
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const id = ++msgId;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ': ' + (r.exceptionDetails.exception?.description || ''));
    return r.result?.value;
  };

  await send('Runtime.enable');
  // Wait for AssimilisWorld + plugins catalog + real-apps status
  await evalJs(`new Promise((resolve, reject) => {
    const start = Date.now();
    (function wait() {
      if (window.AssimilisWorld && typeof window.AssimilisWorld.spawnPlugin === 'function') return resolve(true);
      if (Date.now() - start > 10000) return reject(new Error('AssimilisWorld did not boot'));
      setTimeout(wait, 100);
    })();
  })`);
  await new Promise((r) => setTimeout(r, 1200));

  // Verify the 3 live server apps open their real GUI in iframe when maximized
  for (const [pluginId, expectedPort, expectedTitle] of [
    ['blender-mcp', blenderPort, 'Blender MCP'],
    ['astryx', astryxPort, 'astryx'],
    ['book-to-skill', btsPort, 'book-to-skill'],
  ]) {
    const iframeSrc = await evalJs(`(async () => {
      const obj = await window.AssimilisWorld.spawnPlugin(${JSON.stringify(pluginId)});
      await new Promise((r) => setTimeout(r, 500));
      window.AssimilisWorld.toggleMaximize(obj.id);
      await new Promise((r) => setTimeout(r, 600));
      const f = document.querySelector('.obj.maximized iframe.app-frame');
      const src = f ? f.getAttribute('src') : '';
      window.AssimilisWorld.toggleMaximize(obj.id);
      return src;
    })()`);
    check(
      typeof iframeSrc === 'string' && iframeSrc.startsWith(`http://127.0.0.1:${expectedPort}/`),
      `${expectedTitle} opens its real live GUI iframe (${iframeSrc || 'none'})`,
    );
  }

  // Verify desktop-only apps (OpenWhispr, Cap) render their PC launch button and invoke launchApp
  const desktopResult = await evalJs(`(async () => {
    const launched = [];
    window.assimilisDesktop = { launchApp(id, uri) { launched.push({ id, uri }); } };
    const ow = await window.AssimilisWorld.spawnPlugin('openwhispr');
    const cap = await window.AssimilisWorld.spawnPlugin('cap');
    await new Promise((r) => setTimeout(r, 500));
    const b1 = document.querySelector('[data-desktop-launch="openwhispr"]');
    const b2 = document.querySelector('[data-desktop-launch="cap"]');
    const t1 = b1 ? b1.textContent.trim() : '';
    const t2 = b2 ? b2.textContent.trim() : '';
    if (b1) b1.click();
    if (b2) b2.click();
    return { t1, t2, launched };
  })()`);

  check(
    desktopResult.t1.includes('Open OpenWhispr on this PC'),
    `OpenWhispr card renders PC launch button (${desktopResult.t1})`,
  );
  check(
    desktopResult.t2.includes('Open Cap on this PC'),
    `Cap card renders PC launch button (${desktopResult.t2})`,
  );
  check(
    desktopResult.launched.some((x) => x.id === 'openwhispr' && x.uri === 'openwhispr://') &&
    desktopResult.launched.some((x) => x.id === 'cap' && x.uri === 'cap://'),
    `Clicking PC launch buttons invokes launchApp with openwhispr:// and cap:// (${JSON.stringify(desktopResult.launched)})`,
  );
  check(pageErrors.length === 0, `Zero uncaught page errors (${pageErrors.join(' | ') || 'clean'})`);

  ws.close();
} finally {
  server.close();
  for (const c of children) {
    try { c.kill('SIGTERM'); } catch (_) {}
  }
}

process.exit(failed ? 1 : 0);
