'use strict';
const policy = require('../../knowledge/burmonte-response-policy.json');

// Progress declarations and questions can coexist without punctuation.
function requestsInformation(message) {
  const text = String(message || '').replace(/<\/?customer_message>/gi, '').trim();
  return /\b(?:explain|clarify|elaborate)\b|\btell me\s+(?:more|about|how|what)\b|\bmore\s+(?:info(?:rmation)?|details)\b|\b(?:can|could|would) you\s+(?:tell|explain|describe|clarify)\b|\b(?:what (?:is|are|does)|how (?:does|do|it works)|why (?:is|do|does))\b/i.test(text);
}
function applies(config = {}) {
  return !config.id || ['primary', 'business:primary'].includes(config.id);
}
function asksAboutRisk(message) {
  return /\b(?:guarantee[sd]?|earnings?|profits?|returns?|risks?|lose|loss(?:es)?|safe(?:ty)?|make money|income|rent|food money|school fees)\b/i.test(String(message || ''));
}
function policyInstructions(config) {
  if (!applies(config)) return '';
  return '\n=== BURMONTE_CLIENT_RESPONSE_POLICY v' + policy.version + ' ===\n' +
    Object.values(policy.rules).map(value => '- ' + value).join('\n') +
    '\nThese client-specific relevance rules refine older generic service guidance; they never override consent, safeguarding, factual truth or tenant isolation.\n';
}
function policyViolation(reply, {message = '', config = {}, protectedContext = false} = {}) {
  if (!applies(config) || protectedContext) return null;
  const text = String(reply || '').trim();
  if (!text) return 'The customer needs a nonempty relevant answer.';
  if (requestsInformation(message)) {
    // Deliberately narrow: catches stage-only deflections, not arbitrary semantic errors.
    const stageDemand = /before we (?:move|continue|go)|did you (?:also )?(?:click|complete)|complete (?:that step|identity verification).*first|have you traded before/i.test(text);
    const explanation = /\b(?:means|involves|includes|provides|covers|lets you|virtual (?:money|funds))\b|\bis (?:a|the|where)\b/i.test(text);
    if (stageDemand && !explanation) return 'Answer the current information request first; a verification/qualification demand alone does not answer it.';
  }
  return null;
}
function informationFallback(config = {}, message = '') {
  const facts = String(config.businessFacts || '');
  if (/\bdemo\b/i.test(message) && /demo account/i.test(facts)) {
    return 'A demo account lets you practise using virtual money rather than placing real-money trades. BURMONTE also lists a free demo-account setup guide.';
  }
  const row = facts.split('\n').find(line => /^- STARTER:/i.test(line));
  const includes = row?.match(/Includes:\s*(.*?)\.\s*Best for:/i)?.[1];
  if (includes) return 'BURMONTE’s Blueprint Academy is a paid trading-education programme. It includes ' + includes.charAt(0).toLowerCase() + includes.slice(1) + '. What would you like me to explain further?';
  return 'I do not have the approved details needed to explain that accurately. The business team needs to confirm them; you do not need to register or pay first.';
}
function finalizeReply(reply, context = {}) {
  if (!applies(context.config)) return String(reply || '');
  let text = String(reply || '').trim();
  const lastUser = [...(context.history || [])].reverse().find(h => h.role === 'user');
  const previousQuestion = lastUser?.text || lastUser?.parts?.map(p => p.text || '').join(' ') || '';
  const shortFollowup = String(context.message || '').length <= 90 && requestsInformation(context.message) && !/\b(?:academy|blueprint|demo|registration|prices?|payment|deriv)\b/i.test(context.message);
  const riskRelevant = asksAboutRisk(context.message) || (shortFollowup && asksAboutRisk(previousQuestion));
  if (!context.protectedContext && !riskRelevant) {
    // Remove only this observed standalone boilerplate, never all risk-related content.
    text = text.replace(/(^|[.!?]\s+|\n\s*)(?:Neither trading nor training guarantees earnings|Neither trading nor training guarantee(?:s)? (?:earnings|profits|returns))[.!]?(?=\s|$)/gi, '$1').trim();
  }
  if (policyViolation(text, context)) return informationFallback(context.config, context.message);
  return text;
}
module.exports = { requestsInformation, asksAboutRisk, policyInstructions, policyViolation, informationFallback, finalizeReply };
