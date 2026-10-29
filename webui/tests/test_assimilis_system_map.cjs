/* Run: node webui/tests/test_assimilis_system_map.cjs */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const puppeteer = require(process.env.PUPPETEER_PATH || '/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const staticDir = path.resolve(__dirname, '../static');
const requests = []; let missing = false; let delayed = false; let healthSnapshot = null; let apiStatus = 200;
const graph = {version: 1, provenance: {commit: '1eccc16953cd236d5c41ca9d1af83e4304f1b795'}, nodes: [
  {id: 'WebUI', title: 'WebUI', level: 1, kind: 'service', health: 'healthy', path: '.assimilis-system-map/notes/system/WebUI.md', search: 'serves owner workspace'},
  {id: 'Agent', title: 'Agent', level: 3, kind: 'engine', path: '.assimilis-system-map/notes/system/Agent.md', search: 'reasoning engine'},
  {id: 'escape', title: 'escape', level: 1, path: '../../secret.md'}
], edges: [{source: 'WebUI', target: 'Agent', kind: 'uses'}]};
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/') { res.setHeader('Content-Type', 'text/html'); return res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/assimilis-system-map.css"><button data-open-system-map>System Map</button><textarea id="msg">untouched owner draft</textarea><script>let S={session:{session_id:"session-one"}}</script><script src="/assimilis-system-map.js"></script>'); }
  if (url.pathname === '/assimilis-system-map.js' || url.pathname === '/assimilis-system-map.css') {
    const file = path.join(staticDir, path.basename(url.pathname));
    if (!fs.existsSync(file)) {res.statusCode = 404; return res.end('not implemented');}
    res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : 'text/css'); return res.end(fs.readFileSync(file));
  }
  if (url.pathname === '/api/file') {
    requests.push({sid: url.searchParams.get('session_id'), path: url.searchParams.get('path')});
    const p = url.searchParams.get('path');
    const send = () => {
      res.setHeader('Content-Type', 'application/json');
      if (apiStatus !== 200) {res.statusCode = apiStatus; return res.end('{}');}
      if ((missing && p.endsWith('graph.json')) || (p.endsWith('health.json') && !healthSnapshot)) {res.statusCode = 404; return res.end('{}');}
      const content = p.endsWith('health.json') ? JSON.stringify(healthSnapshot) : p.endsWith('graph.json') ? JSON.stringify(graph) : '# Untrusted note\n<img src=x onerror="window.pwned=1">\n[[../../secret]]';
      res.end(JSON.stringify({content}));
    };
    return delayed ? setTimeout(send, 200) : send();
  }
  res.statusCode = 404; res.end();
});
(async () => {
  let browser;
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    browser = await puppeteer.launch({executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox']});
    const page = await browser.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    assert.equal(await page.evaluate(() => typeof window.AssimilisSystemMap?.open), 'function', 'System Map API exists');
    await page.click('[data-open-system-map]');
    await page.waitForSelector('.as-system-map svg [data-node-id]');
    assert.equal(await page.$$eval('[data-node-id]', n => n.length), 2);
    assert.equal(await page.$$eval('.as-system-map line', n => n.length), 1);
    assert.match(await page.$eval('.as-system-map', n => n.textContent), /unknown/i);
    assert.equal(await page.$eval('#msg', n => n.value), 'untouched owner draft');
    await page.type('[aria-label="Search system map"]', 'reasoning');
    assert.equal(await page.$$eval('[data-node-id]', n => n.length), 1);
    await page.$eval('[aria-label="Search system map"]', n => {n.value=''; n.dispatchEvent(new Event('input'));});
    await page.select('[aria-label="Filter by level"]', '1');
    assert.equal(await page.$$eval('[data-node-id]', n => n.length), 1);
    await page.click('[data-node-id="WebUI"]');
    await page.waitForFunction(() => document.querySelector('.as-system-map-note')?.textContent.includes('<img'));
    assert.equal(await page.evaluate(() => !!window.pwned), false);
    assert.equal(await page.$$eval('.as-system-map-note img', n => n.length), 0);
    assert(requests.every(r => r.sid === 'session-one' && r.path.startsWith('.assimilis-system-map/')));
    await page.setViewport({width: 390, height: 740});
    assert.equal(await page.$eval('.as-system-map', d => d.getBoundingClientRect().right <= innerWidth && d.getBoundingClientRect().height <= innerHeight), true);
    assert.equal(await page.$eval('[data-node-id="WebUI"]', n => { const a=n.getBoundingClientRect(), b=n.closest('.as-system-map-canvas').getBoundingClientRect(); return a.left >= b.left && a.right <= b.right; }), true, 'single-level node fits mobile canvas');
    const screenshot = process.env.SYSTEM_MAP_SCREENSHOT || '/root/.hermes/cache/scratch/assimilis-system-map-mobile.png';
    await page.screenshot({path: screenshot});
    await page.keyboard.press('Escape');
    assert.equal(await page.$('.as-system-map'), null);
    assert.equal(await page.$eval('[data-open-system-map]', n => n === document.activeElement), true);
    missing = true;
    await page.evaluate(() => window.AssimilisSystemMap.open());
    await page.waitForFunction(() => document.querySelector('.as-system-map')?.textContent.includes('--workspace'));
    await page.keyboard.press('Escape'); missing = false;
    delayed = true;
    await page.click('[data-open-system-map]');
    await page.evaluate(() => { S.session.session_id = 'session-two'; });
    await new Promise(resolve => setTimeout(resolve, 350));
    assert.equal(await page.$$eval('[data-node-id]', n => n.length), 0, 'stale response never paints');
    await page.keyboard.press('Escape');
    await page.evaluate(() => {S.session = null; window.AssimilisSystemMap.open();});
    await page.waitForFunction(() => /Select or start a chat/.test(document.querySelector('.as-system-map')?.textContent));
    await page.keyboard.press('Escape'); delayed = false;
    await page.evaluate(() => {S.session = {session_id: 'session-one'};});
    healthSnapshot = {version: 1, producer: 'assimilis-system-map', captured_at: new Date().toISOString(), services: {WebUI: {unit:'assimilis-webui.service', probe_ok:true, health:'failing', active_state:'failed', sub_state:'failed'}}};
    await page.evaluate(() => window.AssimilisSystemMap.open());
    await page.waitForSelector('[data-node-id="WebUI"][aria-label*="health failing"]');
    await page.keyboard.press('Escape');
    healthSnapshot.captured_at = new Date(Date.now() - 600000).toISOString();
    await page.evaluate(() => window.AssimilisSystemMap.open());
    await page.waitForSelector('[data-node-id="WebUI"][aria-label*="health unknown"]');
    await page.keyboard.press('Escape'); apiStatus = 401;
    await page.evaluate(() => window.AssimilisSystemMap.open());
    await page.waitForFunction(() => document.querySelector('.as-system-map-status')?.textContent.includes('401'));
    assert.equal(await page.$$eval('[data-node-id]', n => n.length), 0);
    await page.keyboard.press('Escape'); apiStatus = 200;
    assert.equal(await page.$eval('#msg', n => n.value), 'untouched owner draft');
    assert.deepEqual(errors, []);
    console.log('PASS: SVG nodes/edges, full text search, level filter, note XSS safety, path validation, draft preservation, native scoped requests, mobile bounds, focus/Escape, missing seed, stale session, no session, snapshot-only health, expired snapshot, auth error. Screenshot: ' + screenshot);
  } finally { if (browser) await browser.close(); server.close(); }
})().catch(error => {console.error(error); process.exitCode = 1;});
