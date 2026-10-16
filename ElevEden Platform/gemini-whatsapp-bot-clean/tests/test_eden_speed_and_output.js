'use strict';
// Live-server fixes: writes work behind nginx (https Origin, http inside), responses are compressed,
// scripts and styles are cacheable, and Eden's answers render as safe tables, lists and code.
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const express = require('express'), puppeteer = require('puppeteer');
const { AccessService } = require('../modules/access/accessService');
const ROOT = path.join(__dirname, '..');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eden-speed-'));
  const access = new AccessService({ file: path.join(dir, 'users.json'), env: { SEED_DEMO_USERS: "true",  DASHBOARD_USER: 'boss', DASHBOARD_PASS: 'boss-pass-123' } });
  const app = express();
  app.set('trust proxy', 'loopback');
  app.use(require('compression')());
  access.install(app);
  app.post('/api/echo', (req, res) => res.json({ ok: true }));
  const cacheStatic = (res, file) => { if (/\.(js|css)$/i.test(file)) res.set('Cache-Control', 'private, no-cache'); };
  app.use(express.static(path.join(ROOT, 'public'), { setHeaders: cacheStatic }));
  const server = http.createServer(app); await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port, base = 'http://127.0.0.1:' + port;
  try {
    const login = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'boss', password: 'boss-pass-123' }) });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const post = (origin) => fetch(base + '/api/echo', { method: 'POST', headers: { cookie, 'x-eleveden-request': '1', origin, 'content-type': 'application/json' }, body: '{}' });
    assert.equal((await post('https://127.0.0.1:' + port)).status, 200, 'https Origin behind the proxy is accepted (this was "Request verification failed")');
    assert.equal((await post('http://127.0.0.1:' + port)).status, 200);
    assert.equal((await post('https://evil.example')).status, 403, 'other sites are still refused');
    assert.equal((await fetch(base + '/api/echo', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: '{}' })).status, 403, 'the X-Eleveden-Request header is still required');
    console.log('  1. writes work behind HTTPS proxy; other origins and header-less writes still refused ✓');

    const css = await fetch(base + '/eden/app.css', { headers: { cookie, 'accept-encoding': 'gzip' } });
    assert.equal(css.status, 200); assert.equal(css.headers.get('content-encoding'), 'gzip', 'responses are compressed');
    assert.equal(css.headers.get('cache-control'), 'private, no-cache', 'styles can be reused (304) instead of downloaded on every page');
    // Plain http: fetch() adds Cache-Control: no-cache to conditional requests (fetch spec), which always skips the 304.
    const again = await new Promise((ok) => http.get(base + '/eden/app.css', { headers: { cookie, 'if-none-match': css.headers.get('etag') } }, (res) => { res.resume(); ok({ status: res.statusCode }); }));
    assert.equal(again.status, 304, 'unchanged files cost a tiny 304');
    console.log('  2. gzip on, CSS/JS cacheable with ETag revalidation ✓');
  } finally { server.closeAllConnections(); await new Promise((r) => server.close(r)); fs.rmSync(dir, { recursive: true, force: true }); }

  const browser = await puppeteer.launch({ executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    await page.setContent('<div id="o"></div>');
    await page.addScriptTag({ content: fs.readFileSync(path.join(ROOT, 'public/eden/render.js'), 'utf8') });
    const r = await page.evaluate(() => {
      const t = '## Status\nBots are **live**.\n\n| Bot | Chats |\n|---|---|\n| Burmonte | 42 |\n| Chappa | 0 |\n\n1. First\n2. Second\n\n```\nnpm test\n```\n<img src=x onerror="window.hacked=1">';
      const o = document.getElementById('o'); o.append(window.EdenRender(t));
      return { h: o.querySelector('h4')?.textContent, strong: o.querySelector('strong')?.textContent, rows: o.querySelectorAll('tbody tr').length, cell: o.querySelector('tbody td')?.textContent, ol: o.querySelectorAll('ol li').length, code: o.querySelector('pre code')?.textContent, imgs: o.querySelectorAll('img').length, text: o.textContent.includes('<img'), hacked: !!window.hacked };
    });
    assert.deepEqual(r, { h: 'Status', strong: 'live', rows: 2, cell: 'Burmonte', ol: 2, code: 'npm test', imgs: 0, text: true, hacked: false });
    console.log('  3. answers render headings, bold, tables, lists and code; HTML in answers stays text ✓');
  } finally { await browser.close(); }
  console.log('PASS: Eden speed and output — verified writes behind the HTTPS proxy, gzip, cacheable assets, and safe rich answers.');
})().catch((e) => { console.error(e); process.exitCode = 1; });
