"use strict";
// Playbook-first sales rules for Burmonte (and any bot whose playbook has a Deriv-style setup link).
// Interested adult leads get the setup link on the first reply; service, consent and safeguarding always win.
// These rules use the playbook's own SEND wording and cost zero AI tokens.
//
//   fastReply()   answers greetings / sign-up requests / "send the link" without calling the AI, and after the
//                 link carries the lead through name, "done", verification and the experience question the same way.
//   ensureLink()  if an AI reply on an early turn forgot the link, adds the playbook's link step to it.
//   LINK_AFTER_REPLIES (env, default 0) delays the guarantee by that many bot replies.

const LINK = /https?:\/\/track\.deriv\.com\/\S+/i;
const { salesBlocked } = require('../../customerService');
const SIGNUP = /\b(?:sign(?:ing)?\s*up|signup|register|registration|join(?:ing)?|enrol+|create (?:an |my |a )?account|open (?:an |my |a )?account|get started|start(?:ing)? (?:trading|now|out)|how (?:do|can) i (?:start|begin|join|sign|register)|i(?:'m| am)? ?interested|want to (?:learn|trade|start|join)|teach me|blueprint|academy|class(?:es)?|course|mentor(?:ship)?|deriv|the link|send (?:me )?(?:the )?link|link pls|info(?:rmation)?|more details|saw (?:your|the) (?:ad|post|video|tiktok)|from (?:tiktok|instagram|ig|facebook))\b/i;
const HOW_ARE_YOU = /\b(?:how (?:are|r) (?:you|u|yuh|yu)|how(?:'s| is)? (?:it going|you doing|u doing)|how you(?:'re| are)? doing|wah ?gw[aw]+n|what'?s up|wassup)\b/i;
// "Hi", "Hiiii how are you", "Good morning, how r u?": a greeting, even with a question mark.
const GREETING_ONLY = /^\s*(?:(?:hi+|hey+|hello+|hiya|yo+|good (?:morning|afternoon|evening|day)|morning|evening|wah ?gw[aw]+n|whaa?gw[aw]+n|wassup|what'?s up|sup|greetings|bless(?:ings)?|ok(?:ay)?|👋)[\s!.,?🙏🏾👋🏽👍]*)+(?:(?:how (?:are|r) (?:you|u|yuh|yu)|how(?:'s| is)? (?:it going|you doing|u doing)|how you(?:'re| are)? doing)(?: today)?[\s!.,?🙏🏾👋🏽👍😊]*)?$/i;
const EXPLICIT_SIGNUP = /\b(?:sign(?:ing)?\s*up|signup|register|join|enrol+|create (?:an |my |a )?account|open (?:an |my |a )?account|get started|how (?:do|can) i (?:start|begin|join|sign|register|get started)|where (?:do|can) i (?:sign|register|join)|send (?:me )?(?:the )?link|the link)\b/i;
const QUESTION = /\?|^\s*(?:how much|how long|how many|what|when|why|who|which|is|are|can|could|do|does|will|would|price|cost)\b/i;
const ASKS_FOR_LINK = /\b(?:link|where (?:do|can|should) i (?:sign|register|create|go)|send (?:it|that|the link) ?(?:again)?|didn'?t (?:get|see|receive) (?:it|the link)|lost the link|resend)\b/i;
const HAS_ACCOUNT = /\b(?:already|i)\s+(?:have|got|has|created|made|opened)\s+(?:a |an |my )?(?:deriv|account)\b|\b(?:have|got) (?:a )?deriv(?: account)? already\b|\bmy deriv account\b|\balready (?:signed up|registered)\b/i;

const isOutgoing = (h) => h && (h.role === 'assistant' || h.role === 'model');
const textOf = (h) => String(h?.text || h?.parts?.map((p) => p.text || '').join(' ') || '');

/** The SEND text of a playbook stage ("Stage 2 — Account creation" ... "SEND" ... "STOP"). */
function stageText(playbook, stageNumber) {
  const m = String(playbook || '').match(new RegExp(`Stage ${stageNumber}\\s*[—-][^\\n]*\\n\\s*SEND\\s*\\n([\\s\\S]*?)\\n\\s*STOP`, 'i'));
  return m ? m[1].trim() : null;
}

/** "Hi, thank you for reaching out..." + "I’m doing well, thanks for asking. " -> "Hi, I’m doing well, thanks for asking. Thank you for reaching out..." */
function greetWith(line, fine) {
  if (!fine) return line;
  const rest = line.replace(/^hi[,!]?\s*/i, '');
  return 'Hi, ' + fine + rest.charAt(0).toUpperCase() + rest.slice(1);
}

function scriptFrom(rawPlaybook) {
  const playbook = String(rawPlaybook || '').replace(/\r\n?/g, '\n'); // the same file may have Windows line endings
  const link = (String(playbook || '').match(LINK) || [])[0] || null;
  const stage1 = stageText(playbook, 1);
  const stage2 = stageText(playbook, 2);
  if (!link || !stage2 || !stage2.includes(link)) return null; // no usable link step in this playbook: leave it to the AI
  const greeting = (stage1 || '').split('\n').find((l) => /thank you for reaching out|^hi\b|^hello\b/i.test(l.trim())) || null;
  const nameAsk = (stage1 || '').split('\n').find((l) => /\bname\b/i.test(l)) || null;
  const body = stage2.split('\n').filter((l) => !/\[NAME\]/.test(l)).join('\n').trim(); // stage 2 without "Nice to meet you, [NAME]."
  const closing = stage2.split('\n').find((l) => /let me know|once you(?:'|’)ve completed/i.test(l)) || 'Once you’ve completed the registration, just let me know here and we’ll continue.';
  return { link, stage2, greeting, nameAsk, body, closing };
}

const linkAlreadySent = (history, link) => (history || []).some((h) => isOutgoing(h) && (textOf(h).includes(link) || LINK.test(textOf(h))));
const repliesSoFar = (history) => (history || []).filter(isOutgoing).length;
const linkDue = (history, env = process.env) => repliesSoFar(history) >= Math.max(0, Number(env.LINK_AFTER_REPLIES || 0) || 0);
const lastOutgoing = (history) => textOf([...(history || [])].reverse().find(isOutgoing));
const VERIFY_ASK = /try real trading|identity verification/i;
const NOT_YET = /^\s*(?:no+|nah|nope|not yet|no,? not yet|not done|i haven'?t|haven'?t|not really|nuh|mi nuh)\b(?!.*\b(?:but|already)\b)/i;
const scripted = (text, reason) => ({ text, provider: 'playbook', reason, tokens: 0, estimatedCostUsd: 0 });

/**
 * After the link: the funnel steps that need no thinking, sent in the playbook's words with no AI call.
 * "Zel" -> name + finish registration; "done" -> Stage 3 verification; "not yet" -> finish verification;
 * "yes" (verified) -> Stage 4 experience. Questions and anything else go to the AI.
 */
function nextStep({ message, history, journey, playbook, s }) {
  if (QUESTION.test(message)) return null;
  const f = journey.facts || {};
  const now = String(message).replace(/<\/?customer_message>/g, '').trim().slice(0, 600);
  const saidNow = (key) => f[key]?.value != null && f[key].text === now; // this fact came from this message
  const last = lastOutgoing(history);
  const pb = String(playbook || '').replace(/\r\n?/g, '\n');
  if (saidNow('newAccountSetup') && !f.verification && journey.stage === 'verification') {
    const stage3 = stageText(pb, 3);
    if (stage3) return scripted(stage3, 'stage3_verification');
  }
  if (VERIFY_ASK.test(last) && NOT_YET.test(message) && !f.verification?.value) {
    const notVerified = (pb.match(/If they have NOT verified\s*\n\s*SEND\s*\n([\s\S]*?)\n\s*STOP/i) || [])[1];
    if (notVerified) return scripted(notVerified.trim(), 'stage3_not_verified');
  }
  if (saidNow('verification') && journey.stage === 'experience') {
    const stage4 = stageText(pb, 4);
    if (stage4) return scripted(stage4, 'stage4_experience');
  }
  if (saidNow('name') && f.account?.value !== 'existing' && journey.stage === 'account') {
    return scripted(`Nice to meet you, ${String(f.name.value).split(/\s+/)[0]}.\n\n${s.closing}`, 'name_then_registration');
  }
  return null;
}

/**
 * A scripted reply for this turn, or null to let the AI answer.
 * @param {{message:string, history:Array, journey:object, playbook:string, env?:object}} p
 */
function fastReply({ message = '', history = [], journey = {}, playbook = '', env = process.env }) {
  if (salesBlocked({ message, history, journey })) return null;
  // Information requests take precedence even when this turn also completes setup.
  if (require('./clientResponsePolicy').requestsInformation(message)) return null;
  const s = scriptFrom(playbook);
  if (!s) return null;
  const facts = journey.facts || {};
  const sent = linkAlreadySent(history, s.link);
  const step = sent ? nextStep({ message, history, journey, playbook, s }) : null;
  if (step) return step;
  if (facts.account?.value === 'existing' || HAS_ACCOUNT.test(message)) return null; // existing account: playbook says skip signup
  const name = facts.name?.value ? String(facts.name.value).trim().split(/\s+/)[0] : '';

  if (sent) {
    // Asked for the link again before registering: resend it, short, in the playbook's words.
    if (ASKS_FOR_LINK.test(message)) return scripted(`Here’s the setup link again:\n\n${s.link}\n\n${s.closing}`, 'link_resend');
    return null;
  }
  if (!linkDue(history, env)) return null;
  const firstContact = repliesSoFar(history) === 0;
  // A real question (price, schedule, how it works) gets a real answer from the AI; ensureLink() then adds the link.
  // Only greetings, explicit sign-up requests and short opening statements are answered with the script directly.
  const greeting = GREETING_ONLY.test(message);
  if (QUESTION.test(message) && !EXPLICIT_SIGNUP.test(message) && !greeting) return null;
  if (!(EXPLICIT_SIGNUP.test(message) || SIGNUP.test(message) || greeting || (firstContact && message.trim().length <= 40))) return null;

  const fine = HOW_ARE_YOU.test(message) ? 'I’m doing well, thanks for asking. ' : '';
  const text = name
    ? fine + s.stage2.replace(/\[NAME\]/g, name)
    : [s.greeting ? greetWith(s.greeting, fine) : fine.trim() || null, s.body, s.nameAsk ? s.nameAsk.replace(/^before we get started,\s*/i, 'Also, ').replace(/^\w/, (c) => c.toUpperCase()) : null].filter(Boolean).join('\n\n');
  return scripted(text, name ? 'stage2_link' : 'first_contact_link');
}

/** If an AI reply on an early turn left out the link the playbook requires now, add the link step. */
function ensureLink(reply, { history = [], journey = {}, playbook = '', message = '', env = process.env } = {}) {
  if (salesBlocked({ message, history, journey })) return String(reply || '');
  const s = scriptFrom(playbook);
  const text = String(reply || '');
  if (!s || !text) return text;
  const facts = journey.facts || {};
  if (facts.account?.value === 'existing' || facts.account?.value === 'created' || HAS_ACCOUNT.test(message)) return text;
  if (LINK.test(text) || linkAlreadySent(history, s.link) || !linkDue(history, env)) return text;
  if (!['name', 'account'].includes(journey.stage || 'name')) return text;
  if (/team member|handoff|staff will|human/i.test(text)) return text; // a handoff reply is not the place for a sales link
  return `${text.trim()}\n\n${s.body}`;
}

module.exports = { fastReply, ensureLink, scriptFrom, stageText, linkAlreadySent, SIGNUP, EXPLICIT_SIGNUP, QUESTION, GREETING_ONLY, ASKS_FOR_LINK, HAS_ACCOUNT };
