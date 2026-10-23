'use strict';
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('puppeteer');

const ROOT = path.join(__dirname, '..');

const fixtureResult = {
  schemaVersion: 1,
  target: { kind: 'domain', value: 'example.test' },
  summary: 'One observed address with geolocation.',
  findings: [
    { id: 'f1', kind: 'dns_address', classification: 'observed', summary: 'Resolved IP', value: '192.0.2.1', evidenceIds: ['s1'], entityIds: ['e1'], confidence: { level: 'observed' }, limitations: [] }
  ],
  entities: [
    { id: 'e1', type: 'ip', value: '192.0.2.1', evidenceIds: ['s1'], geo: { lat: 17.9714, lon: -76.7936, approximate: false, method: 'GPS' } }
  ],
  relationships: [],
  sources: [
    { id: 's1', module: 'dns', name: 'DNS fixture', status: 'completed', observedAt: '2026-01-01T00:00:00Z' }
  ],
  fusion: {
    version: 1,
    entities: { e1: { region: { country: 'Jamaica', iso2: 'JM' } } },
    attribution: ['Fixture attribution']
  },
  modules: [{ id: 'dns', status: 'completed' }],
  warnings: [],
  errors: [],
  counts: { observed: 1, candidate: 0, reference: 0 }
};

(async () => {
  let openedUrls = [];
  const server = http.createServer((req, res) => {
    const send = (data, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    };

    if (req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<!doctype html>
<html>
<head><meta charset="utf-8"><link rel="stylesheet" href="/nose.css"></head>
<body>
  <main id="app"></main>
  <script src="/nose.js"></script>
  <script>
    window.__opened = [];
    window.open = function(url, target, features) {
      if (url) window.__opened.push({ url, target, features });
      const winObj = {
        location: {
          _href: '',
          set href(val) { this._href = val; window.__opened.push({ url: val, target, features }); },
          get href() { return this._href; }
        }
      };
      return winObj;
    };
    window.__nose = ChappaNose.mount(document.getElementById("app"), {
      pollInterval: 60,
      autoViewerStatus: false,
      viewerStatus: { configured: true, running: true, serviceReachable: true, url: "/chappa/viewer/" }
    });
  </script>
</body>
</html>`);
      return;
    }
    if (req.url === '/nose.js' || req.url === '/nose.css') {
      res.writeHead(200, { 'Content-Type': req.url.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8' });
      res.end(fs.readFileSync(path.join(ROOT, 'modules/chappa-bot/public', req.url.slice(1))));
      return;
    }
    if (req.url === '/api/chappa/nose/capabilities') {
      return send({ capabilities: [{ id: 'domain', name: 'Domain', available: true }] });
    }
    if (req.url === '/api/chappa/nose/scans') {
      return send({ scans: [{ id: 'scan-test', target: { value: 'example.test' }, status: 'completed', result: fixtureResult }] });
    }
    if (req.url === '/api/chappa/nose/scans/scan-test') {
      return send({ scan: { id: 'scan-test', target: { value: 'example.test' }, status: 'completed', result: fixtureResult } });
    }
    if (req.url === '/api/chappa/fusion/scan-test/view') {
      return send({
        views: [{
          url: '/chappa/viewer/#v=2&lat=17.9714&lon=-76.7936&alt=1500&an=' + encodeURIComponent(JSON.stringify([{ type: 'pin', latitude: 17.9714, longitude: -76.7936, label: '192.0.2.1' }])),
          embedUrl: '/chappa/viewer/?embed=1#v=2&lat=17.9714&lon=-76.7936'
        }]
      });
    }
    send({ error: 'not found' }, 404);
  });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;

  const browser = await puppeteer.launch({
    headless: true,
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/google-chrome-stable',
    args: ['--no-sandbox']
  });

  try {
    const page = await browser.newPage();
    await page.goto(origin);
    await page.waitForFunction(() => !!window.__nose);

    // 1. Verify open3DMap API exists
    assert.equal(typeof (await page.evaluate(() => typeof window.__nose.open3DMap)), 'string');

    // 2. Switch to Map tab
    await page.evaluate(() => window.__nose.showTab('Map'));
    await page.waitForSelector('.nose-show-3d-btn');

    // 3. Click "Show 3D map ↗"
    await page.click('.nose-show-3d-btn');

    // Wait for window.open to be called
    await page.waitForFunction(() => window.__opened.length > 0);
    const opened = await page.evaluate(() => window.__opened);

    assert(opened.length > 0, 'window.open was called');
    const targetUrl = opened[opened.length - 1].url || opened[0].url;
    assert(targetUrl.includes('/chappa/viewer/'), 'URL points to God’s Eye viewer: ' + targetUrl);
    assert(!targetUrl.includes('embed=1'), 'URL does not contain embed=1 (full GUI enabled): ' + targetUrl);
    assert(targetUrl.includes('an='), 'URL contains pins (annotations) in hash fragment: ' + targetUrl);

    // 4. Verify Overview shortcut also has "Show 3D map ↗"
    await page.evaluate(() => window.__nose.showTab('Overview'));
    const shortcutBtn = await page.$('.nose-shortcuts button:last-child');
    assert(shortcutBtn, 'Show 3D map shortcut exists on overview');
    const btnText = await page.evaluate(el => el.textContent, shortcutBtn);
    assert.equal(btnText, 'Show 3D map ↗');

    console.log('✅ God’s Eye 3D map in new tab test passed: opens /chappa/viewer/ with full GUI and pins in hash.');
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
