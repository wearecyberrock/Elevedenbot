const fs = require('fs');
const path = require('path');
const db = require('./database.js');

const EXAMPLES_FILE = path.join(__dirname, 'knowledge', 'examples.md');
const MEMORY_FILE = path.join(__dirname, 'chat_memory.json');
const MAX_EXAMPLES_PROMOTED = 12; // keep the prompt small

function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

// Removes phone numbers, emails, Deriv CR numbers and the client's own name(s).
function anonymize(text, names = []) {
  let t = String(text || '')
    .replace(/\+?\d[\d\s-]{8,}\d/g, '[PHONE]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[EMAIL]')
    .replace(/\bCR\d{4,}\b/gi, '[ACCOUNT]');
  for (const n of names) {
    for (const part of String(n || '').split(/\s+/).filter(p => p.length > 2)) {
      t = t.replace(new RegExp('\\b' + escapeRe(part) + '\\b', 'gi'), '[NAME]');
    }
  }
  return t;
}

// A chat is a "winner" if a person confirmed the payment, or the judge says signed_up with quality >= 4.
function isWinner(row) {
  if (row.veto_flag) return false;
  if (row.blueprint_flag) return true;
  if (process.env.PROMOTE_AI_WINNERS !== 'true') return false; // AI-only winners need opt-in
  return row.outcome === 'signed_up' && Number(row.quality) >= 4.5;
}

// opts.onlyChatId: promote just this chat (used right after a payment is confirmed)
// opts.names: { chatId: 'Client Name' } for anonymizing
async function promoteWinners(opts = {}) {
  await db.ready;
  if (!fs.existsSync(MEMORY_FILE)) return { promoted: [] };
  const userHistories = JSON.parse(fs.readFileSync(MEMORY_FILE, 'utf8'));
  const outcomes = await new Promise((res, rej) => db.getAllOutcomes((e, rows) => (e ? rej(e) : res(rows))));

  let examples = fs.existsSync(EXAMPLES_FILE) ? fs.readFileSync(EXAMPLES_FILE, 'utf8') : '';
  const alreadyPromoted = (examples.match(/### SUCCESSFUL SIGN-UP EXAMPLE/g) || []).length;
  const promoted = [];

  for (const row of outcomes) {
    if (opts.onlyChatId && row.chat_id !== opts.onlyChatId) continue;
    if (!row.chat_id || !isWinner(row)) continue;
    if (alreadyPromoted + promoted.length >= MAX_EXAMPLES_PROMOTED) break;
    const tag = `(ID: ${String(row.chat_id).split('@')[0].slice(-4)}-${String(row.chat_id).length})`;
    if (examples.includes(tag)) continue;

    const transcript = userHistories[row.chat_id];
    if (!transcript || transcript.length < 3) continue;

    const lastBot = transcript.slice().reverse().find(m => m.role === 'model' && m.persona_profile);
    const persona = (lastBot && lastBot.persona_profile) || { budget_tier: 'unknown', experience_level: 'unknown', communication_style: 'unknown' };
    const names = [(opts.names || {})[row.chat_id]].filter(Boolean);

    const chatText = transcript.slice(-30).map(m => {
      const text = ((m.parts && m.parts[0] && m.parts[0].text) || '').replace(/<\/?customer_message>/g, '').slice(0, 600);
      return `${m.role === 'model' ? 'BURMONTE' : 'USER'}: ${anonymize(text, names)}`;
    }).join('\n');

    examples += `
### SUCCESSFUL SIGN-UP EXAMPLE ${tag}
**Persona Tags:** Budget: ${persona.budget_tier} | Experience: ${persona.experience_level} | Style: ${persona.communication_style}
**Why it won:** ${row.blueprint_flag ? 'Payment confirmed by the team' : 'Judge: signed up, quality ' + row.quality + '/5'}
**Transcript:**
${chatText}
---
`;
    promoted.push(row.chat_id);
  }

  if (promoted.length) fs.writeFileSync(EXAMPLES_FILE, examples);
  return { promoted };
}

module.exports = { promoteWinners, anonymize, isWinner };
