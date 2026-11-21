// AppFlowy's own GUI inside Assimilis (owner, 2026-11-21: "if they have an already existing GUI, use it; that is law").
// Needs AppFlowy's stack running (webui/deployment/assimilis-real-apps/appflowy) behind its nginx site, and the
// Assimilis server started with ASSIMILIS_APPFLOWY_FULL_URL pointing at that site.
//   BASE=http://127.0.0.1:8790 AF_EMAIL=... AF_PASSWORD=... node tests/browser_appflowy_e2e.mjs [screenshot dir]
// Checks: the AppFlowy navbar tab frames AppFlowy's real GUI; signing in there opens the workspace and its page tree;
// the AppFlowy object on the canvas, expanded, shows the same real GUI.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = (process.env.BASE || 'http://127.0.0.1:8790').replace(/\/$/, '');
const SHOTS = process.argv[2] || '/tmp';
let failed = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) failed += 1; };
const browser = await chromium.launch();
try {
  const page = await (await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1400, height: 880 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.evaluate(() => window.AssimilisShell.open('appflowy'));
  await page.waitForTimeout(4000);
  const af = page.frames().find((f) => /:8447\//.test(f.url()));
  check(!!af, 'the AppFlowy tab frames AppFlowy\'s own GUI: ' + (af ? af.url() : 'none'));
  if (af) {
    await af.waitForSelector('input', { timeout: 15000 });
    await af.locator('input').first().fill(process.env.AF_EMAIL || 'owner@assimilis.local');
    await af.click('text=Continue with password');
    await af.waitForSelector('input[type="password"]', { timeout: 15000 });
    await af.locator('input[type="password"]').first().fill(process.env.AF_PASSWORD || 'test-only-owner-pw');
    await af.press('input[type="password"]', 'Enter');
    await page.waitForTimeout(9000);
    const text = await af.locator('body').innerText();
    check(/My Workspace/.test(text) && /General/.test(text), 'signed in inside the tab: the workspace and its page tree show');
    await page.screenshot({ path: SHOTS + '/appflowy-tab.png' });
  }
  await page.evaluate(() => window.AssimilisShell.open('canvas'));
  await page.waitForTimeout(3000);
  const canvas = page.frames().find((f) => /\/world$/.test(new URL(f.url()).pathname) && !f.url().includes('solo'));
  await canvas.evaluate(async () => {
    const o = await window.AssimilisWorld.spawnPlugin('appflowy');
    window.AssimilisWorld.toggleMaximize(o.id);
  });
  await page.waitForTimeout(3000);
  const inner = canvas.childFrames().find((f) => /:8447\//.test(f.url()));
  check(!!inner, 'the AppFlowy object, expanded, shows AppFlowy\'s own GUI: ' + (inner ? inner.url() : 'none'));
  await page.screenshot({ path: SHOTS + '/appflowy-object.png' });
  check(!errors.length, 'no page errors: ' + errors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
