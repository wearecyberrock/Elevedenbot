// Assimilis Desktop's own brain: when there is no Assimilis server (or it cannot be reached), the desktop talks to a
// model directly, so the laptop still answers, explains, and works the computer like an agent.
// Claude goes through the official Anthropic SDK; everything else through the common OpenAI-style HTTP API (OpenAI,
// OpenRouter, Groq, Gemini, Grok, Kimi, and local models in Ollama or LM Studio). Keys stay in the main process and go only to the
// provider the owner chose.

const PROVIDERS = Object.freeze({
  anthropic: { label: 'Claude (Anthropic)', kind: 'anthropic', base: 'https://api.anthropic.com', model: 'claude-opus-5-5', key: true },
  openai: { label: 'OpenAI', kind: 'openai', base: 'https://api.openai.com/v1', model: 'gpt-4.1', key: true, ears: 'whisper-1', voice: true },
  openrouter: { label: 'OpenRouter (many models)', kind: 'openai', base: 'https://openrouter.ai/api/v1', model: 'openrouter/auto', key: true },
  groq: { label: 'Groq', kind: 'openai', base: 'https://api.groq.com/openai/v1', model: 'meta-llama/llama-4-scout-17b-16e-instruct', key: true, ears: 'whisper-large-v3-turbo' },
  // Each of these three has an OpenAI-compatible endpoint of its own. The model is a starting point the owner can change.
  gemini: { label: 'Gemini (Google)', kind: 'openai', base: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.5-flash', key: true },
  xai: { label: 'Grok (xAI)', kind: 'openai', base: 'https://api.x.ai/v1', model: 'grok-4', key: true },
  moonshot: { label: 'Kimi (Moonshot)', kind: 'openai', base: 'https://api.moonshot.ai/v1', model: 'kimi-k2-0905-preview', key: true },
  ollama: { label: 'Ollama (on this computer)', kind: 'openai', base: 'http://localhost:11434/v1', model: 'qwen2.5vl:7b', key: false },
  lmstudio: { label: 'LM Studio (on this computer)', kind: 'openai', base: 'http://localhost:1234/v1', model: '', key: false },
  custom: { label: 'Other (OpenAI-compatible)', kind: 'openai', base: '', model: '', key: false }
});

// The voice personas: the server's neural voice names, and the closest voice a model API offers.
const PERSONAS = Object.freeze({
  'jarvis-uk': { label: 'Assimilis UK (calm British male)', neural: 'en-GB-RyanNeural', rate: '-6%', pitch: '-3Hz', pc: { lang: 'en-GB', names: /ryan|george|thomas|daniel|arthur|oliver/i }, openai: 'fable', eleven: 'JBFqnCBsd6RMkjVDRZzb', style: 'Speak like a calm, crisp, warm British AI butler. Unhurried, precise, a little dry wit.' },
  'jarvis-us': { label: 'Assimilis US (confident American male)', neural: 'en-US-ChristopherNeural', rate: '-3%', pitch: '-2Hz', pc: { lang: 'en-US', names: /christopher|guy|mark|david|alex|aaron/i }, openai: 'onyx', eleven: 'pNInz6obpgDQGcFmaJgB', style: 'Speak like a confident, natural American AI assistant. Clear and friendly.' },
  neutral: { label: 'Studio (neutral male)', neural: 'en-US-GuyNeural', pc: { lang: 'en-US', names: /guy|mark|david|alex/i }, openai: 'ash', eleven: 'TxGEqnHWrfWFTfGW9XjX', style: 'Speak clearly and naturally, like a studio narrator.' },
  ava: { label: 'Ava (warm American female)', neural: 'en-US-AvaNeural', pc: { lang: 'en-US', names: /ava|aria|jenny|zira|samantha/i }, openai: 'nova', eleven: 'EXAVITQu4vr4xnSDxMaL', style: 'Speak warmly and naturally.' },
  sonia: { label: 'Sonia (British female)', neural: 'en-GB-SoniaNeural', pc: { lang: 'en-GB', names: /sonia|libby|hazel|susan|kate|serena/i }, openai: 'shimmer', eleven: 'XB0fDUnXU5powFXDhCwa', style: 'Speak like a bright, clear British assistant.' }
});
const personaOf = (name) => PERSONAS[name] || PERSONAS['jarvis-uk'];

function cleanLocal(obj) {
  const o = obj && typeof obj === 'object' ? obj : {};
  const provider = PROVIDERS[o.provider] ? o.provider : 'anthropic';
  const p = PROVIDERS[provider];
  return {
    provider,
    baseUrl: cleanBase(o.baseUrl) || p.base,
    model: typeof o.model === 'string' && /^[\w./:@-]{1,120}$/.test(o.model.trim()) ? o.model.trim() : p.model
  };
}
// https anywhere; plain http only on this computer (local models).
function cleanBase(raw) {
  let u;
  try { u = new URL(String(raw || '').trim()); } catch (_) { return ''; }
  if (u.username || u.password || u.search || u.hash) return '';
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) return '';
  return (u.origin + u.pathname).replace(/\/+$/, '');
}
const needsKey = (local) => !!PROVIDERS[cleanLocal(local).provider].key;

const SYSTEM = [
  'You are Assimilis, a personal AI that lives on the owner\'s computer: a little tentacled character beside their cursor.',
  'Your manner is like a capable, calm assistant: warm, brief, precise, a touch of dry wit, never servile.',
  'You can see their screen when an image is attached, explain things with visual cards on the screen, and use the',
  'computer for them (mouse and keyboard) when they ask. Follow the <desktop_hint> instructions in their message exactly.',
  'Keep spoken answers short and in plain words. Never invent facts; say when you are unsure.'
].join(' ');
const systemNow = (now, memory) => SYSTEM + ' It is ' + new Date(now || Date.now()).toString().replace(/ GMT.*$/, '') + ' on the owner\'s computer.'
  + (memory && memory.length ? ' What you remember about the owner (use it naturally, never recite it): ' + memory.map((m) => '- ' + m.text).join(' ') : '');

// A short chat memory for follow-up questions (words only; screenshots are sent for the current turn only).
function createHistory(max = 12) {
  let turns = [];
  return {
    add(role, text) { const t = String(text || '').slice(0, 6000); if (t) { turns.push({ role, text: t }); turns = turns.slice(-max); } },
    list() { return turns.slice(); },
    clear() { turns = []; }
  };
}

function dataUrlParts(url) {
  const m = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(String(url || ''));
  return m ? { media: m[1], data: m[2] } : null;
}

// OpenAI-style chat request.
function openaiRequest(local, key, past, text, image, now, memory, stream) {
  const cfg = cleanLocal(local);
  const messages = [{ role: 'system', content: systemNow(now, memory) }].concat(past.map((t) => ({ role: t.role, content: t.text })));
  const img = dataUrlParts(image);
  messages.push({ role: 'user', content: img ? [{ type: 'text', text }, { type: 'image_url', image_url: { url: image } }] : text });
  const headers = { 'content-type': 'application/json' };
  if (key) headers.authorization = 'Bearer ' + key;
  if (cfg.provider === 'openrouter') { headers['x-title'] = 'Assimilis Desktop'; }
  return { url: cfg.baseUrl + '/chat/completions', init: { method: 'POST', headers, body: JSON.stringify(Object.assign({ model: cfg.model || undefined, messages, max_tokens: 4000 }, stream ? { stream: true } : {},
    stream && ['openai', 'openrouter', 'groq'].includes(cfg.provider) ? { stream_options: { include_usage: true } } : {})) } };
}
// A streamed OpenAI-style answer: "data: {...}" lines; returns the text pieces in this chunk and keeps the rest.
function sseTake(buffer) {
  const lines = buffer.split('\n');
  const rest = lines.pop();
  const pieces = [];
  let usage = null;
  for (const line of lines) {
    const m = line.match(/^data:\s*(.*)$/);
    if (!m || m[1] === '[DONE]') continue;
    try {
      const j = JSON.parse(m[1]);
      const d = j.choices && j.choices[0] && j.choices[0].delta;
      if (d && typeof d.content === 'string') pieces.push(d.content);
      if (j.usage) usage = { in: j.usage.prompt_tokens || 0, out: j.usage.completion_tokens || 0 };
    } catch (_) {}
  }
  return { pieces, rest, usage };
}
// What can be shown or said while an answer streams in: the words before any block, and its finished sentences.
function streamVisible(text) { return String(text || '').split(/<desktop_|<desktop_tool/)[0].replace(/[#*_`>]/g, ''); }
function finishedSentences(text, from) {
  const t = streamVisible(text);
  const re = /[^.!?\n]+[.!?]+(\s|$)|[^\n]+\n/g;
  re.lastIndex = from || 0;
  const out = []; let m, end = from || 0;
  while ((m = re.exec(t))) { if (m.index !== end && t.slice(end, m.index).trim()) break; out.push(m[0].trim()); end = re.lastIndex; }
  return { sentences: out.filter(Boolean), end };
}

function openaiText(json) {
  const c = json && json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content;
  if (Array.isArray(c)) return c.map((p) => (p && p.text) || '').join('');
  if (typeof c === 'string') return c;
  throw new Error((json && json.error && (json.error.message || json.error)) || 'The model gave no answer.');
}

// Claude request (Anthropic SDK): adaptive thinking is on by default on the current models; refusals fall back
// to another model on the server side.
function anthropicParams(local, past, text, image, now, memory) {
  const cfg = cleanLocal(local);
  const img = dataUrlParts(image);
  const content = [];
  if (img) content.push({ type: 'image', source: { type: 'base64', media_type: img.media, data: img.data } });
  content.push({ type: 'text', text });
  const messages = past.map((t) => ({ role: t.role, content: t.text })).concat([{ role: 'user', content }]);
  return {
    model: cfg.model, max_tokens: 16000, system: systemNow(now, memory), messages,
    output_config: { effort: 'medium' },
    betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default'
  };
}
function anthropicText(msg) {
  if (!msg) throw new Error('The model gave no answer.');
  if (msg.stop_reason === 'refusal') return 'I can\'t help with that one.';
  return (msg.content || []).filter((b) => b && b.type === 'text').map((b) => b.text).join('');
}

// Speech to text through a model API (OpenAI or Groq; same request shape).
function earsFor(local, keys) {
  const cfg = cleanLocal(local);
  if (PROVIDERS[cfg.provider].ears && keys.main) return { base: cfg.baseUrl, key: keys.main, model: PROVIDERS[cfg.provider].ears };
  if (keys.openai) return { base: PROVIDERS.openai.base, key: keys.openai, model: 'whisper-1' };
  return null;
}
// The owner's premium voice (chosen by adding its key): Fish Audio (paste a voice id from
// fish.audio) or ElevenLabs. These win over the server's free voice.
const FISH_ID = /^[a-f0-9]{32}$/;
function premiumVoice(keys, persona, text, fishVoice) {
  const p = personaOf(persona);
  const say = String(text || '').slice(0, 3000);
  if (keys.fish && FISH_ID.test(String(fishVoice || ''))) {
    return { url: 'https://api.fish.audio/v1/tts', init: { method: 'POST', headers: { authorization: 'Bearer ' + keys.fish, 'content-type': 'application/json', model: 's1' }, body: JSON.stringify({ text: say, reference_id: fishVoice, format: 'mp3' }) } };
  }
  if (keys.elevenlabs) {
    return { url: 'https://api.elevenlabs.io/v1/text-to-speech/' + p.eleven, init: { method: 'POST', headers: { 'xi-api-key': keys.elevenlabs, 'content-type': 'application/json', accept: 'audio/mpeg' }, body: JSON.stringify({ text: say, model_id: 'eleven_multilingual_v2' }) } };
  }
  return null;
}
// Text to speech through a model API: the premium voice first, else OpenAI.
function voiceFor(local, keys, persona, text, fishVoice) {
  const p = personaOf(persona);
  const say = String(text || '').slice(0, 3000);
  const premium = premiumVoice(keys, persona, text, fishVoice);
  if (premium) return premium;
  if (keys.elevenlabs) {
    return { url: 'https://api.elevenlabs.io/v1/text-to-speech/' + p.eleven, init: { method: 'POST', headers: { 'xi-api-key': keys.elevenlabs, 'content-type': 'application/json', accept: 'audio/mpeg' }, body: JSON.stringify({ text: say, model_id: 'eleven_multilingual_v2' }) } };
  }
  const key = keys.openai || (cleanLocal(local).provider === 'openai' ? keys.main : '');
  if (key) {
    return { url: PROVIDERS.openai.base + '/audio/speech', init: { method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: JSON.stringify({ model: 'gpt-4o-mini-tts', voice: p.openai, input: say, instructions: p.style, response_format: 'mp3' }) } };
  }
  return null;
}

// Memory on this computer: short facts the owner shares ("remember I train at 6"), kept in a small file.
function cleanMemory(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).map((m) => ({ text: String((m && m.text) || '').replace(/\s+/g, ' ').trim().slice(0, 200), at: Number(m && m.at) || 0 }))
    .filter((m) => m.text && !seen.has(m.text.toLowerCase()) && seen.add(m.text.toLowerCase())).slice(-60);
}

module.exports = {
  FISH_ID, premiumVoice, cleanMemory,
  PROVIDERS, PERSONAS, personaOf, cleanLocal, cleanBase, needsKey, SYSTEM, systemNow, createHistory, dataUrlParts,
  openaiRequest, openaiText, sseTake, streamVisible, finishedSentences, anthropicParams, anthropicText, earsFor, voiceFor
};
