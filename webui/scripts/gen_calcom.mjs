#!/usr/bin/env node
// Cal.com's own slot code, made runnable on the server (copy-first, 2026-11-17).
//
// The originals are in components/calcom/ (calcom/cal.diy, MIT) and components/dayjs/ (iamkun/dayjs 1.11.2, MIT, the
// version Cal.com pins). Cal.com's files are TypeScript: this script erases their types with Node's own
// stripTypeScriptTypes (text only, nothing is run). dayjs's src/ is plain JavaScript written for a bundler, so its
// imports have no file endings: this script adds them. Every import is pointed at a file that exists here:
//   @calcom/dayjs                               -> cal/calcom-dayjs.mjs        (packages/dayjs/index.ts)
//   ./plugins/business-days-plugin              -> cal/business-days-plugin.mjs
//   @calcom/lib/dayjs                           -> cal/lib-dayjs.mjs           (packages/lib/dayjs/index.ts)
//   @calcom/features/schedules/lib/date-ranges  -> cal/date-ranges.mjs
//   @calcom/lib/sentryWrapper                   -> shims/sentryWrapper.mjs     a stand-in (see it for why)
//   zod                                         -> shims/zod.mjs               a stand-in (see it for why)
//   dayjs, dayjs/plugin/<name>                  -> dayjs/index.mjs, dayjs/plugin/<name>/index.mjs
//   node:*                                      -> unchanged
// It writes webui/api/calcom/cal/*.mjs and webui/api/calcom/dayjs/**/*.mjs (only the dayjs files Cal.com's code
// reaches, found by following the imports).
//
//   node webui/scripts/gen_calcom.mjs              write them
//   node webui/scripts/gen_calcom.mjs --check      exit 1 if any differs from what it would write
//   node webui/scripts/gen_calcom.mjs --tests DIR  write only Cal.com's own slot tests, into DIR, pointed at the files
//                                                  here and at webui/scripts/calcom_vitest.mjs (a vitest stand-in),
//                                                  to run with: node --test DIR. The files here are left as they are.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join, relative, posix } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { stripTypeScriptTypes } = require('node:module');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CAL = join(ROOT, 'components', 'calcom');
const DAYJS = join(ROOT, 'components', 'dayjs');
const CAL_SOURCE = JSON.parse(readFileSync(join(CAL, 'SOURCE.json'), 'utf8'));
const DAYJS_SOURCE = JSON.parse(readFileSync(join(DAYJS, 'SOURCE.json'), 'utf8'));
const OUT = join(ROOT, 'webui', 'api', 'calcom');
const VITEST = join(ROOT, 'webui', 'scripts', 'calcom_vitest.mjs');

// Cal.com's files that run, and the name each gets in cal/.
const CAL_FILES = [
  ['packages/features/schedules/lib/date-ranges.ts', 'date-ranges.mjs'],
  ['packages/features/schedules/lib/slots.ts', 'slots.mjs'],
  ['packages/dayjs/index.ts', 'calcom-dayjs.mjs'],
  ['packages/dayjs/plugins/business-days-plugin.ts', 'business-days-plugin.mjs'],
  ['packages/lib/dayjs/index.ts', 'lib-dayjs.mjs'],
];
const CAL_TESTS = [
  ['packages/features/schedules/lib/date-ranges.test.ts', 'date-ranges.test.mjs'],
  ['packages/features/schedules/lib/slots.test.ts', 'slots.test.mjs'],
];
const BARE = {
  '@calcom/dayjs': './calcom-dayjs.mjs',
  '@calcom/lib/dayjs': './lib-dayjs.mjs',
  '@calcom/features/schedules/lib/date-ranges': './date-ranges.mjs',
  '@calcom/lib/sentryWrapper': '../shims/sentryWrapper.mjs',
  zod: '../shims/zod.mjs',
  './plugins/business-days-plugin': './business-days-plugin.mjs',
  dayjs: '../dayjs/index.mjs',
};

const IMPORT_FROM = /(\bfrom\s*)(['"])([^'"]+)\2/g;
const IMPORT_BARE = /^(\s*import\s*)(['"])([^'"]+)\2/gm;

function pointImports(code, at) {
  return code.replace(IMPORT_FROM, (_, head, q, spec) => `${head}${q}${at(spec)}${q}`)
    .replace(IMPORT_BARE, (_, head, q, spec) => `${head}${q}${at(spec)}${q}`)
    .split('\n').map((line) => line.replace(/\s+$/, '')).join('\n');
}

function header(path, source, what) {
  const tag = source.tag ? `${source.tag}, ` : '';
  return `// GENERATED from ${relative(ROOT, path)} (${source.repo.replace('https://github.com/', '')} ${tag}at ${source.commit.slice(0, 12)}, ${source.licence})\n` +
    `// by webui/scripts/gen_calcom.mjs, which only ${what}.\n` +
    "// Don't edit this file: change the original or the script, and run it again.\n";
}

function calPoint(path, spec) {
  if (spec.startsWith('node:')) return spec;
  if (BARE[spec]) return BARE[spec];
  const plugin = spec.match(/^dayjs\/plugin\/([A-Za-z]+)$/);
  if (plugin) return `../dayjs/plugin/${plugin[1]}/index.mjs`;
  throw new Error(`${relative(ROOT, path)}: an import this script doesn't know: ${spec}`);
}

function convertCal(path, point) {
  const code = stripTypeScriptTypes(readFileSync(path, 'utf8'), { mode: 'strip' });
  return pointImports(code, (spec) => {
    const to = point(spec);
    if (to === undefined) throw new Error(`${relative(ROOT, path)}: an import this script doesn't know: ${spec}`);
    return to;
  });
}

/** dayjs's src file for a relative import, as the bundler finds it: x.js, or x/index.js. */
function dayjsFile(fromFile, spec) {
  const base = join(dirname(fromFile), spec);
  for (const candidate of [`${base}.js`, join(base, 'index.js')]) if (existsSync(candidate)) return candidate;
  throw new Error(`${relative(ROOT, fromFile)}: can't find ${spec}`);
}

function build() {
  const files = new Map();
  for (const [from, name] of CAL_FILES) {
    const path = join(CAL, from);
    files.set(join(OUT, 'cal', name), header(path, CAL_SOURCE, 'erases the TypeScript types and points the imports at the files here') +
      convertCal(path, (spec) => calPoint(path, spec)));
  }
  // dayjs: start from what Cal.com's dayjs file imports, and follow every relative import.
  const src = join(DAYJS, 'src');
  const plugins = [...readFileSync(join(CAL, 'packages/dayjs/index.ts'), 'utf8').matchAll(/from\s+"dayjs\/plugin\/([A-Za-z]+)"/g)].map((m) => m[1]);
  const queue = [join(src, 'index.js'), ...plugins.map((p) => join(src, 'plugin', p, 'index.js'))];
  const seen = new Set();
  while (queue.length) {
    const file = queue.shift();
    if (seen.has(file)) continue;
    seen.add(file);
    const code = pointImports(readFileSync(file, 'utf8'), (spec) => {
      if (!spec.startsWith('.')) throw new Error(`${relative(ROOT, file)}: an import this script doesn't know: ${spec}`);
      const target = dayjsFile(file, spec);
      queue.push(target);
      const rel = posix.relative(posix.dirname(relative(src, file).split('\\').join('/')), relative(src, target).split('\\').join('/'));
      return (rel.startsWith('.') ? rel : `./${rel}`).replace(/\.js$/, '.mjs');
    });
    files.set(join(OUT, 'dayjs', relative(src, file).replace(/\.js$/, '.mjs')), header(file, DAYJS_SOURCE, 'adds the file endings to its imports') + code);
  }
  const made = {
    source: { repo: CAL_SOURCE.repo, commit: CAL_SOURCE.commit },
    dayjs: { repo: DAYJS_SOURCE.repo, tag: DAYJS_SOURCE.tag, commit: DAYJS_SOURCE.commit },
    node: process.versions.node.split('.')[0],
    files: [...files.keys()].map((p) => relative(OUT, p).split('\\').join('/')).sort(),
  };
  files.set(join(OUT, 'GENERATED.json'), JSON.stringify(made, null, 1) + '\n');
  return files;
}

function buildTests(dir) {
  const files = new Map();
  for (const [from, name] of CAL_TESTS) {
    const path = join(CAL, from);
    const point = (spec) => {
      if (spec === 'vitest') return pathToFileURL(VITEST).href;
      if (spec === './slots' || spec === './date-ranges') return pathToFileURL(join(OUT, 'cal', `${spec.slice(2)}.mjs`)).href;
      const to = calPoint(path, spec);
      return to.startsWith('node:') ? to : pathToFileURL(join(OUT, 'cal', to)).href;
    };
    files.set(join(dir, name), header(path, CAL_SOURCE, 'erases the TypeScript types and points the imports at the files here') + convertCal(path, point));
  }
  return files;
}

const args = process.argv.slice(2);
const files = build();
if (args.includes('--check')) {
  const stale = [...files].filter(([path, text]) => !existsSync(path) || readFileSync(path, 'utf8') !== text);
  console.log(stale.length === 0 ? `up to date (${files.size} files)` : `out of date: ${stale.map(([p]) => relative(ROOT, p)).join(', ')}; run node webui/scripts/gen_calcom.mjs`);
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
