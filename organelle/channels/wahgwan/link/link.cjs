'use strict';
// Wha Gwan link service: one WhatsApp Web session per linked account.
// Runs as its own OS user. It connects to the accounts service socket, reports
// QR codes, connection state and messages, and carries out the sends and AI calls
// it is asked for. It decides nothing and stores no API key or message.
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');

const MAX_LINE = 2 * 1024 * 1024;
const INFER_TIMEOUT = 45000;
const RESTART_DELAY = 15000;
const ACCOUNT = /^[0-9a-f]{32}$/;
const DIGITS = /^[1-9][0-9]{6,14}$/;

function log(event, detail = {}) {
  // Events and ids only: never message text, numbers or keys.
  process.stdout.write(JSON.stringify({at: new Date().toISOString(), event, ...detail}) + '\n');
}

// Provider calls. Roles alternate and start with the customer, as every API expects.
function turns(messages) {
  const merged = [];
  for (const m of messages || []) {
    if (!m || typeof m.text !== 'string' || !['user', 'assistant'].includes(m.role)) continue;
    const last = merged[merged.length - 1];
    if (last && last.role === m.role) last.text += '\n' + m.text; else merged.push({role: m.role, text: m.text});
  }
  while (merged.length && merged[0].role !== 'user') merged.shift();
  return merged;
}

async function infer(request, fetchImpl = fetch) {
  const {provider, model, key, system, json} = request;
  const history = turns(request.messages);
  const maxTokens = Math.min(Number(request.max_tokens) || 400, 2000);
  if (!history.length) throw Error('nothing to answer');
  let url, headers = {'Content-Type': 'application/json'}, body, pick;
  if (provider === 'openai' || provider === 'openrouter') {
    url = provider === 'openai' ? 'https://api.openai.com/v1/chat/completions' : 'https://openrouter.ai/api/v1/chat/completions';
    headers.Authorization = 'Bearer ' + key;
    body = {model, messages: [{role: 'system', content: system}, ...history.map(m => ({role: m.role, content: m.text}))],
      ...(provider === 'openai' ? {max_completion_tokens: maxTokens} : {max_tokens: maxTokens}),
      ...(json ? {response_format: {type: 'json_object'}} : {})};
    pick = data => data.choices?.[0]?.message?.content;
  } else if (provider === 'anthropic') {
    url = 'https://api.anthropic.com/v1/messages';
    Object.assign(headers, {'x-api-key': key, 'anthropic-version': '2023-06-01'});
    body = {model, system, max_tokens: maxTokens, messages: history.map(m => ({role: m.role, content: m.text}))};
    pick = data => (data.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
  } else if (provider === 'gemini') {
    url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
    headers['x-goog-api-key'] = key;
    body = {systemInstruction: {parts: [{text: system}]},
      contents: history.map(m => ({role: m.role === 'assistant' ? 'model' : 'user', parts: [{text: m.text}]})),
      generationConfig: {maxOutputTokens: maxTokens, ...(json ? {responseMimeType: 'application/json'} : {})}};
    pick = data => (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
  } else throw Error('unsupported provider');
  const response = await fetchImpl(url, {method: 'POST', headers, body: JSON.stringify(body), redirect: 'error',
    signal: AbortSignal.timeout(INFER_TIMEOUT)});
  let data; try { data = await response.json(); } catch { data = {}; }
  if (!response.ok) throw Error(provider + ' HTTP ' + response.status + (data.error?.message ? ': ' + String(data.error.message).slice(0, 120) : ''));
  const text = pick(data);
  if (typeof text !== 'string' || !text.trim()) throw Error(provider + ' returned no text');
  return text.trim();
}

class Link {
  constructor({socketPath, stateDir, makeClient, toDataURL, fetchImpl = fetch}) {
    Object.assign(this, {socketPath, stateDir, makeClient, toDataURL, fetchImpl});
    this.clients = new Map();   // account -> {client, ready, number, stopping}
    this.pending = new Map();   // account -> [{to, text}] sends not yet echoed
    this.ours = new Set();      // provider ids of messages we sent
    this.socket = null;
    this.closed = false;
  }

  start() { this.connect(); return this; }

  connect() {
    if (this.closed) return;
    const socket = net.createConnection(this.socketPath);
    let buffer = '';
    socket.setEncoding('utf8');
    socket.on('connect', () => { this.socket = socket; log('connected'); this.write({type: 'hello', version: 1}); });
    socket.on('data', chunk => {
      buffer += chunk;
      if (buffer.length > MAX_LINE && !buffer.includes('\n')) { socket.destroy(); return; }
      let index;
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index); buffer = buffer.slice(index + 1);
        let message; try { message = JSON.parse(line); } catch { socket.destroy(); return; }
        this.handle(message).catch(error => log('handler_error', {type: message?.type, error: error.message}));
      }
    });
    socket.on('error', error => log('socket_error', {error: error.code || error.message}));
    socket.on('close', () => {
      if (this.socket === socket) this.socket = null;
      // Keeps the process alive while the accounts service is restarting.
      if (!this.closed) setTimeout(() => this.connect(), 2000);
    });
  }

  write(value) {
    if (this.socket && !this.socket.destroyed) this.socket.write(JSON.stringify(value) + '\n');
  }

  async handle(message) {
    if (message.type === 'accounts' && Array.isArray(message.accounts)) {
      const wanted = new Set(message.accounts.filter(a => ACCOUNT.test(a)));
      for (const account of wanted) if (!this.clients.has(account)) this.open(account);
      for (const account of [...this.clients.keys()]) if (!wanted.has(account)) await this.stop(account);
    } else if (message.type === 'logout' && ACCOUNT.test(message.account)) {
      await this.stop(message.account, {logout: true});
    } else if (message.type === 'send') {
      this.write({type: 'sent', op: message.op, ...await this.send(message)});
    } else if (message.type === 'infer') {
      try { this.write({type: 'inferred', req: message.req, ok: true, text: await infer(message, this.fetchImpl)}); }
      catch (error) { log('infer_failed', {provider: message.provider, error: error.message}); this.write({type: 'inferred', req: message.req, ok: false, error: error.message}); }
    }
  }

  open(account) {
    const entry = {ready: false, number: null, stopping: false};
    this.clients.set(account, entry);
    this.write({type: 'state', account, state: 'starting'});
    const client = entry.client = this.makeClient(account, path.join(this.stateDir, 'sessions'));
    client.on('qr', async qr => {
      try { this.write({type: 'qr', account, image: await this.toDataURL(qr, {margin: 1, width: 320})}); log('qr', {account}); }
      catch (error) { log('qr_failed', {account, error: error.message}); }
    });
    client.on('ready', () => {
      entry.ready = true; entry.number = client.info?.wid?.user || null;
      this.write({type: 'state', account, state: 'connected', ...(DIGITS.test(entry.number || '') ? {number: '+' + entry.number} : {})});
      log('ready', {account});
    });
    client.on('auth_failure', () => this.write({type: 'state', account, state: 'failed', detail: 'WhatsApp refused the saved login. Unlink and scan again.'}));
    client.on('disconnected', reason => {
      entry.ready = false;
      this.write({type: 'state', account, state: 'disconnected', detail: String(reason || '').slice(0, 80)});
      if (!entry.stopping) this.restart(account, entry);
    });
    client.on('message', msg => this.inbound(account, msg, false).catch(error => log('inbound_error', {account, error: error.message})));
    client.on('message_create', msg => {
      if (msg.fromMe) this.inbound(account, msg, true).catch(error => log('inbound_error', {account, error: error.message}));
    });
    client.initialize().catch(error => {
      log('initialize_failed', {account, error: error.message});
      this.write({type: 'state', account, state: 'failed', detail: 'Could not start WhatsApp Web. Retrying.'});
      if (!entry.stopping) this.restart(account, entry);
    });
  }

  restart(account, entry) {
    setTimeout(async () => {
      if (entry.stopping || this.clients.get(account) !== entry) return;
      try { await entry.client.destroy(); } catch {}
      this.clients.delete(account);
      this.open(account);
    }, RESTART_DELAY).unref();
  }

  async stop(account, {logout = false} = {}) {
    const entry = this.clients.get(account);
    if (entry) {
      entry.stopping = true;
      this.clients.delete(account);
      try { if (logout && entry.ready) await entry.client.logout(); } catch (error) { log('logout_failed', {account, error: error.message}); }
      try { await entry.client.destroy(); } catch {}
    }
    if (logout) fs.rmSync(path.join(this.stateDir, 'sessions', 'session-' + account), {recursive: true, force: true});
    this.write({type: 'state', account, state: 'disconnected', detail: logout ? 'Unlinked' : 'Stopped'});
  }

  async number(msg, chatId) {
    if (chatId.endsWith('@c.us')) return chatId.split('@')[0];
    // Newer WhatsApp hides numbers behind @lid ids; ask for the contact's number.
    try { const contact = await msg.getContact(); return contact?.number || null; } catch { return null; }
  }

  async inbound(account, msg, fromMe) {
    const chatId = fromMe ? msg.to : msg.from;
    if (typeof chatId !== 'string' || chatId.endsWith('@g.us') || chatId === 'status@broadcast' || msg.isStatus || msg.broadcast) return;
    if (!chatId.endsWith('@c.us') && !chatId.endsWith('@lid')) return;
    const id = msg.id?._serialized;
    if (!id) return;
    if (fromMe) {
      if (this.ours.has(id)) return;
      // The echo of our own send can arrive before sendMessage resolves.
      const queue = this.pending.get(account) || [];
      const index = queue.findIndex(p => p.text === msg.body && chatId.startsWith(p.to + '@'));
      if (index >= 0) { queue.splice(index, 1); this.ours.add(id); return; }
    }
    const digits = await this.number(msg, chatId);
    if (!DIGITS.test(digits || '')) { log('inbound_skipped', {account, reason: 'no phone number'}); return; }
    this.write({type: 'inbound', account, message: {
      id, number: '+' + digits, text: typeof msg.body === 'string' ? msg.body : '', timestamp: msg.timestamp,
      name: fromMe ? undefined : (msg._data?.notifyName || undefined), from_me: fromMe || undefined,
      media_type: msg.hasMedia ? msg.type : undefined, forwarded: msg.isForwarded || undefined}});
  }

  async send({account, to, text}) {
    const entry = this.clients.get(account);
    if (!entry || !entry.ready) return {ok: false, definite: true, error: 'line not connected'};
    if (!DIGITS.test(String(to)) || typeof text !== 'string' || !text) return {ok: false, definite: true, error: 'invalid send'};
    const queue = this.pending.get(account) || []; this.pending.set(account, queue);
    const marker = {to, text}; queue.push(marker);
    try {
      const sent = await entry.client.sendMessage(to + '@c.us', text);
      const id = sent?.id?._serialized;
      if (!id) return {ok: false, definite: false, error: 'no message id'};
      this.ours.add(id);
      if (this.ours.size > 5000) this.ours = new Set([...this.ours].slice(-2500));
      return {ok: true, provider_id: id};
    } catch (error) {
      // After sendMessage starts we cannot know whether it went out.
      log('send_failed', {account, error: error.message});
      return {ok: false, definite: false, error: 'send outcome unknown'};
    } finally {
      setTimeout(() => { const i = queue.indexOf(marker); if (i >= 0) queue.splice(i, 1); }, 60000).unref();
    }
  }

  async close() {
    this.closed = true;
    for (const account of [...this.clients.keys()]) await this.stop(account);
    this.socket?.destroy();
  }
}

module.exports = {Link, infer, turns};

if (require.main === module) {
  const {Client, LocalAuth} = require('whatsapp-web.js');
  const QRCode = require('qrcode');
  const stateDir = process.env.LINK_STATE || '/var/lib/assimilis-wahgwan-link';
  const link = new Link({
    socketPath: process.env.LINK_SOCKET || '/run/assimilis-wahgwan-link/accounts.sock',
    stateDir, toDataURL: QRCode.toDataURL,
    makeClient: (account, dataPath) => new Client({
      authStrategy: new LocalAuth({clientId: account, dataPath}),
      puppeteer: {headless: true, executablePath: process.env.CHROME || '/usr/bin/google-chrome',
        args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--no-first-run']}})
  }).start();
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => link.close().finally(() => process.exit(0)));
}
