#!/usr/bin/env node
// Assimilis V2: the indicators (thinking, loading, assimilating, and their low-detail "lite" forms) are the arc
// reactor, not the eye (AGENTS.md: no eye, no mascot). Same file names as V1, so every page that shows them changed
// with no code change. CSS animations, so they rest under prefers-reduced-motion and pause in a hidden tab.
//   node server/scripts/gen_brand_eye_svg.mjs      (writes server/static/brand/assimilis-eye-*.svg)
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'static', 'brand');
const C1 = '#c77dff', C2 = '#ff3fa4';
const SPEED = { thinking: ['2.4s', '1.6s', '0s'], loading: ['1.1s', '0.8s', '1.1s'], assimilating: ['0.7s', '0.5s', '0.6s'] };

function svg(kind, lite) {
  const [outer, inner, pulse] = SPEED[kind];
  const coils = Array.from({ length: 8 }, (_, i) => `<rect x="29" y="9" width="6" height="9" rx="1.5" transform="rotate(${i * 45} 32 32)"/>`).join('');
  const css = [
    '.ring,.coils,.core{transform-box:view-box;transform-origin:32px 32px}',
    `.ring{animation:spin ${outer} linear infinite}`,
    `.ring2{animation:spin ${inner} linear infinite reverse}`,
    '.coils{animation:spin 12s linear infinite reverse}',
    pulse !== '0s' ? `.core{animation:pulse ${pulse} ease-in-out infinite}` : '',
    '@keyframes spin{to{transform:rotate(360deg)}}',
    '@keyframes pulse{50%{transform:scale(1.25)}}',
    '@media (prefers-reduced-motion:reduce){.ring,.ring2,.coils,.core{animation:none}}'
  ].filter(Boolean).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="Assimilis ${kind}">`
    + `<style>${css}</style>`
    + (lite ? '' : `<defs><filter id="b"><feGaussianBlur stdDeviation="4"/></filter></defs><circle cx="32" cy="32" r="20" fill="${C1}" opacity=".18" filter="url(#b)"/>`)
    + `<g fill="none" stroke-linecap="round"><circle class="ring" cx="32" cy="32" r="28" stroke="${C1}" stroke-width="2.2" stroke-dasharray="14 6"/>`
    + `<circle class="ring2" cx="32" cy="32" r="22" stroke="${C2}" stroke-width="1.6" stroke-dasharray="3 5"/></g>`
    + `<g class="coils" fill="${C1}" opacity=".8">${coils}</g>`
    + `<circle class="core" cx="32" cy="32" r="8" fill="#fff" stroke="${C2}" stroke-width="2"/></svg>\n`;
}

for (const kind of Object.keys(SPEED)) {
  writeFileSync(join(OUT, `assimilis-eye-${kind}.svg`), svg(kind, false));
  writeFileSync(join(OUT, `assimilis-eye-lite-${kind}.svg`), svg(kind, true));
}
console.log('6 reactor indicators written to', OUT);
