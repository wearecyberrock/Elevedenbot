// Ours: the worker that runs OmniRoute's own code for the routing card (webui/api/omniroute/__init__.py starts it).
//
// It stays running between requests, as OmniRoute's gateway expects: the routing engine keeps its cooldown breaker
// and latency samples in memory and resets them on restart (open-sse/services/routingStrategies.ts). It reads one
// JSON message per line on stdin and writes one per line on stdout:
//   {id, op: "route", providers, strategy, body, pin?, compress?}  -> OmniRoute's handleSelfHostedCompletions
//   {id, op: "compress", body, intensity?, language?}               -> OmniRoute's cavemanCompress
//   {id, op: "prices"}                                              -> OmniRoute's price table (getDefaultPricing)
//   {id, op: "ping"}
// While a route runs, a provider whose address is ASSIMILIS_BASE is the server's own model: the worker writes
// {id, need: "model", call, body} and waits for {id, call, status, json} on stdin. Every other provider is fetched for
// real, at the address the owner gave (the Python side has checked it), with a time limit and a size limit.
// Keys arrive in the route message and live only in memory; nothing here writes them anywhere.
import { createHash } from 'node:crypto';
import { createInterface } from 'node:readline';
import * as yaml from './vendor/js-yaml/index.mjs';
import { handleSelfHostedCompletions, ROUTE_DECISION_HEADER } from './engine/open-sse/services/selfHostedEntry.mjs';
import { cavemanCompress } from './engine/open-sse/services/compression/caveman.mjs';
import { getDefaultPricing } from './engine/src/shared/constants/pricing.mjs';

const ASSIMILIS_BASE = 'http://assimilis.model/v1';
const FETCH_TIMEOUT_MS = 90_000;
const MAX_ANSWER_BYTES = 4 * 1024 * 1024;
const realFetch = globalThis.fetch;
const out = (msg) => process.stdout.write(JSON.stringify(msg) + '\n');
const waiting = new Map();   // "<id>:<call>" -> resolve
let current = null;          // the route being answered: {id, providers, attempts, calls}

const trim = (url) => String(url).replace(/\/+$/, '');

/** The provider a fetch is for, by the address it starts with (the longest match wins). */
function providerFor(url) {
  let best = null;
  for (const p of current ? current.providers : []) {
    const base = trim(p.baseUrl);
    if ((url === base || url.startsWith(base + '/')) && (!best || base.length > trim(best.baseUrl).length)) best = p;
  }
  return best;
}

async function capped(res) {
  const reader = res.body ? res.body.getReader() : null;
  if (!reader) return new Uint8Array();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_ANSWER_BYTES) { await reader.cancel().catch(() => {}); throw new Error('the answer was larger than 4 MB'); }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.byteLength; }
  return all;
}

/** OmniRoute's adapters call fetch(url, init); this answers it, and notes each attempt for the card. */
globalThis.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input.url;
  const provider = providerFor(url);
  const started = Date.now();
  const note = (status, error) => current && current.attempts.push({ provider: provider ? provider.id : '?', status, ms: Date.now() - started, ...(error ? { error } : {}) });
  if (!provider) { note(0, 'no provider has this address'); throw new Error('no provider has this address'); }
  if (trim(provider.baseUrl) === ASSIMILIS_BASE) {
    const call = ++current.calls;
    const reply = await new Promise((resolve) => {
      waiting.set(`${current.id}:${call}`, resolve);
      out({ id: current.id, need: 'model', call, body: JSON.parse(String(init.body || '{}')) });
    });
    note(reply.status);
    return new Response(JSON.stringify(reply.json ?? {}), { status: reply.status || 502, headers: { 'Content-Type': 'application/json' } });
  }
  if (!/^https?:\/\//i.test(url)) { note(0, 'not a web address'); throw new Error('not a web address'); }
  try {
    const res = await realFetch(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    const bytes = await capped(res);
    note(res.status);
    const headers = new Headers();
    for (const k of ['content-type', 'retry-after']) if (res.headers.get(k)) headers.set(k, res.headers.get(k));
    return new Response(bytes, { status: res.status, headers });
  } catch (e) {
    const msg = e && e.name === 'TimeoutError' ? 'no answer within 90 seconds' : String((e && e.message) || e).slice(0, 200);
    note(0, msg);
    throw new Error(msg);
  }
};

/** The YAML document OmniRoute's gateway reads. Its first line names the content, because the gateway re-reads its
 *  settings only when their length or first 64 characters change. */
function configYaml(providers, strategy) {
  const doc = yaml.dump({ providers, ...(strategy && Object.keys(strategy).length ? { strategy } : {}) });
  return `# assimilis ${createHash('sha256').update(doc).digest('hex').slice(0, 24)}\n${doc}`;
}

async function route(msg) {
  const providers = (msg.providers || []).map((p) => ({
    id: p.id, kind: p.kind, baseUrl: p.baseUrl, model: p.model,
    ...(p.apiKey ? { apiKey: p.apiKey } : {}),
    ...(typeof p.costPer1MInput === 'number' ? { costPer1MInput: p.costPer1MInput } : {}),
  }));
  let body = { ...(msg.body || {}), stream: false };
  let compression = null;
  if (msg.compress && msg.compress.enabled) {
    const r = cavemanCompress(body, { enabled: true, intensity: msg.compress.intensity || 'lite', compressRoles: ['user', 'system'] });
    if (r.compressed) body = r.body;
    compression = { compressed: !!r.compressed, stats: r.stats };
  }
  current = { id: msg.id, providers, attempts: [], calls: 0 };
  try {
    const headers = msg.pin ? { 'x-omniroute-provider': String(msg.pin) } : {};
    const request = new Request('http://assimilis.local/v1/chat/completions', { method: 'POST', headers });
    const res = await handleSelfHostedCompletions(request, body, { providers: configYaml(providers, msg.strategy) });
    const text = res ? await res.text() : '';
    let json = null;
    try { json = JSON.parse(text); } catch { json = { error: { message: text.slice(0, 300) || 'no answer' } }; }
    return { ok: true, status: res ? res.status : 500, body: json, decision: res ? res.headers.get(ROUTE_DECISION_HEADER) || '' : '',
      attempts: current.attempts, compression };
  } finally {
    current = null;
  }
}

async function answer(msg) {
  if (msg.op === 'ping') return { ok: true, node: process.versions.node };
  if (msg.op === 'route') return route(msg);
  if (msg.op === 'compress') {
    const r = cavemanCompress(msg.body || {}, { enabled: true, intensity: msg.intensity || 'lite', compressRoles: ['user', 'system', 'assistant'],
      ...(msg.language ? { language: msg.language, autoDetectLanguage: false } : {}) });
    return { ok: true, compressed: !!r.compressed, body: r.body, stats: r.stats };
  }
  if (msg.op === 'prices') return { ok: true, pricing: getDefaultPricing() };
  return { ok: false, error: `unknown op ${msg.op}` };
}

const lines = createInterface({ input: process.stdin });
let queue = Promise.resolve();
lines.on('line', (line) => {
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  if (msg.call !== undefined && !msg.op) {           // a reply to need: "model"
    const key = `${msg.id}:${msg.call}`;
    const resolve = waiting.get(key);
    if (resolve) { waiting.delete(key); resolve(msg); }
    return;
  }
  queue = queue.then(async () => {
    try { out({ id: msg.id, ...(await answer(msg)) }); }
    catch (e) { out({ id: msg.id, ok: false, error: String((e && e.message) || e).slice(0, 300) }); }
  });
});
lines.on('close', () => process.exit(0));
