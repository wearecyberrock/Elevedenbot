// DAOP2 step 1: the agent navbar in a real browser.
// Run against a started Assimilis server:  BASE=http://127.0.0.1:8790 node tests/browser_agent_navbar_e2e.mjs
// Checks: the bar draws; each tab gets its own frame; a tab keeps its state while you use others; solo tabs never
// touch the main canvas; the Core's "Canvas" button switches the bar; the home page never nests inside a tab;
// phone width has no sideways page scroll.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const BASE = (process.env.BASE || 'http://127.0.0.1:8790').replace(/\/$/, '');
let failed = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) failed += 1; };
// Open a tab the way a person would: the bar's tab, or, while an object is expanded and the bar is hidden, the
// drop-down menu behind the handle at the top (owner, 2026-11-21).
let page;
async function tab(id) {
  if (await page.$eval('#asBar', (b) => getComputedStyle(b).display !== 'none')) return page.click('#as-tab-' + id);
  if (await page.$eval('#asDropMenu', (m) => m.hidden)) await page.click('#asDropHandle');
  return page.click('.as-drop-item[data-tab="' + id + '"]');
}

const browser = await chromium.launch();
try {
  page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);

  const tabs = await page.evaluate(() => window.AssimilisShell && window.AssimilisShell.tabs());
  check(Array.isArray(tabs) && tabs[0] === 'assimilis' && tabs[1] === 'canvas' && !tabs.includes('hermes'), 'the bar has the agreed tabs');

  const canvas = page.frames().find((f) => /\/world$/.test(new URL(f.url()).pathname) && !f.url().includes('solo'));
  check(!!canvas, 'the Canvas tab frames the World');
  await canvas.fill('#cmdInput', 'kept-draft');

  for (const t of ['assimilis', 'opencode', 'bothq']) {
    await tab(t);
    await page.waitForTimeout(2500);
  }
  check(page.frames().some((f) => f.url().includes('solo=core')), 'Assimilis opens the Core on its own');
  // Unified one-app mode (owner, v0.50.14): with no full OpenCode app running, the tab opens the built-in one directly.
  await tab('opencode');
  await page.waitForTimeout(2500);
  const ocFull = page.frames().some((f) => f.url().includes(':8443'));
  check(ocFull || page.frames().some((f) => f.url().includes('solo=opencode')), 'OpenCode opens its full app, or the built-in one when the full app is not running');

  await tab('canvas');
  check(await canvas.inputValue('#cmdInput') === 'kept-draft', 'the Canvas tab kept its draft while other tabs were used');

  const main = await page.evaluate(() => JSON.parse(localStorage.getItem('assimilis_world_canvases_index_v1') || '[]').map((c) => c.id));
  check(!main.some((id) => String(id).startsWith('solo-')), 'the main canvas list has no solo canvases');

  await tab('assimilis');
  const core = page.frames().find((f) => f.url().includes('solo=core'));
  await core.evaluate(() => window.AssimilisWorld.depth('canvas'));
  await page.waitForTimeout(300);
  check(await page.evaluate(() => window.AssimilisShell.current()) === 'canvas', "the Core's Canvas button switches the bar");

  await canvas.evaluate(() => { const f = document.createElement('iframe'); f.src = '/'; document.body.appendChild(f); });
  await page.waitForTimeout(2500);
  check(page.frames().some((f) => f.parentFrame() === canvas && /\/world$/.test(new URL(f.url()).pathname)), 'the home page loaded inside a tab becomes the World, not a second bar');
  // Shortcuts, status dots, notices, and the desktop's window.AssimilisWorld (2026-11-21).
  await page.keyboard.press('Alt+3');
  check(await page.evaluate(() => window.AssimilisShell.current()) === 'memory', 'Alt+3 opens the third tab (Memory)');
  await canvas.focus('#cmdInput');
  await canvas.press('#cmdInput', 'Alt+2');
  check(await page.evaluate(() => window.AssimilisShell.current()) === 'canvas', 'Alt+2 works from inside a tab too');
  check(await page.evaluate(() => typeof (window.AssimilisWorld && window.AssimilisWorld.getState) === 'function'),
    'the bar page answers window.AssimilisWorld with the Canvas tab\'s World (the desktop app calls it)');
  await canvas.evaluate(() => { const o = window.AssimilisWorld.spawnObject('ai'); o.busy = true; });
  await page.evaluate(() => window.AssimilisShell.paintStatus());
  check(await page.$eval('#as-tab-canvas', (b) => b.classList.contains('is-working')), 'a working tab shows a green dot');
  await tab('assimilis');
  await canvas.evaluate(() => window.parent.postMessage({ assimilisShell: 'notice', text: 'Brain sent a reply to Ana in Auto mode' }, location.origin));
  await page.waitForTimeout(300);
  check(await page.$eval('#as-tab-canvas', (b) => b.classList.contains('needs-you')) && (await page.$eval('.as-toast', (t) => t.textContent)).includes('Auto mode'),
    'an Auto send shows a notice and marks its tab until it is opened');
  await tab('canvas');
  await page.evaluate(() => window.AssimilisShell.paintStatus());
  check(!(await page.$eval('#as-tab-canvas', (b) => b.classList.contains('needs-you'))), 'opening the tab clears the mark');
  await canvas.evaluate(() => { window.AssimilisWorld.getState().objects.forEach((o) => { o.busy = false; }); });
  check(errors.length === 0, 'no page errors: ' + errors.join(' | '));

  const phone = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage();
  await phone.goto(BASE + '/', { waitUntil: 'networkidle' });
  await phone.evaluate(() => window.AssimilisShell.open('quantgent'));
  await phone.waitForTimeout(1500);
  check(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'phone width: no sideways page scroll');
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
