'use strict';
// Eden Apps: the page and API list ElevEden's apps (Yden Restore first), only signed-in users can see them,
// and the download is the exact file in the repo - fixed in the registry, never picked by the request.
const assert = require('assert/strict');
const express = require('express');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { AccessService } = require('../modules/access/accessService');
const registry = require('../modules/apps/registry');

(async () => {
  const root = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'eden-apps-'));
  const access = new AccessService({ file: path.join(root, 'users.json'), env: {} });
  const actors = {
    admin: { username: 'operator', role: 'admin', instances: [], enabled: true },
    full: { username: 'full-client', role: 'owner', instances: ['*'], enabled: true },
    staff: { username: 'staff-a', role: 'staff', instances: ['alpha'], enabled: true },
  };
  // Test-only authentication seam: production uses AccessService.actor, never this header.
  access.actor = (req) => actors[req.headers['x-test-actor']] || null;
  const app = express();
  app.use(access.middleware());
  registry.mount(app);
  app.use(express.static(path.join(__dirname, '..', 'public')));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const get = (url, actor) => fetch(base + url, { redirect: 'manual', headers: actor ? { 'x-test-actor': actor } : {} });

  const exe = path.resolve(__dirname, '..', '..', '..', 'Yden Restore', 'Yden Restore.exe');
  const haveExe = fs.existsSync(exe);
  let browser;
  try {
    // 1. Signed-out visitors get the login page, not the apps or the file.
    assert.equal((await get('/api/apps')).status, 401);
    assert.equal((await get('/api/apps/yden-restore/download')).status, 401);
    const page = await get('/apps');
    assert.equal(page.status, 302);
    assert.match(page.headers.get('location'), /^\/login/);
    console.log('  1. PASS: signed-out visitors are sent to login');

    // 2. Every signed-in role sees Yden Restore with who made it, install and build steps.
    for (const role of Object.keys(actors)) {
      const r = await get('/api/apps', role);
      assert.equal(r.status, 200, role + ' can list Eden Apps');
      const yden = (await r.json()).apps.find((a) => a.id === 'yden-restore');
      assert.ok(yden, role + ' sees Yden Restore');
      assert.equal(yden.name, 'Yden Restore');
      assert.match(yden.madeBy, /wearecyberrock/);
      assert.match(yden.basedOn, /Yuhden Restorer/);
      assert.ok(yden.install.length >= 4 && yden.install.some((s) => /SmartScreen/.test(s)), 'install steps cover first launch');
      assert.ok(yden.build.steps.some((s) => s.command.includes('build.ps1')));
      assert.ok(yden.build.steps.some((s) => s.command.includes('--selftest')));
      assert.equal(JSON.stringify(yden).includes(path.resolve(__dirname, '..', '..', '..')), false, 'no server path in the API');
      if (haveExe) {
        const bytes = fs.readFileSync(exe);
        assert.equal(yden.download.size, bytes.length);
        assert.equal(yden.download.sha256, crypto.createHash('sha256').update(bytes).digest('hex'));
        assert.equal(yden.download.url, '/api/apps/yden-restore/download');
      } else assert.equal(yden.download, null, 'a missing file is reported, not faked');
    }
    console.log('  2. PASS: admin, full client and staff all see Yden Restore with maker, install and build steps');

    // 3. The download is the exact repo file; nothing in the URL can pick another file.
    if (haveExe) {
      const r = await get('/api/apps/yden-restore/download', 'staff');
      assert.equal(r.status, 200);
      assert.match(r.headers.get('content-disposition'), /attachment; filename="Yden Restore\.exe"/);
      const body = Buffer.from(await r.arrayBuffer());
      assert.equal(crypto.createHash('sha256').update(body).digest('hex'), crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex'));
      console.log('  3. PASS: download matches the committed Yden Restore.exe byte for byte');
    } else console.log('  3. SKIPPED: Yden Restore.exe is not in this checkout');
    for (const id of ['nope', '..%2F..%2Findex.js', '%2E%2E', 'yden-restore%2F..']) {
      assert.equal((await get('/api/apps/' + id + '/download', 'admin')).status, 404, id + ' is not a download');
    }
    console.log('  4. PASS: unknown and path-like app ids are 404');

    // 4. The hub has the Eden Apps tile and the shell names the page.
    const hub = fs.readFileSync(path.join(__dirname, '..', 'modules', 'access', 'public', 'hub.html'), 'utf8');
    assert.match(hub, /id: 'apps', name: 'Eden Apps', href: '\/apps'/);
    assert.match(fs.readFileSync(path.join(__dirname, '..', 'public', 'eden', 'workspace.js'), 'utf8'), /'Eden Apps'/);
    assert.equal(/innerHTML/.test(fs.readFileSync(path.join(__dirname, '..', 'modules', 'apps', 'public', 'apps.html'), 'utf8')), false, 'the page builds text nodes only');
    console.log('  5. PASS: hub tile and shell title are in place');

    // 5. The page renders Yden Restore's details in a real browser.
    const CHROME = process.env.PUPPETEER_EXECUTABLE_PATH || ['/usr/bin/chromium', '/usr/bin/google-chrome', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].find((p) => fs.existsSync(p));
    if (!CHROME) console.log('  6. SKIPPED: no Chrome found for the page check');
    else {
      const puppeteer = require('puppeteer');
      browser = await puppeteer.launch({ headless: true, executablePath: CHROME, args: ['--no-sandbox'] });
      const tab = await browser.newPage();
      const errors = [];
      tab.on('pageerror', (e) => errors.push(e.message));
      await tab.setExtraHTTPHeaders({ 'x-test-actor': 'staff' });
      await tab.goto(base + '/apps#yden-restore', { waitUntil: 'domcontentloaded' });
      await tab.waitForSelector('#detail:not([hidden]) h2', { timeout: 15000 });
      const seen = await tab.evaluate(() => ({
        title: document.querySelector('#detail h2').textContent,
        tiles: [...document.querySelectorAll('#list .tile h3')].map((h) => h.textContent),
        text: document.getElementById('detail').textContent,
        href: document.getElementById('download') && document.getElementById('download').getAttribute('href'),
      }));
      assert.equal(seen.title, 'Yden Restore');
      assert.deepEqual(seen.tiles, ['Yden Restore']);
      for (const words of ['Made by', 'wearecyberrock', 'How to install', 'Build from source', 'build.ps1', 'Uninstall']) assert.ok(seen.text.includes(words), 'page shows ' + words);
      if (haveExe) assert.equal(seen.href, '/api/apps/yden-restore/download');
      assert.deepEqual(errors, []);
      console.log('  6. PASS: the Eden Apps page shows Yden Restore, its maker, install and build steps');
    }
    console.log('PASS: Eden Apps');
  } finally {
    if (browser) await browser.close();
    server.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
