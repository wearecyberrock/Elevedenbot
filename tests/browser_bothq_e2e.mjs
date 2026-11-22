// Bot HQ's own page (/bothq): the transcript is a scrolling box with the original's text styles, in a real browser.
//
//   NODE_PATH=<a folder with playwright> node tests/browser_bothq_e2e.mjs [screenshot dir]
//   CHROMIUM=/path/to/chrome-headless-shell uses a browser already on the machine; CHANNEL=chrome uses Google Chrome.
//   PYTHON=/path/to/python picks the Python that runs the server (default webui/.venv/bin/python).
//
// It starts everything itself and stops it at the end: the stand-in ComfyUI from webui/tests/test_comfyui.py
// (tests/comfyui_standin.py), so a bot can answer with a picture without a model or a GPU, and a real Assimilis server
// (webui/server.py) in a scratch state folder. Then, on /bothq:
//   1. a bot makes a picture; the saved team is then given a long chat after it (through /api/world/bothq, the
//      server's own store) with a reply that uses every kind of markdown, and the page is opened again;
//   2. the message box is on the page, the transcript is the box that scrolls and it ends at its last reply;
//   3. every class name in the transcript has a rule in the stylesheet, and a reply's text has the original's styles;
//   4. a reader who scrolled up stays where they are when the page is drawn again, and when a picture above loads late;
//   5. during a run the status block's motions are not started over by the once-a-second redraws, the reader at the
//      end stays at the end, the reader who scrolled up is not pulled down by the redraws or by the reply, and the
//      jump button takes them back;
//   6. at 390 px wide the message box and the transcript are on the page.
// The stand-in's "picture" is one small real PNG (64x36), so this checks the page, not what a model makes.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEBUI = path.resolve(HERE, '../webui');
const PYTHON = process.env.PYTHON || path.join(WEBUI, '.venv/bin/python');
const SHOTS = process.argv[2] || os.tmpdir();
let failed = 0;
const ok = (c, w) => { console.log((c ? 'ok   ' : 'FAIL ') + w); if (!c) failed += 1; return !!c; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const kids = [];

const freePort = () => new Promise((done) => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); });
});

async function startStandin() {
  const child = spawn(PYTHON, [path.join(HERE, 'comfyui_standin.py'), WEBUI], { stdio: ['ignore', 'pipe', 'inherit'] });
  kids.push(child);
  const [line] = await once(child.stdout, 'data');
  return JSON.parse(String(line).trim().split('\n')[0]);
}

async function startServer(comfy) {
  const port = await freePort();
  const state = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'assimilis-bothq-page-')));
  fs.mkdirSync(path.join(state, 'ws'));
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(COMFYUI_|HERMES_|ASSIMILIS_)/.test(k) && !['MUAPI_API_KEY', 'FAL_KEY'].includes(k)));
  Object.assign(env, {
    HERMES_WEBUI_PORT: String(port), HERMES_WEBUI_HOST: '127.0.0.1', HERMES_WEBUI_STATE_DIR: state, HERMES_HOME: state,
    HERMES_BASE_HOME: state, HERMES_CONFIG_PATH: path.join(state, 'config.yaml'), HERMES_WEBUI_DEFAULT_WORKSPACE: path.join(state, 'ws'),
    HERMES_WEBUI_PASSWORD: '', HERMES_WEBUI_TEST_NETWORK_BLOCK: '1', AWS_EC2_METADATA_DISABLED: 'true', HERMES_WEBUI_SKIP_ONBOARDING: '1',
    COMFYUI_BASE_URL: `http://127.0.0.1:${comfy}`,
  });
  const log = path.join(state, 'server.log');
  const out = fs.openSync(log, 'w');
  const child = spawn(PYTHON, [path.join(WEBUI, 'server.py')], { cwd: WEBUI, env, stdio: ['ignore', out, out] });
  kids.push(child);
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) {
    try { if ((await fetch(base + '/health')).status === 200) return { base, state, log }; } catch { /* not up yet */ }
    if (child.exitCode !== null) break;
    await sleep(500);
  }
  throw new Error('the server did not start: ' + fs.readFileSync(log, 'utf8').slice(-2000));
}

// A reply that uses every kind of markdown the page's reader knows (vendor/roamies/markdown.js).
const RICH = [
  '# Harbour plan',
  'First paragraph with **bold**, *italic*, `inline code` and a [link](https://example.com/harbour).',
  'Second paragraph, so the space between two blocks can be measured.',
  '- one\n- two\n- three',
  '1. first\n2. second',
  '> A quoted line.',
  '```\nconst kite = { colour: "red", line: 120 };\nconsole.log(kite);\n```',
  '| Boat | Berth | Leaves | Arrives | Notes that make this table far wider than any bubble can be |\n| --- | --- | --- | --- | --- |\n| Petrel | 4 | 06:10 | 09:45 | carriesthelonglineofkitesfortheharbourfestivalopeningandthesparesailsforthegannetandthepetrelaswell |\n| Gannet | 7 | 07:30 | 11:05 | spare sails |',
  '---',
  'Last paragraph.',
].join('\n\n');

const standin = await startStandin();
const control = async (what, body) => (await fetch(`http://127.0.0.1:${standin.control}${what}`, { method: 'POST', body: body ? JSON.stringify(body) : undefined })).json();
const srv = await startServer(standin.comfy);
const store = async (body) => (await fetch(srv.base + '/api/world/bothq', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
console.log(`     stand-in ComfyUI at 127.0.0.1:${standin.comfy}; Assimilis at ${srv.base}`);

const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : process.env.CHANNEL ? { channel: process.env.CHANNEL } : {});
try {
  const errs = [];
  // Pictures can be held back on their way to the page, so one can be made to load late.
  const gate = { hold: false, waiting: [] };
  const release = () => { gate.hold = false; gate.waiting.splice(0).forEach((go) => go()); };
  const open = async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => errs.push(e.message));
    await pg.route('**/api/media?**', async (route) => {
      if (gate.hold) await new Promise((go) => gate.waiting.push(go));
      await route.continue().catch(() => {});
    });
    return pg;
  };
  let hq = await open();
  const T = '#bothq-transcript';
  const PIC = `${T} .bubble.is-agent .hq-media--image img`;
  const loadedPics = () => hq.evaluate((sel) => [...document.querySelectorAll(sel)].filter((i) => i.complete && i.naturalWidth > 0).length, PIC);
  const say = async (text) => { await hq.fill('#bothq-input', text); await hq.press('#bothq-input', 'Enter'); };
  const frames = (n = 2) => hq.evaluate((k) => new Promise((done) => { const step = () => (k-- > 0 ? requestAnimationFrame(step) : done()); step(); }), n);
  // Where the transcript box is, what it shows and where the message box is.
  const look = () => hq.evaluate((sel) => {
    const t = document.querySelector(sel), box = t.getBoundingClientRect();
    const st = getComputedStyle(t);
    const c = document.querySelector('.composer').getBoundingClientRect();
    const input = document.querySelector('#bothq-input').getBoundingClientRect();
    const bubbles = [...t.querySelectorAll('.bubble')];
    const last = bubbles.length ? bubbles.at(-1).getBoundingClientRect() : null;
    return {
      overflowY: st.overflowY, top: t.scrollTop, height: t.scrollHeight, client: t.clientHeight, fromEnd: t.scrollHeight - t.scrollTop - t.clientHeight,
      box: { top: box.top, bottom: box.bottom, left: box.left, right: box.right },
      composer: { top: c.top, bottom: c.bottom, left: c.left, right: c.right }, input: { left: input.left, right: input.right, width: input.width },
      lastBottom: last ? last.bottom : null, lastTop: last ? last.top : null, bubbles: bubbles.length,
      page: { w: window.innerWidth, h: window.innerHeight, scrollH: document.documentElement.scrollHeight, scrollW: document.documentElement.scrollWidth },
    };
  }, T);
  const onPage = (r, v) => r.top >= 0 && r.bottom <= v.page.h + 0.5 && r.left >= 0 && r.right <= v.page.w + 0.5;

  // 1. A bot makes a picture, then the saved team gets a long chat after it.
  await hq.goto(srv.base + '/bothq', { waitUntil: 'networkidle' });
  await hq.waitForSelector('.pinned__tile');
  await hq.waitForTimeout(1200);
  await hq.click('.pinned__tile');                                         // the lead bot on its own, not the room
  const modelSelect = 'select[aria-label^="Model for "]';
  await hq.waitForSelector(modelSelect);
  await hq.selectOption(modelSelect, 'comfyui:flux-schnell');
  await hq.waitForFunction((sel) => document.querySelector(sel).value === 'comfyui:flux-schnell', modelSelect);
  await say('a kite over a harbour');
  await hq.waitForFunction((sel) => [...document.querySelectorAll(sel)].some((i) => i.complete && i.naturalWidth > 0), PIC, { timeout: 60000 }).catch(() => {});
  ok(await loadedPics() === 1, 'a bot set to a ComfyUI model answers with a picture, drawn in the transcript');
  await hq.waitForTimeout(1500);                                           // the page saves 0.4 s after a change
  await hq.context().close();                                              // so the page does not save over what is put next

  const saved = await store({ op: 'get', id: 'tab' });
  const team = saved.team;
  const lead = team.bots.find((b) => b.id === team.selectedBotId);
  const rows = team.transcripts[lead.id];
  const picRow = rows.find((r) => r.type === 'message' && r.sender === 'bot' && /api\/media\?path=/.test(r.text));
  ok(!!picRow && lead.model === 'comfyui:flux-schnell', `the server kept the chat with ${lead.name} and its picture reply`);
  const start = Date.now() - 6 * 3600 * 1000;
  rows.forEach((r, i) => { r.timestamp = start + i * 1000; });
  let at = start + 60 * 1000, n = 0;
  const add = (row) => { at += 20 * 1000; rows.push(Object.assign({ id: 'seed-' + (++n), timestamp: at }, row)); };
  const bot = (text) => add({ type: 'message', sender: 'bot', senderBotId: lead.id, senderName: lead.name, senderColor: lead.color, text });
  const PAIRS = 60;
  for (let i = 1; i <= PAIRS; i += 1) {
    if (i === 30) at += 2 * 3600 * 1000;                                   // a gap: a time divider
    add({ type: 'message', sender: 'user', text: `Question ${i}: what is the wind doing at berth ${i}?` });
    if (i === 20) {
      add({ type: 'tool-call', icon: 'terminal', label: 'Read the harbour log', status: 'done' });
      add({ type: 'tool-call', icon: 'terminal', label: 'Checked the tide table', status: 'done' });
    }
    bot(`Answer ${i}: steady from the south-west at berth ${i}.\n\nIt should hold until the evening tide, when the kites come down and the line is coiled away for the night.`);
    if (i % 10 === 0) bot(`A second reply straight after answer ${i}, so two bubbles sit in one group.`);
    if (i === 40) add({ type: 'event', label: 'The harbour master joined' });
    at += 60 * 1000;
  }
  add({ type: 'message', sender: 'user', text: 'Write the plan up.' });
  bot(RICH);
  add({ type: 'message', sender: 'user', text: 'And the last word?' });
  bot('THE LAST REPLY: fair winds.');
  const put = await store({ op: 'put', id: 'tab', team, rev: saved.rev });
  ok(put.rev === saved.rev + 1, `a chat of ${rows.length} rows was saved for ${lead.name} on the server`);

  // A browser that has not seen the picture yet, and is kept from getting it for now.
  hq = await open();
  gate.hold = true;
  await hq.goto(srv.base + '/bothq', { waitUntil: 'domcontentloaded' });
  await hq.waitForFunction((sel) => /THE LAST REPLY/.test((document.querySelector(sel) || {}).textContent || ''), T);
  await hq.waitForTimeout(1200);
  await frames(3);

  // 2. The message box is on the page, the transcript is the box that scrolls, and it ends at its last reply.
  let v = await look();
  const messages = rows.filter((r) => r.type === 'message').length;
  ok(v.bubbles === messages && messages > 2 * PAIRS, `the page draws the whole chat (${v.bubbles} bubbles for ${messages} messages)`);
  ok(onPage(v.composer, v) && v.page.scrollH <= v.page.h && v.page.scrollW <= v.page.w, `at ${v.page.w}x${v.page.h} the message box is on the page (it ends at ${Math.round(v.composer.bottom)} of ${v.page.h}) and the page itself does not scroll`);
  ok(v.overflowY === 'auto' && v.height > v.client + 3000 && v.box.bottom <= v.composer.top + 0.5, `the transcript is a box that scrolls: ${v.client} px tall, holding ${v.height} px, above the message box`);
  ok(v.fromEnd <= 1 && v.lastBottom !== null && v.lastBottom <= v.box.bottom + 0.5 && v.lastTop >= v.box.top, `it opens at its end, with the last reply in view (${Math.round(v.fromEnd)} px from the end)`);
  const markup = await hq.evaluate((sel) => {
    const t = document.querySelector(sel), wrap = t.parentElement, col = t.firstElementChild;
    return [wrap.className, t.className, col ? col.className : '', t.children.length].join(' | ');
  }, T);
  ok(markup === 'transcript-wrap | transcript | transcript__col | 1', `the markup is the original's: ${markup}`);
  await hq.screenshot({ path: path.join(SHOTS, 'bothq-1-desktop-end.png') });

  // 3. Every class name in the transcript has a rule, and a reply's text has the original's styles.
  const unruled = () => hq.evaluate((sel) => {
    const selectors = [];
    const walk = (list) => { for (const r of list) { if (r.selectorText) selectors.push(r.selectorText); if (r.cssRules) walk(r.cssRules); } };
    for (const s of document.styleSheets) { try { walk(s.cssRules); } catch (_) { /* a sheet from elsewhere */ } }
    const all = selectors.join('\n');
    const t = document.querySelector(sel), scope = t.closest('.transcript-wrap') || t;
    const names = new Set();
    [scope, ...scope.querySelectorAll('*')].forEach((el) => el.classList.forEach((c) => names.add(c)));
    // hq-media--image / --video / --audio / --file only say what kind of file a block holds
    return [...names].filter((c) => !/^hq-media--/.test(c) && !new RegExp('\\.' + c.replace(/[^\w]/g, '\\$&') + '(?![\\w-])').test(all)).sort();
  }, T);
  let bare = await unruled();
  ok(bare.length === 0, 'every class name in the transcript has a rule in the stylesheet' + (bare.length ? ': none for ' + bare.join(', ') : ''));
  const md = await hq.evaluate((sel) => {
    const el = [...document.querySelectorAll(sel + ' .bubble.is-agent')].find((b) => /Harbour plan/.test(b.textContent));
    if (!el) return null;
    const q = (s) => el.querySelector(s);
    const cs = (s) => (q(s) ? getComputedStyle(q(s)) : null);
    const body = q('.md');
    if (!body) return { md: false };
    const kids = [...body.children];
    const table = q('.md-table');
    return {
      md: true, kids: kids.map((k) => k.tagName.toLowerCase()).join(' '),
      firstTop: getComputedStyle(kids[0]).marginTop, secondTop: getComputedStyle(kids[1]).marginTop, lastBottom: getComputedStyle(kids.at(-1)).marginBottom,
      h1: [cs('h1').fontSize, cs('h1').fontWeight].join(' '), ul: cs('ul').paddingLeft, ol: cs('ol').paddingLeft,
      link: [cs('a').textDecorationLine, q('a').target, q('a').rel].join(' '), strong: cs('strong').fontWeight,
      quote: [cs('blockquote').borderLeftWidth, cs('blockquote').borderLeftStyle, cs('blockquote').paddingLeft].join(' '),
      code: [cs('p code').fontSize, cs('p code').backgroundColor !== 'rgba(0, 0, 0, 0)', /mono|menlo|consolas|courier/i.test(cs('p code').fontFamily)].join(' '),
      pre: [cs('pre').whiteSpace, cs('pre').overflowX, cs('pre').backgroundColor !== 'rgba(0, 0, 0, 0)', cs('pre').paddingLeft].join(' '),
      th: [cs('th').fontWeight, cs('th').borderBottomStyle, cs('th').textAlign].join(' '),
      table: table ? [getComputedStyle(table).overflowX, table.scrollWidth > table.clientWidth + 20, cs('table').borderCollapse].join(' ') : 'no .md-table',
      words: !!q('th') && q('th').getBoundingClientRect().height < 30,     // "Boat" on one line, not broken into letters
      bubble: Math.round(el.getBoundingClientRect().width), wraps: el.scrollWidth <= el.clientWidth + 1,
    };
  }, T);
  if (ok(!!md && md.md, 'a reply is drawn inside the original\'s .md block')) {
    ok(md.kids === 'h1 p p ul ol blockquote pre div hr p', `its blocks are a heading, paragraphs, lists, a quote, code, a table and a rule (${md.kids})`);
    ok(md.firstTop === '0px' && md.secondTop === '10px' && md.lastBottom === '0px', `blocks sit 10 px apart with no space above the first or below the last (${md.firstTop}, ${md.secondTop}, ${md.lastBottom})`);
    ok(md.h1 === '17px 600' && md.strong === '600', `the heading is 17 px semibold and bold is 600 (${md.h1}; ${md.strong})`);
    ok(md.ul === '22px' && md.ol === '22px', `lists are indented 22 px (${md.ul}, ${md.ol})`);
    ok(md.link === 'underline _blank noopener noreferrer', `a link is underlined and opens in a new tab (${md.link})`);
    ok(md.quote === '2px solid 10px', `a quote has its bar (${md.quote})`);
    ok(md.code === '13px true true', `inline code is 13 px monospace on a tint (${md.code})`);
    ok(md.pre === 'pre auto true 12px', `a code block keeps its lines, scrolls sideways and has its panel (${md.pre})`);
    ok(md.th === '600 solid left' && md.table === 'auto true collapse' && md.words, `a table has its lines and keeps its words whole, and a wide one scrolls sideways inside the bubble (${md.th}; ${md.table})`);
    ok(md.bubble <= 560 && md.wraps, `the bubble stays ${md.bubble} px wide (560 at most) with nothing spilling out of it`);
  }
  await hq.evaluate((sel) => { const el = [...document.querySelectorAll(sel + ' .bubble.is-agent')].find((b) => /Harbour plan/.test(b.textContent)); if (el) el.scrollIntoView({ block: 'start' }); }, T);
  await frames(2);
  await hq.screenshot({ path: path.join(SHOTS, 'bothq-2-desktop-markdown.png') });
  const parts = await hq.evaluate((sel) => {
    const t = document.querySelector(sel);
    const count = (s) => t.querySelectorAll(s).length;
    const cs = (s) => (t.querySelector(s) ? getComputedStyle(t.querySelector(s)) : null);
    return {
      dividers: count('.divider'), events: count('.system-event'), steps: count('.steps'), groups: count('.group'), firsts: count('.bubble.is-first'), lasts: count('.bubble.is-last'),
      col: (() => { const c = t.querySelector('.transcript__col').getBoundingClientRect(); return [c.left, c.right]; })(),
      users: [...t.querySelectorAll('.bubble.is-user')].map((b) => b.getBoundingClientRect().right), agents: [...t.querySelectorAll('.bubble.is-agent')].map((b) => b.getBoundingClientRect().left),
      plain: cs('.bubble.is-user .bubble__plain') ? cs('.bubble.is-user .bubble__plain').whiteSpace : '', time: count('.bubble__time'),
      copy: count('.bubble-wrap.is-left button'), agent: count('.bubble.is-agent'),
    };
  }, T);
  ok(parts.dividers === 2 && parts.events >= 1 && parts.steps >= 1, `time dividers, event lines and steps chips are drawn with the original's names (${parts.dividers}, ${parts.events}, ${parts.steps})`);
  ok(parts.users.length > PAIRS && parts.users.every((x) => Math.abs(x - parts.col[1]) <= 1) && parts.agents.every((x) => Math.abs(x - parts.col[0]) <= 1) && parts.plain === 'pre-wrap',
    `the reader's ${parts.users.length} bubbles sit on the right of the column and the bot's ${parts.agents.length} on the left`);
  ok(parts.time === parts.users.length + parts.agents.length, 'each bubble carries its time, shown on hover as in the original');
  ok(parts.firsts === PAIRS / 10 && parts.lasts === PAIRS / 10, `two replies in a row share a group, with joined corners (${parts.firsts} groups of two)`);
  ok(parts.copy === parts.agent, `every reply still has its Copy button (${parts.copy} of ${parts.agent})`);
  // The steps chip opens to its list.
  const chip = `${T} .steps:has(.steps__count:text-is("2 steps"))`;
  await hq.click(`${chip} .steps__toggle`);
  await hq.waitForSelector(`${chip}.is-open .steps__list`);
  const stepList = await hq.$$eval(`${T} .steps.is-open .steps__list .step .step__label`, (els) => els.map((e) => e.textContent));
  ok(stepList.join(' | ') === 'Read the harbour log | Checked the tide table', `the "2 steps" chip opens to its steps: ${stepList.join(' | ')}`);
  await hq.click(`${chip} .steps__toggle`);
  await hq.waitForSelector(`${T} .steps__list`, { state: 'detached' });

  // 4. A reader who scrolled up stays where they are.
  // 4a. The picture at the top has not reached the page yet. The reader is 700 px below it when it does: what they
  //     are looking at stays where it is.
  await hq.evaluate((sel) => { const t = document.querySelector(sel); t.scrollTop = t.scrollHeight; }, T);
  await frames(3);
  const lazy = await hq.evaluate((sel) => { const i = document.querySelector(sel); return i ? { loading: i.loading, loaded: i.complete && i.naturalWidth > 0 } : null; }, PIC);
  await hq.exposeFunction('__release', release);
  if (lazy && !lazy.loaded) {
    const moved = await hq.evaluate(async ([sel, picSel]) => {
      const t = document.querySelector(sel), img = document.querySelector(picSel);
      const box = t.getBoundingClientRect();
      const picY = img.getBoundingClientRect().top - box.top + t.scrollTop;
      t.scrollTop = picY + 700;                                           // the picture is 700 px above what is in view
      await new Promise((r) => setTimeout(r, 600));                       // the browser asks for it now, if it had not
      const from = t.scrollTop;
      const mark = [...t.querySelectorAll('.bubble')].find((b) => b.getBoundingClientRect().top >= box.top + 40);
      const before = mark.getBoundingClientRect().top;
      await window.__release();
      const until = Date.now() + 15000;
      while (!(img.complete && img.naturalWidth > 0) && Date.now() < until) await new Promise((r) => setTimeout(r, 50));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return { loaded: img.complete && img.naturalWidth > 0, h: img.getBoundingClientRect().height, shift: mark.getBoundingClientRect().top - before, scrolled: t.scrollTop - from, text: mark.textContent.trim().slice(0, 24) };
    }, [T, PIC]);
    ok(moved.loaded && moved.h > 0 && Math.abs(moved.shift) <= 1 && moved.scrolled > 0,
      `a picture above the reader loads late (${Math.round(moved.h)} px tall): "${moved.text}…" stays where it was (moved ${moved.shift.toFixed(1)} px; the box scrolled ${Math.round(moved.scrolled)} px to keep it there)`);
  } else {
    ok(false, 'the picture at the top should not have loaded yet, so its late load can be checked' + (lazy ? '' : ' (no picture found)'));
  }
  release();
  // 4b. The page is drawn again (a menu opens and closes): the reader is where they were.
  v = await look();
  const held = v.top;
  ok(v.fromEnd > 1000, `the reader is ${Math.round(v.fromEnd)} px above the end`);
  ok(await hq.locator('.transcript-wrap .jump-btn').isVisible().catch(() => false), 'a button to jump to the end is offered');
  await hq.evaluate((sel) => { document.querySelector(sel).__sameBox = true; }, T);
  await hq.click('.chat__pill');
  await hq.waitForSelector('.chat__pill-anchor .menu');
  await hq.click('.chat__pill');
  await hq.waitForSelector('.chat__pill-anchor .menu', { state: 'detached' });
  await frames(2);
  v = await look();
  const redrawn = await hq.evaluate((sel) => document.querySelector(sel).__sameBox !== true, T);
  ok(redrawn && Math.abs(v.top - held) <= 1, `after the page is drawn again twice, the reader is where they were (${Math.round(held)} → ${Math.round(v.top)})`);
  await hq.screenshot({ path: path.join(SHOTS, 'bothq-3-desktop-scrolled-up.png') });
  await hq.click('.transcript-wrap .jump-btn').catch(() => {});
  await frames(3);
  v = await look();
  ok(v.fromEnd <= 1 && !(await hq.locator('.transcript-wrap .jump-btn').isVisible().catch(() => false)), `the jump button goes to the end and then hides (${Math.round(v.fromEnd)} px from the end)`);

  // 5. During a run (the stand-in is asked ten times, a second apart, before the picture is ready).
  await control('/box', { polls: 10 });
  await say('a second kite, higher');
  await hq.waitForSelector(`${T} .thinking`, { timeout: 15000 });
  await frames(2);
  v = await look();
  const think = await hq.evaluate((sel) => {
    const el = document.querySelector(sel + ' .thinking');
    const text = (s) => (el.querySelector(s) ? el.querySelector(s).textContent.trim() : null);
    const r = el.getBoundingClientRect(), box = document.querySelector(sel).getBoundingClientRect();
    return { name: text('.thinking__name'), status: text('.thinking__status'), caption: text('.thinking__caption'), mascot: !!el.querySelector('.thinking__mascot svg'),
      pill: getComputedStyle(el.querySelector('.thinking__pill') || el).borderRadius, inView: r.bottom <= box.bottom + 0.5 && r.top >= box.top };
  }, T);
  ok(think.name === lead.name && !!think.status && !!think.caption && think.mascot && think.pill === '20px', `while the bot works, the original's status block shows: ${think.name} · ${think.status} · "${think.caption}"`);
  ok(v.fromEnd <= 1 && think.inView, `sending goes to the end, with the status block in view (${Math.round(v.fromEnd)} px from the end)`);
  bare = await unruled();
  ok(bare.length === 0, 'the status block\'s class names all have rules too' + (bare.length ? ': none for ' + bare.join(', ') : ''));
  await hq.screenshot({ path: path.join(SHOTS, 'bothq-4-desktop-working.png') });
  // The page is drawn whole once a second: the block's motions go on from where they were, they do not start over.
  await hq.waitForFunction((sel) => /Working for [3-9]s/.test((document.querySelector(sel + ' .thinking__meta') || {}).textContent || ''), T, { timeout: 9000 }).catch(() => {});
  const ticked = await hq.evaluate((sel) => {
    const el = document.querySelector(sel + ' .thinking');
    if (!el) return null;
    const ms = (s) => { const e = s ? el.querySelector(s) : el; return e ? Math.round(parseFloat(getComputedStyle(e).animationDelay) * 1000) : null; };
    const name = (s) => { const e = el.querySelector(s); return e ? getComputedStyle(e).animationName : ''; };
    return { meta: (el.querySelector('.thinking__meta') || {}).textContent || '', rise: ms(''), bob: ms('.thinking__mascot'), pulse: ms('.thinking__status'), bulb: ms('.thinking__idea'),
      names: [getComputedStyle(el).animationName, name('.thinking__mascot'), name('.thinking__status'), name('.thinking__idea')].join(' '), opacity: getComputedStyle(el).opacity };
  }, T);
  ok(!!ticked && /Working for [3-9]s/.test(ticked.meta) && ticked.names === 'rise bob thinking-pulse breathe', `its timer runs ("${ticked ? ticked.meta.trim() : ''}") and its motions are the original's (${ticked ? ticked.names : ''})`);
  ok(!!ticked && ticked.rise <= -3000 && ticked.opacity === '1' && ticked.bob <= 0 && ticked.bob > -2400 && ticked.pulse <= 0 && ticked.pulse > -1600 && ticked.bulb === ticked.pulse,
    `each redraw takes them up where they were, three seconds in: rise is over (${ticked ? ticked.rise : '?'} ms), bob at ${ticked ? -ticked.bob : '?'} of 2400 ms, the pulse at ${ticked ? -ticked.pulse : '?'} of 1600 ms`);
  v = await look();
  ok(v.fromEnd <= 1, `the reader at the end is still at the end after those redraws (${Math.round(v.fromEnd)} px)`);
  // The reader scrolls up while the bot works.
  await hq.evaluate((sel) => { const t = document.querySelector(sel); t.scrollTop = t.scrollHeight - t.clientHeight - 900; }, T);
  await frames(2);
  const up = (await look()).top;
  await hq.waitForTimeout(2300);                                           // two redraws
  v = await look();
  ok(await hq.locator(`${T} .thinking`).count() === 1 && Math.abs(v.top - up) <= 1, `the reader who scrolled up during the run is not pulled down by the redraws (${Math.round(up)} → ${Math.round(v.top)})`);
  await hq.waitForFunction((sel) => document.querySelectorAll(sel).length === 2, PIC, { timeout: 60000 }).catch(() => {});
  await hq.waitForSelector(`${T} .thinking`, { state: 'detached', timeout: 20000 }).catch(() => {});
  await frames(3);
  v = await look();
  ok(await hq.locator(PIC).count() === 2 && Math.abs(v.top - up) <= 1 && v.fromEnd > 300, `nor by the reply when it comes (${Math.round(up)} → ${Math.round(v.top)}, ${Math.round(v.fromEnd)} px above the end)`);
  await hq.click('.transcript-wrap .jump-btn').catch(() => {});
  await hq.waitForFunction((sel) => [...document.querySelectorAll(sel)].filter((i) => i.complete && i.naturalWidth > 0).length === 2, PIC, { timeout: 20000 }).catch(() => {});
  await frames(3);
  v = await look();
  ok(v.fromEnd <= 1 && await loadedPics() === 2, `back at the end, the new picture has loaded and the transcript still ends at it (${Math.round(v.fromEnd)} px from the end)`);
  // At the end when a reply with a picture comes: the picture's height arrives after the draw.
  await control('/box', { polls: 2 });
  await say('a third kite, lower');
  await hq.waitForFunction((sel) => [...document.querySelectorAll(sel)].filter((i) => i.complete && i.naturalWidth > 0).length === 3, PIC, { timeout: 60000 }).catch(() => {});
  await frames(3);
  v = await look();
  const lastPic = await hq.evaluate(([sel, picSel]) => { const b = document.querySelector(sel).getBoundingClientRect(); const r = [...document.querySelectorAll(picSel)].at(-1).getBoundingClientRect(); return r.height > 0 && r.bottom <= b.bottom && r.top >= b.top; }, [T, PIC]);
  ok(await loadedPics() === 3 && v.fromEnd <= 1 && lastPic, `a reader at the end stays at the end when a picture reply arrives and loads (${Math.round(v.fromEnd)} px from the end, the picture in view)`);
  await hq.waitForSelector('.toast', { state: 'detached', timeout: 10000 }).catch(() => {});
  await frames(2);
  v = await look();
  ok(v.fromEnd <= 1 && onPage(v.composer, v), 'and after the "Finished" notice goes (one more redraw), with the message box still on the page');
  await hq.screenshot({ path: path.join(SHOTS, 'bothq-5-desktop-picture-reply.png') });
  // The light theme (the three dots at the top left switch it), for a look at the same transcript.
  await hq.click('.traffic-lights');
  await frames(2);
  v = await look();
  ok(await hq.evaluate(() => document.documentElement.dataset.theme) === 'light' && v.fromEnd <= 1, 'switching to the light theme draws the page again and the reader is still at the end');
  await hq.screenshot({ path: path.join(SHOTS, 'bothq-5b-desktop-light.png') });
  await hq.click('.traffic-lights');
  await frames(2);
  // Another bot's chat opens at its own end, and coming back opens this one at its end.
  await hq.evaluate((sel) => { const t = document.querySelector(sel); t.scrollTop = 200; }, T);
  await frames(2);
  await hq.click('.bot-row');
  await frames(2);
  await hq.click('.pinned__tile');
  await frames(3);
  v = await look();
  ok(v.fromEnd <= 1, `opening another chat and coming back shows this one at its end again (${Math.round(v.fromEnd)} px from the end)`);

  // 6. At 390 px wide.
  await hq.setViewportSize({ width: 390, height: 844 });
  await hq.goto(srv.base + '/bothq', { waitUntil: 'load' });
  await hq.waitForFunction((sel) => /a third kite, lower/.test((document.querySelector(sel) || {}).textContent || ''), T);
  await hq.waitForFunction((sel) => [...document.querySelectorAll(sel)].some((i) => i.complete && i.naturalWidth > 0), PIC, { timeout: 20000 }).catch(() => {});
  await frames(3);
  v = await look();
  ok(onPage(v.composer, v) && v.input.width >= 120 && v.page.scrollH <= v.page.h && v.page.scrollW <= v.page.w,
    `at ${v.page.w}x${v.page.h} the message box is on the page (${Math.round(v.composer.left)} to ${Math.round(v.composer.right)} across, ending at ${Math.round(v.composer.bottom)}; ${Math.round(v.input.width)} px to type in)`);
  ok(v.overflowY === 'auto' && v.height > v.client + 3000 && v.box.left >= 0 && v.box.right <= v.page.w + 0.5 && v.box.right - v.box.left >= 250, `the transcript scrolls there too, ${Math.round(v.box.right - v.box.left)} px wide`);
  ok(v.fromEnd <= 1 && v.lastBottom <= v.box.bottom + 0.5, `and opens at its end (${Math.round(v.fromEnd)} px from the end)`);
  const spill = await hq.evaluate((sel) => { const t = document.querySelector(sel), b = t.getBoundingClientRect(); return [...t.querySelectorAll('.bubble, .steps, .divider, .system-event')].filter((e) => { const r = e.getBoundingClientRect(); return r.right > b.right + 0.5 || r.left < b.left - 0.5; }).length; }, T);
  ok(spill === 0 && v.height === (await look()).height, 'no bubble is wider than the transcript');
  await hq.screenshot({ path: path.join(SHOTS, 'bothq-6-phone-end.png') });
  await hq.evaluate((sel) => { const el = [...document.querySelectorAll(sel + ' .bubble.is-agent')].find((b) => /Harbour plan/.test(b.textContent)); if (el) el.scrollIntoView({ block: 'start' }); }, T);
  await frames(2);
  const up390 = (await look()).top;
  await hq.click('.chat__pill');
  await hq.waitForSelector('.chat__pill-anchor .menu');
  await hq.click('.chat__pill');
  await hq.waitForSelector('.chat__pill-anchor .menu', { state: 'detached' });
  await frames(2);
  v = await look();
  ok(v.fromEnd > 100 && Math.abs(v.top - up390) <= 1, `a reader who scrolled up is not pulled down by a redraw there either (${Math.round(up390)} → ${Math.round(v.top)})`);
  await hq.screenshot({ path: path.join(SHOTS, 'bothq-7-phone-markdown.png') });
  // The list of bots and the details open over the chat, and can be closed again.
  const chatLeft = () => hq.evaluate(() => document.querySelector('.chat').getBoundingClientRect().left);
  const folded = await chatLeft();
  await hq.click('button[title^="Toggle sidebar"]');
  await hq.waitForSelector('.sidebar:not(.is-collapsed) .bot-row');
  const listOpen = await hq.evaluate(() => { const s = document.querySelector('.sidebar').getBoundingClientRect(); return { w: s.width, right: s.right, rows: document.querySelectorAll('.sidebar .bot-row').length }; });
  ok(listOpen.rows >= 4 && listOpen.right <= 390.5 && Math.abs(await chatLeft() - folded) <= 1, `the list of bots unfolds over the chat (${Math.round(listOpen.w)} px wide) without moving it`);
  await hq.screenshot({ path: path.join(SHOTS, 'bothq-8-phone-bots.png') });
  await hq.click('button[title^="Toggle sidebar"]');
  await hq.waitForSelector('.sidebar.is-collapsed');
  await hq.click('button[title="Show details"]');
  await hq.waitForSelector('.details');
  await hq.waitForTimeout(400);                                            // the panel slides in
  const det = await hq.evaluate(() => { const d = document.querySelector('.details').getBoundingClientRect(); const b = document.querySelector('button[title="Hide details"]').getBoundingClientRect(); return { left: d.left, right: d.right, hideRight: b.right, hideLeft: b.left }; });
  ok(det.left >= 0 && det.right <= 390.5 && det.hideLeft >= 0 && det.hideRight <= 390.5, `the details open over the chat, within the page (${Math.round(det.left)} to ${Math.round(det.right)}), with their close button in reach`);
  await hq.click('button[title="Hide details"]');
  await hq.waitForSelector('.details', { state: 'detached' });
  v = await look();
  ok(onPage(v.composer, v) && Math.abs(v.top - up390) <= 1, 'closed again, the chat is as it was');
  await hq.close();

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  // A bare local server has no Hermes agent installed, so GET /api/skills can fail there. It is printed, not counted.
  const failedCalls = fs.readFileSync(srv.log, 'utf8').split('\n').map((l) => /^\[webui\] ERROR (\S+ \S+)/.exec(l)).filter(Boolean).map((m) => m[1]);
  const mine = failedCalls.filter((c) => c !== 'GET /api/skills');
  if (failedCalls.length !== mine.length) console.log('     not counted: GET /api/skills failed (no Hermes agent on this machine)');
  ok(mine.length === 0, `no failed call in the server's log (${srv.log})` + (mine.length ? ': ' + [...new Set(mine)].join(', ') : ''));
} catch (e) {
  ok(false, 'the test stopped: ' + (e && e.stack ? e.stack.split('\n').slice(0, 4).join(' / ') : e));
} finally {
  await browser.close().catch(() => {});
  for (const k of kids) { try { k.kill('SIGTERM'); } catch { /* already gone */ } }
}
console.log(failed ? `${failed} FAILED` : 'ALL PASS');
process.exit(failed ? 1 : 0);
