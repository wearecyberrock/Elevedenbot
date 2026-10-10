// AI credit / cost tracker.
// Hooks the OpenAI and Gemini SDKs once, so EVERY call (replies, scoring,
// commands, media, evolution) is counted without touching each call site.
// Prices are USD per 1M tokens (Whisper: per minute). Edit usage_prices.json to change them.
const fs = require('fs');
const path = require('path');

const USAGE_FILE = path.join(__dirname, 'usage.json');
const PRICES_FILE = path.join(__dirname, 'usage_prices.json');

const DEFAULT_PRICES = {
  _note: 'USD per 1M tokens. Longest matching model prefix wins. Check current prices at openai.com/api/pricing and ai.google.dev/pricing.',
  openai: {
    'gpt-4o-mini': { in: 0.15, out: 0.60 },
    'gpt-4o': { in: 2.50, out: 10.00 },
    'gpt-4.1-nano': { in: 0.10, out: 0.40 },
    'gpt-4.1-mini': { in: 0.40, out: 1.60 },
    'gpt-4.1': { in: 2.00, out: 8.00 },
    'gpt-5-nano': { in: 0.05, out: 0.40 },
    'gpt-5-mini': { in: 0.25, out: 2.00 },
    'gpt-5': { in: 1.25, out: 10.00 },
    'whisper-1': { perMinute: 0.006 },
    'gpt-4o-mini-transcribe': { perMinute: 0.003 },
    'gpt-4o-transcribe': { perMinute: 0.006 },
    'tts-1': { in: 0, out: 0 },
    '_default': { in: 0.40, out: 1.60 }
  },
  gemini: {
    'gemini-2.0-flash-lite': { in: 0.075, out: 0.30 },
    'gemini-2.0-flash': { in: 0.10, out: 0.40 },
    'gemini-2.5-flash-lite': { in: 0.10, out: 0.40 },
    'gemini-2.5-flash': { in: 0.30, out: 2.50 },
    'gemini-2.5-pro': { in: 1.25, out: 10.00 },
    '_lite': { in: 0.10, out: 0.40 },
    '_flash': { in: 0.30, out: 2.50 },
    '_pro': { in: 1.25, out: 10.00 },
    '_default': { in: 0.30, out: 2.50 }
  },
  geminiFreeTier: true,
  balances: { openai: null, gemini: null }
};

let prices = loadPrices();
let data = loadUsage();
let listener = null;
let emitTimer = null;

function loadPrices() {
  try {
    if (fs.existsSync(PRICES_FILE)) {
      const p = JSON.parse(fs.readFileSync(PRICES_FILE, 'utf8'));
      return { ...DEFAULT_PRICES, ...p, openai: { ...DEFAULT_PRICES.openai, ...(p.openai || {}) }, gemini: { ...DEFAULT_PRICES.gemini, ...(p.gemini || {}) }, balances: { ...DEFAULT_PRICES.balances, ...(p.balances || {}) } };
    }
  } catch (e) { console.error('usage_prices.json unreadable, using defaults:', e.message); }
  fs.writeFileSync(PRICES_FILE, JSON.stringify(DEFAULT_PRICES, null, 2));
  return JSON.parse(JSON.stringify(DEFAULT_PRICES));
}
function savePrices() { fs.writeFileSync(PRICES_FILE, JSON.stringify(prices, null, 2)); }

function loadUsage() {
  try { if (fs.existsSync(USAGE_FILE)) return JSON.parse(fs.readFileSync(USAGE_FILE, 'utf8')); } catch (e) {}
  return { days: {}, since: new Date().toISOString() };
}
let saveTimer = null;
function saveUsage() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    // keep 90 days
    const keys = Object.keys(data.days).sort();
    while (keys.length > 90) delete data.days[keys.shift()];
    try { fs.writeFileSync(USAGE_FILE, JSON.stringify(data, null, 2)); } catch (e) {}
  }, 1500);
}

function today() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function mask(key) { return key ? '…' + String(key).slice(-4) : 'unknown'; }
function cleanModel(m) { return String(m || 'unknown').replace(/^models\//, ''); }

function priceFor(provider, model) {
  const table = prices[provider] || {};
  const m = cleanModel(model).toLowerCase();
  let best = null;
  for (const k of Object.keys(table)) {
    if (k.startsWith('_')) continue;
    if (m.startsWith(k.toLowerCase()) && (!best || k.length > best.length)) best = k;
  }
  if (best) return { ...table[best], matched: best, estimated: false };
  if (provider === 'gemini') {
    const tier = m.includes('lite') ? '_lite' : m.includes('pro') ? '_pro' : m.includes('flash') ? '_flash' : '_default';
    return { ...table[tier], matched: tier, estimated: true };
  }
  return { ...(table._default || { in: 0, out: 0 }), matched: '_default', estimated: true };
}

function record({ provider, model, key, input = 0, output = 0, seconds = 0, feature = '' }) {
  model = cleanModel(model);
  const p = priceFor(provider, model);
  const cost = p.perMinute ? (seconds / 60) * p.perMinute : (input * (p.in || 0) + output * (p.out || 0)) / 1e6;
  const day = data.days[today()] || (data.days[today()] = {});
  const id = provider + '|' + model + '|' + mask(key);
  const row = day[id] || (day[id] = { provider, model, key: mask(key), calls: 0, input: 0, output: 0, seconds: 0, cost: 0, estimated: p.estimated });
  row.calls++; row.input += input; row.output += output; row.seconds += seconds; row.cost += cost;
  saveUsage();
  if (listener) { clearTimeout(emitTimer); emitTimer = setTimeout(() => listener(summary()), 1000); }
}

function sumDays(n) {
  const out = {};
  const keys = Object.keys(data.days).sort().slice(-n);
  for (const k of keys) for (const [id, r] of Object.entries(data.days[k])) {
    const o = out[id] || (out[id] = { provider: r.provider, model: r.model, key: r.key, calls: 0, input: 0, output: 0, seconds: 0, cost: 0, estimated: r.estimated });
    o.calls += r.calls; o.input += r.input; o.output += r.output; o.seconds += r.seconds; o.cost += r.cost;
  }
  return Object.values(out).sort((a, b) => b.cost - a.cost);
}
function totals(rows) {
  const t = { openai: 0, gemini: 0, calls: 0, input: 0, output: 0 };
  for (const r of rows) { t[r.provider] = (t[r.provider] || 0) + r.cost; t.calls += r.calls; t.input += r.input; t.output += r.output; }
  return t;
}
function spentSince(provider, iso) {
  const from = String(iso || '').slice(0, 10);
  let s = 0;
  for (const [day, rows] of Object.entries(data.days)) {
    if (day < from) continue;
    for (const r of Object.values(rows)) if (r.provider === provider) s += r.cost;
  }
  return s;
}
function summary() {
  const todayRows = data.days[today()] ? sumDays(1) : [];
  const week = sumDays(7), month = sumDays(30);
  const balances = {};
  for (const prov of ['openai', 'gemini']) {
    const b = prices.balances[prov];
    if (b && typeof b.amount === 'number') {
      const spent = spentSince(prov, b.since);
      balances[prov] = { start: b.amount, since: b.since, spent, left: b.amount - spent, source: 'manual_start_minus_estimated_usage', verifiedProviderBalance: false };
    }
  }
  const t = totals(todayRows);
  const days = Object.keys(data.days).sort().slice(-14).map(d => ({ day: d, ...totals(Object.values(data.days[d])) }));
  return { costIsEstimate: true, balanceIsProviderVerified: false, today: { rows: todayRows, totals: t }, week: { rows: week, totals: totals(week) }, month: { rows: month, totals: totals(month) }, days, balances, geminiFreeTier: !!prices.geminiFreeTier, since: data.since };
}

function setBalance(provider, amount) {
  if (!['openai', 'gemini'].includes(provider)) return;
  const n = Number(amount);
  prices.balances[provider] = (amount === null || amount === '' || isNaN(n)) ? null : { amount: n, since: new Date().toISOString() };
  savePrices();
  if (listener) listener(summary());
}
function onChange(fn) { listener = fn; }

/* ---------------- SDK hooks ---------------- */
let geminiHooked = false;
function instrumentGemini() {
  if (geminiHooked) return;
  try {
    const { GenerativeModel } = require('@google/generative-ai');
    const orig = GenerativeModel.prototype.generateContent;
    GenerativeModel.prototype.generateContent = async function (...args) {
      const res = await orig.apply(this, args);
      try {
        const u = res.response && res.response.usageMetadata;
        if (u) record({ provider: 'gemini', model: this.model, key: this.apiKey, input: u.promptTokenCount || 0, output: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0) });
      } catch (e) {}
      return res;
    };
    geminiHooked = true;
  } catch (e) { console.error('Gemini usage hook failed:', e.message); }
}

let openaiHooked = false;
function wrapProto(obj, method, after) {
  if (!obj) return;
  const proto = Object.getPrototypeOf(obj);
  if (!proto || typeof proto[method] !== 'function' || proto[method].__usageHooked) return;
  const orig = proto[method];
  const wrapped = function (params, ...rest) {
    const p = orig.call(this, params, ...rest);
    // keep the SDK's APIPromise intact; just observe the result
    Promise.resolve(p).then(r => { try { after.call(this, params, r); } catch (e) {} }).catch(() => {});
    return p;
  };
  wrapped.__usageHooked = true;
  proto[method] = wrapped;
}
function keyOf(self) { return (self && self._client && self._client.apiKey) || ''; }
function instrumentOpenAI(client) {
  if (!client || openaiHooked) return;
  try {
    wrapProto(client.chat && client.chat.completions, 'create', function (params, r) {
      if (!r || !r.usage || params.stream) return;
      record({ provider: 'openai', model: r.model || params.model, key: keyOf(this), input: r.usage.prompt_tokens || 0, output: r.usage.completion_tokens || 0 });
    });
    wrapProto(client.responses, 'create', function (params, r) {
      if (!r || !r.usage || params.stream) return;
      record({ provider: 'openai', model: r.model || params.model, key: keyOf(this), input: r.usage.input_tokens || 0, output: r.usage.output_tokens || 0 });
    });
    wrapProto(client.audio && client.audio.transcriptions, 'create', function (params, r) {
      // Whisper bills per minute. Use reported seconds if present, else estimate from file size (~2 KB/s for WhatsApp voice notes).
      let secs = (r && r.usage && r.usage.seconds) || (r && r.duration) || 0;
      if (!secs && params.file && params.file.size) secs = params.file.size / 2000;
      record({ provider: 'openai', model: params.model || 'whisper-1', key: keyOf(this), seconds: secs });
    });
    openaiHooked = true;
  } catch (e) { console.error('OpenAI usage hook failed:', e.message); }
}

module.exports = { instrumentGemini, instrumentOpenAI, record, summary, setBalance, onChange, priceFor };
