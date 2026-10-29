// Motion math shared by the editor and the sound mixer, so picture and sound always agree:
// ping-pong paths, motion presets, link actions (chains), reactions, and the mesh maths for warp pins and bones.
import { valueAt, EASES } from './core/scene';

// ---------- ping-pong paths: a smooth curve through the points, travelled at even speed ----------
const pathCache = new Map<string, { pts: number[][]; len: number[]; total: number }>();
function samplePath(pts: number[]) {
  const key = pts.join(',');
  let c = pathCache.get(key);
  if (c) return c;
  const P: number[][] = [], out: number[][] = [];
  for (let i = 0; i < pts.length; i += 2) P.push([pts[i], pts[i + 1]]);
  for (let i = 0; i < P.length - 1; i++) { // Catmull-Rom: every point is a curve point
    const p0 = P[i - 1] || P[i], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2] || p2;
    for (let s = 0; s < 16; s++) {
      const u = s / 16, u2 = u * u, u3 = u2 * u;
      out.push([0, 1].map((d) => 0.5 * (2 * p1[d] + (p2[d] - p0[d]) * u + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * u2 + (3 * p1[d] - p0[d] - 3 * p2[d] + p3[d]) * u3)));
    }
  }
  out.push(P[P.length - 1]);
  const len = [0];
  for (let i = 1; i < out.length; i++) len.push(len[i - 1] + Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]));
  c = { pts: out, len, total: len[len.length - 1] || 1 };
  pathCache.set(key, c);
  return c;
}
export function pathAt(pts: number[], p: number) { // p 0..1 along the path -> [x, y, heading in degrees]
  const c = samplePath(pts), d = Math.min(1, Math.max(0, p)) * c.total;
  let i = 1;
  while (i < c.len.length - 1 && c.len[i] < d) i++;
  const a = c.pts[i - 1], b = c.pts[i], u = (d - c.len[i - 1]) / (c.len[i] - c.len[i - 1] || 1);
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI];
}
export const pathPoints = (pts: number[]) => samplePath(pts).pts;
// Progress along a path: `p` keys give full motion-graph control; otherwise path.t = [start, end] with path.ease, once, loop or bounce.
export function progress(l: any, t: number) {
  if (l.keys?.some((k: any) => k.p !== undefined)) return valueAt(l, 'p', t);
  const [t0, t1] = l.path.t || [0, 1], raw = (t - t0) / (t1 - t0 || 1), e = EASES[l.path.ease] || EASES.linear;
  if (raw <= 0) return 0;
  if (l.path.repeat === 'loop') return e(raw % 1);
  if (l.path.repeat === 'bounce') { const k = raw % 2; return e(k < 1 ? k : 2 - k); }
  return e(Math.min(1, raw));
}

// ---------- motion presets (background and physics) ----------
// spin deg/s, orbit [radius, turns/s], drift [vx, vy] px/s, pulse (scale), sway (deg), bob (px),
// parallax (0-1: follows the camera, so it looks far away), fall: start time (gravity), wind: [start, strength].
export function motionAt(m: any, t: number) {
  const o = { x: 0, y: 0, rot: 0, scale: 1 };
  if (!m) return o;
  if (m.spin) o.rot += m.spin * t;
  if (m.orbit) { const [r, f = 0.25] = m.orbit, a = t * f * Math.PI * 2; o.x += Math.cos(a) * r; o.y += Math.sin(a) * r; }
  if (m.drift) { o.x += m.drift[0] * t; o.y += (m.drift[1] || 0) * t; }
  if (m.pulse) o.scale *= 1 + Math.sin(t * Math.PI * 2) * m.pulse;
  if (m.sway) o.rot += Math.sin(t * Math.PI) * m.sway;
  if (m.bob) o.y += Math.sin(t * Math.PI) * m.bob;
  // cycles for runs and walks: [amount, cycles per second, phase 0-1]; swing turns, hop lifts
  if (m.swing) { const [a, f = 1, ph = 0] = m.swing; o.rot += Math.sin((t * f + ph) * Math.PI * 2) * a; }
  if (m.hop) { const [a, f = 1, ph = 0] = m.hop; o.y += Math.sin((t * f + ph) * Math.PI * 2) * a; }
  if (m.fall !== undefined && t > m.fall) { const d = t - m.fall; o.y += 0.5 * 2200 * d * d; o.rot += d * 140; }
  if (m.wind) { const [t0, k = 1] = m.wind, d = t - t0; if (d > 0) { o.x += 320 * k * d; o.y += Math.sin(d * 5) * 30 * k - 60 * k * d; o.rot += Math.sin(d * 6) * 18 * k; } }
  return o;
}

// ---------- link action: chain reactions ----------
// A layer's pose: keys, path, motion presets, then links. `link` drives a property from another layer's property,
// `delay` seconds later, so B linked to A and C linked to B ripple like a chain.
export function poseAt(S: any, l: any, t: number, depth = 0): Record<string, number> {
  const v: any = {};
  for (const p of ['x', 'y', 'scale', 'rot', 'opacity', 'z', 'rotX', 'rotY']) v[p] = valueAt(l, p, t);
  if (l.path?.pts?.length >= 4) { const [x, y, a] = pathAt(l.path.pts, progress(l, t)); v.x = x; v.y = y; if (l.path.orient) v.rot += a; }
  const m = motionAt(l.motion, t);
  v.x += m.x; v.y += m.y; v.rot += m.rot; v.scale *= m.scale;
  for (const k of l.link || []) {
    const src = depth < 8 && S.layers.find((q: any) => q.id === k.from);
    if (!src) continue;
    const to = k.to || k.prop, sp = poseAt(S, src, t - (k.delay || 0), depth + 1)[k.prop];
    // add: follow the other layer's movement (its change since 0s); otherwise copy its value
    if (k.mode === 'add') v[to] += (sp - poseAt(S, src, 0, depth + 1)[k.prop]) * (k.k ?? 1);
    else v[to] = sp * (k.k ?? 1) + (k.add || 0);
  }
  return v;
}
export function worldAt(S: any, l: any, t: number, depth = 0): number[] {
  const v = poseAt(S, l, t), p = l.parent && depth < 8 && S.layers.find((q: any) => q.id === l.parent);
  if (!p) return [v.x, v.y];
  const [px, py] = worldAt(S, p, t, depth + 1), pv = poseAt(S, p, t), a = (pv.rot * Math.PI) / 180;
  return [px + (Math.cos(a) * v.x - Math.sin(a) * v.y) * pv.scale, py + (Math.sin(a) * v.x + Math.cos(a) * v.y) * pv.scale];
}

// ---------- reactions: a ping-pong follower sets off the items on its list when it comes close ----------
export type Trig = { at: Map<string, number>; of: Map<string, { by: string; do: string; r: number; push: number }> };
export function computeTriggers(S: any): Trig {
  const at = new Map<string, number>(), of: Trig['of'] = new Map(), followers = S.layers.filter((l: any) => l.react?.items?.length);
  for (const f of followers) for (const id of f.react.items) if (!of.has(id)) of.set(id, { by: f.id, do: f.react.do || 'play', r: f.react.radius || 200, push: f.react.push || 80 });
  const dt = 1 / (S.fps || 30);
  for (let t = 0; t <= S.duration + 1e-9 && followers.length; t += dt)
    for (const f of followers) {
      const [fx, fy] = worldAt(S, f, t), r = f.react.radius || 200;
      for (const id of f.react.items) {
        if (at.has(id)) continue;
        const it = S.layers.find((q: any) => q.id === id);
        if (!it) continue;
        const [ix, iy] = worldAt(S, it, t);
        if (Math.hypot(ix - fx, iy - fy) < r) at.set(id, +t.toFixed(3));
      }
    }
  return { at, of };
}
// How a reacting item behaves at time t. play: its own keys wait (paused) until it is triggered. show: hidden until then.
// fall / wind: physics from the trigger. glitch, doubling, flash, shake, punch: a hit effect at the trigger.
export function reactAt(S: any, l: any, t: number, tr: Trig) {
  const o = { lt: t, dx: 0, dy: 0, drot: 0, alpha: 1, hitT: -1, fx: '' }, r = tr.of.get(l.id);
  if (!r) return o;
  const T = tr.at.get(l.id), first = l.keys?.[0]?.t ?? 0;
  if (r.do === 'play') o.lt = T === undefined || t < T ? first : first + (t - T);
  else if (r.do === 'show') o.alpha = T === undefined || t < T ? 0 : Math.min(1, (t - T) / 0.15);
  else if (r.do === 'push') {
    const f = S.layers.find((q: any) => q.id === r.by), [fx, fy] = worldAt(S, f, t), [ix, iy] = worldAt(S, l, t), d = Math.hypot(ix - fx, iy - fy);
    if (d < r.r && d > 0.01) { const k = r.push * (1 - d / r.r); o.dx = ((ix - fx) / d) * k; o.dy = ((iy - fy) / d) * k; o.drot = ((ix - fx) / d) * k * 0.15; }
  } else if (T !== undefined && t > T) {
    const m = motionAt(r.do === 'fall' ? { fall: T } : r.do === 'wind' ? { wind: [T, 1] } : null, t);
    o.dx = m.x; o.dy = m.y; o.drot = m.rot;
  }
  if (T !== undefined && ['glitch', 'doubling', 'flash', 'shake', 'punch'].includes(r.do)) { o.hitT = T; o.fx = r.do; }
  return o;
}

// ---------- control: warp pins (stretch a still like a vector) ----------
// An (n+1)x(n+1) lattice of pins over the image; each mesh vertex moves with the blend of its cell's pin offsets.
export function warp(rest: Float32Array, w: number, h: number, n: number, pins: number[], out: Float32Array) {
  const P = (x: number, y: number, d: number) => pins[2 * (y * (n + 1) + x) + d] || 0;
  for (let i = 0; i < rest.length; i += 2) {
    const gx = (rest[i] / w) * n, gy = (rest[i + 1] / h) * n, cx = Math.min(n - 1, Math.floor(gx)), cy = Math.min(n - 1, Math.floor(gy)), u = gx - cx, v = gy - cy;
    for (let d = 0; d < 2; d++)
      out[i + d] = rest[i + d] + (P(cx, cy, d) * (1 - u) + P(cx + 1, cy, d) * u) * (1 - v) + (P(cx, cy + 1, d) * (1 - u) + P(cx + 1, cy + 1, d) * u) * v;
  }
}

// ---------- smart body: bones with flesh ----------
// Joints form a chain in image pixels. Every vertex is weighted to the bones near it with a soft falloff (the flesh),
// so bending a joint stretches the pixels around it smoothly instead of cutting the image. The first bone is the anchor.
const segDist = (x: number, y: number, a: number[], b: number[]) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - a[0] - u * dx, y - a[1] - u * dy);
};
export function boneWeights(rest: Float32Array, joints: number[][], soft: number) {
  const nb = joints.length - 1, W = new Float32Array((rest.length / 2) * nb);
  for (let i = 0, v = 0; i < rest.length; i += 2, v++) {
    let sum = 0;
    for (let b = 0; b < nb; b++) { const d = segDist(rest[i], rest[i + 1], joints[b], joints[b + 1]); sum += W[v * nb + b] = Math.exp(-(d * d) / (2 * soft * soft)); }
    for (let b = 0; b < nb; b++) W[v * nb + b] = sum > 1e-9 ? W[v * nb + b] / sum : b === 0 ? 1 : 0;
  }
  return W;
}
export function skin(rest: Float32Array, joints: number[][], bends: number[], W: Float32Array, out: Float32Array) {
  const nb = joints.length - 1, M: number[][] = [], posed = [joints[0]];
  let ang = 0;
  for (let b = 0; b < nb; b++) { // forward kinematics: each bend turns its bone and everything after it
    ang += ((bends[b] || 0) * Math.PI) / 180;
    const [jx, jy] = joints[b], [qx, qy] = posed[b], c = Math.cos(ang), s = Math.sin(ang), [nx, ny] = joints[b + 1];
    M.push([c, s, jx, jy, qx, qy]);
    posed.push([qx + c * (nx - jx) - s * (ny - jy), qy + s * (nx - jx) + c * (ny - jy)]);
  }
  for (let i = 0, v = 0; i < rest.length; i += 2, v++) {
    let x = 0, y = 0;
    for (let b = 0; b < nb; b++) {
      const w = W[v * nb + b];
      if (w < 1e-4) continue;
      const [c, s, jx, jy, qx, qy] = M[b], dx = rest[i] - jx, dy = rest[i + 1] - jy;
      x += w * (qx + c * dx - s * dy); y += w * (qy + s * dx + c * dy);
    }
    out[i] = x; out[i + 1] = y;
  }
  return posed;
}
