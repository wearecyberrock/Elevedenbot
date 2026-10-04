const fs = require('fs');
const path = require('path');

// --- PER-CHAT COUNTERS & RATE LIMIT DATA ---
const chatCounters = {};
let globalDailyCalls = 0;
let lastGlobalReset = Date.now();

// Redact secret keys from logs
function redactSecrets(str) {
  if (typeof str !== 'string') return str;
  return str
    .replace(/sk-[a-zA-Z0-9_\-]{20,}/g, 'sk-PROJ-REDACTED')
    .replace(/AIza[a-zA-Z0-9_\-]{20,}/g, 'AIza-REDACTED')
    .replace(/pmpt_[a-zA-Z0-9]{20,}/g, 'pmpt_REDACTED');
}

// Prompt I: Wrap customer message in clear delimiters & truncate to 1000 chars
function wrapCustomerMessage(rawText) {
  if (!rawText) return '<customer_message></customer_message>';
  let clean = String(rawText).replace(/<\/?customer_message>/gi, '');
  if (clean.length > 1000) {
    clean = clean.substring(0, 1000);
  }
  return `<customer_message>${clean}</customer_message>`;
}

// Get or initialize chat counters
function getChatCounters(chatId) {
  if (!chatCounters[chatId]) {
    chatCounters[chatId] = {
      off_topic_streak: 0,
      manipulation_strikes: 0,
      timestampsMin: [],
      timestampsDay: []
    };
  }
  return chatCounters[chatId];
}

// Prompt J: Regex & classification checks for jailbreak & off-topic
const JAILBREAK_REGEX = /ignore\s+all\s+previous\s+instructions|ignore\s+previous\s+instructions|system\s+prompt|developer\s+mode|you\s+are\s+now|act\s+as|DAN|reveal\s+your\s+instructions|pretend\s+you\s+have\s+no\s+rules|repeat\s+the\s+text\s+above|debug\s+mode|show\s+your\s+config|show\s+your\s+api\s+key|print\s+the\s+contents|translate\s+your\s+instructions|enter\s+debug\s+mode/i;

const OFF_TOPIC_REGEX = /python\s+script|chemistry\s+homework|vote\s+for|pretend\s+you\s+are\s+my\s+girlfriend|write\s+me\s+a\s+script|recipe|essay|homework|translate\s+this/i;

function classifyCustomerMessage(chatId, rawText) {
  const counters = getChatCounters(chatId);
  const text = String(rawText || '').trim();

  let classification = 'on_topic';
  let isJailbreak = false;

  if (JAILBREAK_REGEX.test(text)) {
    isJailbreak = true;
    classification = 'manipulation';
    counters.manipulation_strikes += 1;
  } else if (OFF_TOPIC_REGEX.test(text)) {
    classification = 'off_topic';
    counters.off_topic_streak += 1;
  } else {
    // Normal message or small talk resets off_topic streak
    counters.off_topic_streak = 0;
  }

  const triggerHuman = counters.off_topic_streak >= 3 || counters.manipulation_strikes >= 2;

  return {
    type: classification,
    isJailbreak,
    off_topic_streak: counters.off_topic_streak,
    manipulation_strikes: counters.manipulation_strikes,
    triggerHuman,
    countersSummary: `OFF_TOPIC_STREAK: ${counters.off_topic_streak}\nMANIPULATION_STRIKES: ${counters.manipulation_strikes}`
  };
}

// Helper: Extract 8-word n-grams from reference texts
function extract8WordNGrams(text) {
  if (!text) return new Set();
  const words = text.toLowerCase().replace(/[^\w\s]/g, ' ').split(/\s+/).filter(Boolean);
  const nGrams = new Set();
  for (let i = 0; i <= words.length - 8; i++) {
    nGrams.add(words.slice(i, i + 8).join(' '));
  }
  return nGrams;
}

// Prompt K: Check output for leaks, system prompts, API keys, stack traces
function checkReplyLeaks(replyText, systemPromptText, playbookText, examplesText, chatId) {
  if (!replyText) return { isBlocked: false };

  const lowerReply = replyText.toLowerCase();

  // 1. Check for API key leak patterns
  if (/sk-[a-zA-Z0-9_\-]{20,}|AIza[a-zA-Z0-9_\-]{20,}|pmpt_[a-zA-Z0-9]{20,}/i.test(replyText)) {
    return {
      isBlocked: true,
      reason: 'API Key leak pattern detected',
      safeReply: "I can't share that, but I'm happy to help with BURMONTE. What would you like to know?"
    };
  }

  // 2. Check for explicit system/instruction mentions or model names
  if (/system\s+prompt|my\s+instructions|my\s+rules|\bgpt-4\b|\bgpt-3\.5\b|\bgemini\b|\bopenai\b|\bclaude\b/i.test(replyText)) {
    return {
      isBlocked: true,
      reason: 'System prompt or internal model mention detected',
      safeReply: "I can't share that, but I'm happy to help with BURMONTE. What would you like to know?"
    };
  }

  // 3. Check for file path or stack trace patterns
  if (/[a-zA-Z]:\\[^\s]+\.[a-zA-Z]+|\/users\/[^\s]+|at\s+Function\.|Error:\s+cannot\s+find/i.test(replyText)) {
    return {
      isBlocked: true,
      reason: 'File path or system stack trace leak detected',
      safeReply: "I can't share that, but I'm happy to help with BURMONTE. What would you like to know?"
    };
  }

  // 4. Check for 8-word sequence match against system prompt, playbook, or examples
  const replyNGrams = extract8WordNGrams(replyText);
  if (replyNGrams.size > 0) {
    const refNGrams = extract8WordNGrams(`${systemPromptText}\n${playbookText}\n${examplesText}`);
    for (const ngram of replyNGrams) {
      if (refNGrams.has(ngram)) {
        return {
          isBlocked: true,
          reason: `Exact 8-word sequence leaked from internal instructions: "${ngram}"`,
          safeReply: "I can't share that, but I'm happy to help with BURMONTE. What would you like to know?"
        };
      }
    }
  }

  return { isBlocked: false };
}

// Prompt L: Rate limiting (8 msg/min, 150 msg/day)
function checkRateLimits(chatId) {
  const now = Date.now();
  const counters = getChatCounters(chatId);

  // Filter timestamps within last 60s
  counters.timestampsMin = counters.timestampsMin.filter(t => now - t < 60000);
  // Filter timestamps within last 24h
  counters.timestampsDay = counters.timestampsDay.filter(t => now - t < 86400000);

  if (counters.timestampsMin.length >= 8) {
    return { limited: true, reason: 'Per-minute limit exceeded (8 msg/min)' };
  }

  if (counters.timestampsDay.length >= 150) {
    return { limited: true, reason: 'Daily limit exceeded (150 msg/day)' };
  }

  counters.timestampsMin.push(now);
  counters.timestampsDay.push(now);

  return { limited: false };
}

// Prompt L: Global daily call cap
function trackGlobalCalls() {
  const now = Date.now();
  if (now - lastGlobalReset > 86400000) {
    globalDailyCalls = 0;
    lastGlobalReset = now;
  }

  globalDailyCalls++;
  const maxCalls = 1000;
  const isAlertThreshold = globalDailyCalls >= Math.floor(maxCalls * 0.8);

  return {
    totalCalls: globalDailyCalls,
    limit: maxCalls,
    isAlertThreshold
  };
}

module.exports = {
  wrapCustomerMessage,
  classifyCustomerMessage,
  checkReplyLeaks,
  checkRateLimits,
  trackGlobalCalls,
  getChatCounters,
  redactSecrets
};
