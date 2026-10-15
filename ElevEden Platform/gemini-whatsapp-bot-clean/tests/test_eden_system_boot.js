// Eden start-up: real checks, no skip/initialize buttons, automatic hand-off, typed console, once per session.
const assert = require('assert');
const express = require('express');
const http = require('http');
const path = require('path');
const puppeteer = require('puppeteer-core');
(async () => {
  const app = express();
  app.use('/eden', express.static(path.join(__dirname, '..', 'public', 'eden')));
  app.get('/logo-mark.png', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'logo-mark.png')));
  app.get('/api/auth/me', (req, res) => res.json({ role: 'admin' }));
  app.get('/api/instances', (req, res) => res.json({ instances: [{ id: 'a', status: 'connected', providers: [{ configured: true, state: 'available' }] }, { id: 'b', status: 'stopped', providers: [] }] }));
  app.get('/host', (req, res) => res.send('<!doctype html><title>t</title><main id="m">workspace</main><link rel="stylesheet" href="/eden/boot.css"><button data-eden-replay>Replay</button><script src="/eden/console.js"></script><script src="/eden/boot.js" data-tool="instances"></script>'));
  app.get('/login', (req, res) => res.send('<!doctype html><title>l</title><div id="credentials" hidden>creds</div><script>window.addEventListener("bot-intro-end",()=>{document.getElementById("credentials").hidden=false;window.__ended=1})</script><link rel="stylesheet" href="/eden/boot.css"><script src="/eden/boot.js" data-login="true" data-bot="eden"></script>'));
  const server = http.createServer(app); await new Promise(r => server.listen(0, r)); const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await puppeteer.launch({ executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'] });
  try {
    const page = await browser.newPage(); await page.setViewport({ width: 1100, height: 760 });
    const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.goto(base + '/host');
    await page.waitForSelector('.eden-sys[open]');
    assert.strictEqual(await page.$('.eden-skip, .eden-start, .eden-silent'), null, 'no skip / initialize / silent buttons');
    await page.waitForFunction(() => document.querySelectorAll('.eden-checks li.ok').length >= 3);
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '/boot-mid.png' });
    await page.waitForFunction(() => !document.querySelector('.eden-sys'), { timeout: 14000 });
    await page.waitForSelector('.edc-panel:not([hidden])');
    assert(/Eden/.test(await page.$eval('.edc-head', e => e.textContent)), 'boot hands off to the actual Eden console');
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '/dock.png' });
    await page.reload(); await new Promise(r => setTimeout(r, 400));
    assert.strictEqual(await page.$('.eden-sys[open]'), null, 'does not repeat within the same session'); await page.waitForSelector('.edc-launch');
    await page.click('[data-eden-replay]'); await page.waitForSelector('.eden-sys[open]');
    assert.strictEqual(await page.$eval('.eden-sys', e => e.matches(':modal')), true, 'replay is modal while the existing console remains available afterward');
    await page.waitForFunction(() => !document.querySelector('.eden-sys'), { timeout: 14000 });
    const l = await browser.newPage(); await l.goto(base + '/login'); await l.waitForSelector('.eden-sys[open]');
    assert.strictEqual(await l.$eval('#credentials', e => e.hidden), true, 'credentials hidden while Eden boots');
    await l.waitForFunction(() => window.__ended === 1, { timeout: 14000 });
    assert.strictEqual(await l.$eval('#credentials', e => e.hidden), false);
    assert.deepStrictEqual(errs, []);
    console.log('PASS: Eden start-up runs live checks, has no skip/initialize buttons, hands off automatically, shows a typed console, replays on demand and gates the login form.');
  } finally { await browser.close(); server.close(); }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
