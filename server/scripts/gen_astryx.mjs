#!/usr/bin/env node
// Makes the design-system card's data from Astryx's own files in components/astryx/ (wearecyberrock/astryx, MIT):
//
//   * every component, hook and block doc (packages/*/**/*.doc.mjs: `docs`, and `docsDense`, the short form Astryx
//     writes for agents) -> webui/static/vendor/astryx/docs.json
//   * every theme's palette (packages/themes/*/src/*Palettes.generated.ts, with the types erased) and its
//     description (*Theme.doc.mjs) -> webui/static/vendor/astryx/themes.json
//
// The text is Astryx's, unchanged; this only picks the fields the card shows and puts them in one file each.
//
//   node webui/scripts/gen_astryx.mjs           write the two files (and LICENSE and GENERATED.json beside them)
//   node webui/scripts/gen_astryx.mjs --check   exit 1 if they differ from what the originals give now
//
// A doc file is read as data: before it is loaded, the script checks it has no import, require, process, fetch or
// eval outside its quoted examples, and refuses the file if it does.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const { stripTypeScriptTypes } = require('node:module');
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const COMP = join(ROOT, 'components', 'astryx');
const PKG = join(COMP, 'packages');
const OUT = join(ROOT, 'webui', 'static', 'vendor', 'astryx');

function walk(dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (name !== 'node_modules') walk(p, out); } else out.push(p);
  }
  return out;
}

// Quoted text (examples are whole source files inside template strings) and comments don't count.
function codeOnly(text) {
  return text
    .replace(/`(?:\\[\s\S]|[^`\\])*`/g, '``')
    .replace(/'(?:\\.|[^'\\\n])*'/g, "''")
    .replace(/"(?:\\.|[^"\\\n])*"/g, '""')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
}
function isData(text) {
  return !/\b(import|require|process|fetch|eval|Function|globalThis)\b/.test(codeOnly(text));
}

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const practices = (list) => (Array.isArray(list) ? list : []).filter((b) => b && typeof b.description === 'string')
  .map((b) => ({ do: b.guidance !== false, text: b.description.slice(0, 600) }));

async function docs() {
  const out = [], skipped = [];
  for (const file of walk(PKG).filter((f) => f.endsWith('.doc.mjs'))) {
    const rel = relative(COMP, file).split(sep).join('/');
    const text = readFileSync(file, 'utf8');
    const isBlock = rel.includes('/blocks/') && /export default \{/.test(text);
    if (!isBlock && !/export const docs\b/.test(text)) continue;      // themes and groups are read below
    if (!isData(text)) { skipped.push(rel); continue; }
    const mod = await import(pathToFileURL(file).href);
    if (isBlock) {
      // A block is a ready-made composition: its doc names it and the components it uses, and its code is the
      // .tsx file beside it.
      const b = mod.default || {};
      if (b.type !== 'block' || typeof b.displayName !== 'string') { skipped.push(rel); continue; }
      const tsx = file.replace(/\.doc\.mjs$/, '.tsx');
      const used = (Array.isArray(b.componentsUsed) ? b.componentsUsed : []).filter((k) => typeof k === 'string').slice(0, 30);
      out.push({
        name: rel.split('/').pop().replace(/\.doc\.mjs$/, ''), title: str(b.displayName, 80), pkg: rel.split('/')[1], kind: 'block',
        group: str(b.exampleFor, 60), category: 'Block', keywords: used, file: rel, description: str(b.description, 900),
        practices: [], props: [],
        examples: existsSync(tsx) ? [{ title: str(b.name, 100), code: readFileSync(tsx, 'utf8').slice(0, 4000) }] : [],
        dense: { description: used.length ? `block for ${str(b.exampleFor, 60) || 'a page'}; uses ${used.join(', ')}` : '', usage: '', practices: [] },
      });
      continue;
    }
    const d = mod.docs, dense = mod.docsDense || {};
    if (!d || typeof d.name !== 'string') { skipped.push(rel); continue; }
    const pkg = rel.split('/')[1];
    const dp = dense.propDescriptions && typeof dense.propDescriptions === 'object' ? dense.propDescriptions : {};
    out.push({
      name: d.name,
      title: str(d.displayName, 80) || d.name,
      pkg,
      kind: /^use[A-Z]/.test(d.name) ? 'hook' : 'component',
      group: str(d.group, 60),
      category: str(d.category, 60),
      keywords: (Array.isArray(d.keywords) ? d.keywords : []).filter((k) => typeof k === 'string').slice(0, 30),
      file: rel,
      description: str(d.usage && d.usage.description, 900) || str(d.description, 900),
      practices: practices(d.usage && d.usage.bestPractices),
      props: (Array.isArray(d.props) ? d.props : []).filter((p) => p && typeof p.name === 'string').slice(0, 80).map((p) => ({
        name: p.name, type: str(p.type, 240), default: str(p.default, 80), required: p.required === true,
        description: str(p.description, 500), dense: str(dp[p.name], 300),
      })),
      examples: (Array.isArray(d.examples) ? d.examples : []).filter((e) => e && typeof e.code === 'string').slice(0, 3)
        .map((e) => ({ title: str(e.title || e.name || e.label, 100), code: e.code.slice(0, 4000) })),
      // What Astryx hands an agent: the short description, the short guidance and the short prop notes.
      dense: {
        description: str(dense.description, 300),
        usage: str(dense.usage && dense.usage.description, 600),
        practices: practices(dense.usage && dense.usage.bestPractices),
      },
    });
  }
  out.sort((a, b) => a.name.localeCompare(b.name) || a.file.localeCompare(b.file));
  const groups = (await import(pathToFileURL(join(PKG, 'core', 'groups.doc.mjs')).href)).GROUP_DOCS;
  return { docs: out, skipped, groups: Object.values(groups).map((g) => ({ name: g.name, canonical: g.canonical, description: str(g.description, 400) })) };
}

async function themes() {
  const out = [];
  for (const name of readdirSync(join(PKG, 'themes')).sort()) {
    const src = join(PKG, 'themes', name, 'src');
    if (!existsSync(src)) continue;
    const docFile = join(src, `${name}Theme.doc.mjs`);
    if (!existsSync(docFile) || !isData(readFileSync(docFile, 'utf8'))) continue;
    const doc = (await import(pathToFileURL(docFile).href)).default || {};
    const theme = { name, title: str(doc.displayName, 60) || name, description: str(doc.description, 400), families: [], mode: 'light-and-dark' };
    const cfg = join(PKG, 'themes', name, 'palette.config.json');
    if (existsSync(cfg)) theme.mode = str(JSON.parse(readFileSync(cfg, 'utf8')).modeStrategy, 40) || theme.mode;
    const gen = join(src, `${name}Palettes.generated.ts`);
    if (existsSync(gen)) {
      const text = readFileSync(gen, 'utf8');
      if (!isData(text)) continue;
      // The types are erased and nothing else; the result is loaded from memory, not written anywhere.
      const js = stripTypeScriptTypes(text, { mode: 'strip' });
      const mod = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
      for (const [id, fam] of Object.entries(mod.palette || {})) {
        const stops = (m) => Object.entries((fam && fam[m]) || {}).filter(([, c]) => /^#[0-9a-f]{6,8}$/i.test(c)).map(([s, c]) => [Number(s), c]);
        theme.families.push({ id, name: str(fam.name, 60) || id, light: stops('light'), dark: stops('dark') });
      }
    }
    out.push(theme);
  }
  return out;
}

const source = JSON.parse(readFileSync(join(COMP, 'SOURCE.json'), 'utf8'));
const d = await docs();
const t = await themes();
const files = new Map([
  ['docs.json', JSON.stringify({ source: { repo: source.repo, commit: source.commit }, groups: d.groups, docs: d.docs }) + '\n'],
  ['themes.json', JSON.stringify({ source: { repo: source.repo, commit: source.commit }, themes: t }) + '\n'],
  ['LICENSE', readFileSync(join(COMP, 'LICENSE'), 'utf8')],
  ['GENERATED.json', JSON.stringify({ source: { repo: source.repo, commit: source.commit }, docs: d.docs.length, skipped: d.skipped,
    themes: t.map((x) => ({ name: x.name, families: x.families.length })) }, null, 1) + '\n'],
]);

if (process.argv.includes('--check')) {
  const bad = [...files].filter(([f, text]) => !existsSync(join(OUT, f)) || readFileSync(join(OUT, f), 'utf8') !== text).map(([f]) => f);
  if (bad.length) { console.error('differs: ' + bad.join(', ')); process.exit(1); }
  console.log(`up to date (${d.docs.length} docs, ${t.length} themes)`);
} else {
  mkdirSync(OUT, { recursive: true });
  for (const [f, text] of files) writeFileSync(join(OUT, f), text);
  console.log(`wrote ${d.docs.length} docs (${d.skipped.length} skipped) and ${t.length} themes to ${relative(ROOT, OUT)}`);
}
