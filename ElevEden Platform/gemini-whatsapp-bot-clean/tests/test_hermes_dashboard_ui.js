'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const puppeteer = require('puppeteer');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
// Keep the real document/CSS and production tab switching, but never run the
// bot/socket/business scripts or use any production services or credentials.
const tabs = html.slice(html.indexOf('function showTab(name){'), html.indexOf("document.querySelector('.tabs').addEventListener('keydown'"));
const fixture = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<link\b[^>]*>/gi, '')
  .replace('</body>', `<script>function renderThread(){};${tabs};showTab('platform');</script><script src="/eden/hermes-dashboard.js"></script></body>`);
let role = 'admin';
let dashboardRequests = 0;
let dashboardStatus = 200;
let renderDashboard = true;
const server = http.createServer((req, res) => {
  if (req.url === '/api/auth/me') { res.setHeader('Content-Type', 'application/json'); if (role === 'unauthenticated') res.statusCode = 401; return res.end(JSON.stringify({role})); }
  if (req.url === '/eden/hermes-dashboard.js') {
    const file = path.join(root, 'public/eden/hermes-dashboard.js');
    if (!fs.existsSync(file)) { res.statusCode = 404; return res.end(); }
    res.setHeader('Content-Type', 'application/javascript'); return res.end(fs.readFileSync(file));
  }
  if (req.url.startsWith('/hermes-dashboard/')) {
    dashboardRequests++;
    res.statusCode = dashboardStatus;
    if (dashboardStatus !== 200) {
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({error: 'Hermes dashboard unavailable'}));
    }
    // Real upstream shell: Hermes Agent title, React mount and module script.
    // This isolates the host controller; the real-upstream rendering check is separate.
    res.setHeader('Content-Type', 'text/html');
    return res.end(`<!doctype html><title>Hermes Agent - Dashboard</title><div id="root"></div><script type="module">window.renderFixture = () => { document.querySelector('#root').textContent = 'Hermes fixture'; }; ${renderDashboard ? 'window.renderFixture();' : ''}</script>`);
  }
  if (req.url === '/') { res.setHeader('Content-Type', 'text/html'); return res.end(fixture); }
  res.statusCode = 404; res.end();
});
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await puppeteer.launch({executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/google-chrome-stable', headless: true, args: ['--no-sandbox']});
  try {
    const page = await browser.newPage();
    page.on('pageerror', error => console.error('Fixture page error:', error.message));
    await page.setViewport({width: 1440, height: 1000});
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    assert.ok(await page.$('#hermesSettings'), 'Settings must contain a Hermes panel');
    assert.match(html, /<script\b[^>]*src="\/eden\/hermes-dashboard\.js"[^>]*defer/, 'production document must load the dashboard controller');
    await page.waitForFunction(() => !document.querySelector('#hermesSettings').hidden);
    assert.equal(dashboardRequests, 0, 'no load before Settings');
    await page.evaluate(() => showTab('settings'));
    assert.equal(dashboardRequests, 0, 'Settings alone must not load Hermes');
    await page.click('#hermesOpen');
    assert.equal(await page.$eval('#hermesFrame', f => f.getAttribute('src')), '/hermes-dashboard/?profile=default', 'click starts dashboard');
    await page.waitForFunction(() => document.querySelector('#hermesStatus').textContent === 'Hermes dashboard ready.');
    assert.equal(dashboardRequests, 1);
    assert.equal(await page.$eval('#hermesFrame', f => f.getAttribute('src')), '/hermes-dashboard/?profile=default');
    assert.equal(await page.$eval('#hermesFrame', f => f.hasAttribute('data-eden-autoheight') || f.hasAttribute('data-src')), false);
    await page.evaluate(() => { showTab('platform'); showTab('settings'); });
    await page.click('#hermesOpen');
    assert.equal(dashboardRequests, 1, 'revisiting or clicking twice must not reload');
    console.log('PASS admin Settings button opens lazily; revisits do not duplicate loads');
    const fallback = await page.$eval('#hermesFallback', a => ({href:a.getAttribute('href'), target:a.target, rel:a.rel}));
    assert.equal(fallback.href, '/hermes-dashboard/?profile=default');
    assert.equal(fallback.target, '_blank');
    assert.ok(fallback.rel.includes('noopener'));
    await page.evaluate(() => document.querySelector('#hermesFrame').dispatchEvent(new Event('error')));
    assert.match(await page.$eval('#hermesStatus', e => e.textContent), /could not load/i);
    assert.equal(await page.$eval('#hermesFrame', f => getComputedStyle(f).display), 'none', 'failed iframe must be hidden');
    await page.click('#hermesRetry');
    await page.waitForFunction(() => document.querySelector('#hermesStatus').textContent === 'Hermes dashboard ready.');
    assert.equal(dashboardRequests, 2, 'retry performs exactly one new navigation');
    console.log('PASS error, explicit retry and secure new-tab fallback');
    for (const size of [{width:1440,height:1000},{width:390,height:844},{width:360,height:640}]) {
      await page.setViewport(size);
      const bounds = await page.$eval('#hermesFrame', f => { const r=f.getBoundingClientRect(); return {left:r.left,right:r.right,height:r.height}; });
      assert.ok(bounds.left >= 0 && bounds.right <= size.width, `frame fits ${size.width}px viewport`);
      assert.ok(bounds.height >= 240 && bounds.height <= Math.min(900, size.height), 'frame has bounded height');
    }
    console.log('PASS bounded responsive iframe at desktop 1440px and mobile 390px/360px');
    await page.close();
    for (const deniedRole of ['client', null, 'unauthenticated']) {
      role = deniedRole;
      const denied = await browser.newPage();
      await denied.goto(`http://127.0.0.1:${server.address().port}/`);
      await denied.evaluate(() => showTab('settings'));
      await denied.waitForNetworkIdle();
      assert.equal(await denied.$eval('#hermesSettings', p => getComputedStyle(p).display), 'none', `${deniedRole} must not see Hermes`);
      await denied.evaluate(() => document.querySelector('#hermesOpen').click());
      assert.equal(await denied.$eval('#hermesFrame', f => f.hasAttribute('src')), false);
      assert.equal(dashboardRequests, 2, 'denied actors never load dashboard');
      await denied.close();
    }
    console.log('PASS client, missing role and failed authentication remain hidden and cannot load');
    role = 'admin';
    const errorStates = [];
    for (const statusCode of [401, 403, 502]) {
      dashboardStatus = statusCode;
      const errorPage = await browser.newPage();
      await errorPage.goto(`http://127.0.0.1:${server.address().port}/`);
      await errorPage.waitForFunction(() => !document.querySelector('#hermesSettings').hidden);
      const navigation = errorPage.waitForResponse(response => new URL(response.url()).pathname === '/hermes-dashboard/');
      await errorPage.evaluate(() => { showTab('settings'); document.querySelector('#hermesOpen').click(); });
      assert.equal((await navigation).status(), statusCode, 'browser receives the actual HTTP error status');
      await errorPage.waitForFunction(() => document.querySelector('#hermesContent').getAttribute('aria-busy') === 'false');
      const state = await errorPage.evaluate(() => ({
        failed: document.querySelector('#hermesStatus').textContent.includes('could not load'),
        retryVisible: !document.querySelector('#hermesRetry').hidden,
        frameHidden: document.querySelector('#hermesFrame').hidden,
        fallbackVisible: document.querySelector('#hermesFallback').getClientRects().length > 0
      }));
      errorStates.push({statusCode, ...state});
      console.log(`HTTP ${statusCode} iframe state: ${JSON.stringify(state)}`);
      dashboardStatus = 200;
      if (state.failed) {
        const beforeRetry = dashboardRequests;
        // Exercise the controller's actual click handler deterministically;
        // hiding the iframe changes scroll position during pointer automation.
        await errorPage.evaluate(() => document.querySelector('#hermesRetry').click());
        await errorPage.waitForFunction(() => document.querySelector('#hermesStatus').textContent === 'Hermes dashboard ready.', {timeout: 5000});
        assert.equal(dashboardRequests, beforeRetry + 1, 'HTTP error retry navigates exactly once');
        assert.equal(await errorPage.$eval('#hermesFrame', frame => frame.hidden), false);
      }
      await errorPage.close();
    }
    assert.deepEqual(errorStates, [401, 403, 502].map(statusCode => ({
      statusCode, failed: true, retryVisible: true, frameHidden: true, fallbackVisible: true
    })), 'HTTP error documents must show failure/retry/fallback, never dashboard ready');
    console.log('PASS actual HTTP 401/403/502 iframe documents fail safely and recover on retry');
    renderDashboard = false;
    const delayed = await browser.newPage();
    await delayed.goto(`http://127.0.0.1:${server.address().port}/`);
    await delayed.waitForFunction(() => !document.querySelector('#hermesSettings').hidden);
    await delayed.evaluate(() => { showTab('settings'); document.querySelector('#hermesOpen').click(); });
    await delayed.waitForFunction(() => typeof document.querySelector('#hermesFrame').contentWindow.renderFixture === 'function');
    assert.equal(await delayed.$eval('#hermesStatus', e => e.textContent), 'Loading Hermes dashboard…', 'an empty real shell is not a rendered dashboard');
    await delayed.evaluate(() => document.querySelector('#hermesFrame').contentWindow.renderFixture());
    await delayed.waitForFunction(() => document.querySelector('#hermesStatus').textContent === 'Hermes dashboard ready.');
    await delayed.close();
    console.log('PASS readiness waits for asynchronous dashboard mount after document load');
    renderDashboard = true;
    const stalled = await browser.newPage();
    await stalled.evaluateOnNewDocument(() => {
      const original = window.setTimeout;
      window.setTimeout = (fn, delay, ...args) => original(fn, delay === 20000 ? 100 : delay, ...args);
    });
    await stalled.setRequestInterception(true);
    stalled.on('request', req => { if (!req.url().includes('/hermes-dashboard/')) req.continue(); });
    await stalled.goto(`http://127.0.0.1:${server.address().port}/`);
    await stalled.waitForFunction(() => !document.querySelector('#hermesSettings').hidden);
    await stalled.evaluate(() => {showTab('settings');document.querySelector('#hermesOpen').click();});
    assert.equal(await stalled.$eval('#hermesStatus', e => e.textContent), 'Loading Hermes dashboard…');
    await stalled.waitForFunction(() => document.querySelector('#hermesStatus').textContent.includes('could not load'));
    assert.equal(await stalled.$eval('#hermesRetry', b => b.hidden), false);
    console.log('PASS stalled iframe leaves loading state with timeout/retry fallback');
    await stalled.close();
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
