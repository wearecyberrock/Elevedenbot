#!/usr/bin/env node
// Assimilis V2: the brand indicators (thinking, loading, assimilating, and their low-detail "lite" forms)
// are animated 3D Fibonacci particle murmuration orbs matching the Assimilis Core center (AGENTS.md: no eye, no mascot).
// Same file names as V1 so every chat, boot screen, tab loader, and thinking indicator upgrades seamlessly.
// Pure CSS animations (zero <script>), so they rest under prefers-reduced-motion and pause in hidden tabs.
//   node server/scripts/gen_brand_eye_svg.mjs      (writes server/static/brand/assimilis-eye-*.svg)
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'static', 'brand');
const LINE = '#9051e1';
const HOLO = '#c77dff';
const GLOW = '#ff3fa4';
const HOT  = '#fff3fb';

const SPEED = {
  thinking:     { outer: '4.6s', mid: '3.2s', inner: '2.4s', ring: '9s',   ring2: '6.5s', pulse: '2.2s' },
  loading:      { outer: '2.4s', mid: '1.7s', inner: '1.3s', ring: '4.2s', ring2: '3.0s', pulse: '1.2s' },
  assimilating: { outer: '1.4s', mid: '1.0s', inner: '0.78s', ring: '2.2s', ring2: '1.6s', pulse: '0.68s' }
};

function buildSwarmDots(lite) {
  const golden = Math.PI * (3 - Math.sqrt(5));
  const total = lite ? 46 : 74;
  const yaw = 0.42, pitch = -0.30;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);

  const outer = [], mid = [], inner = [];
  for (let i = 0; i < total; i += 1) {
    const f = (i + 0.5) / total;
    const y0 = 1 - 2 * f;
    const rr = Math.sqrt(Math.max(0, 1 - y0 * y0));
    const a = golden * i;
    // Stratified shells matching assimilis-holo-engine.js: dense luminous core + murmuration mid + scout shell
    const bucket = i % 7 === 0 ? 'inner' : (i % 4 === 0 ? 'outer' : 'mid');
    const shell = bucket === 'inner'
      ? 0.22 + 0.34 * Math.cbrt(((i * 7919) % 1000) / 1000)
      : (bucket === 'mid'
        ? 0.58 + 0.26 * Math.sqrt(((i * 6271) % 1000) / 1000)
        : 0.86 + 0.14 * (((i * 3571) % 1000) / 1000));
    const x = Math.cos(a) * rr * shell;
    const y = y0 * shell;
    const z = Math.sin(a) * rr * shell;
    // 3D rotation + perspective projection onto 64x64 viewBox (center 32,32, radius 22.5)
    const x1 = x * cy + z * sy;
    const z1 = -x * sy + z * cy;
    const y2 = y * cp - z1 * sp;
    const z2 = y * sp + z1 * cp;
    const persp = 3.0 / (3.0 + z2);
    const R = lite ? 21.8 : 22.6;
    const sx = (32 + x1 * R * persp).toFixed(2);
    const sy2 = (32 + y2 * R * persp).toFixed(2);
    const depth = Math.max(0, Math.min(1, 0.58 - z2 * 0.44));
    const baseR = lite ? (0.72 + depth * 0.92) : (0.58 + depth * 0.98);
    const rad = (bucket === 'inner' ? baseR * 1.08 : (bucket === 'outer' ? baseR * 0.84 : baseR)).toFixed(2);
    const op = Math.min(0.98, Math.max(0.28, (0.30 + 0.68 * depth) * (bucket === 'outer' ? 0.85 : 1))).toFixed(2);
    const fill = (bucket === 'inner' || depth > 0.82) ? HOT : (i % 3 === 0 ? HOLO : (i % 5 === 0 ? LINE : GLOW));
    const dot = `<circle cx="${sx}" cy="${sy2}" r="${rad}" fill="${fill}" opacity="${op}"/>`;
    if (bucket === 'inner') inner.push({ z: z2, dot });
    else if (bucket === 'outer') outer.push({ z: z2, dot });
    else mid.push({ z: z2, dot });
  }
  const byDepth = (a, b) => b.z - a.z;
  return {
    outer: outer.sort(byDepth).map((d) => d.dot).join(''),
    mid: mid.sort(byDepth).map((d) => d.dot).join(''),
    inner: inner.sort(byDepth).map((d) => d.dot).join('')
  };
}

function svg(kind, lite) {
  const sp = SPEED[kind];
  const dots = buildSwarmDots(lite);
  const css = [
    '.ring,.ring2,.sw1,.sw2,.core{transform-box:view-box;transform-origin:32px 32px}',
    `.ring{animation:sp ${sp.ring} linear infinite}`,
    `.ring2{animation:sp ${sp.ring2} linear infinite reverse}`,
    `.sw1{animation:sp ${sp.outer} linear infinite}`,
    `.sw2{animation:sw ${sp.mid} ease-in-out infinite}`,
    `.core{animation:br ${sp.pulse} ease-in-out infinite}`,
    '@keyframes sp{to{transform:rotate(360deg)}}',
    '@keyframes sw{0%{transform:rotate(0deg) scale(.96)}50%{transform:rotate(-180deg) scale(1.05)}100%{transform:rotate(-360deg) scale(.96)}}',
    '@keyframes br{0%,100%{transform:rotate(0deg) scale(.94)}50%{transform:rotate(180deg) scale(1.10)}}',
    '@media (prefers-reduced-motion:reduce){.ring,.ring2,.sw1,.sw2,.core{animation:none}}'
  ].join('');

  const defs = lite
    ? `<defs><radialGradient id="g"><stop offset="0%" stop-color="${HOT}" stop-opacity=".42"/><stop offset="42%" stop-color="${GLOW}" stop-opacity=".22"/><stop offset="78%" stop-color="${LINE}" stop-opacity=".08"/><stop offset="100%" stop-color="${LINE}" stop-opacity="0"/></radialGradient></defs>`
    : `<defs><radialGradient id="g"><stop offset="0%" stop-color="${HOT}" stop-opacity=".55"/><stop offset="38%" stop-color="${GLOW}" stop-opacity=".30"/><stop offset="74%" stop-color="${LINE}" stop-opacity=".12"/><stop offset="100%" stop-color="${LINE}" stop-opacity="0"/></radialGradient><filter id="b"><feGaussianBlur stdDeviation="2.6"/></filter></defs>`;

  const aura = lite
    ? '<circle cx="32" cy="32" r="24" fill="url(#g)"/>'
    : `<circle cx="32" cy="32" r="26" fill="url(#g)"/><circle cx="32" cy="32" r="15" fill="${GLOW}" opacity=".24" filter="url(#b)"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="Assimilis ${kind}">`
    + `<style>${css}</style>`
    + defs
    + aura
    + `<g fill="none" stroke-linecap="round">`
    + `<circle class="ring" cx="32" cy="32" r="28.5" stroke="${HOLO}" stroke-width="${lite ? '1.35' : '1.15'}" stroke-dasharray="9 6 3 6" opacity=".68"/>`
    + `<circle class="ring2" cx="32" cy="32" r="25.2" stroke="${GLOW}" stroke-width="${lite ? '1.0' : '0.85'}" stroke-dasharray="3 6" opacity=".52"/>`
    + `</g>`
    + `<g class="sw1">${dots.outer}</g>`
    + `<g class="sw2">${dots.mid}</g>`
    + `<g class="core">${dots.inner}<circle cx="32" cy="32" r="${lite ? '2.4' : '2.1'}" fill="${HOT}" opacity=".92"/></g>`
    + `</svg>\n`;
}

for (const kind of Object.keys(SPEED)) {
  writeFileSync(join(OUT, `assimilis-eye-${kind}.svg`), svg(kind, false));
  writeFileSync(join(OUT, `assimilis-eye-lite-${kind}.svg`), svg(kind, true));
}
console.log('6 particle murmuration orb indicators written to', OUT);
