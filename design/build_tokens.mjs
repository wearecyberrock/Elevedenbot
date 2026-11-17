#!/usr/bin/env node
// Builds every platform's design files from design/tokens.json (DAOP phase 8.1). No dependencies.
//   node design/build_tokens.mjs           write the files
//   node design/build_tokens.mjs --check   exit 1 if any file is out of date (the tests run this)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const HEADER = 'Generated from design/tokens.json by design/build_tokens.mjs. Do not edit by hand.';

export function load(path = join(HERE, 'tokens.json')) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

// Light only lists what differs; everything else is the dark value.
export function theme(t, name) {
  return name === 'light' ? { ...t.color.dark, ...t.color.light } : { ...t.color.dark };
}

// Entries of a token block, without its 'about' note.
const entries = (o) => Object.entries(o || {}).filter(([k]) => k !== 'about');

// The code editor's syntax colours for one theme, named code-<role>.
export function code(t, name) {
  const c = name === 'light' ? { ...t.code.dark, ...t.code.light } : { ...t.code.dark };
  return Object.fromEntries(entries(c).map(([k, v]) => [`code-${k}`, v]));
}

const px = (n) => `${n}px`;
const ms = (n) => `${n}ms`;
const bezier = (a) => `cubic-bezier(${a.join(', ')})`;

export function css(t) {
  const lines = [`/* ${HEADER}`, '   Assimilis design tokens: every screen reads these (docs/DESIGN-SYSTEM.md). */', ':root {'];
  const add = (k, v, note) => lines.push(`  --as-${k}: ${v};${note ? ` /* ${note} */` : ''}`);
  for (const [k, v] of Object.entries(t.brand)) add(`brand-${k}`, v, t.proposed && t.proposed[k] ? 'proposed: waits for Shakir' : '');
  for (const [k, v] of Object.entries(t.color.dark)) add(k, v);
  for (const [k, v] of Object.entries(code(t, 'dark'))) add(k, v);
  // Dark stages keep the dark roles in the light theme too, so these are written once, here, and never overridden.
  add('stage-bg', t.stage.bg);
  add('stage-glass', t.stage.glass);
  for (const [k, v] of entries(t.stage.media)) add(`stage-media-${k}`, v);
  for (const k of t.stage.roles) add(`stage-${k}`, t.color.dark[k]);
  // The desktop overlay draws over the user's screen: one palette, whatever the theme.
  for (const [k, v] of entries(t.overlay)) add(`overlay-${k}`, v);
  // The Core's colours (dark in both themes, like the stages).
  for (const [k, v] of entries(t.core)) add(`core-${k}`, v);
  for (const [k, v] of Object.entries(t.shadow.dark)) add(`shadow-${k}`, v);
  for (const [k, v] of Object.entries(t.font)) add(`font-${k}`, v);
  for (const [k, v] of Object.entries(t.size)) add(`size-${k}`, px(v));
  for (const [k, v] of Object.entries(t.weight)) add(`weight-${k}`, v);
  for (const [k, v] of Object.entries(t.leading)) add(`leading-${k}`, v);
  for (const [k, v] of Object.entries(t.space)) add(`space-${k}`, px(v));
  for (const [k, v] of Object.entries(t.radius)) add(`radius-${k}`, px(v));
  add('hairline', px(t.hairline));
  add('blur', px(t.blur));
  for (const [k, v] of Object.entries(t.motion.duration)) add(`dur-${k}`, ms(v));
  for (const [k, v] of Object.entries(t.motion.ease)) add(`ease-${k}`, bezier(v));
  for (const [k, v] of Object.entries(t.breakpoint)) add(`bp-${k}`, px(v), 'for scripts; media queries use the number');
  for (const [k, v] of Object.entries(t.layer)) add(`z-${k}`, v);
  lines.push('}', '', ':root[data-theme="light"] {');
  for (const [k, v] of Object.entries(t.color.light)) add(k, v);
  for (const [k, v] of Object.entries(code(t, 'light'))) add(k, v);
  for (const [k, v] of Object.entries(t.shadow.light)) add(`shadow-${k}`, v);
  lines.push('}', '', '@media (prefers-reduced-motion: reduce) {', '  :root {');
  for (const k of Object.keys(t.motion.duration)) lines.push(`    --as-dur-${k}: 0ms;`);
  lines.push('  }', '}', '');
  return lines.join('\n');
}

// The World's skins (Settings > Theme). They set the World's own variables (--bg, --accent, ...), so this file is
// loaded by the World only, after the tokens. A skin's 'all' values apply in both themes; 'dark' and 'light' in one.
export function skinsCss(t) {
  const lines = [`/* ${HEADER}`, "   The World's skins and their menu swatches (docs/DESIGN-SYSTEM.md). */"];
  const decls = (o) => entries(o).map(([k, v]) => `--${k}: ${v};`).join(' ');
  for (const [id, s] of entries(t.skins)) {
    if (s.note) lines.push(`/* ${s.label}: ${s.note} */`);
    if (s.all) lines.push(`:root[data-skin="${id}"] { ${decls(s.all)} }`);
    for (const th of ['dark', 'light']) if (s[th]) lines.push(`:root[data-theme="${th}"][data-skin="${id}"] { ${decls(s[th])} }`);
  }
  lines.push('', '/* The swatch beside each skin in the menu: its background and its accent. */');
  for (const [id, s] of entries(t.skins)) {
    lines.push(`.as-skin-swatch[data-swatch="${id}"] { background: linear-gradient(135deg, ${s.swatch[1]} 50%, ${s.swatch[0]} 50%); }`);
  }
  lines.push('');
  return lines.join('\n');
}

const androidName = (k) => k.replace(/[^a-z0-9]+/gi, '_').toLowerCase();
// Android has no rgba() in resources: #AARRGGBB.
function androidColor(v) {
  const m = /^rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)$/.exec(v);
  if (!m) return v.toLowerCase();
  const hex = (n) => Number(n).toString(16).padStart(2, '0');
  return `#${hex(Math.round(Number(m[4]) * 255))}${hex(m[1])}${hex(m[2])}${hex(m[3])}`;
}

export function android(t, night) {
  const c = { ...theme(t, night ? 'dark' : 'light'), ...code(t, night ? 'dark' : 'light') };
  const out = ['<?xml version="1.0" encoding="utf-8"?>', `<!-- ${HEADER} -->`, '<resources>'];
  if (!night) for (const [k, v] of Object.entries(t.brand)) out.push(`    <color name="as_brand_${androidName(k)}">${androidColor(v)}</color>`);
  for (const [k, v] of Object.entries(c)) out.push(`    <color name="as_${androidName(k)}">${androidColor(v)}</color>`);
  if (!night) {
    for (const [k, v] of Object.entries(t.size)) out.push(`    <dimen name="as_size_${androidName(k)}">${v}sp</dimen>`);
    for (const [k, v] of Object.entries(t.space)) out.push(`    <dimen name="as_space_${androidName(k)}">${v}dp</dimen>`);
    for (const [k, v] of Object.entries(t.radius)) out.push(`    <dimen name="as_radius_${androidName(k)}">${v}dp</dimen>`);
    for (const [k, v] of Object.entries(t.motion.duration)) out.push(`    <integer name="as_dur_${androidName(k)}">${v}</integer>`);
  }
  out.push('</resources>', '');
  return out.join('\n');
}

const swiftName = (k) => {
  const s = k.replace(/[-_ ]+([a-z0-9])/gi, (_, c) => c.toUpperCase());
  return /^\d/.test(s) ? `s${s}` : s;
};
function swiftColor(v) {
  const m = /^rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)$/.exec(v);
  if (m) return `AssimilisTokens.RGBA(r: ${m[1]}, g: ${m[2]}, b: ${m[3]}, a: ${m[4]})`;
  const n = parseInt(v.slice(1), 16);
  return `AssimilisTokens.RGBA(r: ${(n >> 16) & 255}, g: ${(n >> 8) & 255}, b: ${n & 255}, a: 1)`;
}

export function swift(t) {
  const out = [`// ${HEADER}`, '// Plain values with no UIKit or SwiftUI import, so any target can use them.', '', 'public enum AssimilisTokens {',
    '    public struct RGBA: Equatable { public let r: Int; public let g: Int; public let b: Int; public let a: Double }', ''];
  const block = (name, entries, fn) => {
    out.push(`    public enum ${name} {`);
    for (const [k, v] of entries) out.push(`        public static let ${swiftName(k)} = ${fn(v)}`);
    out.push('    }');
  };
  block('Brand', Object.entries(t.brand), swiftColor);
  block('Dark', Object.entries({ ...theme(t, 'dark'), ...code(t, 'dark') }), swiftColor);
  block('Light', Object.entries({ ...theme(t, 'light'), ...code(t, 'light') }), swiftColor);
  block('Size', Object.entries(t.size), (v) => `${v}.0`);
  block('Space', Object.entries(t.space), (v) => `${v}.0`);
  block('Radius', Object.entries(t.radius), (v) => `${v}.0`);
  block('Duration', Object.entries(t.motion.duration), (v) => `${v / 1000}`);
  out.push('}', '');
  return out.join('\n');
}

export function outputs(t) {
  return {
    'webui/static/brand/assimilis-tokens.css': css(t),
    'webui/static/brand/assimilis-skins.css': skinsCss(t),
    'design/generated/android/res/values/assimilis_tokens.xml': android(t, false),
    'design/generated/android/res/values-night/assimilis_tokens.xml': android(t, true),
    'design/generated/ios/AssimilisTokens.swift': swift(t),
  };
}

function main() {
  const check = process.argv.includes('--check');
  const stale = [];
  for (const [rel, text] of Object.entries(outputs(load()))) {
    const file = join(ROOT, rel);
    const same = existsSync(file) && readFileSync(file, 'utf8') === text;
    if (same) continue;
    if (check) { stale.push(rel); continue; }
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    console.log(`wrote ${relative(ROOT, file)}`);
  }
  if (check && stale.length) {
    console.error(`Out of date (run node design/build_tokens.mjs): ${stale.join(', ')}`);
    process.exit(1);
  }
  if (check) console.log('tokens: every file is up to date');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
