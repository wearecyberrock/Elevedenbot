'use strict';
/**
 * ==============================================================================
 * EDEN / HERMES WHATSAPP BRIDGE (SIMULTANEOUS DUAL-PHONE ARCHITECTURE)
 * ==============================================================================
 * Runs a dedicated, fully isolated WhatsApp Web client for Eden / Hermes Agent.
 * Operates SIMULTANEOUSLY with Burmonte's sales bot without session collision.
 *
 * Responsibilities:
 * 1. Independent Session Management in `./sessions/eden_agent`.
 * 2. Independent QR code & 8-Digit Pairing Code generation for second phone line.
 * 3. Real-time routing of incoming messages directly to Hermes Autonomous Agent Loop
 *    (tool execution: Composio Gmail actions, write_file, execute_command, web_search, etc.).
 * 4. Safe isolated resets that never affect Burmonte's running session.
 */

const fs = require('fs');
const path = require('path');
const qrcodeWeb = require('qrcode');
let whatsappWeb = null;
try {
  whatsappWeb = require('whatsapp-web.js');
} catch (e) {
  console.warn('[EdenWhatsAppBridge] whatsapp-web.js not installed or missing:', e.message);
}


function clearSessionLocks(targetDir) {
  if (!targetDir) return;
  const resolved = path.resolve(targetDir);
  const sessionSub = path.join(resolved, 'session');
  for (const dir of [resolved, sessionSub]) {
    if (fs.existsSync(dir)) {
      for (const lock of ['lockfile', 'DevToolsActivePort', 'SingletonLock', 'SingletonCookie', 'SingletonSocket', 'parent.lock']) {
        try { fs.unlinkSync(path.join(dir, lock)); } catch (e) {}
      }
    }
  }
}

function formatPairingCode(code) {
  if (!code) return '';
  const clean = String(code).replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (clean.length === 8) {
    return clean.slice(0, 4) + '-' + clean.slice(4);
  }
  return clean;
}

function parseOwnerApproval(body) {
  const text = String(body || '').trim().replace(/^(?:hey\s+eden|yow\s+eden|yo\s+eden|eden)\b[\s,:!.-]*/i, '').trim();
  const match = /^(?:yes(?:\s+(?:do\s+it|please|approve))?|approve|approved|proceed|confirm|yep|sure(?:\s+do\s+it)?)(?:\s+(p-[0-9]+))?[.!]?$/i.exec(text);
  if (match) return { kind: 'approve', id: match[1]?.toUpperCase() };
  if (/^(?:no|cancel|never\s*mind|do\s+not\s+approve|don't\s+approve)[.!]?$/i.test(text)) return { kind: 'cancel' };
  if (/^["'`“”]*(?:please\s+)?(?:(?:do\s+not|don't|never|not)\s+)?(?:approve|approved|yes|proceed|confirm|yep|sure)\b/i.test(text)) return { kind: 'clarify' };
  return null;
}

function stripEdenPrefixes(text) {
  let cur = String(text || '').trim();
  while (true) {
    const stripped = cur
      .replace(/^\[Eden(?:\s*[|·][^\]]*)?\]\s*/i, '')
      .replace(/^\[(?:Fallback(?::\s*[^\]]+)?|Hermes CLI|Fallback transport:\s*Hermes CLI|Hermes|AI reply:\s*route unverified|Antigravity backup)\]\s*/i, '')
      .replace(/^\[[A-Za-z0-9][A-Za-z0-9._:/+-]{0,159}\]\s*/i, '')
      .trim();
    if (stripped === cur) break;
    cur = stripped;
  }
  return cur;
}

function formatOwnerReply(result) {
  if (typeof result === 'string') {
    const clean = stripEdenPrefixes(result);
    return `[Eden] [AI reply: route unverified] ${clean}`.trim();
  }
  const reply = result?.reply;
  if (typeof reply !== 'string' || !reply.trim()) throw new Error('Invalid Hermes reply');
  const clean = stripEdenPrefixes(reply);
  const rawModel = typeof result === 'object' && result?.model ? result.model : undefined;
  const { model } = require('./hermesBrain').inferenceIdentity({ model: rawModel });
  if (result?.route === 'antigravity-fallback') {
    if (model !== 'unknown') {
      return `[Eden] [${model}] [Antigravity backup] ${clean}`.trim();
    }
    return `[Eden] [Fallback: Antigravity] ${clean}`.trim();
  }
  if (result?.route === 'hermes-http') {
    if (model !== 'unknown') {
      return `[Eden] [${model}] ${clean}`.trim();
    }
    return `[Eden] [Hermes] ${clean}`.trim();
  }
  const modelTag = model !== 'unknown' ? `[${model}]` : '[model unknown]';
  return `[Eden] ${modelTag} ${clean}`.trim();
}

class EdenWhatsAppBridge {
  constructor(options = {}) {
    this.repoRoot = options.repoRoot || path.resolve(__dirname, '..', '..');
    this.sessionDir = path.join(this.repoRoot, 'sessions', 'eden_agent');
    this.io = options.io || null;
    this.guiLog = options.guiLog || console.log;
    this.getBrowserExecutablePath = options.getBrowserExecutablePath || (() => undefined);
    
    this.client = null;
    this.status = 'stopped'; // 'stopped' | 'starting' | 'awaiting_pairing' | 'authenticating' | 'connected' | 'error'
    this.isReady = false;
    this.qrString = null;
    this.qrUrl = null;
    this.pairingCode = null;
    this.rawPairingCode = null;
    this.errorMessage = null;
    this.isStarting = false;
    this.chatHistories = {}; // [chatId]: Array<{ role, text, at, tools }>
    this.processedMessageIds = new Set();
    this.chatModes = new Map(); // Opt-in conversation state; deliberately off after restart.
    this.wakeSessions = new Map(); // [chatId]: { active: boolean, remaining: number, max: number, activatedAt: number }
    this.approvalContexts = new Map(); // Owner-chat only; deliberately invalid after restart.
    this.approvalGenerations = new Map();
    this.activeApprovals = new Set();
    this.proposals = options.proposals || null;
    this.now = options.now || Date.now;
    this.ownerService = options.ownerService || null;
    this.env = options.env || process.env;
  }

  proposalService() { return this.proposals || require('./hermesProposals'); }

  invalidateApproval(chatId) {
    this.approvalContexts.delete(chatId);
    const generation = (this.approvalGenerations.get(chatId) || 0) + 1;
    this.approvalGenerations.set(chatId, generation);
    return generation;
  }

  approvalOffer(reply, chatId) {
    const ids = [...new Set((String(reply).match(/\bP-[0-9]+\b/gi) || []).map(id => id.toUpperCase()))];
    if (!ids.length) return { suffix: '' };
    const service = this.proposalService();
    let pending;
    try { pending = service.list().filter(p => p.status === 'pending' && ids.includes(p.id)); }
    catch {
      return { suffix: '\n\n[System] Approval controls are unavailable for this reply. No approval request was armed; check proposal access before approving.' };
    }
    if (pending.length !== 1 || ids.length !== 1) return { suffix: pending.length ? '\n\n[System] Several proposals were mentioned. Use an explicit proposal ID, for example: Eden approve P-013.' : '' };
    const p = pending[0];
    return {
      context: { id: p.id, revision: service.proposalRevision(p), expiresAt: this.now() + 10 * 60 * 1000 },
      suffix: `\n\n[System] Approval requested for ${p.id}: ${p.title}. Reply "Eden yes" within 10 minutes to approve this exact proposal, or "Eden no" to clear this request.`,
    };
  }

  async handleApprovalCommand(command, chatId, targetChatId, canReply) {
    const send = text => canReply() ? this.sendChatReply(targetChatId, '[Eden] [System] ' + text) : undefined;
    const service = this.proposalService();
    if (command.kind !== 'approve') {
      this.invalidateApproval(chatId);
      return send(command.kind === 'cancel' ? 'Approval prompt cleared; this message approved nothing. It does not cancel an execution already started.' : 'Nothing was approved. Please use an explicit proposal ID, such as "Eden approve P-013", or reply "Eden yes" to a fresh approval request.');
    }
    const context = this.approvalContexts.get(chatId);
    const p = service.get(command.id || context?.id);
    const generation = this.invalidateApproval(chatId); // Consume before awaiting anything.
    if (!command.id && (!context || context.expiresAt <= this.now() || !p || context.revision !== service.proposalRevision(p))) {
      return send('No current unambiguous approval request. Please use an explicit proposal ID, such as "Eden approve P-013".');
    }
    if (!p || p.status !== 'pending') return send('That proposal is not pending. Nothing was approved; check its current status and use an explicit proposal ID.');
    if (this.activeApprovals.has(p.id)) return send(`${p.id} is already being processed. No duplicate execution was started.`);
    if (!canReply()) return;
    const revision = service.proposalRevision(p);
    this.activeApprovals.add(p.id);
    try {
      await send(`Recording approval for ${p.id}: ${p.title}. Completion is not yet verified.`);
      if (!canReply() || this.approvalGenerations.get(chatId) !== generation) return;
      const outcome = await service.approve(p.id, { by: 'owner', execute: true, requirePending: true, expectedRevision: revision });
      const status = outcome?.status;
      const message = status === 'approved' ? `${p.id} approved and queued; execution has not completed.`
        : status === 'executing' ? `${p.id} approved; execution is running, not completed.`
        : status === 'applied' ? `${p.id}: execution reported finished. Changes, tests and deployment are not independently verified by this chat.`
        : status === 'failed' ? `${p.id}: execution failed. Do not assume changes were applied; check the proposal record before retrying.`
        : `${p.id}: approval result needs review. Completion is not verified; check the proposal record.`;
      return send(message);
    } catch {
      return send(`${p.id}: approval or execution could not be confirmed. Check the proposal record before retrying; no success is claimed.`);
    } finally { this.activeApprovals.delete(p.id); }
  }

  setIo(io) {
    this.io = io;
  }

  getStatus() {
    return {
      success: true,
      ready: this.isReady,
      status: this.status,
      hasQr: Boolean(this.qrString),
      pairingCode: this.pairingCode ? formatPairingCode(this.pairingCode) : null,
      rawPairingCode: this.rawPairingCode,
      error: this.errorMessage,
      sessionDir: this.sessionDir,
    };
  }

  async ensureStarted() {
    if (!this.client && !this.isStarting && this.status !== 'connected') {
      return this.start();
    }
    return true;
  }

  async getQrImageBuffer() {
    if (this.qrString) {
      return await qrcodeWeb.toBuffer(this.qrString, { width: 360, margin: 2 });
    }
    const fallbackPath = path.join(this.repoRoot, 'latest_eden_qr.png');
    if (fs.existsSync(fallbackPath)) {
      return fs.readFileSync(fallbackPath);
    }
    return null;
  }

  async start() {
    if (!whatsappWeb) {
      this.status = 'error';
      this.errorMessage = 'whatsapp-web.js module is missing';
      return false;
    }

    if (this.isReady && this.client) {
      return true;
    }

    if (this.isStarting) {
      return false;
    }

    this.isStarting = true;
    this.status = 'starting';
    this.errorMessage = null;

    try {
      fs.mkdirSync(this.sessionDir, { recursive: true });
      clearSessionLocks(this.sessionDir);

      const browserPath = this.getBrowserExecutablePath();
      const userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

      const puppeteerOptions = {
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-gpu',
          '--no-zygote',
          '--no-first-run',
          '--disable-blink-features=AutomationControlled',
          `--user-agent=${userAgent}`,
          '--dns-result-order=ipv4first'
        ]
      };
      if (browserPath) {
        puppeteerOptions.executablePath = browserPath;
      }

      const clientOptions = {
        authStrategy: new whatsappWeb.LocalAuth({
          clientId: 'eden_agent',
          dataPath: path.join(this.repoRoot, 'sessions')
        }),
        userAgent,
        webVersionCache: { type: 'none' },
        puppeteer: puppeteerOptions
      };

      if (this.client) {
        try { await this.client.destroy(); } catch (e) {}
        this.client = null;
      }

      this.client = new whatsappWeb.Client(clientOptions);
      require('../whatsapp/testModeGate').wrapClient(this.client);

      this.client.on('loading_screen', (pct, m) => {
        console.log(`[Eden WhatsApp] Loading ${pct}% ${m || ''}`);
      });

      this.client.on('authenticated', () => {
        console.log('[Eden WhatsApp] Session authenticated successfully');
        this.status = 'authenticating';
        if (this.io) this.io.emit('eden_status', this.getStatus());
      });

      this.client.on('qr', (qr) => {
        this.isStarting = false;
        this.status = 'awaiting_pairing';
        this.qrString = qr;
        this.guiLog('📱 [Eden WhatsApp Bridge] New QR Code generated for Eden Agent (second number)!', '#38bdf8');
        
        qrcodeWeb.toDataURL(qr, (err, url) => {
          if (!err) {
            this.qrUrl = url;
            if (this.io) this.io.emit('eden_qr', url);
          }
        });

        qrcodeWeb.toFile(path.join(this.repoRoot, 'latest_eden_qr.png'), qr, { width: 360, margin: 2 }, (err) => {
          if (!err) console.log('📸 latest_eden_qr.png saved to project root');
        });

        if (this.io) this.io.emit('eden_status', this.getStatus());
      });

      this.client.on('code', (code) => {
        this.rawPairingCode = code;
        this.pairingCode = formatPairingCode(code);
        this.guiLog(`🔑 [Eden WhatsApp Bridge] Pairing Code generated for second number: [ ${this.pairingCode} ]`, '#38bdf8');
        console.log('\n======================================================');
        console.log(`📱 EDEN WHATSAPP PAIRING CODE (SECOND NUMBER): ${this.pairingCode}`);
        console.log('   1. Open WhatsApp on your SECOND phone');
        console.log('   2. Go to Settings > Linked Devices > Link a Device');
        console.log('   3. Tap "Link with phone number instead"');
        console.log(`   4. Enter code: ${this.pairingCode}`);
        console.log('======================================================\n');
        if (this.io) {
          this.io.emit('eden_pairing_code', { code: this.pairingCode, raw: code });
          this.io.emit('eden_status', this.getStatus());
        }
      });

      this.client.on('ready', async () => {
        this.isReady = true;
        this.isStarting = false;
        this.status = 'connected';
        this.qrString = null;
        this.qrUrl = null;
        this.pairingCode = null;
        this.rawPairingCode = null;
        this.guiLog('⚡ [Eden WhatsApp Bridge] ✅ Eden Agent CONNECTED & READY on second number! (Burmonte & Eden running simultaneously)', '#38bdf8');
        console.log('[Eden WhatsApp Bridge] ✅ Second phone line actively bridged to Hermes Autonomous Agent.');
        if (this.io) {
          this.io.emit('eden_ready', { success: true });
          this.io.emit('eden_status', this.getStatus());
        }
      });

      this.client.on('disconnected', (reason) => {
        this.isReady = false;
        this.isStarting = false;
        this.status = 'disconnected';
        this.guiLog(`⚠️ [Eden WhatsApp Bridge] Second number disconnected: ${reason}`, '#f59e0b');
        if (this.io) {
          this.io.emit('eden_disconnected', { reason });
          this.io.emit('eden_status', this.getStatus());
        }
      });

      this.client.on('auth_failure', (msg) => {
        this.isReady = false;
        this.isStarting = false;
        this.status = 'error';
        this.errorMessage = `Authentication failed: ${msg}`;
        this.guiLog(`❌ [Eden WhatsApp Bridge] Auth failure: ${msg}`, '#ef4444');
        if (this.io) this.io.emit('eden_status', this.getStatus());
      });

      // Handle messages received on Eden's dedicated WhatsApp line
      this.client.on('message', async (msg) => {
        await this.handleIncomingMessage(msg);
      });

      // Handle messages created (including when the user texts themselves in "Message Yourself")
      this.client.on('message_create', async (msg) => {
        await this.handleIncomingMessage(msg);
      });

      this.client.initialize().catch((err) => {
        this.isStarting = false;
        this.status = 'error';
        this.errorMessage = err.message;
        console.error('[Eden WhatsApp Bridge] Initialize error:', err.message);
        if (this.io) this.io.emit('eden_status', this.getStatus());
      });

      return true;
    } catch (err) {
      this.isStarting = false;
      this.status = 'error';
      this.errorMessage = err.message;
      console.error('[Eden WhatsApp Bridge] Startup exception:', err);
      return false;
    }
  }

  async stop() {
    for (const state of this.chatModes.values()) {
      state.enabled = false;
      state.generation++;
      state.history = [];
    }
    this.chatModes.clear();
    this.approvalContexts.clear();
    for (const chatId of this.approvalGenerations.keys()) this.invalidateApproval(chatId);
    this.wakeSessions.clear();
    this.status = 'stopped';
    this.isReady = false;
    this.qrString = null;
    this.qrUrl = null;
    this.pairingCode = null;
    this.rawPairingCode = null;
    if (this.client) {
      try {
        await this.client.destroy();
      } catch (e) {}
      this.client = null;
    }
    if (this.io) this.io.emit('eden_status', this.getStatus());
    return { ok: true, status: 'stopped' };
  }

  async reset() {
    this.guiLog('🔄 [Eden WhatsApp Bridge] Resetting Eden Agent phone session to link a new second number...', '#38bdf8');
    await this.stop();
    try {
      const sessionSub = path.join(this.repoRoot, 'sessions', 'session-eden_agent');
      if (fs.existsSync(sessionSub)) {
        fs.rmSync(sessionSub, { recursive: true, force: true });
      }
      if (fs.existsSync(this.sessionDir)) {
        fs.rmSync(this.sessionDir, { recursive: true, force: true });
      }
    } catch (e) {
      console.warn('[Eden WhatsApp Bridge] Reset rmSync warning:', e.message);
    }
    // Restart fresh
    setTimeout(() => {
      this.start().catch((e) => console.error('[Eden WhatsApp Bridge] Restart error:', e));
    }, 1500);
    return { ok: true, message: 'Eden session reset. Generating fresh QR/code in 3-5 seconds.' };
  }

  async requestPairingCode(phone) {
    if (!this.client) {
      await this.start();
      // Wait up to 6 seconds for client to reach awaiting_pairing
      await new Promise(r => setTimeout(r, 4000));
    }

    if (this.isReady) {
      throw new Error('Eden WhatsApp bot is already connected! Click "Link Different Number" if you want to pair a new number.');
    }

    const cleanPhone = String(phone || '').replace(/[^0-9]/g, '');
    if (!cleanPhone || cleanPhone.length < 8) {
      throw new Error('Please enter a valid phone number with country code (e.g. 18764094380 or 15551234567)');
    }

    this.guiLog(`📲 [Eden WhatsApp Bridge] Requesting 8-digit pairing code for +${cleanPhone}...`, '#38bdf8');
    const raw = await this.client.requestPairingCode(cleanPhone);
    this.rawPairingCode = raw;
    this.pairingCode = formatPairingCode(raw);
    
    if (this.io) {
      this.io.emit('eden_pairing_code', { code: this.pairingCode, raw });
      this.io.emit('eden_status', this.getStatus());
    }

    return this.pairingCode;
  }

  /**
   * Handle incoming message on Eden's dedicated line:
   * routes to Hermes Autonomous Agent Loop
   */
  async handleIncomingMessage(msg) {
    if (!require('../whatsapp/testModeGate').isPermitted(this.client, msg?.fromMe ? msg.to : msg?.from)) return;
    if (!msg || !this.client || msg.from === 'status@broadcast' || msg.from?.endsWith('@broadcast')) return;
    const body = String(msg.body || '').trim();
    if (!body || /^\[eden(?:\]| · Antigravity backup\])/i.test(body)) return;
    const msgId = msg.id?._serialized || msg.id?.id;
    if (msgId) {
      if (this.processedMessageIds.has(msgId)) return;
      this.processedMessageIds.add(msgId);
      if (this.processedMessageIds.size > 2000) this.processedMessageIds = new Set([...this.processedMessageIds].slice(-1000));
    }
    const chatId = msg.fromMe ? msg.to : msg.from;
    if (!chatId || !/@(?:g\.us|c\.us|lid)$/.test(chatId)) return;
    const group = chatId.endsWith('@g.us');
    const sender = group ? msg.author : msg.from;
    const phone = /^(\d+)@c\.us$/.exec(sender || '')?.[1];
    const admins = (this.env.ADMIN_PHONES || this.env.ADMIN_PHONE || this.env.CREATOR_PHONE || '18768090451').split(',').map(p => p.replace(/[^0-9]/g, '')).filter(Boolean);
    const owner = msg.fromMe === true || Boolean(phone && admins.includes(phone));
    const myId = this.client.info?.wid?._serialized || (this.client.info?.wid?.user ? this.client.info.wid.user + '@c.us' : '');
    let selfChat = !group && msg.fromMe === true && chatId === myId;
    if (!selfChat && msg.fromMe === true && chatId.endsWith('@lid') && typeof this.client.getContactById === 'function') {
      try { selfChat = (await this.client.getContactById(chatId)).isMe === true; } catch { /* Unknown aliases fail closed. */ }
    }
    const modeChatId = selfChat && this.client.info?.wid?.user ? this.client.info.wid.user + '@c.us' : chatId;
    const command = /^(cmdtalk|cmdshut)$/i.exec(body)?.[1].toLowerCase();
    let state = this.chatModes.get(modeChatId);
    if (command) {
      if (!owner) return;
      if (!state) {
        if (this.chatModes.size >= 100) return;
        state = { enabled: false, generation: 0, history: [], pending: 0, tail: Promise.resolve() };
        this.chatModes.set(modeChatId, state);
      }
      state.enabled = command === 'cmdtalk';
      state.generation++;
      state.history = [];
      if (command === 'cmdshut') this.invalidateApproval(modeChatId);
      const privateOwner = selfChat;
      await this.sendChatReply(chatId, state.enabled
        ? privateOwner
          ? '[Eden] [System] Private owner channel enabled. Say "Hey Eden" to start 10 messages or "Hey Eden talk" for 20. "Eden yes" can approve a fresh proposal request without a wake window. This channel can use server tools; group chats cannot.'
          : '[Eden] [System] Automatic replies are ON in this chat only. I am an AI assistant; chat messages are sent to the AI provider for replies. Only the owner can stop me with cmdshut. No server tools are available here.'
        : '[Eden] [System] Automatic replies are OFF in this chat.');
      return;
    }
    // Only the owner-only private channel can invoke the full server agent.
    if (selfChat && state && !state.enabled) return;
    if (owner && (selfChat || (!group && !msg.fromMe && !state))) {
      const generation = state?.generation;
      return this.handleOwnerMessage(msg, () => this.chatModes.get(modeChatId) === state && (!state || state.enabled && state.generation === generation), selfChat);
    }
    if (!state?.enabled || msg.fromMe || state.pending >= 4) return;
    const generation = state.generation;
    state.pending++;
    const work = state.tail.then(async () => {
      if (!state.enabled || state.generation !== generation) return;
      const brain = require('./hermesBrain');
      const message = body.slice(0, 8000);
      const reply = await brain.askHermesConversation({
        system: brain.edenSoul(this.repoRoot, { conversation: true }), message, history: state.history.slice(-8),
      });
      // A cmdshut arriving during inference must win before any reply is sent.
      if (!state.enabled || state.generation !== generation) return;
      await this.sendChatReply(chatId, reply.startsWith('[Eden]') ? reply : '[Eden] ' + reply);
      state.history.push({ role: 'user', content: message }, { role: 'assistant', content: reply });
      if (state.history.length > 16) state.history.splice(0, state.history.length - 16);
    }).catch(() => {
      this.guiLog('[Eden WhatsApp] Conversation unavailable; no privileged fallback was used.', '#f59e0b');
    }).finally(() => { state.pending--; });
    state.tail = work;
    return work;
  }

  async sendChatReply(chatId, text) {
    const sent = await this.client.sendMessage(chatId, text);
    if (sent?.id?._serialized) this.processedMessageIds.add(sent.id._serialized);
  }

  async handleOwnerMessage(msg, canReply = () => true, verifiedSelfChat = false) {
    if (!msg || msg.from === 'status@broadcast') return;


    const body = String(msg.body || '').trim();
    if (!body) return;

    // Self-loop protection: ignore if already tagged with [Eden]
    if (/^\[eden(?:\]| · Antigravity backup\])/i.test(body)) return;

    // Extract sender/recipient identifiers
    const senderNumber = (msg.from || '').split('@')[0].replace(/[^0-9]/g, '');
    const recipientNumber = (msg.to || '').split('@')[0].replace(/[^0-9]/g, '');
    const myNumber = (this.client?.info?.wid?.user || '').replace(/[^0-9]/g, '');

    const adminPhones = (this.env.ADMIN_PHONES || this.env.ADMIN_PHONE || this.env.CREATOR_PHONE || '18768090451')
      .split(',')
      .map(p => p.replace(/[^0-9]/g, ''))
      .filter(Boolean);

    // STRICT OWNER CHECK: "only ans to me when i text myself"
    // 1) Sent from this device/account (msg.fromMe === true) to oneself ("Message Yourself" or own chat)
    // 2) OR sent from the user's verified personal admin phone (e.g. +18768090451)
    const isSelfText = verifiedSelfChat || Boolean(msg.fromMe && (
      senderNumber === recipientNumber ||
      (myNumber && recipientNumber === myNumber)
    ));
    const isFromAdminPhone = adminPhones.includes(senderNumber);

    if (!isSelfText && !isFromAdminPhone) {
      // Ignore anyone else
      return;
    }

    const chatId = msg.from;
    const targetChatId = (msg.fromMe && msg.to) ? msg.to : msg.from;
    // This method can also be called directly: never authorize a group alias.
    if (String(targetChatId || '').endsWith('@g.us')) return;
    const approvalChatId = isSelfText && myNumber ? myNumber + '@c.us' : targetChatId;
    // This point is reachable only by the existing verified-owner path.
    if (typeof this.vigilHook === 'function') {
      let vigilReply = null;
      try { vigilReply = this.vigilHook(body); } catch {}
      if (vigilReply) { if (canReply()) await this.sendChatReply(targetChatId, vigilReply); return; }
    }
    const approvalCommand = parseOwnerApproval(body);
    if (approvalCommand) {
      try { return await this.handleApprovalCommand(approvalCommand, approvalChatId, targetChatId, canReply); }
      catch {
        this.invalidateApproval(approvalChatId);
        if (canReply()) return this.sendChatReply(targetChatId, '[Eden] [System error] Approval controls could not be accessed. No approval is confirmed; check the proposal record before retrying.');
        return;
      }
    }

    // Manual communication reset command:
    if (/^(?:communication\s+reset|reset\s+communication|bye\s+eden|eden\s+sleep|sleep\s+eden)$/i.test(body)) {
      this.wakeSessions.delete(chatId);
      this.invalidateApproval(approvalChatId);
      if (canReply()) {
        const resetMsg = '[Eden] [System] Communication reset. Entering dormant mode to keep tokens under control. Say "Hey Eden" (10 msgs) or "Hey Eden talk" (20 msgs) to wake me.';
        const sent = await this.client.sendMessage(targetChatId, resetMsg);
        if (sent?.id?._serialized) this.processedMessageIds.add(sent.id._serialized);
      }
      return;
    }

    // TOKEN CONTROL WAKE WORD SESSIONS:
    // 1) "Hey Eden talk ..." -> activates 20-message token-controlled window
    // 2) "Hey Eden ..." -> activates 10-message token-controlled window
    // 3) Subsequent messages within the active window decrement remaining count.
    // 4) When remaining reaches 0, Eden appends "communication reset" and resets to dormant.
    // 5) Outside of an active session, Eden strictly ignores messages to keep tokens under control.
    let instruction = '';
    let isFinalMessage = false;
    let session = this.wakeSessions.get(chatId);

    const talkMatch = body.match(/^(?:hey\s+eden|yow\s+eden|yo\s+eden|eden)\s+talk[\s,:!.-]*([\s\S]*)$/i);
    const wakeMatch = !talkMatch && body.match(/^(?:hey\s+eden|yow\s+eden|yo\s+eden|eden)[\s,:!.-]*([\s\S]*)$/i);

    if (talkMatch) {
      session = { active: true, remaining: 20, max: 20, activatedAt: Date.now() };
      this.wakeSessions.set(chatId, session);
      const trailing = talkMatch[1].trim();
      if (!trailing) {
        if (!canReply()) return;
        const ack = '[Eden] [System] Talk session activated (20 messages allocated to keep tokens under control). What do you need, Mr. Russell?';
        const sent = await this.client.sendMessage(targetChatId, ack);
        if (sent?.id?._serialized) this.processedMessageIds.add(sent.id._serialized);
        return;
      }
      instruction = trailing;
      session.remaining--;
    } else if (wakeMatch) {
      session = { active: true, remaining: 10, max: 10, activatedAt: Date.now() };
      this.wakeSessions.set(chatId, session);
      const trailing = wakeMatch[1].trim();
      if (!trailing) {
        if (!canReply()) return;
        const ack = '[Eden] [System] Active listening engaged (10 messages allocated to keep tokens under control). What do you need, Mr. Russell?';
        const sent = await this.client.sendMessage(targetChatId, ack);
        if (sent?.id?._serialized) this.processedMessageIds.add(sent.id._serialized);
        return;
      }
      instruction = trailing;
      session.remaining--;
    } else if (session && session.active && session.remaining > 0) {
      instruction = body.trim();
      session.remaining--;
    } else {
      // Approval commands were handled above; dormant chat never consumes model tokens.
      return;
    }

    if (session && session.remaining <= 0) {
      isFinalMessage = true;
    }

    this.guiLog(`📩 [Eden WhatsApp Bridge] Authenticated owner command: "${instruction.slice(0, 80)}" [${session ? session.remaining + '/' + session.max + ' msgs left' : 'dormant'}]`, '#38bdf8');

    // Maintain conversation history per chat
    if (!this.chatHistories[chatId]) {
      this.chatHistories[chatId] = [];
    }
    const history = this.chatHistories[chatId];
    history.push({ role: 'user', content: instruction, at: Date.now() });

    try {
      let finalReply = '';
      let offer;
      let approvalGeneration;

      // Direct WhatsApp outbound command forwarding: e.g. "text +1876... that..."
      const directMatch = instruction.match(/^(?:text|message|send(?:\s+a?\s*message)?\s+to|whatsapp)\s+\+?([0-9]{8,18})(?:\s*(?::|-|that)\s*|\s+)([\s\S]+)$/i);
      if (directMatch) {
        const destPhone = directMatch[1].replace(/[^0-9]/g, '');
        const outboundMsg = directMatch[2].trim();
        const destChatId = destPhone + '@c.us';
        await this.client.sendMessage(destChatId, `[Eden] ${outboundMsg}`);
        finalReply = `[Eden] [System] Sent to +${destPhone}: "${outboundMsg}"`;
      } else if (/^(?:a\s+new\s+commit(?:\s+came)?|pull(?:\s+the)?\s+(?:latest\s+)?commit|git\s+pull|update(?:\s+the)?\s+server|sync(?:\s+the)?\s+commits?)$/i.test(instruction)) {
        // Full Autonomous Git Update & Pull - DISABLED: legacy dangerous git-reset branch
        this.guiLog('⚠️ [Eden WhatsApp] Owner requested git pull - disabled for safety', '#f59e0b');
        finalReply = `[Eden] ⚠️ Autonomous git-reset is disabled for safety. Deployments must be coordinated through proposals and verified candidate overlays.`;
      } else {
        // Only the real Nous Research Hermes agent may answer this bridge.
        const hermesBrain = require('./hermesBrain');
        const { ownerForWhatsApp, ownerConversation: defaultOwnerService } = require('./ownerConversation');
        const ownerBinding = ownerForWhatsApp({
          verifiedSelf: isSelfText,
          selfPhone: myNumber,
          target: targetChatId,
          fromMe: Boolean(msg.fromMe)
        }, this.env);
        approvalGeneration = this.invalidateApproval(approvalChatId);
        try {
          if (ownerBinding) {
            const rawMsgId = String(msg.id?._serialized || msg.id?.id || '').trim();
            const crypto = require('crypto');
            const waRequestId = 'wa-' + (rawMsgId ? rawMsgId.replace(/[^A-Za-z0-9_.:-]/g, '_').slice(0, 150) : crypto.randomUUID());
            const service = this.ownerService || defaultOwnerService;
            this.guiLog('⚡ [Eden WhatsApp -> Assimilis Owner Session]', '#38bdf8');
            const realReply = await service.turn(ownerBinding, {
              message: instruction,
              requestId: waRequestId
            });
            finalReply = formatOwnerReply(realReply);
            if (this.approvalGenerations.get(approvalChatId) === approvalGeneration) {
              offer = this.approvalOffer(typeof realReply === 'string' ? realReply : realReply.reply, approvalChatId);
              finalReply += offer.suffix;
            }
          } else {
            // Non-self or unverified admin admission: must not import private canonical history
            this.guiLog('⚡ [Eden WhatsApp -> Hermes API/CLI]', '#38bdf8');
            const realReply = await hermesBrain.askHermes({
              system: hermesBrain.edenSoul(this.repoRoot),
              message: instruction,
              history: history.slice(0, -1).slice(-8),
              trustedFallbackContext: { source: 'owner-whatsapp', authorizedOwner: true, isGroup: false },
              returnMetadata: true,
            });
            finalReply = formatOwnerReply(realReply);
            if (this.approvalGenerations.get(approvalChatId) === approvalGeneration) {
              offer = this.approvalOffer(typeof realReply === 'string' ? realReply : realReply.reply, approvalChatId);
              finalReply += offer.suffix;
            }
          }
        } catch (hermesErr) {
          this.guiLog('[Hermes API/CLI]: request failed; private diagnostics withheld.', '#f59e0b');
          finalReply = '[Eden] [System error] ' + hermesBrain.formatHermesFailure(hermesErr);
        }

        if (!finalReply) {
          finalReply = '[Eden] [System error] No AI reply was received for this request. Completion is not verified.';
        }
      }

      // Token Control: Append Communication Reset on the final message of the session
      if (isFinalMessage && session) {
        finalReply += `\n\n[Eden] Communication reset. Token control limit reached (${session.max} messages). Say "Hey Eden" (10 msgs) or "Hey Eden talk" (20 msgs) to resume.`;
        this.wakeSessions.delete(chatId);
      }

      // Record assistant reply in history
      if (!canReply()) return;
      history.push({ role: 'assistant', content: finalReply, at: Date.now() });
      if (history.length > 20) history.splice(0, history.length - 20);

      // Reply back to the active chat
      const sent = await this.client.sendMessage(targetChatId, finalReply);
      if (sent?.id?._serialized) this.processedMessageIds.add(sent.id._serialized);
      if (offer?.context && canReply() && this.approvalGenerations.get(approvalChatId) === approvalGeneration) this.approvalContexts.set(approvalChatId, offer.context);
      this.guiLog(`📤 [Eden WhatsApp Bridge] Replied to Owner: "${finalReply.slice(0, 80)}"`, '#25D366');
    } catch (err) {
      if (isFinalMessage) {
        this.wakeSessions.delete(chatId);
      }
      console.error('[Eden WhatsApp Bridge] Error handling message:', err);
      this.guiLog(`❌ [Eden WhatsApp Bridge] Error: ${err.message}`, '#ef4444');
      try {
        if (!canReply()) return;
        const errorReply = '[Eden] [System error] This request could not be completed. Check its status before retrying; private diagnostics were withheld.';
        const sent = await this.client.sendMessage(targetChatId, errorReply);
        if (sent?.id?._serialized) this.processedMessageIds.add(sent.id._serialized);
      } catch (e) {}
    }
  }

  async sendTextMessage(to, text) {
    if (!this.client || !this.isReady) {
      throw new Error('Eden WhatsApp client is not connected');
    }
    const cleanTo = String(to).replace(/[^0-9]/g, '');
    const chatId = cleanTo + '@c.us';
    const formatted = text.startsWith('[Eden]') ? text : `[Eden] ${text}`;
    return await this.client.sendMessage(chatId, formatted);
  }
}

let instance = null;

function getEdenWhatsAppBridge(options = {}) {
  if (!instance) {
    instance = new EdenWhatsAppBridge(options);
  }
  return instance;
}

module.exports = {
  EdenWhatsAppBridge,
  getEdenWhatsAppBridge,
  formatPairingCode,
  formatOwnerReply,
};
