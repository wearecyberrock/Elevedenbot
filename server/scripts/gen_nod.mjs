#!/usr/bin/env node
// Copies Nod's errand skills (components/nod/src/runtime/skills: one SKILL.md per skill, and its reference files)
// into webui/api/nod/skills/, byte for byte, with Nod's LICENSE and NOTICE beside them. They are Markdown: nothing is
// built. Nod (wearecyberrock/nod, a fork of n8n-io/nod) is Apache-2.0.
//
//   node webui/scripts/gen_nod.mjs           write webui/api/nod/skills/
//   node webui/scripts/gen_nod.mjs --check   exit 1 if it differs from the original
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const COMP = join(ROOT, 'components', 'nod');
const SRC = join(COMP, 'src', 'runtime', 'skills');
const OUT = join(ROOT, 'webui', 'api', 'nod', 'skills');

function walk(dir, base = dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, base, out); else out.push(relative(base, p).split(sep).join('/'));
  }
  return out;
}

const source = JSON.parse(readFileSync(join(COMP, 'SOURCE.json'), 'utf8'));
const files = new Map();
for (const f of walk(SRC)) {
  if (!f.endsWith('.md')) throw new Error(`${f}: a skill file that isn't Markdown`);
  files.set(f, readFileSync(join(SRC, f)));
}
files.set('LICENSE', readFileSync(join(COMP, 'LICENSE')));
files.set('NOTICE', readFileSync(join(COMP, 'NOTICE')));
files.set('GENERATED.json', Buffer.from(JSON.stringify({ source: { repo: source.repo, commit: source.commit }, from: 'src/runtime/skills',
  files: [...files.keys()].filter((f) => f.endsWith('.md')) }, null, 1) + '\n'));

if (process.argv.includes('--check')) {
  const have = walk(OUT), bad = [];
  for (const f of new Set([...have, ...files.keys()])) {
    if (!files.has(f)) bad.push(`extra: ${f}`);
    else if (!existsSync(join(OUT, f))) bad.push(`missing: ${f}`);
    else if (!readFileSync(join(OUT, f)).equals(files.get(f))) bad.push(`differs: ${f}`);
  }
  if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
  console.log(`up to date (${files.size - 3} skill files)`);
} else {
  rmSync(OUT, { recursive: true, force: true });
  for (const [f, data] of files) { mkdirSync(dirname(join(OUT, f)), { recursive: true }); writeFileSync(join(OUT, f), data); }
  console.log(`wrote ${files.size - 3} skill files to ${relative(ROOT, OUT)}`);
}
