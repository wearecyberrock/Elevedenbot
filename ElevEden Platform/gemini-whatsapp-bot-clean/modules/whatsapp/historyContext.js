// Import context from one private chat; never infer payment approval from it.
function messageId(message) { return message.id?._serialized || message.id?.id || ''; }
function contextText(message) {
  let text = String(message.body || '').slice(0, 2000);
  if (/\b(?:my password|password is|my pin|pin is|otp is|verification code is)\b/i.test(text)) return '[Sensitive account details omitted from prior history]';
  text = text.replace(/sk-[A-Za-z0-9_-]{12,}/g, '[API key omitted]');
  if (!text && message.hasMedia) text = '[Earlier media attachment; contents and any payment are unverified]';
  return text;
}
async function fetchPreviousContext(message, { limit = 40, timeoutMs = 8000 } = {}) {
  let timer;
  try {
    const fetched = await Promise.race([
      (async () => { const chat = await message.getChat(); if (chat.isGroup) throw new Error('Private chat context only'); return chat.fetchMessages({ limit }); })(),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('History read timed out')), timeoutMs); })
    ]);
    const incomingId = messageId(message), cutoff = Number(message.timestamp) || Date.now() / 1000;
    const seen = new Set();
    const history = fetched.filter(m => {
      const id = messageId(m);
      if (!id || id === incomingId || seen.has(id) || m.isStatus || m.from === 'status@broadcast' || m.type && !['chat','image','audio','ptt','document','video'].includes(m.type)) return false;
      // A queue burst may already be visible on the phone: do not import future inputs.
      if (!Number.isFinite(Number(m.timestamp)) || Number(m.timestamp) >= cutoff) return false;
      if (m.from !== message.from && m.to !== message.from) return false;
      seen.add(id); return !!contextText(m) && !/^cmd\b/i.test(String(m.body || ''));
    }).map(m => ({ role: m.fromMe ? 'assistant' : 'user', text: contextText(m), at: Number(m.timestamp) * 1000, whatsappId: messageId(m), source: 'whatsapp_import', sender: m.fromMe ? 'business_unknown' : 'customer' }))
      .sort((a,b) => a.at - b.at).slice(-limit);
    return { status: history.length ? 'imported' : 'empty', history, checkedAt: Date.now() };
  } catch { return { status: 'unavailable', history: [], checkedAt: Date.now() }; }
  finally { clearTimeout(timer); }
}
function mergeHistory(local, imported, limit = Infinity) {
  const merged = [...local];
  for (const message of imported) {
    const existing = merged.findIndex(m => m.whatsappId && m.whatsappId === message.whatsappId || !m.whatsappId && m.role === message.role && m.text === message.text && (!m.at || Math.abs(m.at - message.at) < 120000));
    if (existing !== -1) {
      // Phone history can recover timestamps missing from legacy local records.
      const old = merged[existing];
      merged[existing] = { ...message, ...old, at: old.at || message.at, whatsappId: old.whatsappId || message.whatsappId };
      continue;
    }
    merged.push(message);
  }
  return merged.sort((a,b) => (a.at || 0) - (b.at || 0)).slice(-limit);
}
module.exports = { fetchPreviousContext, mergeHistory };
