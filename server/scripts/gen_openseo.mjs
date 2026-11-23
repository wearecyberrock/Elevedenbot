#!/usr/bin/env node
// OpenSEO's own crawler, made runnable on the server (copy-first, 2026-11-17).
//
// The original is in components/openseo/ (duckduckdeploy/openseo, MIT; NOTICE.md). Its crawler package
// (packages/crawler/src: crawl, fetch, robots, extract, analyse, catalog, graph, ai, url, ssrf, pace, site) and the
// Lighthouse severity rules (packages/shared/src/lighthouse.ts) are TypeScript. This script erases their types with
// Node's own stripTypeScriptTypes (text only, nothing is run) and points every import at a file that exists here:
//   ./x               -> ./x.mjs, the generated file next to it
//   cheerio           -> ../shims/cheerio.mjs          a stand-in over Python's HTML parser (see it for why)
//   fast-xml-parser   -> ../shims/fast-xml-parser.mjs  a stand-in over Python's XML parser
//   robots-parser     -> ../vendor/robots-parser/       the original, MIT, unchanged
//   node:*            -> unchanged
// It writes webui/api/openseo/crawler/*.mjs and webui/api/openseo/shared/lighthouse.mjs.
//
//   node webui/scripts/gen_openseo.mjs              write them
//   node webui/scripts/gen_openseo.mjs --check      exit 1 if any differs from what it would write
//   node webui/scripts/gen_openseo.mjs --tests DIR  write only OpenSEO's own tests, into DIR, pointed at the files
//                                                   here and at webui/scripts/openseo_vitest.mjs (a vitest stand-in),
//                                                   to run with: node --test DIR. The files here are left as they are,
//                                                   so a server's checkout stays clean whatever its Node version.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { stripTypeScriptTypes } = require('node:module');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ORIGINAL = join(ROOT, 'components', 'openseo');
const SOURCE = JSON.parse(readFileSync(join(ORIGINAL, 'SOURCE.json'), 'utf8'));
const OUT = join(ROOT, 'webui', 'api', 'openseo');
const VITEST = join(ROOT, 'webui', 'scripts', 'openseo_vitest.mjs');

const PACKAGES = [
  { from: join(ORIGINAL, 'packages', 'crawler', 'src'), to: join(OUT, 'crawler'), only: null },
  { from: join(ORIGINAL, 'packages', 'shared', 'src'), to: join(OUT, 'shared'), only: ['lighthouse'] },
];
const BARE = {
  cheerio: '../shims/cheerio.mjs',
  'fast-xml-parser': '../shims/fast-xml-parser.mjs',
  'robots-parser': '../vendor/robots-parser/index.js',
};

function namesIn(pkg, tests) {
  return readdirSync(pkg.from)
    .filter((f) => f.endsWith('.ts') && f.endsWith('.test.ts') === tests)
    .map((f) => f.slice(0, -3))
    .filter((name) => !pkg.only || pkg.only.includes(tests ? name.replace(/\.test$/, '') : name))
    .sort();
}

const rewritten = [];

/**
 * TypeScript parameter properties: `constructor(private readonly x: T)` also stores x on the object. Erasing types can't
 * say that, and Node 26 dropped its transform mode, so this is the one change beyond erasing: the modifiers go and the
 * constructor body starts with `this.x = x;`, as TypeScript's own output does. On the same line, so lines still match.
 */
function parameterProperties(raw) {
  return raw.replace(/constructor\s*\(([^)]*)\)(\s*)\{/g, (whole, params, gap) => {
    const names = [];
    const cleaned = params.replace(/\b(?:(?:public|private|protected|readonly|override)\s+)+([A-Za-z_$][\w$]*)/g, (_, name) => {
      names.push(name);
      return name;
    });
    if (names.length === 0) return whole;
    return `constructor(${cleaned})${gap}{ ${names.map((n) => `this.${n} = ${n};`).join(' ')}`;
  });
}

/** The file's code with its types erased and its imports pointed by `point(spec)`. */
function convert(path, point) {
  const raw = readFileSync(path, 'utf8');
  const kept = parameterProperties(raw);
  if (kept !== raw) rewritten.push(relative(ROOT, path));
  const code = stripTypeScriptTypes(kept, { mode: 'strip' });
  const at = (spec) => {
    const to = point(spec);
    if (to === undefined) throw new Error(`${relative(ROOT, path)}: an import this script doesn't know: ${spec}`);
    return to;
  };
  return code
    .replace(/(\bfrom\s*)(['"])([^'"]+)\2/g, (_, head, q, spec) => `${head}${q}${at(spec)}${q}`)
    .replace(/^(\s*import\s*)(['"])([^'"]+)\2/gm, (_, head, q, spec) => `${head}${q}${at(spec)}${q}`)
    .split('\n').map((line) => line.replace(/\s+$/, '')).join('\n');
}

function header(path) {
  return `// GENERATED from ${relative(ROOT, path)} (${SOURCE.repo} at ${SOURCE.commit.slice(0, 12)}, ${SOURCE.licence})\n` +
    '// by webui/scripts/gen_openseo.mjs, which only erases the TypeScript types and points the imports at the files here.\n' +
    "// Don't edit this file: change the original or the script, and run it again.\n";
}

function build() {
  const files = new Map();
  for (const pkg of PACKAGES) {
    for (const name of namesIn(pkg, false)) {
      const path = join(pkg.from, `${name}.ts`);
      const point = (spec) => (spec.startsWith('./') ? `${spec}.mjs` : spec.startsWith('node:') ? spec : BARE[spec]);
      files.set(join(pkg.to, `${name}.mjs`), header(path) + convert(path, point));
    }
  }
  // Which Node made them (its type stripper decides the spacing, so --check compares like with like) and which files
  // had parameter properties rewritten.
  const made = { source: { repo: SOURCE.repo, commit: SOURCE.commit }, node: process.versions.node.split('.')[0],
    parameter_properties: [...new Set(rewritten)].sort(), files: [...files.keys()].map((p) => relative(OUT, p)).sort() };
  files.set(join(OUT, 'GENERATED.json'), JSON.stringify(made, null, 1) + '\n');
  return files;
}

function buildTests(dir) {
  const files = new Map();
  for (const pkg of PACKAGES) {
    for (const name of namesIn(pkg, true)) {
      const path = join(pkg.from, `${name}.ts`);
      const point = (spec) => {
        if (spec === 'vitest') return pathToFileURL(VITEST).href;
        if (spec.startsWith('./')) return pathToFileURL(join(pkg.to, `${spec.slice(2)}.mjs`)).href;
        if (spec.startsWith('node:')) return spec;
        return undefined;
      };
      files.set(join(dir, `${relative(ORIGINAL, pkg.from).replace(/[\\/]/g, '-')}-${name}.mjs`), header(path) + convert(path, point));
    }
  }
  return files;
}

const files = build();
const args = process.argv.slice(2);
if (args.includes('--check')) {
  const stale = [...files].filter(([path, text]) => !existsSync(path) || readFileSync(path, 'utf8') !== text);
  console.log(stale.length === 0 ? `up to date (${files.size} files)` : `out of date: ${stale.map(([p]) => relative(ROOT, p)).join(', ')}; run node webui/scripts/gen_openseo.mjs`);
  process.exit(stale.length === 0 ? 0 : 1);
}
const testsAt = args.indexOf('--tests');
if (testsAt >= 0) {
  const dir = args[testsAt + 1];
  if (!dir) throw new Error('--tests needs a folder');
  mkdirSync(dir, { recursive: true });
  const tests = buildTests(dir);
  for (const [path, text] of tests) writeFileSync(path, text);
  console.log(`wrote ${tests.size} test files in ${dir}`);
} else {
  for (const [path, text] of files) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }
  console.log(`wrote ${files.size} files in ${relative(ROOT, OUT)}`);
}
