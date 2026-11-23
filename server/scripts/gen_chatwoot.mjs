#!/usr/bin/env node
// Chatwoot's website SDK, made servable as browser modules (copy-first, 2026-11-17).
//
// The originals are in components/chatwoot/ (chatwoot/chatwoot, MIT outside enterprise/; nothing from enterprise/),
// components/js-cookie/ (3.0.5, MIT) and components/color2k/ (2.0.3, MIT), the versions Chatwoot's lockfile has.
// Chatwoot builds its SDK with Vite into one file; installing Vite isn't approved on this Mac, so this script serves the
// same files as browser modules instead. It changes no code. It only:
// * points every import at a file here, with its ending (Vite resolves `./x`, `shared/...` and `widget/...` itself):
//     shared/..., widget/...      -> chatwoot/shared/..., chatwoot/widget/...    (Chatwoot's own aliases, vite.shared.ts)
//     js-cookie                   -> vendor/js-cookie/api.mjs                    (its src/, unchanged)
//     color2k                     -> vendor/color2k/used.mjs                     (see below)
//     ./sdk.css?inline            -> ./sdk.css.mjs                               (Vite's ?inline: the CSS as a string)
// * erases color2k's TypeScript types (Node's own stripTypeScriptTypes, text only, nothing is run), and gives it an
//   entry with only the functions Chatwoot's colorHelper.js imports, re-exported the way color2k's own index.ts does
//   them. Vite's build keeps only those too; it saves the visitor's browser loading the other twenty.
// It writes controlplane/webchat_sdk/ (only the files the SDK's entry reaches, found by following the imports), served
// by controlplane/api.py at /v1/wahgwan/webchat/sdk/<path>, and copies two files there unchanged: the widget's English
// words (widget/i18n/locale/en.json, which the chat page uses) and the sound the SDK plays (public/audio/widget/ding.mp3,
// which it fetches from <baseUrl>/audio/widget/ding.mp3).
//
//   node webui/scripts/gen_chatwoot.mjs              write them
//   node webui/scripts/gen_chatwoot.mjs --check      exit 1 if any differs from what it would write
//   node webui/scripts/gen_chatwoot.mjs --tests DIR  write only Chatwoot's own tests for these files, into DIR, pointed at
//                                                    the files here and at webui/scripts/chatwoot_vitest.mjs (a vitest
//                                                    stand-in), to run with: node --test DIR. The files here are left
//                                                    as they are.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join, relative, posix } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { stripTypeScriptTypes } = require('node:module');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CW = join(ROOT, 'components', 'chatwoot');
const JS = join(CW, 'app', 'javascript');
const COOKIE = join(ROOT, 'components', 'js-cookie');
const COLOR = join(ROOT, 'components', 'color2k');
const SOURCES = {
  chatwoot: JSON.parse(readFileSync(join(CW, 'SOURCE.json'), 'utf8')),
  'js-cookie': JSON.parse(readFileSync(join(COOKIE, 'SOURCE.json'), 'utf8')),
  color2k: JSON.parse(readFileSync(join(COLOR, 'SOURCE.json'), 'utf8')),
};
const OUT = join(ROOT, 'controlplane', 'webchat_sdk');
const VITEST = join(ROOT, 'webui', 'scripts', 'chatwoot_vitest.mjs');
const ENTRY = join(JS, 'entrypoints', 'sdk.js');
const ALIASES = ['shared', 'widget'];          // the ones the SDK uses, of Chatwoot's vite.shared.ts aliases
// Chatwoot's tests for the SDK's files. widget/helpers/specs/urlParamsHelper.spec.js is here too.
const TESTS = [
  'sdk/specs/cookieHelpers.spec.js',
  'sdk/specs/settingsHelpers.spec.js',
  'shared/helpers/specs/colorHelper.spec.js',
  'shared/helpers/specs/CustomEventHelper.spec.js',
  'widget/helpers/specs/urlParamsHelper.spec.js',
];

const IMPORT_FROM = /(\bfrom\s*)(['"])([^'"]+)\2/g;
const IMPORT_BARE = /^(\s*import\s*)(['"])([^'"]+)\2/gm;

function pointImports(code, at) {
  return code.replace(IMPORT_FROM, (_, head, q, spec) => `${head}${q}${at(spec)}${q}`)
    .replace(IMPORT_BARE, (_, head, q, spec) => `${head}${q}${at(spec)}${q}`);
}

function header(path, source, what) {
  const tag = source.tag ? `${source.tag}, ` : '';
  return `// GENERATED from ${relative(ROOT, path)} (${source.repo.replace('https://github.com/', '')} ${tag}at ${source.commit.slice(0, 12)}, MIT)\n` +
    `// by webui/scripts/gen_chatwoot.mjs, which only ${what}.\n` +
    "// Don't edit this file: change the original or the script, and run it again.\n";
}

const rel = (from, to) => {
  const r = posix.relative(posix.dirname(from), to);
  return r.startsWith('.') ? r : `./${r}`;
};

/** The file an import of Chatwoot's names, as Vite finds it: x.js, or x/index.js. */
function chatwootFile(fromFile, spec) {
  const clean = spec.replace(/\?inline$/, '');
  const head = clean.split('/')[0];
  const base = clean.startsWith('.') ? join(dirname(fromFile), clean) : ALIASES.includes(head) ? join(JS, clean) : null;
  if (base === null) return null;
  for (const candidate of [base, `${base}.js`, join(base, 'index.js')]) {
    if (existsSync(candidate) && !candidate.endsWith('/') && /\.(js|css)$/.test(candidate)) return candidate;
  }
  throw new Error(`${relative(ROOT, fromFile)}: can't find ${spec}`);
}

const chatwootOut = (file) => `chatwoot/${relative(JS, file).split('\\').join('/').replace(/\.js$/, '.mjs').replace(/\.css$/, '.css.mjs')}`;

function colorNames() {
  const code = readFileSync(join(JS, 'shared', 'helpers', 'colorHelper.js'), 'utf8');
  const m = code.match(/import\s*\{([^}]+)\}\s*from\s*'color2k'/);
  if (!m) throw new Error("colorHelper.js doesn't import from color2k the way this script expects");
  const names = m[1].split(',').map((s) => s.trim()).filter(Boolean);
  const index = readFileSync(join(COLOR, 'src', 'index.ts'), 'utf8');
  return names.map((name) => {
    const line = index.match(new RegExp(`export \\{ default as ${name} \\} from '\\./([A-Za-z0-9]+)';`));
    if (!line) throw new Error(`color2k's index.ts doesn't export ${name}`);
    return [name, line[1]];
  });
}

function build() {
  const files = new Map();
  const color = colorNames();
  const at = (fromOut, spec, fromFile) => {
    if (spec === 'js-cookie') return rel(fromOut, 'vendor/js-cookie/api.mjs');
    if (spec === 'color2k') return rel(fromOut, 'vendor/color2k/used.mjs');
    const file = chatwootFile(fromFile, spec);
    if (!file) throw new Error(`${relative(ROOT, fromFile)}: an import this script doesn't know: ${spec}`);
    queue.push(file);
    return rel(fromOut, chatwootOut(file));
  };
  // Chatwoot: start from the SDK's entry and follow every import.
  const queue = [ENTRY];
  const seen = new Set();
  while (queue.length) {
    const file = queue.shift();
    if (seen.has(file)) continue;
    seen.add(file);
    const out = chatwootOut(file);
    if (file.endsWith('.css')) {
      files.set(out, header(file, SOURCES.chatwoot, "turns Vite's ?inline import into a module whose default is the CSS, unchanged") +
        `export default ${JSON.stringify(readFileSync(file, 'utf8'))};\n`);
      continue;
    }
    files.set(out, header(file, SOURCES.chatwoot, 'points the imports at the files here') +
      pointImports(readFileSync(file, 'utf8'), (spec) => at(out, spec, file)));
  }
  // js-cookie's src/ already imports with endings.
  for (const name of ['api', 'assign', 'converter']) {
    const file = join(COOKIE, 'src', `${name}.mjs`);
    files.set(`vendor/js-cookie/${name}.mjs`, header(file, SOURCES['js-cookie'], 'adds this header') + readFileSync(file, 'utf8'));
  }
  // color2k: the used functions and everything they import, types erased.
  const cq = color.map(([, file]) => join(COLOR, 'src', `${file}.ts`));
  const cseen = new Set();
  while (cq.length) {
    const file = cq.shift();
    if (cseen.has(file)) continue;
    cseen.add(file);
    const out = `vendor/color2k/${relative(join(COLOR, 'src'), file).replace(/\.ts$/, '.mjs')}`;
    const code = stripTypeScriptTypes(readFileSync(file, 'utf8'), { mode: 'strip' });
    files.set(out, header(file, SOURCES.color2k, 'erases the TypeScript types and adds the file endings to its imports') +
      pointImports(code, (spec) => {
        if (!spec.startsWith('./')) throw new Error(`${relative(ROOT, file)}: an import this script doesn't know: ${spec}`);
        const target = join(dirname(file), `${spec}.ts`);
        if (!existsSync(target)) throw new Error(`${relative(ROOT, file)}: can't find ${spec}`);
        cq.push(target);
        return `${spec}.mjs`;
      }));
  }
  // Copied as they are.
  files.set('chatwoot/widget/i18n/locale/en.json', readFileSync(join(JS, 'widget', 'i18n', 'locale', 'en.json')));
  files.set('audio/widget/ding.mp3', readFileSync(join(CW, 'public', 'audio', 'widget', 'ding.mp3')));
  files.set('vendor/color2k/used.mjs', header(join(COLOR, 'src', 'index.ts'), SOURCES.color2k,
    "keeps the lines of its index.ts that export what Chatwoot's colorHelper.js imports, with their file endings") +
    color.map(([name, file]) => `export { default as ${name} } from './${file}.mjs';\n`).join(''));
  const made = {
    sources: Object.fromEntries(Object.entries(SOURCES).map(([k, s]) => [k, { repo: s.repo, tag: s.tag, commit: s.commit }])),
    entry: chatwootOut(ENTRY),
    node: process.versions.node.split('.')[0],
    files: [...files.keys()].sort(),
  };
  const out = new Map([...files].map(([p, text]) => [join(OUT, p), text]));
  out.set(join(OUT, 'GENERATED.json'), JSON.stringify(made, null, 1) + '\n');
  return out;
}

function buildTests(dir) {
  const files = new Map();
  for (const test of TESTS) {
    const path = join(JS, test);
    const point = (spec) => {
      if (spec === 'js-cookie') return pathToFileURL(join(OUT, 'vendor/js-cookie/api.mjs')).href;
      if (spec === 'color2k') return pathToFileURL(join(OUT, 'vendor/color2k/used.mjs')).href;
      const file = chatwootFile(path, spec);
      if (!file) throw new Error(`${relative(ROOT, path)}: an import this script doesn't know: ${spec}`);
      return pathToFileURL(join(OUT, chatwootOut(file))).href;
    };
    const globals = `import { describe, it, test, expect, vi, beforeEach, afterEach, beforeAll, afterAll } from '${pathToFileURL(VITEST).href}';\n`;
    files.set(join(dir, test.split('/').pop().replace(/\.spec\.js$/, '.test.mjs')),   // the names node --test looks for
      header(path, SOURCES.chatwoot, "points the imports at the files here and imports vitest's globals from the stand-in") +
      globals + pointImports(readFileSync(path, 'utf8'), point));
  }
  return files;
}

const args = process.argv.slice(2);
const files = build();
if (args.includes('--check')) {
  // GENERATED.json records which Node wrote the files. A check run by another Node must not call them stale for that
  // alone, so that one field is left out of the comparison (every generated file is still compared byte for byte).
  const noNode = (text) => { try { const o = JSON.parse(text); delete o.node; return JSON.stringify(o); } catch (_) { return text; } };
  const same = (path, text) => (Buffer.isBuffer(text) ? readFileSync(path).equals(text)
    : path.endsWith('GENERATED.json') ? noNode(readFileSync(path, 'utf8')) === noNode(text) : readFileSync(path, 'utf8') === text);
  const stale = [...files].filter(([path, text]) => !existsSync(path) || !same(path, text));
  console.log(stale.length === 0 ? `up to date (${files.size} files)` : `out of date: ${stale.map(([p]) => relative(ROOT, p)).join(', ')}; run node webui/scripts/gen_chatwoot.mjs`);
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
