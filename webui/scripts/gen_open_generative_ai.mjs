#!/usr/bin/env node
// Copies the files of Open Generative AI's studio package that its MuAPI client needs (packages/studio/src/muapi.js
// and everything it imports: the model catalog, the payload builders and the polling helper) from
// components/open-generative-ai/ into webui/api/open_generative_ai/engine/, unchanged. They are plain JavaScript, so
// nothing is built: the copy is byte for byte, and --check says whether it still matches the original.
//
//   node webui/scripts/gen_open_generative_ai.mjs           write engine/
//   node webui/scripts/gen_open_generative_ai.mjs --check   exit 1 if engine/ differs from the original
//
// Open Generative AI (Anil-matcha/Open-Generative-AI) is MIT; its LICENSE is copied beside the files.
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, normalize, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const COMP = join(ROOT, 'components', 'open-generative-ai');
const SRC = join(COMP, 'packages', 'studio', 'src');
const OUT = join(ROOT, 'webui', 'api', 'open_generative_ai', 'engine');
const ENTRY = 'muapi.js';
const IMPORT_RE = /(?:import|export)\s[^'";]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

function closure() {
  const seen = new Set(), todo = [ENTRY];
  while (todo.length) {
    const f = normalize(todo.pop());
    if (seen.has(f)) continue;
    seen.add(f);
    const text = readFileSync(join(SRC, f), 'utf8');
    for (const m of text.matchAll(IMPORT_RE)) {
      const spec = m[1] || m[2];
      if (!spec.startsWith('.')) throw new Error(`${f} imports "${spec}", which isn't one of the package's own files`);
      todo.push(join(dirname(f), spec));
    }
  }
  return [...seen].sort();
}

function wanted() {
  const files = new Map();
  for (const f of closure()) files.set(f, readFileSync(join(SRC, f)));
  files.set('LICENSE', readFileSync(join(COMP, 'LICENSE')));
  // Node reads these files as ES modules only inside a folder that says so; the studio package's own package.json
  // says it with "type": "module" too, but it also names its React build, so this one is ours and says only that.
  files.set('package.json', Buffer.from('{\n "name": "open-generative-ai-engine",\n "private": true,\n "type": "module"\n}\n'));
  return files;
}

function walk(dir, base = dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, base, out); else out.push(relative(base, p));
  }
  return out;
}

const files = wanted();
const source = JSON.parse(readFileSync(join(COMP, 'SOURCE.json'), 'utf8'));
const generated = Buffer.from(JSON.stringify({
  source: { repo: source.repo, commit: source.commit },
  from: 'packages/studio/src',
  entry: ENTRY,
  files: [...files.keys()].filter((f) => f.endsWith('.js')),
}, null, 1) + '\n');
files.set('GENERATED.json', generated);

if (process.argv.includes('--check')) {
  const have = walk(OUT).sort();
  const want = [...files.keys()].sort();
  const bad = [];
  for (const f of new Set([...have, ...want])) {
    if (!files.has(f)) bad.push(`extra: ${f}`);
    else if (!existsSync(join(OUT, f))) bad.push(`missing: ${f}`);
    else if (!readFileSync(join(OUT, f)).equals(files.get(f))) bad.push(`differs: ${f}`);
  }
  if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
  console.log(`up to date (${files.size} files)`);
} else {
  rmSync(OUT, { recursive: true, force: true });
  for (const [f, data] of files) {
    mkdirSync(dirname(join(OUT, f)), { recursive: true });
    writeFileSync(join(OUT, f), data);
  }
  console.log(`wrote ${files.size} files to ${relative(ROOT, OUT)}`);
}
