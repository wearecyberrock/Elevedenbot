'use strict';
/**
 * Angel dashboard server. Local only: it listens on 127.0.0.1, rejects other Host/Origin values
 * (so a web page you visit cannot quietly drive the board) and requires an X-Angel header on writes.
 *   node angel/server.js      ->  http://127.0.0.1:4777
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const lib = require('./lib');

const HTML = path.join(__dirname, 'public', 'index.html');
let repoCache = { at: 0, data: null };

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

function start({ port = Number(process.env.ANGEL_PORT ?? 4777) } = {}) {
  let actualPort = port;
  const hostOk = (h) => { const m = String(h || '').match(/^(127\.0\.0\.1|localhost|\[::1\]):(\d+)$/); return !!m && Number(m[2]) === actualPort; };
  const server = http.createServer(async (req, res) => {
    const send = (code, body, type = 'application/json') => { res.writeHead(code, { 'content-type': type + '; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'" }); res.end(typeof body === 'string' ? body : JSON.stringify(body)); };
    if (!hostOk(req.headers.host)) return send(403, { error: 'Local access only.' });
    const origin = req.headers.origin;
    if (origin && !hostOk(origin.replace(/^https?:\/\//, ''))) return send(403, { error: 'Cross-site request refused.' });
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (req.method === 'GET' && url.pathname === '/') return send(200, fs.readFileSync(HTML, 'utf8'), 'text/html');
      if (req.method === 'GET' && url.pathname === '/api/board') return send(200, { board: lib.view(), repo: await repoInfo() });
      if (req.method === 'POST' && url.pathname === '/api/op') {
        if (req.headers['x-angel'] !== '1') return send(403, { error: 'Missing X-Angel header.' });
        if (!String(req.headers['content-type'] || '').startsWith('application/json')) return send(415, { error: 'Send JSON.' });
        let size = 0; const chunks = [];
        for await (const c of req) { size += c.length; if (size > 32768) return send(413, { error: 'Request too large.' }); chunks.push(c); }
        let body; try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return send(400, { error: 'Bad JSON.' }); }
        const result = lib.apply(String(body.op || ''), body.args || {}, body.by ? String(body.by) : 'you');
        return send(200, { ok: true, result });
      }
      send(404, { error: 'Not found.' });
    } catch (e) { send(400, { error: e.message }); }
  });
  server.listen(port, '127.0.0.1', () => {
    actualPort = server.address().port;
    const url = 'http://127.0.0.1:' + actualPort;
    if (require.main === module || process.env.ANGEL_ANNOUNCE) console.log('Angel dashboard: ' + url + '   (board: ' + lib.boardFile() + ')');
    if (process.env.ANGEL_OPEN === '1') openAppWindow(url);
  });
  return server;
}

if (require.main === module) start();
module.exports = { start };
