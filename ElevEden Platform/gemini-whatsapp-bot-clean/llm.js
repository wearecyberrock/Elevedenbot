// Shared AI helper. Two providers, either order:
//   prefer: 'openai' (default for scoring/learning)  -> OpenAI first, Gemini backup
//   prefer: 'gemini' (admin commands, media)         -> Gemini first, OpenAI backup
const { GoogleGenerativeAI } = require('@google/generative-ai');

const OPENAI_MODEL = process.env.SCORING_MODEL || 'gpt-4o-mini';
const OPENAI_VISION_MODEL = process.env.VISION_MODEL || 'gpt-4o-mini';
const OPENAI_TRANSCRIBE_MODEL = process.env.TRANSCRIBE_MODEL || 'gpt-4o-mini-transcribe';
const GEMINI_MODELS = [...new Set([process.env.GEMINI_MODEL || 'gemini-3.8-flash', 'gemini-flash-latest'])];

let platform = null;
function setPlatform(runtime) { platform=runtime; }
async function platformCompletion(botId,input,options){try{const result=await platform.complete(botId,input,options);const name=platform.registry.providers.get(result.provider)?.adapter;if(!result.cacheHit&&Object.hasOwn(stats,name))stats[name]++;return result;}catch(error){stats.failures++;stats.lastError=error.message;throw error;}}
let openaiClient = null;
let geminiKeys = [];
const stats = { openai: 0, gemini: 0, fallbacks: 0, failures: 0, lastError: null, lastFallback: null };

const usage = require('./usage');
usage.instrumentGemini();

function autoInitFromEnv() {
  if (process.env.GEMINI_API_KEY && (!geminiKeys || !geminiKeys.length)) {
    geminiKeys = [process.env.GEMINI_API_KEY.trim()];
  }
  if (process.env.OPENAI_API_KEY && !openaiClient) {
    try {
      const { OpenAI } = require('openai');
      openaiClient = new OpenAI({ apiKey: process.env.OPENAI_API_KEY.trim() });
    } catch {}
  }
}
autoInitFromEnv();

function configure({ openai, gemini } = {}) {
  if (openai !== undefined) { openaiClient = openai; usage.instrumentOpenAI(openai); }
  if (gemini !== undefined) geminiKeys = gemini || [];
  autoInitFromEnv();
}
function hasOpenAI() { autoInitFromEnv(); return !!openaiClient; }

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
async function jsonCompletion(prompt, { temperature = 0, prefer = 'gemini', botId='business:primary' } = {}) {
  if(platform){const result=await platformCompletion(botId,{text:prompt},{json:true,prefer,temperature});return result.data;}
  return runOrdered('json', prefer, {
    openai: () => openaiChat(prompt, { json: true, temperature }),
    gemini: () => geminiGenerate(prompt, { json: true, temperature, maxModels: prefer === 'gemini' ? 2 : GEMINI_MODELS.length })
  });
}

async function textCompletion(prompt, { temperature = 0, prefer = 'gemini', botId='business:primary' } = {}) {
  if(platform)return (await platformCompletion(botId,{text:prompt},{prefer,temperature})).text;
  return runOrdered('text', prefer, {
    openai: () => openaiChat(prompt, { json: false, temperature }),
    gemini: () => geminiGenerate(prompt, { json: false, temperature, maxModels: prefer === 'gemini' ? 2 : GEMINI_MODELS.length })
  });
}

// Image or PDF -> JSON. OpenAI vision first (more reliable than Gemini free tier), Gemini backup.
async function imageJson(prompt, mime, b64, { prefer = 'openai', botId='business:primary' } = {}) {
  if(platform)return (await platformCompletion(botId,{text:prompt,attachments:[{mime,name:mime==='application/pdf'?'document.pdf':'image',base64:b64}]},{capability:'vision',prefer,json:true,cacheTtlMs:0,ephemeralInputs:true})).data;
  const isPdf = mime === 'application/pdf';
  return runOrdered('image', prefer, {
    gemini: () => geminiGenerate([prompt, { inlineData: { mimeType: mime, data: b64 } }], { json: true, temperature: 0, maxModels: 2 }),
    openai: async () => {
      if (!openaiClient) throw new Error('No OpenAI key configured');
      const part = isPdf
        ? { type: 'file', file: { filename: 'receipt.pdf', file_data: `data:application/pdf;base64,${b64}` } }
        : { type: 'image_url', image_url: { url: `data:${mime};base64,${b64}`, detail: 'high' } };
      const r = await openaiClient.chat.completions.create({
        model: OPENAI_VISION_MODEL,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, part] }]
      });
      return parseJson(r.choices[0].message.content);
    }
  });
}

// Image -> Text/Markdown analysis. Gemini first (free & fast), OpenAI backup.
async function imageTextCompletion(prompt, mime = 'image/jpeg', b64, { prefer = 'gemini', botId='business:primary' } = {}) {
  if(platform)return (await platformCompletion(botId,{text:prompt,attachments:[{mime,name:'image',base64:b64}]},{capability:'vision',prefer,cacheTtlMs:0,ephemeralInputs:true})).text;
  return runOrdered('imageText', prefer, {
    gemini: () => geminiGenerate([prompt, { inlineData: { mimeType: mime, data: b64 } }], { json: false, temperature: 0.1, maxModels: 2 }),
    openai: async () => {
      if (!openaiClient) throw new Error('No OpenAI key configured');
      const r = await openaiClient.chat.completions.create({
        model: OPENAI_VISION_MODEL,
        temperature: 0.2,
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: `data:${mime};base64,${b64}`, detail: 'high' } }
          ]
        }]
      });
      return r.choices[0].message.content;
    }
  });
}

// Voice note -> { transcript, model }. OpenAI first: gpt-4o-mini-transcribe (better with accents), whisper-1 backup, then Gemini.
async function audioTranscript(prompt, mime, b64, { prefer = 'openai', vocab = '', durationSeconds, botId='business:primary' } = {}) {
  if(platform){const duration=durationSeconds||await require('./modules/platform/audio').audioDuration(b64,mime);const result=await platformCompletion(botId,{text:prompt+(vocab?'\nContext: '+vocab:''),durationSeconds:duration,attachments:[{mime,name:'voice.'+(mime.split('/')[1]||'ogg'),base64:b64}]},{capability:'transcription',prefer,cacheTtlMs:0,ephemeralInputs:true});return {transcript:result.data?.transcript||result.text,model:result.model};}

  return runOrdered('audio', prefer, {
    gemini: async () => {
      const out = await geminiGenerate([prompt + (vocab ? '\nContext: ' + vocab : ''), { inlineData: { mimeType: mime, data: b64 } }], { json: true, temperature: 0, maxModels: 2 });
      return { ...out, model: 'gemini' };
    },
    openai: async () => {
      if (!openaiClient) throw new Error('No OpenAI key configured');
      const OpenAI = require('openai');
      const toFile = OpenAI.toFile || (OpenAI.default && OpenAI.default.toFile);
      const ext = (mime.split('/')[1] || 'ogg').replace('mpeg', 'mp3').replace(/;.*/, '');
      let lastErr;
      for (const model of [...new Set([OPENAI_TRANSCRIBE_MODEL, 'whisper-1'])]) {
        try {
          const file = await toFile(Buffer.from(b64, 'base64'), `voice.${ext}`, { type: mime });
          const r = await openaiClient.audio.transcriptions.create({ model, file, ...(vocab ? { prompt: vocab } : {}) });
          return { transcript: r.text || '', model };
        } catch (e) { lastErr = e; }
      }
      throw lastErr;
    }
  });
}

function getOpenAI() { return openaiClient; }

module.exports = { setPlatform, configure, hasOpenAI, getOpenAI, jsonCompletion, textCompletion, imageJson, imageTextCompletion, audioTranscript, stats, OPENAI_MODEL };
