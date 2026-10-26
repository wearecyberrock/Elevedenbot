'use strict';
// Link service against a fake accounts socket, a fake WhatsApp client and a fake fetch.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const {Link, infer, turns} = require('./link.cjs');

const ACCOUNT = 'a'.repeat(32);
const until = async (check, ms = 3000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { const value = check(); if (value) return value; await new Promise(r => setTimeout(r, 10)); }
  throw Error('timed out');
};

class FakeClient extends EventEmitter {
  constructor() { super(); this.sent = []; this.info = {wid: {user: '18765550100'}}; this.destroyed = false; }
  async initialize() {}
  async destroy() { this.destroyed = true; }
  async logout() { this.loggedOut = true; }
  async sendMessage(to, text) {
    this.sent.push({to, text});
    if (this.fail) throw Error('page crashed');
    const id = {_serialized: 'true_' + to + '_' + this.sent.length};
    // WhatsApp Web echoes our own message before sendMessage resolves.
    this.emit('message_create', {fromMe: true, to, body: text, id: {_serialized: id._serialized}});
    return {id};
  }
}

async function harness() {
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'link-'));
  const socketPath = path.join(dir, 's.sock');
  const received = [];
  let peer;
  const server = net.createServer(sock => {
    peer = sock; let buffer = '';
    sock.setEncoding('utf8');
    sock.on('data', chunk => { buffer += chunk; let i; while ((i = buffer.indexOf('\n')) >= 0) { received.push(JSON.parse(buffer.slice(0, i))); buffer = buffer.slice(i + 1); } });
  });
  await new Promise(r => server.listen(socketPath, r));
  const clients = [];
  const link = new Link({socketPath, stateDir: dir, toDataURL: async qr => 'data:image/png;base64,' + Buffer.from(qr).toString('base64'),
    makeClient: () => { const c = new FakeClient(); clients.push(c); return c; },
    fetchImpl: async () => { throw Error('no network in tests'); }}).start();
  const send = value => peer.write(JSON.stringify(value) + '\n');
  await until(() => received.find(m => m.type === 'hello'));
  const close = async () => { await link.close(); server.close(); fs.rmSync(dir, {recursive: true, force: true}); };
  return {link, received, send, clients, close};
}

test('accounts start a session that reports its QR and connected number', async () => {
  const h = await harness();
  try {
    h.send({type: 'accounts', accounts: [ACCOUNT, 'not-an-account']});
    const client = await until(() => h.clients[0]);
    assert.equal(h.clients.length, 1);
    client.emit('qr', 'qr-payload');
    const qr = await until(() => h.received.find(m => m.type === 'qr'));
    assert.deepEqual(qr, {type: 'qr', account: ACCOUNT, image: 'data:image/png;base64,' + Buffer.from('qr-payload').toString('base64')});
    client.emit('ready');
    assert.deepEqual(await until(() => h.received.find(m => m.state === 'connected')), {type: 'state', account: ACCOUNT, state: 'connected', number: '+18765550100'});
    h.send({type: 'accounts', accounts: []});
    await until(() => client.destroyed);
  } finally { await h.close(); }
});

test('customer messages are forwarded with their number; groups and status are not', async () => {
  const h = await harness();
  try {
    h.send({type: 'accounts', accounts: [ACCOUNT]});
    const client = await until(() => h.clients[0]);
    client.emit('message', {from: '120363000000@g.us', body: 'group', id: {_serialized: 'g1'}});
    client.emit('message', {from: 'status@broadcast', body: 'status', id: {_serialized: 's1'}});
    client.emit('message', {from: '18765550000@c.us', body: 'Hi there', id: {_serialized: 'm1'}, timestamp: 1700000000, _data: {notifyName: 'Dre'}});
    client.emit('message', {from: '99999@lid', body: 'Via lid', id: {_serialized: 'm2'}, getContact: async () => ({number: '447700900000'})});
    const inbound = await until(() => h.received.filter(m => m.type === 'inbound').length === 2 && h.received.filter(m => m.type === 'inbound'));
    assert.deepEqual(inbound.map(m => [m.message.id, m.message.number, m.message.text]), [['m1', '+18765550000', 'Hi there'], ['m2', '+447700900000', 'Via lid']]);
    assert.equal(inbound[0].message.name, 'Dre');
  } finally { await h.close(); }
});

test('sends report the provider id and their echo is not a phone reply', async () => {
  const h = await harness();
  try {
    h.send({type: 'accounts', accounts: [ACCOUNT]});
    const client = await until(() => h.clients[0]);
    h.send({type: 'send', op: 'op0', account: ACCOUNT, to: '18765550000', text: 'too early'});
    assert.deepEqual(await until(() => h.received.find(m => m.op === 'op0')), {type: 'sent', op: 'op0', ok: false, definite: true, error: 'line not connected'});
    client.emit('ready');
    h.send({type: 'send', op: 'op1', account: ACCOUNT, to: '18765550000', text: 'Hello from the bot'});
    const sent = await until(() => h.received.find(m => m.op === 'op1'));
    assert.deepEqual(sent, {type: 'sent', op: 'op1', ok: true, provider_id: 'true_18765550000@c.us_1'});
    assert.deepEqual(client.sent, [{to: '18765550000@c.us', text: 'Hello from the bot'}]);
    client.emit('message_create', {fromMe: true, to: '18765550000@c.us', body: 'Hello from the bot', id: {_serialized: 'true_18765550000@c.us_1'}});
    client.emit('message_create', {fromMe: true, to: '18765550000@c.us', body: 'Typed on the phone', id: {_serialized: 'phone-1'}});
    const inbound = await until(() => h.received.find(m => m.type === 'inbound'));
    assert.deepEqual([inbound.message.id, inbound.message.from_me, inbound.message.text], ['phone-1', true, 'Typed on the phone']);
    assert.equal(h.received.filter(m => m.type === 'inbound').length, 1);
    client.fail = true;
    h.send({type: 'send', op: 'op2', account: ACCOUNT, to: '18765550000', text: 'maybe'});
    assert.deepEqual(await until(() => h.received.find(m => m.op === 'op2')), {type: 'sent', op: 'op2', ok: false, definite: false, error: 'send outcome unknown'});
  } finally { await h.close(); }
});

test('logout removes the saved WhatsApp session', async () => {
  const h = await harness();
  try {
    h.send({type: 'accounts', accounts: [ACCOUNT]});
    const client = await until(() => h.clients[0]);
    client.emit('ready');
    const session = path.join(h.link.stateDir, 'sessions', 'session-' + ACCOUNT);
    fs.mkdirSync(session, {recursive: true});
    h.send({type: 'logout', account: ACCOUNT});
    await until(() => !fs.existsSync(session));
    assert.equal(client.loggedOut, true);
  } finally { await h.close(); }
});

test('AI calls use each provider\'s own request shape', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({url, headers: options.headers, body: JSON.parse(options.body)});
    const reply = url.includes('anthropic') ? {content: [{type: 'text', text: 'claude says hi'}]}
      : url.includes('googleapis') ? {candidates: [{content: {parts: [{text: 'gemini says hi'}]}}]}
      : {choices: [{message: {content: 'gpt says hi'}}]};
    return {ok: true, status: 200, json: async () => reply};
  };
  const base = {model: 'm', key: 'sk-fixture', system: 'Be brief.', messages: [{role: 'assistant', text: 'old greeting'}, {role: 'user', text: 'Hi'}, {role: 'user', text: 'Price?'}]};
  assert.equal(await infer({...base, provider: 'openai', json: true}, fetchImpl), 'gpt says hi');
  assert.equal(calls[0].url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(calls[0].headers.Authorization, 'Bearer sk-fixture');
  assert.deepEqual(calls[0].body.messages, [{role: 'system', content: 'Be brief.'}, {role: 'user', content: 'Hi\nPrice?'}]);
  assert.deepEqual(calls[0].body.response_format, {type: 'json_object'});
  assert.equal(await infer({...base, provider: 'anthropic'}, fetchImpl), 'claude says hi');
  assert.equal(calls[1].headers['x-api-key'], 'sk-fixture');
  assert.equal(calls[1].body.system, 'Be brief.');
  assert.equal(await infer({...base, provider: 'gemini'}, fetchImpl), 'gemini says hi');
  assert.equal(calls[2].headers['x-goog-api-key'], 'sk-fixture');
  assert.ok(!calls[2].url.includes('sk-fixture'), 'the key never goes in a URL');
  assert.equal(await infer({...base, provider: 'openrouter'}, fetchImpl), 'gpt says hi');
  await assert.rejects(infer({...base, provider: 'openai'}, async () => ({ok: false, status: 401, json: async () => ({error: {message: 'bad key'}})})), /HTTP 401: bad key/);
  await assert.rejects(infer({...base, provider: 'local'}, fetchImpl), /unsupported provider/);
  assert.deepEqual(turns([{role: 'assistant', text: 'x'}]), []);
});
