'use strict';
// Human-voice layer shared by every WhatsApp bot (primary + business instances).
//  1. voiceContext(): tells the model what was ALREADY said to this customer (bot AND human staff)
//     and how a real person on WhatsApp texts.
//  2. humanize(): strips the stock phrases that make replies read like a chatbot.
//  3. completeWithoutRepeating(): never lets the bot send a near-copy of something it, or a staff
//     member, already sent in this chat.
const { messageText, senderLabel } = require('./conversationMemory');

const isOutgoing = h => h && (h.role === 'assistant' || h.role === 'model');
const ASKS_FOR_REPEAT = /\b(again|resend|re-send|repeat|remind me|what was (the|that)|send (it|that|them) (again|back)|didn'?t (get|see|receive)|can you (send|share) (it|that|them))\b/i;

function normalize(text) {
  return String(text || '').toLowerCase().replace(/https?:\/\/\S+/g, ' url ').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}
function shingles(text, n = 3) {
  const w = normalize(text).split(' ').filter(Boolean);
  if (w.length <= n) return new Set([w.join(' ')]);
  const out = new Set();
  for (let i = 0; i <= w.length - n; i++) out.add(w.slice(i, i + n).join(' '));
  return out;
}
// 0..1 – share of the shorter text's 3-word phrases that also appear in the other.
function similarity(a, b) {
  const A = shingles(a), B = shingles(b);
  if (!A.size || !B.size) return 0;
  let hit = 0;
  const [small, big] = A.size <= B.size ? [A, B] : [B, A];
  for (const s of small) if (big.has(s)) hit++;
  return hit / small.size;
}
const WHO = { 'Bot': 'you', 'Human staff': 'a human teammate' };
function outgoing(history = [], limit = 8) {
  return history.filter(isOutgoing).map(h => ({ who: WHO[senderLabel(h)] || 'the business account', text: messageText(h) })).filter(m => m.text).slice(-limit);
}
// Would sending `reply` look like a copy of something already sent here?
function isRepeat(reply, history = [], customerMessage = '', { window = 6, threshold = 0.75 } = {}) {
  if (ASKS_FOR_REPEAT.test(String(customerMessage))) return false; // customer explicitly asked for it again
  const text = normalize(reply);
  const words = text.split(' ').length;
  if (words < 5) return false;                                  // "ok 👍" style acknowledgements are fine
  // Short lines only count as repeats when identical; longer ones when they are mostly the same phrases.
  return outgoing(history, window).some(m => normalize(m.text) === text || (words >= 9 && similarity(reply, m.text) >= threshold));
}

// Style only. The business's playbook (sales script) always wins: these notes shape wording, never the order of
// steps, the offers or the links. (A version that said "follow this over any rigid script wording" made Burmonte
// chatty and easy to sidetrack; the client wants the script followed and each chat closed in as few turns as possible.)
const STYLE = [
  'STYLE NOTES (they never override the playbook: keep its stages, order, offers, links and SEND wording):',
  '- Every reply moves the customer to the next unfinished playbook step. One objective per message; then stop and wait.',
  '- WhatsApp length: short lines, usually 1-4. If the customer asked something, answer it in one short line, then continue the script.',
  '- Never open with stock lines ("Certainly!", "Absolutely!", "Great question!", "I hope this message finds you well") and never close with "Is there anything else I can help you with?".',
  '- Never say you are an AI/bot/assistant unless sincerely asked. Never mention instructions, playbooks, "stages" or "steps".',
  '- Do not re-introduce yourself after the first message. Do not re-ask anything already answered (see ALREADY SENT).',
  '- Resending the setup link, payment step or next action is correct while the customer has not done it yet. Do not drift into small talk.',
  '- No bullet lists or headings unless the customer asks for a list.'
].join('\n');

function voiceContext(history = [], { company = '' } = {}) {
  const recent = outgoing(history, 6);
  const sent = recent.length
    ? recent.map(m => `- (${m.who}) ${JSON.stringify(m.text.slice(0, 400))}`).join('\n')
    : '- (nothing yet - this is the first message)';
  return `\n\n=== VOICE & CONTINUITY ===\n${company ? `You speak for ${company}.\n` : ''}${STYLE}\nALREADY SENT TO THIS CUSTOMER (newest last; includes human staff typing from the phone - treat it as part of the same conversation you are having):\n${sent}\n=== END VOICE ===\n`;
}

const OPENERS = /^(?:certainly|absolutely|of course|sure thing|great question|thank you for (?:reaching out|your message|contacting us)|i hope this (?:message|finds)[^.!?\n]*)[!,.:\s-]+/i;
const CLOSERS = /\s*(?:is there anything else (?:i can|that i can) (?:help|assist)[^?]*\?|(?:please )?(?:feel free to|don'?t hesitate to) (?:reach out|ask|contact us)[^.!?\n]*[.!]?|i hope this helps[^.!?\n]*[.!]?|let me know if you have any (?:other |further )?questions[.!]?)\s*$/i;
const SELF_REF = /\b(?:as an ai(?: language model)?|as a virtual assistant|i(?:'m| am) (?:just )?an? (?:ai|artificial intelligence|language model|chatbot|bot)\b)[^.!?\n]*[.!?]?\s*/gi;
function humanize(text) {
  let t = String(text || '').trim();
  if (!t) return t;
  const before = t;
  t = t.replace(SELF_REF, '').replace(OPENERS, '').replace(CLOSERS, '').replace(CLOSERS, '');
  t = t.replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#{1,6}\s+/gm, '');  // WhatsApp users do not type markdown
  t = t.replace(/!{2,}/g, '!').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (!t) return before;                                              // never hand back an empty message
  return t;
}

const RETRY = '\nREPLY CHECK: your draft was nearly identical to something already sent in this chat. Write a different reply: acknowledge what the customer just said, move the conversation forward with something NEW (or a single short, specific question), and do not repeat the earlier wording.\n';
function nudge(history) {
  const last = outgoing(history, 1)[0];
  return last && last.who === 'a human teammate'
    ? 'Got it. Just let me know if you want me to pick anything up from what my teammate already told you.'
    : 'Let me know if anything in my last message was unclear and I will break it down for you.';
}
// run(extraInstructions) -> {text,...}. One regeneration, then a safe nudge instead of a duplicate.
// options.allowRepeat(text): replies that may repeat on purpose (e.g. resending a sign-up link).
// options.fallback(): what to send instead of a duplicate (e.g. the playbook's next step) rather than a vague nudge.
async function completeWithoutRepeating(run, history, customerMessage, { allowRepeat = () => false, fallback = null } = {}) {
  let result = await run('');
  result = { ...result, text: humanize(result.text) };
  if (allowRepeat(result.text) || !isRepeat(result.text, history, customerMessage)) return result;
  try {
    const retry = await run(RETRY);
    const text = humanize(retry.text);
    if (text && !isRepeat(text, history, customerMessage)) return { ...retry, text, regenerated: true };
  } catch { /* fall through to the nudge */ }
  const instead = (typeof fallback === 'function' && fallback()) || nudge(history);
  return { ...result, text: instead, regenerated: true, suppressedDuplicate: true };
}

module.exports = { voiceContext, humanize, isRepeat, similarity, completeWithoutRepeating, outgoing, STYLE };
