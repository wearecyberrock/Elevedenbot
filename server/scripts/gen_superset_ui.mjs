#!/usr/bin/env node
// Generates Apache Superset theme CSS tokens, scoped & unscoped stylesheets,
// color schemes, number/currency/time formatters, SQL Lab & Explore constants,
// and Apache-2.0 SVG branding assets directly from components/superset/.
//
// Original: https://github.com/apache/superset (Apache-2.0, Copyright 2016-2024 The Apache Software Foundation; NOTICE.md).
// Outputs:
//   webui/static/vendor/superset/superset.js          (window.SupersetUI / CommonJS)
//   webui/static/vendor/superset/superset.css         (unscoped CSS for /superset)
//   webui/static/vendor/superset/superset-scoped.css  (canvas-scoped CSS under .superset-app)
//   webui/static/vendor/superset/assets/*.svg         (Superset branding & fallback SVGs)
//
//   node webui/scripts/gen_superset_ui.mjs            write the files
//   node webui/scripts/gen_superset_ui.mjs --check    exit 1 if any generated file differs
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const HOME = join(ROOT, 'components', 'superset');
const SOURCE = JSON.parse(readFileSync(join(HOME, 'SOURCE.json'), 'utf8'));

const OUT_DIR = join(ROOT, 'webui', 'static', 'vendor', 'superset');
const OUT_JS = join(OUT_DIR, 'superset.js');
const OUT_CSS = join(OUT_DIR, 'superset.css');
const OUT_SCOPED_CSS = join(OUT_DIR, 'superset-scoped.css');
const OUT_ASSETS = join(OUT_DIR, 'assets');

const ASSETS = [
  ['superset-frontend/src/assets/branding/superset-logo-horiz.svg', 'superset-logo-horiz.svg'],
  ['superset-frontend/src/assets/branding/superset-logo-horiz-apache.svg', 'superset-logo-horiz-apache.svg'],
  ['superset-frontend/src/assets/branding/superset-logo-horiz-apache-dark.svg', 'superset-logo-horiz-apache-dark.svg'],
  ['superset-frontend/src/assets/branding/superset-logo-stacked.svg', 'superset-logo-stacked.svg'],
  ['superset-frontend/src/assets/images/chart-card-fallback.svg', 'chart-card-fallback.svg'],
  ['superset-frontend/src/assets/images/dashboard-card-fallback.svg', 'dashboard-card-fallback.svg'],
];

function readHome(rel) {
  return readFileSync(join(HOME, rel), 'utf8');
}

function camelToKebab(str) {
  return str.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2').toLowerCase();
}

function parseSnapshotTokens() {
  const snap = readHome('superset-frontend/packages/superset-core/src/theme/__snapshots__/Theme.test.tsx.snap');
  function extractBlock(exportName) {
    const marker = 'exports[`' + exportName + '`] = `';
    const idx = snap.indexOf(marker);
    if (idx < 0) throw new Error('Snapshot export not found: ' + exportName);
    const start = idx + marker.length;
    const end = snap.indexOf('`;', start);
    if (end < 0) throw new Error('Snapshot end not found: ' + exportName);
    const rawJson = snap.slice(start, end).trim()
      .replace(/"((?:[^"\\]|\\.|[\r\n])*)"/g, (m, inner) => {
        if (!inner.includes('\n')) return m;
        return JSON.stringify(inner.replace(/\s*\n\s*/g, ' ').trim());
      });
    return vm.runInNewContext('(' + rawJson + ')');
  }
  return {
    dark: extractBlock('computed dark-mode token values match snapshot 1'),
    light: extractBlock('computed light-mode token values match snapshot 1'),
  };
}

function formatCssTokenValue(key, val) {
  if (typeof val === 'number') {
    if (
      key.startsWith('borderRadius') ||
      key.startsWith('fontSize') ||
      key.startsWith('fontHeight') ||
      key.startsWith('controlHeight') ||
      key.startsWith('controlPadding') ||
      key.startsWith('controlOutlineWidth') ||
      key.startsWith('margin') ||
      key.startsWith('padding') ||
      key.startsWith('size') ||
      key.startsWith('lineWidth')
    ) {
      return val + 'px';
    }
    return String(val);
  }
  if (typeof val === 'string') {
    return val.replace(/\s*\n\s*/g, ' ').trim();
  }
  return String(val);
}

function tokenDecls(tokens) {
  const skip = new Set(['motion', 'wireframe']);
  return Object.keys(tokens)
    .sort()
    .filter((k) => !skip.has(k) && typeof tokens[k] !== 'boolean' && !k.startsWith('screen'))
    .map((k) => `  --sp-${camelToKebab(k)}: ${formatCssTokenValue(k, tokens[k])};`)
    .join('\n');
}

function evalColorSchemeFile(rel) {
  const src = readHome(rel)
    .replace(/^import\s+[\s\S]*?;\s*$/gm, '')
    .replace(/export\s+default\s+schemes\s*;?/g, '')
    .replace(/\bnew\s+CategoricalScheme\(([^)]+)\)/g, '$1')
    .replace(/\bnew\s+SequentialScheme\(([^)]+)\)/g, '$1')
    .replace(/\bColorSchemeGroup\.([A-Za-z0-9_]+)/g, (_, g) => JSON.stringify(g.toLowerCase()));
  const box = {};
  vm.runInNewContext(src + '\n__out = schemes;', box);
  return box.__out || [];
}

function loadAllColorSchemes() {
  const catDir = join(HOME, 'superset-frontend/packages/superset-ui-core/src/color/colorSchemes/categorical');
  const seqDir = join(HOME, 'superset-frontend/packages/superset-ui-core/src/color/colorSchemes/sequential');
  const categorical = [];
  for (const f of readdirSync(catDir).sort()) {
    if (!f.endsWith('.ts') || f === 'index.ts') continue;
    categorical.push(...evalColorSchemeFile('superset-frontend/packages/superset-ui-core/src/color/colorSchemes/categorical/' + f));
  }
  // Put Featured Superset Colors first
  categorical.sort((a, b) => {
    if (a.id === 'supersetColors') return -1;
    if (b.id === 'supersetColors') return 1;
    return String(a.label || a.id).localeCompare(String(b.label || b.id));
  });
  const sequential = [];
  for (const f of readdirSync(seqDir).sort()) {
    if (!f.endsWith('.ts') || f === 'index.ts') continue;
    sequential.push(...evalColorSchemeFile('superset-frontend/packages/superset-ui-core/src/color/colorSchemes/sequential/' + f));
  }
  return { categorical, sequential };
}

function extractConstObject(src, name) {
  const m = src.match(new RegExp(`export\\s+const\\s+${name}(?::[^=]+)?\\s*=\\s*(\\{[\\s\\S]*?\\n\\});`));
  if (!m) return {};
  const cleaned = m[1].replace(/\bt\((['"][^'"]+['"])\)/g, '$1');
  return vm.runInNewContext('(' + cleaned + ')');
}

function loadSupersetConstants() {
  const sqlLabConst = readHome('superset-frontend/src/SqlLab/constants.ts');
  const sqlKwSrc = readHome('superset-frontend/src/SqlLab/utils/sqlKeywords.ts');
  const exploreSrc = readHome('superset-frontend/src/explore/constants.ts');
  const dashConst = readHome('superset-frontend/src/dashboard/constants.ts');
  const numFmtSrc = readHome('superset-frontend/packages/superset-ui-core/src/number-format/NumberFormats.ts');

  const sqlKeywordsBox = { SQL_KEYWORD_AUTOCOMPLETE_SCORE: 100 };
  vm.runInNewContext(
    sqlKwSrc
      .replace(/^import\s+[\s\S]*?;\s*$/gm, '')
      .replace(/export\s+default\s+sqlKeywords\s*;?/g, '') + '\n__kw = allKeywords;',
    sqlKeywordsBox,
  );

  // Extract NumberFormats constants
  const numBox = {};
  const numCleaned = numFmtSrc
    .replace(/export\s+default\s+NumberFormats\s*;?/g, '')
    .replace(/^import\s+[\s\S]*?;\s*$/gm, '')
    .replace(/^const\s+/gm, 'var ')
    .replace(/export\s+\{[\s\S]*?\};?/g, '');
  vm.runInNewContext(numCleaned + '\n__nf = typeof NumberFormats !== "undefined" ? NumberFormats : {};', numBox);

  // Also grab direct const strings from NumberFormats.ts
  const directNf = {};
  for (const m of numFmtSrc.matchAll(/^const\s+([A-Z0-9_]+)\s*=\s*(['"][^'"]+['"]|[A-Z0-9_]+)\s*;/gm)) {
    const val = m[2];
    if (val.startsWith("'") || val.startsWith('"')) directNf[m[1]] = val.slice(1, -1);
    else if (directNf[val]) directNf[m[1]] = directNf[val];
  }

  // Extract Explore enum + aggregates
  const aggregates = extractConstObject(exploreSrc, 'AGGREGATES');
  const aggregatesLabels = extractConstObject(exploreSrc, 'AGGREGATES_LABELS');
  const operators = {};
  const opEnum = exploreSrc.match(/export\s+enum\s+Operators\s*\{([\s\S]*?)\}/);
  if (opEnum) {
    for (const m of opEnum[1].matchAll(/(\w+)\s*=\s*['"]([^'"]+)['"]/g)) {
      operators[m[1]] = m[2];
    }
  }
  const opMeta = {};
  const opMetaBlock = exploreSrc.match(/OPERATOR_ENUM_TO_OPERATOR_TYPE[\s\S]*?=\s*\{([\s\S]*?\n\});/);
  if (opMetaBlock) {
    for (const m of opMetaBlock[1].matchAll(/\[Operators\.(\w+)\]:\s*\{\s*display:\s*t\((['"][^'"]+['"])\),\s*operation:\s*(['"][^'"]+['"])\s*\}/g)) {
      const code = operators[m[1]] || m[1];
      opMeta[code] = { display: m[2].slice(1, -1), operation: m[3].slice(1, -1) };
    }
  }

  const stateTypeMap = extractConstObject(sqlLabConst, 'STATE_TYPE_MAP');
  const previewMatch = sqlLabConst.match(/export\s+const\s+PREVIEW_QUERY_LIMIT\s*=\s*(\d+)/);
  const headerMatch = dashConst.match(/export\s+const\s+MAIN_HEADER_HEIGHT\s*=\s*(\d+)/);
  const filterWMatch = dashConst.match(/export\s+const\s+OPEN_FILTER_BAR_WIDTH\s*=\s*(\d+)/);

  return {
    sqlKeywords: sqlKeywordsBox.__kw || [],
    sqlStateMap: stateTypeMap,
    previewLimit: previewMatch ? Number(previewMatch[1]) : 100,
    mainHeaderHeight: headerMatch ? Number(headerMatch[1]) : 53,
    openFilterBarWidth: filterWMatch ? Number(filterWMatch[1]) : 260,
    numberFormats: { ...directNf, ...(numBox.__nf || {}) },
    aggregates,
    aggregatesLabels,
    operators,
    operatorMeta: opMeta,
  };
}

function buildCss(tokens, constants, scoped) {
  const lightDecls = tokenDecls(tokens.light);
  const darkDecls = tokenDecls(tokens.dark);

  const rootSel = scoped ? '.superset-app' : ':root, [data-theme="light"], .superset-app[data-theme="light"]';
  const darkSel = scoped ? '.superset-app[data-theme="dark"]' : '[data-theme="dark"], html.dark, .superset-app[data-theme="dark"]';
  const p = scoped ? '.superset-app ' : '';
  const bodyRule = scoped
    ? `.superset-app {\n  display: flex;\n  flex-direction: column;\n  background-color: var(--sp-color-bg-layout);\n  color: var(--sp-color-text);\n  font-family: var(--sp-font-family);\n  font-size: var(--sp-font-size);\n  line-height: var(--sp-line-height);\n  border-radius: var(--sp-border-radius-lg);\n  overflow: hidden;\n  -webkit-font-smoothing: antialiased;\n}`
    : `html, body {\n  min-height: 100vh;\n  margin: 0;\n  display: flex;\n  flex-direction: column;\n  background-color: var(--sp-color-bg-layout);\n  color: var(--sp-color-text);\n  font-family: var(--sp-font-family);\n  font-size: var(--sp-font-size);\n  line-height: var(--sp-line-height);\n  -webkit-font-smoothing: antialiased;\n}\n#root { flex: 1 1 auto; display: flex; flex-direction: column; min-height: 100vh; }`;

  return `/* GENERATED FROM components/superset/ (Apache-2.0) via webui/scripts/gen_superset_ui.mjs */
/* Apache Superset commit ${SOURCE.commit} — Copyright 2016-2024 The Apache Software Foundation */

${rootSel} {
${lightDecls}
  --sp-header-height: ${constants.mainHeaderHeight}px;
  --sp-filter-bar-width: ${constants.openFilterBarWidth}px;
}

${darkSel} {
${darkDecls}
}

${bodyRule}

${p}* { box-sizing: border-box; }
${p}a { color: var(--sp-color-link); text-decoration: none; }
${p}a:hover { color: var(--sp-color-link-hover); }

${p}.superset-shell {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  background: var(--sp-color-bg-layout);
  color: var(--sp-color-text);
}

${p}.superset-header {
  height: var(--sp-header-height);
  min-height: var(--sp-header-height);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-margin-sm);
  padding: 0 var(--sp-padding);
  background: var(--sp-color-bg-container);
  border-bottom: 1px solid var(--sp-color-border-secondary);
  box-shadow: var(--sp-box-shadow-tertiary);
}

${p}.superset-brand {
  display: inline-flex;
  align-items: center;
  gap: var(--sp-margin-xs);
  font-weight: var(--sp-font-weight-strong);
  font-size: var(--sp-font-size-lg);
  color: var(--sp-color-text-heading);
  white-space: nowrap;
}

${p}.superset-brand svg {
  height: 24px;
  width: auto;
  display: block;
}

${p}.superset-nav-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}

${p}.superset-tab-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: var(--sp-control-height);
  padding: 0 var(--sp-control-padding-horizontal);
  border-radius: var(--sp-border-radius);
  border: 1px solid transparent;
  background: transparent;
  color: var(--sp-color-text-secondary);
  font-family: inherit;
  font-size: var(--sp-font-size);
  font-weight: 500;
  cursor: pointer;
  transition: background var(--sp-motion-duration-fast), color var(--sp-motion-duration-fast), border-color var(--sp-motion-duration-fast);
}

${p}.superset-tab-btn:hover {
  background: var(--sp-color-bg-text-hover);
  color: var(--sp-color-text);
}

${p}.superset-tab-btn[aria-selected="true"],
${p}.superset-tab-btn.is-active {
  background: var(--sp-color-primary-bg);
  color: var(--sp-color-primary-text);
  border-color: var(--sp-color-primary-border);
  font-weight: var(--sp-font-weight-strong);
}

${p}.superset-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: var(--sp-control-height);
  padding: 0 var(--sp-control-padding-horizontal);
  border-radius: var(--sp-border-radius);
  border: 1px solid var(--sp-color-border);
  background: var(--sp-color-bg-container);
  color: var(--sp-color-text);
  font-family: inherit;
  font-size: var(--sp-font-size-sm);
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: all var(--sp-motion-duration-fast) var(--sp-motion-ease-out);
}

${p}.superset-btn:hover:not(:disabled) {
  border-color: var(--sp-color-primary-hover);
  color: var(--sp-color-primary-hover);
}

${p}.superset-btn:focus-visible,
${p}.superset-tab-btn:focus-visible {
  box-shadow: 0 0 0 2px var(--sp-color-primary-text);
  outline: none;
}

${p}.superset-btn--primary {
  background: var(--sp-color-primary);
  border-color: var(--sp-color-primary);
  color: var(--sp-color-text-light-solid);
  font-weight: var(--sp-font-weight-strong);
}

${p}.superset-btn--primary:hover:not(:disabled) {
  background: var(--sp-color-primary-hover);
  border-color: var(--sp-color-primary-hover);
  color: var(--sp-color-text-light-solid);
}

${p}.superset-btn--secondary {
  background: var(--sp-color-primary-bg);
  border-color: transparent;
  color: var(--sp-color-primary-text);
}

${p}.superset-btn--secondary:hover:not(:disabled) {
  background: var(--sp-color-primary-bg-hover);
  color: var(--sp-color-primary-text-hover);
}

${p}.superset-btn--sm {
  height: var(--sp-control-height-sm);
  padding: 0 var(--sp-control-padding-horizontal-sm);
}

${p}.superset-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

${p}.superset-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 8px;
  margin-inline-end: var(--sp-margin-xs);
  border-radius: var(--sp-border-radius-sm);
  border: 1px solid var(--sp-color-border);
  background: var(--sp-color-fill-tertiary);
  color: var(--sp-color-text-secondary);
  font-size: var(--sp-font-size-sm);
  font-weight: 500;
  line-height: 1.5;
}

${p}.superset-tag--primary {
  background: var(--sp-color-primary-bg);
  border-color: var(--sp-color-primary-border);
  color: var(--sp-color-primary-text);
}

${p}.superset-tag--success {
  background: var(--sp-color-success-bg);
  border-color: var(--sp-color-success-border);
  color: var(--sp-color-success-text);
}

${p}.superset-tag--warning {
  background: var(--sp-color-warning-bg);
  border-color: var(--sp-color-warning-border);
  color: var(--sp-color-warning-text);
}

${p}.superset-tag--error {
  background: var(--sp-color-error-bg);
  border-color: var(--sp-color-error-border);
  color: var(--sp-color-error-text);
}

${p}.superset-tag--info {
  background: var(--sp-color-info-bg);
  border-color: var(--sp-color-info-border);
  color: var(--sp-color-info-text);
}

${p}.superset-input,
${p}.superset-select,
${p}.superset-textarea {
  height: var(--sp-control-height);
  padding: 4px 10px;
  border-radius: var(--sp-border-radius);
  border: 1px solid var(--sp-color-border);
  background: var(--sp-color-bg-container);
  color: var(--sp-color-text);
  font-family: inherit;
  font-size: var(--sp-font-size-sm);
  outline: none;
  transition: border-color var(--sp-motion-duration-fast), box-shadow var(--sp-motion-duration-fast);
}

${p}.superset-textarea {
  height: auto;
  font-family: var(--sp-font-family-code);
  line-height: 1.5;
  resize: vertical;
}

${p}.superset-input:focus,
${p}.superset-select:focus,
${p}.superset-textarea:focus {
  border-color: var(--sp-color-primary);
  box-shadow: 0 0 0 2px var(--sp-color-control-outline);
}

${p}.superset-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--sp-margin-xs);
  padding: var(--sp-padding-sm) var(--sp-padding);
  background: var(--sp-color-bg-container);
  border-bottom: 1px solid var(--sp-color-border-secondary);
}

${p}.superset-main {
  display: flex;
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
}

${p}.superset-filter-bar {
  width: var(--sp-filter-bar-width);
  min-width: 220px;
  flex-shrink: 0;
  background: var(--sp-color-bg-container);
  border-right: 1px solid var(--sp-color-border-secondary);
  padding: var(--sp-padding);
  display: flex;
  flex-direction: column;
  gap: var(--sp-margin-sm);
  overflow-y: auto;
}

${p}.superset-workspace {
  flex: 1 1 auto;
  min-width: 0;
  padding: var(--sp-padding);
  display: flex;
  flex-direction: column;
  gap: var(--sp-margin);
  overflow-y: auto;
}

${p}.superset-dashboard-grid {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: var(--sp-margin);
}

${p}.chart-card {
  grid-column: span 6;
  background: var(--sp-color-bg-container);
  border: 1px solid var(--sp-color-border-secondary);
  border-radius: var(--sp-border-radius-lg);
  box-shadow: var(--sp-box-shadow-tertiary);
  display: flex;
  flex-direction: column;
  min-height: 240px;
  overflow: hidden;
  transition: border-color var(--sp-motion-duration-fast), box-shadow var(--sp-motion-duration-fast);
}

${p}.chart-card--wide { grid-column: span 12; }
${p}.chart-card--kpi { grid-column: span 3; min-height: 150px; }

${p}.chart-card:hover {
  border-color: var(--sp-color-primary-border);
  box-shadow: var(--sp-box-shadow-secondary);
}

${p}.chart-card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: var(--sp-padding-sm) var(--sp-padding);
  border-bottom: 1px solid var(--sp-color-border-secondary);
}

${p}.chart-card-title {
  margin: 0;
  font-size: var(--sp-font-size);
  font-weight: var(--sp-font-weight-strong);
  color: var(--sp-color-text-heading);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

${p}.chart-card-sub {
  font-size: var(--sp-font-size-sm);
  color: var(--sp-color-text-tertiary);
}

${p}.chart-card-body {
  flex: 1 1 auto;
  padding: var(--sp-padding);
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-height: 0;
}

${p}.superset-kpi-value {
  font-size: 32px;
  line-height: 1.15;
  font-weight: 700;
  color: var(--sp-color-text-heading);
  font-variant-numeric: tabular-nums;
}

${p}.superset-kpi-sub {
  margin-top: 6px;
  font-size: var(--sp-font-size-sm);
  color: var(--sp-color-text-secondary);
}

${p}.superset-sqllab {
  display: grid;
  grid-template-columns: 240px minmax(0, 1fr);
  gap: var(--sp-margin);
  flex: 1 1 auto;
  min-height: 360px;
}

${p}.superset-panel {
  background: var(--sp-color-bg-container);
  border: 1px solid var(--sp-color-border-secondary);
  border-radius: var(--sp-border-radius-lg);
  padding: var(--sp-padding);
  display: flex;
  flex-direction: column;
  gap: var(--sp-margin-sm);
  min-width: 0;
}

${p}.superset-schema-item {
  width: 100%;
  text-align: left;
  padding: 6px 8px;
  border-radius: var(--sp-border-radius-sm);
  border: 1px solid transparent;
  background: transparent;
  color: var(--sp-color-text);
  font-size: var(--sp-font-size-sm);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

${p}.superset-schema-item:hover {
  background: var(--sp-color-fill-tertiary);
}

${p}.superset-schema-item.is-active {
  background: var(--sp-color-primary-bg);
  color: var(--sp-color-primary-text);
  border-color: var(--sp-color-primary-border);
  font-weight: 600;
}

${p}.superset-table-wrap {
  width: 100%;
  overflow: auto;
  border: 1px solid var(--sp-color-border-secondary);
  border-radius: var(--sp-border-radius);
}

${p}.superset-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--sp-font-size-sm);
}

${p}.superset-table th {
  position: sticky;
  top: 0;
  text-align: left;
  padding: 8px 10px;
  background: var(--sp-color-fill-alter);
  border-bottom: 1px solid var(--sp-color-border-secondary);
  font-weight: var(--sp-font-weight-strong);
  color: var(--sp-color-text-secondary);
  white-space: nowrap;
}

${p}.superset-table td {
  padding: 7px 10px;
  border-bottom: 1px solid var(--sp-color-border-secondary);
  color: var(--sp-color-text);
  font-variant-numeric: tabular-nums;
  max-width: 280px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

${p}.superset-table tr:hover td {
  background: var(--sp-color-control-item-bg-hover);
}

${p}.superset-ai-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  background: var(--sp-color-primary-bg);
  border: 1px solid var(--sp-color-primary-border);
  border-radius: var(--sp-border-radius-lg);
}

${p}.superset-chart-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 8px;
  font-size: 11px;
  color: var(--sp-color-text-secondary);
}

${p}.superset-legend-dot {
  display: inline-block;
  width: 9px;
  height: 9px;
  border-radius: 2px;
  margin-right: 5px;
}

${p}.superset-muted {
  color: var(--sp-color-text-tertiary);
  font-size: var(--sp-font-size-sm);
}

${p}.superset-error {
  padding: 8px 12px;
  border-radius: var(--sp-border-radius);
  background: var(--sp-color-error-bg);
  border: 1px solid var(--sp-color-error-border);
  color: var(--sp-color-error-text);
  font-size: var(--sp-font-size-sm);
}

@media (max-width: 960px) {
  ${p}.chart-card, ${p}.chart-card--kpi { grid-column: span 12; }
  ${p}.superset-sqllab { grid-template-columns: 1fr; }
  ${p}.superset-main { flex-direction: column; }
  ${p}.superset-filter-bar { width: 100%; border-right: 0; border-bottom: 1px solid var(--sp-color-border-secondary); }
}
`;
}

function buildJs(tokens, schemes, constants) {
  const logoHoriz = readHome('superset-frontend/src/assets/branding/superset-logo-horiz.svg').trim();
  const logoDark = readHome('superset-frontend/src/assets/branding/superset-logo-horiz-apache-dark.svg').trim();
  const logoStacked = readHome('superset-frontend/src/assets/branding/superset-logo-stacked.svg').trim();
  const chartFallback = readHome('superset-frontend/src/assets/images/chart-card-fallback.svg').trim();
  const dashFallback = readHome('superset-frontend/src/assets/images/dashboard-card-fallback.svg').trim();

  return `// GENERATED FROM components/superset/ (Apache-2.0) via webui/scripts/gen_superset_ui.mjs
// Apache Superset commit ${SOURCE.commit} — Copyright 2016-2024 The Apache Software Foundation
(function (root) {
  'use strict';

  var THEME_TOKENS = ${JSON.stringify({ light: tokens.light, dark: tokens.dark })};
  var CATEGORICAL_SCHEMES = ${JSON.stringify(schemes.categorical)};
  var SEQUENTIAL_SCHEMES = ${JSON.stringify(schemes.sequential)};
  var NUMBER_FORMATS = ${JSON.stringify(constants.numberFormats)};
  var AGGREGATES = ${JSON.stringify(constants.aggregates)};
  var AGGREGATES_LABELS = ${JSON.stringify(constants.aggregatesLabels)};
  var OPERATORS = ${JSON.stringify(constants.operators)};
  var OPERATOR_META = ${JSON.stringify(constants.operatorMeta)};
  var SQL_KEYWORDS = ${JSON.stringify(constants.sqlKeywords)};
  var SQL_STATE_MAP = ${JSON.stringify(constants.sqlStateMap)};
  var PREVIEW_QUERY_LIMIT = ${JSON.stringify(constants.previewLimit)};

  var LOGO_SVG = ${JSON.stringify(logoHoriz)};
  var LOGO_DARK_SVG = ${JSON.stringify(logoDark)};
  var LOGO_STACKED_SVG = ${JSON.stringify(logoStacked)};
  var CHART_FALLBACK_SVG = ${JSON.stringify(chartFallback)};
  var DASHBOARD_FALLBACK_SVG = ${JSON.stringify(dashFallback)};

  function getCategoricalScheme(id) {
    var want = id || 'supersetColors';
    for (var i = 0; i < CATEGORICAL_SCHEMES.length; i++) {
      if (CATEGORICAL_SCHEMES[i].id === want) return CATEGORICAL_SCHEMES[i];
    }
    return CATEGORICAL_SCHEMES[0];
  }

  function getSequentialScheme(id) {
    var want = id || 'superset_seq_1';
    for (var i = 0; i < SEQUENTIAL_SCHEMES.length; i++) {
      if (SEQUENTIAL_SCHEMES[i].id === want) return SEQUENTIAL_SCHEMES[i];
    }
    return SEQUENTIAL_SCHEMES[0];
  }

  function colorForIndex(idx, schemeId) {
    var s = getCategoricalScheme(schemeId);
    var arr = (s && s.colors && s.colors.length) ? s.colors : ['#1FA8C9', '#454E7C', '#5AC189', '#FF7F44'];
    return arr[Math.abs(Number(idx) || 0) % arr.length];
  }

  function formatNumber(val, fmt) {
    if (val === null || val === undefined || val === '') return '—';
    var n = Number(val);
    if (!Number.isFinite(n)) return String(val);
    var f = fmt || 'SMART_NUMBER';
    if (f === '$,.2f' || f === 'DOLLAR') {
      return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
    }
    if (f === '$,d' || f === 'DOLLAR_ROUND') {
      return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);
    }
    if (f === ',.0%' || f === 'PERCENT') return (n * 100).toFixed(0) + '%';
    if (f === ',.1%' || f === 'PERCENT_1_POINT') return (n * 100).toFixed(1) + '%';
    if (f === ',.2%' || f === 'PERCENT_2_POINT') return (n * 100).toFixed(2) + '%';
    if (f === ',d' || f === 'INTEGER') return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(n);
    if (f === ',.1f') return new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n);
    if (f === ',.2f') return new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
    if (f === '.2s' || f === '.1s' || f === '.3s' || f === 'SI_2_DIGIT') {
      var abs = Math.abs(n);
      var digits = f === '.1s' ? 1 : f === '.3s' ? 3 : 2;
      if (abs >= 1e9) return (n / 1e9).toPrecision(digits) + 'B';
      if (abs >= 1e6) return (n / 1e6).toPrecision(digits) + 'M';
      if (abs >= 1e3) return (n / 1e3).toPrecision(digits) + 'k';
      return String(n);
    }
    // SMART_NUMBER (Apache Superset style adaptive formatting)
    var a = Math.abs(n);
    if (a === 0) return '0';
    if (a >= 1e6) return (n / 1e6).toFixed(2).replace(/\\.00$/, '') + 'M';
    if (a >= 1e4) return (n / 1e3).toFixed(1).replace(/\\.0$/, '') + 'k';
    if (Number.isInteger(n)) return new Intl.NumberFormat('en-US').format(n);
    if (a >= 1) return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(n);
    return new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 }).format(n);
  }

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Interactive crisp SVG chart renderer powered by Superset color schemes & number formatters
  function renderChartSvg(spec, rows) {
    var data = Array.isArray(rows) ? rows : [];
    var viz = (spec && spec.viz_type) || 'echarts_timeseries_bar';
    var dim = (spec && spec.dimension) || (data[0] ? Object.keys(data[0])[0] : 'label');
    var metric = (spec && spec.metric_alias) || (data[0] ? Object.keys(data[0])[1] || Object.keys(data[0])[0] : 'value');
    var fmt = (spec && spec.number_format) || 'SMART_NUMBER';
    var schemeId = (spec && spec.color_scheme) || 'supersetColors';

    if (viz === 'big_number') {
      var val = 0;
      if (data.length) {
        var row0 = data[0];
        var vKey = row0[metric] !== undefined ? metric : Object.keys(row0)[Object.keys(row0).length - 1];
        val = Number(row0[vKey]);
      }
      return '<div class="superset-kpi-value" style="color:' + escHtml(colorForIndex(0, schemeId)) + '">' +
        escHtml(formatNumber(val, fmt)) + '</div>' +
        '<div class="superset-kpi-sub">' + escHtml((spec && spec.subtitle) || metric) + '</div>';
    }

    if (!data.length) {
      return '<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:12px">' +
        '<div style="max-width:110px;opacity:0.75">' + CHART_FALLBACK_SVG + '</div>' +
        '<div class="superset-muted">No rows matched current dataset / filter</div></div>';
    }

    if (viz === 'table' || viz === 'pivot_table_v2') {
      var cols = Object.keys(data[0]);
      var head = cols.map(function (c) { return '<th>' + escHtml(c) + '</th>'; }).join('');
      var body = data.slice(0, 25).map(function (r) {
        return '<tr>' + cols.map(function (c) {
          var v = r[c];
          var txt = (typeof v === 'number' && c !== dim) ? formatNumber(v, fmt) : String(v == null ? '' : v);
          return '<td>' + escHtml(txt) + '</td>';
        }).join('') + '</tr>';
      }).join('');
      return '<div class="superset-table-wrap" style="max-height:220px"><table class="superset-table"><thead><tr>' +
        head + '</tr></thead><tbody>' + body + '</tbody></table></div>';
    }

    if (viz === 'pie') {
      var total = 0;
      var slices = data.slice(0, 10).map(function (r, idx) {
        var v = Math.max(0, Number(r[metric]) || 0);
        total += v;
        return { label: String(r[dim] == null ? ('Item ' + (idx + 1)) : r[dim]), value: v, color: colorForIndex(idx, schemeId) };
      });
      if (total <= 0) total = 1;
      var cx = 90, cy = 82, rad = 64, ir = 34;
      var angle = -Math.PI / 2;
      var paths = slices.map(function (sl) {
        var sweep = (sl.value / total) * Math.PI * 2;
        if (sweep >= Math.PI * 2 - 0.001) sweep = Math.PI * 2 - 0.001;
        var x1 = cx + rad * Math.cos(angle), y1 = cy + rad * Math.sin(angle);
        var x2 = cx + rad * Math.cos(angle + sweep), y2 = cy + rad * Math.sin(angle + sweep);
        var ix1 = cx + ir * Math.cos(angle + sweep), iy1 = cy + ir * Math.sin(angle + sweep);
        var ix2 = cx + ir * Math.cos(angle), iy2 = cy + ir * Math.sin(angle);
        var large = sweep > Math.PI ? 1 : 0;
        var d = 'M ' + x1.toFixed(1) + ' ' + y1.toFixed(1) +
          ' A ' + rad + ' ' + rad + ' 0 ' + large + ' 1 ' + x2.toFixed(1) + ' ' + y2.toFixed(1) +
          ' L ' + ix1.toFixed(1) + ' ' + iy1.toFixed(1) +
          ' A ' + ir + ' ' + ir + ' 0 ' + large + ' 0 ' + ix2.toFixed(1) + ' ' + iy2.toFixed(1) + ' Z';
        angle += sweep;
        return '<path d="' + d + '" fill="' + escHtml(sl.color) + '"><title>' + escHtml(sl.label + ': ' + formatNumber(sl.value, fmt)) + '</title></path>';
      }).join('');
      var legend = slices.map(function (sl) {
        return '<span title="' + escHtml(formatNumber(sl.value, fmt)) + '"><span class="superset-legend-dot" style="background:' + escHtml(sl.color) + '"></span>' + escHtml(sl.label) + ' (' + escHtml(formatNumber(sl.value, fmt)) + ')</span>';
      }).join('');
      return '<div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">' +
        '<svg viewBox="0 0 180 164" width="180" height="164" style="flex-shrink:0">' + paths +
        '<text x="90" y="86" text-anchor="middle" fill="currentColor" font-size="12" font-weight="600">' + escHtml(formatNumber(total, fmt)) + '</text></svg>' +
        '<div class="superset-chart-legend" style="flex-direction:column;gap:5px;margin-top:0">' + legend + '</div></div>';
    }

    // Bar / Timeseries Line / Area / Funnel
    var items = data.slice(0, 14).map(function (r, idx) {
      return { label: String(r[dim] == null ? (idx + 1) : r[dim]), value: Number(r[metric]) || 0, color: colorForIndex(idx, schemeId) };
    });
    var maxVal = items.reduce(function (m, it) { return Math.max(m, Math.abs(it.value)); }, 0) || 1;
    var W = 440, H = 175, padL = 44, padB = 28, padT = 12, padR = 14;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var grid = [0, 0.5, 1].map(function (f) {
      var y = padT + plotH * (1 - f);
      return '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(1) + '" stroke="currentColor" stroke-opacity="0.12" stroke-dasharray="3 3"/>' +
        '<text x="' + (padL - 5) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="end" fill="currentColor" fill-opacity="0.55" font-size="9">' + escHtml(formatNumber(maxVal * f, fmt)) + '</text>';
    }).join('');

    var shapes = '';
    if (viz === 'echarts_timeseries_line' || viz === 'echarts_area') {
      var lineColor = colorForIndex(0, schemeId);
      var pts = items.map(function (it, idx) {
        var x = items.length === 1 ? padL + plotW / 2 : padL + (idx / (items.length - 1)) * plotW;
        var y = padT + plotH - (Math.max(0, it.value) / maxVal) * plotH;
        return { x: x, y: y, it: it };
      });
      var poly = pts.map(function (p) { return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ');
      if (viz === 'echarts_area' && pts.length) {
        var areaPts = padL + ',' + (padT + plotH) + ' ' + poly + ' ' + pts[pts.length - 1].x.toFixed(1) + ',' + (padT + plotH);
        shapes += '<polygon points="' + areaPts + '" fill="' + escHtml(lineColor) + '" fill-opacity="0.18"/>';
      }
      shapes += '<polyline fill="none" stroke="' + escHtml(lineColor) + '" stroke-width="2.4" stroke-linejoin="round" points="' + poly + '"/>';
      shapes += pts.map(function (p) {
        return '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="3.5" fill="' + escHtml(lineColor) + '"><title>' +
          escHtml(p.it.label + ': ' + formatNumber(p.it.value, fmt)) + '</title></circle>';
      }).join('');
    } else {
      var slot = plotW / Math.max(1, items.length);
      var bw = Math.max(8, Math.min(36, slot * 0.62));
      shapes = items.map(function (it, idx) {
        var x = padL + idx * slot + (slot - bw) / 2;
        var bh = (Math.max(0, it.value) / maxVal) * plotH;
        var y = padT + plotH - bh;
        return '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(2, bh).toFixed(1) + '" rx="3" fill="' + escHtml(it.color) + '">' +
          '<title>' + escHtml(it.label + ': ' + formatNumber(it.value, fmt)) + '</title></rect>';
      }).join('');
    }

    var xLabels = items.map(function (it, idx) {
      if (items.length > 8 && idx % 2 === 1) return '';
      var x = (viz === 'echarts_timeseries_line' || viz === 'echarts_area')
        ? (items.length === 1 ? padL + plotW / 2 : padL + (idx / (items.length - 1)) * plotW)
        : (padL + (idx + 0.5) * (plotW / items.length));
      var short = it.label.length > 10 ? it.label.slice(0, 9) + '…' : it.label;
      return '<text x="' + x.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" fill="currentColor" fill-opacity="0.6" font-size="9">' + escHtml(short) + '</text>';
    }).join('');

    return '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;max-height:190px;display:block">' +
      grid + shapes + xLabels + '</svg>';
  }

  var api = {
    VERSION: 'apache-superset@' + ${JSON.stringify(SOURCE.commit.slice(0, 12))},
    THEME_TOKENS: THEME_TOKENS,
    CATEGORICAL_SCHEMES: CATEGORICAL_SCHEMES,
    SEQUENTIAL_SCHEMES: SEQUENTIAL_SCHEMES,
    NUMBER_FORMATS: NUMBER_FORMATS,
    AGGREGATES: AGGREGATES,
    AGGREGATES_LABELS: AGGREGATES_LABELS,
    OPERATORS: OPERATORS,
    OPERATOR_META: OPERATOR_META,
    SQL_KEYWORDS: SQL_KEYWORDS,
    SQL_STATE_MAP: SQL_STATE_MAP,
    PREVIEW_QUERY_LIMIT: PREVIEW_QUERY_LIMIT,
    LOGO_SVG: LOGO_SVG,
    LOGO_DARK_SVG: LOGO_DARK_SVG,
    LOGO_STACKED_SVG: LOGO_STACKED_SVG,
    CHART_FALLBACK_SVG: CHART_FALLBACK_SVG,
    DASHBOARD_FALLBACK_SVG: DASHBOARD_FALLBACK_SVG,
    getCategoricalScheme: getCategoricalScheme,
    getSequentialScheme: getSequentialScheme,
    colorForIndex: colorForIndex,
    formatNumber: formatNumber,
    renderChartSvg: renderChartSvg
  };

  root.SupersetUI = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
`;
}

function main() {
  const checkOnly = process.argv.includes('--check');
  const tokens = parseSnapshotTokens();
  const schemes = loadAllColorSchemes();
  const constants = loadSupersetConstants();

  const outJs = buildJs(tokens, schemes, constants);
  const outCss = buildCss(tokens, constants, false);
  const outScopedCss = buildCss(tokens, constants, true);

  if (checkOnly) {
    const pairs = [
      [OUT_JS, outJs],
      [OUT_CSS, outCss],
      [OUT_SCOPED_CSS, outScopedCss],
    ];
    for (const [dest, want] of pairs) {
      const have = existsSync(dest) ? readFileSync(dest, 'utf8') : '';
      if (have !== want) {
        console.error(`Out of date: ${dest}. Run: node webui/scripts/gen_superset_ui.mjs`);
        process.exit(1);
      }
    }
    for (const [src, name] of ASSETS) {
      const dest = join(OUT_ASSETS, name);
      if (!existsSync(dest) || readFileSync(dest, 'utf8') !== readHome(src)) {
        console.error(`Asset out of date: ${dest}. Run: node webui/scripts/gen_superset_ui.mjs`);
        process.exit(1);
      }
    }
    console.log('superset-ui assets up to date.');
    return;
  }

  mkdirSync(OUT_DIR, { recursive: true });
  mkdirSync(OUT_ASSETS, { recursive: true });
  writeFileSync(OUT_JS, outJs, 'utf8');
  writeFileSync(OUT_CSS, outCss, 'utf8');
  writeFileSync(OUT_SCOPED_CSS, outScopedCss, 'utf8');
  for (const [src, name] of ASSETS) {
    copyFileSync(join(HOME, src), join(OUT_ASSETS, name));
  }
  console.log(
    `Generated Superset UI assets: ${schemes.categorical.length} categorical schemes, ` +
    `${schemes.sequential.length} sequential schemes, ${constants.sqlKeywords.length} SQL keywords.`
  );
}

main();
