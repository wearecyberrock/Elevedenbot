import { validate, exportPlan, LIMITS } from './adapter.mjs';
import { fetch, assertAlive, abortSignal } from './native';
import { createLifecycle } from './lifecycle.mjs';
import { Application, Container, Sprite, Texture, Graphics, Text, Rectangle, MeshPlane } from 'pixi.js';
import { readPsd } from 'ag-psd';
import { Muxer, ArrayBufferTarget, FileSystemWritableFileStreamTarget } from 'mp4-muxer';
import { FORMATS, FORMAT_LABEL, QUALITIES, QUALITY_LABEL, LAYER_PROPS, CAM_PROPS, D3_PROPS, EASES, FX_HITS, stateAt, valueAt, sortKeys, normalize } from './core/scene';
import { SKILLS, MOVES, SFX, CUE_KINDS } from './core/skills';
import { makeFx, applyFx, setFxResolution, hitsAt, movesAt, rnd, bolt, makeLiquid, effectLinks, FX_KINDS, FX_COLOR } from './fx';
import { poseAt, computeTriggers, reactAt, warp, boneWeights, skin, pathPoints, worldAt, type Trig } from './motion';
import { icon, hydrateIcons } from './icons';
import { SR, startAudio, stopAudio, mixFor, audioOk, encodeAudio, renderSfx, renderMusic, toWav } from './sound';

const $ = (id: string) => document.getElementById(id) as any;
hydrateIcons(); // the toolbar's icons, before the stage starts
const mk = (tag: string, props: any = {}) => Object.assign(document.createElement(tag), props);
const esc = (s: string) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
let persistentError = '';
const status = (m: string) => ($('status').textContent = persistentError ? `${persistentError} · ${m}` : m);
const showError = (e: any) => { persistentError = e?.message || String(e); status('Changes have not been confirmed; retry or reopen.'); };
addEventListener('unhandledrejection', (e) => { e.preventDefault(); showError(e.reason); });
const r3 = (o: any) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, +(+(v as number)).toFixed(3)]));
const skillDesc = (id: string) => SKILLS.find((s) => s.id === id)?.desc || '';
const opts = (list: string[]) => Object.fromEntries(list.map((x) => [x, x]));
const inPoly = (x: number, y: number, p: number[]) => {
  let o = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > y !== p[j + 1] > y && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) o = !o;
  return o;
};
const LBL = 150; // timeline label column
const ID = { x: 0, y: 0, zoom: 1, rot: 0 };
const GLYPHS = '!<>-_/[]{}=+*^?#ABCDEFGHJKLMNPQRSTUVWXYZ0123456789';
const TYPE_ICON: Record<string, string> = { text: 'message-circle', rect: 'square', shape: 'diamond', group: 'group', lightning: 'zap', liquid: 'waves', particles: 'wind' };
const layerIcon = (l: any) => icon(TYPE_ICON[l.type] || 'image', 14);
// Small marks after a layer's name: it has a parent, a link, a path, or is a background.
const marks = (l: any) => (l.parent ? `<i class="mk" title="Has a parent">${icon('corner-down-right', 12)}</i>` : '') + (l.link ? `<i class="mk" title="Linked to another layer">${icon('link', 12)}</i>` : '')
  + (l.path ? `<i class="mk" title="Follows a path">${icon('spline', 12)}</i>` : '') + (l.bg ? '<i class="mk tx" title="Background">bg</i>' : '');
// The stage's editing marks, in Graphite: one accent for what is selected or live, greys for the rest.
const UI = { accent: 0x7aa7ee, strong: 0x9dbdf3, grey: 0xa8acb4, dim: 0x8d9199, warn: 0xd6a54a, ok: 0x72b98f, paste: 0x111214, edge: 0x5a5e66 };
const setPlay = () => { const b = $('play'); b.innerHTML = icon(playing ? 'pause' : 'play'); b.setAttribute('aria-label', playing ? 'Pause' : 'Play'); };
const EASE_LABEL: Record<string, string> = { inOut: 'smooth', linear: 'linear', in: 'speed up', out: 'slow down', back: 'overshoot', elastic: 'elastic', bounce: 'bounce', hold: 'cut (hold)' };
// The image change skill: each variation is a combination of existing style skills.
const VARIANTS: [string, string, any][] = [
  ['Cut out', 'The area as its own layer, unchanged.', {}],
  ['Halftone print', skillDesc('halftone'), { fx: { halftone: 0.9, dot: 7 } }],
  ['Colour doubling', skillDesc('doubling'), { fx: { doubling: 8 } }],
  ['Spider-Verse', 'Halftone and doubling together.', { fx: { halftone: 0.6, doubling: 5 } }],
  ['Glitch', skillDesc('glitch'), { fx: { glitch: 0.8 } }],
  ['Pink tint', skillDesc('tint'), { tint: '#fe7ab3' }],
  ['Cyan tint', skillDesc('tint'), { tint: '#18c7f2' }],
  ['Mirrored', skillDesc('flipX'), { flipX: true }],
];

let proj = new URLSearchParams(location.search).get('p') || 'demo';
let S: any, t = 0, playing = false, disp = 1;
let sel: string | null = null; // layer id, 'camera', 'music', or null = project
let selKey: number | null = null;
let view: any = ID; // camera used for the last draw (identity in the camera director view)
let camMove = 1; // seconds a framed camera move takes
let area: number[] | null = null; // camera box being dragged, world coords
let boxMode: 'ai' | 'var' | 'desc' | null = null, aiBox: number[] | null = null; // AI select / Variations / Describe box, world coords
let worldFilter: any = null;
let pen: { mode: 'clip' | 'hole' | 'path' | 'bones'; pts: number[] } | null = null; // pen tools: click points, Enter to finish
let pendingRects: number[][] = []; // multi select: Shift keeps adding AI select boxes
let trig: Trig = { at: new Map(), of: new Map() }; // ping-pong reactions, recomputed when the scene changes
const tex = new Map<string, Texture>(), bitmaps = new Map<string, ImageBitmap | null>(), alphas = new Map<string, ImageData>();
const nodes = new Map<string, any>(); // layer id -> { node (holder), inner, w, h, text?, solid?, group?, bolt?, filter? }
const undoStack: string[] = [];

const app = new Application();
await app.init({ width: 1080, height: 1920, background: '#000', antialias: true, preserveDrawingBuffer: true, autoStart: false, preference: 'webgl' });
$('stagebox').appendChild(app.canvas);
// Free canvas: the view (zoom, pan) holds the stage; outside the frame is a dimmed pasteboard where off-canvas things stay visible.
const viewC = new Container(), world = new Container(), paste = new Graphics(), overlay = new Graphics();
viewC.addChild(world, paste, overlay);
app.stage.addChild(viewC);
let panX = 0, panY = 0, viewW = 0, viewH = 0, panDrag: any = null, cleanTL = false;
const PARTS = ['dot', 'flake', 'leaf', 'petal', 'tree', 'tuft', 'hill', 'post'];
await Promise.all(['64px Bangers', '700 40px "Space Mono"'].map((f) => document.fonts.load(f).catch(() => {})));

const dims = () => FORMATS[S.format] || FORMATS.vertical;
const objOf = (id: string | null): any => (id === 'camera' ? S.camera : id === 'music' ? { keys: (S.cues ||= []) } : id === 'notes' ? { keys: (S.notes ||= []) } : S.layers.find((l: any) => l.id === id));
const propsOf = (id: string | null) => (id === 'camera' ? CAM_PROPS : LAYER_PROPS);
const isLayerSel = () => !!sel && sel !== 'camera' && sel !== 'music' && sel !== 'notes' && !sel.startsWith('fx:');
let armed: string | null = null; // effect node being wired: clicking keyframes links or unlinks them
// Canvas animate: camera keys can `goto` a layer (fly to wherever it is then), and `follow` tracks a layer with a little lag.
function cam(tt = t) {
  const o = S.camera, find = (id: string) => S.layers.find((l: any) => l.id === id);
  const keys = o.keys.map((k: any) => { const L = k.goto && find(k.goto); if (!L) return k; const [x, y] = worldAt(S, L, k.t); return { ...k, x, y }; });
  const c = stateAt({ ...o, keys }, CAM_PROPS, tt), f = o.follow, L = f && find(f.layer);
  if (L && (!f.t || (tt >= f.t[0] && tt <= f.t[1]))) {
    let sx = 0, sy = 0;
    for (let i = 0; i < 6; i++) { const [x, y] = worldAt(S, L, tt - ((f.lag ?? 0.25) * i) / 6); sx += x; sy += y; }
    c.x = sx / 6 + (f.dx || 0); c.y = sy / 6 + (f.dy || 0);
  }
  return c;
}
// Camera 3D: rotate the world around the camera target by rotY and rotX, then perspective. Returns x, y and the scale.
const DEPTH = 1400;
function project3d(x: number, y: number, z: number, c: any) {
  let px = x - c.x, py = y - c.y, pz = z;
  const ay = ((c.rotY || 0) * Math.PI) / 180, ax = ((c.rotX || 0) * Math.PI) / 180;
  [px, pz] = [px * Math.cos(ay) - pz * Math.sin(ay), px * Math.sin(ay) + pz * Math.cos(ay)];
  [py, pz] = [py * Math.cos(ax) - pz * Math.sin(ax), py * Math.sin(ax) + pz * Math.cos(ax)];
  const f = DEPTH / Math.max(60, DEPTH + pz);
  return [c.x + px * f, c.y + py * f, f];
}
// 3D card: tilt the image in true perspective (rotX, rotY, rot) at depth z through the 3D camera. Vertices end up in world space.
function card3d(l: any, n: any, out: Float32Array, x: number, y: number, z: number, scale: number, rot: number, v: any, c: any) {
  const ax = (v.rotX * Math.PI) / 180, ay = (v.rotY * Math.PI) / 180, az = (rot * Math.PI) / 180, sx = scale * (l.flipX ? -1 : 1), sy = scale * (l.flipY ? -1 : 1);
  const P = (px: number, py: number) => {
    let X = (px - n.w / 2) * sx, Y = (py - n.h / 2) * sy, Z = 0;
    [X, Y] = [X * Math.cos(az) - Y * Math.sin(az), X * Math.sin(az) + Y * Math.cos(az)];
    [Y, Z] = [Y * Math.cos(ax) - Z * Math.sin(ax), Y * Math.sin(ax) + Z * Math.cos(ax)];
    [X, Z] = [X * Math.cos(ay) + Z * Math.sin(ay), -X * Math.sin(ay) + Z * Math.cos(ay)];
    return project3d(x + X, y + Y, z + Z, c);
  };
  for (let i = 0; i < out.length; i += 2) { const [px, py] = P(out[i], out[i + 1]); out[i] = px; out[i + 1] = py; }
  n.quad = [P(0, 0), P(n.w, 0), P(n.w, n.h), P(0, n.h)].flatMap((p) => [p[0], p[1]]);
}
// Canvas change: which layers the cuts show or hide at time tt, and the background they set.
function cutState(tt: number) {
  const vis = new Map<string, boolean>(), cuts = [...(S.cuts || [])].sort((a: any, b: any) => a.t - b.t);
  let bg: string | null = null;
  for (const c of cuts) for (const id of c.show || []) if (!vis.has(id)) vis.set(id, false);
  for (const c of cuts) { if (c.t > tt) break; for (const id of c.show || []) vis.set(id, true); for (const id of c.hide || []) vis.set(id, false); if (c.bg) bg = c.bg; }
  return { vis, bg };
}
const parentOf = (l: any): Container => (l?.parent && nodes.get(l.parent)?.node) || world;
// Stage space = inside the zoomable view (viewC), where the overlay is drawn; convert through viewC, not the screen.
const toStage = (P: Container, x: number, y: number) => { const g = viewC.toLocal(P.toGlobal({ x, y })); return [g.x, g.y]; };
const toLocal = (P: Container, X: number, Y: number) => { const p = P.toLocal({ x: X, y: Y }, viewC); return [p.x, p.y]; };
// World (scene units, origin = stage centre) <-> stage pixels, through the camera of the last draw.
function camXf() {
  const c = view, [w, h] = dims(), r = (-c.rot * Math.PI) / 180, co = Math.cos(r) * c.zoom, si = Math.sin(r) * c.zoom, z2 = c.zoom * c.zoom;
  return {
    fwd: (x: number, y: number) => [w / 2 + co * (x - c.x) - si * (y - c.y), h / 2 + si * (x - c.x) + co * (y - c.y)],
    inv: (X: number, Y: number) => { const dx = X - w / 2, dy = Y - h / 2; return [c.x + (co * dx + si * dy) / z2, c.y + (-si * dx + co * dy) / z2]; },
  };
}

// ---------- project io ----------
let savedChars = 0; // size of the last save: a multi-MB scene gets a second more for every 100,000 characters
// The error line is cleared in one place: when the lifecycle accepts a save. A save that lands after its deadline is
// accepted there too, and saving opens again with it, so "Saved" is never shown while the editor refuses to save.
const life = createLifecycle({assertAlive, onError: showError, onSaved: () => { persistentError = ''; status('Saved'); }, deadlineMs: () => 15000 + Math.round(savedChars / 100), write: async (project: string, scene: any) => {
  validate(scene); assertAlive();
  const body = JSON.stringify(scene); savedChars = body.length;
  const r = await fetch('/api/scene/' + encodeURIComponent(project), {method: 'PUT', body});
  if (!r.ok) throw Error('Save failed: ' + await r.text());
  assertAlive(); // Native bridge has verified readback.
}});
let rendererTail: Promise<any> = Promise.resolve(), isOutput = false, pendingOutputResize = false;
async function operation(name: string, fn: () => Promise<any>) {
  return life.exclusive(name, async () => {
    document.body.setAttribute('aria-busy', 'true');
    const controls = [...document.querySelectorAll('button, input, select, textarea')] as HTMLInputElement[];
    const disabled = controls.map(c => c.disabled); controls.forEach(c => c.disabled = true);
    playing = false; stopAudio(); setPlay();
    // A half-finished drag is a real edit too; persist it before switching.
    if (drag) { drag = null; changed(); } panDrag = null; area = null; aiBox = null;
    try { await rendererTail; assertAlive(); return await fn(); }
    finally { controls.forEach((c, i) => c.disabled = disabled[i]); document.body.removeAttribute('aria-busy'); }
  });
}
// Capture-phase fences also protect dynamically replaced controls and timeline drag listeners.
for (const event of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'click', 'change', 'input', 'keydown', 'drop', 'contextmenu']) {
  addEventListener(event, e => { if (life.busy || abortSignal.aborted) { e.preventDefault(); e.stopImmediatePropagation(); } }, {capture: true, passive: false});
}
async function load(p: string) {
  return operation('project load', async () => {
    if (S) { await save(); await life.flush(); }
    const r = await fetch('/api/scene/' + encodeURIComponent(p));
    if (!r.ok) throw Error('scene.yaml error: ' + await r.text());
    const next = normalize(await r.json()); assertAlive(); validate(next);
    const old = S, oldProject = proj;
    try {
      proj = p; S = next; tex.clear(); bitmaps.clear(); alphas.clear();
      trig = computeTriggers(S); await syncNodes(); assertAlive();
    } catch (e) {
      S = old; proj = oldProject; tex.clear(); bitmaps.clear(); alphas.clear();
      if (S && !abortSignal.aborted) { trig = computeTriggers(S); await syncNodes(); applyFormat(); renderUI(); }
      throw e;
    }
    undoStack.length = 0; sel = null; selKey = null; t = 0;
    const u = new URL(location.href); u.searchParams.set('p', p); history.replaceState(null, '', u);
    applyFormat(); renderUI(); status('Opened ' + p);
  });
}
async function refreshProjects() {
  const list: string[] = await (await fetch('/api/list')).json();
  if (!list.includes(proj)) list.push(proj);
  $('proj').innerHTML = list.map((n) => `<option ${n === proj ? 'selected' : ''}>${esc(n)}</option>`).join('');
}
function changed() { assertAlive(); trig = computeTriggers(S); renderUI(); life.changed(proj, S); }
async function save() { assertAlive(); return life.save(proj, S); }
async function prepareClose() {
  return operation('close', async () => { if (S) await save(); await life.flush(); assertAlive(); });
}
const UNDO_CHARS = 48e6; // undo keeps whole scenes: 80 of them, or fewer when the scene is large
function snapshot() {
  undoStack.push(JSON.stringify(S));
  let total = undoStack.reduce((n, x) => n + x.length, 0);
  while (undoStack.length > 1 && (undoStack.length > 80 || total > UNDO_CHARS)) total -= undoStack.shift()!.length;
}
async function undo() { const p = undoStack.pop(); if (!p) return; S = JSON.parse(p); selKey = null; await syncNodes(); applyFormat(); changed(); }
const upload = async (name: string, blob: Blob, project = proj, onProgress?: (sent: number, total: number) => void) => {
  assertAlive();
  const r = await fetch(`/api/file/${encodeURIComponent(project)}/${name}`, {method: 'PUT', body: blob, onProgress} as any);
  if (!r.ok) throw Error('Upload failed: ' + await r.text());
  const rel = await r.text(); assertAlive(); return rel; // Native bridge verified bytes.
};

async function bitmapFor(src: string) {
  if (!bitmaps.has(src)) {
    try { bitmaps.set(src, await createImageBitmap(await (await fetch(`/projects/${proj}/${src}`)).blob())); }
    catch { status('Missing asset: ' + src); bitmaps.set(src, null); }
  }
  return bitmaps.get(src);
}
// Alpha of an image pixel (x, y inside the shown part), so clicks pass through transparent areas.
function alphaAt(l: any, x: number, y: number) {
  const bm = bitmaps.get(l.src); if (!bm) return 255;
  let d = alphas.get(l.src);
  if (!d) { const c = new OffscreenCanvas(bm.width, bm.height), g = c.getContext('2d')!; g.drawImage(bm, 0, 0); d = g.getImageData(0, 0, bm.width, bm.height); alphas.set(l.src, d); }
  const px = Math.floor(x + (l.crop?.[0] || 0)), py = Math.floor(y + (l.crop?.[1] || 0));
  return d.data[(py * d.width + px) * 4 + 3] ?? 0;
}

// ---------- layer nodes: each layer is a holder Container (transform, filters, parent, mask) around its drawable ----------
// Text with a counter: "{n}" counts from count[0] to count[1] between count[2] and count[3] seconds.
function fmtText(l: any, lt: number, widest = false) {
  let s = String(l.text ?? 'Text');
  if (l.count) { const [a, b, t0, t1] = l.count, u = widest ? 1 : Math.min(1, Math.max(0, (lt - t0) / (t1 - t0 || 1))); s = s.replace('{n}', String(Math.round(a + (b - a) * u))); }
  return s;
}
function textNode(l: any) {
  const c = new Container(), g = new Graphics(), size = l.size || 64, bubble = l.bubble !== false;
  const tx = new Text({ text: fmtText(l, 0, true), style: { fontFamily: `${l.font ? `"${l.font}", ` : ''}Bangers, Impact, sans-serif`, fontWeight: l.font === 'Space Mono' ? '700' : 'normal', fontSize: size, fill: l.color || (bubble ? '#121212' : '#ffffff'), align: 'left', wordWrap: true, wordWrapWidth: l.wrap || 760, letterSpacing: l.font ? 0 : size * 0.03 } });
  const fw = tx.width, fh = tx.height, pad = bubble ? size * 0.45 : 0, w = fw + pad * 2, h = fh + pad * 2;
  tx.position.set(-fw / 2, -fh / 2); // typing grows from the top-left, so the text never jumps
  if (bubble) { // tail: 'right' points the tail the other way, for the speaker on the right
    const fill = l.bubbleColor || '#ffffff', sg = l.tail === 'right' ? -1 : 1;
    g.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) * 0.35).fill(fill).stroke({ width: 6, color: 0x121212 });
    g.poly([-w * 0.18 * sg, h / 2 - 3, -w * 0.32 * sg, h / 2 + size * 0.7, -w * 0.02 * sg, h / 2 - 3]).fill(fill).stroke({ width: 6, color: 0x121212 });
    g.rect(sg > 0 ? -w * 0.17 : w * 0.03, h / 2 - 8, w * 0.14, 13).fill(fill);
  }
  c.addChild(g, tx);
  return { inner: c, w, h, text: tx };
}
function rectNode(l: any) {
  const w = l.w || 1080, h = l.h || 1920, cv = mk('canvas', { width: 4, height: 256 }), g = cv.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, l.color || '#2a1060'); gr.addColorStop(1, l.color2 || l.color || '#2a1060');
  g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
  const sp = new Sprite(Texture.from(cv)); sp.anchor.set(0.5); sp.width = w; sp.height = h;
  return { inner: sp, w, h, solid: true };
}
function shapeNode(l: any) {
  const g = new Graphics();
  let w = l.w || 400, h = l.h || 400;
  if (l.points?.length >= 6) { g.poly(l.points); w = 2 * Math.max(...l.points.filter((_: any, i: number) => i % 2 === 0).map(Math.abs)); h = 2 * Math.max(...l.points.filter((_: any, i: number) => i % 2).map(Math.abs)); }
  else if (l.ellipse) { const [rx, ry = rx] = l.ellipse; g.ellipse(0, 0, rx, ry); w = rx * 2; h = ry * 2; }
  else g.rect(-w / 2, -h / 2, w, h);
  if (l.color !== 'none') g.fill(l.color || '#ffffff');
  if (l.stroke) g.stroke({ width: l.stroke, color: l.strokeColor || '#121212' }); // comic panel border
  return { inner: g, w, h, solid: true };
}
// Particle shapes, drawn once in white so each particle can be tinted.
const partTex = new Map<string, Texture>();
function shapeTex(kind: string) {
  if (partTex.has(kind)) return partTex.get(kind)!;
  const W = kind === 'hill' ? 128 : 64, H = 64, c = mk('canvas', { width: W, height: H }), g = c.getContext('2d');
  g.fillStyle = g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineWidth = 5; g.beginPath();
  if (kind === 'flake') { for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; g.moveTo(32, 32); g.lineTo(32 + Math.cos(a) * 28, 32 + Math.sin(a) * 28); g.moveTo(32 + Math.cos(a) * 17, 32 + Math.sin(a) * 17); g.lineTo(32 + Math.cos(a + 0.5) * 24, 32 + Math.sin(a + 0.5) * 24); } g.stroke(); }
  else if (kind === 'leaf') { g.moveTo(4, 32); g.quadraticCurveTo(32, 2, 60, 32); g.quadraticCurveTo(32, 62, 4, 32); g.fill(); }
  else if (kind === 'petal') { g.moveTo(32, 4); g.bezierCurveTo(62, 26, 50, 60, 32, 60); g.bezierCurveTo(14, 60, 2, 26, 32, 4); g.fill(); }
  else if (kind === 'tree') { g.moveTo(32, 2); g.lineTo(58, 50); g.lineTo(6, 50); g.fill(); g.fillRect(27, 48, 10, 16); }
  else if (kind === 'tuft') { for (const [x, h] of [[18, 40], [32, 60], [46, 44]]) { g.moveTo(x - 7, 64); g.lineTo(x, 64 - h); g.lineTo(x + 7, 64); } g.fill(); }
  else if (kind === 'hill') g.ellipse(64, 64, 64, 60, 0, Math.PI, 0), g.fill();
  else if (kind === 'post') g.fillRect(24, 0, 16, 64);
  else { g.arc(32, 32, 28, 0, Math.PI * 2); g.fill(); }
  const tx = Texture.from(c); partTex.set(kind, tx); return tx;
}
async function particlesNode(l: any) {
  let tx = shapeTex(l.shape || 'dot');
  if (l.src) { const bm = await bitmapFor(l.src); if (bm) { if (!tex.has(l.src)) tex.set(l.src, Texture.from(bm)); tx = tex.get(l.src)!; } }
  const box = new Container(), parts: Sprite[] = [], cols = l.colors || ['#ffffff'], [s0, s1] = l.size || [10, 20], low = ['tree', 'tuft', 'hill', 'post'].includes(l.shape);
  for (let i = 0; i < (l.count || 40); i++) {
    const s = new Sprite(tx); s.anchor.set(0.5, low ? 1 : 0.5);
    s.scale.set((s0 + (s1 - s0) * rnd(i * 3.1 + 9)) / Math.max(tx.width, tx.height)); s.tint = cols[i % cols.length];
    parts.push(s); box.addChild(s);
  }
  const [W, H] = l.area || [1400, 1400];
  return { inner: box, w: W, h: Math.max(H, 60), parts };
}
// Liquid shapes: soft blobs summed with add, then cut at a threshold by the liquid filter so they merge.
let blobTex: Texture | null = null;
function liquidNode(l: any) {
  if (!blobTex) {
    const c = mk('canvas', { width: 128, height: 128 }), g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    blobTex = Texture.from(c);
  }
  const box = new Container(), blobs: Sprite[] = [];
  for (let i = 0; i < (l.blobs || 7); i++) {
    const s = new Sprite(blobTex); s.anchor.set(0.5); s.width = s.height = (l.size || 260) * (0.7 + rnd(i * 7) * 0.6) * 2; s.blendMode = 'add';
    blobs.push(s); box.addChild(s);
  }
  box.filters = [makeLiquid(l.color || '#2a1060', l.color2 || '#fe7ab3')];
  return { inner: box, w: l.w || 1080, h: l.h || 1920, solid: true, blobs };
}
const lightningNode = (l: any) => {
  const r = l.ring || 0, p = l.points || [0, -200, 0, 200];
  return { inner: new Graphics(), w: r ? r * 2.6 : Math.abs(p[2] - p[0]) + 80, h: r ? r * 2.6 : Math.abs(p[3] - p[1]) + 80, bolt: -1 };
};
// Re-strike the bolts when the flicker frame changes: a ring of arcs, or one bolt between two points, plus branches.
function strike(l: any, n: any, lt: number) {
  const f = Math.floor(lt * (l.rate || 24)); if (n.bolt === f) return;
  n.bolt = f;
  const paths: number[][] = [], col = l.color || '#18c7f2', wd = l.width || 4;
  if (l.ring) for (let b = 0; b < (l.bolts || 5); b++) {
    const s = f * 131 + b * 17, a0 = rnd(s) * Math.PI * 2, span = 0.5 + rnd(s + 1) * 0.9, pts: number[] = [];
    for (let j = 0; j < 6; j++) {
      const a = a0 + (span * j) / 6, b2 = a0 + (span * (j + 1)) / 6, r1 = l.ring * (0.96 + rnd(s + j) * 0.12), r2 = l.ring * (0.96 + rnd(s + j + 1) * 0.12);
      pts.push(...bolt(Math.cos(a) * r1, Math.sin(a) * r1, Math.cos(b2) * r2, Math.sin(b2) * r2, s + j * 7, 0.5, 3));
    }
    paths.push(pts);
  }
  else { const [x1, y1, x2, y2] = l.points || [0, -200, 0, 200]; paths.push(bolt(x1, y1, x2, y2, f * 131, 0.3, 6)); }
  paths.slice().forEach((p, i) => { const k = 2 * Math.floor(rnd(f * 7 + i) * (p.length / 2 - 1)); paths.push(bolt(p[k], p[k + 1], p[k] + (rnd(f + i * 3) - 0.5) * 180, p[k + 1] + (rnd(f + i * 5) - 0.5) * 180, f * 53 + i, 0.5, 3)); });
  const g = n.inner as Graphics; g.clear();
  for (const p of paths) {
    g.poly(p, false).stroke({ width: wd * 6, color: col, alpha: 0.18, cap: 'round', join: 'round' });
    g.poly(p, false).stroke({ width: wd * 2.2, color: col, alpha: 0.6, cap: 'round', join: 'round' });
    g.poly(p, false).stroke({ width: wd, color: 0xffffff, cap: 'round', join: 'round' });
  }
}
async function makeNode(l: any): Promise<any> {
  if (l.type === 'text') return textNode(l);
  if (l.type === 'rect') return rectNode(l);
  if (l.type === 'shape') return shapeNode(l);
  if (l.type === 'lightning') return lightningNode(l);
  if (l.type === 'group') return { inner: new Container(), w: 0, h: 0, group: true };
  if (l.type === 'liquid') return liquidNode(l);
  if (l.type === 'particles') return particlesNode(l);
  for (const v of l.views || []) { const bm = await bitmapFor(v.src); if (bm && !tex.has(v.src)) tex.set(v.src, Texture.from(bm)); } // 3dden drawings
  const bm = await bitmapFor(l.src);
  if (!tex.has(l.src)) tex.set(l.src, bm ? Texture.from(bm) : Texture.WHITE);
  let tx = tex.get(l.src)!;
  if (l.crop && bm) { const [x, y, w, h] = l.crop; tx = new Texture({ source: tx.source, frame: new Rectangle(x, y, w, h) }); }
  if (l.warp || l.rig?.joints?.length >= 2 || l.d3) { // a deformable mesh for warp pins, bones and 3D cards
    const m = new MeshPlane({ texture: tx, verticesX: 24, verticesY: 24 });
    if (!(l.d3 && !l.parent)) m.position.set(-tx.width / 2, -tx.height / 2); // 3D cards place their vertices in world space
    const buf = (m.geometry as any).getBuffer('aPosition'), rest = Float32Array.from(buf.data);
    const W = l.rig?.joints?.length >= 2 ? boneWeights(rest, l.rig.joints, l.rig.soft || 40) : null;
    return { inner: m, w: tx.width, h: tx.height, mesh: { buf, rest, tmp: new Float32Array(rest.length), out: new Float32Array(rest.length), W } };
  }
  const sp = new Sprite(tx); sp.anchor.set(0.5);
  return { inner: sp, w: tx.width, h: tx.height };
}
function syncNodes(): Promise<void> {
  const scene = S, project = proj;
  const result = rendererTail.then(async () => {
    assertAlive(); if (S !== scene || proj !== project) throw Error('Stale renderer operation');
    await rebuildNodes(); assertAlive();
  });
  rendererTail = result.catch(() => {}); return result;
}
async function rebuildNodes() {
  assertAlive();
  world.removeChildren().forEach((c) => c.destroy({ children: true }));
  nodes.clear();
  for (const l of S.layers) {
    const n = await makeNode(l); assertAlive(); const holder = new Container();
    holder.addChild(n.inner); n.node = holder;
    n.inner.blendMode = l.blend || (l.type === 'lightning' ? 'add' : 'normal');
    const w2 = n.w / 2 + 10, h2 = n.h / 2 + 10, clip = l.clip?.length >= 6 ? l.clip : l.holes?.length ? [-w2, -h2, w2, -h2, w2, h2, -w2, h2] : null;
    if (clip) { // manual mask, with holes cut out of it for the small fixes
      const g = new Graphics().poly(clip).fill(0xffffff);
      for (const hole of l.holes || []) if (hole.length >= 6) g.poly(hole).cut();
      holder.addChild(g); n.inner.mask = g;
    }
    nodes.set(l.id, n);
  }
  const loops = (id: string) => { let p = objOf(id)?.parent, i = 0; while (p && i++ < 50) { if (p === id) return true; p = objOf(p)?.parent; } return false; };
  for (const l of S.layers) { const p = l.parent && !loops(l.id) && nodes.get(l.parent); (p ? p.node : world).addChild(nodes.get(l.id).node); }
  for (const l of S.layers) {
    const m = l.mask && l.mask !== l.id && nodes.get(l.mask), h = nodes.get(l.id).node;
    if (m) { if (l.maskInvert && h.setMask) h.setMask({ mask: m.inner, inverse: true }); else h.mask = m.inner; }
  }
}

// ---------- render ----------
// The header's three choices: the shape of the stage, the export size, and the frame rate.
function applyFormat() {
  const pick = (id: string, list: [string, string][], value: string) => { const el = $(id); el.innerHTML = list.map(([v, l]) => `<option value="${esc(v)}"${v === value ? ' selected' : ''}>${esc(l)}</option>`).join(''); el.value = value; };
  pick('fmt', Object.keys(FORMATS).map((f) => [f, FORMAT_LABEL[f] || f]), S.format);
  const proof = S.format === 'proof', q = S.quality || '720p', [w, h] = dims();
  pick('quality', proof ? [['720p', '640×360']] : Object.keys(QUALITIES).map((k) => [k, `${QUALITY_LABEL[k] || k} · ${Math.round(w * QUALITIES[k])}×${Math.round(h * QUALITIES[k])}`]), proof ? '720p' : q);
  $('quality').disabled = proof;
  pick('fps', [...new Set([...LIMITS.exportFps, S.fps])].sort((a, b) => a - b).map((f) => [String(f), f + ' fps']), String(S.fps));
  // The toolbar says the format in a few words; the stage's foot says the size the export will have.
  const k = proof ? 1 : QUALITIES[q] || 1, size = `${Math.round(w * k)}×${Math.round(h * k)}`;
  $('formatLabel').textContent = proof ? `Proof · ${S.fps} fps` : `${FORMAT_LABEL[S.format] || S.format} · ${QUALITY_LABEL[q] || q} · ${S.fps} fps`;
  $('stageInfo').textContent = `${size} · ${S.fps} fps`;
  fit();
}
// Free canvas: fit the stage in the view (F); the wheel zooms around the cursor, dragging the pasteboard or middle-dragging pans.
function fit() {
  if (isOutput) { pendingOutputResize = true; return; }
  const v = $('stagebox'), [w, h] = dims();
  disp = Math.max(0.03, Math.min((v.clientWidth - 48) / w, (v.clientHeight - 48) / h));
  panX = (v.clientWidth - w * disp) / 2; panY = (v.clientHeight - h * disp) / 2;
  layoutView();
}
function layoutView() {
  if (isOutput) return;
  const v = $('stagebox');
  if (v.clientWidth !== viewW || v.clientHeight !== viewH) {
    viewW = v.clientWidth; viewH = v.clientHeight; app.renderer.resize(viewW, viewH);
    Object.assign(app.canvas.style, { width: viewW + 'px', height: viewH + 'px' });
  }
  viewC.scale.set(disp); viewC.position.set(panX, panY); draw();
  $('zoomPct').textContent = Math.round(disp * 100) + '%';
}
// Zoom buttons under the stage: around the middle of the view (the wheel zooms around the pointer).
function zoomTo(nd: number) {
  if (isOutput) return;
  const v = $('stagebox'), mx = v.clientWidth / 2, my = v.clientHeight / 2; nd = Math.min(8, Math.max(0.03, nd));
  panX = mx - ((mx - panX) * nd) / disp; panY = my - ((my - panY) * nd) / disp; disp = nd; layoutView();
}
// Export and proof sheets render the stage alone, at full size.
function setOutput(on: boolean, scale = 1) {
  isOutput = on;
  if (!on) {
    app.renderer.resize(app.renderer.width, app.renderer.height, 1); setRes(1); viewW = viewH = 0;
    if (pendingOutputResize) { pendingOutputResize = false; return fit(); }
    return layoutView();
  }
  const [w, h] = dims(); app.renderer.resize(w, h, scale); setRes(scale); viewW = viewH = 0; viewC.scale.set(1); viewC.position.set(0, 0);
}
// Output larger than the stage is the same picture drawn with more pixels: the renderer, the text and the effect
// passes all work at `scale` pixels to a stage pixel, so nothing is drawn small and stretched.
function setRes(scale: number) {
  setFxResolution(scale);
  const each = (c: any) => { if (c instanceof Text) c.resolution = scale; for (const f of c.filters || []) f.resolution = scale; for (const k of c.children || []) each(k); };
  each(world);
  for (const n of nodes.values()) if (n.filter) n.filter.resolution = scale;
  if (worldFilter) worldFilter.resolution = scale;
}
app.canvas.addEventListener('wheel', (e: WheelEvent) => {
  e.preventDefault();
  const r = app.canvas.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top, nd = Math.min(8, Math.max(0.03, disp * Math.exp(-e.deltaY * 0.0015)));
  panX = mx - ((mx - panX) * nd) / disp; panY = my - ((my - panY) * nd) / disp; disp = nd; layoutView();
}, { passive: false });
function draw(ui = true) {
  const [w, h] = dims(), director = ui && sel === 'camera';
  const c: any = director ? { ...ID } : { ...cam() };
  world.filters = null;
  if (!director) { // camera hit and move effects: shake and punch move the camera, the rest filter the whole picture
    const hc: any = hitsAt({ keys: [...S.camera.keys, ...(S.cuts || []).filter((q: any) => q.fx)] }, t), mv = movesAt(S.camera, t);
    if (mv.smear) hc.doubling = Math.max(hc.doubling || 0, mv.smear);
    if (mv.glitch) hc.glitch = Math.max(hc.glitch || 0, mv.glitch * 0.7);
    for (const [kd, e] of Object.entries(effectLinks(S, S.camera, t))) if (kd !== 'halftone') hc[kd] = Math.max(hc[kd] || 0, e);
    if (hc.shake) { const s = (hc.shake * 52) / c.zoom; c.x += (rnd(t * 60) - 0.5) * s; c.y += (rnd(t * 60 + 9) - 0.5) * s; }
    if (hc.punch) c.zoom *= 1 + hc.punch * 0.08;
    if (hc.glitch || hc.doubling || hc.flash || mv.halftone) { worldFilter ||= makeFx(); applyFx(worldFilter, mv.halftone ? { halftone: mv.halftone } : {}, hc, t, 99); world.filters = [worldFilter]; }
  }
  view = c;
  const cs = cutState(t);
  app.renderer.background.color = cs.bg || S.background;
  world.pivot.set(c.x, c.y); world.position.set(w / 2, h / 2); world.scale.set(c.zoom); world.rotation = (-c.rot * Math.PI) / 180;
  S.layers.forEach((l: any, i: number) => {
    const n = nodes.get(l.id); if (!n) return;
    let fx = l.fx || {};
    // pose = keys + ping-pong path + motion presets + links; reactions can hold its keys, hide it or throw it
    const tw = fx.twos ? Math.floor(t * 12) / 12 : t, re = reactAt(S, l, tw, trig), lt = re.lt;
    const v = poseAt(S, l, lt), hit: any = hitsAt(l, lt), mv = movesAt(l, lt);
    if (re.fx) { const e = hitsAt({ keys: [{ t: re.hitT, fx: re.fx }] }, tw)[re.fx]; if (e) hit[re.fx] = Math.max(hit[re.fx] || 0, e); }
    for (const [kd, e] of Object.entries(effectLinks(S, l, lt))) { // effect nodes wired to this layer's keyframes
      if (kd === 'halftone') fx = { ...fx, halftone: Math.max(fx.halftone || 0, e) }; else hit[kd] = Math.max(hit[kd] || 0, e);
    }
    if (mv.smear) hit.doubling = Math.max(hit.doubling || 0, mv.smear);
    if (mv.glitch) hit.glitch = Math.max(hit.glitch || 0, mv.glitch * 0.7);
    if (mv.halftone) fx = { ...fx, halftone: Math.max(fx.halftone || 0, mv.halftone) };
    let { x, y, rot, scale } = v;
    x += re.dx; y += re.dy; rot += re.drot;
    if (l.motion?.parallax) { x += c.x * l.motion.parallax; y += c.y * l.motion.parallax; }
    if (fx.float) { y += Math.sin(lt * Math.PI) * fx.float; rot += Math.sin(lt * Math.PI + 1) * fx.float * 0.06; }
    if (hit.shake) { x += (rnd(lt * 60 + i) - 0.5) * hit.shake * 40; y += (rnd(lt * 60 + i + 5) - 0.5) * hit.shake * 40; }
    if (hit.punch) scale *= 1 + hit.punch * 0.12;
    const isTop = !l.parent || !nodes.get(l.parent);
    if (isTop && !l.d3 && (v.z || c.rotX || c.rotY)) { const [px, py, f] = project3d(x, y, v.z, c); x = px; y = py; scale *= f; } // depth and the 3D camera
    const nd = n.node;
    const sx = valueAt(l, 'sx', lt), sy = valueAt(l, 'sy', lt); // squash and stretch (blinks, bounces)
    nd.position.set(x, y); nd.scale.set(scale * sx * (l.flipX ? -1 : 1), scale * sy * (l.flipY ? -1 : 1)); nd.rotation = (rot * Math.PI) / 180;
    nd.alpha = (n.bolt !== undefined ? v.opacity * (rnd(Math.floor(lt * 24) * 3 + i) > 0.2 ? 1 : 0.2) : v.opacity) * re.alpha;
    nd.visible = !l.hidden && cs.vis.get(l.id) !== false;
    if (l.views?.length) { // 3dden: show the drawing made for the nearest angle
      const ang = ((((v.rotY + (isTop ? c.rotY || 0 : 0)) % 360) + 540) % 360) - 180;
      const vw = l.views.reduce((a: any, b: any) => (Math.abs(b.at - ang) < Math.abs(a.at - ang) ? b : a)), vt = tex.get(vw.src);
      if (vt && n.inner.texture !== vt) n.inner.texture = vt;
      if (vw.flip) nd.scale.x *= -1;
    }
    if (n.parts) { // particles drift, fall, sway and spin, wrapping around their area
      const [vx, vy] = l.vel || [0, 120], [W, H] = l.area || [1400, 1400], wrap = (q: number, M: number) => (M ? ((((q + M / 2) % M) + M) % M) - M / 2 : q);
      n.parts.forEach((p: Sprite, j: number) => {
        const r = (k: number) => rnd(j * 13.37 + k * 7.1 + (l.seed || 1)), sp = 0.6 + r(1) * 0.8;
        p.position.set(wrap((r(2) - 0.5) * W + vx * sp * lt + Math.sin(lt * (1 + r(4)) + r(5) * 6) * (l.sway || 0), W), wrap((r(3) - 0.5) * H + vy * sp * lt, H));
        p.rotation = ((r(4) - 0.5) * (l.spin || 0) * lt * Math.PI) / 90;
      });
    }
    if (n.mesh) { // control pins, then smart-body bones, deform the mesh
      const m = n.mesh, pins = l.warp ? valueAt(l, 'pins', lt) : null;
      let src = m.rest;
      if (Array.isArray(pins)) { warp(m.rest, n.w, n.h, l.warp, pins, m.tmp); src = m.tmp; }
      if (m.W && l.rig?.joints) skin(src, l.rig.joints, (valueAt(l, 'bend', lt) as any) || [], m.W, m.out); else m.out.set(src);
      if (l.d3 && isTop) { card3d(l, n, m.out, x, y, v.z, scale, rot, v, c); nd.position.set(0, 0); nd.scale.set(1); nd.rotation = 0; } else n.quad = null;
      m.buf.data.set(m.out); m.buf.update();
    }
    if (n.blobs) n.blobs.forEach((b: Sprite, j: number) => {
      const sp = (l.speed || 0.35) * Math.PI * 2;
      b.position.set(Math.sin(lt * sp * (0.6 + rnd(j)) + rnd(j + 1) * 6) * n.w * 0.36, Math.cos(lt * sp * (0.5 + rnd(j + 2)) + rnd(j + 3) * 6) * n.h * 0.36);
    });
    const tint = valueAt(l, 'tint', lt) as any;
    if (tint) n.inner.tint = tint;
    if (n.bolt !== undefined && v.opacity > 0) strike(l, n, lt);
    if (n.text) {
      const full = fmtText(l, lt), start = l.typeAt ?? l.keys[0]?.t ?? 0;
      let shown = full;
      if (l.cps) {
        const k = Math.max(0, Math.floor((lt - start) * l.cps));
        shown = full.slice(0, k);
        if (l.decode && k < full.length && lt >= start) shown += [...full.slice(k)].map((ch, j) => (ch === ' ' ? ' ' : GLYPHS[Math.floor(rnd(Math.floor(lt * 24) * 31 + j) * GLYPHS.length)])).join('');
      }
      if (n.text.text !== shown) n.text.text = shown;
    }
    const reveal = valueAt(l, 'reveal', lt), hue = valueAt(l, 'hue', lt), sat = valueAt(l, 'sat', lt), bright = valueAt(l, 'bright', lt);
    if (l.fx || l.key || reveal < 1 || hue || sat !== 1 || bright !== 1 || re.fx || l.keys.some((k: any) => k.fx || k.move || k.use)) {
      n.filter ||= makeFx(); nd.filters = applyFx(n.filter, fx, hit, lt, i * 17, { reveal, key: l.key, hue, sat, bright }) ? [n.filter] : null;
    }
    else nd.filters = null;
  });
  overlay.clear(); paste.clear();
  if (ui) { // dim the pasteboard around the frame, then the editing overlay
    const B = 20000;
    paste.rect(-B, -B, w + 2 * B, B).rect(-B, h, w + 2 * B, B).rect(-B, 0, B, h).rect(w, 0, B, h).fill({ color: UI.paste, alpha: 0.72 });
    paste.rect(0, 0, w, h).stroke({ width: 1.5 / disp, color: UI.edge });
    drawOverlay(director);
  }
  app.renderer.render(app.stage);
}
function box(l: any) {
  const n = nodes.get(l.id), w2 = Math.max(n.w, n.group ? 60 : 0) / 2, h2 = Math.max(n.h, n.group ? 60 : 0) / 2;
  // groups and point shapes: wrap what is actually drawn, not a box around the origin
  const b = (n.group || l.points) && n.node.getLocalBounds(), fitB = b && isFinite(b.minX) && b.maxX > b.minX;
  const loc = fitB ? [[b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY]] : [[-w2, -h2], [w2, -h2], [w2, h2], [-w2, h2]];
  const c = n.quad ? [0, 1, 2, 3].map((i) => toStage(world, n.quad[2 * i], n.quad[2 * i + 1])) : loc.map(([x, y]) => toStage(n.node, x, y));
  const mx = (c[0][0] + c[1][0]) / 2, my = (c[0][1] + c[1][1]) / 2, cx = (c[0][0] + c[2][0]) / 2, cy = (c[0][1] + c[2][1]) / 2;
  const d = Math.hypot(mx - cx, my - cy) || 1, off = 40 / disp;
  return { c, top: [mx, my], rh: [mx + ((mx - cx) / d) * off, my + ((my - cy) / d) * off] };
}
function areaRect() { // camera box, locked to the stage shape
  const [W, H] = dims(), [ax, ay, bx, by] = area!;
  let w = Math.abs(bx - ax), h = Math.abs(by - ay);
  if (w * H > h * W) h = (w * H) / W; else w = (h * W) / H;
  return { x: ax + (Math.sign(bx - ax) || 1) * (w / 2), y: ay + (Math.sign(by - ay) || 1) * (h / 2), zoom: W / Math.max(w, 1), rot: 0, w };
}
function drawOverlay(director: boolean) {
  const s = 1 / disp, X = camXf();
  const rect = (x0: number, y0: number, x1: number, y1: number, color: number, width = 2) =>
    overlay.poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]].flatMap(([x, y]) => X.fwd(x, y))).stroke({ width: width * s, color });
  if (director) { // whole scene, with every camera shot drawn as a frame
    const [W, H] = dims();
    const frame = (c: any, color: number, alpha: number, width: number) => {
      const hw = W / c.zoom / 2, hh = H / c.zoom / 2, a = (c.rot * Math.PI) / 180;
      overlay.poly([[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].flatMap(([x, y]) => X.fwd(c.x + Math.cos(a) * x - Math.sin(a) * y, c.y + Math.sin(a) * x + Math.cos(a) * y))).stroke({ width: width * s, color, alpha });
    };
    for (const k of S.camera.keys) frame(stateAt(S.camera, CAM_PROPS, k.t), UI.grey, 0.55, 2);
    frame(cam(), UI.accent, 1, 4);
    if (area) frame(areaRect(), 0xffffff, 1, 3);
    return;
  }
  for (const a of S.ai || []) if (a.status !== 'done') for (const q of a.rects || (a.rect ? [a.rect] : [])) rect(q[0], q[1], q[0] + q[2], q[1] + q[3], UI.warn, 3);
  for (const q of pendingRects) rect(q[0], q[1], q[2], q[3], UI.warn, 2);
  if (aiBox) rect(aiBox[0], aiBox[1], aiBox[2], aiBox[3], boxMode === 'var' ? UI.grey : boxMode === 'desc' ? UI.ok : 0xffffff, 2);
  const l = S.layers.find((x: any) => x.id === sel); if (!l || !nodes.get(l.id) || l.hidden) return;
  const P = parentOf(l), n = nodes.get(l.id);
  if (pen?.pts.length) { // pen in progress
    const space = pen.mode === 'path' ? P : n.node, pts: number[] = [];
    for (let i = 0; i < pen.pts.length; i += 2) pts.push(...toStage(space, pen.pts[i], pen.pts[i + 1]));
    if (pts.length >= 4) overlay.poly(pts, pen.mode === 'clip' || pen.mode === 'hole').stroke({ width: 2 * s, color: UI.warn });
    for (let i = 0; i < pts.length; i += 2) overlay.circle(pts[i], pts[i + 1], 5 * s).fill(UI.warn);
  }
  if (l.path?.pts?.length >= 4) { // ping-pong path and its points
    overlay.poly(pathPoints(l.path.pts).flatMap(([x, y]) => toStage(P, x, y)), false).stroke({ width: 2 * s, color: UI.warn, alpha: 0.8 });
    for (let i = 0; i < l.path.pts.length; i += 2) { const [x, y] = toStage(P, l.path.pts[i], l.path.pts[i + 1]); overlay.circle(x, y, 6 * s).fill(UI.warn); }
  }
  if (n.mesh && l.warp) for (const [x, y] of pinPts(l, n)) overlay.circle(x, y, 7 * s).fill(UI.grey).stroke({ width: 2 * s, color: 0xffffff });
  if (n.mesh && l.rig?.joints?.length >= 2) {
    const pj = posedJoints(l, n);
    overlay.poly(pj.flat(), false).stroke({ width: 4 * s, color: UI.accent });
    for (const [x, y] of pj) overlay.circle(x, y, 7 * s).fill(0xffffff).stroke({ width: 2 * s, color: UI.accent });
  }
  if (l.keys.some((k: any) => k.x !== undefined || k.y !== undefined)) { // motion path, drawn through the parent
    const pts: number[] = [];
    for (let i = 0; i <= 80; i++) { const v = stateAt(l, LAYER_PROPS, (S.duration * i) / 80); pts.push(...toStage(P, v.x, v.y)); }
    overlay.poly(pts, false).stroke({ width: 2 * s, color: UI.grey, alpha: 0.7 });
    for (const k of l.keys) if (k.x !== undefined || k.y !== undefined) { const v = stateAt(l, LAYER_PROPS, k.t); const [px, py] = toStage(P, v.x, v.y); overlay.circle(px, py, 6 * s).fill(UI.grey); }
  }
  const { c, top, rh } = box(l), col = l.lock ? UI.dim : l.type === 'group' ? UI.strong : UI.accent;
  overlay.poly(c.flat()).stroke({ width: 2 * s, color: col });
  if (l.lock) return;
  for (const [x, y] of c) overlay.rect(x - 7 * s, y - 7 * s, 14 * s, 14 * s).fill(0xffffff).stroke({ width: 2 * s, color: col });
  overlay.moveTo(top[0], top[1]).lineTo(rh[0], rh[1]).stroke({ width: 2 * s, color: col });
  overlay.circle(rh[0], rh[1], 8 * s).fill(col);
  const [ox, oy] = toStage(n.node, 0, 0); // the pivot it turns and scales around (C centres it)
  overlay.circle(ox, oy, 6 * s).stroke({ width: 2 * s, color: 0xffffff }).moveTo(ox - 10 * s, oy).lineTo(ox + 10 * s, oy).moveTo(ox, oy - 10 * s).lineTo(ox, oy + 10 * s).stroke({ width: 1.5 * s, color: 0xffffff });
}
// Quick centre (C): move a layer's pivot to the middle of what it draws, without moving anything on screen.
async function centerOrigin(o: any) {
  const n = nodes.get(o.id); if (!n || (!o.points && o.type !== 'group')) return status('Images, text and blocks already turn around their middle');
  const b = n.node.getLocalBounds(); if (!isFinite(b.minX)) return;
  const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
  if (Math.abs(cx) < 0.5 && Math.abs(cy) < 0.5) return status('Already centred');
  snapshot();
  if (o.points) o.points = o.points.map((v: number, i: number) => Math.round(v - (i % 2 ? cy : cx)));
  else for (const q of S.layers) if (q.parent === o.id) for (const k of [q, ...q.keys]) { if (k.x !== undefined || k === q) k.x = Math.round((k.x || 0) - cx); if (k.y !== undefined || k === q) k.y = Math.round((k.y || 0) - cy); }
  const v = stateAt(o, LAYER_PROPS, t), a = (v.rot * Math.PI) / 180, dx = (Math.cos(a) * cx - Math.sin(a) * cy) * v.scale, dy = (Math.sin(a) * cx + Math.cos(a) * cy) * v.scale;
  for (const k of [o, ...o.keys]) { if (k.x !== undefined || k === o) k.x = Math.round((k.x || 0) + dx); if (k.y !== undefined || k === o) k.y = Math.round((k.y || 0) + dy); }
  await syncNodes(); changed(); status('Pivot centred: it now turns and scales around its middle');
}

// Warp pins on the stage (rest grid + keyed offsets) and the posed bone chain, for drawing and dragging.
function pinPts(l: any, n: any) {
  const g = l.warp, pins: number[] = (valueAt(l, 'pins', t) as any) || [], out: number[][] = [];
  for (let y = 0; y <= g; y++) for (let x = 0; x <= g; x++) { const k = 2 * (y * (g + 1) + x); out.push(toStage(n.node, (x / g - 0.5) * n.w + (pins[k] || 0), (y / g - 0.5) * n.h + (pins[k + 1] || 0))); }
  return out;
}
function posedJoints(l: any, n: any) {
  const J = l.rig.joints, b: number[] = (valueAt(l, 'bend', t) as any) || [], out = [J[0]];
  let ang = 0;
  for (let i = 0; i < J.length - 1; i++) {
    ang += ((b[i] || 0) * Math.PI) / 180;
    const [jx, jy] = J[i], [qx, qy] = out[i], [nx, ny] = J[i + 1], c = Math.cos(ang), s = Math.sin(ang);
    out.push([qx + c * (nx - jx) - s * (ny - jy), qy + s * (nx - jx) + c * (ny - jy)]);
  }
  return out.map(([x, y]: number[]) => toStage(n.node, x - n.w / 2, y - n.h / 2));
}
// Pens: clip (manual mask), hole (closer mask), path (ping pong), bones (smart body).
function startPen(mode: 'clip' | 'hole' | 'path' | 'bones') {
  if (!isLayerSel()) return status('Select a layer first');
  pen = { mode, pts: [] }; status(`${mode} pen: click points on the stage, Enter to finish, Esc to cancel`);
}
async function commitPen() {
  const o = objOf(sel), p = pen!; pen = null;
  if (!o || p.pts.length < (p.mode === 'path' || p.mode === 'bones' ? 4 : 6)) { status('Pen cancelled: not enough points'); return draw(); }
  snapshot();
  if (p.mode === 'clip') o.clip = p.pts;
  if (p.mode === 'hole') (o.holes ||= []).push(p.pts);
  if (p.mode === 'path') o.path = { pts: p.pts, t: [+t.toFixed(2), +Math.min(S.duration, t + 2).toFixed(2)], ease: 'inOut' };
  if (p.mode === 'bones') { const n = nodes.get(o.id), joints: number[][] = []; for (let i = 0; i < p.pts.length; i += 2) joints.push([Math.round(p.pts[i] + n.w / 2), Math.round(p.pts[i + 1] + n.h / 2)]); o.rig = { joints, soft: 40 }; }
  await syncNodes(); changed(); status(`${p.mode} saved`);
}
// Cut out background: flood-fill the background colour inward from the image edges. It stops at the line art,
// so a white robe inside the outlines survives (a colour key would erase it), then saves a transparent copy.
async function cutoutBg(o: any, tol = 22) {
  const bm = await bitmapFor(o.src); if (!bm) return status('No image on this layer');
  const W = bm.width, H = bm.height, c = new OffscreenCanvas(W, H), g = c.getContext('2d')!;
  g.drawImage(bm, 0, 0);
  const img = g.getImageData(0, 0, W, H), d = img.data, seen = new Uint8Array(W * H), q: number[] = [], [r0, g0, b0] = [d[0], d[1], d[2]];
  const near = (i: number) => Math.abs(d[i * 4] - r0) + Math.abs(d[i * 4 + 1] - g0) + Math.abs(d[i * 4 + 2] - b0) < tol * 3;
  for (let x = 0; x < W; x++) q.push(x, (H - 1) * W + x);
  for (let y = 0; y < H; y++) q.push(y * W, y * W + W - 1);
  while (q.length) {
    const i = q.pop()!; if (seen[i] || !near(i)) continue;
    seen[i] = 1; d[i * 4 + 3] = 0;
    const x = i % W;
    if (x > 0) q.push(i - 1); if (x < W - 1) q.push(i + 1); if (i >= W) q.push(i - W); if (i < W * (H - 1)) q.push(i + W);
  }
  for (let i = 0; i < W * H; i++) if (!seen[i] && ((i % W > 0 && seen[i - 1]) || (i % W < W - 1 && seen[i + 1]) || seen[i - W] || seen[i + W])) d[i * 4 + 3] = 140; // soften the edge
  g.putImageData(img, 0, 0);
  const src = await upload(`assets/${o.id}-cutout.png`, await c.convertToBlob({ type: 'image/png' }));
  snapshot(); o.src = src; delete o.key;
  bitmaps.delete(src); alphas.delete(src); tex.delete(src);
  await syncNodes(); changed(); status('Background cut out: ' + src);
}
// Context select: measure the object in a box so agents know its geometry and colours without looking at the image.
function describeAt(r: number[]) {
  const part = cropAt(r); if (!part) return;
  const l = objOf(part.parent); alphaAt(l, 0, 0);
  const d = alphas.get(l.src); if (!d) return;
  const [cx0, cy0, cw, ch] = part.crop, hist = new Map<number, number>();
  let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  for (let y = cy0; y < cy0 + ch; y++) for (let x = cx0; x < cx0 + cw; x++) {
    const i = (y * d.width + x) * 4; if (d.data[i + 3] < 128) continue;
    n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    const q = ((d.data[i] >> 4) << 8) | ((d.data[i + 1] >> 4) << 4) | (d.data[i + 2] >> 4); hist.set(q, (hist.get(q) || 0) + 1);
  }
  if (!n) return status('Nothing opaque in that box');
  const mx = sx / n, my = sy / n, vx = sxx / n - mx * mx, vy = syy / n - my * my, cv = sxy / n - mx * my, tr = Math.sqrt(((vx - vy) / 2) ** 2 + cv * cv);
  const hex = (q: number) => '#' + [q >> 8, (q >> 4) & 15, q & 15].map((v) => ((v << 4) | 8).toString(16).padStart(2, '0')).join('');
  const name = prompt('Name this object (optional: add a description after a colon)', ''); if (name === null) return;
  const [nm, ...desc] = (name.trim() || 'object').split(':');
  snapshot();
  (S.objects ||= []).push({ id: 'obj-' + ((S.objects?.length || 0) + 1), name: nm.trim(), layer: l.id, bounds: [x0, y0, x1 - x0 + 1, y1 - y0 + 1], centre: [Math.round(mx), Math.round(my)],
    fill: +(n / ((x1 - x0 + 1) * (y1 - y0 + 1))).toFixed(2), axis: Math.round((0.5 * Math.atan2(2 * cv, vx - vy) * 180) / Math.PI), stretch: +Math.sqrt(((vx + vy) / 2 + tr) / Math.max((vx + vy) / 2 - tr, 1e-6)).toFixed(2),
    colours: [...hist].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([q, c]) => `${hex(q)} ${Math.round((c / n) * 100)}%`), ...(desc.length ? { note: desc.join(':').trim() } : {}) });
  changed(); status(`Measured "${nm.trim()}": see Objects in summary.md`);
}

// ---------- editing ----------
// Auto-key: once something has keyframes, edits write a key at the playhead (like After Effects' stopwatch).
function setProps(o: any, v: any, forceKey = false) {
  if (forceKey || o.keys.length) {
    let k = o.keys.find((k: any) => Math.abs(k.t - t) < 0.001);
    if (!k) { // a new key starts as a copy of the previous one (same properties, values at the playhead), so it morphs on from there
      const prev = [...o.keys].reverse().find((q: any) => q.t < t) || o.keys[0], props = o === S.camera ? CAM_PROPS : LAYER_PROPS, now = stateAt(o, props, t);
      k = { t: +t.toFixed(3), ...r3(Object.fromEntries(props.filter((p) => prev?.[p] !== undefined).map((p) => [p, now[p]]))) };
      o.keys.push(k); sortKeys(o);
    }
    Object.assign(k, v); selKey = o.keys.indexOf(k);
  } else Object.assign(o, v);
  draw(); renderInspector();
}
// Camera shot from a dragged box: a key at the playhead, plus a hold key `camMove` seconds earlier so the move takes that long.
function frameShot(r: any) {
  const o = S.camera, t0 = Math.max(0, t - camMove), hold = r3(stateAt(o, CAM_PROPS, t0));
  snapshot();
  if (camMove > 0 && t0 < t - 0.001 && !o.keys.some((k: any) => k.t > t0 - 0.001 && k.t < t - 0.001)) { o.keys.push({ t: +t0.toFixed(3), ...hold }); sortKeys(o); }
  setProps(o, { x: Math.round(r.x), y: Math.round(r.y), zoom: +r.zoom.toFixed(3) }, true);
  changed(); status('Camera shot keyed at ' + t.toFixed(2) + 's');
}
// Clickable layers under a stage point, top first. Locked layers, masks, groups, lightning,
// transparent pixels and areas outside a clip polygon let clicks through.
function layersAt(X: number, Y: number) {
  const masks = new Set(S.layers.map((l: any) => l.mask).filter(Boolean)), out: any[] = [];
  for (let i = S.layers.length - 1; i >= 0; i--) {
    const l = S.layers[i], n = nodes.get(l.id);
    if (!n || l.hidden || l.lock || l.bg || n.group || n.parts || n.bolt !== undefined || masks.has(l.id) || !n.node.visible) continue; // backgrounds are click-through too
    const [x, y] = toLocal(n.node, X, Y);
    if (n.quad) { if (inPoly(x, y, n.quad)) out.push(l); continue; } // 3D card: its projected outline
    if (Math.abs(x) > n.w / 2 || Math.abs(y) > n.h / 2) continue;
    if (l.clip && !inPoly(x, y, l.clip)) continue;
    if (!n.text && !n.solid && alphaAt(l, x + n.w / 2, y + n.h / 2) < 16) continue;
    out.push(l);
  }
  return out;
}
// The image part under a box (world coords) as a cropped layer spec, parented to its source so it follows it.
function cropAt(r: number[]) {
  const X = camXf(), [cx, cy] = X.fwd((r[0] + r[2]) / 2, (r[1] + r[3]) / 2), l = layersAt(cx, cy).find((q) => !q.type);
  if (!l) { status('No image layer under that box'); return null; }
  const n = nodes.get(l.id);
  const loc = [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]].map(([wx, wy]) => { const [sx, sy] = X.fwd(wx, wy), [x, y] = toLocal(n.node, sx, sy); return [x + n.w / 2, y + n.h / 2]; });
  const xs = loc.map((p) => p[0]), ys = loc.map((p) => p[1]);
  const x0 = Math.max(0, Math.floor(Math.min(...xs))), x1 = Math.min(n.w, Math.ceil(Math.max(...xs))), y0 = Math.max(0, Math.floor(Math.min(...ys))), y1 = Math.min(n.h, Math.ceil(Math.max(...ys)));
  if (x1 - x0 < 4 || y1 - y0 < 4) { status('That box is outside the image'); return null; }
  return { id: uid(l.id + '-part'), name: l.name + ' part', src: l.src, parent: l.id, crop: [(l.crop?.[0] || 0) + x0, (l.crop?.[1] || 0) + y0, x1 - x0, y1 - y0],
    x: Math.round((x0 + x1) / 2 - n.w / 2), y: Math.round((y0 + y1) / 2 - n.h / 2), keys: [], skill: 'Cut from ' + l.name } as any;
}
async function addPart(part: any, how = 'cut out') {
  snapshot();
  S.layers.splice(S.layers.findIndex((q: any) => q.id === part.parent) + 1, 0, part); sel = part.id; selKey = null;
  await syncNodes(); changed(); status(`New layer: ${part.name} (${how}), parented to its source`);
}
function aiRequest(r: number[] | null, layer?: string, preset = '') {
  const ask = prompt(r ? 'What should the AI do with this area?\n(Leave empty to cut it into its own layer.)' : 'What should the AI do?', preset);
  if (ask === null) return draw();
  if (!ask.trim()) { const part = r && cropAt(r); return part ? addPart(part) : undefined; }
  snapshot();
  const a: any = { id: 'ai-' + ((S.ai?.length || 0) + 1), t: +t.toFixed(2), ask: ask.trim(), status: 'open' };
  if (layer) a.layer = layer;
  if (r) { // multi select: every Shift-marked box plus this one, one instruction for all
    const all = [...pendingRects, r].map((q) => [Math.round(Math.min(q[0], q[2])), Math.round(Math.min(q[1], q[3])), Math.round(Math.abs(q[2] - q[0])), Math.round(Math.abs(q[3] - q[1]))]);
    if (all.length > 1) a.rects = all; else a.rect = all[0];
    const f = all[0], [X, Y] = camXf().fwd(f[0] + f[2] / 2, f[1] + f[3] / 2), under = layersAt(X, Y)[0];
    if (under && !layer) a.layer = under.id;
  }
  pendingRects = [];
  (S.ai ||= []).push(a); changed(); status(`Saved ${a.id}: the agent sees it in summary.md`);
}
// The image change skill: show the boxed area in every variant, the pick becomes a layer.
const vars = mk('div', { id: 'vars' });
document.body.append(vars);
function showVariations(r: number[]) {
  const part = cropAt(r), base = part && tex.get(part.src); if (!part || !base) return;
  const t2 = new Texture({ source: base.source, frame: new Rectangle(part.crop[0], part.crop[1], part.crop[2], part.crop[3]) });
  vars.innerHTML = '<h3>Pick a variation</h3><div class="vgrid"></div><div class="vbar"><button data-v="ai">Ask AI to redraw this area…</button><button data-v="x">Cancel</button></div>';
  const grid = vars.querySelector('.vgrid');
  VARIANTS.forEach(([name, desc, v], i) => {
    const c = new Container(), sp = new Sprite(t2); sp.anchor.set(0.5);
    if (v.tint) sp.tint = v.tint;
    if (v.flipX) sp.scale.x = -1;
    c.addChild(sp);
    if (v.fx) { const f = makeFx(); applyFx(f, v.fx, v.fx.glitch ? { glitch: v.fx.glitch } : {}, 0.37, 7); c.filters = [f]; }
    const cv = app.renderer.extract.canvas({ target: c }) as HTMLCanvasElement;
    c.destroy({ children: true });
    const card = mk('div', { className: 'vcard', title: desc }); card.dataset.v = String(i); card.append(cv, mk('span', { textContent: name })); grid.append(card);
  });
  vars.onclick = (e: any) => {
    const v = e.target.closest('[data-v]')?.dataset.v; if (v === undefined) return;
    vars.style.display = 'none';
    if (v === 'ai') return aiRequest(r, part.parent, 'Draw 4 variations of this area in my style (Spider-Verse, halftone, red/cyan doubling). Save them to assets/ and add each as a layer parented here.');
    if (v === 'x') return;
    const [name, , spec] = VARIANTS[+v];
    addPart({ ...part, name: `${part.name} · ${name}`, ...spec }, name);
  };
  vars.style.display = 'block';
}
function select(id: string | null) { sel = id; selKey = null; renderUI(); }
let drag: any = null;
const stagePt = (e: { clientX: number; clientY: number }) => { const r = app.canvas.getBoundingClientRect(); return [(e.clientX - r.left - panX) / disp, (e.clientY - r.top - panY) / disp]; };
app.canvas.addEventListener('pointerdown', (e: PointerEvent) => {
  if (e.button === 1) { e.preventDefault(); panDrag = { x: e.clientX, y: e.clientY, px: panX, py: panY }; return; } // middle-drag pans
  if (e.button !== 0) return;
  const [X, Y] = stagePt(e), s = 1 / disp;
  app.canvas.setPointerCapture(e.pointerId);
  if (pen) { // pen point: in the layer's own space (path: its parent's space)
    const space = pen.mode === 'path' ? parentOf(objOf(sel)) : nodes.get(sel!)?.node;
    if (space) { const [x, y] = toLocal(space, X, Y); pen.pts.push(Math.round(x), Math.round(y)); draw(); }
    return;
  }
  if (boxMode) { const [x, y] = camXf().inv(X, Y); aiBox = [x, y, x, y]; return; }
  if (sel === 'camera') { const [x, y] = camXf().inv(X, Y); area = [x, y, x, y]; return; }
  const cur = S.layers.find((x: any) => x.id === sel);
  let mode: string | null = null;
  if (cur && !cur.lock && !cur.hidden && nodes.get(cur.id)) {
    const { c, rh } = box(cur), cn = nodes.get(cur.id), pin = cn.mesh && cur.warp ? pinPts(cur, cn).findIndex(([px, py]) => Math.hypot(X - px, Y - py) < 12 * s) : -1;
    if (pin >= 0) mode = 'pin:' + pin;
    else if (Math.hypot(X - rh[0], Y - rh[1]) < 14 * s) mode = 'rot';
    else if (c.some(([cx, cy]) => Math.hypot(X - cx, Y - cy) < 14 * s)) mode = 'scale';
    else if (cur.type === 'group' || cur.type === 'lightning') { const [lx, ly] = toLocal(nodes.get(cur.id).node, X, Y); if (Math.abs(lx) < 30 && Math.abs(ly) < 30) mode = 'move'; }
  }
  if (!mode) {
    const hits = layersAt(X, Y);
    if (!hits.length) { panDrag = { x: e.clientX, y: e.clientY, px: panX, py: panY, deselect: true }; return; } // empty space: drag pans, click deselects
    const hit = e.altKey && hits.includes(cur) ? hits[(hits.indexOf(cur) + 1) % hits.length] : hits[0]; // Alt+click: next layer down
    if (hit.id !== sel) select(hit.id);
    mode = 'move';
  }
  const L = objOf(sel); snapshot();
  drag = { mode, L, P: parentOf(L), s0: stateAt(L, LAYER_PROPS, t), X, Y, pins0: (valueAt(L, 'pins', t) as any) || new Array(2 * ((L.warp || 0) + 1) ** 2).fill(0) };
});
app.canvas.addEventListener('pointermove', (e: PointerEvent) => {
  if (panDrag) {
    const dx = e.clientX - panDrag.x, dy = e.clientY - panDrag.y;
    if (Math.hypot(dx, dy) > 3) panDrag.moved = true;
    panX = panDrag.px + dx; panY = panDrag.py + dy; return layoutView();
  }
  const [X, Y] = stagePt(e);
  if (aiBox || area) { const [x, y] = camXf().inv(X, Y), b = (aiBox || area)!; b[2] = x; b[3] = y; draw(); return; }
  if (!drag) return;
  const { mode, L, P, s0 } = drag, [ax, ay] = toLocal(P, drag.X, drag.Y), [bx, by] = toLocal(P, X, Y); // in the parent's space
  if (mode.startsWith('pin:')) { // stretch: move one warp pin, keyed at the playhead
    const i = +mode.slice(4), nd = nodes.get(L.id).node, [lx0, ly0] = toLocal(nd, drag.X, drag.Y), [lx1, ly1] = toLocal(nd, X, Y), pins = [...drag.pins0];
    pins[2 * i] = Math.round((pins[2 * i] || 0) + lx1 - lx0); pins[2 * i + 1] = Math.round((pins[2 * i + 1] || 0) + ly1 - ly0);
    return setProps(L, { pins }, true);
  }
  if (mode === 'move') setProps(L, { x: Math.round(s0.x + bx - ax), y: Math.round(s0.y + by - ay) });
  if (mode === 'scale') setProps(L, { scale: +((s0.scale * Math.hypot(bx - s0.x, by - s0.y)) / (Math.hypot(ax - s0.x, ay - s0.y) || 1)).toFixed(3) });
  if (mode === 'rot') {
    let rot = s0.rot + ((Math.atan2(by - s0.y, bx - s0.x) - Math.atan2(ay - s0.y, ax - s0.x)) * 180) / Math.PI;
    if (e.shiftKey) rot = Math.round(rot / 15) * 15;
    setProps(L, { rot: +rot.toFixed(1) });
  }
});
app.canvas.addEventListener('pointerup', (e: PointerEvent) => {
  if (panDrag) { const p = panDrag; panDrag = null; if (p.deselect && !p.moved) select(null); return; }
  if (aiBox) {
    const r = aiBox, m = boxMode; aiBox = null;
    if (Math.hypot(r[2] - r[0], r[3] - r[1]) < 20) return draw();
    if (m === 'ai' && e.shiftKey) { pendingRects.push(r); status(`${pendingRects.length} areas marked. Draw the last one without Shift to give one instruction for all.`); return draw(); }
    setBoxMode(null);
    return m === 'var' ? showVariations(r) : m === 'desc' ? describeAt(r) : aiRequest(r);
  }
  if (area) { const r = areaRect(); area = null; return r.w > 30 ? frameShot(r) : draw(); }
  if (drag) { drag = null; changed(); }
});
function setBoxMode(m: 'ai' | 'var' | 'desc' | null) {
  boxMode = m;
  for (const [id, k] of [['aiSel', 'ai'], ['varSel', 'var'], ['descSel', 'desc']]) { const b = $(id); b.classList.toggle('on', m === k); b.setAttribute('aria-pressed', String(m === k)); }
  status(m === 'ai' ? 'AI select: drag a box over the part you want changed (hold Shift to mark several)' : m === 'var' ? 'Variations: drag a box over part of an image' : m === 'desc' ? 'Describe: box an object to measure it' : '');
}

// ---------- right-click: every action here is a skill from SKILLS ----------
const menu = mk('div', { id: 'menu' });
document.body.append(menu);
const closeMenu = () => (menu.style.display = 'none');
const addLayer = async (l: any) => { S.layers.push({ keys: [], ...l }); sel = l.id; selKey = null; await syncNodes(); };
// Every action for the current selection, as [label, description, run]: the right-click menu and the search bar share it.
function menuItems() {
  const o = objOf(sel), items: [string, string, () => any][] = [], isLayer = isLayerSel() && !!o;
  const sec = (title: string) => items.push(['#' + title, '', () => {}]);
  const add = (label: string, desc: string, fn: () => any) => items.push([label, desc, fn]);
  if (isLayer) {
    sec('Layer');
    add('Flip horizontal', skillDesc('flipX'), () => (o.flipX = !o.flipX || undefined));
    add('Flip vertical', skillDesc('flipY'), () => (o.flipY = !o.flipY || undefined));
    add('Duplicate', 'Copy this layer with its keys, style and sounds.', async () => { const c = JSON.parse(JSON.stringify(o)); c.id = uid(o.id); c.name = o.name + ' copy'; S.layers.splice(S.layers.indexOf(o) + 1, 0, c); sel = c.id; await syncNodes(); });
    add('Centre', 'Move to the middle of its parent.', () => setProps(o, { x: 0, y: 0 }));
    add('Centre pivot (C)', 'Make it turn and scale around its middle, without moving it.', () => centerOrigin(o));
    add('Fit to stage', 'Scale so it fills the frame.', () => { const n = nodes.get(o.id), [W, H] = dims(); if (n.w) setProps(o, { scale: +Math.max(W / n.w, H / n.h).toFixed(3) }); });
    add('Bring to front', '', async () => { S.layers.splice(S.layers.indexOf(o), 1); S.layers.push(o); await syncNodes(); });
    add('Send to back', '', async () => { S.layers.splice(S.layers.indexOf(o), 1); S.layers.unshift(o); await syncNodes(); });
    add('Reset transform', 'Scale 1, no rotation, full opacity.', () => setProps(o, { scale: 1, rot: 0, opacity: 1 }));
    add(o.blend === 'screen' ? 'Blend: normal' : 'Blend: screen', skillDesc('blend'), async () => { o.blend = o.blend === 'screen' ? undefined : 'screen'; await syncNodes(); });
    add(o.lock ? 'Unlock' : 'Lock (do not touch)', skillDesc('lock'), () => (o.lock = !o.lock || undefined));
    add('Put in a new group', skillDesc('group'), async () => { const g = uid('group'); S.layers.splice(S.layers.indexOf(o), 0, { id: g, name: 'Group', type: 'group', x: o.x || 0, y: o.y || 0, keys: [] }); o.x = 0; o.y = 0; o.parent = g; await syncNodes(); });
    sec('Smart mask and control');
    add(`${o.key ? '✓ ' : ''}Smart mask: remove background colour`, skillDesc('key'), () => {
      if (o.key || !bitmaps.get(o.src)) return (o.key = undefined);
      alphaAt(o, 0, 0); const d = alphas.get(o.src)!; // sample the top-left corner
      o.key = { color: '#' + [0, 1, 2].map((k) => d.data[k].toString(16).padStart(2, '0')).join(''), tol: 0.12, soft: 0.06 };
    });
    if (!o.type) add('Cut out background (from the edges)', skillDesc('cutout'), () => cutoutBg(o));
    add('Clip pen (draw a mask)', skillDesc('pen'), () => startPen('clip'));
    add('Hole pen (fix small mask mistakes)', skillDesc('holes'), () => startPen('hole'));
    if (o.mask) add(o.maskInvert ? 'Mask: normal' : 'Mask: invert', skillDesc('maskInvert'), async () => { o.maskInvert = !o.maskInvert || undefined; await syncNodes(); });
    if (!o.type) add(o.warp ? 'Remove warp pins' : 'Warp pins (stretch like a vector)', skillDesc('warp'), async () => { o.warp = o.warp ? undefined : 3; if (!o.warp) o.keys.forEach((k: any) => delete k.pins); await syncNodes(); });
    if (!o.type) add('Bone pen (smart body)', skillDesc('rig'), () => startPen('bones'));
    if (o.rig) add('Ask AI to fix this pose (rescan)', 'The AI looks at the bent pose and fixes stretched or broken areas around the joints.', () => aiRequest(null, o.id, 'Rescan this layer in its current pose and fix any stretched or broken areas around the joints (redraw, or adjust the rig and flesh softness).'));
    sec('Ping pong, links and fades');
    add('Path pen (ping pong)', skillDesc('path'), () => startPen('path'));
    if (o.path) add(o.react ? 'Edit reactions…' : 'React: things it passes come alive…', skillDesc('react'), () => {
      const ids = prompt('Layer ids that react (comma separated)', (o.react?.items || []).join(', ')); if (ids === null) return;
      const how = prompt('Reaction: play, show, fall, wind, push, glitch, doubling, flash, shake, punch', o.react?.do || 'play');
      o.react = ids.trim() ? { items: ids.split(',').map((x) => x.trim()).filter(Boolean), radius: o.react?.radius || 220, do: (how || 'play').trim() } : undefined;
    });
    const idx = S.layers.indexOf(o), below = S.layers[idx - 1], above = S.layers[idx + 1];
    if (below) add(`Chain to "${below.name}"`, skillDesc('link'), () => (o.link = ['x', 'y', 'rot', 'scale'].map((p) => ({ from: below.id, prop: p, delay: 0.08, mode: 'add' }))));
    if (above) add(`Smart fade into "${above.name}"`, skillDesc('smartfade'), () => {
      const t0 = +t.toFixed(2), t1 = +Math.min(S.duration, t + 0.6).toFixed(2);
      for (const [q, a, b] of [[o, 1, 0], [above, 0, 1]] as [any, number, number][]) { q.fx = { ...(q.fx || {}), fade: 'halftone' }; q.keys.push({ t: t0, reveal: a }, { t: t1, reveal: b }); sortKeys(q); }
    });
    sec('Canvas, camera and 3D');
    add('Canvas change: cut to this at playhead', skillDesc('cuts'), () => (S.cuts ||= []).push({ t: +t.toFixed(2), show: [o.id], hide: S.layers.filter((q: any) => !q.parent && q.type === 'group' && q.id !== o.id && !q.bg).map((q: any) => q.id), fx: 'flash' }));
    add(S.camera.follow?.layer === o.id ? 'Camera: stop following' : 'Camera: follow this', skillDesc('follow'), () => (S.camera.follow = S.camera.follow?.layer === o.id ? undefined : { layer: o.id, lag: 0.25 }));
    add('Camera: fly to this at playhead', skillDesc('follow'), () => setProps(S.camera, { goto: o.id }, true));
    if (!o.type) add(o.d3 ? '3D card: off' : '3D card (true tilt)', skillDesc('layer:3d'), async () => { o.d3 = !o.d3 || undefined; await syncNodes(); });
    if (!o.type) add('3dden: draw another view…', skillDesc('3dden'), () => {
      const view = prompt("Which view? e.g. 3/4 left, side, back, bird's eye, worm's eye", '3/4 left'); if (!view) return;
      const at = Number(prompt('At what angle (degrees, 0 = this drawing, 90 = side)?', '45')) || 45;
      aiRequest(null, o.id, `3dden: redraw "${o.name}" from the ${view} view, keeping my 2D style (not realistic). Save it as assets/${o.id}-${view.replace(/\W+/g, '-')}.png and add it to this layer's views at ${at} degrees (front drawing at 0).`);
    });
    if (!o.type) add('Make it snow (particles from this image)', skillDesc('particles'), () => addLayer({ id: uid(o.id + '-particles'), name: o.name + ' particles', type: 'particles', src: o.src, count: 60, vel: [-60, 140], spin: 90, sway: 30, size: [14, 34] }));
    sec(o.bg ? 'Background (/bg)' : 'Background and physics');
    add(o.bg ? 'Unmark background' : 'Mark as background (/bg)', skillDesc('bg'), () => (o.bg = !o.bg || undefined));
    for (const [k, v, label] of [['spin', 20, 'Spin around'], ['orbit', [80, 0.2], 'Orbit'], ['sway', 6, 'Sway'], ['pulse', 0.04, 'Pulse'], ['drift', [30, 0], 'Drift'],
      ['parallax', 0.4, 'Parallax (far away)'], ['fall', +t.toFixed(2), 'Fall from playhead (gravity)'], ['wind', [+t.toFixed(2), 1], 'Blow away from playhead (wind)']] as [string, any, string][])
      add(`${o.motion?.[k] !== undefined ? '✓ ' : ''}${label}`, skillDesc('motion'), () => { o.motion = { ...(o.motion || {}), [k]: o.motion?.[k] !== undefined ? undefined : v }; if (!Object.values(o.motion).some((x) => x !== undefined)) o.motion = undefined; });
    sec('Style (toggle)');
    for (const [k, v] of [['halftone', 0.7], ['doubling', 6], ['glitch', 0.3], ['float', 14], ['twos', true]] as [string, any][])
      add(`${o.fx?.[k] ? '✓ ' : ''}${k}`, skillDesc(k), () => { o.fx = { ...(o.fx || {}), [k]: o.fx?.[k] ? undefined : v }; if (!Object.values(o.fx).some(Boolean)) o.fx = undefined; });
    sec('Layer sound at playhead');
    for (const s of SFX) add(s, skillDesc('sfx:' + s), () => (o.sounds ||= []).push({ t: +t.toFixed(3), sfx: s }));
  }
  if (isLayer || sel === 'camera') {
    sec(sel === 'camera' ? 'Camera transition at playhead' : 'Hit effect at playhead');
    for (const f of FX_HITS) add(f, skillDesc('hit:' + f), () => setProps(o, { fx: f }, true));
  }
  sec('Add');
  add('+ Music cue at playhead', skillDesc('cue:drop'), () => { const q = { t: +t.toFixed(3), kind: 'drop' }; (S.cues ||= []).push(q); sortKeys({ keys: S.cues }); sel = 'music'; selKey = S.cues.indexOf(q); });
  add('+ Speech bubble', skillDesc('text'), addText);
  add('+ Lightning ring', skillDesc('lightning'), () => addLayer({ id: uid('lightning'), name: 'Lightning', type: 'lightning', ring: 300, bolts: 5 }));
  add('+ Group', skillDesc('group'), () => addLayer({ id: uid('group'), name: 'Group', type: 'group' }));
  add('+ Iris shape (use as a mask)', skillDesc('shape'), () => addLayer({ id: uid('iris'), name: 'Iris', type: 'shape', ellipse: [200, 200] }));
  add('+ Particles (snow)', skillDesc('particles'), () => addLayer({ id: uid('snow'), name: 'Snow', type: 'particles', shape: 'flake', count: 80, vel: [-120, 140], sway: 20, spin: 60, size: [6, 14] }));
  add('+ Liquid shapes (background)', skillDesc('liquid'), () => addLayer({ id: uid('liquid'), name: 'Liquid', type: 'liquid', bg: true, blobs: 7, size: 260, speed: 0.35 }));
  add('+ Comic panel', skillDesc('panel'), () => addLayer({ id: uid('panel'), name: 'Panel', type: 'shape', w: 960, h: 760, color: 'none', stroke: 14 }));
  add('+ Ping pong (invisible path follower)', skillDesc('path'), async () => { await addLayer({ id: uid('pingpong'), name: 'Ping pong', type: 'group' }); startPen('path'); });
  add('+ Mood layer', skillDesc('rect'), () => addLayer({ id: uid('mood'), name: 'Mood', type: 'rect', color: '#2a1060', color2: '#070a1f', opacity: 0.85 }));
  add('+ Ambient drone (environment)', skillDesc('sfx:drone'), () => (S.sounds ||= []).push({ t: +t.toFixed(3), sfx: 'drone', dur: 4, vol: 0.6 }));
  add('Ask AI about ' + (isLayer ? 'this layer' : 'the scene') + '…', skillDesc('ai:request'), () => aiRequest(null, isLayer ? sel! : undefined));
  return items;
}
function openMenu(x: number, y: number) {
  const items = menuItems();
  menu.innerHTML = items.map(([l, d], i) => (l.startsWith('#') ? `<h4>${esc(l.slice(1))}</h4>` : `<div class="mi" data-i="${i}">${miHtml(l, d)}</div>`)).join('');
  menu.onclick = async (e: any) => {
    const i = e.target.closest('.mi')?.dataset.i; if (i === undefined) return;
    closeMenu(); await operation('edit',async()=>{snapshot();await items[+i][2]();assertAlive();changed();await life.flush();});
  };
  menu.style.display = 'block';
  menu.style.left = Math.max(8, Math.min(x, innerWidth - 288)) + 'px';
  menu.style.top = Math.max(8, Math.min(y, innerHeight - menu.offsetHeight - 8)) + 'px';
}
addEventListener('pointerdown', (e) => {
  const tg = e.target as HTMLElement;
  if (!tg.closest('#menu')) closeMenu();
  if (!tg.closest('#palette, #search')) pal.style.display = 'none';
}, true);

// ---------- search bar (Ctrl+K): every tool and skill by name; empty = suggestions for the selection ----------
function addNote() { // a skill note on the timeline, about the selected layer if there is one
  const q: any = { t: +t.toFixed(2), dur: 1.5, skill: 'Describe what should happen here' };
  if (isLayerSel()) q.layers = [sel];
  (S.notes ||= []).push(q); sortKeys({ keys: S.notes }); sel = 'notes'; selKey = S.notes.indexOf(q);
}
function addEffectNode() {
  let n = (S.effects?.length || 0) + 1;
  while (S.effects?.some((e: any) => e.id === 'fx-' + n)) n++;
  (S.effects ||= []).push({ id: 'fx-' + n, kind: 'glitch', amount: 1, dur: 0.4 });
  armed = 'fx-' + n; sel = 'fx:' + armed; selKey = null;
  status('New effect node: click keyframes to wire it, Esc to stop');
}
const TOOLS: [string, string, () => any][] = [
  ['AI select', skillDesc('ai:request'), () => setBoxMode('ai')],
  ['Variations (image change)', skillDesc('variations'), () => setBoxMode('var')],
  ['Describe (context select)', skillDesc('describe'), () => setBoxMode('desc')],
  ['+ Skill note on the timeline', skillDesc('notes'), addNote],
  ['+ Effect node', skillDesc('effect-node'), addEffectNode],
  ['Proof sheet', skillDesc('proof'), () => proofSheet()],
  ['Export MP4', skillDesc('export'), () => exportMp4()],
  ['Save sounds as WAV files', 'Soundtrack, music and every synth sound into sounds/.', () => saveSounds()],
  ['Fit view (F)', 'Show the whole frame again.', () => fit()],
  ['Clean timeline (linked only)', 'Show only what is linked to the selection.', () => (cleanTL = !cleanTL)],
  ['Undo (Ctrl+Z)', '', () => undo()],
];
// A row in the right-click menu or the search list. A label that starts with a tick is on; one that starts "+ " adds something.
const miHtml = (l: string, d: string) => {
  const on = l.startsWith('✓ '), plus = l.startsWith('+ ');
  return `${on ? icon('check', 14) : plus ? icon('plus', 14) : '<i class="ic0"></i>'}<span>${esc(on || plus ? l.slice(2) : l)}${d ? `<small>${esc(d)}</small>` : ''}</span>`;
};
const pal = mk('div', { id: 'palette' });
document.body.append(pal);
let palItems: [string, string, () => any][] = [], palIdx = 0;
function showPalette() {
  const q = $('search').value.trim().toLowerCase(), ctx = menuItems().filter(([l]) => !l.startsWith('#'));
  const skills = SKILLS.map((s) => [`skill: ${s.id}`, `${s.desc} ${s.yaml}`, () => navigator.clipboard?.writeText(s.yaml)?.then(() => status('Copied: ' + s.yaml))] as [string, string, () => any]);
  const all = isLayerSel() ? [...ctx, ...TOOLS] : [...TOOLS, ...ctx];
  palItems = q ? [...all, ...skills].filter(([l, d]) => (l + ' ' + d).toLowerCase().includes(q)).slice(0, 14) : all.slice(0, 10);
  palIdx = 0;
  pal.innerHTML = (q ? '' : `<h4>Suggested${isLayerSel() ? ' for ' + esc(objOf(sel)?.name || '') : ''}</h4>`) +
    (palItems.map(([l, d], i) => `<div class="mi${i ? '' : ' on'}" data-i="${i}">${miHtml(l, d)}</div>`).join('') || '<p class="hint">Nothing matches.</p>');
  const r = $('search').getBoundingClientRect();
  Object.assign(pal.style, { display: 'block', left: Math.max(8, Math.min(r.left - 24, innerWidth - 368)) + 'px', top: r.bottom + 8 + 'px' });
}
async function runPal(i: number) {
  const it = palItems[i]; if (!it) return;
  pal.style.display = 'none'; $('search').value = ''; $('search').blur();
  if (['Proof sheet','Export MP4','Save sounds as WAV files'].includes(it[0])) { await it[2](); return; }
  await operation('edit',async()=>{snapshot();await it[2]();assertAlive();changed();await life.flush();});
}
$('search').oninput = showPalette;
$('search').onfocus = showPalette;
$('search').onkeydown = (e: KeyboardEvent) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault(); palIdx = (palIdx + (e.key === 'ArrowDown' ? 1 : -1) + palItems.length) % Math.max(1, palItems.length);
    pal.querySelectorAll('.mi').forEach((el: Element, i: number) => el.classList.toggle('on', i === palIdx));
  } else if (e.key === 'Enter') runPal(palIdx);
  else if (e.key === 'Escape') { pal.style.display = 'none'; $('search').blur(); }
};
pal.onpointerdown = (e: any) => { const i = e.target.closest('.mi')?.dataset.i; if (i !== undefined) { e.preventDefault(); runPal(+i); } };
addEventListener('contextmenu', (e) => {
  const tg = e.target as HTMLElement;
  if (tg.matches('input, textarea')) return;
  e.preventDefault();
  if (tg === app.canvas && sel !== 'camera') { const hit = layersAt(...(stagePt(e) as [number, number]))[0]; if (hit && hit.id !== sel) select(hit.id); }
  const rid = tg.closest('[data-id]')?.getAttribute('data-id');
  if (rid !== undefined && rid !== null && tg.closest('#timeline, #layers')) { const id = rid === '' || rid === 'env' ? null : rid; if (id !== sel) select(id); }
  openMenu(e.clientX, e.clientY);
});

// ---------- panels ----------
function renderUI() { renderLayers(); renderInspector(); renderTimeline(); exportHint(); draw(); }
// The Export button says what it will make. When the scene is more than the browser export does, it says so here
// and on a notice over the stage, instead of starting and failing.
function exportRefusal() { try { validate(S); return exportPlan(S).reason; } catch (_) { return ''; } }
function exportHint() {
  const b = $('export'); let text = 'Export MP4';
  try { const p = exportPlan(S); text = p.reason || `Export MP4 · ${p.width}×${p.height}, ${p.fps} fps, ${p.frames} frames, up to about ${Math.max(1, Math.round(p.bytes / 1048576))} MB`; b.classList.toggle('over', !!p.reason); } catch (_) { b.classList.remove('over'); }
  b.title = text;
  if (!b.classList.contains('over')) notice('');
}
function notice(text: string) { const n = $('notice'); n.textContent = text; n.hidden = !text; }
function renderLayers() {
  const el = $('layers'); el.innerHTML = '';
  const head = (text: string, count?: number) => el.append(mk('h3', { innerHTML: esc(text) + (count ? `<span class="n">${count}</span>` : '') }));
  const row = (id: string | null, ic: string, label: string, extra = '') => {
    const r = mk('div', { className: 'row' + (sel === id ? ' on' : ''), tabIndex: 0 });
    r.setAttribute('role', 'button'); if (sel === id) r.setAttribute('aria-current', 'true');
    r.dataset.id = id ?? '';
    r.innerHTML = `${ic}<span class="nm">${label}</span>${extra}`;
    r.onclick = (e: any) => { const a = e.target.closest('[data-a]')?.dataset.a; return a ? layerAction(id!, a) : select(id); };
    r.onkeydown = (e: KeyboardEvent) => { if (e.target === r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); select(id); } };
    el.append(r);
  };
  head('Scene');
  row(null, icon('settings-2', 14), 'Project'); row('camera', icon('video', 14), 'Camera'); row('music', icon('music', 14), 'Music cues');
  head('Layers', S.layers.length);
  if (!S.layers.length) el.insertAdjacentHTML('beforeend', `<div class="empty">${icon('layers', 20)}<p>No layers yet.</p><p>Drop a picture, a PSD or a sound anywhere, or use Import. Right-click the stage for every skill.</p></div>`);
  const act = (a: string, name: string, ic: string, title: string, cls = '') => `<button type="button" data-a="${a}" class="${cls}" title="${esc(title)}" aria-label="${esc(name)}">${icon(ic, 14)}</button>`;
  [...S.layers].reverse().forEach((l: any) => row(l.id, layerIcon(l), esc(l.name) + marks(l), `<span class="acts${l.hidden || l.lock ? ' keep' : ''}">`
    + act('vis', l.hidden ? 'Show layer' : 'Hide layer', l.hidden ? 'eye-off' : 'eye', 'Show / hide', l.hidden ? 'set' : '')
    + act('lock', l.lock ? 'Unlock layer' : 'Lock layer', l.lock ? 'lock' : 'lock-open', 'Do not touch: locked for you and the AI. Clicks pass through it.', l.lock ? 'set' : '')
    + act('up', 'Move up', 'chevron-up', 'Move up') + act('down', 'Move down', 'chevron-down', 'Move down') + act('del', 'Delete layer', 'trash-2', 'Delete layer') + '</span>'));
}
async function layerAction(id: string, a: string) {
  const l = objOf(id), i = S.layers.indexOf(l); snapshot();
  if (a === 'vis') l.hidden = !l.hidden || undefined;
  if (a === 'lock') l.lock = !l.lock || undefined;
  if (a === 'del') { S.layers.splice(i, 1); for (const q of S.layers) { if (q.parent === id) q.parent = l.parent; if (q.mask === id) delete q.mask; } if (sel === id) sel = null; await syncNodes(); }
  if ((a === 'up' && i < S.layers.length - 1) || (a === 'down' && i > 0)) { S.layers.splice(i, 1); S.layers.splice(a === 'up' ? i + 1 : i - 1, 0, l); await syncNodes(); }
  changed();
}
function renderInspector() {
  const el = $('inspector'); el.innerHTML = '';
  // Assimilis V2: every heading opens a group; a field is a label on the left and one control on the right, with its
  // unit beside it. A label written "Duration s" or "Wind px/s" gives the unit after the last space.
  let grp: HTMLElement = el;
  const h = (s: string) => { grp = mk('section', { className: 'grp' }); grp.append(mk('h3', { textContent: s })); el.append(grp); };
  const hint = (s: string) => grp.append(mk('p', { className: 'hint', textContent: s }));
  const UNIT_OF: Record<string, string> = { x: 'px', y: 'px', z: 'px', rot: '°', rotX: '°', rotY: '°' };
  const split = (label: string): [string, string] => { const m = /^(.*?) (s|px|px\/s|deg\/s|°|0-1|chars\/s)$/.exec(label); return m ? [m[1], m[2].replace('deg', '°')] : [label, UNIT_OF[label] || '']; };
  const field = (label: string, inp: any, get: (i: any) => any, set: (v: any) => any, unit = '') => {
    inp.onchange = async () => { snapshot(); await set(get(inp)); changed(); };
    const f = mk('label', { className: 'f' + (inp.type === 'checkbox' ? ' chk' : '') }), fc = mk('span', { className: 'fc' });
    fc.append(inp); if (unit) fc.append(mk('i', { className: 'unit', textContent: unit }));
    f.append(mk('span', { className: 'fl', textContent: label, title: label }), fc); grp.append(f);
  };
  const num = (label: string, v: number, set: (v: number) => any, step = 1) => { const [name, unit] = split(label); field(name, mk('input', { type: 'number', value: +(+v).toFixed(3), step }), (i) => +i.value, set, unit); };
  const check = (label: string, v: boolean, set: (v: boolean) => any) => field(label, mk('input', { type: 'checkbox', checked: !!v }), (i) => i.checked, set);
  const color = (label: string, v: string, set: (v: string) => any) => field(label, mk('input', { type: 'color', value: v }), (i) => i.value, set);
  const pick = (label: string, v: string, o: Record<string, string>, set: (v: string) => any) => {
    const s = mk('select'); s.innerHTML = Object.entries(o).map(([k, txt]) => `<option value="${esc(k)}">${esc(txt)}</option>`).join(''); s.value = v;
    field(label, s, (i) => i.value, set);
  };
  const skill = (label: string, v: string | undefined, set: (v: any) => void) => {
    const ta = mk('textarea', { value: v || '', placeholder: 'Instructions for the AI…' });
    ta.onchange = () => { snapshot(); set(ta.value.trim() || undefined); changed(); };
    const f = mk('label', { className: 'sk' }); f.append(mk('span', { className: 'fl', textContent: label }), ta); grp.append(f);
  };
  const button = (label: string, fn: () => void, ic = '') => { const b = mk('button', { className: 'wide', type: 'button' }); b.innerHTML = (ic ? icon(ic, 14) : '') + `<span>${esc(label)}</span>`; b.onclick = () => { snapshot(); fn(); changed(); }; grp.append(b); };
  const soundList = (list: any[] | undefined, title: string) => {
    if (!list?.length) return;
    h(title);
    list.forEach((s, i) => {
      const f = mk('div', { className: 'f snd2' }), vol = mk('input', { type: 'number', value: s.vol ?? 1, step: 0.05, title: 'Volume' }), del = mk('button', { type: 'button', className: 'icb sm', title: 'Remove', innerHTML: icon('x', 14) });
      vol.setAttribute('aria-label', 'Volume'); del.setAttribute('aria-label', 'Remove sound');
      vol.onchange = () => { snapshot(); s.vol = +vol.value; changed(); };
      del.onclick = () => { snapshot(); list.splice(i, 1); changed(); };
      const name = mk('span', { className: 'fl', title: s.src || s.sfx }); name.innerHTML = icon('file-audio', 14) + `<span>${esc(String(s.src || s.sfx).split('/').pop() || '')} at ${esc(String(s.t ?? 0))}s</span>`;
      f.append(name, vol, del); grp.append(f);
    });
  };
  const rebuild = (fn: () => void) => async (x: any) => { fn.call(null, x); await syncNodes(); };
  if (sel === null) {
    h('Project');
    num('Duration s', S.duration, (v) => (S.duration = Math.min(LIMITS.duration, Math.max(0.5, v))), 0.5);
    num('FPS', S.fps, (v) => { S.fps = Math.min(LIMITS.fps, Math.max(1, Math.round(v))); applyFormat(); });
    color('Background', S.background, (v) => (S.background = v));
    h('For the AI');
    skill('Project skill: the overall brief', S.skill, (v) => (S.skill = v));
    h('Sound mix');
    const mix = S.mix || {}, setMix = (k: string, v: number) => { S.mix = { ...mix, [k]: v === 1 ? undefined : v }; if (!Object.values(S.mix).some((x) => x !== undefined)) S.mix = undefined; };
    num('Environment', mix.env ?? 1, (v) => setMix('env', v), 0.05);
    num('Music', mix.music ?? 1, (v) => setMix('music', v), 0.05);
    num('Layer sounds', mix.layer ?? 1, (v) => setMix('layer', v), 0.05);
    num('Effect sounds', mix.fx ?? 1, (v) => setMix('fx', v), 0.05);
    check('Auto effect sounds', S.autoSfx !== false, (v) => (S.autoSfx = v ? undefined : false));
    soundList(S.sounds, 'Environment sounds');
    const sv = mk('button', { className: 'wide', type: 'button' }); sv.innerHTML = icon('download', 14) + '<span>Save sounds as WAV files</span>'; sv.onclick = saveSounds; grp.append(sv);
    hint('Drop music or audio files to add environment sound. Right-click a layer to add layer sounds. Open Music cues to score the video.');
    const open = (S.ai || []).filter((a: any) => a.status !== 'done');
    if (S.ai?.length) { h(`AI requests (${open.length} open)`); for (const a of S.ai) hint(`${a.status === 'done' ? 'Done' : 'Open'} · ${a.id}: ${a.ask}${a.note ? ' (' + a.note + ')' : ''}`); }
    return;
  }
  if (sel === 'music') {
    h('Music');
    hint('Cue points say what the music should do. With "Generate" on, Carmic plays a darksynth track that follows them; otherwise they are notes for an AI or a music model.');
    check('Generate from cues', !!S.music, (x) => (S.music = x ? { bpm: 120, root: 'E', vol: 0.8 } : undefined));
    if (S.music) {
      num('BPM', S.music.bpm || 120, (x) => (S.music.bpm = Math.max(40, x)));
      pick('Key (minor)', S.music.root || 'E', opts(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']), (x) => (S.music.root = x));
      num('Volume', S.music.vol ?? 0.8, (x) => (S.music.vol = x), 0.05);
    }
    button('Cue at playhead', () => { const q = { t: +t.toFixed(3), kind: 'drop' }; (S.cues ||= []).push(q); sortKeys({ keys: S.cues }); selKey = S.cues.indexOf(q); }, 'plus');
    const q = selKey !== null ? S.cues?.[selKey] : null;
    if (q) {
      h(`Cue at ${q.t}s`);
      num('Time s', q.t, (x) => { q.t = Math.min(S.duration, Math.max(0, x)); sortKeys({ keys: S.cues }); selKey = S.cues.indexOf(q); }, 0.05);
      pick('Section', q.kind || 'calm', opts(CUE_KINDS), (x) => (q.kind = x));
      hint(skillDesc('cue:' + (q.kind || 'calm')));
      skill('Cue skill: what the music should do here', q.skill, (x) => (q.skill = x));
      button('Delete cue', () => { S.cues.splice(selKey!, 1); selKey = null; }, 'trash-2');
    }
    return;
  }
  if (sel === 'notes') {
    h('Skills on the timeline');
    hint('A skill note says what should happen between its start and end. The AI reads them in order in summary.md; wire it to the layers it is about.');
    button('Skill note at playhead', addNote, 'plus');
    const q = selKey !== null ? S.notes?.[selKey] : null;
    if (q) {
      h(`Skill note, ${q.t}s to ${+(q.t + (q.dur || 1)).toFixed(2)}s`);
      num('Start s', q.t, (x) => { q.t = Math.max(0, x); sortKeys({ keys: S.notes }); selKey = S.notes.indexOf(q); }, 0.05);
      num('Lasts s', q.dur || 1, (x) => (q.dur = Math.max(0.1, x)), 0.1);
      skill('Skill: what should happen', q.skill, (x) => (q.skill = x));
      hint('About these layers (click to wire or unwire):');
      const box = mk('div', { className: 'chips' });
      for (const l of S.layers) {
        const b = mk('button', { textContent: l.name, className: 'chip' + (q.layers?.includes(l.id) ? ' on' : '') });
        b.onclick = () => { snapshot(); const L = new Set(q.layers || []); L.has(l.id) ? L.delete(l.id) : L.add(l.id); q.layers = L.size ? [...L] : undefined; changed(); };
        box.append(b);
      }
      grp.append(box);
      button('Delete skill note', () => { S.notes.splice(selKey!, 1); selKey = null; }, 'trash-2');
    }
    return;
  }
  if (sel?.startsWith('fx:')) { // an effect node: what it does and every keyframe it is wired to
    const e = S.effects?.find((q: any) => q.id === sel!.slice(3)); if (!e) return;
    h('Effect node');
    hint('Click it on the Effects row to arm it (it gets an outline), then click keyframes to wire or unwire them. Drag the end of a coloured bar to set how long it lasts.');
    field('Name', mk('input', { value: e.name || '' , placeholder: e.id }), (i) => i.value.trim(), (x) => (e.name = x || undefined));
    pick('Effect', e.kind, opts(FX_KINDS), (x) => (e.kind = x));
    num('Amount', e.amount ?? 1, (x) => (e.amount = x), 0.1);
    num('Default length s', e.dur ?? 0.4, (x) => (e.dur = Math.max(0.05, x)), 0.05);
    const uses: any[] = [];
    for (const o of [S.camera, ...S.layers]) for (const k of o.keys) for (const u of k.use || []) if (u.node === e.id) uses.push([o, k, u]);
    h(`Wired to ${uses.length} keyframe${uses.length === 1 ? '' : 's'}`);
    for (const [o, k, u] of uses) num(`${o.name || 'Camera'} @${k.t}s`, u.dur ?? e.dur ?? 0.4, (x) => (u.dur = Math.max(0.05, x)), 0.05);
    button('Delete effect node', () => {
      for (const o of [S.camera, ...S.layers]) for (const k of o.keys) if (k.use) { k.use = k.use.filter((u: any) => u.node !== e.id); if (!k.use.length) delete k.use; }
      S.effects = S.effects.filter((q: any) => q !== e); sel = null; armed = null;
    });
    return;
  }
  const o = objOf(sel); if (!o) return;
  const isCam = sel === 'camera', props = propsOf(sel), v = stateAt(o, props, t);
  if (isCam) {
    h('Camera');
    hint('Drag a box on the stage to frame a shot at the playhead. Blue = camera now, grey = saved shots.');
    num('Move takes s', camMove, (x) => (camMove = Math.max(0, x)), 0.1);
    pick('Follow layer', S.camera.follow?.layer || '', { '': 'none', ...Object.fromEntries(S.layers.map((q: any) => [q.id, q.name])) }, (x) => (S.camera.follow = x ? { layer: x, lag: S.camera.follow?.lag ?? 0.25 } : undefined));
    hint('rotX and rotY turn the camera in 3D: layers with depth (z) get real parallax.');
  } else {
    h(({ text: 'Text layer', rect: 'Block layer', shape: 'Shape layer', group: 'Group', lightning: 'Lightning', liquid: 'Liquid shapes' } as any)[o.type] || 'Layer');
    field('Name', mk('input', { value: o.name }), (i) => i.value, (x) => (o.name = x));
  }
  h(isCam ? 'Framing' : 'Transform');
  for (const p of props) num(p, v[p], (x) => setProps(o, { [p]: x }), ['scale', 'opacity', 'zoom'].includes(p) ? 0.05 : 1);
  button('Key at playhead (K)', () => setProps(o, stateAt(o, props, t), true), 'diamond-plus');
  const k = selKey !== null ? o.keys[selKey] : null;
  if (k) {
    h(isCam ? `Shot at ${k.t}s` : `Keyframe at ${k.t}s`);
    num('Time s', k.t, (x) => { k.t = Math.min(S.duration, Math.max(0, x)); sortKeys(o); selKey = o.keys.indexOf(k); }, +(1 / S.fps).toFixed(4));
    hint('This key controls (click to turn on / off):');
    const chips = mk('div', { className: 'chips' });
    for (const p of props) {
      const b = mk('button', { textContent: p, className: 'chip' + (k[p] !== undefined ? ' on' : '') });
      b.onclick = () => { snapshot(); if (k[p] !== undefined) delete k[p]; else k[p] = +stateAt(o, props, k.t)[p].toFixed(3); changed(); };
      chips.append(b);
    }
    grp.append(chips);
    pick(isCam ? 'Move style' : 'Ease into it', k.ease || 'inOut', EASE_LABEL, (x) => (k.ease = x === 'inOut' ? undefined : x));
    pick('Move effect', k.move || '', { '': 'none', ...opts(MOVES) }, (x) => (k.move = x || undefined));
    pick(isCam ? 'Transition' : 'Hit effect', k.fx || '', { '': 'none', ...opts(FX_HITS) }, (x) => (k.fx = x || undefined));
    pick('Sound', k.sfx || '', { '': 'none', ...opts(SFX) }, (x) => (k.sfx = x || undefined));
    for (const u of k.use || []) num(`${u.node} lasts s`, u.dur ?? 0.4, (x) => (u.dur = Math.max(0.05, x)), 0.05);
    skill(isCam ? 'Shot skill: what the camera should feel like here' : 'Keyframe skill: what happens at this moment', k.skill, (x) => (k.skill = x));
    button('Delete keyframe', () => { o.keys.splice(selKey!, 1); selKey = null; }, 'trash-2');
  } else if (o.keys.length) hint('Click a keyframe (or the line before it) in the timeline to edit it.');
  if (isCam) { h('For the AI'); return skill('Camera skill', o.skill, (x) => (o.skill = x)); }
  const others = { '': 'none', ...Object.fromEntries(S.layers.filter((q: any) => q.id !== o.id).map((q: any) => [q.id, q.name])) };
  h('Links');
  pick('Parent', o.parent || '', others, rebuild((x: string) => (o.parent = x || undefined)));
  pick('Mask', o.mask || '', others, rebuild((x: string) => (o.mask = x || undefined)));
  if (o.parent) hint('x, y are relative to the parent.');
  if (o.mask) check('Invert mask', o.maskInvert, rebuild((x: boolean) => (o.maskInvert = x || undefined)));
  check('Background (/bg)', o.bg, (x) => (o.bg = x || undefined));
  for (const k of o.link || []) hint(`Linked: ${k.to || k.prop} from ${k.from}.${k.prop}${k.delay ? ` after ${k.delay}s` : ''}${k.mode === 'add' ? ' (follows its movement)' : ''}`);
  if (o.link) button('Remove links', () => (o.link = undefined));
  const tr = trig.of.get(o.id);
  if (tr) hint(`Reacts to ${tr.by}: ${tr.do}${trig.at.has(o.id) ? ` at ${trig.at.get(o.id)}s` : ' (not reached yet)'}`);
  if (o.path) {
    h('Ping pong path');
    num('Start s', o.path.t?.[0] ?? 0, (x) => (o.path.t = [x, o.path.t?.[1] ?? x + 2]), 0.1);
    num('End s', o.path.t?.[1] ?? 2, (x) => (o.path.t = [o.path.t?.[0] ?? 0, x]), 0.1);
    pick('Motion graph', o.path.ease || 'linear', EASE_LABEL, (x) => (o.path.ease = x));
    pick('Repeat', o.path.repeat || '', { '': 'once', loop: 'loop', bounce: 'bounce (ping pong)' }, (x) => (o.path.repeat = x || undefined));
    check('Turn along path', o.path.orient, (x) => (o.path.orient = x || undefined));
    if (o.react) { num('React radius', o.react.radius || 200, (x) => (o.react.radius = x), 10); hint(`Items: ${o.react.items.join(', ')}: ${o.react.do}`); }
    button('Remove path', () => (o.path = undefined));
  }
  if (o.rig) {
    h('Smart body');
    num('Flesh softness px', o.rig.soft || 40, rebuild((x: number) => (o.rig.soft = x)), 5);
    const nb = o.rig.joints.length - 1, bends: number[] = (valueAt(o, 'bend', t) as any) || [];
    for (let b = 0; b < nb; b++) num(b ? `Bend ${b}` : 'Anchor bend', bends[b] || 0, (x) => { const arr = Array.from({ length: nb }, (_, j) => bends[j] || 0); arr[b] = x; setProps(o, { bend: arr }, true); }, 5);
    button('Remove bones', async () => { o.rig = undefined; o.keys.forEach((k: any) => delete k.bend); await syncNodes(); });
  }
  if (o.warp) hint('Drag the grey pins on the stage to stretch the image. Each drag keys the pins at the playhead.');
  if (o.key) {
    h('Smart mask');
    color('Key colour', o.key.color, (x) => (o.key.color = x));
    num('Tolerance', o.key.tol ?? 0.12, (x) => (o.key.tol = x), 0.02);
    num('Softness', o.key.soft ?? 0.06, (x) => (o.key.soft = x), 0.02);
  }
  if (o.clip || o.holes) button('Remove clip and holes', async () => { o.clip = undefined; o.holes = undefined; await syncNodes(); });
  h('3D');
  const d3v = stateAt(o, D3_PROPS, t);
  for (const p of D3_PROPS) num(p, d3v[p], (x) => setProps(o, { [p]: x }), p === 'z' ? 50 : 5);
  if (!o.type) check('3D card (true tilt)', o.d3, rebuild((x: boolean) => (o.d3 = x || undefined)));
  if (o.views) hint('3dden views at: ' + o.views.map((q: any) => `${q.at}°${q.flip ? ' (flipped)' : ''}`).join(', '));
  if (o.type === 'particles') {
    h('Particles');
    num('Count', o.count || 40, rebuild((x: number) => (o.count = Math.max(1, Math.round(x)))));
    num('Wind px/s', o.vel?.[0] ?? 0, (x) => (o.vel = [x, o.vel?.[1] ?? 120]), 10);
    num('Fall px/s', o.vel?.[1] ?? 120, (x) => (o.vel = [o.vel?.[0] ?? 0, x]), 10);
    num('Sway px', o.sway || 0, (x) => (o.sway = x || undefined), 5);
    num('Spin deg/s', o.spin || 0, (x) => (o.spin = x || undefined), 10);
    if (!o.src) pick('Shape', o.shape || 'dot', opts(PARTS), rebuild((x: string) => (o.shape = x)));
  }
  if (o.type === 'text') {
    h('Text');
    const ta = mk('textarea', { value: o.text || '' });
    ta.onchange = async () => { snapshot(); o.text = ta.value; await syncNodes(); changed(); };
    const f = mk('label', { className: 'sk' }); f.append('Words ({n} = counter)', ta); grp.append(f);
    field('Font', mk('input', { value: o.font || '', placeholder: 'Bangers' }), (i) => i.value.trim(), rebuild((x: string) => (o.font = x || undefined)));
    num('Size', o.size || 64, rebuild((x: number) => (o.size = x)), 2);
    color('Colour', o.color || (o.bubble === false ? '#ffffff' : '#121212'), rebuild((x: string) => (o.color = x)));
    check('Bubble', o.bubble !== false, rebuild((x: boolean) => (o.bubble = x ? undefined : false)));
    num('Typing chars/s', o.cps || 0, (x) => (o.cps = x > 0 ? x : undefined), 2);
    num('Type from s', o.typeAt ?? o.keys[0]?.t ?? 0, (x) => (o.typeAt = x), 0.05);
    check('Decode', o.decode, (x) => (o.decode = x || undefined));
  }
  if (o.type === 'rect' || o.type === 'shape') {
    h('Shape');
    if (!o.points && !o.ellipse) { num('Width', o.w || (o.type === 'rect' ? 1080 : 400), rebuild((x: number) => (o.w = x)), 10); num('Height', o.h || (o.type === 'rect' ? 1920 : 400), rebuild((x: number) => (o.h = x)), 10); }
    if (o.ellipse) num('Radius', o.ellipse[0], rebuild((x: number) => (o.ellipse = [x, x])), 5);
    color('Colour', o.color || (o.type === 'rect' ? '#2a1060' : '#ffffff'), rebuild((x: string) => (o.color = x)));
    if (o.type === 'rect') color('Gradient to', o.color2 || o.color || '#2a1060', rebuild((x: string) => (o.color2 = x)));
  }
  if (o.type === 'lightning') {
    h('Lightning');
    num('Ring radius', o.ring || 0, rebuild((x: number) => (o.ring = x || undefined)), 10);
    num('Bolts', o.bolts || 5, rebuild((x: number) => (o.bolts = Math.max(1, Math.round(x)))));
    num('Width', o.width || 4, rebuild((x: number) => (o.width = x)), 1);
    color('Colour', o.color || '#18c7f2', rebuild((x: string) => (o.color = x)));
  }
  if (o.type !== 'group') {
    h('Style');
    const fx = o.fx || {}, fxSet = (key: string, val: any) => { o.fx = { ...(o.fx || {}), [key]: val || undefined }; if (!Object.values(o.fx).some((x) => x)) o.fx = undefined; };
    num('Halftone 0-1', fx.halftone || 0, (x) => fxSet('halftone', Math.min(1, Math.max(0, x))), 0.1);
    num('Dot size', fx.dot || 8, (x) => fxSet('dot', x === 8 ? 0 : Math.max(2, x)), 1);
    num('Doubling px', fx.doubling || 0, (x) => fxSet('doubling', Math.max(0, x)), 1);
    num('Glitch 0-1', fx.glitch || 0, (x) => fxSet('glitch', Math.min(1, Math.max(0, x))), 0.1);
    num('Float px', fx.float || 0, (x) => fxSet('float', Math.max(0, x)), 2);
    check('On twos', fx.twos, (x) => fxSet('twos', x));
    const cv = stateAt(o, ['hue', 'sat', 'bright'], t); // recolour, keyed at the playhead once the layer has keys
    num('Hue shift °', cv.hue, (x) => setProps(o, { hue: x }), 10);
    num('Saturation', cv.sat, (x) => setProps(o, { sat: x }), 0.1);
    num('Brightness', cv.bright, (x) => setProps(o, { bright: x }), 0.1);
    if (o.keys.some((k: any) => k.reveal !== undefined)) pick('Fade style', fx.fade || 'halftone', opts(['halftone', 'noise', 'glitch']), (x) => fxSet('fade', x));
  }
  soundList(o.sounds, 'Layer sounds');
  h('For the AI');
  skill('Layer skill', o.skill, (x) => (o.skill = x));
  hint('Right-click the stage or a layer for every skill: flips, groups, styles, hits, sounds, Ask AI.');
}

// ---------- timeline ----------
// Assimilis V2: the timeline can be zoomed (tlZoom 1 = the whole scene fits); it scrolls sideways under track headers
// that stay put.
let tlZoom = 1;
const tlW = () => Math.max(120, ($('timeline').clientWidth - LBL - 16) * tlZoom);
const tX = (tt: number) => LBL + (tt / S.duration) * tlW();
const clock = (x: number) => (x >= 60 ? `${Math.floor(x / 60)}:${String(Math.round(x % 60)).padStart(2, '0')}` : `${+x.toFixed(2)}s`);
// Labelled ticks about every 72 px or more, with unlabelled ticks between them.
const TICKS: [number, number][] = [[0.1, 0.05], [0.2, 0.1], [0.5, 0.1], [1, 0.25], [2, 0.5], [5, 1], [10, 2], [15, 5], [30, 10], [60, 15], [120, 30], [300, 60], [600, 120]];
// Two keys are connected (they morph) when they share a property and the second is not a cut.
const linked = (a: any, b: any, props: string[]) => b.ease !== 'hold' && props.some((p) => a[p] !== undefined && b[p] !== undefined);
// Everything linked to a layer: parent and children, masks, link chains, ping-pong reactions.
function related(id: string) {
  const edges = new Map<string, Set<string>>(), add = (a: string, b?: string) => {
    if (!b) return;
    for (const [p, q] of [[a, b], [b, a]]) { if (!edges.has(p)) edges.set(p, new Set()); edges.get(p)!.add(q); }
  };
  for (const l of S.layers) { add(l.id, l.parent); add(l.id, l.mask); for (const k of l.link || []) add(l.id, k.from); for (const it of l.react?.items || []) add(l.id, it); }
  const out = new Set([id]), q = [id];
  while (q.length) for (const nb of edges.get(q.pop()!) || []) if (!out.has(nb)) { out.add(nb); q.push(nb); }
  return out;
}
function renderTimeline() {
  const W = LBL + tlW() + 16, wide = `style="width:${W}px"`, perS = tlW() / S.duration;
  const [step, minor] = TICKS.find(([big]) => big * perS >= 72) || TICKS[TICKS.length - 1];
  const head = (id: string, ic: string, name: string, extra = '') => `<span class="tl" data-id="${esc(id)}">${ic}<span class="nm">${name}</span>${extra}</span>`;
  const add = (id: string, title: string) => `<button type="button" id="${id}" class="icb sm" title="${title}" aria-label="${title}">${icon('plus', 12)}</button>`;
  let html = `<div class="ruler" ${wide}><span class="rh">Tracks</span>`;
  if (S.duration / minor <= 1200) for (let x = 0; x <= S.duration + 1e-9; x += minor) html += `<i class="tk" style="left:${tX(x)}px"></i>`;
  for (let x = 0; x <= S.duration + 1e-9; x += step) html += `<span class="tick" style="left:${tX(x)}px">${clock(x)}</span>`;
  html += `</div><div class="trow env" data-id="env" ${wide}>${head('env', icon('volume-2', 14), 'Environment')}`;
  for (const s of S.sounds || []) {
    const t0 = s.t || 0, t1 = Math.min(S.duration, t0 + (s.dur ?? S.duration - t0));
    html += `<b class="snd" style="left:${tX(t0)}px;width:${Math.max(6, tX(t1) - tX(t0))}px" title="${esc(s.src || s.sfx)}">${esc(String(s.src || s.sfx).split('/').pop())}</b>`;
  }
  html += `</div><div class="trow env${sel === 'music' ? ' on' : ''}" data-id="music" ${wide}>${head('music', icon('music', 14), 'Music cues' + (S.music ? '<i class="mk tx" title="The music is generated from the cues">gen</i>' : ''))}${(S.cues || [])
    .map((q: any, i: number) => `<i class="kf cue${sel === 'music' && selKey === i ? ' on' : ''}" data-id="music" data-k="${i}" style="left:${tX(q.t)}px" title="${esc(String(q.t))}s ${esc(q.kind || '')}${q.skill ? ' · ' + esc(q.skill) : ''}"></i><u class="cuelbl" style="left:${tX(q.t)}px">${esc(q.kind || '')}</u>`)
    .join('')}</div>`;
  // Effects: each effect node sits at the first keyframe it is wired to
  const firstUse = (fid: string) => Math.min(...[S.camera, ...S.layers].flatMap((o: any) => o.keys.filter((k: any) => k.use?.some((u: any) => u.node === fid)).map((k: any) => k.t)));
  let lastX = -1e9; // nodes that start at the same moment are spaced apart; their wires still find their keys
  const placed = (S.effects || []).map((e: any, i: number) => { const ft = firstUse(e.id); return { e, x: isFinite(ft) ? tX(ft) : LBL + 50 + i * 90 }; })
    .sort((a: any, b: any) => a.x - b.x).map((p: any) => { p.x = Math.max(p.x, lastX + 96); lastX = p.x; return p; });
  html += `<div class="trow env${sel?.startsWith('fx:') ? ' on' : ''}" data-id="effects" ${wide}>${head('effects', icon('sparkles', 14), 'Effects', add('addFx', 'New effect node'))}${placed
    .map(({ e, x }: any) => `<i class="fxnode${armed === e.id ? ' on' : ''}" data-fx="${esc(e.id)}" style="left:${x}px;background:${FX_COLOR[e.kind] || '#fff'}" title="${esc(e.kind)}: click to wire it to keyframes">${esc(e.name || e.id)}</i>`)
    .join('')}</div>`;
  // Skills: notes that say what should happen between their start and end, wired to the layers they are about
  html += `<div class="trow env${sel === 'notes' ? ' on' : ''}" data-id="notes" ${wide}>${head('notes', icon('notebook-pen', 14), 'Skills', add('addNote', 'Skill note at the playhead'))}${(S.notes || [])
    .map((q: any, i: number) => `<b class="notebar" data-k="${i}" style="left:${tX(q.t)}px;width:${Math.max(8, tX(q.t + (q.dur || 1)) - tX(q.t))}px" title="${esc(q.skill || '')}"><span>${esc(q.skill || '')}</span><i class="noteend"></i></b><i class="kf skillk${sel === 'notes' && selKey === i ? ' on' : ''}" data-id="notes" data-k="${i}" style="left:${tX(q.t)}px"></i>`)
    .join('')}</div>`;
  const rel = !cleanTL ? null : isLayerSel() ? related(sel!)
    : new Set(S.layers.filter((l: any) => l.keys.length || l.sounds?.length || l.link || l.path || l.react || l.motion || trig.of.has(l.id)).map((l: any) => l.id));
  const rows = [['camera', icon('video', 14), 'Camera', S.camera], ...[...S.layers].reverse().map((l: any) => [l.id, layerIcon(l), esc(l.name) + marks(l), l])]
    .filter(([id]: any) => !rel || rel.has(id) || (id === 'camera' && (!isLayerSel() || rel.has(S.camera.follow?.layer))));
  for (const [id, ic, name, o] of rows as any) {
    const props = id === 'camera' ? CAM_PROPS : LAYER_PROPS, solo = o.keys.map(() => true);
    let links = '';
    for (let i = 1; i < o.keys.length; i++) {
      const a = o.keys[i - 1], b = o.keys[i];
      if (!linked(a, b, props)) continue;
      solo[i - 1] = solo[i] = false;
      links += `<b class="link${b.move ? ' fx' : ''}" data-id="${esc(id)}" data-k="${i}" style="left:${tX(a.t)}px;width:${tX(b.t) - tX(a.t)}px" title="${b.move ? 'move effect: ' + esc(b.move) : 'morph'} (click to edit)"></b>`;
    }
    const notes = [...(o.sounds || []), ...o.keys.filter((k: any) => k.sfx)].map((s: any) => `<u class="note" style="left:${tX(s.t || 0)}px" title="${esc(s.src || s.sfx)}">${icon('music', 10)}</u>`).join('') +
      (trig.at.has(id) ? `<u class="note react" style="left:${tX(trig.at.get(id)!)}px" title="reacts here">${icon('zap', 10)}</u>` : '');
    html += `<div class="trow${sel === id ? ' on' : ''}${o.hidden ? ' off' : ''}" data-id="${esc(id)}" ${wide}>${head(id, ic, name)}${links}${o.keys
      .map((k: any, i: number) => `<i class="kf${solo[i] ? ' solo' : ''}${k.skill ? ' note' : ''}${k.fx ? ' hit' : ''}${sel === id && selKey === i ? ' on' : ''}" data-id="${esc(id)}" data-k="${i}" data-use="${(k.use || []).map((u: any) => esc(u.node)).join(' ')}" style="left:${tX(k.t)}px" title="${esc(String(k.t))}s${k.fx ? ' · ' + esc(k.fx) : ''}${k.skill ? ' · ' + esc(k.skill) : ''}"></i>` +
        (k.use || []).map((u: any, j: number) => { // how long each wired effect lasts; drag the end to change it
          const e = S.effects?.find((q: any) => q.id === u.node), d = u.dur ?? e?.dur ?? 0.4;
          return `<b class="fxbar" data-id="${esc(id)}" data-k="${i}" data-u="${j}" style="left:${tX(k.t)}px;width:${tX(k.t + d) - tX(k.t)}px;top:${20 + j * 4}px;--c:${FX_COLOR[e?.kind] || '#fff'}" title="${esc(u.node)}: ${esc(String(d))}s"><i class="fxend"></i></b>`;
        }).join(''))
      .join('')}${notes}</div>`;
  }
  const tl = $('timeline'), left = tl.scrollLeft;
  tl.innerHTML = html + `<div id="ph" style="left:${tX(t)}px"></div>`;
  tl.scrollLeft = left;
  $('ph').style.height = tl.scrollHeight + 'px';
  $('dur').textContent = ' / ' + clock(S.duration);
  $('tlZoomPct').textContent = tlZoom === 1 ? 'Fit' : Math.round(tlZoom * 100) + '%';
  const c = $('clean'); c.classList.toggle('on', cleanTL); c.setAttribute('aria-pressed', String(cleanTL));
  drawWeb();
}
// The web: a curved wire from each effect node to every keyframe that uses it.
function drawWeb() {
  const tl = $('timeline'), pos = (el: HTMLElement) => { const row = el.closest('.trow') as HTMLElement; return [el.offsetLeft, row.offsetTop + row.offsetHeight / 2]; };
  let paths = '';
  for (const e of S.effects || []) {
    const node = tl.querySelector(`.fxnode[data-fx="${CSS.escape(e.id)}"]`); if (!node) continue;
    const [nx, ny] = pos(node);
    tl.querySelectorAll(`.kf[data-use~="${CSS.escape(e.id)}"]`).forEach((k: HTMLElement) => {
      const [kx, ky] = pos(k);
      paths += `<path d="M${nx},${ny} C${nx},${(ny + ky) / 2} ${kx},${(ny + ky) / 2} ${kx},${ky}" stroke="${FX_COLOR[e.kind] || '#fff'}"/>`;
    });
  }
  (S.notes || []).forEach((q: any, i: number) => { // dashed wires: a skill note to the layers it is about
    const m = tl.querySelector(`.kf[data-id="notes"][data-k="${i}"]`); if (!m || !q.layers) return;
    const [mx, my] = pos(m);
    for (const id of q.layers) { const row = tl.querySelector(`.trow[data-id="${CSS.escape(id)}"]`) as HTMLElement; if (row) { const ry = row.offsetTop + row.offsetHeight / 2; paths += `<path class="dash" d="M${mx},${my} C${mx + 30},${my} ${mx + 30},${ry} ${mx},${ry}" stroke="#72b98f"/>`; } }
  });
  if (paths) tl.insertAdjacentHTML('beforeend', `<svg class="web" width="${tl.scrollWidth}" height="${tl.scrollHeight}">${paths}</svg>`);
}
function updPH() {
  const ph = $('ph'), x = tX(t); if (ph) ph.style.left = x + 'px'; $('time').textContent = t.toFixed(2) + 's';
  if (playing && tlZoom > 1) { const tl = $('timeline'); if (x < tl.scrollLeft + LBL || x > tl.scrollLeft + tl.clientWidth - 24) tl.scrollLeft = Math.max(0, x - LBL - 24); } // keep the playhead in sight
}
function seek(tt: number) { t = Math.max(0, Math.min(S.duration, tt)); draw(); updPH(); if (!playing) renderInspector(); }
function follow(move: (e: PointerEvent) => void, up?: () => void) {
  const end = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); up?.(); };
  addEventListener('pointermove', move); addEventListener('pointerup', end);
}
$('timeline').addEventListener('pointerdown', (e: any) => {
  if (e.button !== 0) return;
  const tl = $('timeline'), r = tl.getBoundingClientRect();
  if (e.clientX - r.left > tl.clientWidth || e.clientY - r.top > tl.clientHeight) return; // a scrollbar, not the timeline
  const tOf = (cx: number) => Math.max(0, Math.min(S.duration, Math.round((((cx - r.left + tl.scrollLeft - LBL) / tlW()) * S.duration) * S.fps) / S.fps));
  // What was pressed: a button in a track header, the end of a bar, a keyframe or bar, a track header, else the row.
  const raw = e.target as HTMLElement;
  const tg = (raw.closest('#addFx, #addNote') || raw.closest('.noteend, .fxend') || raw.closest('.kf, .fxnode, .link, .notebar, .tl') || raw.closest('.trow') || raw) as HTMLElement, id = tg.dataset.id;
  if (tg.id === 'addFx') { snapshot(); addEffectNode(); return changed(); }
  if (tg.id === 'addNote') { snapshot(); addNote(); return changed(); }
  if (tg.classList.contains('noteend')) { // drag the end of a skill note: how long it covers
    const q = S.notes[+tg.parentElement!.dataset.k!];
    snapshot(); return follow((ev) => { q.dur = Math.max(0.1, +(tOf(ev.clientX) - q.t).toFixed(2)); renderTimeline(); }, changed);
  }
  if (tg.closest('.notebar')) { sel = 'notes'; selKey = +(tg.closest('.notebar') as HTMLElement).dataset.k!; return renderUI(); }
  if (tg.classList.contains('fxnode')) { // arm a node: clicking keyframes now wires or unwires them
    const fid = tg.dataset.fx!; armed = armed === fid ? null : fid; sel = 'fx:' + fid; selKey = null;
    status(armed ? 'Wiring: click keyframes to link or unlink them, Esc to stop' : ''); return renderUI();
  }
  if (tg.classList.contains('fxend')) { // drag the end of a bar: how long that effect lasts on that key
    const bar = tg.parentElement!, k = objOf(bar.dataset.id!).keys[+bar.dataset.k!], u = k.use[+bar.dataset.u!];
    snapshot(); return follow((ev) => { u.dur = Math.max(0.05, +(tOf(ev.clientX) - k.t).toFixed(2)); renderTimeline(); draw(); }, changed);
  }
  if (tg.classList.contains('kf') && armed && id !== 'music' && id !== 'notes') {
    const k = objOf(id!).keys[+tg.dataset.k!], j = (k.use ||= []).findIndex((u: any) => u.node === armed);
    snapshot();
    if (j >= 0) k.use.splice(j, 1); else k.use.push({ node: armed, dur: S.effects.find((e: any) => e.id === armed)?.dur ?? 0.4 });
    if (!k.use.length) delete k.use;
    return changed();
  }
  if (tg.classList.contains('kf')) {
    const o = objOf(id!), k = o.keys[+tg.dataset.k!];
    snapshot(); sel = id!; selKey = +tg.dataset.k!; seek(k.t); renderUI();
    return follow((ev) => { k.t = tOf(ev.clientX); sortKeys(o); selKey = o.keys.indexOf(k); seek(k.t); renderTimeline(); }, changed);
  }
  if (tg.classList.contains('link')) { sel = id!; selKey = +tg.dataset.k!; return renderUI(); }
  if (tg.classList.contains('tl')) return select(id === 'env' || id === 'effects' ? null : id!);
  if (e.clientX - r.left < LBL) return;
  if (id && id !== 'env' && id !== 'effects' && id !== sel) select(id);
  seek(tOf(e.clientX));
  follow((ev) => seek(tOf(ev.clientX)));
});

// ---------- playback ----------
let last = 0;
function loop(now: number) {
  if (!playing) return;
  t += (now - last) / 1000; last = now;
  if (t > S.duration) { t = 0; startAudio(S, proj, 0); }
  draw(); updPH(); requestAnimationFrame(loop);
}
async function togglePlay() {
  playing = !playing; setPlay();
  if (playing) {
    try { await startAudio(S, proj, t); } catch (e: any) { status('Sound error: ' + e.message); }
    last = performance.now(); requestAnimationFrame(loop);
  } else { stopAudio(); renderUI(); }
}

// ---------- import ----------
function uid(base: string) {
  let id = base.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'layer';
  const b = id; let i = 1;
  while (S.layers.some((l: any) => l.id === id)) id = `${b}-${++i}`;
  return id;
}
async function addImage(blob: Blob, name: string, x = 0, y = 0, scale?: number) {
  const id = uid(name), ext = (blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
  const src = await upload(`assets/${id}.${ext}`, blob);
  if (scale === undefined) { const bm = await createImageBitmap(blob), [w, h] = dims(); scale = +Math.min(1, w / bm.width, h / bm.height).toFixed(3); }
  const l: any = { id, name, src, x, y, keys: [] };
  if (scale !== 1) l.scale = scale;
  S.layers.push(l); sel = id;
  return l;
}
async function importPsd(f: File) {
  const psd = readPsd(await f.arrayBuffer(), { skipCompositeImageData: true, skipThumbnail: true });
  const [W, H] = dims(), k = +Math.min(W / psd.width, H / psd.height).toFixed(4), flat: any[] = [];
  const walk = (ls: any[] | undefined) => ls?.forEach((l) => (l.children ? walk(l.children) : flat.push(l)));
  walk(psd.children);
  for (const pl of flat) {
    if (!pl.canvas?.width) continue;
    const blob: Blob = await new Promise((ok) => pl.canvas.toBlob(ok, 'image/png'));
    const cx = (pl.left + pl.canvas.width / 2 - psd.width / 2) * k, cy = (pl.top + pl.canvas.height / 2 - psd.height / 2) * k;
    const l = await addImage(blob, pl.name || 'layer', Math.round(cx), Math.round(cy), k);
    if (pl.hidden) l.hidden = true;
    if (pl.opacity !== undefined && pl.opacity < 1) l.opacity = +pl.opacity.toFixed(3);
  }
}
async function importFiles(files: File[]) {
  if (!files.length) return;
  return operation('file import',async()=>{
    snapshot();status('Importing…');
    for(const file of files){
      assertAlive();
      if(/\.(mp3|wav|m4a|ogg|aac)$/i.test(file.name)){const src=await upload('assets/'+file.name.replace(/[^\w.-]/g,'_'),file);assertAlive();(S.sounds||=[]).push({t:+t.toFixed(3),src});}
      else if(file.name.toLowerCase().endsWith('.psd'))await importPsd(file);
      else await addImage(file,file.name.replace(/\.\w+$/,''));
      assertAlive();
    }
    await syncNodes();assertAlive();changed();await save();await life.flush();status(`Imported ${files.length} file(s)`);
  });
}
async function addText() {
  const t0 = +t.toFixed(3);
  await addLayer({ id: uid('bubble'), name: 'Speech bubble', type: 'text', text: 'Yo! Welcome to Carmic.', size: 64, cps: 24, typeAt: +(t0 + 0.3).toFixed(3),
    keys: [{ t: t0, scale: 0 }, { t: +(t0 + 0.3).toFixed(3), scale: 1, ease: 'back' }] });
}

// ---------- output ----------
async function waitBounded<T>(promise: Promise<T>, milliseconds = 30000): Promise<T> {
  assertAlive();
  let timer: any, rejectAbort: any;
  const cancelled = new Promise<never>((_, reject) => {
    rejectAbort = () => reject(Error('Editor operation cancelled'));
    abortSignal.addEventListener('abort', rejectAbort, {once: true});
    timer = setTimeout(() => reject(Error('Editor operation deadline exceeded')), milliseconds);
  });
  try { const value = await Promise.race([promise, cancelled]); assertAlive(); return value; }
  finally { clearTimeout(timer); abortSignal.removeEventListener('abort', rejectAbort); }
}
// Where an export is written while it is encoded. A short one is held in memory, as before. A long one goes to the
// browser's private file store (OPFS) as it is encoded, so it is never all in memory; it is then sent to the server
// in pieces and the local copy is removed.
async function exportStore(bytes: number) {
  const memory = () => { const target = new ArrayBufferTarget(); return {disk: false, target, fastStart: 'in-memory' as const, blob: async () => new Blob([target.buffer], {type: 'video/mp4'}), discard: async () => {}}; };
  if (bytes <= LIMITS.pieceUploadOver) return memory();
  let dir: any, room = Infinity;
  try {
    dir = await navigator.storage.getDirectory();
    // An export this editor left behind (a closed tab, a crash) is removed once it is six hours old.
    for await (const [name, handle] of dir.entries()) if (/^carmic-export-.*\.mp4$/.test(name) && Date.now() - (await handle.getFile()).lastModified > 6 * 3600e3) await dir.removeEntry(name).catch(() => {});
    const e = await navigator.storage.estimate(); if (e.quota) room = e.quota - (e.usage || 0);
  } catch (_) { dir = null; }
  if (dir && room < bytes * 1.1) throw Error(`This export needs about ${Math.ceil(bytes / 1048576)} MB of browser storage and ${Math.max(0, Math.floor(room / 1048576))} MB is free.`);
  if (dir) {
    const name = `carmic-export-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.mp4`;
    try {
      const handle = await dir.getFileHandle(name, {create: true}), stream = await handle.createWritable();
      let closed = false;
      return {disk: true, target: new FileSystemWritableFileStreamTarget(stream), fastStart: false as const,
        blob: async () => { await stream.close(); closed = true; return (await handle.getFile()) as Blob; },
        discard: async () => { if (!closed) await stream.abort().catch(() => {}); await dir.removeEntry(name).catch(() => {}); }};
    } catch (_) { await dir.removeEntry(name).catch(() => {}); }
  }
  if (bytes > LIMITS.exportMemoryBytes) throw Error(`This browser has no private file store for a long export, and in memory the limit is ${Math.round(LIMITS.exportMemoryBytes / 1048576)} MB (this one is about ${Math.ceil(bytes / 1048576)} MB). Use Chrome or Edge, or a smaller size.`);
  return memory();
}
async function exportMp4() {
  const no = exportRefusal(); if (no) throw Error(no); // said before anything starts: a refusal is not a failed save
  return operation('MP4 export', async () => {
    validate(S); if (!('VideoEncoder' in window)) throw Error('MP4 export needs Chrome or Edge');
    const plan = exportPlan(S); if (plan.reason) throw Error(plan.reason);
    await save(); await life.flush(); assertAlive();
    const project = proj, scene = structuredClone(S), {width: w, height: h, scale, fps, frames: count} = plan, originalTime = t;
    const config = {codec: plan.codec, width: w, height: h, bitrate: plan.bitrate, framerate: fps};
    if (typeof (VideoEncoder as any).isConfigSupported === 'function' && !(await waitBounded(VideoEncoder.isConfigSupported(config))).supported) throw Error(`This browser cannot encode H.264 at ${w}×${h}, ${fps} fps. Pick a smaller size or a lower frame rate.`);
    let encoder: VideoEncoder | null = null, encodeError: any = null, store: Awaited<ReturnType<typeof exportStore>> | null = null;
    // No fixed length: a long export may take as long as it needs, but it must keep moving.
    let moved = performance.now();
    const check = () => {assertAlive(); if (encodeError) throw encodeError; if (performance.now() - moved > 60000) throw Error('Export stopped moving for a minute');};
    try {
      const withAudio = await waitBounded(audioOk()); check();
      store = await exportStore(plan.bytes); check();
      const muxer = new Muxer({target: store.target as any, video: {codec:'avc',width:w,height:h}, ...(withAudio ? {audio:{codec:'aac',sampleRate:SR,numberOfChannels:2}} : {}), fastStart: store.fastStart});
      encoder = new VideoEncoder({output:(chunk,metadata)=>{try{muxer.addVideoChunk(chunk,metadata);}catch(e){encodeError=e;}},error:error=>{encodeError=error;}});
      encoder.configure(config);check();setOutput(true, scale);
      let breath = performance.now(); // the page gets a turn at least every 100 ms, so the status moves and the editor can be closed
      for(let i=0;i<count;i++) {
        check();t=i/fps;draw(false);
        const frame=new VideoFrame(app.canvas,{timestamp:Math.round(i*1e6/fps),duration:Math.round(1e6/fps)});
        try{encoder.encode(frame,{keyFrame:i%(fps*2)===0});}finally{frame.close();}
        while(encoder.encodeQueueSize>8){check();await waitBounded(new Promise<void>(r=>setTimeout(r,4)),1000);}
        moved=performance.now();
        if(moved-breath>100||i===0){status(`Exporting ${w}×${h} ${Math.round(i/count*100)}%`);await new Promise<void>(r=>setTimeout(r,0));breath=performance.now();}
      }
      await waitBounded(encoder.flush(), 30000 + count * 20);check();moved=performance.now();
      if(withAudio){status('Mixing sound…');const wait=30000+scene.duration*1000,mixed=await waitBounded(mixFor(scene,project),wait);check();moved=performance.now();await waitBounded(encodeAudio(mixed,muxer),wait);check();}
      muxer.finalize();check();moved=performance.now();
      const file=await store.blob();check();
      const mb=(n:number)=>(n/1048576).toFixed(1)+' MB';
      status(`Saving ${mb(file.size)}…`);
      const relative=await upload('export.mp4',file,project,(sent,total)=>status(`Sending ${mb(sent)} of ${mb(total)}`));assertAlive();
      status(`Exported projects/${project}/${relative} · ${w}×${h}, ${fps} fps, ${mb(file.size)}${withAudio?' with sound':' (no sound: AAC encoder unavailable)'}`);
      return relative;
    } finally {
      if(encoder){try{encoder.close();}catch(_){}}
      if(store)await store.discard().catch(()=>{});
      t=originalTime;setOutput(false);
    }
  });
}
// Save the sounds as WAV files in projects/<name>/sounds: the full soundtrack, the generated music, and every synth sound.
async function saveSounds() {
  return operation('sound export',async()=>{
    await save();await life.flush();const project=proj,scene=structuredClone(S);status('Saving sounds…');
    const saved=[await upload('sounds/soundtrack.wav',toWav(await waitBounded(mixFor(scene,project))),project)];
    if(scene.music)saved.push(await upload('sounds/music.wav',toWav(await waitBounded(renderMusic(scene,project))),project));
    for(const sound of SFX){assertAlive();saved.push(await upload(`sounds/sfx-${sound}.wav`,toWav(await waitBounded(renderSfx(sound))),project));}
    status(`Saved ${saved.length} sounds in projects/${project}/sounds`);return saved;
  });
}
// Contact sheet of frames: the cheap way for an agent (or you) to check the whole shot at once.
async function proofSheet(at?: number[]) {
  return operation('proof sheet', async () => {
    validate(S); if(at&&(at.length>LIMITS.proofFrames||at.some(x=>!Number.isFinite(x)||x<0||x>S.duration)))throw Error(`Proof limited to ${LIMITS.proofFrames} in-range frames`);
    await save(); await life.flush();
    const project=proj,times=at?.length?at:Array.from({length:12},(_,i)=>S.duration*i/11);
    const [w,h]=dims(),cols=S.format==='vertical'?6:4,cw=300,ch=Math.round(cw*h/w),rows=Math.ceil(times.length/cols),originalTime=t;
    const canvas=mk('canvas',{width:cols*cw,height:rows*(ch+28)}) as HTMLCanvasElement, g=canvas.getContext('2d')!;
    g.fillStyle='#111';g.fillRect(0,0,canvas.width,canvas.height);g.font='16px monospace';
    try {
      setOutput(true);
      for(let i=0;i<times.length;i++){assertAlive();t=times[i];draw(false);const x=i%cols*cw,y=Math.floor(i/cols)*(ch+28);g.drawImage(app.canvas,x,y,cw,ch);g.fillStyle='#fff';g.fillText(`${t.toFixed(2)}s`,x+6,y+ch+20);}
      const blob=await waitBounded(new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Proof encoder failed')),'image/png')));
      const relative=await upload('proof.png',blob,project);assertAlive();status(`Proof sheet saved: projects/${project}/${relative}`);return relative;
    }finally{t=originalTime;setOutput(false);}
  });
}

// ---------- wiring ----------
$('fmt').onchange = (e: any) => { if (!FORMATS[e.target.value]) return; snapshot(); S.format = e.target.value; applyFormat(); changed(); };
$('quality').onchange = (e: any) => { if (!QUALITIES[e.target.value]) return; snapshot(); S.quality = e.target.value; applyFormat(); changed(); };
$('fps').onchange = (e: any) => { const f = Math.round(+e.target.value); if (!(f >= 1 && f <= LIMITS.fps)) return; snapshot(); S.fps = f; applyFormat(); changed(); };
$('play').onclick = togglePlay;
$('undo').onclick = undo;
$('export').onclick = () => { const no = exportRefusal(); if (no) return notice(no); return exportMp4(); };
$('notice').onclick = () => notice('');
$('proof').onclick = () => proofSheet();
$('addText').onclick = () => operation('add text',async()=>{snapshot();await addText();assertAlive();changed();await life.flush();}).catch(showError);
$('importBtn').onclick = () => $('file').click();
$('zoomIn').onclick = () => zoomTo(disp * 1.25);
$('zoomOut').onclick = () => zoomTo(disp / 1.25);
$('zoomPct').onclick = () => zoomTo(1);
$('zoomFit').onclick = () => fit();
$('clean').onclick = () => { cleanTL = !cleanTL; renderTimeline(); };
const zoomTimeline = (z: number) => { tlZoom = Math.min(24, Math.max(1, z)); if (tlZoom < 1.05) tlZoom = 1; renderTimeline(); const tl = $('timeline'); tl.scrollLeft = Math.max(0, tX(t) - tl.clientWidth / 2); };
$('tlZoomIn').onclick = () => zoomTimeline(tlZoom * 1.5);
$('tlZoomOut').onclick = () => zoomTimeline(tlZoom / 1.5);
$('tlZoomPct').onclick = () => zoomTimeline(1);
$('timeline').addEventListener('wheel', (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoomTimeline(tlZoom * Math.exp(-e.deltaY * 0.004)); }, { passive: false });
// The toolbar's two menus: one open at a time; a click elsewhere or Escape closes them.
const menus = [...document.querySelectorAll('details.menu')] as HTMLDetailsElement[];
for (const m of menus) m.addEventListener('toggle', () => { if (m.open) for (const o of menus) if (o !== m) o.open = false; });
addEventListener('pointerdown', (e) => { for (const m of menus) if (m.open && !m.contains(e.target as Node)) m.open = false; }, true);
$('proof').addEventListener('click', () => { for (const m of menus) m.open = false; });
$('aiSel').onclick = () => setBoxMode(boxMode === 'ai' ? null : 'ai');
$('varSel').onclick = () => setBoxMode(boxMode === 'var' ? null : 'var');
$('descSel').onclick = () => setBoxMode(boxMode === 'desc' ? null : 'desc');
$('file').onchange = (e: any) => { importFiles([...e.target.files]); e.target.value = ''; };
$('proj').onchange = (e: any) => load(e.target.value);
$('newProj').onclick = async () => { const n = prompt('New project name')?.trim().replace(/[^\w.-]/g, '_'); if (n) { await load(n); refreshProjects(); } };
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); importFiles([...(e.dataTransfer?.files || [])]); });
addEventListener('resize', () => { fit(); renderTimeline(); });
addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); return $('search').focus(); }
  if ((e.target as HTMLElement).matches('input, textarea, select')) return;
  if (e.key === '/') { e.preventDefault(); return $('search').focus(); }
  const o = objOf(sel), onControl = !!(e.target as HTMLElement).closest?.('button, summary, a, [role="button"]');
  if (e.key === 'Enter' && pen) { e.preventDefault(); commitPen(); }
  else if (onControl && (e.code === 'Space' || e.key === 'Enter')) return; // the control acts on it
  else if (e.key === 'Escape') { for (const m of menus) m.open = false; closeMenu(); setBoxMode(null); pendingRects = []; pen = null; armed = null; vars.style.display = 'none'; renderUI(); }
  else if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
  else if (e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey) fit(); // free canvas: back to the whole frame
  else if (e.key.toLowerCase() === 'c' && !e.ctrlKey && !e.metaKey && o && isLayerSel()) centerOrigin(o);
  else if (e.key.toLowerCase() === 'k' && o && sel !== 'music' && sel !== 'notes') { snapshot(); setProps(o, stateAt(o, propsOf(sel), t), true); changed(); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && o) {
    snapshot();
    if (selKey !== null) { o.keys.splice(selKey, 1); selKey = null; changed(); }
    else if (isLayerSel()) layerAction(sel!, 'del');
  } else if (e.key.startsWith('Arrow') && o && isLayerSel() && !o.lock) {
    e.preventDefault(); snapshot();
    const d = e.shiftKey ? 10 : 1, v = stateAt(o, LAYER_PROPS, t);
    setProps(o, { x: v.x + (e.key === 'ArrowLeft' ? -d : e.key === 'ArrowRight' ? d : 0), y: v.y + (e.key === 'ArrowUp' ? -d : e.key === 'ArrowDown' ? d : 0) });
    changed();
  }
});
// An agent edited scene.yaml on disk: reload it live.
import.meta.hot?.on('carmic:scene', async (p: string) => {
  if (p !== proj) return;
  const r = await fetch('/api/scene/' + encodeURIComponent(proj));
  if (!r.ok) return status('scene.yaml error: ' + (await r.text()));
  snapshot(); S = normalize(await r.json()); selKey = null; trig = computeTriggers(S); await syncNodes(); applyFormat(); renderUI(); status('Reloaded: scene.yaml changed on disk');
});

const qs = new URLSearchParams(location.search), job = qs.get('do'); // ?do=proof (optionally &at=1,2.5,4) or ?do=export, for agents
const at = qs.get('at')?.split(',').map(Number).filter((x) => !isNaN(x));
await refreshProjects();
await load(proj);
if (job === 'proof') await proofSheet(at);
if (job === 'export') await exportMp4();
if (job === 'sounds') await saveSounds();
if (job === 'cutout') { const o = objOf(qs.get('layer')); if (o) await cutoutBg(o); await new Promise((r) => setTimeout(r, 600)); } // let the autosave land
if (job) document.title = 'carmic:done';

window.CarmicEditor={
  proofSheet,exportMp4,save,load,prepareClose,limits:LIMITS,exportPlan:()=>exportPlan(S),
  state:()=>({project:proj,time:t,output:isOutput,busy:life.busy,dirty:life.dirty,error:persistentError,paused:life.paused}),
  scene:()=>structuredClone(S),
  updateScene:async(next:any)=>operation('scene edit',async()=>{validate(next);const replacement=normalize(structuredClone(next));await life.flush();assertAlive();S=replacement;trig=computeTriggers(S);await syncNodes();assertAlive();applyFormat();renderUI();await save();await life.flush();}),
  importImage:async(blob:Blob,name:string)=>operation('image import',async()=>{snapshot();await addImage(blob,name);assertAlive();await syncNodes();assertAlive();changed();await save();await life.flush();})
};
