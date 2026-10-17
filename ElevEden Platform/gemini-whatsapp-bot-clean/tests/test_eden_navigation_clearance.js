'use strict';
const assert = require('assert/strict');
const path = require('path');
const puppeteer = require('puppeteer');
(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || puppeteer.executablePath(), headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    await page.setContent('<form id="prompt"><textarea></textarea><button type="submit">Send</button></form>');
    await page.evaluate(() => {
      window.fetch = async () => ({ ok: false, json: async () => ({}) });
      window.EdenCore = { create: () => ({ setState() {}, pulse() {} }) };
    });
    await page.addScriptTag({ path: path.join(__dirname, '../public/eden/console.js') });
    const setActor = (role, instances, workspaces = []) => page.evaluate(({ role, instances, workspaces }) => window.dispatchEvent(new CustomEvent('eden-workspaces-ready', { detail: { actor: { role, instances }, workspaces } })), { role, instances, workspaces });
    await setActor('staff', ['chappa'], [{ name: 'Chappa', bot: { id: 'chappa' }, accessible: true, url: '/bots/chappa/staff' }]);
    let reply = await page.evaluate(() => EdenConsole.handle('open chappa'));
    assert.equal(reply.url, '/bots/chappa/staff', 'assigned staff must navigate to their permitted bot view, not the admin shell');
    reply = await page.evaluate(() => EdenConsole.handle('open quantgent'));
    assert.equal(reply.tone, 'refuse', 'unknown specialist clearance fails closed');
    await setActor('owner', ['*']);
    reply = await page.evaluate(() => EdenConsole.handle('make a new bot'));
    assert.equal(reply.tone, 'refuse', 'client owner is not a platform administrator');
    reply = await page.evaluate(() => EdenConsole.handle('who are you'));
    assert.match(reply.text, /Eden/);
    assert(!reply.text.includes('Master') && !reply.text.includes('v0.22.2'), 'public identity stays natural and does not invent a runtime version');
    await setActor('admin', []);
    reply = await page.evaluate(() => EdenConsole.handle('open chappa'));
    assert.equal(reply.url, '/chappa/');
    console.log('PASS: real browser navigation respects staff/client/admin clearance and uses natural Eden identity.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
