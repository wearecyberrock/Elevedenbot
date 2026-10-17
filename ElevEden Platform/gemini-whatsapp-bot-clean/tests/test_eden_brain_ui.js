'use strict';
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer');
(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || puppeteer.executablePath(), headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => {});
    await page.setContent('<html></html>');
    await page.evaluate(() => {
      window.requests = [];
      window.fetch = async (url, options = {}) => {
        requests.push({ url, method: options.method || 'GET', body: options.body });
        const chat = url === '/api/eden/chat';
        return { ok: chat, json: async () => chat ? { reply: 'I can help with permitted navigation.', brain: 'hermes-conversation' } : {} };
      };
    });
    const html = fs.readFileSync(path.join(__dirname, '../public/hermes-ui.html'), 'utf8');
    await page.setContent(html, { waitUntil: 'domcontentloaded' });
    await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal(await page.evaluate(() => requests.some(r => r.method === 'POST')), false, 'loading the UI must not trigger chat, inference or commands');
    await page.type('#chatInput', 'git status');
    await page.click('#chatForm button[type=submit]');
    await page.waitForFunction(() => requests.some(r => r.method === 'POST'));
    const posts = await page.evaluate(() => requests.filter(r => r.method === 'POST'));
    assert.deepEqual(posts.map(r => r.url), ['/api/eden/chat'], 'chat must not also dispatch a shell or an alternate agent');
    await page.waitForFunction(() => document.querySelector('#chatBox').textContent.includes('I can help with permitted navigation.'));
    for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
      await page.setViewport(viewport);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'no horizontal overflow');
      await page.screenshot({ path: path.join(process.env.TMPDIR || '/root/.hermes/cache/scratch', 'eden-brain-' + viewport.width + '.png'), fullPage: true });
    }
    console.log('PASS: Brain UI chat uses only clearance-aware Eden, no implicit shell, no unsolicited inference; desktop/mobile render without overflow.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
