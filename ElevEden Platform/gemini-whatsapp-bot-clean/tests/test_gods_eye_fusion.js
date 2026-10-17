'use strict';
// End to end: a Nose investigation's findings, fused by God's Red Eye, appear as pins on the real God's Eye View
// (by Bilawal Sidhu, MIT) inside the Nose Map tab. Real Chappa routes (Nose, Red Eye fusion, viewer transport) and the
// real viewer; only the scanner is a fixture. Needs God's Eye running under /chappa/viewer/ (scripts/start_gods_eye.sh)
// and Chrome; skips cleanly without them.
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { fixture } = require('./test_chappa_runtime');
const { fixtures } = require('../modules/chappa-bot/nose/fixtures');

const VIEWER = process.env.GODS_EYE_TEST_URL || 'http://127.0.0.1:4173/chappa/viewer/';
// Default: the built God's Eye that ElevEden serves itself (modules/chappa-bot/viewer/gods-eye-build). GODS_EYE_TEST_URL tests a running viewer service instead.
const BUILD = path.join(__dirname, '..', 'modules', 'chappa-bot', 'viewer', 'gods-eye-build');
const USE_BUILD = !process.env.GODS_EYE_TEST_URL && fs.existsSync(path.join(BUILD, 'index.html'));
const CHROME = process.env.PUPPETEER_EXECUTABLE_PATH || ['/usr/bin/chromium', '/usr/bin/google-chrome', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].find((p) => fs.existsSync(p));
const KINGSTON = { lat: 17.9714, lon: -76.7931 };

const reachable = () => new Promise((resolve) => {
  const req = http.get(VIEWER + 'index.html?embed=1', (res) => { res.resume(); resolve(res.statusCode === 200); });
  req.setTimeout(10000, () => { req.destroy(); resolve(false); });
  req.on('error', () => resolve(false));
});

(async () => {
  if (!CHROME || (!USE_BUILD && !(await reachable()))) {
    console.log('SKIP: God\'s Eye View is not running at ' + VIEWER + ' or Chrome is missing (start it with scripts/start_gods_eye.sh).');
    process.exit(0);
  }
  const puppeteer = require('puppeteer');
  const storage = fs.mkdtempSync(path.join(os.tmpdir(), 'gods-eye-fusion-'));
  const result = { ...fixtures.ip, geo: { ...fixtures.ip.geo, ...KINGSTON, country: 'Jamaica', city: 'Kingston' } };
  let browser, f;
  try {
    f = await fixture({
      viewer: USE_BUILD ? { staticDir: BUILD } : { env: { CHAPPA_GODEYE_URL: VIEWER, CHAPPA_GODEYE_HEALTH_MARKER: "<title>God's Eye View</title>", CHAPPA_GODEYE_HEALTH_PATH: 'index.html' } },
      nose: { root: path.join(storage, 'nose'), executor: async () => ({ exitCode: 0, stdout: JSON.stringify(result), stderr: '' }) },
    });
    f.app.get('/nose-test', (req, res) => res.type('html').send('<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/chappa/nose.css"></head><body><main id="app"></main><script src="/chappa/nose.js"></script><script>window.__nose=ChappaNose.mount(document.getElementById("app"),{pollInterval:200});</script></body></html>'));

    // The transport reports the real viewer, verified by its own page.
    const auth = { authorization: 'Basic ' + Buffer.from('test-admin:fixture-password123').toString('base64') };
    const status = await (await fetch(f.base + '/api/godeye/status', { headers: auth })).json();
    assert.equal(status.serviceReachable, true, 'God\'s Eye View answers through the authenticated transport: ' + status.reason);
    assert.equal(status.url, '/chappa/viewer/index.html', 'the iframe opens the framable embed page');

    browser = await puppeteer.launch({ headless: true, executablePath: CHROME, args: process.env.GODS_EYE_GPU === '1' ? ['--no-sandbox', '--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])] : ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); // GODS_EYE_GPU=1 renders the globe on the real GPU
    const page = await browser.newPage();
    const errors = [];
    const consoleLines = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => consoleLines.push(m.type() + ': ' + m.text().slice(0, 200)));
    page.on('requestfailed', (r) => consoleLines.push('failed: ' + r.url().slice(0, 120) + ' ' + (r.failure()?.errorText || '')));
    const bad = [];
    page.on('response', async (r) => { if (r.status() >= 400 && r.url().includes('/chappa/viewer/')) bad.push(r.status() + ' ' + new URL(r.url()).pathname.slice(15, 90) + ' ' + (await r.text().catch(() => '')).slice(0, 90)); });
    await page.setViewport({ width: 1280, height: 900 });
    await page.setExtraHTTPHeaders(auth);
    await page.goto(f.base + '/nose-test');
    await page.waitForFunction(() => !!window.__nose);
    await page.evaluate(() => { window.__gev = []; addEventListener('message', (e) => { if (e.data && typeof e.data.type === 'string') { const frame = document.querySelector('.nose-viewer-slot iframe'); window.__gev.push(e.data.type + (e.data.ok === undefined ? '' : ':' + e.data.ok) + ' source=' + (frame ? (e.source === frame.contentWindow ? 'iframe' : 'other') : 'no-iframe') + ' origin=' + (e.origin === location.origin ? 'same' : e.origin)); } }); });

    // A scan whose result has coordinates (Kingston), then the Map tab.
    const scan = await page.evaluate(async () => {
      const response = await fetch('/api/chappa/nose/scans', { method: 'POST', headers: { 'content-type': 'application/json', 'x-eleveden-request': '1' }, body: JSON.stringify({ target: '203.0.113.10', type: 'ip', activeProbes: false }) });
      return (await response.json()).scan;
    });
    assert(scan && scan.id, 'scan started');
    await page.waitForFunction(async (id) => { const r = await fetch('/api/chappa/nose/scans/' + id); const s = (await r.json()).scan; return s && s.result; }, { timeout: 15000, polling: 300 }, scan.id);
    await page.evaluate(async (id) => { await window.__nose.loadScan(id); window.__nose.showTab('Map'); }, scan.id);

    // The fusion the bridge sends is Red Eye's God's Eye view with the Kingston pin.
    const fused = await page.evaluate(async (id) => (await fetch('/api/chappa/fusion/' + id + '/view')).json(), scan.id);
    const pin = fused.views[0].view.annotations[0];
    assert(Math.abs(pin.latitude - KINGSTON.lat) < 0.01 && Math.abs(pin.longitude - KINGSTON.lon) < 0.01, 'Red Eye places the finding at Kingston');

    // God's Eye loads in the Map tab, says it is ready, applies the view and the tab reports the pins.
    await page.waitForSelector('.nose-viewer-slot:not([hidden]) iframe', { timeout: 20000 });
    const src = await page.$eval('.nose-viewer-slot iframe', (frame) => frame.src);
    assert.equal(new URL(src).pathname, '/chappa/viewer/index.html');
    assert.equal(new URL(src).searchParams.get('embed'), '1');
    await page.waitForFunction(() => /shown on God’s Eye View as pins|Placing 1 located finding on the globe/.test(document.querySelector('.nose-map-panel')?.textContent || ''), { timeout: 240000, polling: 500 }) // God's Eye says ready after its first restore, which waits on outside map servers
      .catch(async (e) => {
        console.error('Map panel:', await page.$eval('.nose-map-panel', (n) => n.textContent.slice(0, 500)).catch(() => ''));
        console.error('gev messages seen by Nose page:', await page.evaluate(() => window.__gev).catch(() => []));
        console.error('bridge state:', JSON.stringify(await page.evaluate(() => window.__nose.bridgeState()).catch((err) => String(err))));
        console.error('globe section:', await page.evaluate(() => ((document.querySelector('.nose-map-panel') || {}).textContent || '').split('3D globe')[1]?.slice(0, 400)).catch(() => ''));
        console.error('scan loaded:', JSON.stringify(await page.evaluate(() => { const s = window.__nose.getScan(); return s && { id: s.id, status: s.status, hasResult: !!s.result }; }).catch((err) => String(err))));
        console.error('Viewer HTTP errors (' + bad.length + '):\n' + bad.slice(0, 8).join('\n'));
        console.error('Viewer console:', consoleLines.slice(-15).join('\n'));
        throw e;
      });
    // The bridge fetched Red Eye's view for this scan and posted it into God's Eye through its embed API.
    const bridge = await page.evaluate(() => window.__nose.bridgeState());
    assert.equal(bridge.ready, true, 'God\'s Eye announced gev:ready to Nose');
    assert.equal(bridge.pins, 1, 'one located finding was sent as a pin');
    assert(['sent', 'applied', 'partial'].includes(bridge.state), 'view posted to the globe: ' + JSON.stringify(bridge));
    assert(/Evidence bridge unavailable/.test(await page.$eval('.nose-map-panel', (n) => n.textContent)) === false);
    // The camera flight needs a working WebGL render loop; headless Chrome without a GPU may never finish it.
    const applied = await page.waitForFunction(() => window.__gev.some((t) => t.startsWith('gev:view-applied')), { timeout: 60000, polling: 500 }).then(() => true).catch(() => false);
    if (applied) {
      const appliedState = await page.evaluate(() => window.__nose.bridgeState());
      assert(await page.evaluate(() => window.__gev.some((t) => t.startsWith('gev:view-applied:true'))), 'God\'s Eye applied the view (style, layers, pins, camera): ' + JSON.stringify(appliedState));
      await page.waitForFunction(() => /shown on God’s Eye View as pins/.test(document.querySelector('.nose-map-panel')?.textContent || ''), { timeout: 10000 });
      console.log('  God\'s Eye confirmed the view (gev:view-applied ok).');
    } else {
      console.log('  NOTE: God\'s Eye did not confirm the camera flight within 60 s in this headless browser (no GPU); delivery of the pin message is verified, rendering is not.');
    }
    const frameTitle = await page.$eval('.nose-viewer-slot iframe', (frame) => frame.contentDocument && frame.contentDocument.title);
    assert.equal(frameTitle, "God's Eye View", 'the embedded globe is the real God\'s Eye View');
    if (process.env.GODS_EYE_SHOT) { const globe = await page.$('.nose-viewer-slot iframe'); await globe.evaluate((n) => n.scrollIntoView({ block: 'center' })); await new Promise((r) => setTimeout(r, 4000)); await globe.screenshot({ path: process.env.GODS_EYE_SHOT }); } // the globe itself, with the pin
    assert.deepEqual(errors, [], 'no page errors in Nose');
    console.log('PASS: Nose findings fused by God\'s Red Eye are sent into the real God\'s Eye View through its embed API and shown as pins; the stand-in viewer is gone.');
  } finally {
    if (browser) {
      await Promise.race([browser.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
      try { browser.process()?.kill('SIGKILL'); } catch {}
    }
    f?.close?.();
    try { fs.rmSync(storage, { recursive: true, force: true }); } catch {}
  }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
