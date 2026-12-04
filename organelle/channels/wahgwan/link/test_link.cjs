'use strict';
// Link service against a fake accounts socket, a fake WhatsApp client and a fake fetch.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const {Link, infer, turns, mediaText, WATCH} = require('./link.cjs');
const rec = (id, pn, body, extra = {}) => ({id, pn, body, type: 'chat', t: Math.floor(Date.now() / 1000), via: 'c.us', fromMe: false, self: false, ...extra});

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
    this.emit('wahgwan_record', rec(id._serialized, to.split('@')[0], text, {fromMe: true, self: to.startsWith('18765550100')}));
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
    hermes: {turn: async () => ({ok: false, error: 'no Hermes in this test'})}}).start();
  const send = value => peer.write(JSON.stringify(value) + '\n');
  await until(() => received.find(m => m.type === 'hello'));
  const close = async () => { await link.close(); server.close(); fs.rmSync(dir, {recursive: true, force: true}); };
  return {link, received, send, clients, close, dir};
}

test('account outbound pause blocks sends but retains observation', async () => {
  const h = await harness();
  try {
    h.send({type: 'accounts', accounts: [ACCOUNT]});
    const client = await until(() => h.clients[0]);
    client.emit('ready');
    await until(() => h.received.find(m => m.state === 'connected'));
    const paused = path.join(h.dir, 'outbound-paused');
    fs.mkdirSync(paused);
    fs.writeFileSync(path.join(paused, ACCOUNT), 'operator pause\n');
    h.send({type: 'send', op: 'pause-test', account: ACCOUNT, to: '18765550100', text: 'must not send'});
    const result = await until(() => h.received.find(m => m.op === 'pause-test'));
    assert.equal(result.ok, false);
    assert.equal(result.definite, true);
    assert.equal(client.sent.length, 0);
    client.emit('wahgwan_record', rec('observed', '18765550100', 'still observing', {self: true}));
    assert.ok(await until(() => h.received.find(m => m.message?.id === 'observed')));
  } finally { await h.close(); }
});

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

test('customer, @lid and self-chat records are forwarded once; records without a number are not', async () => {
  const h = await harness();
  try {
    h.send({type: 'accounts', accounts: [ACCOUNT]});
    const client = await until(() => h.clients[0]);
    client.emit('wahgwan_record', rec('m1', '18765550000', 'Hi there', {name: 'Dre'}));
    client.emit('wahgwan_record', rec('m1', '18765550000', 'Hi there', {name: 'Dre'}));
    client.emit('wahgwan_record', rec('m2', '18768127690', 'Via lid', {via: 'lid'}));
    client.emit('wahgwan_record', rec('m3', null, 'Unknown', {via: 'lid'}));
    client.emit('wahgwan_record', rec('m4', '18765550100', 'Note to self', {fromMe: true, self: true}));
    const inbound = await until(() => h.received.filter(m => m.type === 'inbound').length === 3 && h.received.filter(m => m.type === 'inbound'));
    assert.deepEqual(inbound.map(m => [m.message.id, m.message.number, m.message.text, !!m.message.self]),
      [['m1', '+18765550000', 'Hi there', false], ['m2', '+18768127690', 'Via lid', false], ['m4', '+18765550100', 'Note to self', true]]);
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
    client.emit('wahgwan_record', rec('true_18765550000@c.us_1', '18765550000', 'Hello from the bot', {fromMe: true}));
    client.emit('wahgwan_record', rec('phone-1', '18765550000', 'Typed on the phone', {fromMe: true}));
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

test('AI turns go through Hermes: main provider, then fallbacks, reporting which answered', async () => {
  const asked = [];
  const hermes = {turn: async request => { asked.push([request.provider, request.model, request.key, request.messages]);
    return request.provider === 'openai' ? {ok: false, error: 'HTTP 429: quota'} : {ok: true, text: ' answered by ' + request.provider + ' '}; }};
  const request = {system: 'Be brief.', messages: [{role: 'assistant', text: 'old greeting'}, {role: 'user', text: 'Hi'}, {role: 'user', text: 'Price?'}],
    attempts: [{provider: 'openai', model: 'gpt', key: 'k1'}, {provider: 'anthropic', model: 'claude', key: 'k2'}, {provider: 'gemini', model: 'g', key: 'k3'}]};
  assert.deepEqual(await infer(request, hermes), {ok: true, text: 'answered by anthropic', provider: 'anthropic', model: 'claude', failed: ['openai/gpt: HTTP 429: quota']});
  assert.deepEqual(asked.map(a => a.slice(0, 3)), [['openai', 'gpt', 'k1'], ['anthropic', 'claude', 'k2']]);
  assert.deepEqual(asked[0][3], [{role: 'user', text: 'Hi\nPrice?'}], 'roles alternate and start with the customer');
  const none = await infer({...request, attempts: []}, hermes);
  assert.equal(none.ok, false);
  assert.deepEqual(turns([{role: 'assistant', text: 'x'}]), []);
});

test('a send counts as accepted as soon as its echo appears, even if sendMessage is slow', async () => {
  const h = await harness();
  try {
    h.send({type: 'accounts', accounts: [ACCOUNT]});
    const client = await until(() => h.clients[0]);
    client.emit('ready');
    client.sendMessage = (to, text) => { setTimeout(() => client.emit('wahgwan_record', rec('echo-1', to.split('@')[0], text, {fromMe: true, self: true})), 20); return new Promise(() => {}); };
    h.send({type: 'send', op: 'slow', account: ACCOUNT, to: '18765550100', text: 'Assimilis · hermes\nok'});
    assert.deepEqual(await until(() => h.received.find(m => m.op === 'slow')), {type: 'sent', op: 'slow', ok: true, provider_id: 'echo-1'});
    assert.equal(h.received.filter(m => m.type === 'inbound').length, 0, 'the echo is not forwarded as a message');
  } finally { await h.close(); }
});

test('a connected page is noticed and watched even when the library never says ready', async () => {
  const h = await harness();
  try {
    const calls = [];
    h.send({type: 'accounts', accounts: [ACCOUNT]});
    const client = await until(() => h.clients[0]);
    client.pupPage = {isClosed: () => false, exposeFunction: async name => calls.push('expose:' + name),
      evaluate: async (fn, arg) => { calls.push(arg === undefined ? 'check' : 'watch'); return arg === undefined ? '18765550100' : (calls.filter(c => c === 'watch').length > 1 ? 'already' : 'attached'); }};
    const entry = h.link.clients.get(ACCOUNT);
    await h.link.check(ACCOUNT, entry);
    await h.link.check(ACCOUNT, entry);
    assert.deepEqual(await until(() => h.received.find(m => m.state === 'connected')), {type: 'state', account: ACCOUNT, state: 'connected', number: '+18765550100'});
    assert.equal(h.received.filter(m => m.state === 'connected').length, 1, 'connected is reported once');
    assert.deepEqual(calls, ['check', 'expose:onWahgwanRecord', 'watch', 'check', 'watch'], 'exposed once, re-attached on every check');
  } finally { await h.close(); }
});

test('voice notes and images are read with the owner key of each provider', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => { calls.push({url, options});
    const reply = url.includes('transcriptions') ? {text: 'how much is it'} : url.includes('anthropic') ? {content: [{type: 'text', text: 'A receipt for JMD 5,000'}]}
      : url.includes('googleapis') ? {candidates: [{content: {parts: [{text: 'transcript'}]}}]} : {choices: [{message: {content: 'A chart'}}]};
    return {ok: true, status: 200, json: async () => reply}; };
  const media = {mimetype: 'audio/ogg; codecs=opus', data: Buffer.from('fake').toString('base64')};
  assert.equal(await mediaText('voice', media, {provider: 'openai', model: 'gpt', key: 'k1'}, fetchImpl), 'how much is it');
  assert.ok(calls[0].options.body instanceof FormData);
  assert.equal(calls[0].options.headers.Authorization, 'Bearer k1');
  assert.equal(await mediaText('voice', media, {provider: 'gemini', model: 'gemini-x', key: 'k3'}, fetchImpl), 'transcript');
  assert.equal(JSON.parse(calls[1].options.body).contents[0].parts[1].inline_data.mime_type, 'audio/ogg');
  await assert.rejects(mediaText('voice', media, {provider: 'anthropic', model: 'c', key: 'k'}, fetchImpl), /cannot transcribe/);
  const image = {mimetype: 'image/jpeg', data: 'aGk='};
  assert.equal(await mediaText('image', image, {provider: 'anthropic', model: 'claude', key: 'k2'}, fetchImpl), 'A receipt for JMD 5,000');
  assert.equal(await mediaText('image', image, {provider: 'openrouter', model: 'm', key: 'k4'}, fetchImpl), 'A chart');
  assert.match(JSON.parse(calls.at(-1).options.body).messages[0].content[1].image_url.url, /^data:image\/jpeg;base64,aGk=$/);
});

test('a voice note is downloaded before it is forwarded, then read on request', async () => {
  const h = await harness();
  try {
    h.link.fetchImpl = async () => ({ok: true, status: 200, json: async () => ({text: 'send me the price'})});
    h.send({type: 'accounts', accounts: [ACCOUNT]});
    const client = await until(() => h.clients[0]);
    client.getMessageById = async id => ({downloadMedia: async () => ({mimetype: 'audio/ogg', data: 'b2dn'})});
    client.emit('wahgwan_record', rec('v1', '18765550000', '', {type: 'ptt'}));
    const inbound = await until(() => h.received.find(m => m.type === 'inbound'));
    assert.equal(inbound.message.media_type, 'ptt');
    h.send({type: 'media_text', account: ACCOUNT, req: 'r1', id: 'v1', kind: 'voice', attempts: [{provider: 'openai', model: 'gpt', key: 'k'}]});
    assert.deepEqual(await until(() => h.received.find(m => m.req === 'r1')), {type: 'media_done', req: 'r1', ok: true, text: 'send me the price'});
    h.send({type: 'media_text', account: ACCOUNT, req: 'r2', id: 'v1', kind: 'voice', attempts: [{provider: 'openai', model: 'gpt', key: 'k'}]});
    assert.equal((await until(() => h.received.find(m => m.req === 'r2'))).ok, false, 'bytes are dropped once read');
  } finally { await h.close(); }
});

test('when sendMessage returns nothing (an @lid chat), the echo provides the id', async () => {
  const h = await harness();
  try {
    h.send({type: 'accounts', accounts: [ACCOUNT]});
    const client = await until(() => h.clients[0]);
    client.emit('ready');
    client.sendMessage = async (to, text) => { setTimeout(() => client.emit('wahgwan_record', rec('lid-echo', to.split('@')[0], text, {fromMe: true, self: true})), 30); return undefined; };
    h.send({type: 'send', op: 'lid', account: ACCOUNT, to: '18765550100', text: 'hello me'});
    assert.deepEqual(await until(() => h.received.find(m => m.op === 'lid')), {type: 'sent', op: 'lid', ok: true, provider_id: 'lid-echo'});
  } finally { await h.close(); }
});

test('the page listener handles current WhatsApp ids (no _serialized), @lid senders and the self chat', async () => {
  let handler; const records = [];
  const wid = (user, server) => ({_serialized: user + '@' + server, user});
  const msgId = text => ({fromMe: false, toString: () => 'false_' + text});
  global.window = {require: name => name === 'WAWebCollections' ? {Msg: {on: (event, fn) => { handler = fn; }}}
    : {getMaybeMeLidUser: () => wid('999', 'lid'), getMaybeMePnUser: () => wid('18765550100', 'c.us')},
    WWebJS: {enforceLidAndPnRetrieval: async () => ({phone: wid('18768127690', 'c.us')})},
    onWahgwanRecord: async record => { records.push(record); }};
  try {
    const now = Math.floor(Date.now() / 1000);
    assert.equal(await WATCH(now - 60), 'attached');
    await handler({id: msgId('a'), t: now, type: 'chat', body: 'hi', from: wid('555', 'lid'), to: wid('999', 'lid'), notifyName: 'Dre'});
    await handler({id: {...msgId('b'), fromMe: true, toString: () => 'true_b'}, t: now, type: 'chat', body: 'note', from: wid('999', 'lid'), to: wid('999', 'lid')});
    await handler({id: msgId('a'), t: now, type: 'chat', body: 'hi', from: wid('555', 'lid')});
    await handler({id: msgId('c'), t: now - 600, type: 'chat', body: 'old', from: wid('555', 'lid')});
    await handler({id: msgId('d'), t: now, type: 'gp2', from: wid('1', 'g.us')});
    assert.deepEqual(records.map(r => [r.id, r.pn, r.self, r.body]), [['false_a', '18768127690', false, 'hi'], ['true_b', '18765550100', true, 'note']]);
    assert.equal(await WATCH(now), 'already');
  } finally { delete global.window; }
});

test('a send to "group:<name>" goes to the group with that name, and an unknown or unclear name is refused', async () => {
  const h = await harness();
  try {
    h.send({type: 'accounts', accounts: [ACCOUNT]});
    const client = await until(() => h.clients[0]);
    client.getChats = async () => [
      {isGroup: true, name: 'Corrville Group', id: {_serialized: '120363000000000001@g.us'}},
      {isGroup: true, name: 'Corrville Staff', id: {_serialized: '120363000000000002@g.us'}},
      {isGroup: true, name: 'Family', id: {_serialized: '120363000000000003@g.us'}},
      {isGroup: false, name: 'Corrville', id: {_serialized: '18765550000@c.us'}}];
    client.emit('ready');
    h.send({type: 'send', op: 'g1', account: ACCOUNT, to: 'group:corrville group', text: 'Monthly report'});
    assert.equal((await until(() => h.received.find(m => m.op === 'g1'))).ok, true);
    assert.equal(client.sent.at(-1).to, '120363000000000001@g.us');
    h.send({type: 'send', op: 'g2', account: ACCOUNT, to: 'group:Fam', text: 'x'});
    await until(() => h.received.find(m => m.op === 'g2'));
    assert.equal(client.sent.at(-1).to, '120363000000000003@g.us');
    h.send({type: 'send', op: 'g3', account: ACCOUNT, to: 'group:Corrville', text: 'x'});
    assert.match((await until(() => h.received.find(m => m.op === 'g3'))).error, /more than one/);
    h.send({type: 'send', op: 'g4', account: ACCOUNT, to: 'group:Nobody', text: 'x'});
    assert.match((await until(() => h.received.find(m => m.op === 'g4'))).error, /no WhatsApp group/);
  } finally { await h.close(); }
});

test('accepts large attachment lines over 2 MB without dropping the socket', async () => {
  const h = await harness();
  try {
    h.send({type: 'accounts', accounts: [ACCOUNT]});
    const client = await until(() => h.clients[0]);
    client.emit('ready');
    const big = 'A'.repeat(3 * 1024 * 1024);
    h.send({type: 'send', op: 'big1', account: ACCOUNT, to: '18765550000', text: big});
    const reply = await until(() => h.received.find(m => m.op === 'big1'));
    assert.equal(reply.ok, true);
    assert.equal(client.sent.at(-1).text.length, big.length);
  } finally { await h.close(); }
});
