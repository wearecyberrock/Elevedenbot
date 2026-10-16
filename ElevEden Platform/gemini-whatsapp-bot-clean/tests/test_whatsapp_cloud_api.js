'use strict';
// Official WhatsApp Business API connection, end to end, against a fake Meta Graph API.
// The QR (WhatsApp Web) connection keeps working beside it: both are per-bot choices.
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const http = require('http'), express = require('express');
const { InstanceService } = require('../modules/instances/instanceService');
const { ProviderPool } = require('../modules/instances/providerPool');
const { setupInstances } = require('../modules/instances/routes');
const { AccessService } = require('../modules/access/accessService');
const { CloudApiClient } = require('../modules/whatsapp/cloudApiClient');
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-cloud-'));
  process.env.SIM_CLOUD_KEY = 'simulation-only';
  const realFetch = globalThis.fetch, graph = [];
  // Fake Meta Graph API; everything else (our own webhook calls) goes to the real fetch.
  globalThis.fetch = async (url, opts = {}) => {
    if (!String(url).startsWith('https://graph.facebook.com/')) return realFetch(url, opts);
    graph.push({ url: String(url), method: opts.method || 'GET', auth: opts.headers?.authorization, body: opts.body ? JSON.parse(opts.body) : null });
    if (opts.headers?.authorization !== 'Bearer EAAGtestPermanentToken1234567890') return new Response(JSON.stringify({ error: { message: 'Invalid OAuth access token', code: 190 } }), { status: 401 });
    if ((opts.method || 'GET') === 'GET') return new Response(JSON.stringify({ display_phone_number: '+1 876-555-0100', verified_name: 'Glow Beauty', quality_rating: 'GREEN' }), { status: 200 });
    return new Response(JSON.stringify({ messages: [{ id: 'wamid.out' + graph.length }] }), { status: 200 });
  };
  let server;
  try {
    const aiCalls = [];
    const service = new InstanceService({ root, providerFactory: () => new ProviderPool({ request: async (b, c, h, m) => { aiCalls.push(m); return { text: 'Hi! Braids start from $8,000. Want to book?', tokens: 20, estimatedCostUsd: 0.0001 }; } }) });
    service.create({ id: 'glow', label: 'Glow Beauty', playbook: 'Salon in Kingston.', credentials: [{ provider: 'gemini', variable: 'SIM_CLOUD_KEY' }] });
    service.create({ id: 'qr-shop', label: 'QR Shop', playbook: 'Shop.', credentials: [{ provider: 'gemini', variable: 'SIM_CLOUD_KEY' }] });

    // Defaults: every bot starts on the QR connection (unchanged behaviour).
    assert.equal(service.entry('qr-shop').config.connection.type, 'qr');
    // Bad input is refused; secrets are write-only.
    assert.throws(() => service.setCloudConnection('glow', { type: 'cloud', phoneNumberId: '', accessToken: 'EAAGtestPermanentToken1234567890' }), /Phone number ID/);
    assert.throws(() => service.setCloudConnection('glow', { type: 'cloud', phoneNumberId: '123456789012345' }), /access token/);
    const setup = service.setCloudConnection('glow', { type: 'cloud', phoneNumberId: '123456789012345', wabaId: '987654321', accessToken: 'EAAGtestPermanentToken1234567890', appSecret: 'a1b2c3d4e5f6a7b8c9d0' });
    assert.equal(setup.type, 'cloud'); assert(setup.tokenSet && setup.appSecretSet && setup.verifyToken.length >= 20);
    assert(!JSON.stringify(service.public(service.entry('glow'))).includes('EAAGtestPermanentToken'), 'token never leaves the server');
    assert(!JSON.stringify(service.public(service.entry('glow'))).includes('a1b2c3d4e5f6'), 'app secret never leaves the server');
    if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(root, 'glow', 'secrets.json')).mode & 0o077, 0, 'secrets file is owner-only');

    // Start: the official client checks the token with Meta, then reports connected (no QR, no browser).
    await service.start('glow'); for (let i = 0; i < 50 && service.entry('glow').status !== 'connected'; i++) await sleep(10);
    assert.equal(service.entry('glow').status, 'connected');
    assert(service.entry('glow').client instanceof CloudApiClient);
    assert.equal(service.public(service.entry('glow')).cloud.verifiedName, 'Glow Beauty');
    await assert.rejects(() => service.pair('glow', '18765550100'), /pairing|Start/i);

    // HTTP with the real login middleware in front: the webhook must still be reachable without a login.
    const access = new AccessService({ file: path.join(root, 'users.json'), env: { SEED_DEMO_USERS: "true",  DASHBOARD_USER: 'adm', DASHBOARD_PASS: 'adm-pass' } });
    const app = express(); access.install(app); setupInstances(app, { service, access });
    server = http.createServer(app); await new Promise(r => server.listen(0, '127.0.0.1', r));
    const base = 'http://127.0.0.1:' + server.address().port;

    // 1. Meta's verification handshake
    let r = await realFetch(`${base}/webhook/whatsapp/glow?hub.mode=subscribe&hub.verify_token=${setup.verifyToken}&hub.challenge=chal123`);
    assert.equal(r.status, 200); assert.equal(await r.text(), 'chal123');
    r = await realFetch(`${base}/webhook/whatsapp/glow?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=x`);
    assert.equal(r.status, 403);

    // 2. An incoming customer message
    const payload = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: '987654321', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { phone_number_id: '123456789012345' }, contacts: [{ wa_id: '18765551234', profile: { name: 'Keisha' } }], messages: [{ from: '18765551234', id: 'wamid.in1', timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: 'How much for braids?' } }] } }] }] });
    const sign = body => 'sha256=' + crypto.createHmac('sha256', 'a1b2c3d4e5f6a7b8c9d0').update(body).digest('hex');
    r = await realFetch(base + '/webhook/whatsapp/glow', { method: 'POST', headers: { 'content-type': 'application/json' }, body: payload });
    assert.equal(r.status, 401, 'unsigned webhook rejected'); assert.equal(await r.text(), 'Unauthorized', 'rejected by the signature check, not the login wall');
    r = await realFetch(base + '/webhook/whatsapp/glow', { method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-signature-256': 'sha256=' + 'f'.repeat(64) }, body: payload });
    assert.equal(r.status, 401, 'forged signature rejected');
    r = await realFetch(base + '/webhook/whatsapp/glow', { method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-signature-256': sign(payload) }, body: payload });
    assert.equal(r.status, 200);
    for (let i = 0; i < 100 && !graph.some(g => g.method === 'POST'); i++) await sleep(10);

    // 3. The bot answered through the official API, to the right number
    const sent = graph.filter(g => g.method === 'POST');
    assert.equal(aiCalls.length, 1); assert.equal(aiCalls[0], 'How much for braids?');
    assert.equal(sent.length, 1); assert.match(sent[0].url, /\/v21\.0\/123456789012345\/messages$/);
    assert.equal(sent[0].body.to, '18765551234'); assert.equal(sent[0].body.type, 'text'); assert.match(sent[0].body.text.body, /Braids start/);
    const chat = service.entry('glow').state.chats['18765551234@c.us'];
    assert(chat && chat.some(h => h.role === 'user') && chat.some(h => h.role === 'assistant'), 'conversation saved like any other bot');
    assert.equal(service.entry('glow').state.profiles['18765551234@c.us']?.fields?.name?.value, 'Keisha', 'WhatsApp profile name captured');

    // 4. Meta retries a delivery: the same message id is not answered twice
    r = await realFetch(base + '/webhook/whatsapp/glow', { method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-signature-256': sign(payload) }, body: payload });
    assert.equal(r.status, 200); await sleep(100);
    assert.equal(aiCalls.length, 1); assert.equal(graph.filter(g => g.method === 'POST').length, 1);

    // 5. Webhook for an unknown bot, and a bot still on QR, never processes messages
    r = await realFetch(base + '/webhook/whatsapp/nope', { method: 'POST', headers: { 'x-hub-signature-256': sign(payload) }, body: payload });
    assert.notEqual(r.status, 200);
    assert.throws(() => service.receiveCloudWebhook('qr-shop', Buffer.from(payload), sign(payload)), /signature/, 'a QR bot has no Meta app secret, so webhook posts are refused');

    // 6. Settings API: admins only; switching back to QR keeps the saved token
    const admin = { authorization: 'Basic ' + Buffer.from('adm:adm-pass').toString('base64'), 'content-type': 'application/json' };
    r = await realFetch(base + '/api/instances/glow/whatsapp-cloud', { headers: admin }); const got = await r.json();
    assert.equal(r.status, 200); assert.equal(got.tokenSet, true); assert(!('accessToken' in got) && !('appSecret' in got));
    access.upsert({ username: 'glow-staff', password: 'staff-pass', role: 'staff', instances: ['glow'] });
    r = await realFetch(base + '/api/instances/glow/whatsapp-cloud', { headers: { authorization: 'Basic ' + Buffer.from('glow-staff:staff-pass').toString('base64') } });
    assert.equal(r.status, 403, 'staff cannot see connection secrets');
    service.setCloudConnection('glow', { type: 'qr' });
    assert.equal(service.entry('glow').config.connection.type, 'qr'); assert.equal(service.cloudSetup('glow').tokenSet, true);

    console.log('PASS: official WhatsApp Business API — token check on start, verified webhook handshake, signed-message enforcement behind the login wall, AI reply sent through the API, profile capture, duplicate-delivery protection, write-only secrets, staff blocked from secrets, and per-bot switching back to QR.');
  } finally {
    globalThis.fetch = realFetch;
    if (server) { server.closeAllConnections(); server.close(); }
    fs.rmSync(root, { recursive: true, force: true });
  }
}
main().then(() => { process.exitCode = process.exitCode || 0; }).catch(e => { console.error(e); process.exitCode = 1; });
