#!/usr/bin/env node
// Mirrors the upstream MIT book-to-skill Python package, SKILL.md, scripts, and
// validators/scanners unchanged into webui/api/book_to_skill/upstream/, and
// generates the frontend theme CSS (unscoped + canvas-scoped under .bts-app),
// UI metadata bundle (window.BookToSkillUI), and brand assets from
// components/book-to-skill/.
//
// Upstream: https://github.com/wearecyberrock/book-to-skill (virgiliojr94/book-to-skill, MIT)
//
//   node webui/scripts/gen_book_to_skill.mjs          write upstream mirror & vendor bundle
//   node webui/scripts/gen_book_to_skill.mjs --check  exit 1 if any generated file differs
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const COMP = join(ROOT, 'components', 'book-to-skill');
const UP_OUT = join(ROOT, 'webui', 'api', 'book_to_skill', 'upstream');
const UI_OUT = join(ROOT, 'webui', 'static', 'vendor', 'book-to-skill');
const ASSETS_OUT = join(UI_OUT, 'assets');

const SOURCE = JSON.parse(readFileSync(join(COMP, 'SOURCE.json'), 'utf8'));

function walkFiles(dir, base = dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir).sort()) {
    if (name === '__pycache__' || name === '.DS_Store') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walkFiles(p, base, out);
    else out.push(relative(base, p).split(sep).join('/'));
  }
  return out;
}

// 1. Upstream runtime Python mirror (byte-for-byte unchanged)
const upFiles = new Map();
for (const fixed of ['LICENSE.md', 'SKILL.md', 'pyproject.toml', 'scripts/extract.py',
  'tools/validate_skill.py', 'tools/scan_generated_skill.py', 'tools/discovery_tax.py']) {
  upFiles.set(fixed, readFileSync(join(COMP, fixed)));
}
for (const rel of walkFiles(join(COMP, 'book_to_skill'))) {
  if (rel.endsWith('.py')) {
    upFiles.set('book_to_skill/' + rel, readFileSync(join(COMP, 'book_to_skill', rel)));
  }
}
const manifestList = [...upFiles.keys()].sort();
upFiles.set(
  'GENERATED.json',
  Buffer.from(
    JSON.stringify(
      {
        source: { repo: SOURCE.repo, upstream: SOURCE.upstream, commit: SOURCE.commit, licence: SOURCE.licence },
        files: manifestList,
      },
      null,
      2
    ) + '\n',
    'utf8'
  )
);

// 2. Parse metadata from upstream files
const pyproject = readFileSync(join(COMP, 'pyproject.toml'), 'utf8');
const versionMatch = pyproject.match(/^version\s*=\s*"([^"]+)"/m);
const UPSTREAM_VERSION = versionMatch ? versionMatch[1] : '1.4.0';

const mkdocsText = readFileSync(join(COMP, 'mkdocs.yml'), 'utf8');
const primaryMatch = mkdocsText.match(/primary:\s*(.+)/);
const accentMatch = mkdocsText.match(/accent:\s*(.+)/);

const skillText = readFileSync(join(COMP, 'SKILL.md'), 'utf8');
const modes = [];
const modesBlock = skillText.split('## Modes of Operation')[1]?.split('\n---')[0] || '';
for (const m of modesBlock.matchAll(/###\s+\d+\.\s+([^\n]+)\n([\s\S]*?)(?=\n###\s+\d+\.|$)/g)) {
  const title = m[1].trim();
  const body = m[2];
  const trigger = (body.match(/\*\*Trigger:\*\*\s*([^\n]+)/) || [])[1] || '';
  const action = (body.match(/\*\*Action:\*\*\s*([^\n]+)/) || [])[1] || '';
  const output = (body.match(/\*\*Output:\*\*\s*([^\n]+)/) || [])[1] || '';
  const id = title.toLowerCase().includes('analyze')
    ? 'analyze'
    : title.toLowerCase().includes('prior analysis')
      ? 'from_analysis'
      : title.toLowerCase().includes('update')
        ? 'update'
        : 'full';
  modes.push({ id, title, trigger: trigger.trim(), action: action.trim(), output: output.trim() });
}

const validatePy = readFileSync(join(COMP, 'tools', 'validate_skill.py'), 'utf8');
const lenses = [];
for (const m of validatePy.matchAll(/^\s{4}"([a-z0-9_]+)":\s*\{\s*\n\s{8}"label":\s*"([^"]+)"/gm)) {
  lenses.push({ id: m[1], label: m[2] });
}

const uiData = {
  version: UPSTREAM_VERSION,
  source: {
    repo: SOURCE.repo,
    upstream: SOURCE.upstream,
    commit: SOURCE.commit,
    licence: SOURCE.licence,
  },
  theme: {
    materialPrimary: (primaryMatch ? primaryMatch[1] : 'deep purple').trim(),
    materialAccent: (accentMatch ? accentMatch[1] : 'deep purple').trim(),
    lightAccent: '#673ab7',
    lightAccentHover: '#5e35b1',
    darkAccent: '#9575cd',
    darkAccentHover: '#b388ff',
  },
  modes,
  lenses,
  bookTypes: [
    { id: 'text', label: 'Text-heavy prose', detail: 'Fast extraction for business, strategy, productivity, or narrative non-fiction.' },
    { id: 'technical', label: 'Technical (code/tables/math)', detail: 'Layout-aware mode for programming books, papers, diagrams, and architecture guides.' },
  ],
  supportedExtensions: ['.pdf', '.epub', '.docx', '.html', '.htm', '.xhtml', '.md', '.markdown', '.txt', '.rst', '.adoc', '.rtf', '.mobi', '.azw', '.azw3'],
  assets: {
    logo: 'vendor/book-to-skill/assets/logo.png',
    booklin: 'vendor/book-to-skill/assets/booklin.png',
    casting: 'vendor/book-to-skill/assets/booklin-casting.png',
    celebrating: 'vendor/book-to-skill/assets/booklin-celebrating.png',
    confused: 'vendor/book-to-skill/assets/booklin-confused.png',
  },
};

const jsContent =
  `// Generated by webui/scripts/gen_book_to_skill.mjs from components/book-to-skill/ (MIT).\n` +
  `// Do not edit directly; re-run node webui/scripts/gen_book_to_skill.mjs.\n` +
  `(function (root, factory) {\n` +
  `  const api = factory();\n` +
  `  if (typeof module === 'object' && module.exports) module.exports = api;\n` +
  `  if (root) root.BookToSkillUI = api;\n` +
  `})(typeof window !== 'undefined' ? window : globalThis, function () {\n` +
  `  return ${JSON.stringify(uiData, null, 2)};\n` +
  `});\n`;

// 3. Material Deep-Purple CSS (derived from mkdocs.yml theme palette: primary deep purple, default/slate schemes)
const BASE_VARS = `
  --bts-font: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  --bts-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  --bts-primary: #673ab7;
  --bts-primary-hover: #5e35b1;
  --bts-primary-soft: rgba(103, 58, 183, 0.12);
  --bts-accent: #7e57c2;
  --bts-ok: #16a34a;
  --bts-ok-bg: rgba(22, 163, 74, 0.14);
  --bts-warn: #d97706;
  --bts-warn-bg: rgba(217, 119, 6, 0.14);
  --bts-err: #dc2626;
  --bts-err-bg: rgba(220, 38, 38, 0.14);
  --bts-bg: #f8fafc;
  --bts-surface: #ffffff;
  --bts-surface-2: #f1f5f9;
  --bts-border: #e2e8f0;
  --bts-text: #0f172a;
  --bts-muted: #475569;
  --bts-shadow: 0 1px 3px rgba(15, 23, 42, 0.08);
`;

const DARK_VARS = `
  --bts-primary: #9575cd;
  --bts-primary-hover: #b388ff;
  --bts-primary-soft: rgba(149, 117, 205, 0.18);
  --bts-accent: #b388ff;
  --bts-ok: #4ade80;
  --bts-ok-bg: rgba(74, 222, 128, 0.14);
  --bts-warn: #fbbf24;
  --bts-warn-bg: rgba(251, 191, 36, 0.14);
  --bts-err: #f87171;
  --bts-err-bg: rgba(248, 113, 113, 0.14);
  --bts-bg: #131620;
  --bts-surface: #1b202e;
  --bts-surface-2: #242a3d;
  --bts-border: #313952;
  --bts-text: #f1f5f9;
  --bts-muted: #94a3b8;
  --bts-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
`;

const CORE_RULES = (scope) => {
  const S = scope ? `${scope} ` : '';
  const ROOT_SEL = scope || '.bts-app';
  return `
${ROOT_SEL} {
  font-family: var(--bts-font);
  color: var(--bts-text);
  background: var(--bts-bg);
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-size: 13px;
  line-height: 1.45;
  box-sizing: border-box;
}
${ROOT_SEL} *, ${ROOT_SEL} *::before, ${ROOT_SEL} *::after {
  box-sizing: border-box;
}
${S}.bts-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  background: var(--bts-surface);
  border-bottom: 1px solid var(--bts-border);
  flex-wrap: wrap;
}
${S}.bts-brand {
  display: flex;
  align-items: center;
  gap: 9px;
  font-weight: 700;
  font-size: 14px;
  color: var(--bts-text);
}
${S}.bts-brand img {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  object-fit: cover;
}
${S}.bts-tabs {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
${S}.bts-tab {
  appearance: none;
  border: 1px solid var(--bts-border);
  background: var(--bts-surface-2);
  color: var(--bts-muted);
  border-radius: 8px;
  padding: 5px 10px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s, color 0.15s, border-color 0.15s;
}
${S}.bts-tab:hover {
  color: var(--bts-text);
  border-color: var(--bts-primary);
}
${S}.bts-tab.is-active {
  background: var(--bts-primary);
  color: #ffffff;
  border-color: var(--bts-primary);
}
${S}.bts-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 1px solid var(--bts-border);
  background: var(--bts-surface);
  color: var(--bts-text);
  border-radius: 8px;
  padding: 6px 11px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  text-decoration: none;
  transition: background 0.15s, border-color 0.15s, opacity 0.15s;
}
${S}.bts-btn:hover:not(:disabled) {
  border-color: var(--bts-primary);
  background: var(--bts-primary-soft);
}
${S}.bts-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
${S}.bts-btn--primary {
  background: var(--bts-primary);
  color: #ffffff;
  border-color: var(--bts-primary);
}
${S}.bts-btn--primary:hover:not(:disabled) {
  background: var(--bts-primary-hover);
  border-color: var(--bts-primary-hover);
}
${S}.bts-btn--sm {
  padding: 4px 8px;
  font-size: 11.5px;
}
${S}.bts-body {
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
${S}.bts-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 12px;
}
${S}.bts-card {
  background: var(--bts-surface);
  border: 1px solid var(--bts-border);
  border-radius: 10px;
  padding: 12px 14px;
  box-shadow: var(--bts-shadow);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
${S}.bts-card h3, ${S}.bts-card h4 {
  margin: 0;
  font-size: 13.5px;
  font-weight: 700;
  color: var(--bts-text);
}
${S}.bts-kpis {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(115px, 1fr));
  gap: 8px;
}
${S}.bts-kpi {
  background: var(--bts-surface);
  border: 1px solid var(--bts-border);
  border-radius: 9px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
${S}.bts-kpi b {
  font-size: 16px;
  color: var(--bts-text);
}
${S}.bts-kpi span {
  font-size: 11px;
  color: var(--bts-muted);
}
${S}.bts-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
${S}.bts-field label {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--bts-muted);
}
${S}.bts-input, ${S}.bts-select, ${S}.bts-textarea {
  width: 100%;
  background: var(--bts-surface-2);
  color: var(--bts-text);
  border: 1px solid var(--bts-border);
  border-radius: 8px;
  padding: 7px 10px;
  font-family: inherit;
  font-size: 12.5px;
}
${S}.bts-textarea {
  font-family: var(--bts-mono);
  min-height: 110px;
  resize: vertical;
}
${S}.bts-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
${S}.bts-drop {
  border: 1.5px dashed var(--bts-primary);
  background: var(--bts-primary-soft);
  border-radius: 10px;
  padding: 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
${S}.bts-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  background: var(--bts-primary-soft);
  color: var(--bts-primary);
}
${S}.bts-tag--ok { background: var(--bts-ok-bg); color: var(--bts-ok); }
${S}.bts-tag--warn { background: var(--bts-warn-bg); color: var(--bts-warn); }
${S}.bts-tag--err { background: var(--bts-err-bg); color: var(--bts-err); }
${S}.bts-muted { color: var(--bts-muted); font-size: 12px; }
${S}.bts-err-box {
  background: var(--bts-err-bg);
  color: var(--bts-err);
  border: 1px solid var(--bts-err);
  border-radius: 8px;
  padding: 8px 10px;
  font-size: 12px;
}
${S}.bts-pre {
  background: var(--bts-surface-2);
  border: 1px solid var(--bts-border);
  border-radius: 8px;
  padding: 10px 12px;
  font-family: var(--bts-mono);
  font-size: 11.5px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 360px;
  overflow: auto;
  margin: 0;
}
${S}.bts-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
${S}.bts-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 10px;
  border: 1px solid var(--bts-border);
  background: var(--bts-surface-2);
  border-radius: 8px;
  flex-wrap: wrap;
}
${S}.bts-item.is-selected {
  border-color: var(--bts-primary);
  background: var(--bts-primary-soft);
}
${S}.bts-mascot {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 9px;
  background: var(--bts-primary-soft);
  border: 1px solid var(--bts-border);
}
${S}.bts-mascot img {
  width: 38px;
  height: 38px;
  border-radius: 8px;
  object-fit: contain;
}
`;
};

const cssUnscoped =
  `/* Generated by webui/scripts/gen_book_to_skill.mjs from components/book-to-skill/ (MIT). */\n` +
  `:root, [data-theme="light"] {\n${BASE_VARS}}\n` +
  `[data-theme="dark"], .dark {\n${DARK_VARS}}\n` +
  `html, body { margin: 0; padding: 0; background: var(--bts-bg); color: var(--bts-text); font-family: var(--bts-font); min-height: 100vh; }\n` +
  CORE_RULES('');

const cssScoped =
  `/* Generated by webui/scripts/gen_book_to_skill.mjs from components/book-to-skill/ (MIT). */\n` +
  `.bts-app {\n${BASE_VARS}}\n` +
  `[data-theme="dark"] .bts-app, .bts-app[data-theme="dark"], .dark .bts-app {\n${DARK_VARS}}\n` +
  CORE_RULES('.bts-app');

const uiFiles = new Map([
  ['book-to-skill.js', Buffer.from(jsContent, 'utf8')],
  ['book-to-skill.css', Buffer.from(cssUnscoped, 'utf8')],
  ['book-to-skill-scoped.css', Buffer.from(cssScoped, 'utf8')],
]);

for (const img of ['logo.png', 'booklin.png', 'booklin-casting.png', 'booklin-celebrating.png', 'booklin-confused.png']) {
  uiFiles.set('assets/' + img, readFileSync(join(COMP, 'docs', 'assets', img)));
}

function checkDir(outDir, expectedMap, label) {
  const have = walkFiles(outDir);
  const bad = [];
  for (const f of new Set([...have, ...expectedMap.keys()])) {
    if (!expectedMap.has(f)) bad.push(`${label} extra: ${f}`);
    else if (!existsSync(join(outDir, f))) bad.push(`${label} missing: ${f}`);
    else if (!readFileSync(join(outDir, f)).equals(expectedMap.get(f))) bad.push(`${label} differs: ${f}`);
  }
  return bad;
}

function writeDir(outDir, expectedMap) {
  rmSync(outDir, { recursive: true, force: true });
  for (const [f, data] of expectedMap) {
    mkdirSync(dirname(join(outDir, f)), { recursive: true });
    writeFileSync(join(outDir, f), data);
  }
}

if (process.argv.includes('--check')) {
  const bad = [
    ...checkDir(UP_OUT, upFiles, 'upstream'),
    ...checkDir(UI_OUT, uiFiles, 'vendor-ui'),
  ];
  if (bad.length) {
    console.error(bad.join('\n'));
    process.exit(1);
  }
  console.log(`up to date (${upFiles.size} upstream files, ${uiFiles.size} UI files)`);
} else {
  writeDir(UP_OUT, upFiles);
  writeDir(UI_OUT, uiFiles);
  console.log(
    `wrote ${upFiles.size} upstream files to ${relative(ROOT, UP_OUT)} and ${uiFiles.size} UI files to ${relative(ROOT, UI_OUT)}`
  );
}
