// Browser test: launch a bot from the Business instances page (company + logo), see branding + customers panels.
// Set PUPPETEER_EXECUTABLE_PATH if Chromium is not at /usr/bin/chromium.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const EventEmitter = require('events');
const express = require('express');
const http = require('http');
const sharp = require('sharp');
const puppeteer = require('puppeteer-core');
const { InstanceService } = require('../modules/instances/instanceService');
const { setupInstances } = require('../modules/instances/routes');
process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || 'test-gemini';

class Phone extends EventEmitter { constructor(c) { super(); this.config = c; } async initialize() { this.emit('qr', 'qr-' + this.config.id); } async destroy() {} async sendMessage() { return { id: { _serialized: 'X' } }; } async setDisplayName() { return true; } async setProfilePicture() { return true; } }
(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'launch-ui-'));
  const service = new InstanceService({ root, clientFactory: c => new Phone(c), providerFactory: () => ({ status: () => [], complete: async () => ({ text: 'hi' }) }) });
  const app = express(); setupInstances(app, { service });
  app.use('/eden', express.static(path.join(__dirname, '..', 'public', 'eden')));
  app.get('/api/auth/me', (req, res) => res.json({ role: 'admin', username: 'admin' }));
  const server = http.createServer(app); await new Promise(r => server.listen(0, r));
  const logo = path.join(root, 'logo.png');
  await sharp({ create: { width: 400, height: 400, channels: 4, background: '#e8a33d' } }).png().toFile(logo);
  const exe = process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/chromium';
  const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 900 });
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/instances/`, { waitUntil: 'networkidle0' });
    await page.waitForSelector('#launchBtn');
    await page.waitForFunction(() => !document.querySelector('.eden-sys'), { timeout: 15000 }); // Eden's start-up runs first
    await page.click('#launchBtn'); await page.waitForSelector('#launchModal[open]');
    await page.type('#launchModal input[maxlength="80"]', 'Eleveden Media Marketing');
    await page.select('#launchModal select', 'marketing');
    await (await page.$('#launchModal input[type=file]')).uploadFile(logo);
    await page.waitForSelector('#launchModal .lx-logo img');
    await page.evaluate(() => { const t = [...document.querySelectorAll('#launchModal textarea')]; t[1].value = 'Social media management - $45,000 JMD / month'; });
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '/launch-modal.png' });
    await page.evaluate(() => { document.querySelector('#launchModal input[type=checkbox]').checked = false; });
    await page.click('#launchModal button[type=submit]');
    await page.waitForFunction(() => document.querySelector('#heading')?.textContent.includes('Eleveden Media Marketing'), { timeout: 8000 });
    await page.waitForFunction(() => !document.querySelector('#brandCard').hidden && !document.querySelector('#customersCard').hidden);
    await page.waitForFunction(() => !document.querySelector('#brandCard img').hidden, { timeout: 5000 });
    const text = await page.evaluate(() => ({ brand: document.querySelector('#brandCard').innerText, cust: document.querySelector('#customersCard').innerText, playbook: document.querySelector('#playbook').value, csv: document.querySelector('#customersCard a').getAttribute('href') }));
    assert(text.brand.includes('Eleveden Media Marketing') && /not applied/.test(text.brand));
    assert(/0 customers logged/.test(text.cust)); assert(text.playbook.includes('Social media management') && text.playbook.includes('Eleveden Media Marketing'));
    assert.strictEqual(text.csv, '/api/instances/eleveden-media-marketing/customers.csv');
    assert(service.logo('eleveden-media-marketing').length > 1000);
    assert.deepStrictEqual(errors, [], errors.join('\n'));
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '/after-launch.png', fullPage: true });
    console.log('PASS: Launch dialog creates a branded bot with logo; branding and customer-spreadsheet panels appear without page errors.');
  } finally { await browser.close(); server.close(); }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
