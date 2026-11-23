#!/usr/bin/env node
// The small brand indicators, all built from the logo's magenta eye and its pixel dispersion (AGENTS.md section 6):
//   assimilis-eye-thinking.svg      the eye with a few crisp pixels that drift out and are pulled back (thinking)
//   assimilis-eye-loading.svg       pixels fly in and assemble into the eye, hold, disperse, repeat (loading)
//   assimilis-eye-assimilating.svg  pixels spiral into the eye and it gulps them (assimilating)
//   assimilis-eye-lite-*.svg        the same three at low detail: one centre pixel and seven particles
// Pure CSS animation (no script), crisp pixel edges, a still frame under prefers-reduced-motion.
//   node webui/scripts/gen_brand_eye_svg.mjs
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'static', 'brand');
const MAGENTA = '#e61478', HOT = '#ff2b95', HIGHLIGHT = '#ffe6f3', GREEN = '#3d8c6e', MINT = '#6fd3a5';
const C = 16;                                   // centre of the 32 x 32 pixel grid
const f = (n) => +n.toFixed(2);

function svg(label, style, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32" role="img" aria-label="${label}" shape-rendering="crispEdges">
<style>
${style.trim()}
@media (prefers-reduced-motion: reduce) { * { animation: none !important; } }
</style>
<defs><radialGradient id="aura"><stop offset="0%" stop-color="${HOT}" stop-opacity="0.55"/><stop offset="100%" stop-color="${MAGENTA}" stop-opacity="0"/></radialGradient></defs>
${body.trim()}
</svg>
`;
}

// The eye: a magenta square with a lighter top-left highlight (the logo's eye-core, on a 32 grid).
const eye = (cls = 'eye') => `<g class="${cls}"><rect x="${C - 4}" y="${C - 4}" width="8" height="8" rx="1" fill="${MAGENTA}"/>` +
  `<rect x="${C - 3}" y="${C - 3}" width="3" height="3" fill="${HIGHLIGHT}"/></g>`;
const ORIGIN = 'transform-box: view-box; transform-origin: 16px 16px;';

// 1. Thinking: eight pixels breathe out from the eye and are pulled back in, staggered around the ring.
function thinking() {
  const n = 8, dur = 2.4;
  let style = `.aura { ${ORIGIN} animation: aura ${dur / 2}s ease-in-out infinite alternate; }
.eye { ${ORIGIN} animation: eye ${dur}s ease-in-out infinite; }
@keyframes aura { from { opacity: .55; transform: scale(.85); } to { opacity: 1; transform: scale(1.1); } }
@keyframes eye { 0%, 100% { transform: scale(1); } 50% { transform: scale(.9); } }`;
  let body = `<circle class="aura" cx="${C}" cy="${C}" r="11" fill="url(#aura)"/>\n`;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.3, near = 6.5, far = i % 2 ? 13 : 11.5;
    const x0 = f(Math.cos(a) * near), y0 = f(Math.sin(a) * near), x1 = f(Math.cos(a) * far), y1 = f(Math.sin(a) * far);
    style += `\n.p${i} { animation: p${i} ${dur}s ease-in-out ${f(-i * dur / n)}s infinite; }
@keyframes p${i} { 0%, 100% { transform: translate(${x0}px, ${y0}px); opacity: .95; } 50% { transform: translate(${x1}px, ${y1}px); opacity: .4; } }`;
    const fill = i % 3 === 0 ? MAGENTA : (i % 3 === 1 ? GREEN : MINT);
    body += `<rect class="p${i}" x="${C - 1}" y="${C - 1}" width="2" height="2" fill="${fill}" transform="translate(${x0} ${y0})"/>\n`;
  }
  return svg('Assimilis thinking', style, body + eye());
}

// 2. Loading: the eye is a 4 x 4 grid of 2 x 2 blocks (its highlight top-left); each flies in from its own spot, the eye holds
//    with a pulse, then the blocks scatter and it starts again.
function loading() {
  const dur = 2.6, blocks = [];
  for (let gy = 0; gy < 4; gy++) for (let gx = 0; gx < 4; gx++) {
    const x = C - 4 + gx * 2, y = C - 4 + gy * 2;
    blocks.push({ x, y, fill: MAGENTA });
  }
  let style = `.aura { ${ORIGIN} animation: aura ${dur}s ease-in-out infinite; }
@keyframes aura { 0%, 38% { opacity: 0; transform: scale(.5); } 52% { opacity: 1; transform: scale(1.15); } 66% { opacity: .7; transform: scale(1); } 82%, 100% { opacity: 0; transform: scale(1.3); } }
.hi { animation: hi ${dur}s linear infinite; }
@keyframes hi { 0%, 40% { opacity: 0; } 46%, 66% { opacity: 1; } 72%, 100% { opacity: 0; } }`;
  let body = `<circle class="aura" cx="${C}" cy="${C}" r="11" fill="url(#aura)"/>\n`;
  blocks.forEach((b, i) => {
    const a = i * 2.39996 + 0.7, r = 11 + (i % 3) * 1.6;           // golden-angle scatter, three rings
    const sx = f(Math.cos(a) * r), sy = f(Math.sin(a) * r);
    const ox = f(Math.cos(a + 0.9) * (r + 3)), oy = f(Math.sin(a + 0.9) * (r + 3));
    const land = 30 + (i % 4) * 3;                                    // staggered landings, 30-39%
    style += `\n.b${i} { animation: b${i} ${dur}s cubic-bezier(.3,.7,.4,1) infinite; }
@keyframes b${i} { 0% { transform: translate(${sx}px, ${sy}px); opacity: 0; } 8% { opacity: .9; } ${land}%, 68% { transform: translate(0, 0); opacity: 1; } 92%, 100% { transform: translate(${ox}px, ${oy}px); opacity: 0; } }`;
    body += `<rect class="b${i}" x="${b.x}" y="${b.y}" width="2" height="2" fill="${b.fill}"/>\n`;
  });
  body += `<rect class="hi" x="${C - 3}" y="${C - 3}" width="3" height="3" fill="${HIGHLIGHT}"/>`;   // the eye opens
  return svg('Assimilis loading', style, body);
}

// 3. Assimilating: pixels spiral in from the edge and the eye gulps each wave (the mascot's inhale, in small).
function assimilating() {
  const n = 9, dur = 1.8;
  let style = `.aura { ${ORIGIN} animation: aura ${dur / 3}s ease-in-out infinite alternate; }
.eye { ${ORIGIN} animation: gulp ${dur / 3}s ease-in-out infinite; }
@keyframes aura { from { opacity: .6; transform: scale(.9); } to { opacity: 1; transform: scale(1.2); } }
@keyframes gulp { 0%, 100% { transform: scale(1, 1); } 40% { transform: scale(1.18, .86); } 70% { transform: scale(.92, 1.1); } }`;
  let body = `<circle class="aura" cx="${C}" cy="${C}" r="12" fill="url(#aura)"/>\n`;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, steps = [];
    for (let k = 0; k <= 4; k++) {                                    // a tightening spiral, faster near the eye
      const t = k / 4, r = 15 * (1 - t) ** 1.4 + 1, ang = a + t * 1.6;
      steps.push(`${f(t * 100)}% { transform: translate(${f(Math.cos(ang) * r)}px, ${f(Math.sin(ang) * r)}px) scale(${f(1 - t * 0.5)}); opacity: ${k === 0 ? 0 : k === 4 ? 0 : 1}; }`);
    }
    style += `\n.s${i} { transform-box: fill-box; transform-origin: center; animation: s${i} ${dur}s cubic-bezier(.5,0,.9,.6) ${f(-i * dur / n)}s infinite; }
@keyframes s${i} { ${steps.join(' ')} }`;
    const fill = i % 3 === 0 ? MAGENTA : (i % 3 === 1 ? GREEN : MINT);
    body += `<rect class="s${i}" x="${C - 1}" y="${C - 1}" width="2" height="2" fill="${fill}"/>\n`;
  }
  return svg('Assimilis assimilating', style, body + eye());
}

// ── Low detail (owner, 2026-11-14): one centre pixel and seven particles, for the small places (buttons, chat,
//    objects loading) where the full animation would be too busy. No glow, no highlight: a clean look.
const LITE_N = 7;
const liteFill = (i) => (i % 3 === 0 ? MAGENTA : i % 3 === 1 ? GREEN : MINT);
const liteCore = (cls = 'core') => `<rect class="${cls}" x="${C - 3}" y="${C - 3}" width="6" height="6" fill="${MAGENTA}"/>`;
// Particles are 4 x 4 on the 32 grid so they still read as pixels at 14-22 px.
const litePixel = (i) => `<rect class="q${i}" x="${C - 2}" y="${C - 2}" width="4" height="4" fill="${liteFill(i)}"/>\n`;
const ring = (fn, steps) => Array.from({ length: steps + 1 }, (_, k) => fn(k / steps)).join(' ');

// Thinking: the seven particles circle the centre, breathing in and out a little.
function liteThinking() {
  const dur = 3.2;
  let style = `.core { ${ORIGIN} animation: core ${dur / 2}s ease-in-out infinite alternate; }
@keyframes core { from { transform: scale(1); } to { transform: scale(.75); } }`;
  let body = '';
  for (let i = 0; i < LITE_N; i++) {
    const a0 = (i / LITE_N) * Math.PI * 2;
    const frames = ring((t) => {
      const a = a0 + t * Math.PI * 2, r = 10 + Math.sin(t * Math.PI * 4 + i) * 1.5;
      return `${f(t * 100)}% { transform: translate(${f(Math.cos(a) * r)}px, ${f(Math.sin(a) * r)}px); }`;
    }, 16);
    style += `
.q${i} { animation: q${i} ${dur}s linear infinite; }
@keyframes q${i} { ${frames} }`;
    body += litePixel(i);
  }
  return svg('Assimilis thinking', style, body + liteCore());
}

// Loading: the seven particles gather into the centre (it grows as they land), then spread out again.
function liteLoading() {
  const dur = 2.2;
  let style = `.core { ${ORIGIN} animation: core ${dur}s ease-in-out infinite; }
@keyframes core { 0%, 30% { transform: scale(.5); } 50%, 62% { transform: scale(1.25); } 85%, 100% { transform: scale(.5); } }`;
  let body = '';
  for (let i = 0; i < LITE_N; i++) {
    const a = (i / LITE_N) * Math.PI * 2 - Math.PI / 2, b = a + 0.8;
    const p = (ang, r) => `translate(${f(Math.cos(ang) * r)}px, ${f(Math.sin(ang) * r)}px)`;
    style += `
.q${i} { animation: q${i} ${dur}s cubic-bezier(.45,0,.3,1) infinite; }
@keyframes q${i} { 0% { transform: ${p(a, 12)}; opacity: .3; } 45% { transform: ${p(a + 0.4, 2)}; opacity: 1; } 60% { transform: ${p(a + 0.4, 2)}; opacity: 0; } 61% { transform: ${p(b, 3)}; opacity: 0; } 100% { transform: ${p(b + 0.4, 12)}; opacity: .3; } }`;
    body += litePixel(i);
  }
  return svg('Assimilis loading', style, body + liteCore());
}

// Assimilating: the seven particles spiral into the centre one after another and it gulps.
function liteAssimilating() {
  const dur = 1.8;
  let style = `.core { ${ORIGIN} animation: gulp ${dur / LITE_N * 2}s ease-in-out infinite; }
@keyframes gulp { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.2, .85); } }`;
  let body = '';
  for (let i = 0; i < LITE_N; i++) {
    const a0 = (i / LITE_N) * Math.PI * 2;
    const frames = ring((t) => {
      const r = 13 * (1 - t) ** 1.3 + 1, a = a0 + t * 2.2;
      return `${f(t * 100)}% { transform: translate(${f(Math.cos(a) * r)}px, ${f(Math.sin(a) * r)}px); opacity: ${t === 0 || t === 1 ? 0 : 1}; }`;
    }, 8);
    style += `
.q${i} { animation: q${i} ${dur}s cubic-bezier(.5,0,.9,.6) ${f(-i * dur / LITE_N)}s infinite; }
@keyframes q${i} { ${frames} }`;
    body += litePixel(i);
  }
  return svg('Assimilis assimilating', style, body + liteCore());
}

for (const [name, text] of [['assimilis-eye-thinking.svg', thinking()], ['assimilis-eye-loading.svg', loading()],
  ['assimilis-eye-assimilating.svg', assimilating()], ['assimilis-eye-lite-thinking.svg', liteThinking()],
  ['assimilis-eye-lite-loading.svg', liteLoading()], ['assimilis-eye-lite-assimilating.svg', liteAssimilating()]]) {
  writeFileSync(join(OUT, name), text);
  console.log(name, text.length, 'bytes');
}
