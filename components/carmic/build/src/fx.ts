import { Filter, GlProgram } from 'pixi.js';

// One "style" shader per layer (and one for the camera): halftone, red/cyan colour doubling, glitch slices and flash.
const vertex = `in vec2 aPosition;
out vec2 vTextureCoord;
uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;
vec4 filterVertexPosition(void) {
  vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
  position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
  return vec4(position, 0.0, 1.0);
}
vec2 filterTextureCoord(void) { return aPosition * (uOutputFrame.zw * uInputSize.zw); }
void main(void) { gl_Position = filterVertexPosition(); vTextureCoord = filterTextureCoord(); }`;

const fragment = `in vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform highp vec4 uInputSize;
uniform highp vec4 uInputClamp;
uniform float uHalftone;
uniform float uDot;
uniform float uSplit;
uniform float uGlitch;
uniform float uSeed;
uniform float uFlash;
uniform float uReveal;
uniform float uRevealMode;
uniform vec3 uKey;
uniform float uKeyOn;
uniform float uKeyTol;
uniform float uKeySoft;
uniform float uHue;
uniform float uSat;
uniform float uBright;
float rnd(float x) { return fract(sin(x * 91.17 + uSeed * 13.7) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = fract(sin(dot(i, vec2(12.9898, 78.233))) * 43758.5453), b = fract(sin(dot(i + vec2(1.0, 0.0), vec2(12.9898, 78.233))) * 43758.5453);
  float c = fract(sin(dot(i + vec2(0.0, 1.0), vec2(12.9898, 78.233))) * 43758.5453), d = fract(sin(dot(i + vec2(1.0, 1.0), vec2(12.9898, 78.233))) * 43758.5453);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
vec4 tex(vec2 uv) { return texture(uTexture, clamp(uv, uInputClamp.xy, uInputClamp.zw)); }
void main(void) {
  vec2 uv = vTextureCoord;
  vec2 px = uInputSize.zw;
  if (uGlitch > 0.0) {
    float band = floor(uv.y * uInputSize.y / 16.0);
    if (rnd(band) < uGlitch * 0.7) uv.x += (rnd(band + 7.0) - 0.5) * uGlitch * 90.0 * px.x;
  }
  vec4 c = tex(uv);
  float s = uSplit + uGlitch * 10.0;
  if (s > 0.0) {
    vec4 l = tex(uv - vec2(s, 0.0) * px);
    vec4 r = tex(uv + vec2(s, 0.0) * px);
    c = vec4(l.r, r.g, r.b, max(c.a, max(l.a, r.a)));
  }
  if (uHue != 0.0 || uSat != 1.0 || uBright != 1.0) { // recolour any PNG: rotate hue, then saturation and brightness
    vec3 rgb = c.rgb / max(c.a, 0.0001), k = vec3(0.57735);
    rgb = rgb * cos(uHue) + cross(k, rgb) * sin(uHue) + k * dot(k, rgb) * (1.0 - cos(uHue));
    rgb = mix(vec3(dot(rgb, vec3(0.299, 0.587, 0.114))), rgb, uSat) * uBright;
    c.rgb = clamp(rgb, 0.0, 1.0) * c.a;
  }
  if (uHalftone > 0.0) {
    vec2 q = mat2(0.7071, -0.7071, 0.7071, 0.7071) * (uv * uInputSize.xy);
    vec2 cell = (fract(q / uDot) - 0.5) * uDot;
    float lum = dot(c.rgb, vec3(0.299, 0.587, 0.114)) / max(c.a, 0.001);
    float rad = uDot * 0.6 * sqrt(clamp(1.0 - lum, 0.0, 1.0));
    float dotMask = 1.0 - smoothstep(rad - 0.8, rad + 0.8, length(cell));
    c.rgb = mix(c.rgb, c.rgb * mix(1.0, 0.3, dotMask), uHalftone);
  }
  c.rgb = mix(c.rgb, vec3(c.a), uFlash);
  if (uKeyOn > 0.5) { // smart mask: remove a background colour, with a soft edge
    float k = distance(c.rgb / max(c.a, 0.001), uKey);
    c *= smoothstep(uKeyTol, uKeyTol + uKeySoft, k);
  }
  if (uReveal < 1.0) { // smart fade: dissolve in through halftone dots, noise or glitch bands
    vec2 px2 = uv * uInputSize.xy;
    float m;
    if (uRevealMode < 1.5) {
      vec2 cell = (fract((mat2(0.7071, -0.7071, 0.7071, 0.7071) * px2) / 14.0) - 0.5) * 14.0;
      float r = uReveal * 10.5;
      m = 1.0 - smoothstep(r - 0.8, r + 0.8, length(cell));
    } else if (uRevealMode < 2.5) { float n = vnoise(px2 / 14.0); m = smoothstep(n - 0.06, n + 0.06, uReveal); }
    else m = step(rnd(floor(px2.y / 10.0) + 3.0), uReveal);
    c *= m;
  }
  finalColor = c;
}`;

export function makeFx() {
  return new Filter({
    resolution: fxResolution,
    glProgram: GlProgram.from({ vertex, fragment, name: 'carmic-fx' }),
    resources: {
      fx: {
        uHalftone: { value: 0, type: 'f32' }, uDot: { value: 8, type: 'f32' }, uSplit: { value: 0, type: 'f32' },
        uGlitch: { value: 0, type: 'f32' }, uSeed: { value: 0, type: 'f32' }, uFlash: { value: 0, type: 'f32' },
        uReveal: { value: 1, type: 'f32' }, uRevealMode: { value: 0, type: 'f32' }, uKey: { value: new Float32Array([1, 1, 1]), type: 'vec3<f32>' },
        uKeyOn: { value: 0, type: 'f32' }, uKeyTol: { value: 0.12, type: 'f32' }, uKeySoft: { value: 0.06, type: 'f32' },
        uHue: { value: 0, type: 'f32' }, uSat: { value: 1, type: 'f32' }, uBright: { value: 1, type: 'f32' },
      },
    },
    padding: 48,
  });
}

// Liquid shapes (like Moho's): soft blobs are summed, then this cuts them at a threshold so they merge like liquid,
// coloured with a top-to-bottom gradient.
const liquidFrag = `in vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform vec3 uA;
uniform vec3 uB;
void main(void) {
  float a = smoothstep(0.46, 0.54, texture(uTexture, vTextureCoord).a);
  finalColor = vec4(mix(uA, uB, vTextureCoord.y) * a, a);
}`;
const rgb = (hex: string) => { const n = parseInt(hex.replace('#', ''), 16); return new Float32Array([(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]); };
// Effect passes are drawn at this many pixels to a stage pixel (1 in the editor, more in a larger export).
let fxResolution = 1;
export const setFxResolution = (r: number) => { fxResolution = r; };
export function makeLiquid(a: string, b: string) {
  return new Filter({
    resolution: fxResolution,
    glProgram: GlProgram.from({ vertex, fragment: liquidFrag, name: 'carmic-liquid' }),
    resources: { liq: { uA: { value: rgb(a), type: 'vec3<f32>' }, uB: { value: rgb(b), type: 'vec3<f32>' } } },
  });
}

// Deterministic noise, so preview, proof sheet and export always match.
export const rnd = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

// Hit effects fire around keys that carry `fx`: a quick rise just before the key, then a fast decay.
export function hitsAt(o: any, t: number) {
  const out: Record<string, number> = {};
  for (const k of o.keys || []) {
    if (!k.fx) continue;
    const d = t - k.t, e = d < -0.08 ? 0 : d < 0 ? (d + 0.08) / 0.08 : d > 0.7 ? 0 : Math.exp(-d / 0.14);
    if (e > 0.01) out[k.fx] = Math.max(out[k.fx] || 0, e);
  }
  return out;
}

// Move effects sit on the line into a key that has `move`: they swell mid-move and fade at both ends.
export function movesAt(o: any, t: number) {
  const out: Record<string, number> = {}, ks = o.keys || [];
  for (let i = 1; i < ks.length; i++) {
    const a = ks[i - 1], b = ks[i];
    if (b.move && t > a.t && t < b.t) out[b.move] = Math.sin((Math.PI * (t - a.t)) / (b.t - a.t));
  }
  return out;
}

// Effect nodes: an effect wired to keyframes (key `use: [{ node, dur }]`) runs for `dur` seconds from each key:
// a quick attack, a hold, then a soft release over the last 30%.
export const FX_KINDS = ['glitch', 'doubling', 'flash', 'shake', 'punch', 'halftone'];
export const FX_COLOR: Record<string, string> = { glitch: '#7af4ff', doubling: '#fe7ab3', flash: '#ffffff', shake: '#ffb02e', punch: '#ff5a5a', halftone: '#b48cff' };
export function effectLinks(S: any, o: any, t: number) {
  const out: Record<string, number> = {};
  for (const k of o.keys || []) for (const u of k.use || []) {
    const e = S.effects?.find((q: any) => q.id === u.node), D = u.dur ?? e?.dur ?? 0.4, d = t - k.t;
    if (!e || d < 0 || d > D) continue;
    const env = Math.min(1, d / 0.05) * (d > D * 0.7 ? (D - d) / (D * 0.3) : 1) * (e.amount ?? 1);
    out[e.kind] = Math.max(out[e.kind] || 0, env);
  }
  return out;
}

// A jagged lightning bolt from (x1, y1) to (x2, y2) by midpoint displacement; same seed, same bolt.
export function bolt(x1: number, y1: number, x2: number, y2: number, seed: number, jitter = 0.35, depth = 5) {
  let pts = [[x1, y1], [x2, y2]], d = Math.hypot(x2 - x1, y2 - y1) * jitter;
  for (let k = 0; k < depth; k++) {
    const np = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i], nx = -(by - ay), ny = bx - ax, len = Math.hypot(nx, ny) || 1, o = (rnd(seed + k * 97 + i * 13) - 0.5) * d;
      np.push([(ax + bx) / 2 + (nx / len) * o, (ay + by) / 2 + (ny / len) * o], [bx, by]);
    }
    pts = np; d /= 2;
  }
  return pts.flat();
}

// Fill one frame's uniforms. Returns false when nothing is active, so idle layers skip the filter.
export function applyFx(f: Filter, fx: any, hit: any, t: number, seed: number, extra: { reveal?: number; key?: any; hue?: number; sat?: number; bright?: number } = {}) {
  const u = (f.resources as any).fx.uniforms, step = Math.floor(t * 12);
  u.uHalftone = fx.halftone || 0;
  u.uDot = fx.dot || 8;
  u.uSplit = (fx.doubling || 0) + (hit.doubling || 0) * 14;
  u.uGlitch = Math.min(1, (fx.glitch || 0) * (rnd(step + seed) > 0.6 ? 1 : 0.12) + (hit.glitch || 0));
  u.uSeed = step + seed;
  u.uFlash = (hit.flash || 0) * 0.85;
  u.uReveal = Math.min(1, Math.max(0, extra.reveal ?? 1));
  u.uRevealMode = ({ halftone: 1, noise: 2, glitch: 3 } as any)[fx.fade] || 1;
  u.uKeyOn = extra.key ? 1 : 0;
  if (extra.key) { u.uKey = rgb(extra.key.color || '#ffffff'); u.uKeyTol = extra.key.tol ?? 0.12; u.uKeySoft = extra.key.soft ?? 0.06; }
  u.uHue = ((extra.hue || 0) * Math.PI) / 180; u.uSat = extra.sat ?? 1; u.uBright = extra.bright ?? 1;
  return !!(u.uHalftone || u.uSplit || u.uGlitch || u.uFlash || u.uKeyOn || u.uReveal < 1 || u.uHue || u.uSat !== 1 || u.uBright !== 1);
}
