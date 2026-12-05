'use strict';
// HES page against an isolated fixture API (tests/fixtures/hes_fixture.cjs). Never contacts a real service.
const {test, before, after, afterEach} = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
// Puppeteer and Chrome: the server's copies by default; PUPPETEER_PATH / CHROME_PATH point elsewhere (CI, a laptop).
const puppeteer = require(process.env.PUPPETEER_PATH || '/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer');
const {createApi} = require('./fixtures/hes_fixture.cjs');
// Test the checkout under review, never the live deploy tree.
const root = path.join(__dirname, '..', 'deployment') + '/';
const FILES = {'/hes': 'hes.html', '/hes.css': 'hes.css', '/hes.js': 'hes.js', '/hes.webmanifest': 'hes.webmanifest', '/hes-icon.svg': 'hes-icon.svg', '/hes-192.png': 'hes-192.png', '/hes-512.png': 'hes-512.png'};
const TYPES = {html: 'text/html', css: 'text/css', js: 'text/javascript', webmanifest: 'application/manifest+json', svg: 'image/svg+xml', png: 'image/png'};
let server, browser, origin;
const fixtureLogs = [];
afterEach(() => {for (const log of fixtureLogs.splice(0)) {assert.deepEqual(log.unexpected, [], 'no external or unexpected resources'); assert.deepEqual(log.pageErrors, [], 'no browser exceptions');}});
const sleep = ms => new Promise(r => setTimeout(r, ms));
before(async () => {
 server = http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  if (pathname === '/assimilis-login') {res.end('Fixture login'); return;}
  const file = FILES[pathname];
  if (!file || !fs.existsSync(root + file)) {res.writeHead(404); res.end('Not found'); return;}
  res.setHeader('Content-Type', TYPES[file.split('.').pop()]);
  res.end(fs.readFileSync(root + file));
 });
 await new Promise(r => server.listen(0, '127.0.0.1', r));
 origin = `http://127.0.0.1:${server.address().port}`;
 browser = await puppeteer.launch({executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage']});
});
after(async () => {if (browser) await browser.close(); if (server) await new Promise(r => server.close(r));});

async function fixture(options = {}) {
 const context = await browser.createBrowserContext();
 const page = await context.newPage();
 page.once('close', () => context.close().catch(() => {}));
 const calls = [], unexpected = [], pageErrors = [];
 fixtureLogs.push({unexpected, pageErrors});
 page.setDefaultTimeout(6000);
 page.on('pageerror', error => pageErrors.push(error.message));
 await page.emulateMediaFeatures([{name: 'prefers-reduced-motion', value: 'reduce'}]);
 if (options.viewport) await page.setViewport(options.viewport);
 const api = createApi(options);
 await page.setRequestInterception(true);
 page.on('request', async req => {
  const url = new URL(req.url());
  if (url.protocol === 'blob:' || url.protocol === 'data:') return req.continue();
  if (url.origin !== origin || (!url.pathname.startsWith('/assimilis-api/v1/') && !Object.keys(FILES).includes(url.pathname) && !['/assimilis-login', '/favicon.ico'].includes(url.pathname))) {unexpected.push(req.url()); return req.abort();}
  if (!url.pathname.startsWith('/assimilis-api/v1/')) return req.continue();
  const body = req.postData() ? JSON.parse(req.postData()) : null;
  const rel = url.pathname.slice('/assimilis-api/v1/'.length);
  calls.push({path: rel, query: url.search, method: req.method(), body, headers: req.headers()});
  const {status, data} = api.handle(req.method(), rel, url.search, body);
  try {await req.respond({status, contentType: 'application/json', body: JSON.stringify(data)});} catch {}
 });
 await page.evaluateOnNewDocument(()=>{const native=window.setInterval;window.setInterval=(fn,ms,...args)=>{if(ms===30000)window.__hesAlarmPoll=fn;return native(fn,ms,...args);};});
 await page.goto(origin + '/hes' + (options.hash || ''));
 return {page, calls, state: api.state};
}
async function ready(page) {await page.waitForFunction(() => document.body.dataset.ready === 'true');}
async function go(page, view) {await page.click('#tabs [data-view="' + view + '"]'); await page.waitForFunction(v => document.body.dataset.view === v, {}, view);}
const text = (page, sel) => page.$eval(sel, e => e.textContent);
const writes = calls => calls.filter(c => c.method !== 'GET').map(c => [c.method, c.path, c.body]);
async function setValue(page, sel, value) {await page.$eval(sel, (e, v) => {e.value = v; e.dispatchEvent(new Event('input', {bubbles: true})); e.dispatchEvent(new Event('change', {bubbles: true}));}, value);}

test('alerts offer explicit permission, private device text, reminder scheduling and cancellation', async () => {
 const {page,calls,state}=await fixture({hash:'#alerts',onboarded:true});
 try {
  await ready(page);await page.waitForSelector('#alerts-slot #reminder-form');
  assert.match(await text(page,'#alerts-slot'),/page.*open|open.*page/i);
  assert.equal(await page.evaluate(()=>window.__permissionRequests||0),0);
  await page.evaluate(()=>{window.__permissionRequests=0;window.__deviceAlerts=[];window.Notification=class {static permission='default';static async requestPermission(){window.__permissionRequests++;this.permission='granted';return 'granted';}constructor(title,options){window.__deviceAlerts.push({title,options});}};});
  await page.click('#alerts-enable-device');assert.equal(await page.evaluate(()=>window.__permissionRequests),1);
  await page.type('#reminder-text','Record a video draft');
  await setValue(page,'#reminder-date','2026-11-01');await setValue(page,'#reminder-time','15:30');
  await page.click('#reminder-save');await page.waitForFunction(()=>document.querySelector('#reminders-slot').textContent.includes('Record a video draft'));
  const write=calls.find(c=>c.path==='hes/ops');assert.deepEqual(write.body,{ops:[{op:'checkin',text:'Record a video draft',date:'2026-11-01',at:'15:30'}]});
  await page.click('#reminders-slot button');await page.waitForFunction(()=>document.querySelector('#reminders-slot').textContent.includes('No scheduled reminders'));
  assert.ok(calls.some(c=>c.path==='hes/reminders/fixture-reminder/cancel'));
  assert.equal(await page.$eval('#alerts-slot',e=>e.scrollWidth<=e.clientWidth+2),true);
 }finally{await page.close();}
});

test('due device alarm is private, deduplicated, quiet-aware and stops on account change',async()=>{
 const {page,calls,state}=await fixture({hash:'#alerts',onboarded:true,viewport:{width:390,height:844}});
 try{await ready(page);await page.waitForFunction(()=>typeof window.__hesAlarmPoll==='function');
 await page.evaluate(()=>{window.__deviceAlerts=[];window.Notification=class{static permission='default';static async requestPermission(){this.permission='granted';return 'granted';}constructor(title,options){window.__deviceAlerts.push({title,options});}};});
 await page.click('#alerts-enable-device');
 state.alertNotifications=[{key:'fixture:1',at:Math.floor(Date.now()/1000),kind:'checkin',text:'Private health details that must not reach lockscreen'}];
 await page.evaluate(()=>window.__hesAlarmPoll());await page.waitForFunction(()=>window.__deviceAlerts.length===1);
 const alarm=await page.evaluate(()=>window.__deviceAlerts[0]);assert.equal(alarm.title,'HES reminder');assert.ok(!alarm.options.body.includes('health'));assert.equal(alarm.options.body,'You have a new personal reminder. Open HES to view it.');
 await page.evaluate(()=>window.__hesAlarmPoll());assert.equal(await page.evaluate(()=>window.__deviceAlerts.length),1);
 state.alertQuiet=true;state.alertNotifications.push({key:'fixture:2',at:Math.floor(Date.now()/1000),kind:'checkin',text:'Quiet reminder'});
 await page.evaluate(()=>window.__hesAlarmPoll());assert.equal(await page.evaluate(()=>window.__deviceAlerts.length),1);
 state.user={...state.user,id:'different-account',username:'different-account'};await page.evaluate(()=>window.__hesAlarmPoll());assert.match(await text(page,'#notice-title'),/Account changed/);assert.equal(await text(page,'#alerts-slot'),'');
 }finally{await page.close();}
});

test('alert channel switches save only routing choices and the visible email label is clear',async()=>{
 const {page,calls,state}=await fixture({hash:'#alerts',onboarded:true,viewport:{width:390,height:844}});
 try{await ready(page);await page.waitForSelector('#alert-channels-form');for(const c of ['popup','whatsapp','email'])assert.equal(await page.$eval('#alert-channel-'+c,e=>e.checked),true);assert.equal(calls.some(c=>c.method==='POST'),false);assert.match(await text(page,'#alarm-email-form'),/Alert email/);await page.click('#alert-channel-email');await page.click('#alert-channels-save');await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('Alert channels saved'));assert.deepEqual(state.settings.alert_channels,{popup:true,whatsapp:true,email:false});assert.deepEqual(writes(calls),[['POST','hes/settings',{alert_channels:{popup:true,whatsapp:true,email:false}}]]);await go(page,'status');await go(page,'alerts');await page.waitForSelector('#alert-channels-save:not([disabled])');assert.equal(await page.$eval('#alert-channel-email',e=>e.checked),false);assert.equal(await page.$eval('#alert-channels-form',e=>e.scrollWidth<=e.clientWidth+2),true);}finally{await page.close();}
});
test('failed channel save keeps the draft and does not claim success',async()=>{
 const {page,state}=await fixture({hash:'#alerts',onboarded:true});try{await ready(page);await page.waitForSelector('#alert-channels-save:not([disabled])');state.settingsError=true;await page.click('#alert-channel-popup');await page.click('#alert-channels-save');await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('Fixture settings save failed'));assert.equal(state.settings.alert_channels,undefined);assert.equal(await page.$eval('#alert-channel-popup',e=>e.checked),false);assert.doesNotMatch(await text(page,'#toast'),/channels saved/);}finally{await page.close();}
});
test('popup channel off suppresses foreground notifications but retains alert history',async()=>{
 const {page,state}=await fixture({hash:'#alerts',onboarded:true});try{await ready(page);await page.waitForSelector('#alert-channels-save:not([disabled])');await page.evaluate(()=>{window.__deviceAlerts=[];window.Notification=class{static permission='default';static async requestPermission(){this.permission='granted';return 'granted';}constructor(title,options){__deviceAlerts.push({title,options});}};});await page.click('#alerts-enable-device');state.settings.alert_channels={popup:false,whatsapp:true,email:true};state.alertNotifications=[{key:'off:1',kind:'morning',at:Math.floor(Date.now()/1000),text:'Private ping remains in history'}];await page.evaluate(()=>window.__hesAlarmPoll());assert.equal(await page.evaluate(()=>__deviceAlerts.length),0);assert.match(await text(page,'#notifications-slot'),/Private ping remains in history/);}finally{await page.close();}
});
test('changed account cannot submit the previous account channel draft',async()=>{
 const {page,calls,state}=await fixture({hash:'#alerts',onboarded:true});try{await ready(page);await page.waitForSelector('#alert-channels-save:not([disabled])');state.user={...state.user,id:'different-account',username:'different-account'};await page.click('#alert-channels-save');await page.waitForFunction(()=>document.querySelector('#notice-title').textContent.includes('Account changed'));assert.deepEqual(writes(calls),[]);}finally{await page.close();}
});
test('anonymous session redirects to sign-in before any HES request', async () => {
 const {page, calls} = await fixture({anonymous: true});
 try {await page.waitForFunction(() => location.pathname === '/assimilis-login'); assert.deepEqual(calls.map(c => c.path), ['me']);}
 finally {await page.close();}
});

test('refused (403) and switched-off (404) accounts get a plain notice and no further requests', async () => {
 for (const [options, pattern] of [[{forbidden: true}, /personal accounts/], [{disabled: true}, /not switched on/]]) {
  const {page, calls} = await fixture(options);
  try {
   await ready(page);
   assert.equal(await page.$eval('#notice', e => e.hidden), false);
   assert.match(await text(page, '#notice-text'), pattern);
   assert.equal(await page.$eval('#app', e => e.hidden), true);
   assert.deepEqual(calls.map(c => c.path), ['me', 'hes/status']);
  } finally {await page.close();}
 }
});

test('onboarding wizard validates each step, covers every question type and posts the answers once', async () => {
 const {page, calls} = await fixture({onboarded: false});
 try {
  await ready(page);
  assert.equal(await page.$eval('#onboarding', e => e.hidden), false);
  assert.deepEqual(calls.map(c => c.path), ['me', 'hes/status', 'hes/onboarding']);
  assert.match(await text(page, '#wiz-step'), /Step 1 of 6/);
  assert.equal(await page.$eval('#wiz-back', e => e.hidden), true);
  await page.click('#wiz-next');
  assert.match(await text(page, '#wiz-error'), /Answer/);
  await page.type('#q-name', '<img src=x onerror=window.pwned=1>Shak');
  assert.equal(await page.$eval('#q-timezone', e => e.value), 'America/Jamaica');
  await page.click('#wiz-next');
  // schedule
  assert.match(await text(page, '#wiz-title'), /Your days/);
  assert.equal(await page.$eval('#q-wake', e => e.value), '06:00');
  await page.type('#q-commute', '30');
  await page.click('.sched-add');
  await page.type('.sched-title', 'COMP2130');
  await page.select('.sched-day', 'wed');
  await setValue(page, '.sched-start', '11:00'); await setValue(page, '.sched-end', '09:00');
  await page.click('#wiz-next');
  assert.match(await text(page, '#wiz-error'), /must end after it starts/);
  await setValue(page, '.sched-start', '09:00'); await setValue(page, '.sched-end', '11:00');
  await page.click('#wiz-next');
  // body
  assert.match(await text(page, '#wiz-title'), /Body/);
  await page.type('#q-exercise_days', '9');
  await page.click('#wiz-next');
  assert.match(await text(page, '#wiz-error'), /between 0 and 7/);
  await setValue(page, '#q-exercise_days', ''); await page.type('#q-exercise_days', '3');
  await page.click('#q-sleep_quality input[value="4"]');
  assert.match(await text(page, '#q-sleep_quality'), /Terrible[\s\S]*Great/);
  await page.click('#q-injury input[value="false"]');
  await page.click('#wiz-next');
  // back keeps answers
  await page.click('#wiz-back');
  assert.equal(await page.$eval('#q-exercise_days', e => e.value), '3');
  assert.equal(await page.$eval('#q-sleep_quality input[value="4"]', e => e.checked), true);
  await page.click('#wiz-next');
  // mind
  await page.click('#q-hobbies-1'); await page.click('#q-hobbies-4');
  await page.click('#q-focus input[value="5"]');
  await page.click('#wiz-next');
  // spirit
  assert.equal(await page.$eval('#q-faith input[value="true"]', e => e.checked), true);
  await page.click('#q-quit-0');
  await page.click('#wiz-next');
  // system + consents
  assert.match(await text(page, '#wiz-form .consent-note'), /off unless you choose Yes/);
  assert.match(await text(page, '[data-q="consent_writing"]'), /thrown away after scoring/);
  assert.equal(await text(page, '#wiz-next'), 'Register');
  assert.equal(calls.filter(c => c.method === 'POST').length, 0, 'nothing posted before the last step');
  await page.click('#wiz-next');
  await page.waitForFunction(() => !document.querySelector('#reveal').hidden && !document.querySelector('#reveal-close').hidden);
  assert.match(await text(page, '#reveal-lines'), /You have been chosen\.[\s\S]*Player registration complete\./);
  const posts = writes(calls);
  assert.equal(posts.length, 1);
  assert.deepEqual(posts[0].slice(0, 2), ['POST', 'hes/onboarding']);
  assert.deepEqual(posts[0][2], {answers: {name: '<img src=x onerror=window.pwned=1>Shak', timezone: 'America/Jamaica', wake: '06:00', sleep: '23:00', commute: 30,
   classes: [{title: 'COMP2130', day: 'wed', start: '09:00', end: '11:00'}], exercise_days: 3, sleep_quality: 4, injury: false, hobbies: ['Coding', 'combat'], focus: 5,
   faith: true, quit: ['Soda'], difficulty: 'Hunter', pings: true, quiet_start: '22:00', consent_writing: true}});
  assert.match(calls.find(c => c.method === 'POST').headers['content-type'], /application\/json/);
  await page.click('#reveal-close');
  assert.equal(await page.$eval('#reveal', e => e.hidden), true);
  assert.equal(await text(page, '#player-name'), '<img src=x onerror=window.pwned=1>Shak');
  assert.equal(await page.$$eval('#status-slot img', es => es.length), 0, 'server text is never parsed as HTML');
  assert.equal(await page.evaluate(() => window.pwned), undefined);
 } finally {await page.close();}
});

test('Status Window shows level, ranks, radars and actual wealth assessment state', async () => {
 const {page, calls} = await fixture({onboarded: true, name: '<b>Shak</b>'});
 try {
  await ready(page);
  assert.deepEqual(calls.map(c => c.path), ['me', 'hes/status', 'hes/profile']);
  assert.equal(await text(page, '#player-name'), '<b>Shak</b>');
  assert.equal(await page.$$eval('#status-slot b', es => es.length), 0);
  assert.equal(await text(page, '#level-value'), '3');
  assert.equal(await page.$eval('#overall-rank', e => e.className), 'rank rank-d big');
  assert.equal(await text(page, '#total-power'), '142.5');
  assert.equal(await text(page, '#ap'), '1');
  assert.equal(await page.$$eval('svg.radar', es => es.length), 4);
  assert.equal(await text(page, '[data-branch="mind"] h3'), 'Mind / Soul');
  assert.equal(await page.$$eval('.stat.unassessed', es => es.length), 4);
  assert.match(await text(page, '[data-stat="flesh.combat"]'), /LOCKED/);
  assert.equal(await text(page, '[data-stat="flesh.strength"] .delta'), '▲0.4');
  assert.equal(await text(page, '[data-stat="flesh.endurance"] .delta'), '▼0.2');
  assert.equal(await page.$eval('[data-branch="materials"]', e => e.classList.contains('locked')), false);
  assert.doesNotMatch(await text(page, '[data-branch="materials"]'), /phase 2/i);
  assert.match(await text(page, '[data-stat="materials.wealth"]'), /Wealth[\s\S]*unassessed/);
  assert.equal(await page.$$eval('#recent-feed li', es => es.length), 2);
  assert.match(await text(page, '#status-window'), /Today's quests 1 \/ 4/);
 } finally {await page.close();}
});

test('module renderers draw every widget kind; disable and delete go through the API', async () => {
 const {page, calls, state} = await fixture({onboarded: true});
 try {
  await ready(page); await go(page, 'modules');
  await page.waitForSelector('[data-module="pushups"]');
  assert.deepEqual((await page.$$eval('#modules-slot [data-widget]', es => es.map(e => e.dataset.widget))).sort(), ['bar', 'bar', 'checkin', 'gauge', 'heatmap', 'quiz', 'split', 'streak'], 'every widget kind is drawn (cards are sorted: daily deadlines first)');
  assert.equal(await page.$$eval('[data-module="pushups"] svg.spark polyline', es => es.length), 1);
  assert.equal(await page.$$eval('[data-module="stretch"] .heat .cell', es => es.length), 28);
  assert.ok(await page.$$eval('[data-module="abstain-soda"] .cell.relapse', es => es.length) >= 1);
  assert.equal(await text(page, '[data-module="abstain-soda"] .reason'), "Unlocked by agent because You said you're stopping soda");
  assert.equal(await text(page, '[data-module="abstain-soda"] .streak-now'), '5');
  assert.equal(await text(page, '[data-module="mood"] .gauge-text'), '7');
  assert.match(await page.$eval('[data-module="ai-share"] .split-bar', e => e.getAttribute('aria-label')), /Do it for me 35%/);
  assert.match(await text(page, '[data-module="spelling"] .big-line'), /Last score 70 · best 90/);
  assert.match(await text(page, '[data-module="evening"] .big-line'), /Not checked in yet today/);
  assert.equal(await page.$eval('[data-module="spelling"]', e => e.classList.contains('disabled')), true);
  assert.equal(await text(page, '[data-module="spelling"] .toggle-btn'), 'Enable');
  await page.click('[data-module="pushups"] .toggle-btn');
  await page.waitForFunction(() => document.querySelector('[data-module="pushups"]').classList.contains('disabled'));
  // Cancelled delete sends nothing.
  await page.click('[data-module="mood"] .delete-btn');
  await page.waitForSelector('#confirm[open]');
  await page.click('#confirm-cancel');
  await page.waitForFunction(() => !document.querySelector('#confirm').open);
  await page.click('[data-module="stretch"] .delete-btn');
  await page.waitForSelector('#confirm[open]');
  assert.match(await text(page, '#confirm-title'), /Delete Stretch\?/);
  await page.click('#confirm-ok');
  await page.waitForFunction(() => !document.querySelector('[data-module="stretch"]'));
  assert.deepEqual(writes(calls), [['POST', 'hes/modules/pushups', {status: 'disabled'}], ['DELETE', 'hes/modules/stretch', {}]]);
  assert.ok(state.modules.some(m => m.id === 'mood'));
 } finally {await page.close();}
});

test('quests show the daily panel, hide secrets and check off a quest manually', async () => {
 const {page, calls} = await fixture({onboarded: true});
 try {
  await ready(page); await go(page, 'quests');
  await page.waitForSelector('#daily-quest .mission');
  assert.match(await text(page, '#daily-quest'), /DAILY QUEST[\s\S]*Preparation to Become Strong/);
  assert.match(await text(page, '[data-mission="d-pushups"]'), /Do 20 push-ups[\s\S]*\[10\/20 reps\]/);
  assert.equal(await text(page, '[data-mission="h-1"] .mission-title'), '???');
  assert.doesNotMatch(await text(page, '#quests-slot'), /sunrise run/);
  assert.equal(await page.$('[data-mission="h-1"] .done-btn'), null);
  assert.equal(await page.$('[data-mission="d-wake"] .done-btn'), null);
  await page.click('[data-mission="d-pushups"] .done-btn');
  await page.waitForSelector('[data-mission="d-pushups"].status-done');
  assert.deepEqual(writes(calls), [['POST', 'hes/missions/d-pushups/done', {}]]);
 } finally {await page.close();}
});

test('calendar shows the week with honest statuses and logs a tapped slot at its time', async () => {
 const {page, calls} = await fixture({onboarded: true, viewport: {width: 1280, height: 900}});
 try {
  await ready(page); await go(page, 'calendar');
  await page.waitForSelector('.cal-grid [data-item="e-push"]');
  if (process.env.HES_SHOTS) await page.screenshot({path: process.env.HES_SHOTS + '/cal-week.png'});
  assert.equal(await page.$$eval('.cal-dayhead', h => h.length), 7, 'a week on a computer');
  const call = calls.find(c => c.path === 'hes/calendar');
  assert.match(call.query, /start=\d{4}-\d{2}-\d{2}&days=7/);
  const cls = await page.$$eval('.cal-item', items => Object.fromEntries(items.map(i => [i.dataset.item, i.className])));
  assert.match(cls['m-read'], /status-failed/); assert.match(cls['m-wake'], /status-confirm/);
  assert.match(cls['e-wake'], /passive/, 'a guessed wake is dashed'); assert.doesNotMatch(cls['e-push'], /passive/);
  assert.match(await text(page, '[data-item="m-read"]'), /✕ Read 10 pages/);
  // Tap a past slot today: it logs at that slot's time.
  // (Just after midnight today has no past slot yet, so yesterday's last one is used. The slot is clicked
  // directly: depending on the hour an item chip can sit on top of it.)
  const slot = await page.evaluateHandle(() => {const days = [...document.querySelectorAll('.cal-day')]; const i = days.findIndex(d => d.classList.contains('cal-today')); for (const day of [days[i], days[i - 1]]) {const past = day ? [...day.querySelectorAll('.cal-slot')].filter(b => b.getAttribute('aria-label').startsWith('Log what you did')) : []; if (past.length) return past[past.length - 1];} return null;});
  const hour = Number(await slot.evaluate(b => b.dataset.hour));
  await slot.evaluate(b => b.click());
  await page.waitForSelector('#cal-compose[open]');
  assert.match(await text(page, '#cal-compose-title'), /^Log for /);
  await page.type('#cal-compose-text', 'did 15 pushups');
  await page.click('#cal-compose-ok');
  await page.waitForFunction(() => document.querySelector('[data-item="e-new"]'));
  const log = calls.find(c => c.path === 'hes/log');
  const local = new Date((log.body.at - 5 * 3600) * 1000);
  assert.deepEqual([log.body.text, local.getUTCHours(), local.getUTCMinutes()], ['did 15 pushups', hour, 0], 'logged at the tapped hour, Jamaica time');
 } finally {await page.close();}
});

test('a future slot becomes a plan, the phone shows a day, and the sheet filters and exports', async () => {
 const {page, calls} = await fixture({onboarded: true, viewport: {width: 390, height: 844, isMobile: true, hasTouch: true}});
 try {
  await ready(page); await go(page, 'calendar');
  await page.waitForSelector('.cal-grid .cal-day');
  if (process.env.HES_SHOTS) await page.screenshot({path: process.env.HES_SHOTS + '/cal-day.png'});
  assert.equal(await page.$$eval('.cal-dayhead', h => h.length), 1, 'a day on a phone');
  const future = await page.evaluateHandle(() => [...document.querySelectorAll('.cal-day.cal-today .cal-slot')].find(b => b.getAttribute('aria-label').startsWith('Plan something')));
  if (await future.evaluate(b => !!b)) {
   await future.evaluate(b => b.click()); await page.waitForSelector('#cal-compose[open]');
   assert.match(await text(page, '#cal-compose-title'), /^Plan for /);
   await page.type('#cal-compose-text', 'Gym'); await page.select('#cal-compose-length', '90'); await page.click('#cal-compose-ok');
   await page.waitForFunction(() => [...document.querySelectorAll('.cal-item.kind-plan')].some(i => i.textContent.includes('Gym')));
   const op = calls.find(c => c.path === 'hes/ops').body.ops[0];
   assert.equal(op.op, 'plan'); assert.equal(op.title, 'Gym'); assert.match(op.start, /^\d\d:00$/);
  }
  await page.click('[data-cal-view="sheet"]');
  await page.waitForSelector('.cal-table tbody tr[data-item]');
  assert.match(calls.filter(c => c.path === 'hes/calendar').at(-1).query, /days=14/);
  assert.match(await text(page, '.cal-table tr[data-item="m-read"]'), /Read 10 pages \(Not done by the deadline\)[\s\S]*Failed/);
  assert.match(await text(page, '.cal-table tr[data-item="e-wake"]'), /Guessed by HES/);
  await page.select('[data-filter="status"]', 'failed');
  assert.deepEqual(await page.$$eval('.cal-table tbody tr[data-item]', r => r.map(x => x.dataset.item)), ['m-read']);
  assert.ok(await page.$('.cal-csv'), 'CSV download is offered');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, 'no sideways scroll on a phone');
 } finally {await page.close();}
});

test('rejected calendar plan retains its text and never claims Planned', async()=>{const {page}=await fixture({onboarded:true,planError:true,viewport:{width:390,height:844}});try{await ready(page);await go(page,'calendar');await page.waitForSelector('.cal-slot');await page.click('.cal-next');await page.waitForFunction(()=>!!document.querySelector('.cal-slot[aria-label^="Plan something"]'));await page.$eval('.cal-slot[aria-label^="Plan something"]',b=>b.click());await page.waitForSelector('#cal-compose[open]');await page.type('#cal-compose-text','My rejected plan');await page.click('#cal-compose-ok');await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('Plan overlaps a class'));assert.equal(await page.$eval('#cal-compose-text',e=>e.value),'My rejected plan');assert.ok(await page.$('#cal-compose[open]'));assert.ok(!(await text(page,'#toast')).includes('Planned:'));}finally{await page.close();}});

test('module cards say today in words, when they are due and this week day by day', async () => {
 const {page} = await fixture({onboarded: true});
 try {
  await ready(page); await go(page, 'modules');
  await page.waitForSelector('[data-module="pushups"] .module-week');
  assert.equal(await text(page, '[data-module="pushups"] .module-today'), 'Today: due by 4:00am tomorrow · 10 of 20 reps so far');
  assert.equal(await text(page, '[data-module="pushups"] .module-schedule'), 'Every day, by 4am (when your HES day ends)');
  assert.deepEqual(await page.$$eval('[data-module="pushups"] .module-week li', l => l.map(x => x.className)), ['wk-done', 'wk-done', 'wk-missed', 'wk-done', 'wk-confirm', 'wk-missed', 'wk-open']);
  assert.match(await page.$eval('[data-module="pushups"] .module-week li.wk-missed', x => x.getAttribute('aria-label')), /: missed$/);
  assert.equal(await page.$eval('#modules-slot', s => s.firstElementChild.dataset.module), 'pushups', 'modules with a daily deadline come first');
 } finally {await page.close();}
});

test('guessed quests ask Did you? and failures say why', async () => {
 const {page, calls, state} = await fixture({onboarded: true});
 try {
  await ready(page);
  state.missions.confirm = [{id: 'd-wake-guess', type: 'daily', key: 'wake', title: 'Wake up by 7:00am', status: 'confirm', progress: 1, target: 1, unit: 'check',
   reward: {xp: 20, coins: 10}, confirm_reason: 'Your wake-up time was guessed from when you first messaged. Did you really wake by then?'}];
  state.missions.history = [{id: 'd-old', type: 'daily', key: 'pushups', title: 'Do 20 push-ups', status: 'failed', day: '2026-10-26', progress: 0, target: 20, unit: 'reps', fail_reason: 'Not done by the deadline'}];
  await go(page, 'quests');
  await page.waitForSelector('[data-group="confirm"] [data-mission="d-wake-guess"]');
  assert.match(await text(page, '[data-group="confirm"]'), /Did you\? \(1\)[\s\S]*guessed from when you first messaged/);
  assert.match(await text(page, '[data-group="history-failed"]'), /Do 20 push-ups[\s\S]*Why: Not done by the deadline/);
  await page.click('[data-mission="d-wake-guess"] .confirm-yes');
  await page.waitForFunction(() => !document.querySelector('[data-group="confirm"]'));
  assert.deepEqual(writes(calls).filter(w => w[1].includes('d-wake-guess')), [['POST', 'hes/missions/d-wake-guess/confirm', {}]]);
 } finally {await page.close();}
});

test('failed daily quest is visibly red, says Failed and cannot be completed', async () => {
 const {page, state} = await fixture({onboarded: true});
 try {
  await ready(page);
  state.missions.daily[1].status = 'failed';
  await go(page, 'quests');
  await page.waitForSelector('[data-mission="d-pushups"].status-failed');
  const failed = await page.$eval('[data-mission="d-pushups"]', e => ({
   title: getComputedStyle(e.querySelector('.mission-title')).color,
   danger: getComputedStyle(document.body).getPropertyValue('--danger').trim(),
   border: getComputedStyle(e).borderLeftWidth,
   label: e.querySelector('.st-failed').textContent,
   done: !!e.querySelector('.done-btn')
  }));
  assert.equal(failed.title, 'rgb(255, 93, 115)');
  assert.notEqual(failed.border, '0px');
  assert.equal(failed.label, 'Failed');
  assert.equal(failed.done, false);
  assert.match(await text(page, '#daily-quest > .warn-line'), /Failed/);
 } finally {await page.close();}
});

test('quick log shows a 201 ack, polls a 202 until done, and events can be confirmed or undone', async () => {
 const {page, calls, state} = await fixture({onboarded: true});
 try {
  await ready(page); await go(page, 'log');
  await page.waitForSelector('[data-event="e2"]');
  await page.type('#log-text', 'did 20 pushups'); await page.click('#log-send');
  await page.waitForFunction(() => document.querySelector('#log-result').textContent.includes('+20 push-ups'));
  await page.type('#log-text', 'studied COMP2140 for 2 hours'); await page.click('#log-send');
  await page.waitForFunction(() => document.querySelector('#log-result').textContent === 'System is thinking…');
  await page.waitForFunction(() => document.querySelector('#log-result').textContent.includes('Logged: studied'), {timeout: 9000});
  assert.equal(calls.filter(c => c.path === 'hes/log/p1' && c.method === 'GET').length, 2);
  assert.equal(state.polls, 2);
  // The events list redraws once the log lands; click inside the page in one step so a redraw cannot detach the button.
  const tap = sel => page.waitForFunction(s => {const b = document.querySelector(s); if (b) b.click(); return !!b;}, {}, sel);
  await tap('[data-event="e2"] .confirm-btn');
  await page.waitForFunction(() => document.querySelector('[data-event="e2"]').classList.contains('status-applied'));
  await tap('[data-event="e3"] .undo-btn');
  await page.waitForFunction(() => document.querySelector('[data-event="e3"]').classList.contains('status-undone'));
  assert.equal(await page.$('[data-event="e3"] .undo-btn'), null);
  assert.deepEqual(writes(calls), [['POST', 'hes/log', {text: 'did 20 pushups'}], ['POST', 'hes/log', {text: 'studied COMP2140 for 2 hours'}], ['POST', 'hes/events/e2/confirm', {}], ['POST', 'hes/events/e3/undo', {}]]);
 } finally {await page.close();}
});

test('abilities unlock with AP; evolution approval asks first; sleep chart draws a target line', async () => {
 const {page, calls} = await fixture({onboarded: true});
 try {
  await ready(page); await go(page, 'abilities');
  await page.waitForSelector('[data-ability="first-stance"] .unlock-btn');
  assert.equal(await page.$('[data-ability="iron-body"] .unlock-btn'), null);
  assert.equal(await page.$eval('[data-ability="early-riser"]', e => e.classList.contains('unlocked')), true);
  await page.click('[data-ability="first-stance"] .unlock-btn');
  await page.waitForSelector('[data-ability="first-stance"].unlocked');
  await go(page, 'evolution');
  await page.waitForSelector('[data-item="b1"] .approve-btn');
  assert.equal(await page.$('[data-item="b2"] .approve-btn'), null);
  await page.click('[data-item="b1"] .approve-btn');
  await page.waitForSelector('#confirm[open]');
  await page.click('#confirm-ok');
  await page.waitForFunction(() => !document.querySelector('[data-item="b1"] .approve-btn'));
  await go(page, 'sleep');
  await page.waitForSelector('svg.sleep-chart');
  assert.ok(await page.$$eval('svg.sleep-chart rect.night', es => es.length) >= 2);
  assert.match(await page.$eval('svg.sleep-chart .target-label', e => e.textContent), /target 7 h/);
  assert.deepEqual(writes(calls), [['POST', 'hes/abilities/first-stance/unlock', {}], ['POST', 'hes/backlog/b1/approve', {}]]);
 } finally {await page.close();}
});

test('settings send only changed keys; delete-all needs DELETE typed; re-take posts reassess', async () => {
 const {page, calls} = await fixture({onboarded: true});
 try {
  await ready(page); await go(page, 'settings');
  await page.waitForSelector('#set-penalty_zone');
  assert.match(await text(page, '[data-setting="consent.contacts_metadata"]'), /No message text is kept/);
  assert.equal(await page.$eval('#set-difficulty', e => e.tagName), 'SELECT');
  await page.click('#set-penalty_zone');
  await page.click('#settings-save');
  await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('Settings saved'));
  await page.click('#export');
  await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('Export ready'));
  assert.ok(calls.some(c => c.path === 'hes/export' && c.method === 'GET'));
  await page.click('#delete-all');
  await page.waitForSelector('#confirm[open] #confirm-typed');
  assert.equal(await page.$eval('#confirm-ok', e => e.disabled), true);
  await page.type('#confirm-typed', 'delete');
  assert.equal(await page.$eval('#confirm-ok', e => e.disabled), true);
  await setValue(page, '#confirm-typed', ''); await page.type('#confirm-typed', 'DELETE');
  assert.equal(await page.$eval('#confirm-ok', e => e.disabled), false);
  await page.click('#confirm-ok');
  await page.waitForFunction(() => !document.querySelector('#notice').hidden);
  assert.match(await text(page, '#notice-text'), /deleted/);
  assert.deepEqual(writes(calls), [['POST', 'hes/settings', {penalty_zone: true}], ['POST', 'hes/delete', {confirm: 'DELETE'}]]);
 } finally {await page.close();}
 const second = await fixture({onboarded: true, hash: '#settings'});
 try {
  await ready(second.page);
  await second.page.waitForSelector('#retake');
  await second.page.click('#retake');
  await second.page.waitForFunction(() => !document.querySelector('#onboarding').hidden);
  assert.equal(await text(second.page, '#wiz-back'), 'Cancel');
  assert.equal(await second.page.$eval('#q-name', e => e.value), 'Shak');
  for (let i = 0; i < 6; i++) {
   if (await second.page.$('#q-exercise_days')) {await second.page.type('#q-exercise_days', '2');}
   await second.page.click('#wiz-next');
  }
  await second.page.waitForFunction(() => !document.querySelector('#reveal-close').hidden);
  assert.match(await text(second.page, '#reveal-lines'), /Re-assessment complete/);
  const post = writes(second.calls).find(w => w[1] === 'hes/onboarding');
  assert.equal(post[2].reassess, true);
 } finally {await second.page.close();}
});

test('money planning report and explicit goal save preserve decimal inputs and drafts on error',async()=>{const {page,state,calls}=await fixture({onboarded:true,moneyGoalError:true});try{state.money.report={currencies:{USD:{income:'100.00',spent:'0.30',savings_transfers:'10.00',remaining:'89.70',subscriptions:'0.00',savings_rate:'10.00'}},note:'Confirmed entries only'};await ready(page);await go(page,'money');await page.waitForSelector('#money-goal-form');assert.match(await text(page,'#money-planning-report'),/USD[\s\S]*0.30/);await page.type('#goal-title','Laptop');await page.type('#goal-target','150000.00');await setValue(page,'#goal-saved','30000.00');await setValue(page,'#goal-due','2027-03-31');await page.click('#goal-save');await page.waitForFunction(()=>document.querySelector('#money-planning-status').textContent.includes('Goal save unavailable'));assert.equal(await page.$eval('#goal-target',e=>e.value),'150000.00');const call=calls.find(c=>c.path==='hes/money-goals');assert.equal(call.body.target,'150000.00');assert.equal(call.body.saved,'30000.00');assert.equal(call.body.currency,'JMD');}finally{await page.close();}});

test('money goal success is read back and an account switch blocks a stale financial draft',async()=>{const {page,state,calls}=await fixture({onboarded:true});try{await ready(page);await go(page,'money');await page.waitForSelector('#goal-title');await setValue(page,'#goal-title','Laptop');await setValue(page,'#goal-target','150000.00');await setValue(page,'#goal-saved','30000.00');await setValue(page,'#goal-due','2027-03-31');await page.click('#goal-save');await page.waitForSelector('[data-money-goal="fixture-goal"]');assert.match(await text(page,'#money-goals'),/20000.00/);await setValue(page,'#goal-title','Second goal');await setValue(page,'#goal-target','20.00');await setValue(page,'#goal-due','2027-03-31');state.user={...state.user,username:'another-person',tenant_id:'another-tenant'};await page.click('#goal-save');await page.waitForFunction(()=>document.querySelector('#money-planning-status').textContent.includes('Account changed'));assert.equal(calls.filter(c=>c.path==='hes/money-goals').length,1);}finally{await page.close();}});
test('money shows the accountant findings and the adviser answers a question', async () => {
 const {page, calls, state} = await fixture({onboarded: true});
 try {
  state.money.insights = [{kind: 'recurring', text: 'Recurring: Netflix about J$1,200 a month. Still using it?'}, {kind: 'unusual', text: 'Unusual: J$5,000 at Island Grill is 5x your usual Food & eating out spend.'}];
  state.money.advice = [{at: Math.floor(Date.now() / 1000) - 86400, question: 'How am I doing?', reply: 'You are on track.'}];
  await ready(page); await go(page, 'money');
  await page.waitForSelector('#money-findings li');
  assert.deepEqual(await page.$$eval('#money-findings li', l => l.map(x => x.dataset.kind)), ['recurring', 'unusual']);
  assert.match(await text(page, '#money-adviser'), /Earlier answers[\s\S]*You are on track/);
  await page.type('#money-advice-question', 'I want a laptop for J$150,000. Cheaper option?');
  await page.click('#money-advice-ask');
  await page.waitForFunction(() => document.querySelector('#money-advice-answer').textContent.includes('refurbished laptop'), {timeout: 9000});
  assert.deepEqual(calls.find(c => c.path === 'hes/money/advice').body, {question: 'I want a laptop for J$150,000. Cheaper option?'});
  assert.equal(await page.$eval('#money-advice-question', e => e.value), '', 'the question clears once answered');
  assert.match(await page.$eval('#money-advice-answer .advice-text', e => getComputedStyle(e).whiteSpace), /pre-line/);
 } finally {await page.close();}
});

test('money tab: summary, budget bars, confirm an import, add an entry, set a budget', async () => {
 const {page, calls} = await fixture({onboarded: true});
 try {
  await ready(page); await go(page, 'money');
  await page.waitForSelector('#money-entries .event');
  assert.match(await text(page, '#money-summary'), /J\$12,400.*J\$60,000.*J\$47,600 \(79%\)/);
  assert.ok(await page.$('#money-summary svg.money-chart'), 'daily spending chart');
  assert.ok(await page.$('#money-cats .bar.over'), 'food is over budget');
  assert.ok(await page.$('#money-cats .bar.near'), 'transport is near budget');
  assert.match(await text(page, '#money-entries'), /US\$27 \(J\$4,239\)/);
  await page.click('#money-entries .status-pending .confirm-btn, #money-entries .status-pending button.primary');
  await page.waitForFunction(() => !document.querySelector('#money-entries .status-pending'));
  await page.select('#money-cat', 'groceries'); await page.type('#money-amount', '2500'); await page.type('#money-merchant', 'MegaMart');
  await page.click('#money-add');
  await page.waitForFunction(() => document.querySelector('#money-entries').textContent.includes('MegaMart'));
  await page.select('#budget-cat', 'groceries'); await page.type('#budget-amount', '20000');
  await page.click('#budget-save');
  await page.waitForFunction(() => document.querySelector('#money-cats').textContent.includes('J$20,000'));
  assert.ok(!(await page.$$eval('#budget-cat option', os => os.map(o => o.value))).includes('savings'), 'no savings budget');
  assert.deepEqual(writes(calls), [
   ['POST', 'hes/money/m2', {status: 'applied'}],
   ['POST', 'hes/money', {direction: 'out', amount: 2500, currency: 'JMD', category: 'groceries', merchant: 'MegaMart'}],
   ['POST', 'hes/settings', {money: {budgets: {food: 3000, transport: 1000, groceries: 20000}}}]]);
  assert.ok(calls.every(c => c.path !== 'hes/money' || c.method !== 'GET' || /^\?month=\d{4}-\d{2}$/.test(c.query)));
  await page.click('#money-prev');
  await page.waitForFunction(() => !document.querySelector('#money-next').disabled);
  await page.setViewport({width: 390, height: 844});
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no horizontal page scroll on a phone');
  await page.click('#money-next');
  await page.screenshot({path: '/root/.hermes/cache/scratch/hes-money-mobile.png', fullPage: true}).catch(() => {});
 } finally {await page.close();}
});

test('phone width keeps the Status Window inside the viewport', async () => {
 const {page} = await fixture({onboarded: true, viewport: {width: 390, height: 844}});
 try {
  await ready(page);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no horizontal page scroll');
  assert.ok(await page.$eval('#status-window', e => e.getBoundingClientRect().right <= window.innerWidth));
  await page.screenshot({path: '/root/.hermes/cache/scratch/hes-status-mobile.png', fullPage: true}).catch(() => {});
 } finally {await page.close();}
});
