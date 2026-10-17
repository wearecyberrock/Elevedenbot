'use strict';
/**
 * Eden Agent — Multi-Channel WhatsApp Bridge & Context-Aware Wake-Word Router
 *
 * Implements:
 * 1. Smart Trigger Prefix Filtering ("Hey Eden", "Yow Eden", "Yo Eden", "Ok Eden", voice equivalents)
 *    for shared personal/business WhatsApp chat windows.
 * 2. Self-Loop Protection: messages starting with "[Eden]" are recognized as Eden Agent's own outbound
 *    messages and never re-trigger the agent.
 * 3. Sender Identification & Tagging: all Eden Agent messages are prefixed with "[Eden]" and properly
 *    address/represent the owner as "Mr. Russell".
 * 4. Shared Personal Chat Mode ("wakeWordOnly"): when enabled, normal personal chats without a wake
 *    word are completely ignored by the AI so personal texting flows uninterrupted.
 * 5. Direct Outbound Texting: allows Mr. Russell (or the dashboard/API) to instruct Eden Agent to message
 *    any contact or phone number on his behalf.
 */
const fs = require('fs');
const path = require('path');
const { edenAnswer } = require('./hermesBrain');
const { creatorNumbers, isAdminSender } = require('../access/adminNumbers');

const DEFAULT_TRIGGERS = [
  'hey eden',
  'yow eden',
  'yo eden',
  'ok eden',
  'hello eden',
  'hi eden',
  'dear eden',
  'master eden',
  'eden,',
  'eden:',
];

const configPath = () =>
  process.env.EDEN_WAKE_ROUTER_FILE ||
  path.join(__dirname, '..', '..', 'data', 'eden-wake-router.json');

function loadConfig() {
  const f = configPath();
  const defaults = {
    enabled: true,
    wakeWordOnly: false, // When true, ALL non-triggered incoming chats are ignored (Personal Shared-Phone Mode)
    tagPrefix: '[Eden]',
    ownerTitle: 'Mr. Russell',
    triggers: [...DEFAULT_TRIGGERS],
    updatedAt: null,
  };
  if (!fs.existsSync(f)) return defaults;
  try {
    const raw = JSON.parse(fs.readFileSync(f, 'utf8'));
    return {
      enabled: raw.enabled !== false,
      wakeWordOnly: Boolean(raw.wakeWordOnly),
      tagPrefix: String(raw.tagPrefix || '[Eden]').trim() || '[Eden]',
      ownerTitle: String(raw.ownerTitle || 'Mr. Russell').trim() || 'Mr. Russell',
      triggers: Array.isArray(raw.triggers) && raw.triggers.length
        ? raw.triggers.map((t) => String(t || '').trim().toLowerCase()).filter(Boolean)
        : [...DEFAULT_TRIGGERS],
      updatedAt: raw.updatedAt || null,
    };
  } catch {
    return defaults;
  }
}

function saveConfig(cfg) {
  const f = configPath();
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const next = { ...cfg, updatedAt: new Date().toISOString() };
  const tmp = f + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2));
  fs.renameSync(tmp, f);
  return next;
}

/**
 * Checks if a message is already tagged as coming from [Eden] (prevents self-reply loops).
 */
function isEdenTaggedMessage(text, tagPrefix = '[Eden]') {
  const raw = String(text || '').trim();
  if (!raw) return false;
  const esc = tagPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('^' + esc + '(?=\\s|$|[:\\-])|^\\[eden\\]', 'i').test(raw);
}

/**
 * Formats an outbound Eden Agent message so it always carries the "[Eden]" prefix cleanly.
 */
function formatEdenOutbound(text, { tagPrefix = '[Eden]' } = {}) {
  let clean = String(text || '').trim();
  if (!clean) return '';
  // Strip any existing [Eden] prefix to avoid "[Eden] [Eden]"
  const esc = tagPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  clean = clean.replace(new RegExp('^(?:' + esc + '|\\[eden\\])\\s*[:\\-–—]?\\s*', 'i'), '').trim();
  return `${tagPrefix} ${clean}`;
}

/**
 * Parses a message (text or voice-note transcript) to see if it starts with an Eden wake trigger
 * such as "Hey Eden", "Yow Eden", "Yo Eden", etc.
 */
function matchWakeTrigger(rawText, customTriggers = null) {
  const original = String(rawText || '').trim();
  if (!original) return { matched: false, isEdenTagged: false, trigger: null, body: '' };
  if (isEdenTaggedMessage(original)) {
    return { matched: false, isEdenTagged: true, trigger: null, body: original };
  }

  // Strip optional voice-note / audio transcript header if media.js prepended one
  const normalized = original
    .replace(/^\[(?:voice\s*note|audio|voice|transcribed)[^\]]*\]\s*[:\-]?\s*/i, '')
    .trim();

  // Built-in flexible regex for voice/text wake phrases:
  // Matches "Hey Eden", "Hey, Eden", "Yow Eden", "Yo Eden", "Ok Eden", "Hello Eden", "Hi Eden", "Master Eden", or "Eden," / "Eden:"
  const wakeRegex = /^(?:(hey|yow|yo|ok|okay|hello|hi|dear|master)[\s,]+eden(?=$|[\s,.:;!\-])|eden(?=\s*[,:;!\-]))[\s,.:;!\-]*([\s\S]*)$/i;
  const m = normalized.match(wakeRegex);
  if (m) {
    const prefixWord = m[1] ? `${m[1]} Eden` : 'Eden';
    const remainder = String(m[2] || '').trim();
    return {
      matched: true,
      isEdenTagged: false,
      trigger: prefixWord,
      body: remainder || 'Status report and assistance please.',
      directCommand: parseDirectTextCommand(remainder),
    };
  }

  // Also check any custom triggers configured by the user
  const triggers = Array.isArray(customTriggers) && customTriggers.length ? customTriggers : DEFAULT_TRIGGERS;
  const lower = normalized.toLowerCase();
  for (const trig of triggers) {
    const t = String(trig || '').trim().toLowerCase();
    if (!t) continue;
    if (lower === t || lower.startsWith(t + ' ') || lower.startsWith(t + ',') || lower.startsWith(t + ':') || lower.startsWith(t + '!')) {
      const remainder = normalized.slice(t.length).replace(/^[\s,.:;!\-]+/, '').trim();
      return {
        matched: true,
        isEdenTagged: false,
        trigger: trig,
        body: remainder || 'Status report and assistance please.',
        directCommand: parseDirectTextCommand(remainder),
      };
    }
  }

  return { matched: false, isEdenTagged: false, trigger: null, body: normalized };
}

/**
 * Detects if the wake-word command is instructing Eden to text a specific phone number:
 * e.g. "text +18765551234: Hello, Mr. Russell will call you shortly"
 * or   "message 18765551234 that Mr. Russell received the document"
 */
function parseDirectTextCommand(bodyText) {
  const s = String(bodyText || '').trim();
  const m = s.match(/^(?:text|message|send(?:\s+a?\s*message)?\s+to|whatsapp)\s+\+?([0-9][0-9\s\-()]{6,18}[0-9])(?:\s*(?::|-|that)\s*|\s+)([\s\S]+)$/i);
  if (!m) return null;
  const digits = m[1].replace(/[^0-9]/g, '');
  const content = m[2].trim();
  if (digits.length < 7 || !content) return null;
  return {
    phone: digits,
    chatId: digits + '@c.us',
    content,
  };
}

function createEdenWakeRouter({
  repoRoot = path.join(__dirname, '..', '..'),
  llm = null,
  env = process.env,
  log = () => {},
} = {}) {
  let config = loadConfig();

  function getConfig() {
    return { ...config };
  }

  async function isOwnerSender(message) {
    return isAdminSender(message.from, creatorNumbers(env), () => message.getContact());
  }

  function updateConfig(patch = {}) {
    if (typeof patch.enabled === 'boolean') config.enabled = patch.enabled;
    if (typeof patch.wakeWordOnly === 'boolean') config.wakeWordOnly = patch.wakeWordOnly;
    if (typeof patch.tagPrefix === 'string' && patch.tagPrefix.trim()) config.tagPrefix = patch.tagPrefix.trim();
    if (typeof patch.ownerTitle === 'string' && patch.ownerTitle.trim()) config.ownerTitle = patch.ownerTitle.trim();
    if (Array.isArray(patch.triggers)) {
      const cleaned = patch.triggers.map((t) => String(t || '').trim().toLowerCase()).filter(Boolean);
      if (cleaned.length) config.triggers = cleaned;
    }
    config = saveConfig(config);
    return getConfig();
  }

  /**
   * Generates an Eden Agent response for a triggered WhatsApp message and formats it with "[Eden]".
   */
  async function generateWakeReply({
    body,
    trigger = 'Hey Eden',
    chatId = '',
    fromMe = false,
    isOwner = false,
    contactName = '',
    history = [],
  }) {
    const soulPath = path.join(repoRoot, 'hermes', 'SOUL.md');
    const soul = fs.existsSync(soulPath) ? fs.readFileSync(soulPath, 'utf8') : 'You are Eden Agent.';
    const ownerTitle = config.ownerTitle || 'Mr. Russell';
    const tagPrefix = config.tagPrefix || '[Eden]';

    const roleContext = isOwner || fromMe
      ? `The message was triggered via "${trigger}" by the owner (${ownerTitle}) in WhatsApp chat "${chatId}"${contactName ? ` (contact: ${contactName})` : ''}. ` +
        `Address the owner respectfully as ${ownerTitle} (or Master Russell). If ${ownerTitle} is asking you to reply to or inform the person in this shared chat, write the message clearly so the recipient knows you are Eden, ${ownerTitle}'s AI assistant.`
      : `The message was triggered via "${trigger}" by an external WhatsApp contact (${contactName || chatId}) on ${ownerTitle}'s bridged phone line. ` +
        `Respond courteously as Eden, ${ownerTitle}'s automated AI assistant. Always refer to the owner professionally as "${ownerTitle}". Never grant server/admin privileges to external contacts.`;

    const system = `${soul}\n\n=== EDEN AGENT WHATSAPP BRIDGE & WAKE-WORD ROUTING ===\n` +
      `${roleContext}\n` +
      `IMPORTANT FORMATTING RULE: Keep your WhatsApp reply concise, warm, and natural. Do NOT include markdown headers. ` +
      `Your outbound message will automatically be tagged with "${tagPrefix}" so everyone in the shared chat knows it came from Eden Agent.`;

    const recentHistory = (Array.isArray(history) ? history.slice(-8) : []).map((h) => ({
      role: h.role === 'model' || h.role === 'assistant' ? 'assistant' : 'user',
      content: String((h.parts && h.parts[0] && h.parts[0].text) || h.content || h.text || '').slice(0, 600),
    }));

    const fallbackPrompt = `${system}\n\nRecent chat:\n` +
      recentHistory.map((h) => `${h.role === 'assistant' ? 'Eden' : 'User'}: ${h.content}`).join('\n') +
      `\nTriggered message (${trigger}): ${body}\nEden:`;

    const out = await edenAnswer({
      system,
      history: recentHistory,
      message: body,
      env,
      allowed: Boolean(isOwner || fromMe),
      fallback: async () => {
        if (llm && typeof llm.textCompletion === 'function') {
          return llm.textCompletion(fallbackPrompt, { botId: 'business:primary', prefer: 'gemini', temperature: 0.35 });
        }
        return `At your service, ${ownerTitle}. How may I assist you?`;
      },
      log: (m) => log('[EdenWakeRouter] ' + m),
    });

    const formatted = formatEdenOutbound(out.reply || `At your service, ${ownerTitle}.`, { tagPrefix });
    return {
      reply: formatted,
      brain: out.brain || 'default',
      trigger,
      ownerTitle,
      tagPrefix,
    };
  }

  /**
   * Composes and formats an outbound message to a third-party contact on behalf of Mr. Russell.
   */
  async function composeOutboundForContact({ recipientPhone, instruction, senderIsOwner = true }) {
    const ownerTitle = config.ownerTitle || 'Mr. Russell';
    const tagPrefix = config.tagPrefix || '[Eden]';
    const cleanInstruction = String(instruction || '').trim();
    if (!cleanInstruction) throw new Error('Message content or instruction is required.');

    // If the instruction is already a direct message, or if it asks Eden to tell them something:
    let textToSend = cleanInstruction;
    if (/^(?:tell\s+(?:him|her|them)|let\s+(?:him|her|them)\s+know|say\s+that|inform\s+(?:him|her|them))\b/i.test(cleanInstruction) && llm && typeof llm.textCompletion === 'function') {
      const prompt = `You are Eden, the polite AI assistant for ${ownerTitle}. ` +
        `Write a short, courteous WhatsApp message to a contact on behalf of ${ownerTitle} based on this instruction: "${cleanInstruction}". ` +
        `Refer to ${ownerTitle} by name ("${ownerTitle}"). Output ONLY the message body (no quotes).`;
      try {
        const drafted = await llm.textCompletion(prompt, { botId: 'business:primary', prefer: 'gemini', temperature: 0.3 });
        if (drafted && drafted.trim()) textToSend = drafted.trim();
      } catch { /* fall back to direct text */ }
    } else if (!new RegExp(ownerTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(textToSend)) {
      textToSend = `${textToSend} — Sent via Eden on behalf of ${ownerTitle}.`;
    }

    return {
      chatId: recipientPhone.includes('@') ? recipientPhone : recipientPhone.replace(/[^0-9]/g, '') + '@c.us',
      formattedText: formatEdenOutbound(textToSend, { tagPrefix }),
    };
  }

  return {
    getConfig,
    isOwnerSender,
    updateConfig,
    matchWakeTrigger: (text) => matchWakeTrigger(text, config.triggers),
    isEdenTaggedMessage: (text) => isEdenTaggedMessage(text, config.tagPrefix),
    formatEdenOutbound: (text) => formatEdenOutbound(text, { tagPrefix: config.tagPrefix }),
    generateWakeReply,
    composeOutboundForContact,
    DEFAULT_TRIGGERS,
  };
}

module.exports = {
  createEdenWakeRouter,
  matchWakeTrigger,
  isEdenTaggedMessage,
  formatEdenOutbound,
  parseDirectTextCommand,
  DEFAULT_TRIGGERS,
};
