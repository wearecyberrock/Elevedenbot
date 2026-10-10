// Shared AI helper. Two providers, either order:
//   prefer: 'openai' (default for scoring/learning)  -> OpenAI first, Gemini backup
//   prefer: 'gemini' (admin commands, media)         -> Gemini first, OpenAI backup
const { GoogleGenerativeAI } = require('@google/generative-ai');

const OPENAI_MODEL = process.env.SCORING_MODEL || 'gpt-4o-mini';
const OPENAI_VISION_MODEL = process.env.VISION_MODEL || 'gpt-4o-mini';
const OPENAI_TRANSCRIBE_MODEL = process.env.TRANSCRIBE_MODEL || 'whisper-1';
const GEMINI_MODELS = ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.5-flash', 'gemini-3.1-flash-lite', 'gemini-2.5-flash'];

let openaiClient = null;
let geminiKeys = [];
const stats = { openai: 0, gemini: 0, fallbacks: 0, failures: 0, lastError: null, lastFallback: null };

const usage = require('./usage');
usage.instrumentGemini();

function configure({ openai, gemini } = {}) {
  if (openai !== undefined) { openaiClient = openai; usage.instrumentOpenAI(openai); }
  if (gemini !== undefined) geminiKeys = gemini || [];
}
function hasOpenAI() { return !!openaiClient; }

function parseJson(text) {
  const t = String(text || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  return JSON.parse(t);
}

/* ---------- raw provider calls ---------- */
async function openaiChat(prompt, { json, temperature }) {
  if (!openaiClient) throw new Error('No OpenAI key configured');
  const r = await openaiClient.chat.completions.create({
    model: OPENAI_MODEL,
    temperature,
    ...(json ? { response_format: { type: 'json_object' } } : {}),
    messages: [
      ...(json ? [{ role: 'system', content: 'You are a precise analyst. Reply with valid JSON only.' }] : []),
      { role: 'user', content: prompt }
    ]
  });
  const out = r.choices[0].message.content;
  return json ? parseJson(out) : String(out || '').trim();
}

// parts: array passed to Gemini generateContent (strings and/or inlineData parts)
async function geminiGenerate(parts, { json, temperature, maxModels = GEMINI_MODELS.length }) {
  if (!geminiKeys.length) throw new Error('No Gemini keys configured');
  let lastErr;
  for (const model of GEMINI_MODELS.slice(0, maxModels)) {
    for (const key of geminiKeys) {
      try {
        const m = new GoogleGenerativeAI(key).getGenerativeModel({
          model, generationConfig: { temperature, ...(json ? { responseMimeType: 'application/json' } : {}) }
        });
        const res = await m.generateContent(parts);
        const text = res.response.text();
        return json ? parseJson(text) : String(text || '').trim();
      } catch (e) { lastErr = e; }
    }
  }
  throw lastErr || new Error('Gemini failed');
}

/* ---------- ordered fallback runner ---------- */
async function runOrdered(label, prefer, attempts) {
  const order = prefer === 'gemini' ? ['gemini', 'openai'] : ['openai', 'gemini'];
  const errors = [];
  for (let i = 0; i < order.length; i++) {
    const name = order[i];
    const fn = attempts[name];
    if (!fn) continue;
    try {
      const out = await fn();
      stats[name]++;
      if (i > 0) { stats.fallbacks++; stats.lastFallback = `${label}: ${order[0]} failed, used ${name}`; }
      return out;
    } catch (e) {
      errors.push(`${name}: ${String(e.message).slice(0, 160)}`);
    }
  }
  stats.failures++;
  stats.lastError = `${label} - ` + errors.join(' | ');
  throw new Error(stats.lastError);
}

/* ---------- public API ---------- */
async function jsonCompletion(prompt, { temperature = 0, prefer = 'openai' } = {}) {
  return runOrdered('json', prefer, {
    openai: () => openaiChat(prompt, { json: true, temperature }),
    gemini: () => geminiGenerate(prompt, { json: true, temperature, maxModels: prefer === 'gemini' ? 2 : GEMINI_MODELS.length })
  });
}

async function textCompletion(prompt, { temperature = 0.3, prefer = 'gemini' } = {}) {
  return runOrdered('text', prefer, {
    openai: () => openaiChat(prompt, { json: false, temperature }),
    gemini: () => geminiGenerate(prompt, { json: false, temperature, maxModels: prefer === 'gemini' ? 2 : GEMINI_MODELS.length })
  });
}

// Image -> JSON (receipt extraction). Gemini first, OpenAI vision backup.
async function imageJson(prompt, mime, b64, { prefer = 'gemini' } = {}) {
  return runOrdered('image', prefer, {
    gemini: () => geminiGenerate([prompt, { inlineData: { mimeType: mime, data: b64 } }], { json: true, temperature: 0, maxModels: 2 }),
    openai: async () => {
      if (!openaiClient) throw new Error('No OpenAI key configured');
      const r = await openaiClient.chat.completions.create({
        model: OPENAI_VISION_MODEL,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [{ role: 'user', content: [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: `data:${mime};base64,${b64}` } }
        ] }]
      });
      return parseJson(r.choices[0].message.content);
    }
  });
}

// Voice note -> { transcript }. Gemini first, OpenAI Whisper backup.
async function audioTranscript(prompt, mime, b64, { prefer = 'gemini' } = {}) {
  return runOrdered('audio', prefer, {
    gemini: () => geminiGenerate([prompt, { inlineData: { mimeType: mime, data: b64 } }], { json: true, temperature: 0, maxModels: 2 }),
    openai: async () => {
      if (!openaiClient) throw new Error('No OpenAI key configured');
      const OpenAI = require('openai');
      const toFile = OpenAI.toFile || (OpenAI.default && OpenAI.default.toFile);
      const ext = (mime.split('/')[1] || 'ogg').replace('mpeg', 'mp3').replace(/;.*/, '');
      const file = await toFile(Buffer.from(b64, 'base64'), `voice.${ext}`, { type: mime });
      const r = await openaiClient.audio.transcriptions.create({ model: OPENAI_TRANSCRIBE_MODEL, file });
      return { transcript: r.text || '' };
    }
  });
}

module.exports = { configure, hasOpenAI, jsonCompletion, textCompletion, imageJson, audioTranscript, stats, OPENAI_MODEL };
