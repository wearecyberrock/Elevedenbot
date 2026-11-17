#!/usr/bin/env node
// OmniRoute's own gateway, routing engine, price table and Caveman compression, made runnable on the server
// (copy-first, 2026-11-17).
//
// The originals are in components/omniroute/ (diegosouzapw/OmniRoute, MIT) and components/js-yaml/ (nodeca/js-yaml
// 5.4.2, MIT); NOTICE.md has both. They are TypeScript. This script erases their types with Node's own
// stripTypeScriptTypes (text only, nothing is run) and points every import at a file that exists here:
//   ./x.ts, ../x, @/x         -> the generated x.mjs, in the same tree under webui/api/omniroute/engine/
//   js-yaml                   -> webui/api/omniroute/vendor/js-yaml/index.mjs, made the same way from js-yaml's src/
//   omniglyph                 -> shims/omniglyph.mjs        (ours: image token counts, which the card never needs)
//   open-sse/utils/error.ts   -> shims/error.mjs            (ours: the three helpers the gateway uses; the original
//                                                            reaches the whole app through its logging)
//   services/contextManager   -> shims/contextManager.mjs   (generated here: the original's image-block check, cut out
//                                                            of contextManager.ts unchanged; the rest of that file
//                                                            reaches the whole app)
//   node:*, module, fs, ...   -> unchanged
// The files come from walking the imports of four entry points (the gateway, Caveman, the price table and the error
// table), so a new import upstream shows here as an error rather than a silent gap. The compression rule files
// (open-sse/services/compression/rules/) are copied as they are, where OmniRoute's rule loader looks for them.
//
//   node webui/scripts/gen_omniroute.mjs              write them
//   node webui/scripts/gen_omniroute.mjs --check      exit 1 if any differs from what it would write
//   node webui/scripts/gen_omniroute.mjs --tests DIR  write OmniRoute's own tests for these files into DIR, pointed at
//                                                     the files here, to run with: node --test DIR
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { stripTypeScriptTypes } = require('node:module');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ORIGINAL = join(ROOT, 'components', 'omniroute');
const YAML = join(ROOT, 'components', 'js-yaml');
const SOURCE = JSON.parse(readFileSync(join(ORIGINAL, 'SOURCE.json'), 'utf8'));
const YAML_SOURCE = JSON.parse(readFileSync(join(YAML, 'SOURCE.json'), 'utf8'));
const OUT = join(ROOT, 'webui', 'api', 'omniroute');
const ENGINE = join(OUT, 'engine');
const VENDOR = join(OUT, 'vendor', 'js-yaml');
const SHIMS = join(OUT, 'shims');

const ENTRIES = [
  'open-sse/services/selfHostedEntry.ts',
  'open-sse/services/compression/caveman.ts',
  'src/shared/constants/pricing.ts',
  'open-sse/config/errorConfig.ts',
];
// Originals replaced by a stand-in, and why (see the header above).
const STAND_IN = {
  'open-sse/utils/error.ts': join(SHIMS, 'error.mjs'),
  'open-sse/services/contextManager.ts': join(SHIMS, 'contextManager.mjs'),
};
const BARE = { omniglyph: join(SHIMS, 'omniglyph.mjs'), 'js-yaml': join(VENDOR, 'index.mjs') };
const NODE_BUILTIN = /^(node:|module$|fs$|path$|os$|crypto$|url$|util$|events$|stream$)/;
// What the image-block check in contextManager.ts needs, cut out of the original in this order.
const CONTEXT_SLICE = ['INLINE_BASE64_IMAGE_RE', 'isInlineBase64ImageUrl', 'matchesOpenAIImageUrlShape',
  'matchesAiSdkImageShape', 'matchesClaudeSourceShape', 'matchesGeminiInlineDataShape', 'isInlineBase64ImageBlock'];

/** The file a relative or @/ import points at, or null for a package. */
function resolveSpec(fromFile, spec, root) {
  let base;
  if (spec.startsWith('.')) base = resolve(dirname(fromFile), spec);
  else if (spec.startsWith('@/') && root === ORIGINAL) base = join(ORIGINAL, 'src', spec.slice(2));
  else return null;
  const tries = [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts')];
  const hit = tries.find((p) => existsSync(p) && statSync(p).isFile());
  if (!hit) throw new Error(`${relative(ROOT, fromFile)}: ${spec} points at nothing in ${relative(ROOT, root)}`);
  return hit;
}

const IMPORT_RE = /(\bfrom\s*)(['"])([^'"]+)\2|(^\s*import\s*)(['"])([^'"]+)\5|(\bimport\(\s*)(['"])([^'"]+)\8(\s*\))/gm;

/** True where the match sits on a comment line (doc examples such as ` * import { load } from 'js-yaml'`). */
function inComment(code, at) {
  const line = code.slice(code.lastIndexOf('\n', at) + 1, at).trimStart();
  return line.startsWith('*') || line.startsWith('//') || line.startsWith('/*');
}

function specsOf(code) {
  const out = [];
  for (const m of code.matchAll(IMPORT_RE)) if (!inComment(code, m.index)) out.push(m[3] ?? m[6] ?? m[9]);
  return out;
}

/** Every original file the entries reach (types erased first, so type-only imports don't count). */
function walk(root, entries, stop = {}) {
  const seen = new Set();
  const todo = entries.map((e) => join(root, e));
  while (todo.length) {
    const file = todo.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    for (const spec of specsOf(strip(file))) {
      const hit = resolveSpec(file, spec, root);
      if (!hit) {
        if (!NODE_BUILTIN.test(spec) && !(spec in BARE)) throw new Error(`${relative(ROOT, file)}: an import this script doesn't know: ${spec}`);
        continue;
      }
      if (relative(root, hit) in stop) continue;
      todo.push(hit);
    }
  }
  return [...seen].sort();
}

const stripped = new Map();
function strip(file) {
  if (!stripped.has(file)) stripped.set(file, stripTypeScriptTypes(readFileSync(file, 'utf8'), { mode: 'strip' }));
  return stripped.get(file);
}

const rel = (from, to) => {
  const r = relative(dirname(from), to).split(sep).join('/');
  return r.startsWith('.') ? r : `./${r}`;
};
const outFor = (root, outRoot, file) => join(outRoot, relative(root, file).replace(/\.tsx?$/, '.mjs'));

/** The file's code with its types erased and each import pointed by point(spec) (a path, or a URL string). */
function convert(file, point) {
  const code = strip(file);
  return code
    .replace(IMPORT_RE, (whole, f1, q1, s1, i1, q2, s2, d1, q3, s3, d2, at) => {
      if (inComment(code, at)) return whole;
      if (s1 !== undefined) return `${f1}${q1}${point(s1)}${q1}`;
      if (s2 !== undefined) return `${i1}${q2}${point(s2)}${q2}`;
      return `${d1}${q3}${point(s3)}${q3}${d2}`;
    })
    .split('\n').map((line) => line.replace(/\s+$/, '')).join('\n');
}

function header(file, source) {
  return `// GENERATED from ${relative(ROOT, file)} (${source.repo} at ${source.commit.slice(0, 12)}, ${source.licence})\n` +
    '// by webui/scripts/gen_omniroute.mjs, which only erases the TypeScript types and points the imports at the files here.\n' +
    "// Don't edit this file: change the original or the script, and run it again.\n";
}

/** Where an import in an OmniRoute file goes, from the generated file `to`. */
function pointer(file, to, asUrl = false) {
  const at = (target) => (asUrl ? pathToFileURL(target).href : rel(to, target));
  return (spec) => {
    const hit = resolveSpec(file, spec, ORIGINAL);
    if (hit) {
      const key = relative(ORIGINAL, hit);
      if (key in STAND_IN) return at(STAND_IN[key]);
      return at(outFor(ORIGINAL, ENGINE, hit));
    }
    if (spec in BARE) return at(BARE[spec]);
    if (NODE_BUILTIN.test(spec)) return spec;
    throw new Error(`${relative(ROOT, file)}: an import this script doesn't know: ${spec}`);
  };
}

/** The named top-level declarations of contextManager.ts, unchanged but for their types and `export` words kept. */
function contextSlice() {
  const file = join(ORIGINAL, 'open-sse', 'services', 'contextManager.ts');
  const code = strip(file);
  const parts = CONTEXT_SLICE.map((name) => {
    const m = new RegExp(`^(export )?(?:function ${name}\\(|const ${name} =)`, 'm').exec(code);
    if (!m) throw new Error(`contextManager.ts no longer has ${name}`);
    const start = m.index;
    if (code.startsWith('const', start) || code.startsWith('export const', start)) {
      return code.slice(start, code.indexOf('\n', start)).replace(/\s+$/, '');
    }
    let depth = 0, k = code.indexOf('{', start);
    for (; k < code.length; k++) {
      if (code[k] === '{') depth++;
      else if (code[k] === '}' && --depth === 0) break;
    }
    return code.slice(start, k + 1).split('\n').map((line) => line.replace(/\s+$/, '')).join('\n');
  });
  return header(file, SOURCE) +
    `// Only ${CONTEXT_SLICE.join(', ')}, in that order: what compression/stats.ts takes from it.\n\n` +
    parts.join('\n\n') + '\n';
}

function copyTree(from, to, files) {
  for (const name of readdirSync(from).sort()) {
    const p = join(from, name);
    if (statSync(p).isDirectory()) copyTree(p, join(to, name), files);
    else if (name.endsWith('.json')) files.set(join(to, name), readFileSync(p, 'utf8'));
  }
}

function build() {
  const files = new Map();
  const omni = walk(ORIGINAL, ENTRIES, STAND_IN);
  for (const file of omni) {
    const to = outFor(ORIGINAL, ENGINE, file);
    files.set(to, header(file, SOURCE) + convert(file, pointer(file, to)));
  }
  const yamlSrc = join(YAML, 'src');
  const yamlFiles = walk(yamlSrc, ['index.ts']);
  for (const file of yamlFiles) {
    const to = outFor(yamlSrc, VENDOR, file);
    const point = (spec) => {
      const hit = resolveSpec(file, spec, yamlSrc);
      if (!hit) throw new Error(`${relative(ROOT, file)}: js-yaml imports a package: ${spec}`);
      return rel(to, outFor(yamlSrc, VENDOR, hit));
    };
    files.set(to, header(file, YAML_SOURCE) + convert(file, point));
  }
  files.set(join(VENDOR, 'LICENSE'), readFileSync(join(YAML, 'LICENSE'), 'utf8'));
  files.set(join(SHIMS, 'contextManager.mjs'), contextSlice());
  copyTree(join(ORIGINAL, 'open-sse', 'services', 'compression', 'rules'),
    join(ENGINE, 'open-sse', 'services', 'compression', 'rules'), files);
  files.set(join(ENGINE, 'LICENSE'), readFileSync(join(ORIGINAL, 'LICENSE'), 'utf8'));
  const made = {
    source: { repo: SOURCE.repo, commit: SOURCE.commit }, js_yaml: { repo: YAML_SOURCE.repo, tag: YAML_SOURCE.tag, commit: YAML_SOURCE.commit },
    node: process.versions.node.split('.')[0],
    files: [...files.keys()].filter((p) => p.endsWith('.mjs')).map((p) => relative(OUT, p).split(sep).join('/')).sort(),
  };
  files.set(join(OUT, 'GENERATED.json'), JSON.stringify(made, null, 1) + '\n');
  return files;
}

/** OmniRoute's own tests whose every import is one of the files made here; the rest are listed as left out. */
function buildTests(dir, made) {
  const files = new Map();
  const skipped = [];
  const tests = [];
  const collect = (d) => {
    for (const name of readdirSync(d).sort()) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) collect(p);
      else if (name.endsWith('.test.ts')) tests.push(p);
    }
  };
  collect(join(ORIGINAL, 'tests', 'unit'));
  for (const file of tests) {
    const to = join(dir, relative(join(ORIGINAL, 'tests', 'unit'), file).split(sep).join('-').replace(/\.ts$/, '.mjs'));
    try {
      let used = 0;
      const point = (spec) => {
        if (spec.startsWith('node:')) return spec;
        const hit = resolveSpec(file, spec, ORIGINAL);
        if (!hit) throw new Error(`a package: ${spec}`);
        const key = relative(ORIGINAL, hit);
        const target = key in STAND_IN ? STAND_IN[key] : outFor(ORIGINAL, ENGINE, hit);
        if (!made.has(target)) throw new Error(`not built here: ${key}`);
        used += 1;
        return pathToFileURL(target).href;
      };
      const text = header(file, SOURCE) + convert(file, point);
      // A test that imports none of the files here reads OmniRoute's source files by path (a source guard on a part
      // that isn't built), so it can't say anything about these.
      if (used === 0) throw new Error('imports none of the files built here; it reads source files by path');
      files.set(to, text);
    } catch (e) {
      skipped.push(`${relative(ORIGINAL, file)} (${e.message})`);
    }
  }
  return { files, skipped };
}

const files = build();
const args = process.argv.slice(2);
if (args.includes('--check')) {
  const stale = [...files].filter(([path, text]) => !existsSync(path) || readFileSync(path, 'utf8') !== text);
  console.log(stale.length === 0 ? `up to date (${files.size} files)` : `out of date: ${stale.map(([p]) => relative(ROOT, p)).join(', ')}; run node webui/scripts/gen_omniroute.mjs`);
  process.exit(stale.length === 0 ? 0 : 1);
}
const testsAt = args.indexOf('--tests');
if (testsAt >= 0) {
  const dir = args[testsAt + 1];
  if (!dir) throw new Error('--tests needs a folder');
  mkdirSync(dir, { recursive: true });
  const { files: tests, skipped } = buildTests(dir, new Set(files.keys()));
  for (const [path, text] of tests) writeFileSync(path, text);
  console.log(JSON.stringify({ wrote: [...tests.keys()].map((p) => relative(dir, p)), skipped }, null, 1));
} else {
  for (const [path, text] of files) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }
  console.log(`wrote ${files.size} files in ${relative(ROOT, OUT)}`);
}
