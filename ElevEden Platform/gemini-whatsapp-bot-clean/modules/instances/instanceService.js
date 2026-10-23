const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { GatewayEngine } = require('../gateway/gatewayEngine');
const { openHandoff, updateHandoff } = require('../handoff/handoff');
const { parseCommand, normalizeLesson } = require('../access/ownerCommands');
const { normalizeNumbers, isAdminSender, creatorNumbers } = require('../access/adminNumbers');
const { deriveJourney } = require('../business/customerJourney');
const { ProviderPool } = require('./providerPool');
const { getCustomerContext } = require('../../customerService');
const { fetchPreviousContext, mergeHistory } = require('../whatsapp/historyContext');
const { updateCustomerProfile, editCustomerProfile } = require('../../customerProfile');
const { buildRows, toCSV, SheetSync, validateWebhookUrl, writeCsvFile, APPS_SCRIPT } = require('../business/customerLedger');
const { normalizeLogo, saveLogo, readLogo, applyBrand } = require('./branding');
const { buildPlaybook, uniqueId } = require('./botTemplates');
const { CloudApiClient } = require('../whatsapp/cloudApiClient');
const crypto = require('crypto');

function atomicWrite(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file + '.tmp', JSON.stringify(value, null, 2), { mode: 0o600 });
  fs.renameSync(file + '.tmp', file);
}
function read(file, fallback) { return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback; }
function validId(id) {
  if (!/^[a-z0-9][a-z0-9_-]{0,47}$/.test(String(id))) throw new Error('Use a unique ID with lowercase letters, numbers, hyphens or underscores');
  return id;
}
function validateConfig(input) {
  const id = validId(input.id);
  const label = String(input.label || id).trim().slice(0, 100);
  const playbook = String(input.playbook || '').trim();
  if (!playbook || playbook.length > 40000) throw new Error('A business playbook of 1–40,000 characters is required');
  const provider = input.provider || 'auto';
  if (!['openai', 'gemini', 'auto'].includes(provider)) throw new Error('Unknown provider');
  const credentials = input.credentials || [];
  if (!Array.isArray(credentials) || credentials.length > 128) throw new Error('Use at most 128 credential bindings');
  const seen = new Set();
  for (const b of credentials) {
    if (!['openai', 'gemini'].includes(b.provider) || !/^[A-Za-z_][A-Za-z0-9_]{0,99}$/.test(b.variable)) throw new Error('Use an environment variable name, never a key value');
    if (seen.has(b.variable)) throw new Error('Duplicate credential binding');
    seen.add(b.variable);
  }
  const dailyBudgetUsd = Number(input.dailyBudgetUsd ?? 5);
  if (!Number.isFinite(dailyBudgetUsd) || dailyBudgetUsd <= 0 || dailyBudgetUsd > 1000) throw new Error('Daily budget must be between 0 and 1000 USD');
  const phone = String(input.phone || '').replace(/\D/g, '');
  if (phone && !/^\d{8,15}$/.test(phone)) throw new Error('Phone must include country code');
  const promptId = String(input.promptId || '').trim();
  if (promptId && !/^pmpt_[a-zA-Z0-9]{8,100}$/.test(promptId)) throw new Error('Use a valid OpenAI stored prompt ID');
  const verifiedEvidence = input.verifiedEvidence || [];
  if (!Array.isArray(verifiedEvidence) || verifiedEvidence.length > 20 || verifiedEvidence.some(e => typeof e !== 'string' || !e.trim() || e.length > 1000)) throw new Error('Use at most 20 verified, consented case summaries of up to 1,000 characters');
  const brandIn = input.brand || {};
  const brand = { company: String(brandIn.company || '').trim().slice(0, 80), autoApply: brandIn.autoApply !== false, applied: brandIn.applied && typeof brandIn.applied === 'object' ? { at: Number(brandIn.applied.at) || 0, name: String(brandIn.applied.name || ''), photo: String(brandIn.applied.photo || ''), error: brandIn.applied.error ? String(brandIn.applied.error).slice(0, 200) : null } : null };
  // WhatsApp connection: 'qr' = WhatsApp Web linked device (unofficial, ban risk) · 'cloud' = official Business Platform API.
  const connIn = input.connection || {};
  const connection = { type: connIn.type === 'cloud' ? 'cloud' : 'qr', phoneNumberId: String(connIn.phoneNumberId || '').replace(/\D/g, '').slice(0, 30), wabaId: String(connIn.wabaId || '').replace(/\D/g, '').slice(0, 30), apiVersion: /^v\d{2}\.\d$/.test(String(connIn.apiVersion || '')) ? connIn.apiVersion : 'v21.0' };
  const sheetIn = input.sheet || {};
  const sheet = { enabled: !!sheetIn.enabled, webhookUrl: String(sheetIn.webhookUrl || '').trim().slice(0, 500), secret: String(sheetIn.secret || '').slice(0, 100), includeMessages: sheetIn.includeMessages !== false };
  return { id, label, brand, sheet, connection, playbook, provider, credentials: credentials.map(b => ({ provider: b.provider, variable: b.variable })),
    phone, ownerPhone:String(input.ownerPhone||'').replace(/\D/g,''), adminNumbers:normalizeNumbers(input.adminNumbers ?? (input.ownerPhone ? [String(input.ownerPhone)] : [])), promptId, verifiedEvidence, dailyBudgetUsd, models: { openai: String(input.models?.openai || 'gpt-4o-mini'), gemini: String(input.models?.gemini || 'gemini-3.8-flash') } };
}

// While a chat waits for staff, the customer gets one short, honest holding message (no AI cost) instead of
// silence: at most once per HANDOFF_HOLD_MINUTES, never once a staff member is talking in that chat.
// Live stress test: "paid but no access" customers judged the bot as a complaint when it went quiet or repeated itself.
const HOLD_MS = Math.max(1, Number(process.env.HANDOFF_HOLD_MINUTES) || 10) * 60000;
function handoffRef(chat, record) { const n = String(chat).split('@')[0].replace(/\D/g, '').slice(-4) || '0000'; return 'EV-' + n + '-' + Math.floor((record.time || record.at || Date.now()) / 60000).toString(36).slice(-3).toUpperCase(); }
function holdingMessage(config, record, ref) {
  const payment = /payment|receipt|paid|refund/i.test(record.reason || '');
  return 'Thanks for your patience. Your request is with the ' + (config.brand?.company || config.label || 'team') + ' team (ref ' + ref + '). '
    + 'A staff member will reply right here in this chat.' + (payment ? ' To speed things up, please send your payment receipt or transfer reference if you haven\u2019t already.' : '');
}
const positiveInt = (v, fallback) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : fallback; };

// Per-bot queues behind the GatewayEngine interface the rest of the app already uses
// (executeQueued, getStatus, setKillswitch, activeCalls, queue). Senders are "<botId>:<chat>".
class BotLanes {
  constructor(options) { this.options = options; this.lanes = new Map(); this.killed = false; this.maxConcurrent = options.maxConcurrent; this.maxQueue = options.maxQueue; }
  lane(botId) {
    let g = this.lanes.get(botId);
    if (!g) { g = new GatewayEngine(this.options); g.setKillswitch(this.killed); this.lanes.set(botId, g); }
    return g;
  }
  executeQueued(taskFn, priority, senderId = 'anonymous') { return this.lane(String(senderId).split(':')[0]).executeQueued(taskFn, priority, senderId); }
  get activeCalls() { let n = 0; for (const g of this.lanes.values()) n += g.activeCalls; return n; }
  get queue() { return [...this.lanes.values()].flatMap(g => g.queue); }
  setKillswitch(engaged) { this.killed = !!engaged; for (const g of this.lanes.values()) g.setKillswitch(this.killed); }
  getStatus() {
    const s = { active: 0, waiting: 0, maxConcurrent: this.maxConcurrent, maxQueue: this.maxQueue, perBot: true, bots: this.lanes.size, completed: 0, failed: 0, estimatedCostUsd: 0, dailyCostCap: this.options.dailyCostCap, paused: this.killed };
    for (const g of this.lanes.values()) { const x = g.getStatus(); s.active += x.active; s.waiting += x.waiting; s.completed += x.completed; s.failed += x.failed; s.estimatedCostUsd += x.estimatedCostUsd; }
    return s;
  }
}

class InstanceService extends EventEmitter {
  constructor({ root, clientFactory, providerFactory, formatter = text => text, maxActive = 3, platform, sheetSync } = {}) {
    super();
    this.sheets = sheetSync || new SheetSync();
    this.root = root || path.join(__dirname, '..', '..', 'data', 'instances');
    if(!Number.isInteger(maxActive)||maxActive<1||maxActive>32)throw new Error("Configure 1–32 active business phones.");
    this.maxActive = maxActive;
    this.platform = platform;
    this.clientFactory = clientFactory || this.createWhatsAppClient.bind(this);
    this.providerFactory = providerFactory || (() => new ProviderPool());
    this.formatter = formatter;
    this.entries = new Map();
    // Each business bot gets its own reply lanes, so one client's rush never slows another client.
    // Stress test (tests/stress_ultimate.js): one shared 4-lane queue dropped 32% of messages at 100 customers.
    this.gateway = new BotLanes({ maxConcurrent: positiveInt(process.env.BOT_MAX_CONCURRENT, 8), maxQueue: positiveInt(process.env.BOT_MAX_QUEUE, 500), maxPerMinute: 20, dailyCostCap: Infinity });
    fs.mkdirSync(this.root, { recursive: true, mode: 0o700 });
    for (const name of fs.readdirSync(this.root)) {
      if (!/^[a-z0-9][a-z0-9_-]{0,47}$/.test(name)) continue;
      const file = path.join(this.root, name, 'config.json');
      if (fs.existsSync(file)) this.load(validateConfig(read(file)));
    }
  }
  dir(id) { return path.join(this.root, validId(id)); }
  entry(id) { const entry = this.entries.get(validId(id)); if (!entry) throw new Error('Instance not found'); return entry; }
  load(config) {
    const state = read(path.join(this.dir(config.id), 'state.json'), { chats: {}, processed: {}, usage: { day: '', cost: 0, tokens: 0 }, attention: {} });
    state.historyStatus ||= {};
    state.profiles ||= {};
    state.closedHandoffs ||= [];
    state.deletedCustomers ||= {};
    for (const [id, record] of Object.entries(state.processed)) if (['pending', 'sending'].includes(record.status)) record.status = 'interrupted';
    const entry = { config, state, status: 'stopped', client: null, qr: null, pairingCode: null, providers: this.providerFactory(), error: null };
    this.entries.set(config.id, entry);
    this.persist(entry);
    return entry;
  }
  persist(entry) { atomicWrite(path.join(this.dir(entry.config.id), 'state.json'), entry.state); }
  ensureNewId(id) {
    if (['primary','system','chappa','quantgent'].includes(id) || this.entries.has(id) ||
        this.platform && [...this.platform.registry.bots.values()].some(b=>b.tenant===id))
      throw new Error('Instance ID or tenant already exists');
  }
  create(input) {
    const config = validateConfig(input);
    this.ensureNewId(config.id);
    atomicWrite(path.join(this.dir(config.id), 'config.json'), config);
    return this.public(this.load(config));
  }
  duplicate(sourceId, overrides = {}) {
    let sourceConfig;
    if (sourceId === 'primary') {
      let playbook = '';
      try {
        playbook = fs.readFileSync(path.join(__dirname, '..', '..', 'knowledge', 'playbook.md'), 'utf8');
      } catch (e) {
        playbook = 'Business Playbook & Standard Operating Procedures';
      }
      sourceConfig = {
        id: 'primary',
        label: 'BURMONTE',
        playbook,
        provider: 'auto',
        dailyBudgetUsd: 5,
        models: { openai: 'gpt-4o-mini', gemini: 'gemini-3.8-flash' },
        credentials: []
      };
    } else {
      sourceConfig = this.entry(sourceId).config;
    }
    const primaryBot=sourceId==='primary' && this.platform?.registry.bots.get('business:primary');
    if(primaryBot)sourceConfig={...sourceConfig,playbook:primaryBot.instructions,dailyBudgetUsd:primaryBot.dailyBudgetUsd};
    const newId = validId(overrides.id || `${sourceId}-copy-${Date.now().toString().slice(-4)}`);
    this.ensureNewId(newId);
    const newConfig = validateConfig({
      ...sourceConfig,
      ...overrides,
      id: newId,
      label: overrides.label || `${sourceConfig.label} (Copy)`,
      phone: overrides.phone || '',
      ownerPhone: overrides.ownerPhone || '',
      adminNumbers: overrides.adminNumbers || [],
      credentials: overrides.credentials || (overrides.shareCredentials === true ? sourceConfig.credentials : []),
      promptId: overrides.promptId || '',
      verifiedEvidence: overrides.verifiedEvidence || []
    });
    const sourceBot = this.platform?.registry.bots.get('business:' + sourceId);
    if (sourceBot) {
      const { tools, capabilities, maxSteps, maxDepth, maxOutputTokens, jobBudgetUsd, voice } = sourceBot;
      this.platform.store.put('business-templates', newId, {tools, capabilities, maxSteps, maxDepth, maxOutputTokens, jobBudgetUsd, voice, delegates:[], collaboration:false});
    }
    // Create new folder with clean state (dry copy: no chats, no lockfiles)
    atomicWrite(path.join(this.dir(newId), 'config.json'), newConfig);
    atomicWrite(path.join(this.dir(newId), 'state.json'), {
      chats: {},
      attention: {},
      profiles: {},
      processed: {},
      historyStatus: {},
      deletedCustomers: {},
      closedHandoffs: [],
      usage: { tokens: 0, cost: 0, day: new Date().toISOString().slice(0, 10) }
    });
    return this.public(this.load(newConfig));
  }
  update(id, input) {
    const entry = this.entry(id);
    if (entry.simulating || entry.client || Object.values(entry.state.processed).some(r => ['pending', 'sending'].includes(r.status))) throw new Error('Stop the instance and wait for its queue before editing');
    entry.config = validateConfig({ ...entry.config, ...input, id });
    entry.providers = this.providerFactory();
    atomicWrite(path.join(this.dir(id), 'config.json'), entry.config);
    return this.public(entry);
  }
  setAdminNumbers(id, numbers) {
    const entry = this.entry(id);
    entry.config.adminNumbers = normalizeNumbers(numbers);
    atomicWrite(path.join(this.dir(id), 'config.json'), entry.config);
    return entry.config.adminNumbers;
  }
  public(entry) {
    return { ...entry.config, status: entry.status, simulating: !!entry.simulating, error: entry.error, hasQr: !!entry.qr, providers: entry.providers.status(entry.config),
      chatCount: Object.keys(entry.state.chats).length, attentionCount: Object.keys(entry.state.attention).length, usage: entry.state.usage,
      cloud: (() => { const x = this.secrets(entry.config.id); return { tokenSet: !!x.accessToken, appSecretSet: !!x.appSecret, verifyTokenSet: !!x.verifyToken, display: entry.client?.info?.display_phone_number || null, verifiedName: entry.client?.info?.verified_name || null }; })() };
  }
  list() { return [...this.entries.values()].map(e => this.public(e)); }
  // ---- Official WhatsApp Business API (Cloud API) ----
  // Secrets live in their own file (owner-only permissions) and are never returned by any API.
  secrets(id) { try { return JSON.parse(fs.readFileSync(path.join(this.dir(id), 'secrets.json'), 'utf8')); } catch { return {}; } }
  setCloudConnection(id, input = {}) {
    const entry = this.entry(id);
    const type = input.type === 'cloud' ? 'cloud' : 'qr';
    const connection = { ...entry.config.connection, type, phoneNumberId: input.phoneNumberId ?? entry.config.connection?.phoneNumberId, wabaId: input.wabaId ?? entry.config.connection?.wabaId };
    if (type === 'cloud' && !/^\d{5,30}$/.test(String(connection.phoneNumberId || '').replace(/\D/g, ''))) throw new Error('Enter the Phone number ID from Meta (WhatsApp Manager → API setup)');
    const secrets = this.secrets(id);
    if (input.accessToken) { if (!/^[A-Za-z0-9_\-.|]{20,1000}$/.test(String(input.accessToken).trim())) throw new Error('That access token does not look valid'); secrets.accessToken = String(input.accessToken).trim(); }
    if (input.appSecret) { if (!/^[a-f0-9]{16,128}$/i.test(String(input.appSecret).trim())) throw new Error('The app secret is a hex string from Meta → App settings → Basic'); secrets.appSecret = String(input.appSecret).trim(); }
    if (!secrets.verifyToken || input.regenerateVerifyToken) secrets.verifyToken = crypto.randomBytes(18).toString('hex');
    if (type === 'cloud' && !secrets.accessToken) throw new Error('Add the permanent access token for the official API');
    fs.writeFileSync(path.join(this.dir(id), 'secrets.json'), JSON.stringify(secrets, null, 2), { mode: 0o600 });
    entry.config = validateConfig({ ...entry.config, connection });
    atomicWrite(path.join(this.dir(id), 'config.json'), entry.config);
    return this.cloudSetup(id);
  }
  cloudSetup(id) {
    const entry = this.entry(id), x = this.secrets(id);
    return { type: entry.config.connection?.type || 'qr', phoneNumberId: entry.config.connection?.phoneNumberId || '', wabaId: entry.config.connection?.wabaId || '',
      tokenSet: !!x.accessToken, appSecretSet: !!x.appSecret, verifyToken: x.verifyToken || '', webhookPath: '/webhook/whatsapp/' + id };
  }
  cloudVerify(id, mode, token) { const x = this.secrets(id); return mode === 'subscribe' && !!x.verifyToken && typeof token === 'string' && token.length === x.verifyToken.length && crypto.timingSafeEqual(Buffer.from(token), Buffer.from(x.verifyToken)); }
  receiveCloudWebhook(id, rawBody, signature) {
    const entry = this.entry(id), x = this.secrets(id);
    if (!CloudApiClient.verifySignature(rawBody, signature, x.appSecret)) { const e = new Error('Invalid webhook signature'); e.status = 401; throw e; }
    if (entry.config.connection?.type !== 'cloud' || !(entry.client instanceof CloudApiClient)) return 0;
    return entry.client.receive(JSON.parse(String(rawBody)));
  }
  createWhatsAppClient(config) {
    if (config.connection?.type === 'cloud') return new CloudApiClient({ config, secrets: this.secrets(config.id) });
    const { Client, LocalAuth } = require('whatsapp-web.js');
    return new Client({ authStrategy: new LocalAuth({ clientId: config.id, dataPath: path.join(this.dir(config.id), 'session') }),
      puppeteer: { headless: true, ...(process.env.PUPPETEER_EXECUTABLE_PATH ? { executablePath: process.env.PUPPETEER_EXECUTABLE_PATH } : process.platform !== 'win32' ? { executablePath: '/usr/bin/chromium' } : {}), args: ['--no-sandbox', '--disable-dev-shm-usage'] } });
  }
  async start(id) {
    const entry = this.entry(id);
    if (entry.client) throw new Error('Instance already started');
    if ([...this.entries.values()].filter(e => e.client).length >= this.maxActive) throw new Error(`Maximum ${this.maxActive} active phone sessions reached`);
    const client = this.clientFactory(entry.config);
    entry.client = client; entry.status = 'starting'; entry.error = null;
    require('../whatsapp/testModeGate').wrapClient(entry.client);
    client.on('qr', qr => { if (entry.client !== client || entry.status === 'stopping') return; entry.qr = qr; entry.status = 'awaiting_pairing'; this.emit('status', this.public(entry)); });
    client.on('ready', () => { if (entry.client !== client || entry.status === 'stopping') return; entry.status = 'connected'; entry.qr = null; entry.pairingCode = null; this.emit('status', this.public(entry)); this.autoBrand(entry, client); });
    client.on('authenticated', () => { if (entry.client === client && entry.status !== 'stopping') entry.status = 'authenticating'; });
    client.on('auth_failure', () => { if (entry.client !== client || entry.status === 'stopping') return; entry.status = 'authentication_failed'; entry.error = 'WhatsApp authentication failed. Stop and pair again.'; });
    client.on('disconnected', () => { if (entry.client !== client || entry.status === 'stopping') return; entry.status = 'disconnected'; this.emit('status', this.public(entry)); });
    client.on('message', msg => {
      if (msg.fromMe || msg.from === 'status@broadcast' || msg.from?.endsWith('@g.us')) return;
      this.handle(id, { id: msg.id?._serialized, chat: msg.from, text: msg.body, timestamp: msg.timestamp, hasMedia: msg.hasMedia,
        previousContext: () => fetchPreviousContext(msg, {limit:1000}), recentContext: () => fetchPreviousContext(msg, {limit:40, timeoutMs:6000}), contact: () => msg.getContact() }).catch(() => {});
    });
    client.on('message_create', msg => {
      if(entry.client!==client || !msg.fromMe || msg.isStatus || !msg.body || !/^\d{5,20}@(c\.us|lid)$/.test(msg.to || ''))return;
      const chat=msg.to, history=entry.state.chats[chat] ||= [], messageId=msg.id?._serialized;
      if(messageId && history.some(h=>h.whatsappId===messageId))return;
      if(entry.pendingOutbound?.has(chat+'\0'+msg.body))return;
      const last=history.at(-1);
      if(last?.role==='assistant'&&!last.staff&&last.sender!=='staff'&&last.text===msg.body)return;
      history.push({role:'assistant',text:msg.body,at:msg.timestamp ? msg.timestamp*1000 : Date.now(),whatsappId:messageId,sender:'staff'});
      entry.state.profiles[chat] ||= {};
      entry.state.profiles[chat].journey=deriveJourney(history,'',entry.state.profiles[chat].journey,entry.state.profiles[chat]);
      entry.state.attention[chat]=updateHandoff(openHandoff(entry.state.attention[chat],'Staff conversation'),'reply','phone-staff');
      this.persist(entry); this.ledgerTouch(entry, chat);
    });
    // Do not block an HTTP request while WhatsApp waits for pairing.
    Promise.resolve().then(() => { if (entry.client === client && entry.status !== 'stopping') return client.initialize(); }).catch(() => { if (entry.client !== client || entry.status === 'stopping') return; entry.status = 'startup_failed'; entry.error = 'Browser or WhatsApp startup failed. Check local server logs.'; this.emit('status', this.public(entry)); });
    return this.public(entry);
  }
  async stop(id) {
    const entry = this.entry(id), client = entry.client;
    entry.status = 'stopping'; entry.qr = null; entry.pairingCode = null;
    try { if (client) await client.destroy(); }
    finally { entry.client = null; entry.status = 'stopped'; }
    return this.public(entry);
  }
  async pair(id, phone) {
    const entry = this.entry(id);
    if (!entry.client || !['awaiting_pairing', 'authenticating'].includes(entry.status)) throw new Error('Start the instance and wait for its pairing screen first');
    const number = String(phone || entry.config.phone).replace(/\D/g, '');
    if (!/^\d{8,15}$/.test(number)) throw new Error('Enter a phone number with country code');
    let timer;
    try { entry.pairingCode = await Promise.race([entry.client.requestPairingCode(number), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Phone pairing timed out. Try QR or retry.')), 30000); })]); }
    finally { clearTimeout(timer); }
    return entry.pairingCode;
  }
  async handle(id, message) {
    const entry = this.entry(id);
    if (!require('../whatsapp/testModeGate').isPermitted(entry.client, message?.chat)) return {ignored:true, reason:'whatsapp_test_mode'};
    if (!message.id || !message.chat || ['__proto__', 'constructor', 'prototype'].includes(message.id) || ['__proto__', 'constructor', 'prototype'].includes(message.chat)) throw new Error('A stable message ID and chat are required');
    const command = parseCommand(message.text);
    if (command) {
      const creator = await isAdminSender(message.chat, creatorNumbers(), message.contact);
      if (!creator && !await isAdminSender(message.chat, entry.config.adminNumbers, message.contact)) { await entry.client?.sendMessage(message.chat, 'This command is available only to the configured business owner or selected admin numbers.'); return {commandDenied:true}; }
      if (!creator && !['help','status'].includes(command.name)) { await entry.client?.sendMessage(message.chat, 'Creator / Admin access required for bot logic changes.'); return {commandDenied:true}; }
      if (command.name === 'help') { await entry.client.sendMessage(message.chat, 'cmd: status. Creator / Admin can use cmd: learn <instruction> or edit playbooks and approve lessons in Business instances.'); return {command:true}; }
      if (command.name === 'learn') { try { this.addOwnerLesson(id,command.argument);await entry.client.sendMessage(message.chat,'Owner instruction saved to this business playbook.'); } catch(e){await entry.client.sendMessage(message.chat,e.message);}return {command:true}; }
      if (command.name === 'status') { await entry.client.sendMessage(message.chat, entry.status+' · '+Object.keys(entry.state.attention).length+' need staff review'); return {command:true}; }
      await entry.client.sendMessage(message.chat, 'Use the authenticated Business dashboard for instructions and changes. Other businesses and server commands are unavailable here.');return {command:true};
    }
    if (entry.state.processed[message.id]) return { duplicate: true };
    if (!entry.client || entry.status !== 'connected') throw new Error('Phone is not connected');
    const phoneClient = entry.client;
    const text = String(message.text || '').slice(0, 4000);
    entry.state.processed[message.id] = { status: 'pending', chat: message.chat, text, at: Date.now() };
    this.persist(entry);
    try {
      return await this.gateway.executeQueued(async () => {
        if (entry.client !== phoneClient || entry.status !== 'connected') throw new Error('Phone disconnected before this message was handled');
        const day = new Date().toISOString().slice(0, 10);
        if (entry.state.usage.day !== day) entry.state.usage = { day, cost: 0, tokens: 0 };
        if (!entry.state.historyStatus[message.chat] && message.previousContext) {
          const previous = await message.previousContext();
          entry.state.chats[message.chat] = mergeHistory(entry.state.chats[message.chat] || [], previous.history.filter(h=>!entry.state.deletedCustomers[message.chat]||(h.at||h.time||0)>entry.state.deletedCustomers[message.chat]));
          entry.state.historyStatus[message.chat] = { status: previous.status, count: previous.history.length, checkedAt: previous.checkedAt };
          this.persist(entry);
        }
        else if (message.recentContext) {
          // Anything staff typed on the phone while this bot was offline (or whose live event was missed)
          // is pulled in now, so the model never answers without seeing what a human already said.
          try {
            const recent = await message.recentContext();
            if (recent.history.length) {
              const cut = entry.state.deletedCustomers[message.chat] || 0;
              entry.state.chats[message.chat] = mergeHistory(entry.state.chats[message.chat] || [], recent.history.filter(h => !cut || (h.at || 0) > cut), Infinity, { unmatchedBusiness: 'staff' });
              this.persist(entry);
            }
          } catch { /* live message_create events still cover the normal case */ }
        }
        const history = entry.state.chats[message.chat] || (entry.state.chats[message.chat] = []);
        let contact = {};
        if (message.contact) {
          let timer;
          try { contact = await Promise.race([message.contact(), new Promise((_, reject) => { timer=setTimeout(()=>reject(new Error('Contact read timed out')),5000); })]); }
          catch {} finally { clearTimeout(timer); }
        }
        const number = contact.number || (message.chat.endsWith('@c.us') ? message.chat.split('@')[0] : '');
        let profile = entry.state.profiles[message.chat] || {};
        for (const h of history.filter(h => h.role === 'user' && h.source === 'whatsapp_import')) {
          profile = updateCustomerProfile(profile, h.text, { at:h.at, messageId:h.whatsappId, returning:true });
        }
        entry.state.profiles[message.chat] = updateCustomerProfile(profile, text, { messageId:message.id, number, displayName:contact.pushname || contact.name,
          returning:history.length>0, expectingName:/your name|name, please/i.test(history.at(-1)?.text || '') });
        entry.state.profiles[message.chat].journey = deriveJourney(history,text,entry.state.profiles[message.chat].journey,entry.state.profiles[message.chat]);
        this.persist(entry);
        if (entry.state.usage.cost >= entry.config.dailyBudgetUsd) throw new Error('Local daily budget reached');
        if (entry.state.attention[message.chat]) {
          const waiting = entry.state.attention[message.chat];
          const staffActive = waiting.status === 'responded' || !!waiting.firstReplyAt || waiting.reason === 'Staff conversation';
          if (!staffActive && Date.now() - (waiting.lastHoldAt || 0) >= HOLD_MS) {
            waiting.ref ||= handoffRef(message.chat, waiting);
            const hold = holdingMessage(entry.config, waiting, waiting.ref);
            waiting.lastHoldAt = Date.now(); waiting.holdCount = (waiting.holdCount || 0) + 1;
            history.push({ role: 'user', text, at: message.timestamp ? message.timestamp * 1000 : Date.now(), whatsappId: message.id }, { role: 'assistant', text: hold, at: Date.now(), sender: 'bot', holding: true });
            entry.state.chats[message.chat] = history; entry.state.processed[message.id].status = 'awaiting_staff'; this.persist(entry);
            try { await phoneClient.sendMessage(message.chat, hold); } catch { /* staff still see the chat in their queue */ }
            this.ledgerTouch(entry, message.chat);
            return { paused: true, holding: true, ref: waiting.ref };
          }
          entry.state.processed[message.id].status = 'awaiting_staff';
          history.push({ role: 'user', text, at: message.timestamp ? message.timestamp * 1000 : Date.now(), whatsappId: message.id }); entry.state.chats[message.chat] = history; this.persist(entry); this.ledgerTouch(entry, message.chat); return { paused: true };
        }
        const need = getCustomerContext(text);
        let result;
        if (message.hasMedia || ['human_help', 'payment_support'].includes(need.intent)) {
          entry.state.attention[message.chat] = openHandoff(entry.state.attention[message.chat], message.hasMedia ? 'Media needs staff review' : need.intent);
          result = { text: 'I have flagged this conversation for the business team to review. Please do not send passwords, PINs or verification codes here.', estimatedCostUsd: 0 };
        } else result = await entry.providers.complete({ ...entry.config, priorHistoryStatus: entry.state.historyStatus[message.chat]?.status, customerProfile:entry.state.profiles[message.chat] }, history.slice(), text);
        if (entry.client !== phoneClient || entry.status !== 'connected') throw new Error('Phone changed before reply delivery');
        if (entry.state.attention[message.chat] && !['human_help','payment_support'].includes(need.intent) && !message.hasMedia) {
          history.push({role:'user',text,at:message.timestamp ? message.timestamp*1000 : Date.now(),whatsappId:message.id});
          entry.state.processed[message.id].status='awaiting_staff';this.persist(entry);return {paused:true};
        }
        const reply = this.formatter(result.text);
        if (!reply) throw new Error('Reply is empty after formatting');
        entry.state.processed[message.id].status = 'sending'; this.persist(entry);
        entry.pendingOutbound ||= new Set();
        const outboundKey=message.chat+'\0'+reply;entry.pendingOutbound.add(outboundKey);
        let sentMessage; try { sentMessage = await phoneClient.sendMessage(message.chat, reply); } finally { entry.pendingOutbound.delete(outboundKey); }
        history.push({ role: 'user', text, at: message.timestamp ? message.timestamp * 1000 : Date.now(), whatsappId: message.id }, { role: 'assistant', text: reply, at: Date.now(), sender: 'bot', ...(sentMessage?.id?._serialized ? { whatsappId: sentMessage.id._serialized } : {}) });
        entry.state.chats[message.chat] = history;
        const stage=entry.state.profiles[message.chat]?.journey?.stage;
        if (['payment_review','onboarding'].includes(stage) && need.intent !== 'history_recall') entry.state.attention[message.chat]=openHandoff(entry.state.attention[message.chat],stage==='payment_review'?'Payment verification needed':'Pending course access / staff commitment');
        entry.state.usage.cost += Math.max(0, Number(result.estimatedCostUsd) || 0);
        entry.state.usage.tokens += Number(result.tokens) || 0;
        entry.state.processed[message.id].status = 'sent';
        const records = Object.keys(entry.state.processed);
        for (const key of records.slice(0, Math.max(0, records.length - 5000))) if (!['pending', 'sending'].includes(entry.state.processed[key].status)) delete entry.state.processed[key];
        this.persist(entry); this.emit('status', this.public(entry)); this.ledgerTouch(entry, message.chat);
        return { sent: true, reply };
      }, 5, id + ':' + message.chat);
    } catch (error) {
      const record = entry.state.processed[message.id];
      record.status = record.status === 'sending' ? 'delivery_unknown' : 'failed';
      entry.state.attention[message.chat] = openHandoff(entry.state.attention[message.chat], record.status === 'delivery_unknown' ? 'Delivery uncertain; check before resending' : 'Reply failed; check providers and connection');
      entry.error = 'A conversation needs attention. Check the instance provider and phone status.';
      this.persist(entry); this.emit('status', this.public(entry));
      throw error;
    }
  }
  addOwnerLesson(id,lesson){const entry=this.entry(id);if(entry.simulating||Object.values(entry.state.processed).some(r=>['pending','sending'].includes(r.status)))throw new Error('Wait for pending conversations and simulations before changing instructions');const rule=normalizeLesson(lesson);const playbook=entry.config.playbook.split('\n').includes(rule)?entry.config.playbook:entry.config.playbook.trimEnd()+'\n'+rule+'\n';entry.config=validateConfig({...entry.config,playbook});atomicWrite(path.join(this.dir(id),'config.json'),entry.config);return rule;}

  // ---- instant bot: company name + logo + generated playbook -> ready to pair --------------
  defaultCredentials(env = process.env) {
    const out = [];
    if (env.OPENAI_API_KEY) out.push({ provider: 'openai', variable: 'OPENAI_API_KEY' });
    if (env.OPENROUTER_API_KEY) out.push({ provider: 'openai', variable: 'OPENROUTER_API_KEY' });
    for (const v of Object.keys(env).filter(k => /^GEMINI_API_KEY(_\d+)?$/.test(k) && env[k]).sort()) out.push({ provider: 'gemini', variable: v });
    return out;
  }
  async quickCreate(form = {}, { env = process.env } = {}) {
    const company = String(form.company || '').trim();
    if (!company) throw new Error('Enter the company name');
    const playbook = form.playbook ? String(form.playbook) : buildPlaybook(form);
    const id = form.id ? validId(String(form.id)) : uniqueId(company, candidate => { try { this.ensureNewId(candidate); return false; } catch { return true; } });
    let logo = null;
    if (form.logoDataUrl || form.logo) logo = await normalizeLogo(form.logoDataUrl || form.logo);   // validate before anything is written
    const ownerPhone = String(form.ownerPhone || '').replace(/\D/g, '');
    const instance = this.create({
      id, label: company, playbook, provider: 'auto', phone: form.phone || '', ownerPhone,
      credentials: Array.isArray(form.credentials) ? form.credentials : this.defaultCredentials(env),
      dailyBudgetUsd: form.dailyBudgetUsd ?? 5,
      brand: { company, autoApply: form.autoApplyBrand !== false },
      sheet: form.sheet || {}
    });
    if (logo) saveLogo(this.dir(id), logo);
    if (form.start) { try { await this.start(id); } catch (e) { instance.startError = e.message; } }
    return { ...this.public(this.entry(id)), hasLogo: !!logo, ...(instance.startError ? { startError: instance.startError } : {}) };
  }
  async setLogo(id, input) {
    const entry = this.entry(id);
    const jpeg = await normalizeLogo(input);
    saveLogo(this.dir(id), jpeg);
    entry.config = validateConfig({ ...entry.config, brand: { ...entry.config.brand, applied: null } });
    atomicWrite(path.join(this.dir(id), 'config.json'), entry.config);
    return { ok: true, bytes: jpeg.length };
  }
  logo(id) { this.entry(id); return readLogo(this.dir(id)); }
  async applyBrand(id) {
    const entry = this.entry(id);
    if (!entry.client || entry.status !== 'connected') throw new Error('Connect this phone first, then apply the company name and photo');
    const result = await applyBrand(entry.client, { ...entry.config.brand, company: entry.config.brand?.company || entry.config.label }, this.dir(id));
    entry.config = validateConfig({ ...entry.config, brand: { ...entry.config.brand, applied: result } });
    atomicWrite(path.join(this.dir(id), 'config.json'), entry.config);
    return result;
  }
  autoBrand(entry, client) {
    const brand = entry.config.brand || {};
    if (!brand.autoApply || !brand.company || brand.applied?.photo === 'applied' && brand.applied?.name === 'applied') return;
    const t = setTimeout(() => { if (entry.client === client && entry.status === 'connected') this.applyBrand(entry.config.id).catch(() => {}); }, 4000);
    t.unref?.();
  }
  // ---- customer ledger / spreadsheet --------------------------------------------------------
  customers(id) { const entry = this.entry(id); return buildRows(entry.state, { includeMessages: entry.config.sheet?.includeMessages !== false }); }
  customersCsv(id) { return toCSV(this.customers(id)); }
  ledgerTouch(entry, chat) {
    try {
      this.sheets.touch(entry, chat);
      clearTimeout(entry.csvTimer);
      entry.csvTimer = setTimeout(() => { try { writeCsvFile(this.dir(entry.config.id), buildRows(entry.state)); } catch { /* download endpoint still builds it live */ } }, 3000);
      entry.csvTimer.unref?.();
    } catch { /* the ledger must never break a customer reply */ }
  }
  async setSheet(id, input = {}) {
    const entry = this.entry(id);
    const enabled = !!input.enabled;
    const webhookUrl = String(input.webhookUrl ?? entry.config.sheet?.webhookUrl ?? '').trim();
    if (enabled) await validateWebhookUrl(webhookUrl, { allowPrivate: this.sheets.allowPrivate });
    entry.config = validateConfig({ ...entry.config, sheet: { enabled, webhookUrl, secret: input.secret ?? entry.config.sheet?.secret ?? '', includeMessages: input.includeMessages !== false } });
    atomicWrite(path.join(this.dir(id), 'config.json'), entry.config);
    return this.sheetStatus(id);
  }
  sheetStatus(id) {
    const entry = this.entry(id), s = entry.config.sheet || {};
    return { enabled: !!s.enabled, webhookUrl: s.webhookUrl || '', hasSecret: !!s.secret, includeMessages: s.includeMessages !== false, ...(entry.state.sheetStatus || {}), script: APPS_SCRIPT };
  }
  async syncSheet(id) { const entry = this.entry(id); if (!this.sheets.enabled(entry)) throw new Error('Save and enable the sheet address first'); return this.sheets.syncAll(entry); }
  resume(id, chat) { const entry = this.entry(id); if(entry.state.attention[chat])entry.state.closedHandoffs.push({chat,...updateHandoff(entry.state.attention[chat],'resolve','dashboard')});entry.state.closedHandoffs=entry.state.closedHandoffs.slice(-500);delete entry.state.attention[chat]; this.persist(entry); }
  editProfile(id, chat, fields) {
    const entry = this.entry(id);
    if (!Object.hasOwn(entry.state.profiles, chat)) throw new Error('Customer profile not found');
    entry.state.profiles[chat] = editCustomerProfile(entry.state.profiles[chat], fields);
    this.persist(entry); return entry.state.profiles[chat];
  }
  async refreshHistory(id, chat) {
    const entry = this.entry(id);
    if (!entry.client || entry.status !== 'connected') throw new Error('Connect this phone before reading its history');
    if (!/^[a-zA-Z0-9_-]+@(c\.us|lid)$/.test(chat)) throw new Error('Select a private customer chat');
    const phoneClient = entry.client;
    return this.gateway.executeQueued(async () => {
      if (entry.client !== phoneClient || entry.status !== 'connected') throw new Error('Phone changed before history read');
      const previous = await fetchPreviousContext({ from: chat, timestamp: Date.now()/1000 + 1, getChat: () => phoneClient.getChatById(chat) });
      entry.state.chats[chat] = mergeHistory(entry.state.chats[chat] || [], previous.history.filter(h=>!entry.state.deletedCustomers[chat]||(h.at||h.time||0)>entry.state.deletedCustomers[chat]));
      entry.state.historyStatus[chat] = { status: previous.status, count: previous.history.length, checkedAt: previous.checkedAt };
      this.persist(entry);
      return entry.state.historyStatus[chat];
    }, 5, id + ':' + chat);
  }

  learningFile(id) { return path.join(this.dir(id), 'simulations.json'); }
  learnings(id) { this.entry(id); return read(this.learningFile(id), []).slice(-30).reverse(); }
  async simulate(id, { scenarioId, turns = 2 } = {}) {
    const entry = this.entry(id);
    if (entry.simulating) throw new Error('This business already has a simulation running');
    if (!Number.isInteger(turns) || turns < 1 || turns > 5) throw new Error('Choose 1–5 simulation turns');
    const { LiveSimulator } = require('../simulation/liveSimulator');
    const request = async (prompt, history = [], internal = false) => this.gateway.executeQueued(async () => {
      const day = new Date().toISOString().slice(0,10);
      if (entry.state.usage.day !== day) entry.state.usage = { day, cost: 0, tokens: 0 };
      if (entry.state.usage.cost >= entry.config.dailyBudgetUsd) throw new Error('Local daily budget reached');
      const config = internal ? { ...entry.config, internalSimulation: true, promptId: '', playbook: 'You are an internal simulation participant or auditor. Follow the requested role and output format. Never activate a learned rule. Business reference:\n' + entry.config.playbook } : entry.config;
      const result = await entry.providers.complete(config, history, prompt);
      entry.state.usage.cost += Math.max(0, Number(result.estimatedCostUsd) || 0);
      entry.state.usage.tokens += Number(result.tokens) || 0;
      this.persist(entry);
      return result.text;
    }, 1, id + ':owner-simulation');
    const simulator = new LiveSimulator({ businessName: entry.config.label, delayMs: 0,
      learningsFile: this.learningFile(id), pendingLessonsPath: path.join(this.dir(id), 'pending_lessons.md'),
      llm: { textCompletion: prompt => request(prompt, [], true), jsonCompletion: async prompt => JSON.parse((await request(prompt, [], true)).replace(/^```(?:json)?\s*|\s*```$/g, '')) } });
    if (!simulator.getScenarios().some(s => s.id === scenarioId)) throw new Error('Select a valid simulation scenario');
    entry.simulating = true;
    try { return await simulator.runLiveSimulation({ scenarioId, maxTurns: turns,
      callBotFn: async (text, history) => this.formatter(await request(text, history.map(h => ({ role: h.role === 'model' ? 'assistant' : 'user', text: h.parts.map(p => p.text || '').join(' ') })))) }); }
    finally { entry.simulating = false; }
  }
  approveLesson(id, simId) {
    const entry = this.entry(id);
    if (entry.simulating) throw new Error('Wait for the simulation to finish');
    const records = read(this.learningFile(id), []), record = records.find(r => r.simId === simId);
    if (!record || !['proposed','approved'].includes(record.learningStatus) || !record.auditResult.learnedRule) throw new Error('No verified proposed lesson to approve');
    const rule = record.auditResult.learnedRule.replace(/[\r\n]+/g, ' ').trim();
    const playbook = entry.config.playbook.includes(rule) ? entry.config.playbook : entry.config.playbook + '\n\nOwner-approved lesson:\n' + rule;
    this.update(id, { playbook });
    record.learningStatus = 'approved'; record.approvedAt = new Date().toISOString();
    atomicWrite(this.learningFile(id), records);
    return this.public(entry);
  }
}

module.exports = { InstanceService, validateConfig, validId };
