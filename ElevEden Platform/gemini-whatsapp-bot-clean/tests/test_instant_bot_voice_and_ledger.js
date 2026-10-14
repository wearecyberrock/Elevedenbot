// Instant business bots (name + logo), shared human-voice/memory fixes, customer ledger + sheet sync.
// Run: node tests/test_instant_bot_voice_and_ledger.js   (no WhatsApp, no AI provider, no network)
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const EventEmitter = require('events');
const http = require('http');
const express = require('express');
const sharp = require('sharp');
const { InstanceService } = require('../modules/instances/instanceService');
const { ProviderPool } = require('../modules/instances/providerPool');
const { setupInstances } = require('../modules/instances/routes');
const { humanize, isRepeat, voiceContext, completeWithoutRepeating } = require('../modules/whatsapp/humanVoice');
const { mergeHistory } = require('../modules/whatsapp/historyContext');
const { buildRows, toCSV, SheetSync, validateWebhookUrl } = require('../modules/business/customerLedger');
const { buildPlaybook, slugify } = require('../modules/instances/botTemplates');

process.env.GEMINI_API_KEY = 'test-gemini'; process.env.OPENAI_API_KEY = 'test-openai';
const sleep = ms => new Promise(r => setTimeout(r, ms));
class Phone extends EventEmitter {
  constructor(config) { super(); this.config = config; this.sent = []; this.calls = []; }
  async initialize() { this.emit('qr', 'qr-' + this.config.id); }
  async destroy() {}
  async sendMessage(chat, text) { this.sent.push({ chat, text }); return { id: { _serialized: 'BOT_' + this.sent.length } }; }
  async setDisplayName(n) { this.calls.push(['name', n]); return true; }
  async setProfilePicture(m) { this.calls.push(['photo', m.mimetype, Buffer.from(m.data, 'base64').length]); return true; }
}

async function main() {
  // ---------- 1. human voice ----------
  assert.strictEqual(humanize('Certainly! **We open at 9.** Is there anything else I can help you with?'), 'We open at 9.');
  assert.strictEqual(humanize('As an AI language model, I cannot. We close at 5.'), 'We close at 5.');
  assert.strictEqual(humanize('Certainly!'), 'Certainly!', 'never returns an empty message');
  const staffLine = 'Hi Marcus, your screen repair is ready for pickup today after 3pm at our Half Way Tree shop.';
  const history = [
    { role: 'user', text: 'is my phone ready?', at: 1000 },
    { role: 'assistant', text: staffLine, at: 2000, sender: 'staff' },
  ];
  assert(isRepeat('Hi Marcus, your screen repair is ready for pickup today after 3pm at the Half Way Tree shop.', history, 'ok thanks'), 'near-copy of a STAFF message is a repeat');
  assert(!isRepeat('Perfect, see you around 3.', history, 'ok'), 'new content is fine');
  assert(!isRepeat(staffLine, history, 'can you send that again?'), 'customer asked for it again');
  assert(!isRepeat('ok sounds good', [{ role: 'assistant', text: 'ok sounds good', sender: 'bot' }], 'x'), 'short acks are fine');
  const ctx = voiceContext(history, { company: 'Fix It Fast' });
  assert(ctx.includes('a human teammate') && ctx.includes('Half Way Tree') && ctx.includes('Fix It Fast'));
  let n = 0;
  const copy = await completeWithoutRepeating(async extra => ({ text: ++n === 1 ? staffLine : 'Great, it will be at the front desk with your name on it.', extra }), history, 'ok');
  assert.strictEqual(n, 2); assert(copy.regenerated && copy.text.startsWith('Great'));
  n = 0;
  const stuck = await completeWithoutRepeating(async () => { n++; return { text: staffLine }; }, history, 'ok');
  assert.strictEqual(n, 2); assert(stuck.suppressedDuplicate && stuck.text !== staffLine, 'a duplicate is never sent');

  // ---------- 2. phone-history merge ----------
  const local = [{ role: 'assistant', text: 'We open at nine.', at: 5000, sender: 'bot', whatsappId: 'A1' }, { role: 'assistant', text: 'Old reply without id', at: 4000 }];
  const merged = mergeHistory(local, [
    { role: 'assistant', text: 'We open at nine.', at: 5000, whatsappId: 'A1', sender: 'business_unknown' },
    { role: 'assistant', text: 'Old   reply without id', at: 4000 + 20 * 60000, whatsappId: 'A0', sender: 'business_unknown' },
    { role: 'assistant', text: 'I will bring it by myself tomorrow', at: 9000, whatsappId: 'S1', sender: 'business_unknown' },
  ], Infinity, { unmatchedBusiness: 'staff' });
  assert.strictEqual(merged.length, 3, 'bot replies are never duplicated by a later import');
  assert.strictEqual(merged.at(-1).sender, 'staff', 'unmatched business-side messages are human staff');

  // ---------- 3. instant bot, memory resync, branding, ledger ----------
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'inst-')); const phones = new Map(); const seen = [];
  const requests = [];
  const posts = [];
  const sheetSync = new SheetSync({ allowPrivate: true, delayMs: 5, retryDelaysMs: [5, 5], fetchImpl: async (url, init) => { const body = JSON.parse(init.body); posts.push({ url, body }); if (posts.length === 1) return { ok: false, status: 500 }; return { ok: true, status: 200 }; } });
  const service = new InstanceService({ root, sheetSync, clientFactory: c => { const p = new Phone(c); phones.set(c.id, p); return p; },
    providerFactory: () => new ProviderPool({ request: async (b, c, h, m) => { requests.push({ c, h: h.map(x => ({ ...x })), m, nudge: c.repeatNudge }); return { text: seen.shift() || 'Sure, give me one second.', tokens: 5, estimatedCostUsd: 0 }; } }) });
  const png = await sharp({ create: { width: 300, height: 180, channels: 4, background: '#0b6e99' } }).png().toBuffer();
  const env = { GEMINI_API_KEY: 'test-gemini', OPENAI_API_KEY: 'test-openai' };
  const created = await service.quickCreate({ company: 'Sunrise Auto Parts & Co.', about: 'We sell car parts in Kingston.', offers: ['Brake pads from $6,000 JMD', 'Oil change $4,500 JMD'], hours: 'Mon-Sat 8am-5pm', industry: 'retail', tone: 'jamaican', ownerPhone: '1876 555 0101', logoDataUrl: 'data:image/png;base64,' + png.toString('base64') }, { env });
  assert.strictEqual(created.id, 'sunrise-auto-parts-and-co'); assert.strictEqual(created.label, 'Sunrise Auto Parts & Co.');
  assert.strictEqual(created.brand.company, 'Sunrise Auto Parts & Co.'); assert(created.hasLogo);
  assert.deepStrictEqual(created.credentials.map(c => c.variable).sort(), ['GEMINI_API_KEY', 'OPENAI_API_KEY']);
  assert(!JSON.stringify(created).includes('test-gemini"'), 'only variable NAMES are stored');
  const e1 = service.entry(created.id);
  assert(e1.config.playbook.includes('Brake pads from $6,000 JMD') && e1.config.playbook.includes('Sunrise Auto Parts & Co.') && /Never ask for passwords/.test(e1.config.playbook));
  const logo = service.logo(created.id); const meta = await sharp(logo).metadata();
  assert.strictEqual(meta.format, 'jpeg'); assert.strictEqual(meta.width, 640); assert.strictEqual(meta.height, 640);
  const second = await service.quickCreate({ company: 'Sunrise Auto Parts & Co.', offers: 'Tyres' }, { env });
  assert.strictEqual(second.id, 'sunrise-auto-parts-and-co-2', 'same company name gets a unique id');
  await assert.rejects(service.quickCreate({ company: 'Bad', logoDataUrl: 'data:image/png;base64,' + Buffer.from('not an image').toString('base64') }, { env }), /PNG, JPG or WebP/);
  assert(!service.list().some(i => i.label === 'Bad'), 'nothing is created when the logo is rejected');
  assert.throws(() => buildPlaybook({}), /company name/);
  assert.strictEqual(slugify('  Ñandú & Sons!! '), 'nandu-and-sons');

  const id = created.id, chat = '18765550111@c.us';
  await service.start(id); await sleep(5); phones.get(id).emit('ready'); await sleep(4200);
  assert.deepStrictEqual(phones.get(id).calls.map(c => c[0]), ['name', 'photo'], 'name and photo applied automatically when the phone connects');
  assert.strictEqual(phones.get(id).calls[0][1], 'Sunrise Auto Parts & Co.'.slice(0, 25));
  assert.strictEqual(service.entry(id).config.brand.applied.photo, 'applied');

  // staff typed on the phone while the bot was offline: the resync must put it in the model's context
  const staffMsg = { role: 'assistant', text: 'Hi Kevin, the pads are in stock. Come by after 2.', at: Date.now() - 60000, whatsappId: 'STAFF1', sender: 'business_unknown' };
  const phoneState = { ...staffMsg };
  const msg = { id: 'IN1', chat, text: 'ok see you at 2', timestamp: Math.floor(Date.now() / 1000), previousContext: async () => ({ status: 'empty', history: [], checkedAt: Date.now() }), recentContext: async () => ({ status: 'imported', history: [phoneState], checkedAt: Date.now() }), contact: async () => ({ pushname: 'Kevin', number: '18765550111' }) };
  seen.push('Great Kevin, see you then.');
  await service.handle(id, msg);                    // first message: full import (empty)
  const msg2 = { ...msg, id: 'IN2', text: 'do you have 17 inch tyres too?' };
  phoneState.at = Date.now() - 1000;                // staff speaks again while bot is idle (event missed)
  const staff2 = { role: 'assistant', text: 'Kevin we also have tyres in 17 inch, 24k each.', at: Date.now() - 500, whatsappId: 'STAFF2', sender: 'business_unknown' };
  msg2.recentContext = async () => ({ status: 'imported', history: [phoneState, staff2], checkedAt: Date.now() });
  seen.push('Yes we do, 24k each. Want me to hold a set?');
  const r2 = await service.handle(id, msg2);
  const sentToModel = requests.at(-1).h.map(h => h.text).join('|');
  assert(sentToModel.includes('17 inch, 24k each'), 'staff text typed on the phone is in the next prompt: ' + sentToModel);
  const stored = service.entry(id).state.chats[chat];
  assert(stored.some(h => h.whatsappId === 'STAFF2' && h.sender === 'staff'), 'resynced staff message is labelled staff');
  assert(stored.filter(h => h.sender === 'bot').every(h => h.whatsappId && h.whatsappId.startsWith('BOT_')), 'bot replies carry their WhatsApp id');
  assert.strictEqual(stored.filter(h => h.text === 'Great Kevin, see you then.').length, 1);
  assert.strictEqual(r2.sent, true);
  // The model copying staff word-for-word is caught and rewritten
  const beforeCalls = requests.length;
  seen.push('Kevin we also have tyres in 17 inch, 24k each.', 'Alright, say the word and I will hold a set for you.');
  const msg3 = { ...msg2, id: 'IN3', text: 'ok cool', recentContext: async () => ({ status: 'imported', history: [phoneState, staff2], checkedAt: Date.now() }) };
  const r3 = await service.handle(id, msg3);
  assert.strictEqual(requests.length - beforeCalls, 2); assert(r3.reply.startsWith('Alright'), r3.reply);

  // ledger rows / csv
  service.entry(id).state.profiles[chat].fields.name = { value: '=HYPERLINK("http://evil","x")' };
  const rows = service.customers(id);
  assert.strictEqual(rows.length, 1); assert.strictEqual(rows[0].phone, '18765550111'); assert(rows[0].staff_messages >= 2 && rows[0].messages_in === 3);
  const csv = service.customersCsv(id);
  assert(csv.startsWith('﻿Phone,Name,') && csv.includes(`"'=HYPERLINK(""http://evil"",""x"")"`), 'formula injection neutralised');
  assert(!/password|sk-/.test(toCSV(buildRows({ chats: { '18765550999@c.us': [{ role: 'user', text: 'my password is hunter2 sk-abcdefghijklmnop', at: 1 }] } }))), 'secrets are removed from exported messages');

  // sheet sync (owner-configured webhook, retry on failure, secret included)
  await assert.rejects(service.setSheet(id, { enabled: true, webhookUrl: 'ftp://x' }), /https/);
  await assert.rejects(validateWebhookUrl('https://127.0.0.1/x'), /private network/);
  await assert.rejects(validateWebhookUrl('https://user:pw@example.com/x'), /username/);
  const st = await service.setSheet(id, { enabled: true, webhookUrl: 'http://localhost:9/hook', secret: 's3cret' });
  assert(st.enabled && st.hasSecret && !JSON.stringify(st).includes('s3cret') && st.script.includes('doPost'));
  seen.push('Sure thing, I will note that down.');
  await service.handle(id, { ...msg3, id: 'IN4', text: 'thanks!' });
  await sleep(120);
  assert(posts.length >= 2, 'row posted, failed once, retried'); assert.strictEqual(posts.at(-1).body.secret, 's3cret');
  assert.strictEqual(posts.at(-1).body.key, '18765550111'); assert.strictEqual(posts.at(-1).body.record.name.startsWith('='), true);
  assert(service.sheetStatus(id).count >= 1 && !service.sheetStatus(id).lastError);
  const all = await service.syncSheet(id); assert.strictEqual(all.failed, 0);
  await sleep(3200); assert(fs.existsSync(path.join(root, id, 'customers.csv')), 'CSV kept on disk next to the instance');

  // ---------- 4. HTTP routes ----------
  const app = express(); setupInstances(app, { service });
  const server = http.createServer(app); await new Promise(r => server.listen(0, r)); const base = 'http://127.0.0.1:' + server.address().port;
  const j = async (u, o) => { const r = await fetch(base + u, o); const t = await r.text(); let b; try { b = JSON.parse(t); } catch { b = t; } return { status: r.status, body: b, headers: r.headers }; };
  const q = await j('/api/instances/quick', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ company: 'Glow Beauty Lounge', industry: 'beauty', offers: ['Braids from $8,000'], logoDataUrl: 'data:image/png;base64,' + png.toString('base64') }) });
  assert.strictEqual(q.status, 201); assert.strictEqual(q.body.id, 'glow-beauty-lounge');
  const lg = await fetch(base + '/api/instances/glow-beauty-lounge/logo'); assert.strictEqual(lg.headers.get('content-type'), 'image/jpeg'); assert((await lg.arrayBuffer()).byteLength > 1000);
  const csvRes = await fetch(base + `/api/instances/${id}/customers.csv`); assert(/text\/csv/.test(csvRes.headers.get('content-type'))); assert(/attachment/.test(csvRes.headers.get('content-disposition')));
  const list = await j(`/api/instances/${id}/customers`); assert.strictEqual(list.body.customers.length, 1);
  const bad = await j('/api/instances/quick', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ company: '' }) }); assert.strictEqual(bad.status, 400);
  const sheetPut = await j(`/api/instances/${id}/sheet`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ enabled: false }) }); assert.strictEqual(sheetPut.body.enabled, false);
  server.closeAllConnections(); server.close();
  // owner-only guards: an owner may not create businesses
  const guarded = express(); const fakeAccess = { can: (a, i) => i === id }; guarded.use((req, res, next) => { req.actor = { role: 'owner', username: 'o' }; next(); });
  setupInstances(guarded, { service, access: fakeAccess });
  const s2 = http.createServer(guarded); await new Promise(r => s2.listen(0, r)); const b2 = 'http://127.0.0.1:' + s2.address().port;
  assert.strictEqual((await fetch(b2 + '/api/instances/quick', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"company":"X"}' })).status, 403);
  assert.strictEqual((await fetch(b2 + `/api/instances/glow-beauty-lounge/customers.csv`)).status, 403, 'owners cannot read another business');
  assert.strictEqual((await fetch(b2 + `/api/instances/${id}/customers.csv`)).status, 200);
  s2.closeAllConnections(); s2.close();
  console.log('PASS: instant business bots (name, logo, playbook, credentials by name), auto-branding on connect, staff/phone messages resynced into the prompt, no duplicate/repeated replies, customer ledger CSV + webhook sync with retry, SSRF/formula/secret guards, routes and role limits.');
}
main().then(() => { process.exitCode = 0; }).catch(e => { console.error(e); process.exit(1); });
