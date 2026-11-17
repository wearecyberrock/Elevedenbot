// Runs Open Generative AI's own MuAPI client (engine/muapi.js, copied unchanged) for the studio, one request per process.
// Ours (Assimilis), not part of Open Generative AI.
//
// stdin: one JSON line. stdout: one JSON line.
//   {op: "catalog"}                                      -> {ok, image: [...], video: [...]}
//   {op: "generate", kind, model, prompt, settings, key} -> {ok, url, request_id, endpoint}
//
// The key arrives in the request and goes only into the x-api-key header of calls to MuAPI. This process can reach
// nothing but https://api.muapi.ai: every other address is refused before it is fetched. (A test may name a stand-in
// MuAPI with "base"; the server passes it only when ASSIMILIS_MUAPI_TEST_BASE is set.)
import * as models from './engine/models.js';
import { generateImage, generateVideo } from './engine/muapi.js';
import { getSupplementalModelInputs, createModelParameterValues } from './engine/modelParameters.js';

const MUAPI = 'https://api.muapi.ai';
const MAX_ANSWER = 2 * 1024 * 1024;

function slimInput(schema) {
  const out = { type: schema.type, title: schema.title || '', description: String(schema.description || '').slice(0, 300) };
  for (const k of ['enum', 'default', 'minValue', 'maxValue', 'minimum', 'maximum', 'step']) if (schema[k] !== undefined) out[k] = schema[k];
  return out;
}

// The settings the studio shows for a model: the ones Open Generative AI's own studio shows (shape, resolution,
// quality, length, and its supplemental inputs), with the values it would start from.
function describe(kind, m) {
  const extra = getSupplementalModelInputs(m)
    .filter(({ schema }) => ['string', 'boolean', 'int', 'integer', 'number', 'float'].includes(schema.type) || schema.enum)
    .map(({ key, schema }) => ({ key, ...slimInput(schema) }));
  const base = { id: m.id, name: m.name || m.id, provider: m.provider_name || m.provider || '', extra,
    defaults: createModelParameterValues(m, {}) };
  if (kind === 'image') {
    // Its studio offers one size setting per image model: the model's resolution, or else its quality.
    const field = models.getQualityFieldForModel(m.id);
    return { ...base, aspects: models.getSelectableAspectRatiosForModel(m.id) || [], sizeField: field || '',
      sizes: field ? models.getResolutionsForModel(m.id) || [] : [], defaultSize: (field && m.inputs?.[field]?.default) || '',
      defaultAspect: m.inputs?.aspect_ratio?.default || '' };
  }
  return { ...base, aspects: models.getAspectRatiosForVideoModel(m.id) || [], durations: models.getDurationsForModel(m.id) || [],
    resolutions: models.getResolutionsForVideoModel(m.id) || [], defaultAspect: m.inputs?.aspect_ratio?.default || '',
    defaultDuration: m.inputs?.duration?.default ?? null, defaultResolution: m.inputs?.resolution?.default || '' };
}

function catalog() {
  return { image: models.t2iModels.map((m) => describe('image', m)), video: models.t2vModels.map((m) => describe('video', m)) };
}

function gateFetch(base) {
  const real = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    let url = String(typeof input === 'string' ? input : input.url);
    if (!url.startsWith(MUAPI + '/')) throw new Error('Only MuAPI can be reached from here');
    if (base) url = base + url.slice(MUAPI.length);
    const res = await real(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(60_000) });
    if (res.status >= 300 && res.status < 400) throw new Error(`MuAPI answered with a redirect (${res.status})`);
    const len = Number(res.headers.get('content-length') || 0);
    if (len > MAX_ANSWER) throw new Error('MuAPI answered with more than 2 MB');
    return res;
  };
}

function clean(message) {
  return String(message || 'It failed').replace(/(x-api-key|key)[:=]\s*\S+/gi, '$1: …').replace(/\s+/g, ' ').slice(0, 400);
}

async function generate(msg) {
  const kind = msg.kind === 'video' ? 'video' : 'image';
  const m = kind === 'image' ? models.getModelById(msg.model) : models.getVideoModelById(msg.model);
  if (!m) throw new Error(`Open Generative AI's catalog has no ${kind} model "${String(msg.model).slice(0, 80)}"`);
  const key = String(msg.key || '');
  if (!key) throw new Error('No MuAPI key on this server');
  gateFetch(msg.base || '');
  const s = msg.settings && typeof msg.settings === 'object' ? msg.settings : {};
  const params = { ...createModelParameterValues(m, s), model: m.id, prompt: String(msg.prompt || '') };
  // The shape, resolution, quality and length: only values the catalog offers for this model.
  const d = describe(kind, m);
  if (s.aspect_ratio && d.aspects.includes(s.aspect_ratio)) params.aspect_ratio = s.aspect_ratio;
  if (kind === 'image' && d.sizeField && d.sizes.includes(s[d.sizeField])) params[d.sizeField] = s[d.sizeField];
  if (kind === 'video' && s.resolution && d.resolutions.includes(s.resolution)) params.resolution = s.resolution;
  if (kind === 'video' && s.duration != null && d.durations.map(String).includes(String(s.duration))) params.duration = Number(s.duration);
  const r = kind === 'image' ? await generateImage(key, params) : await generateVideo(key, params);
  const url = r && (r.url || (Array.isArray(r.outputs) && r.outputs[0]));
  if (!url || !/^https:\/\//.test(url)) throw new Error('MuAPI finished without a link to the result');
  return { url, request_id: String(r.request_id || ''), endpoint: m.endpoint || m.id };
}

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => { input += c; if (input.length > 1_000_000) process.exit(2); });
process.stdin.on('end', async () => {
  let out;
  try {
    const msg = JSON.parse(input);
    out = msg.op === 'catalog' ? { ok: true, ...catalog() }
      : msg.op === 'generate' ? { ok: true, ...(await generate(msg)) }
      : { ok: false, error: 'unknown op' };
  } catch (e) {
    out = { ok: false, error: clean(e && e.message) };
  }
  process.stdout.write(JSON.stringify(out) + '\n');
});
