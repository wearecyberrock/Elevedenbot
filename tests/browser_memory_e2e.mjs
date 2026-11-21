// Assimilis Memory in a real browser (owner, 2026-11-21: "make it actually have functions").
// Run against a started Assimilis server:  BASE=http://127.0.0.1:8790 node tests/browser_memory_e2e.mjs [screenshot dir]
// Checks: the Memory tab opens one Memory object; the vault's notes list, open, link, search, get made and saved; the
// Obsidian link points at the same note; USER.md saves on the server; a goal lands on Angel's board; phone width fits.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
let failed = 0;
(async () => {
  const NAME = 'From the browser ' + Date.now();
  const B = (process.env.BASE || 'http://127.0.0.1:8790').replace(/\/$/, '');
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  p.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'Inbox/' + NAME : undefined));
  await p.goto(B + '/world?solo=memory', { waitUntil: 'networkidle' }); await p.waitForTimeout(3500);
  const ok = (c, w) => { console.log((c ? 'ok   ' : 'FAIL ') + w); if (!c) failed += 1; };
  await p.waitForTimeout(2500); ok(await p.locator('.mem-tabs').count() === 1, 'Memory opens as the solo tab, once: ' + await p.locator('.mem-tabs').count());
  await p.waitForSelector('.mem-file', { state: 'attached', timeout: 15000 }); await p.waitForTimeout(800);
  ok(await p.locator('.mem-file').count() > 20, 'the vault tree lists notes: ' + await p.locator('.mem-file').count());
  ok((await p.locator('.mem-note').innerText()).includes('Assimilis'), 'Assimilis.md opens first');
  await p.locator('.mem-link').first().click(); await p.waitForTimeout(800);
  ok((await p.locator('.mem-note-head strong').innerText()) !== 'Assimilis', 'a [[link]] opens that note: ' + await p.locator('.mem-note-head strong').innerText());
  await p.screenshot({ path: (process.argv[2] || '/tmp') + '/mem-notes.png' }); ok(!(await p.locator('.mem-note').innerText()).includes('# Assimilis'), 'headings render');
  await p.fill('.mem-side-tools input', 'COMP2140'); await p.press('.mem-side-tools input', 'Enter'); await p.waitForTimeout(800);
  ok(await p.locator('.mem-hit').count() > 0, 'search finds notes: ' + await p.locator('.mem-hit').count());
  await p.locator('.mem-side-tools button').click(); await p.waitForTimeout(1000);
  ok(await p.locator('.mem-editor').count() === 1, 'New note opens in the editor');
  await p.fill('.mem-editor', '# From the browser\n\nLinks to [[Assimilis]].\n');
  await p.click('text=Save'); await p.waitForTimeout(1000);
  ok((await p.locator('.mem-note').innerText()).includes('Links to'), 'Save writes and shows the note');
  ok(await p.locator('a[href="obsidian://open?vault=assimilis-memory&file=Inbox%2F' + encodeURIComponent(NAME) + '"]').count() === 1, 'Open in Obsidian points at the same note');
  await p.click('.mem-tabs >> text=Agent memory'); await p.waitForSelector('.mem-agent-text');
  ok(await p.locator('.mem-agent-text').count() === 3, 'Agent memory: USER, MEMORY, SOUL editors');
  await p.fill('#' + (await p.locator('.mem-agent-text').first().getAttribute('id')), 'The owner likes short answers.');
  await p.locator('.mem-card-head >> text=Save').first().click(); await p.waitForTimeout(800);
  const r = await p.evaluate(async () => (await fetch('/api/memory')).json());
  ok(r.user === 'The owner likes short answers.', 'USER.md saved on the server');
  await p.click('.mem-tabs >> text=Coordination'); await p.waitForSelector('.mem-board', { timeout: 15000 });
  await p.fill('textarea[id^="mem-goal-"]', 'Make the memory searchable from chat'); await p.click('text=Give goal'); await p.waitForTimeout(1500);
  ok((await p.locator('.mem-task.goal').first().innerText()).includes('Make the memory searchable'), 'a goal lands on the Angel board');
  await p.screenshot({ path: (process.argv[2] || '/tmp') + '/mem-coord.png' });
  await p.click('.mem-tabs >> text=Memory stores'); await p.waitForTimeout(1200);
  ok(await p.locator('.mem-shell').count() === 1, 'Memory stores tab renders');
  ok(!errs.length, 'no page errors ' + errs.slice(0, 3).join(' | '));
  await p.setViewportSize({ width: 390, height: 800 }); await p.click('.mem-tabs >> text=Notes'); await p.waitForTimeout(800);
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'phone width: no sideways scroll');
  await b.close();
  process.exit(failed ? 1 : 0);
})();
