// The Projects workspace (OpenProject · Assimilis Full Workspace), end to end in a real browser.
// Run against a started Assimilis server:  BASE=http://127.0.0.1:8790 node tests/browser_projects_e2e.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const BASE = (process.env.BASE || 'http://127.0.0.1:8790').replace(/\/$/, '');
let failed = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) failed += 1; };

const browser = await chromium.launch();
try {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => d.accept());
  const state = async () => p.evaluate(async () => { const r = await (await fetch('/api/world/projects', { method: 'POST', headers: { 'Content-Type': 'application/json',
    'X-Hermes-CSRF-Token': (window.__HERMES_CONFIG__ || {}).csrfToken || '' }, body: JSON.stringify({ op: 'state' }) })).json(); return r.state || r; });
  await p.goto(BASE + '/projects', { waitUntil: 'networkidle' });
  await p.waitForTimeout(1000);
  check(await p.$eval('#root', (r) => r.children.length > 0), 'the workspace draws (it was blank)');

  const name = 'E2E project ' + Date.now();
  await p.fill('#f-proj-name', name); await p.click('[data-act="proj-save"]'); await p.waitForTimeout(500);
  const projId = (await state()).projects.find((x) => x.name === name).id;
  await p.selectOption('#f-proj-pick', projId); await p.waitForTimeout(200);
  await p.fill('#f-wptitle', 'Design checkout'); await p.selectOption('#f-wpprio', 'high'); await p.fill('#f-wpassign', 'Ana');
  await p.fill('#f-wpstart', '2026-11-23'); await p.fill('#f-wpdue', '2026-11-27'); await p.click('[data-act="wp-save"]'); await p.waitForTimeout(500);
  const opts = await p.$$eval('select[data-act="wp-status"] option', (o) => o.map((x) => x.value));
  check(JSON.stringify(opts) === JSON.stringify((await state()).statuses), 'status choices are the server\'s own');
  await p.selectOption('select[data-act="wp-status"]', 'on_hold'); await p.waitForTimeout(500);
  let s = await state();
  const wp = s.packages.find((w) => w.project === projId);
  check(wp && wp.status === 'on_hold' && wp.priority === 'high' && wp.start === '2026-11-23' && wp.due === '2026-11-27', 'a work package keeps its status, priority, start and due');
  check(await p.$('.bz-pill.warn') !== null, 'the critical path shows');

  await p.click('[data-act="tab"][data-tab="sprints"]');
  await p.fill('#f-spname', 'Sprint 1'); await p.fill('#f-spstart', '2026-11-23'); await p.fill('#f-spend', '2026-12-04'); await p.click('[data-act="sprint-save"]'); await p.waitForTimeout(500);
  await p.fill('#f-vername', 'v1.0'); await p.fill('#f-verdue', '2026-12-15'); await p.click('[data-act="ver-save"]'); await p.waitForTimeout(500);
  s = await state();
  check(s.sprints.some((x) => x.project === projId && x.name === 'Sprint 1') && s.versions.some((x) => x.project === projId && x.name === 'v1.0'), 'sprints and releases can be added');

  await p.click('[data-act="tab"][data-tab="time"]');
  await p.fill('#f-thours', '2.5'); await p.fill('#f-tdate', '2026-11-23'); await p.fill('#f-twho', 'Ana'); await p.click('[data-act="time-save"]'); await p.waitForTimeout(500);
  check((await p.textContent('table.bz-table tbody')).includes('2026-11-23'), 'logged time shows, with its day');
  await p.click('[data-act="time-delete"]'); await p.waitForTimeout(500);
  check(!(await state()).times.some((t) => t.package === wp.id), 'a time entry can be deleted');
  check(errors.length === 0, 'no page errors: ' + errors.join(' | '));
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
