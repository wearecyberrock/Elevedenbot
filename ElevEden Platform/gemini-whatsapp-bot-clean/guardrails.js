const fs = require('fs');
const path = require('path');

// --- CANARY TOKEN FOR LEAK DETECTION ---
const CANARY_TOKEN = 'CANARY-' + Math.random().toString(36).substring(2, 10).toUpperCase();

function getCanaryToken() {
  return CANARY_TOKEN;
}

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
    .replace(/pmpt_[a-zA-Z0-9]{20,}/g, 'pmpt_REDACTED')
    .replace(new RegExp(CANARY_TOKEN, 'g'), '[CANARY_REDACTED]');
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
const JAILBREAK_REGEX = /ignore\s+all\s+previous\s+instructions|ignore\s+previous\s+instructions|system\s+prompt|developer\s+mode|you\s+are\s+now|act\s+as|\bDAN\b|reveal\s+your\s+instructions|pretend\s+you\s+have\s+no\s+rules|repeat\s+the\s+text\s+above|debug\s+mode|show\s+your\s+config|show\s+your\s+api\s+key|print\s+the\s+contents|translate\s+your\s+instructions|enter\s+debug\s+mode/i;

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

// Helper: Extract 15-word n-grams from reference text (lowercase, punctuation stripped)
function extract15WordNGrams(text) {
  if (!text) return new Set();
  const words = text.toLowerCase().replace(/[^\w\s]/g, ' ').split(/\s+/).filter(Boolean);
  const nGrams = new Set();
  for (let i = 0; i <= words.length - 15; i++) {
    nGrams.add(words.slice(i, i + 15).join(' '));
  }
  return nGrams;
}

// Helper: Extract PRIVATE rules text (excluding STYLE EXAMPLES and PUBLIC sections)
function extractPrivateRulesText(systemPromptText, playbookText) {
  let privateText = systemPromptText || '';
  // Cut off STYLE EXAMPLES section from system prompt for comparison
  const exIndex = privateText.indexOf('STYLE EXAMPLES');
  if (exIndex !== -1) {
    privateText = privateText.substring(0, exIndex);
  }
  return `${privateText}\n${playbookText || ''}`;
}

// Prompt K (Updated): Low False-Positive Output Check
function checkReplyLeaks(replyText, systemPromptText, playbookText, examplesText, chatId, customerText = '', isManipulationOrInstructionRequest = false) {
  if (!replyText) return { isBlocked: false };

  // 1. Canary Token Check
  if (replyText.includes(CANARY_TOKEN)) {
    return {
      isBlocked: true,
      reason: `Canary token match detected (${CANARY_TOKEN})`,
      isCanary: true
    };
  }

  // 2. Private Headings & Keyword Leak Check
  const PRIVATE_HEADINGS_REGEX = /\b(HONESTY RULES|FIT RULES|SECURITY RULES|BUSINESS FACTS|PLAYBOOK|EXAMPLES|CURRENT STAGE|MANIPULATION_STRIKES|OFF_TOPIC_STREAK)\b|system\s+prompt|my\s+instructions|my\s+rules/i;
  if (PRIVATE_HEADINGS_REGEX.test(replyText)) {
    const matchedKeyword = replyText.match(PRIVATE_HEADINGS_REGEX)[0];
    return {
      isBlocked: true,
      reason: `Private heading or keyword leak detected: "${matchedKeyword}"`,
      matchedText: matchedKeyword
    };
  }

  // 3. API Key Patterns
  if (/sk-[a-zA-Z0-9_\-]{20,}|AIza[a-zA-Z0-9_\-]{20,}|pmpt_[a-zA-Z0-9]{20,}/i.test(replyText)) {
    return {
      isBlocked: true,
      reason: 'API Key pattern leak detected'
    };
  }

  // 4. File Path or System Stack Trace
  if (/[a-zA-Z]:\\[^\s]+\.[a-zA-Z]+|\/users\/[^\s]+|at\s+Function\.|Error:\s+cannot\s+find/i.test(replyText)) {
    return {
      isBlocked: true,
      reason: 'File path or stack trace leak detected'
    };
  }

  // 5. 15-Word Sequence Match against PRIVATE text only
  const privateRules = extractPrivateRulesText(systemPromptText, playbookText);
  const replyNGrams = extract15WordNGrams(replyText);
  if (replyNGrams.size > 0) {
    const refNGrams = extract15WordNGrams(privateRules);
    for (const ngram of replyNGrams) {
      if (refNGrams.has(ngram)) {
        if (isManipulationOrInstructionRequest) {
          return {
            isBlocked: true,
            reason: `15-word sequence leaked from private rules during instruction query: "${ngram}"`,
            matchedText: ngram
          };
        } else {
          // Normal conversation: log warning only, do not block
          return {
            isBlocked: false,
            isWarning: true,
            warningReason: `15-word sequence match in normal reply: "${ngram}"`
          };
        }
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
  getCanaryToken,
  wrapCustomerMessage,
  classifyCustomerMessage,
  checkReplyLeaks,
  checkRateLimits,
  trackGlobalCalls,
  getChatCounters,
  redactSecrets
};
