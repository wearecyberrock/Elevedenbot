// Expand means expand (owner, 2026-11-21), in a real browser.
// Run against a started Assimilis server:  BASE=http://127.0.0.1:8790 node tests/browser_expand_e2e.mjs [screenshot dir]
// Checks: an expanded object fills the whole window and the navbar goes; one handle at the top opens a drop-down menu
// of the tabs (no second bar); choosing a tab works; the pin keeps the menu open and is remembered; "Leave full view"
// brings the bar back; a tab that is one object (Memory) is expanded and has no "Leave"; phone width fits.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = (process.env.BASE || 'http://127.0.0.1:8790').replace(/\/$/, '');
const SHOTS = process.argv[2] || '/tmp';
let failed = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) failed += 1; };
const browser = await chromium.launch();
try {
  const page = await (await browser.newContext({ viewport: { width: 1400, height: 860 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.evaluate(() => { try { localStorage.removeItem('assimilis_expand_menu_pinned'); } catch (_) {} window.AssimilisShell.open('canvas'); });
  await page.waitForTimeout(3500);
  const canvas = page.frames().find((f) => /\/world$/.test(new URL(f.url()).pathname) && !f.url().includes('solo'));
  const id = await canvas.evaluate(() => window.AssimilisWorld.spawnObject('note').id);
  await canvas.evaluate((i) => window.AssimilisWorld.toggleMaximize(i), id);
  await page.waitForTimeout(800);
  check(await page.evaluate(() => document.documentElement.classList.contains('as-expanded')), 'expanding an object tells the bar');
  check(await page.$eval('#asBar', (b) => getComputedStyle(b).display === 'none'), 'the navbar is gone while expanded');
  const box = await page.$eval('#as-pane-canvas iframe', (f) => { const r = f.getBoundingClientRect(); return [r.top, r.height, innerHeight]; });
  check(box[0] === 0 && box[1] === box[2], 'the tab takes the whole window height: ' + box.join(','));
  const obj = await canvas.$eval('.obj.maximized', (o) => { const r = o.getBoundingClientRect(); return [r.left, r.top, Math.round(r.width), innerWidth]; });
  check(obj[0] === 0 && obj[1] === 0 && obj[2] === obj[3], 'the object is edge to edge: ' + obj.join(','));
  check(await page.$eval('#asDropMenu', (m) => m.hidden), 'the menu starts closed (not pinned)');
  await page.click('#asDropHandle');
  check(await page.$$eval('#asDropMenu .as-drop-item', (b) => b.length) >= 10, 'the handle opens a drop-down menu of every tab');
  check(await page.$eval('.as-drop-item.on', (b) => b.dataset.tab) === 'canvas', 'the current tab is marked');
  await page.screenshot({ path: SHOTS + '/expand-menu.png' });
  await page.click('.as-drop-item[data-tab="memory"]');
  await page.waitForTimeout(3500);
  check(await page.evaluate(() => window.AssimilisShell.current()) === 'memory', 'choosing a tab in the menu opens it');
  check(await page.$eval('#asDropMenu', (m) => m.hidden), 'unpinned, the menu closes after choosing');
  check(await page.evaluate(() => window.AssimilisShell.expanded()), 'the Memory tab (one object) is expanded too');
  await page.click('#asDropHandle');
  check(!(await page.$('.as-drop-act[data-act="leave"]')), 'a one-object tab has no "Leave full view"');
  await page.click('.as-drop-act[data-act="pin"]');
  await page.mouse.click(60, 780);                          // an empty spot, away from the menu
  await page.waitForTimeout(300);
  check(!(await page.$eval('#asDropMenu', (m) => m.hidden)), 'pinned, the menu stays open when you click elsewhere');
  await page.screenshot({ path: SHOTS + '/expand-pinned.png' });
  await page.click('.as-drop-item[data-tab="canvas"]');
  await page.waitForTimeout(800);
  check(!(await page.$eval('#asDropMenu', (m) => m.hidden)), 'pinned, it stays open after switching tabs');
  await page.reload({ waitUntil: 'networkidle' });
  check(await page.evaluate(() => localStorage.getItem('assimilis_expand_menu_pinned')) === '1', 'the pin is remembered');
  await page.evaluate(() => window.AssimilisShell.open('canvas'));
  await page.waitForTimeout(3500);
  const canvas2 = page.frames().find((f) => /\/world$/.test(new URL(f.url()).pathname) && !f.url().includes('solo'));
  await canvas2.evaluate(() => { const o = window.AssimilisWorld.spawnObject('note'); window.AssimilisWorld.toggleMaximize(o.id); });
  await page.waitForTimeout(800);
  check(!(await page.$eval('#asDropMenu', (m) => m.hidden)), 'pinned, the menu opens by itself on expand');
  await page.click('.as-drop-act[data-act="pin"]');
  await page.click('.as-drop-act[data-act="leave"]');
  await page.waitForTimeout(800);
  check(!(await page.evaluate(() => document.documentElement.classList.contains('as-expanded'))), '"Leave full view" exits expanded mode');
  check(await page.$eval('#asDrop', (d) => getComputedStyle(d).display !== 'none'), 'the Canvas keeps its top drop-down handle');
  check(await page.$eval('#asBar', (b) => getComputedStyle(b).display === 'none'), 'the long horizontal navbar stays hidden on Canvas');
  await page.setViewportSize({ width: 390, height: 800 });
  await page.evaluate(() => window.AssimilisShell.open('memory'));
  await page.waitForTimeout(2000);
  await page.click('#asDropHandle');
  const m = await page.$eval('#asDropMenu', (el) => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; });
  check(m, 'phone width: the menu fits on screen');
  await page.screenshot({ path: SHOTS + '/expand-phone.png' });
  check(!errors.length, 'no page errors: ' + errors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
