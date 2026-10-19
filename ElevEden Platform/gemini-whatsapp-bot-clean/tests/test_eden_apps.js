'use strict';
// Eden Apps: the page and API list ElevEden's apps (Betta File Explorer first), only administrators can see them,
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

    // 2. The builds carry the owner's client routing profiles, so only administrators get in.
    for (const role of ['full', 'staff']) {
      assert.equal((await get('/api/apps', role)).status, 403, role + ' cannot list Eden Apps');
      assert.equal((await get('/api/apps/yden-restore/download', role)).status, 403, role + ' cannot download');
      assert.equal((await get('/api/apps/yden-restore/download/cli', role)).status, 403, role + ' cannot download the CLI');
      const p = await get('/apps', role);
      assert.ok(p.status === 302 || p.status === 403, role + ' is turned away from the page');
      if (p.status === 302) assert.equal(p.headers.get('location'), '/hub');
    }
    console.log('  2. PASS: full clients and staff are kept out (administrators only)');

    // 3. Current branding is Betta File Explorer; the legacy app id stays compatible.
    const r = await get('/api/apps', 'admin');
    assert.equal(r.status, 200);
    const yden = (await r.json()).apps.find((a) => a.id === 'yden-restore');
    assert.ok(yden, 'admin sees Betta File Explorer through its legacy id');
    assert.equal(yden.name, 'Betta File Explorer');
    assert.equal(yden.aka, 'Yden Restore');
    assert.match(yden.madeBy, /wearecyberrock/);
    assert.match(yden.basedOn, /Yuhden Restorer/);
    assert.ok(yden.install.length >= 4 && yden.install.some((s) => /SmartScreen/.test(s)), 'install steps cover first launch');
    assert.ok(yden.build.steps.some((s) => s.command.includes('build.ps1')));
    assert.ok(yden.build.steps.some((s) => s.command.includes('--selftest')));
    assert.match(yden.install[0], /Betta File Explorer\.exe/);
    assert.match(yden.install[2], /Betta File Explorer\.exe/);
    assert.match(yden.uninstall, /delete Betta File Explorer\.exe/);
    assert.ok(yden.build.steps.some((s) => s.command === '"Betta File Explorer.exe" --selftest result.log'));
    assert.equal(JSON.stringify(yden).includes(path.resolve(__dirname, '..', '..', '..')), false, 'no server path in the API');
    const files = { app: exe, cli: path.join(path.dirname(exe), 'betta.exe') };
    for (const [key, file] of Object.entries(files)) {
      const listed = yden.downloads.find((d) => d.key === key);
      if (!fs.existsSync(file)) { assert.equal(listed, undefined, key + ': a missing file is reported, not faked'); continue; }
      const bytes = fs.readFileSync(file);
      const filename = key === 'app' ? 'Betta File Explorer.exe' : 'betta.exe';
      assert.equal(listed.name, filename, 'download metadata uses current branding');
      assert.equal(listed.size, bytes.length);
      assert.equal(listed.sha256, crypto.createHash('sha256').update(bytes).digest('hex'));
      const dl = await get(listed.url, 'admin');
      assert.equal(dl.status, 200);
      assert.equal(dl.headers.get('content-disposition'), 'attachment; filename="' + filename + '"');
      assert.equal(crypto.createHash('sha256').update(Buffer.from(await dl.arrayBuffer())).digest('hex'), listed.sha256, key + ' download is byte-identical');
    }
    if (haveExe) assert.equal(yden.download.url, '/api/apps/yden-restore/download');
    else assert.equal(yden.download, null);
    console.log('  3. PASS: admin sees maker, install and build steps; app and betta.exe downloads match the repo files');

    // 4. Nothing in the URL can pick another file.
    for (const id of ['nope', '..%2F..%2Findex.js', '%2E%2E', 'yden-restore%2F..', 'yden-restore/download/..%2F..%2Findex.js', 'yden-restore/download/nope']) {
      const u = id.includes('/download/') ? '/api/apps/' + id : '/api/apps/' + id + '/download';
      assert.equal((await get(u, 'admin')).status, 404, id + ' is not a download');
    }
    console.log('  4. PASS: unknown and path-like app ids are 404');

    // 4. The hub has the Eden Apps tile and the shell names the page.
    const hub = fs.readFileSync(path.join(__dirname, '..', 'modules', 'access', 'public', 'hub.html'), 'utf8');
    assert.match(hub, /id: 'apps', name: 'Eden Apps', href: '\/apps', admin: true/);
    assert.match(fs.readFileSync(path.join(__dirname, '..', 'public', 'eden', 'workspace.js'), 'utf8'), /'Eden Apps'/);
    assert.equal(/innerHTML/.test(fs.readFileSync(path.join(__dirname, '..', 'modules', 'apps', 'public', 'apps.html'), 'utf8')), false, 'the page builds text nodes only');
    console.log('  5. PASS: hub tile and shell title are in place');

    // 5. The legacy deep link renders current-brand details in a real browser.
    const CHROME = process.env.PUPPETEER_EXECUTABLE_PATH || ['/usr/bin/chromium', '/usr/bin/google-chrome', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].find((p) => fs.existsSync(p));
    if (!CHROME) console.log('  6. SKIPPED: no Chrome found for the page check');
    else {
      const puppeteer = require('puppeteer');
      browser = await puppeteer.launch({ headless: true, executablePath: CHROME, args: ['--no-sandbox'] });
      const tab = await browser.newPage();
      const errors = [];
      tab.on('pageerror', (e) => errors.push(e.message));
      await tab.setExtraHTTPHeaders({ 'x-test-actor': 'admin' });
      await tab.goto(base + '/apps#yden-restore', { waitUntil: 'domcontentloaded' });
      await tab.waitForSelector('#detail:not([hidden]) h2', { timeout: 15000 });
      const seen = await tab.evaluate(() => ({
        pageTitle: document.title,
        title: document.querySelector('#detail h2').textContent,
        tiles: [...document.querySelectorAll('#list .tile h3')].map((h) => h.textContent),
        text: document.getElementById('detail').textContent,
        href: document.getElementById('download') && document.getElementById('download').getAttribute('href'),
        buttons: [...document.querySelectorAll('[data-download]')].map((a) => a.dataset.download),
        filename: document.getElementById('download')?.getAttribute('download'),
        formerName: [...document.querySelectorAll('.facts dt')].find((n) => n.textContent === 'Formerly')?.nextElementSibling?.textContent,
      }));
      assert.equal(seen.pageTitle, 'Betta File Explorer · Eden Apps · ElevEden');
      assert.equal(seen.title, 'Betta File Explorer');
      assert.deepEqual(seen.tiles, ['Betta File Explorer']);
      assert.equal(seen.formerName, 'Yden Restore');
      for (const words of ['Made by', 'wearecyberrock', 'How to install', 'Build from source', 'build.ps1', 'Uninstall']) assert.ok(seen.text.includes(words), 'page shows ' + words);
      if (haveExe) { assert.equal(seen.href, '/api/apps/yden-restore/download'); assert.deepEqual(seen.buttons, ['app', 'cli']); assert.equal(seen.filename, 'Betta File Explorer.exe'); }
      assert.deepEqual(errors, []);
      console.log('  6. PASS: current Betta File Explorer title, former name, install steps and download; legacy deep link retained');
    }
    console.log('PASS: Eden Apps');
  } finally {
    if (browser) await browser.close();
    server.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
