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
  const app = express(); app.use(express.static(path.join(__dirname, '../public')));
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
          await new Promise(r => setTimeout(r, 100));
          if (replyMode === 'html') return new Response('<!DOCTYPE html><title>Gateway Timeout</title>', { status: 504, headers: { 'content-type': 'text/html' } });
          if (replyMode === 'quota') return new Response(JSON.stringify({ error: 'Eden provider quota is exhausted. Try again later.' }), { status: 503, headers: { 'content-type': 'application/json' } });
          return json({ reply: '<img src=x onerror="window.injected=true"> I can help with permitted navigation.', brain: 'hermes-conversation' });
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
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await page.$eval('details.brain-inspector summary', e => e.focus()); await page.keyboard.press('Enter');
    assert.equal(await page.$eval('details.brain-inspector', e => e.open), true, 'inspectors open by keyboard');
    assert.deepEqual(errors, [], 'no browser JS errors');
    console.log('PASS: Brain UI face/dropdown/inspectors; safe single-submit chat, HTML/quota errors, keyboard and desktop/mobile layout. Browser responses here are controlled test fixtures, not live inference.');
  } finally { await browser.close(); await new Promise(r => server.close(r)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
