// Regenerates the arms of the two static logo animations (static/brand/assimilis-logo-animated.svg and
// assimilis-logo-thinking.svg) from the same model as the World's live welcome logo (initWelcomeLogo in
// static/assimilis-notes.js): eight arms that morph between the brand reference's round, curling tentacle
// and the sharp spike, with the change rippling around the ring. Only the arms group and the spin keyframes
// are replaced; the eye, glow and pixel-dispersion CSS stay as they are.
//
//   node webui/scripts/gen_brand_logo_svg.mjs
//
// Everything is periodic in LOOP seconds, so the SMIL animation loops without a jump.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BRAND = path.join(HERE, '..', 'static', 'brand');

// Keep in step with ARMS / ROUND in initWelcomeLogo.
const ARMS = [
  { angle: -1.57, len: 50, bend:  0.52, curl:  1.15, w0: 11.4, w1: 3.8, phase: 0.0 },
  { angle: -0.80, len: 54, bend: -0.44, curl:  0.98, w0: 11.4, w1: 3.6, phase: 0.8 },
  { angle: -0.02, len: 49, bend:  0.50, curl: -1.06, w0: 11.2, w1: 3.8, phase: 1.6 },
  { angle:  0.77, len: 52, bend: -0.42, curl:  1.02, w0: 11.2, w1: 3.8, phase: 2.4 },
  { angle:  1.58, len: 48, bend:  0.46, curl: -0.96, w0: 11.0, w1: 3.6, phase: 3.2 },
  { angle:  2.35, len: 51, bend: -0.48, curl:  0.95, w0: 11.0, w1: 3.6, phase: 4.0 },
  { angle:  3.12, len: 50, bend:  0.44, curl: -1.08, w0: 11.2, w1: 3.8, phase: 4.8 },
  { angle: -2.36, len: 53, bend: -0.46, curl:  1.04, w0: 11.2, w1: 3.7, phase: 5.6 },
];
const ROUND = { len: 45, w0: 9.4, w1: 6.8, taperPow: 2.2, curlBoost: 1.6, cap: 0.95 };
const STEPS = 9;
const FRAMES = 16;

function ribbon(pts, capK) {
  const n = pts.length;
  const left = [], right = [];
  let endDx = 0, endDy = -1, startDx = 0, startDy = -1;
  for (let i = 0; i < n; i++) {
    const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(n - 1, i + 1)];
    let dx = next.x - prev.x, dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    if (i === 0) { startDx = dx; startDy = dy; }
    if (i === n - 1) { endDx = dx; endDy = dy; }
    const r = pts[i].r;
    left.push({ x: pts[i].x - dy * r, y: pts[i].y + dx * r });
    right.push({ x: pts[i].x + dy * r, y: pts[i].y - dx * r });
  }
  const tip = pts[n - 1], root = pts[0];
  const tipCap = { x: tip.x + endDx * tip.r * capK, y: tip.y + endDy * tip.r * capK };
  const rootCap = { x: root.x - startDx * root.r * 0.72, y: root.y - startDy * root.r * 0.72 };
  const f = (v) => v.toFixed(1);
  let d = `M ${f(left[0].x)} ${f(left[0].y)}`;
  for (let i = 1; i < n - 1; i++) d += ` Q ${f(left[i].x)} ${f(left[i].y)}, ${f((left[i].x + left[i + 1].x) / 2)} ${f((left[i].y + left[i + 1].y) / 2)}`;
  d += ` Q ${f(left[n - 1].x)} ${f(left[n - 1].y)}, ${f(tipCap.x)} ${f(tipCap.y)}`;
  d += ` Q ${f(right[n - 1].x)} ${f(right[n - 1].y)}, ${f((right[n - 2].x + right[n - 1].x) / 2)} ${f((right[n - 2].y + right[n - 1].y) / 2)}`;
  for (let i = n - 2; i >= 1; i--) d += ` Q ${f(right[i].x)} ${f(right[i].y)}, ${f((right[i].x + right[i - 1].x) / 2)} ${f((right[i].y + right[i - 1].y) / 2)}`;
  d += ` Q ${f(right[0].x)} ${f(right[0].y)}, ${f(rootCap.x)} ${f(rootCap.y)}`;
  return d + ` Q ${f(left[0].x)} ${f(left[0].y)}, ${f(left[0].x)} ${f(left[0].y)} Z`;
}

// One arm at loop phase u (0..1). spikeBias raises the spike level (the thinking variant).
function arm(a, idx, u, spikeBias) {
  const w = Math.PI * 2 * u;
  const breath = 0.5 - 0.5 * Math.cos(w);
  const ripple = 0.22 * Math.sin(w - idx * (Math.PI / 4));
  const sk0 = Math.min(1, Math.max(0, Math.max(spikeBias, breath) + ripple));
  const sk = sk0 * sk0 * (3 - 2 * sk0);
  const mix = (r0, s1) => r0 + (s1 - r0) * sk;
  const armScale = 0.92 + 0.08 * Math.sin(w * 2 + a.phase);
  const reach = mix(ROUND.len, a.len) * armScale;
  const step = reach / STEPS;
  const pts = [];
  let px = 64, py = 64;
  for (let i = 0; i <= STEPS; i++) {
    const s = i / STEPS;
    const wave1 = Math.sin(w * 3 - s * 5.2 + a.phase) * (0.14 + 0.64 * s * s);
    const wave2 = Math.sin(w * 5 - s * 8.4 + a.phase * 1.63) * (0.26 * s * s * s);
    const curve = a.bend * Math.sin(s * Math.PI * 1.15) + a.curl * mix(ROUND.curlBoost, 1) * s * s * 0.46;
    const theta = a.angle + (wave1 + wave2 + curve) * Math.min(1, s * 1.55);
    if (i > 0) { px += Math.cos(theta) * step; py += Math.sin(theta) * step; }
    const taper = Math.pow(s, mix(ROUND.taperPow, 0.85));
    const r = ((mix(ROUND.w0, a.w0) * (1 - taper) + mix(ROUND.w1, a.w1) * taper) * 0.5);
    pts.push({ x: px, y: py, r: Math.max(1.5, r) });
  }
  return ribbon(pts, mix(ROUND.cap, 1.32));
}

function armsGroup(loopSeconds, spikeBias) {
  const lines = ARMS.map((a, idx) => {
    const frames = [];
    for (let k = 0; k <= FRAMES; k++) frames.push(arm(a, idx, (k % FRAMES) / FRAMES, spikeBias));
    return `      <path d="${frames[0]}">\n        <animate attributeName="d" dur="${loopSeconds}s" repeatCount="indefinite" ` +
      `values="${frames.join(';')}"/>\n      </path>`;
  });
  return `<g fill="#3d8c6e">\n${lines.join('\n')}\n    </g>`;
}

// The whole creature sways a little instead of spinning round.
const SWAY = `@keyframes spinRev {
    0%, 100% { transform: rotate(0deg); }
    30% { transform: rotate(22deg); }
    70% { transform: rotate(-18deg); }
  }`;

for (const [file, loop, bias] of [['assimilis-logo-animated.svg', 9, 0], ['assimilis-logo-thinking.svg', 4.5, 0.55]]) {
  const target = path.join(BRAND, file);
  let svg = fs.readFileSync(target, 'utf8');
  const start = svg.indexOf('<g fill="#3d8c6e">');
  const end = svg.indexOf('</g>', svg.lastIndexOf('</path>')) + 4;
  if (start < 0 || end < 4) throw new Error(`${file}: arms group not found`);
  svg = svg.slice(0, start) + armsGroup(loop, bias) + svg.slice(end);
  svg = svg.replace(/@keyframes spinRev \{[\s\S]*?\n  \}/, SWAY);
  fs.writeFileSync(target, svg);
  console.log(`${file}: ${ARMS.length} arms, ${FRAMES} frames, ${loop}s loop, ${(svg.length / 1024).toFixed(1)} KB`);
}
