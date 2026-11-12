'use strict';
/**
 * Angel dashboard server.
 *   node angel/server.js          standalone on http://localhost:3000/angel (local only; same address as inside Eden)
 *   mount(app)                    inside Eden at /angel (admin login required; Eden's access middleware runs first)
 * Standalone, it listens on 127.0.0.1, rejects other Host/Origin values (so a web page you visit
 * cannot quietly drive the board) and requires an X-Angel header on writes. Mounted, Eden's login and
 * CSRF header protect it, and the X-Angel header is still required.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const lib = require('./lib');
const runnerLib = require('./runner');

const HTML = path.join(__dirname, 'public', 'index.html');
const NETWORK_HTML = path.join(__dirname, 'public', 'network.html');
let repoCache = { at: 0, data: null };
let runner = null;
const getRunner = () => (runner ||= runnerLib.create());
let syncTimer = null;
function startCloudSync() { if (syncTimer || process.env.ANGEL_CLOUD_SYNC === '0') return; const go = () => require('./cloudsync').sync().catch(() => {}); go(); syncTimer = setInterval(go, 60000); syncTimer.unref(); }

function git(args, cwd) {
  return new Promise((resolve) => execFile('git', args, { cwd, timeout: 4000, windowsHide: true }, (err, out) => resolve(err ? null : String(out).trim())));
}
async function repoInfo() {
  if (Date.now() - repoCache.at < 4000) return repoCache.data;
  const root = await git(['rev-parse', '--show-toplevel'], __dirname);
  let data = null;
  if (root) {
    const [branch, status, log, remote] = await Promise.all([
      git(['rev-parse', '--abbrev-ref', 'HEAD'], root), git(['status', '--porcelain'], root),
      git(['log', '-8', '--pretty=format:%h|%an|%ar|%s'], root), git(['remote', 'get-url', 'origin'], root)]);
    data = { root: path.basename(root), branch, changed: status ? status.split('\n').length : 0,
      remote: remote ? remote.replace(/\/\/[^@/]*@/, '//') : null, // never show credentials in a remote URL
      commits: (log || '').split('\n').filter(Boolean).map((l) => { const [hash, author, when, ...s] = l.split('|'); return { hash, author, when, subject: s.join('|') }; }) };
  }
  repoCache = { at: Date.now(), data };
  return data;
}

// Operations that control the auto-launch runner (never the board itself).
function runnerOp(op, args) {
  const r = getRunner();
  if (op === 'runner.toggle') return r.setEnabled(String(args.id || ''), !!args.enabled);
  if (op === 'runner.stopAll') { r.stopAll(); return r.status(); }
  throw new Error('Unknown runner action.');
}

// One request handler for both modes. `local` = standalone (enforce Host/Origin checks ourselves).
// `snapshot` (inside Eden) returns Eden's live state for the network map; standalone it is absent and the map says so.
function makeHandler({ local, port, snapshot = null }) {
  const hostOk = (h) => { const m = String(h || '').match(/^(127\.0\.0\.1|localhost|\[::1\]):(\d+)$/); return !!m && Number(m[2]) === port(); };
  return async (req, res) => {
    const send = (code, body, type = 'application/json') => { res.writeHead(code, { 'content-type': type + '; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'" }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
    if (local) {
      if (!hostOk(req.headers.host)) return send(403, { error: 'Local access only.' });
      const origin = req.headers.origin;
      if (origin && !hostOk(origin.replace(/^https?:\/\//, ''))) return send(403, { error: 'Cross-site request refused.' });
    }
    try {
      const raw = new URL(req.originalUrl || req.url, 'http://127.0.0.1').pathname;
      const p = raw.replace(/^\/api\/angel(?=\/|$)/, '/api').replace(/^\/angel(?=\/|$)/, '') || '/'; // same routes whether standalone or mounted
      if (req.method === 'GET' && p === '/') return send(200, fs.readFileSync(HTML, 'utf8'), 'text/html');
      if (req.method === 'GET' && p === '/api/board') return send(200, { board: lib.view(), repo: await repoInfo(), runners: getRunner().status() });
      if (req.method === 'GET' && p === '/network') return send(200, fs.readFileSync(NETWORK_HTML, 'utf8'), 'text/html');
      if (req.method === 'GET' && p === '/api/network') {
        let eden = null, snapshotError = null;
        if (snapshot) { try { eden = await snapshot(); } catch (e) { snapshotError = String(e.message || e).slice(0, 200); } }
        return send(200, { ...require('./network').buildNetwork({ board: lib.view(), runners: getRunner().status(), repo: await repoInfo(), eden }), snapshotError });
      }
      if (req.method === 'POST' && p === '/api/op') {
        if (req.headers['x-angel'] !== '1') return send(403, { error: 'Missing X-Angel header.' });
        if (!String(req.headers['content-type'] || '').startsWith('application/json')) return send(415, { error: 'Send JSON.' });
        let body = req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body) && Object.keys(req.body).length ? req.body : null;
        if (!body) {
          let size = 0; const chunks = [];
          for await (const c of req) { size += c.length; if (size > 32768) return send(413, { error: 'Request too large.' }); chunks.push(c); }
          try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return send(400, { error: 'Bad JSON.' }); }
        }
        const op = String(body.op || '');
        if (op.startsWith('runner.')) return send(200, { ok: true, result: runnerOp(op, body.args || {}) });
        const by = body.by ? String(body.by) : 'you';
        const result = lib.apply(op, body.args || {}, by);
        if ((op === 'approve' || op === 'reject') && body.args && body.args.task) {
          try {
            const hp = require(require('path').join(__dirname, '..', '..', 'ElevEden Platform', 'gemini-whatsapp-bot-clean', 'modules', 'platform', 'hermesProposals'));
            const linked = hp.get(body.args.task);
            if (linked && linked.status === 'pending') {
              if (op === 'approve') await hp.approve(linked.id, { by, note: body.args.text || '' });
              else hp.reject(linked.id, { by, note: body.args.text || 'Sent back from Angel Proposals.' });
            }
          } catch { /* board op succeeded */ }
        }
        return send(200, { ok: true, result });
      }
      send(404, { error: 'Not found.' });
    } catch (e) { send(400, { error: e.message }); }
  };
}

// Open the dashboard in its own app-style window (no tabs or address bar) using Edge or Chrome; fall back to the default browser.
function openAppWindow(url) {
  const { spawn } = require('child_process');
  const candidates = process.platform === 'win32' ? [
    path.join(process.env['ProgramFiles(x86)'] || '', 'Microsoft/Edge/Application/msedge.exe'), path.join(process.env.ProgramFiles || '', 'Microsoft/Edge/Application/msedge.exe'),
    path.join(process.env.ProgramFiles || '', 'Google/Chrome/Application/chrome.exe'), path.join(process.env.LOCALAPPDATA || '', 'Google/Chrome/Application/chrome.exe')] : [];
  const exe = candidates.find((p) => p && fs.existsSync(p));
  try {
    if (exe) spawn(exe, ['--app=' + url, '--window-size=1280,860'], { detached: true, stdio: 'ignore' }).unref();
    else if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
  } catch { /* the address is printed in the console either way */ }
}

function start({ port = Number(process.env.ANGEL_PORT ?? 3000) } = {}) {
  let actualPort = port;
  const server = http.createServer(makeHandler({ local: true, port: () => actualPort }));
  server.listen(port, '127.0.0.1', () => {
    actualPort = server.address().port;
    const url = 'http://localhost:' + actualPort + '/angel';
    if (require.main === module || process.env.ANGEL_ANNOUNCE) console.log('Angel dashboard: ' + url + '   (board: ' + lib.boardFile() + ')');
    if (process.env.ANGEL_OPEN === '1') openAppWindow(url);
    if (require.main === module && process.env.ANGEL_RUNNER !== '0') getRunner().start();
    if (require.main === module) startCloudSync();
  });
  return server;
}

// Mount inside Eden (call AFTER Eden's access middleware so only logged-in admins reach it).
function mount(app, options = {}) {
  const h = makeHandler({ local: false, port: () => 0, snapshot: typeof options.snapshot === 'function' ? options.snapshot : null });
  app.use(['/angel', '/api/angel'], (req, res) => { h(req, res); });
  startCloudSync();
  if (process.env.ANGEL_RUNNER === '1') getRunner().start(); // auto-launch only when you turn it on for Eden too
  return { runner: getRunner() };
}

// Is something (Eden) already answering on the port? Then Angel lives inside it at /angel, so just open that.
function probe(port) {
  return new Promise((resolve) => { const r = http.get({ host: '127.0.0.1', port, path: '/login', timeout: 1500 }, (res) => { res.resume(); resolve(true); }); r.on('error', () => resolve(false)); r.on('timeout', () => { r.destroy(); resolve(false); }); });
}
async function main() {
  const port = Number(process.env.ANGEL_PORT ?? 3000);
  if (await probe(port)) {
    const url = 'http://localhost:' + port + '/angel';
    console.log('Eden is already running on port ' + port + '. Angel is inside it: ' + url + '  (sign in as an administrator)');
    if (process.env.ANGEL_OPEN === '1') openAppWindow(url);
    return;
  }
  start({ port });
}

if (require.main === module) main();
module.exports = { start, mount };
