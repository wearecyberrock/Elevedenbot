// Scene model shared by the editor (browser) and the dev server (summary.md). Keep it dependency-free.
import { LIMITS } from '../adapter.mjs';
// Stage sizes (what layers are placed in) and export sizes live with the limits, in adapter.mjs.
export const FORMATS: Record<string, [number, number]> = LIMITS.formats;
export const FORMAT_LABEL: Record<string, string> = { vertical: '9:16', square: '1:1', horizontal: '16:9', proof: 'Proof' };
export const QUALITIES: Record<string, number> = LIMITS.qualities;
export const QUALITY_LABEL: Record<string, string> = { '720p': '720p', '1080p': '1080p', '1440p': '1440p', '4k': '4K' };
export const LAYER_PROPS = ['x', 'y', 'scale', 'rot', 'opacity'];
export const CAM_PROPS = ['x', 'y', 'zoom', 'rot', 'rotX', 'rotY']; // rotX / rotY: 3D camera (tilt and orbit)
export const D3_PROPS = ['z', 'rotX', 'rotY']; // layer depth and 3D tilt
export const FX_HITS = ['glitch', 'doubling', 'flash', 'shake', 'punch']; // key `fx`: a burst around that key
const DEF: Record<string, number> = { x: 0, y: 0, scale: 1, rot: 0, opacity: 1, zoom: 1, p: 0, reveal: 1, z: 0, rotX: 0, rotY: 0, hue: 0, sat: 1, bright: 1, sx: 1, sy: 1 };
// Colours ("#rrggbb") morph between keys too, e.g. tint across the seasons.
const lerpHex = (a: string, b: string, e: number) => '#' + [0, 2, 4].map((i) => {
  const x = parseInt(a.slice(1 + i, 3 + i), 16), y = parseInt(b.slice(1 + i, 3 + i), 16);
  return Math.round(x + (y - x) * e).toString(16).padStart(2, '0');
}).join('');

const bounce = (u: number) => {
  const n = 7.5625, d = 2.75;
  if (u < 1 / d) return n * u * u;
  if (u < 2 / d) return n * (u -= 1.5 / d) * u + 0.75;
  if (u < 2.5 / d) return n * (u -= 2.25 / d) * u + 0.9375;
  return n * (u -= 2.625 / d) * u + 0.984375;
};
// The ease on a key shapes the move that arrives at that key. Default: inOut.
export const EASES: Record<string, (u: number) => number> = {
  inOut: (u) => (u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2),
  linear: (u) => u,
  in: (u) => u ** 3,
  out: (u) => 1 - (1 - u) ** 3,
  back: (u) => 1 + 2.70158 * (u - 1) ** 3 + 1.70158 * (u - 1) ** 2,
  elastic: (u) => (u <= 0 || u >= 1 ? u : 2 ** (-10 * u) * Math.sin(((u * 10 - 0.75) * 2 * Math.PI) / 3) + 1),
  bounce,
  hold: (u) => (u < 1 ? 0 : 1),
};

export const newScene = (name: string) => ({
  carmic: 1, name, fps: 30, duration: 6, format: 'vertical', quality: '1080p', background: '#0b0b14',
  camera: { keys: [] }, layers: [],
});

// Fill in anything an agent left out, so short hand-written YAML still works.
export function normalize(s: any) {
  s.fps ||= 30; s.duration ||= 6; s.format ||= 'vertical'; s.background ||= '#0b0b14';
  s.camera ||= {}; s.camera.keys ||= []; s.layers ||= [];
  s.layers.forEach((l: any, i: number) => { l.id ||= 'layer-' + (i + 1); l.name ||= l.id; l.keys ||= []; sortKeys(l); });
  sortKeys(s.camera);
  return s;
}

export function valueAt(o: any, prop: string, t: number): number {
  const ks = (o.keys || []).filter((k: any) => k[prop] !== undefined).sort((a: any, b: any) => a.t - b.t);
  if (!ks.length) return o[prop] ?? DEF[prop];
  if (t <= ks[0].t) return ks[0][prop];
  for (let i = 1; i < ks.length; i++) {
    const a = ks[i - 1], b = ks[i];
    if (t > b.t) continue;
    const e = (EASES[b.ease] || EASES.inOut)((t - a.t) / (b.t - a.t || 1));
    // arrays (bone bends, warp pins) morph element by element
    if (typeof a[prop] === 'string') return lerpHex(a[prop], b[prop], e);
    return Array.isArray(a[prop]) ? a[prop].map((x: number, j: number) => x + ((b[prop][j] ?? x) - x) * e) : a[prop] + (b[prop] - a[prop]) * e;
  }
  return ks[ks.length - 1][prop];
}
export const stateAt = (o: any, props: string[], t: number): Record<string, number> =>
  Object.fromEntries(props.map((p) => [p, valueAt(o, p, t)]));
export const sortKeys = (o: any) => o.keys.sort((a: any, b: any) => a.t - b.t);

const r2 = (n: number) => Math.round(n * 100) / 100;
const kv = (k: any, props: string[]) => props.filter((p) => k[p] !== undefined).map((p) => `${p}=${r2(k[p])}`).join(' ');

export function problems(s: any) {
  const out: string[] = [], ids = new Set();
  for (const o of [s.camera, ...s.layers]) {
    const name = o.id || 'camera';
    if (o.id) { if (ids.has(o.id)) out.push(`duplicate layer id "${o.id}"`); ids.add(o.id); }
    for (const k of o.keys || []) {
      if (k.ease && !EASES[k.ease]) out.push(`${name}: unknown ease "${k.ease}" at ${k.t}s (use ${Object.keys(EASES).join(', ')})`);
      if (k.fx && !FX_HITS.includes(k.fx)) out.push(`${name}: unknown fx "${k.fx}" at ${k.t}s (use ${FX_HITS.join(', ')})`);
      if (k.move && !['smear', 'glitch', 'halftone'].includes(k.move)) out.push(`${name}: unknown move "${k.move}" at ${k.t}s`);
      if (k.t < 0 || k.t > s.duration) out.push(`${name}: key at ${k.t}s is outside 0-${s.duration}s`);
    }
  }
  return out;
}

// The short text overview agents read before touching a project (a few hundred tokens).
export function summary(raw: any) {
  const s = normalize(raw), [w, h] = FORMATS[s.format] || [0, 0];
  const L = [`# ${s.name}: Carmic summary (auto-generated; edit scene.yaml, not this file)`,
    `${s.format} ${w}x${h}, ${s.fps} fps, ${s.duration}s, background ${s.background}`];
  if (s.skill) L.push(`Project skill: ${s.skill}`);
  const keys = (o: any, props: string[]) => [...o.keys].sort((a, b) => a.t - b.t).forEach((k: any) =>
    L.push(`  - ${r2(k.t)}s ${kv(k, props)}${k.ease ? ` [${k.ease}]` : ''}${k.fx ? ` fx=${k.fx}` : ''}${k.move ? ` move=${k.move}` : ''}${k.sfx ? ` sfx=${k.sfx}` : ''}${k.use ? ` uses ${k.use.map((u: any) => `${u.node}(${u.dur ?? '-'}s)`).join(', ')}` : ''}${k.skill ? ` | skill: ${k.skill}` : ''}`));
  const snd = (s: any) => `${s.src || s.sfx} at ${s.t ?? 0}s${s.vol !== undefined ? ` vol ${s.vol}` : ''}${s.dur ? ` for ${s.dur}s` : ''}`;
  if (s.sounds?.length || s.mix || s.autoSfx === false)
    L.push('', `## Sound: mix ${JSON.stringify(s.mix || {})}, auto effect sounds ${s.autoSfx === false ? 'off' : 'on'}`, ...(s.sounds || []).map((x: any) => `  - environment: ${snd(x)}`));
  L.push('', `## Camera: ${kv({ ...DEF, ...s.camera }, CAM_PROPS)}`);
  if (s.camera.skill) L.push(`  skill: ${s.camera.skill}`);
  keys(s.camera, CAM_PROPS);
  L.push('', '## Layers, bottom to top');
  s.layers.forEach((l: any, i: number) => {
    L.push(`${i + 1}. ${l.name} [id ${l.id}] ${l.type === 'text' ? `text "${l.text}"${l.cps ? ` typing ${l.cps}/s from ${l.typeAt ?? 0}s` : ''}` : l.src}${l.lock ? ' | DO NOT TOUCH' : ''}${l.hidden ? ' | hidden' : ''}`,
      `  base ${kv({ ...DEF, ...l }, LAYER_PROPS)}`);
    if (l.fx) L.push(`  style ${Object.entries(l.fx).map(([k, v]) => `${k}=${v}`).join(' ')}`);
    const opts = ['bg', 'd3', 'z', 'views', 'parent', 'link', 'path', 'react', 'motion', 'shape', 'count', 'vel', 'mask', 'maskInvert', 'clip', 'holes', 'key', 'crop', 'tint', 'blend', 'flipX', 'flipY', 'warp', 'rig',
      'font', 'count', 'decode', 'color', 'color2', 'ring', 'points', 'ellipse', 'stroke'].filter((k) => l[k] !== undefined);
    if (opts.length) L.push(`  options ${opts.map((k) => `${k}=${JSON.stringify(l[k])}`).join(' ')}`);
    for (const x of l.sounds || []) L.push(`  - sound: ${snd(x)}`);
    if (l.skill) L.push(`  skill: ${l.skill}`);
    keys(l, LAYER_PROPS);
  });
  if (s.music || s.cues?.length)
    L.push('', `## Music: ${s.music ? `generated, ${s.music.bpm || 120} bpm, root ${s.music.root || 'E'}` : 'cues only (notes for an AI or music model)'}`,
      ...[...(s.cues || [])].sort((a: any, b: any) => a.t - b.t).map((q: any) => `  - ${r2(q.t)}s ${q.kind || 'note'}${q.skill ? ` | skill: ${q.skill}` : ''}`));
  if (s.camera.follow) L.push(`Camera follows ${JSON.stringify(s.camera.follow)}`);
  if (s.cuts?.length) L.push('', '## Canvas changes (cuts)', ...s.cuts.map((c: any) => `- ${c.t}s show ${(c.show || []).join(', ') || '-'} hide ${(c.hide || []).join(', ') || '-'}${c.bg ? ` bg ${c.bg}` : ''}${c.fx ? ` fx=${c.fx}` : ''}`));
  if (s.notes?.length) L.push('', '## Skills on the timeline (in order)', ...[...s.notes].sort((a: any, b: any) => a.t - b.t)
    .map((q: any) => `- ${r2(q.t)}-${r2(q.t + (q.dur || 1))}s${q.layers ? ` [${q.layers.join(', ')}]` : ''}: ${q.skill}`));
  // The web: every node and connection in one place, so an agent can read the production as a graph.
  const all = [{ ...s.camera, id: 'camera' }, ...s.layers], web: string[] = [];
  for (const e of s.effects || []) {
    const to = all.flatMap((o: any) => o.keys.filter((k: any) => k.use?.some((u: any) => u.node === e.id)).map((k: any) => `${o.id}@${r2(k.t)}s(${k.use.find((u: any) => u.node === e.id).dur ?? e.dur ?? 0.4}s)`));
    web.push(`- effect ${e.id}${e.name ? ` "${e.name}"` : ''} [${e.kind} x${e.amount ?? 1}] ==> ${to.join(', ') || 'nothing yet'}`);
  }
  for (const l of s.layers) {
    if (l.parent) web.push(`- ${l.id} -child of-> ${l.parent}`);
    if (l.mask) web.push(`- ${l.id} -masked by-> ${l.mask}${l.maskInvert ? ' (inverted)' : ''}`);
    for (const k of l.link || []) web.push(`- ${l.id}.${k.to || k.prop} <-chain- ${k.from}.${k.prop}${k.delay ? ` after ${k.delay}s` : ''}`);
    if (l.react) web.push(`- ${l.id} -reacts-> ${l.react.items.join(', ')} (${l.react.do})`);
  }
  if (s.camera.follow) web.push(`- camera -follows-> ${s.camera.follow.layer}`);
  if (web.length) L.push('', '## Web (nodes and connections)', ...web);
  if (s.objects?.length) L.push('', '## Objects (measured by context select)', ...s.objects.map((o: any) => `- ${o.id} ${o.name || ''} on ${o.layer}: ${JSON.stringify({ ...o, id: undefined, name: undefined, layer: undefined })}`));
  const open = (s.ai || []).filter((a: any) => a.status !== 'done');
  if (s.ai?.length) L.push('', `## AI requests (${open.length} open)`, ...s.ai.map((a: any) => `- [${a.status || 'open'}] ${a.id} at ${a.t ?? 0}s${a.layer ? ` on ${a.layer}` : ''}${a.rect ? ` area ${JSON.stringify(a.rect)}` : ''}${a.rects ? ` areas ${JSON.stringify(a.rects)}` : ''}: ${a.ask}${a.note ? ` | note: ${a.note}` : ''}`));
  const p = problems(s);
  if (p.length) L.push('', '## Problems', ...p.map((x) => `- ${x}`));
  return L.join('\n') + '\n';
}
