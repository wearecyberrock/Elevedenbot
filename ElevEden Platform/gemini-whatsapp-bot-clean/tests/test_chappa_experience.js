'use strict';
// Actual shell + Chappa + actor-scoped Nose routes. Only the scan executor is fake;
// guards reject terminal/AI/viewer side effects and every external network request.
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');
const puppeteer = require('puppeteer');
const { fixture } = require('./test_chappa_runtime');
const { fixtures } = require('../modules/chappa-bot/nose/fixtures');
const root = path.resolve(__dirname, '..');
const artifactDir = process.env.CHAPPA_EXPERIENCE_ARTIFACT_DIR || path.join(root, 'work/chappa-review');

(async () => {
  const storage = fs.mkdtempSync(path.join(os.tmpdir(), 'chappa-experience-'));
  const executions = [], blocked = [], mutations = [], errors = [];
  let releaseDomain, browser, f;
  const domainGate = new Promise(resolve => { releaseDomain = resolve; });
  try {
    f = await fixture({ viewer: { env: {} }, nose: {
      root: path.join(storage, 'nose'),
      executor: async (job, { signal, onProgress }) => {
        executions.push({ id: job.id, target: job.target });
        onProgress({ source: { module: 'dns', name: 'Offline DNS fixture', status: 'completed', observedAt: '2026-10-16T00:00:00Z' } });
        if (job.target.kind === 'domain') await domainGate;
        assert.equal(signal.aborted, false);
        return { exitCode: 0, stdout: JSON.stringify(job.target.kind === 'ip' ? fixtures.ip : fixtures.domain), stderr: '' };
      },
    } });
    f.app.get('/hub', (req, res) => res.sendFile(path.join(root, 'modules/access/public/hub.html')));
    f.app.get('/api/auth/me', (req, res) => res.json({ username: req.actor.username, role: req.actor.role, instances: req.actor.instances }));
    f.app.get('/api/business', (req, res) => res.json({ actor: { username: req.actor.username, role: req.actor.role, instances: req.actor.instances }, businesses: [] }));
    f.app.get('/api/platform/catalogue', (req, res) => res.json({ bots: [{ id: 'chappa', name: 'Chappa', tenant: 'chappa', enabled: true, accessible: true }], tools: [] }));
    f.app.get('/api/catalog/downloads', (req, res) => res.json({ downloads: [] }));
    f.app.get('/socket.io/socket.io.js', (req, res) => res.type('js').send('window.__socketWrites=[];window.__socketEvents={};window.io=()=>({connected:true,on:(name,fn)=>(window.__socketEvents[name]||=[]).push(fn),once(){},off(){},emit:(name,data)=>window.__socketWrites.push({name,data})});'));
    f.app.use(express.static(path.join(root, 'public')));
    browser = await puppeteer.launch({ headless: true, executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/chromium', args: ['--no-sandbox'] });
    const page = await browser.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.setViewport({ width: 1280, height: 720 });
    await page.setExtraHTTPHeaders({ authorization: 'Basic ' + Buffer.from('test-admin:fixture-password123').toString('base64') });
    await page.setRequestInterception(true);
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.origin !== f.base) return request.respond({ status: 200, body: '' });
      if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method())) mutations.push({ path: url.pathname, method: request.method() });
      if (/^\/api\/(?:run(?:\/|$)|pty\/|chains\/run|osint\/scan|godeye\/(?:boot|stop)|eden\/chat|chappa\/chat|ai\/review)/.test(url.pathname)) {
        blocked.push(url.pathname);return request.respond({ status: 501, contentType: 'application/json', body: JSON.stringify({ error: 'Side effects are forbidden in this browser fixture.' }) });
      }
      return request.continue();
    });
    fs.mkdirSync(artifactDir, { recursive: true });
    await page.goto(f.base + '/hub');
    await page.waitForFunction(() => !!window.EdenWorkspace && !!window.EdenConsole);
    await page.evaluate(() => { window.__experienceCanvas = document.querySelector('#core canvas');window.__experienceDocument = document; });
    const app = () => page.frames().find(frame => frame.parentFrame() === page.mainFrame());
    const stable = async () => {
      assert.equal(await page.evaluate(() => document === window.__experienceDocument && document.querySelector('#core canvas') === window.__experienceCanvas && document.querySelectorAll('canvas.eden-core-canvas').length === 1), true, 'one parent document and core persist');
      assert.equal(await app().$$('canvas.eden-core-canvas').then(nodes => nodes.length), 0, 'Chappa does not create another core');
    };
    const view = async name => { await page.evaluate(() => scrollTo(0, 0));await app().click('[data-chappa-view="' + name + '"]');await app().waitForSelector('#chappa-view-' + name + ':not([hidden])');await settle(); };
    const tab = async name => { await app().evaluate(value => window.ChappaUI.__noseDashboard.showTab(value), name); };
    const settle = async () => page.waitForFunction(() => document.getAnimations().every(animation => animation.playState !== 'running' || animation.effect.getTiming().iterations === Infinity));
    const shot = async name => { await page.evaluate(() => scrollTo(0, 0));await page.screenshot({ path: path.join(artifactDir, name + '.png'), fullPage: true }); };
    await page.evaluate(() => EdenWorkspace.navigate('/chappa/'));
    await app().waitForFunction(() => window.ChappaUI?.__noseDashboard && !!window.ChappaUI.getRuntime());
    await page.waitForFunction(() => !document.body.dataset.hudLoading && document.querySelector('.hud-app-hero #core')?.clientWidth > 160);
    await app().evaluate(() => { window.__experienceAppDocument = document; });
    await settle();await stable();
    const landing = await page.evaluate(() => { const frame=document.querySelector('iframe[data-eden-app]');return { sendBottom:frame.getBoundingClientRect().top+frame.contentDocument.querySelector('#chappa-send').getBoundingClientRect().bottom, height:innerHeight }; });
    assert(landing.sendBottom <= landing.height + 1, 'initial 1280×720 composer action is visible: ' + JSON.stringify(landing));
    await shot('conversation-empty-1280');
    assert.equal(executions.length, 0, 'opening Chappa and Nose starts no scan');
    assert.equal(await page.$eval('#core', core => core.dataset.coreIdentity), 'E.D.E.N.');
    assert.equal(await page.$eval('#eden-binary', node => !node.hidden && getComputedStyle(node).pointerEvents === 'none'), true);
    const centred = async () => {
      await settle();
      assert.equal(await page.evaluate(() => { const r = document.querySelector('.hud-app-hero #core')?.getBoundingClientRect();return !!r && r.width >= 180 && Math.abs(r.x + r.width / 2 - innerWidth / 2) < 2; }), true, 'Eden remains large and horizontally centred');
    };
    await centred();

    // A real scan starts only from Run. Its asynchronous result may arrive while
    // the global Eden conversation owns the shared canvas.
    await view('skills');
    await app().waitForSelector('.nose-capabilities');
    await app().select('[name=nose-type]', 'domain');
    await app().type('[name=nose-target]', 'example.com');
    await app().click('.nose-button--primary');
    await app().waitForFunction(() => ['queued', 'running'].includes(ChappaUI.__noseDashboard.getScan()?.status));
    await view('conversation');
    await page.waitForFunction(() => !!document.querySelector('.hud-app-hero #core'));
    await app().focus('#chappa-input');
    await page.keyboard.down('Control');await page.keyboard.press('k');await page.keyboard.up('Control');
    await page.waitForFunction(() => EdenWorkspace.conversation() && !!document.querySelector('.edc-core-slot #core'));
    releaseDomain();
    await app().waitForFunction(() => ChappaUI.__noseDashboard.getScan()?.status === 'completed');
    await app().waitForSelector('#chappa-conversation .chappa-result');
    assert.equal(await page.evaluate(() => EdenWorkspace.conversation() && !!document.querySelector('.edc-core-slot #core')), true, 'arriving app result cannot steal the global conversation core');
    assert.equal(await page.$eval('.hud-surface', surface => surface.dataset.presentation), 'hero', 'results retain the centred app core while the global conversation is open');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !EdenWorkspace.conversation() && !!document.querySelector('.hud-app-hero #core'));
    await settle();await stable();
    assert.equal(await app().evaluate(() => document === window.__experienceAppDocument), true, 'the app was never reloaded');
    assert.equal(await page.$eval('.hud-app-hero', hero => hero.hidden), false, 'Eden stays centred after results arrive');
    await centred();
    assert.equal(await app().evaluate(() => !!(document.querySelector('#chappa-conversation').compareDocumentPosition(document.querySelector('#chappa-composer')) & Node.DOCUMENT_POSITION_FOLLOWING)), true, 'results precede composer');
    assert.match(await app().$eval('#chappa-conversation', log => log.textContent), /Nose/);
    await shot('conversation-domain-result-1280');

    await view('skills');await tab('Findings');
    assert(await app().$$eval('.nose-table tbody tr', rows => rows.length > 0));
    await app().click('.nose-finding-link');
    assert(await app().$eval('.nose-evidence-detail', node => node.textContent.includes('Source') || node.textContent.includes('Collected')));
    await tab('Relationships');assert(await app().$('.nose-graph'));
    await tab('Map');assert.match(await app().$eval('.nose-map-panel', panel => panel.textContent), /not configured|not ready/i);
    assert.equal(await app().$('.nose-viewer-slot iframe'), null, 'missing external viewer is shown honestly');

    // Second job exercises exact zero coordinates through the real normalizer.
    await app().select('[name=nose-type]', 'ip');
    await app().$eval('[name=nose-target]', input => { input.value = ''; });
    await app().type('[name=nose-target]', '203.0.113.10');
    await app().click('.nose-button--primary');
    await app().waitForFunction(() => ChappaUI.__noseDashboard.getScan()?.target.kind === 'ip' && ChappaUI.__noseDashboard.getScan()?.status === 'completed', { timeout: 10000 }).catch(async error => {
      console.error('Nose integration state:', JSON.stringify({ executions, mutations, ui: await app().evaluate(() => { const scan=ChappaUI.__noseDashboard.getScan();return { scan:scan&&{id:scan.id,target:scan.target,status:scan.status,errors:scan.errors}, notice: document.querySelector('.nose-notice').textContent, target: document.querySelector('[name=nose-target]').value, type: document.querySelector('[name=nose-type]').value, disabled: document.querySelector('.nose-button--primary').disabled }; }) }));throw error;
    });
    await tab('Map');
    assert.equal(await app().$eval('.nose-location code', node => node.textContent), '0.00000, 0.00000');
    assert.match(await app().$eval('.nose-map-panel', panel => panel.textContent), /Approximate network location/);
    await app().waitForSelector('.nose-world-countries path');
    assert.equal(await app().$$eval('.nose-map-pin', pins => pins.length), 1, 'one recorded geolocation creates exactly one local map pin');
    await app().$eval('.nose-map-pin', pin => pin.focus());await page.keyboard.press('Enter');
    assert.equal(await app().$eval('.nose-map-pin', pin => pin.getAttribute('aria-pressed')), 'true');
    assert((await app().$eval('.nose-map-selection', panel=>panel.textContent)).includes('ip-api.com'),'A location pin selects the geolocation source, not an unrelated PTR finding');
    assert.match(await app().$eval('.nose-map-selection', node => node.textContent), /203\.0\.113\.10|ip-api\.com/);
    await shot('nose-map-selected-1280');
    assert.equal(executions.length, 2, 'each explicit Run starts exactly one fixture executor');

    // Help inserts a command draft while retaining the separate Chat draft.
    await view('conversation');await app().type('#chappa-input', 'Keep this chat draft');
    assert.equal(await page.$eval('#core',node=>node.dataset.paused),'false','Chappa input never freezes its central face');
    assert.equal(await page.$eval('#eden-binary',node=>node.dataset.animated),'true','binary streams keep moving while typing');
    await view('skills');await view('help');
    await app().click('#chappa-back');
    await app().waitForSelector('#chappa-view-skills:not([hidden])');
    assert.equal(await app().$eval('#chappa-view-skills', node => node.hidden), false, 'Back restores the previous local view');
    await app().click('#chappa-back');
    await app().waitForSelector('#chappa-view-conversation:not([hidden])');
    assert.equal(await app().$eval('#chappa-input', node => node.value), 'Keep this chat draft', 'Back retains the chat draft');
    await view('help');await app().waitForSelector('.chappa-command-card');
    await app().type('[aria-label="Search commands by intent"]', 'clear screen');
    await app().waitForFunction(() => document.querySelectorAll('.chappa-command-card').length > 0);
    await app().evaluate(() => [...document.querySelectorAll('.chappa-command-card button')].find(button => button.textContent === 'Insert in Command').click());
    await app().waitForFunction(() => ChappaUI.getMode() === 'command' && !document.querySelector('#chappa-view-conversation').hidden);
    assert.match(await app().$eval('#chappa-input', input => input.value), /clear/);
    await app().click('[data-chappa-mode=chat]');
    assert.equal(await app().$eval('#chappa-input', input => input.value), 'Keep this chat draft');
    await app().click('[data-chappa-mode=command]');
    assert.match(await app().$eval('#chappa-input', input => input.value), /clear/);

    for (const [width, height] of [[1280, 720], [800, 600], [390, 844], [320, 720]]) {
      await page.setViewport({ width, height });
      for (const name of ['conversation', 'skills', 'help', 'settings']) {
        await view(name);
        if (name === 'skills') { await tab('Findings');await app().waitForSelector('.nose-table'); }
        await settle();
        await page.waitForFunction(() => { const frame = document.querySelector('iframe[data-eden-app]');return Math.abs(parseFloat(frame.style.height) - frame.contentDocument.body.getBoundingClientRect().height) <= 3; });
        const geometry = await app().evaluate(() => ({
          width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
          nav: [...document.querySelectorAll('.chappa-nav button:not([hidden])')].map(node => { const r = node.getBoundingClientRect();return { label: node.textContent, left: r.left, right: r.right, width: r.width }; }),
          nestedScroll: [...document.querySelectorAll('.chappa-view:not([hidden]) *')].filter(node => node.getClientRects().length && /^(auto|scroll)$/.test(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight + 2).map(node => node.className),
        }));
        assert(geometry.scrollWidth <= geometry.width + 1, name + ' overflow at ' + width + ': ' + JSON.stringify(geometry));
        assert(geometry.nav.every(item => item.left >= -1 && item.right <= geometry.width + 1 && item.width >= 35), 'navigation fits at ' + width + ': ' + JSON.stringify(geometry.nav));
        assert.deepEqual(geometry.nestedScroll, [], name + ' uses page scrolling at ' + width);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, 'parent fits at ' + width);
        await stable();
      }
      await view('skills');await tab('Map');await shot('nose-map-' + width);
      await view('conversation');await centred();await shot('conversation-result-' + width);
      await view('help');await shot('help-' + width);
      await view('skills');await tab('Findings');await page.evaluate(() => scrollTo(0, 0));
      if (await page.evaluate(() => document.documentElement.scrollHeight > innerHeight + 100)) {
        await page.mouse.move(width / 2, Math.min(height - 80, 430));await page.mouse.wheel({ deltaY: 350 });
        await page.waitForFunction(() => scrollY > 10);
        assert.equal(await app().evaluate(() => scrollY), 0, 'only parent scrolls at ' + width);
      }
    }
    assert.equal(executions.length, 2);
    await view('conversation');
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await page.waitForFunction(() => document.querySelector('#eden-binary').dataset.animated === 'false');
    assert.equal(await page.$eval('#eden-binary', node => node.hidden), false, 'reduced motion retains a static binary backdrop');
    await page.evaluate(() => EdenWorkspace.power(true));
    await page.waitForFunction(() => document.querySelector('#eden-binary').hidden);
    await page.evaluate(() => EdenWorkspace.power(false));
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
    await page.evaluate(() => document.activeElement.blur());
    await page.waitForFunction(() => document.querySelector('#eden-binary').dataset.animated === 'true');
    const pixels = () => page.$eval('#eden-binary', node => { const bytes=node.getContext('2d').getImageData(0,0,node.width,node.height).data;let sum=0;for(let i=0;i<bytes.length;i+=4)sum+=bytes[i]+bytes[i+3];return sum; });
    const before = await pixels();assert(before > 0, 'binary canvas contains visible glyphs');
    await page.waitForFunction(() => new Promise(resolve => setTimeout(() => resolve(true), 250)));
    assert.notEqual(await pixels(), before, 'binary backdrop animates');
    await page.evaluate(() => scrollTo(0,0));await page.click('.hud-back');
    await page.waitForFunction(() => EdenWorkspace.current() === null);
    assert.equal(await page.$eval('#eden-binary', node => node.hidden), true, 'leaving Chappa hides the binary effect');
    assert.deepEqual(blocked, [], 'no live commands, AI, viewer lifecycle or scanner bypass was requested');
    assert.equal(mutations.filter(request => request.path === '/api/chappa/nose/scans').length, 2);
    assert.deepEqual(await app().evaluate(() => (window.__socketWrites || []).filter(write => /pty_input|terminal_input|run_command|execute/i.test(write.name))), [], 'drafts and navigation emit no PTY writes');
    assert.deepEqual(errors, []);
    console.log('PASS: real Chappa inside Eden, actor-scoped Nose fixture jobs/results, asynchronous shared-core restoration, Help draft isolation, honest missing map and zero coordinates, 1280/800/390/320 page flow and navigation.');
  } finally {
    releaseDomain?.();if (browser) await browser.close();
    if (f) { f.server.closeAllConnections();await f.close(); }
    fs.rmSync(storage, { recursive: true, force: true });
  }
})().catch(error => { console.error(error);process.exitCode = 1; });
