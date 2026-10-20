'use strict';
const assert = require('assert/strict');
const path = require('path');
const puppeteer = require('puppeteer');
(async () => {
  const { requestJSON } = require('../public/eden/brain-workspace.js');
  const response = (body, status = 200, type = 'application/json') => new Response(body, { status, headers: { 'content-type': type } });
  const call = (res) => requestJSON('/api/eden/chat', {}, async () => res);
  await assert.rejects(call(response('<!DOCTYPE html><title>Gateway Timeout</title>', 504, 'text/html')), /timed out.*504/i);
  await assert.rejects(call(response('<!DOCTYPE html><title>Login</title>', 200, 'text/html')), /HTML.*sign in|sign in.*HTML/i);
  await assert.rejects(call(response('{"error":"Login required"}', 401)), /sign in/i);
  await assert.rejects(call(response('{"error":"Eden provider quota exhausted. Try again later.","code":"PROVIDER_QUOTA"}', 503)), /quota exhausted/i);
  await assert.rejects(call(response('{bad json}')), /invalid JSON/i);
  assert.deepEqual(await call(response('{"reply":"Eden connected"}')), { reply: 'Eden connected' });
  await assert.rejects(requestJSON('/api/eden/chat', {}, async () => { throw new Error('offline'); }), /connection|network/i);
  console.log('PASS: Brain transport distinguishes proxy HTML, login, invalid JSON, provider quota and network failure.');
  const express = require('express');
  const app = express();
  app.get('/hub', (req, res) => res.sendFile(path.join(__dirname, '../modules/access/public/hub.html')));
  app.get('/fixture-workspace', (req, res) => res.send('<input id="workspaceDraft"><div style="height:1800px">Synthetic workspace</div>'));
  app.use(express.static(path.join(__dirname, '../public')));
  const server = app.listen(0, '127.0.0.1'); await new Promise(r => server.once('listening', r));
  const browser = await puppeteer.launch({ executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || puppeteer.executablePath(), headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.evaluateOnNewDocument(() => {
      window.requests = []; window.replyMode = 'success';
      window.fetch = async (url, options = {}) => {
        requests.push({ url, method: options.method || 'GET', body: options.body });
        const json = body => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
        if (url === '/api/eden/chat') {
          if (window.holdReply) await new Promise(resolve => { window.releaseReply = resolve; });
          await new Promise(r => setTimeout(r, 100));
          if (replyMode === 'html') return new Response('<!DOCTYPE html><title>Gateway Timeout</title>', { status: 504, headers: { 'content-type': 'text/html' } });
          if (replyMode === 'quota') return new Response(JSON.stringify({ error: 'Eden provider quota is exhausted. Try again later.' }), { status: 503, headers: { 'content-type': 'application/json' } });
          return json({ reply: '<img src=x onerror="window.injected=true"> I can help with permitted navigation.' + '\n\nSynthetic response paragraph.'.repeat(40), brain: 'hermes-conversation' });
        }
        return json({});
      };
    });
    await page.goto('http://127.0.0.1:' + server.address().port + '/hermes-ui.html', { waitUntil: 'networkidle0' });
    assert.equal(await page.title(), 'Eden Brain');
    assert(await page.$('#edenBrainFace canvas'), 'existing Jarvis face is rendered');
    assert(await page.$('select[aria-label="Navigate workspace"]'), 'navigation uses keyboard-accessible dropdown');
    assert((await page.$$('details.brain-inspector')).length >= 3, 'advanced panels are collapsible');
    assert.equal(await page.evaluate(() => requests.some(r => r.method === 'POST')), false, 'loading the UI must not trigger chat, inference or commands');
    await page.type('#chatInput', 'git status');
    await page.click('#chatForm button[type=submit]');
    await page.evaluate(() => document.querySelector('#chatForm').dispatchEvent(new Event('submit', { cancelable: true })));
    await page.waitForFunction(() => document.querySelector('#chatBox').textContent.includes('I can help with permitted navigation.'));
    const posts = await page.evaluate(() => requests.filter(r => r.method === 'POST'));
    assert.deepEqual(posts.map(r => r.url), ['/api/eden/chat'], 'one submission; no shell or alternate agent');
    assert.equal(await page.evaluate(() => Boolean(window.injected || document.querySelector('#chatBox img'))), false, 'model output remains text');
    assert.equal(await page.$eval('#brainRunStatus', e => e.textContent), 'Ready');
    await page.evaluate(() => { replyMode = 'html'; });
    await page.type('#chatInput', 'check connection'); await page.click('#chatForm button[type=submit]');
    await page.waitForFunction(() => document.querySelector('#chatBox').textContent.includes('timed out (HTTP 504)'));
    assert.equal(await page.$eval('#brainRunStatus', e => e.textContent), 'Connection error');
    assert.equal(await page.evaluate(() => document.querySelector('#chatBox').textContent.includes("Unexpected token")), false);
    await page.evaluate(() => { replyMode = 'quota'; });
    await page.type('#chatInput', 'try again'); await page.click('#chatForm button[type=submit]');
    await page.waitForFunction(() => document.querySelector('#chatBox').textContent.includes('quota is exhausted'));
    for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
      await page.setViewport(viewport);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'no horizontal overflow');
      await page.screenshot({ path: path.join(process.env.TMPDIR || '/root/.hermes/cache/scratch', 'eden-brain-' + viewport.width + '.png'), fullPage: true });
    }
    // Real DOM and shipped CSS, synthetic history only; never fetch customer data.
    async function bounded(logSelector, formSelector) {
      const metrics = await page.evaluate(({ logSelector, formSelector }) => {
        const log = document.querySelector(logSelector), form = document.querySelector(formSelector);
        const r = form.getBoundingClientRect();
        return { height: log.clientHeight, full: log.scrollHeight, overflow: getComputedStyle(log).overflowY,
          top: r.top, bottom: r.bottom, viewport: innerHeight, horizontal: document.documentElement.scrollWidth > innerWidth };
      }, { logSelector, formSelector });
      assert(metrics.full > metrics.height + 100 && metrics.height > 40, 'long transcript scrolls internally: ' + JSON.stringify(metrics));
      assert.match(metrics.overflow, /auto|scroll/);
      assert(metrics.top >= 0 && metrics.bottom <= metrics.viewport + 2, 'composer is reachable: ' + JSON.stringify(metrics));
      assert.equal(metrics.horizontal, false, 'no horizontal page overflow');
    }
    async function fillHistory(selector, className) {
      await page.evaluate(({ selector, className }) => {
        const log = document.querySelector(selector);
        for (let i = 0; i < 50; i++) {
          const item = document.createElement('article'); item.className = className;
          item.textContent = 'Synthetic history ' + i + ': ' + 'Earlier message content. '.repeat(16); log.append(item);
        }
      }, { selector, className });
    }
    await fillHistory('#chatBox', 'msg eden');
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 640 }]) {
      await page.setViewport(viewport);
      await page.$eval('.chat-card', e => e.scrollIntoView({ block: 'start' }));
      await bounded('#chatBox', '#chatForm');
    }
    console.log('PASS: Brain bounded transcript and reachable composer at desktop and mobile.');
    async function scrollState(selector, position) {
      return page.$eval(selector, (log, position) => {
        if (position === 'latest') log.scrollTop = log.scrollHeight;
        else if (typeof position === 'number') log.scrollTop = position;
        log.dispatchEvent(new Event('scroll'));
        return { top: log.scrollTop, gap: log.scrollHeight - log.clientHeight - log.scrollTop };
      }, position);
    }
    async function sendBrain() {
      await page.evaluate(() => {
        replyMode = 'success'; document.querySelector('#chatInput').value = 'Synthetic scroll check';
        document.querySelector('#chatForm').requestSubmit();
      });
      await page.waitForFunction(() => !document.querySelector('#brainSendBtn').disabled);
    }
    await scrollState('#chatBox', 450);
    await sendBrain();
    assert(Math.abs((await scrollState('#chatBox')).top - 450) < 2, 'Brain reply preserves older-message reading position');
    await page.waitForSelector('#brainJumpLatest:not([hidden])');
    await page.click('#brainJumpLatest');
    assert((await scrollState('#chatBox')).gap < 2, 'Brain jump reaches latest');
    assert(await page.$eval('#brainJumpLatest', e => e.hidden), 'Brain jump hides at latest');
    await scrollState('#chatBox', 1e9);
    await page.$eval('#chatBox', log => { log.scrollTop -= 40; log.dispatchEvent(new Event('scroll')); });
    await sendBrain();
    assert((await scrollState('#chatBox')).gap < 2, 'Brain follows a reply when near bottom');
    await page.evaluate(() => {
      window.holdReply = true;
      document.querySelector('#chatInput').value = 'Synthetic delayed response'; document.querySelector('#chatForm').requestSubmit();
    });
    await page.waitForFunction(() => Boolean(window.releaseReply));
    await scrollState('#chatBox', 620);
    await page.evaluate(() => { holdReply = false; releaseReply(); delete window.releaseReply; });
    await page.waitForFunction(() => !document.querySelector('#brainSendBtn').disabled);
    assert(Math.abs((await scrollState('#chatBox')).top - 620) < 2, 'scrolling up during inference cancels following');
    console.log('PASS: Brain preserves reading position, near-bottom following and jump-to-latest.');
    await page.goto('http://127.0.0.1:' + server.address().port + '/hub', { waitUntil: 'networkidle0' });
    await page.waitForFunction(() => Boolean(window.EdenConsole && window.EdenWorkspace));
    await fillHistory('.edc-log', 'edc-msg edc-bot');
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 640 }]) {
      await page.setViewport(viewport);
      await page.$eval('.edc-panel', e => e.scrollIntoView({ block: 'start' }));
      await bounded('.edc-log', '.edc-form');
    }
    console.log('PASS: Hub conversation is bounded on desktop/mobile with reachable composer.');
    await scrollState('.edc-log', 'latest');
    await page.$eval('.edc-log', log => { log.scrollTop -= 40; log.dispatchEvent(new Event('scroll')); });
    await page.evaluate(() => EdenConsole.send('help'));
    assert((await scrollState('.edc-log')).gap < 2, 'console follows new message when near latest');
    await scrollState('.edc-log', 470);
    await page.evaluate(() => EdenConsole.send('help'));
    assert(Math.abs((await scrollState('.edc-log')).top - 470) < 2, 'console preserves reading position');
    await page.waitForSelector('.edc-latest:not([hidden])');
    await page.click('.edc-latest');
    assert((await scrollState('.edc-log')).gap < 2, 'console jump reaches latest');
    await page.evaluate(() => {
      window.holdReply = true;
      window.pendingScrollReply = EdenConsole.send('Explain synthetic scroll behavior?');
    });
    await page.waitForFunction(() => Boolean(window.releaseReply));
    await scrollState('.edc-log', 640);
    await page.evaluate(() => { holdReply = false; releaseReply(); delete window.releaseReply; });
    await page.evaluate(() => pendingScrollReply);
    assert(Math.abs((await scrollState('.edc-log')).top - 640) < 2, 'console response replacement preserves reading during inference');
    assert.equal(await page.evaluate(() => Boolean(window.injected || document.querySelector('.edc-log img'))), false, 'console renderer remains tool-safe text/markdown');
    await page.evaluate(() => EdenWorkspace.navigate('/fixture-workspace'));
    await page.waitForFunction(() => document.querySelector('iframe[data-eden-app]')?.contentDocument?.querySelector('#workspaceDraft'));
    await page.evaluate(() => {
      const frame = document.querySelector('iframe[data-eden-app]');
      frame.contentDocument.querySelector('#workspaceDraft').value = 'Keep synthetic draft';
      window.originalFrameDocument = frame.contentDocument;
      window.scrollTo(0, 400); window.workspaceScroll = scrollY;
      EdenConsole.open();
    });
    await page.waitForFunction(() => EdenWorkspace.conversation());
    assert((await scrollState('.edc-log')).gap < 2, 'opening console starts at latest');
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 640 }]) {
      await page.setViewport(viewport);
      await bounded('.edc-log', '.edc-form');
    }
    await scrollState('.edc-log', 300);
    await page.evaluate(() => EdenConsole.close());
    await page.waitForFunction(() => Math.abs(scrollY - workspaceScroll) < 3);
    await page.evaluate(() => EdenConsole.open());
    assert((await scrollState('.edc-log')).gap < 2, 'reopening console resets to latest');
    await page.evaluate(() => EdenConsole.close());
    await page.waitForFunction(() => Math.abs(scrollY - workspaceScroll) < 3);
    assert.equal(await page.evaluate(() => {
      const doc = document.querySelector('iframe[data-eden-app]').contentDocument;
      return doc === originalFrameDocument && doc.querySelector('#workspaceDraft').value === 'Keep synthetic draft';
    }), true, 'conversation does not reload workspace or lose draft');
    assert.equal(await page.evaluate(() => requests.some(r => r.method === 'POST' && r.url !== '/api/eden/chat')), false, 'scrolling/opening/jump never invokes tools');
    console.log('PASS: Console follow/reading/jump/latest-on-reopen and embedded workspace draft/scroll restoration.');
    // Return to Brain for the pre-existing keyboard inspector check.
    await page.goto('http://127.0.0.1:' + server.address().port + '/hermes-ui.html', { waitUntil: 'networkidle0' });
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await page.$eval('details.brain-inspector summary', e => e.focus()); await page.keyboard.press('Enter');
    assert.equal(await page.$eval('details.brain-inspector', e => e.open), true, 'inspectors open by keyboard');
    assert.deepEqual(errors, [], 'no browser JS errors');
    console.log('PASS: Brain UI face/dropdown/inspectors; safe single-submit chat, HTML/quota errors, keyboard and desktop/mobile layout. Browser responses here are controlled test fixtures, not live inference.');
  } finally { await browser.close(); await new Promise(r => server.close(r)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
