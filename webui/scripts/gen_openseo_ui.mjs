#!/usr/bin/env node
// OpenSEO's UI helpers, 117-issue catalog, 17-tool catalog, and exact design stylesheet, generated
// directly from components/openseo/.
//
// Original: https://github.com/wearecyberrock/openseo (fork of duckduckdeploy/openseo, MIT; NOTICE.md).
// Stripping TypeScript types cleanly with Node's stripTypeScriptTypes and bundling exact stylesheets into:
//   webui/static/vendor/openseo/openseo.js          (window.OpenSEO / CommonJS)
//   webui/static/vendor/openseo/openseo.css         (unscoped CSS for /openseo)
//   webui/static/vendor/openseo/openseo-scoped.css  (canvas-scoped CSS under .oseo-app)
//
//   node webui/scripts/gen_openseo_ui.mjs          write the files
//   node webui/scripts/gen_openseo_ui.mjs --check  exit 1 if any generated file differs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const { stripTypeScriptTypes } = require('node:module');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const HOME = join(ROOT, 'components', 'openseo');
const SOURCE = JSON.parse(readFileSync(join(HOME, 'SOURCE.json'), 'utf8'));

const OUT_JS = join(ROOT, 'webui', 'static', 'vendor', 'openseo', 'openseo.js');
const OUT_CSS = join(ROOT, 'webui', 'static', 'vendor', 'openseo', 'openseo.css');
const OUT_SCOPED_CSS = join(ROOT, 'webui', 'static', 'vendor', 'openseo', 'openseo-scoped.css');

const ident = (name) => 'M_' + name.replace(/[^A-Za-z0-9]/g, '_');

function stripAndWrap(relPath, transform) {
  let raw = readFileSync(join(HOME, relPath), 'utf8');
  if (transform) raw = transform(raw);
  let code = stripTypeScriptTypes(raw, { mode: 'strip' });
  const exports = [];
  code = code.replace(/^import\s+[\s\S]*?from\s+["'][^"']+["'];?\s*$/gm, '');
  code = code.replace(/^export\s+(const|function|let)\s+(\w+)/gm, (_, kind, id) => {
    exports.push(id);
    return `${kind} ${id}`;
  });
  const left = code.match(/^\s*(import|export)\b.*$/m);
  if (left) throw new Error(`${relPath}: unhandled import/export: ${left[0].trim()}`);
  const body = code
    .split('\n')
    .map((line) => (line.trim() ? '  ' + line.replace(/\s+$/, '') : ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
  return `// ---- components/openseo/${relPath}\nconst ${ident(relPath)} = (function () {\n${body}\n  return { ${exports.join(', ')} };\n})();\n`;
}

function readLogoSvg() {
  const raw = readFileSync(join(HOME, 'apps/app/src/components/logo.tsx'), 'utf8');
  const m = raw.match(/<svg[\s\S]*?<\/svg>/);
  if (!m) throw new Error('logo.tsx: missing <svg>');
  return m[0]
    .replace('className="size-6 shrink-0"', 'class="oseo-logo-mark" width="24" height="24"')
    .replace(/\s+/g, ' ')
    .trim();
}

function readCuratedModels() {
  const raw = readFileSync(join(HOME, 'packages/shared/src/index.ts'), 'utf8');
  const m = raw.match(/export const CURATED_MODELS[\s\S]*?=\s*(\[[\s\S]*?\]);/);
  if (!m) throw new Error('packages/shared/src/index.ts: missing CURATED_MODELS');
  return m[1].trim();
}

const ICONS_HELPER_CODE = `
// ---- OpenSEO crisp vector icon & SVG component helpers (matching logo.tsx, bits.tsx, kit.tsx)
const M_ui_helpers = (function () {
  const LOGO_SVG = ${JSON.stringify(readLogoSvg())};
  const ICONS = {
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    lightbulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
    gauge: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
    listordered: '<path d="M10 6h11"/><path d="M10 12h11"/><path d="M10 18h11"/><path d="M4 6h1v4"/><path d="M4 10h2"/><path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"/>',
    clipboardcheck: '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
    scansearch: '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><circle cx="12" cy="12" r="3"/><path d="m16 16-1.9-1.9"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
    trendingup: '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
    network: '<rect x="16" y="16" width="6" height="6" rx="1"/><rect x="2" y="16" width="6" height="6" rx="1"/><rect x="9" y="2" width="6" height="6" rx="1"/><path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3"/><path d="M12 12V8"/>',
    filesearch: '<path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M4.268 21a2 2 0 0 0 1.727 1H18a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v3"/><path d="m9 18-1.5-1.5"/><circle cx="5" cy="14" r="3"/>',
    link2: '<path d="M9 17H7A5 5 0 0 1 7 7h2"/><path d="M15 7h2a5 5 0 1 1 0 10h-2"/><line x1="8" x2="16" y1="12" y2="12"/>',
    swords: '<polyline points="14.5 17.5 3 6 3 3 6 3 17.5 14.5"/><line x1="13" x2="19" y1="19" y2="13"/><line x1="16" x2="20" y1="16" y2="20"/><line x1="19" x2="21" y1="21" y2="19"/><polyline points="14.5 6.5 18 3 21 3 21 6 17.5 9.5"/><line x1="5" x2="9" y1="14" y2="18"/><line x1="7" x2="4" y1="17" y2="20"/><line x1="3" x2="5" y1="19" y2="21"/>',
    sparkles: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/>',
    bot: '<path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/>',
    grid3x3: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/><path d="M9 3v18"/><path d="M15 3v18"/>',
    barchart3: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
    activity: '<path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/>',
    wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
    critical: '<polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>',
    warning: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
    external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
    play: '<polygon points="6 3 20 12 6 21 6 3"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    monitor: '<rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/>',
    chevrondown: '<path d="m6 9 6 6 6-6"/>',
    chevronright: '<path d="m9 18 6-6-6-6"/>',
  };
  function iconSvg(name, cls) {
    const inner = ICONS[String(name || '').toLowerCase()] || ICONS.search;
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="' + (cls || 'oseo-ic') + '">' + inner + '</svg>';
  }
  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  function msLabel(value) {
    if (value == null || Number.isNaN(Number(value))) return '\\u2014';
    const n = Number(value);
    return n >= 1000 ? (n / 1000).toFixed(1) + ' s' : Math.round(n) + ' ms';
  }
  function gradeOf(score, good, fair) {
    if (score == null || Number.isNaN(Number(score))) return { value: null, label: 'No score', cls: 'neutral' };
    const v = Math.max(0, Math.min(100, Math.round(Number(score))));
    if (v >= good) return { value: v, label: 'Good', cls: 'pos' };
    if (v >= fair) return { value: v, label: 'Needs work', cls: 'warn' };
    return { value: v, label: 'Poor', cls: 'neg' };
  }
  function scoreGaugeHtml(label, score, good, fair, size) {
    const gGood = good == null ? 90 : good;
    const gFair = fair == null ? 50 : fair;
    const px = size == null ? 76 : size;
    const radius = 32;
    const circ = 2 * Math.PI * radius;
    const g = gradeOf(score, gGood, gFair);
    const val = g.value;
    const dash = val == null ? '' : '<circle cx="38" cy="38" r="' + radius + '" fill="none" stroke-width="6" stroke-dasharray="' + ((val / 100) * circ).toFixed(2) + ' ' + circ.toFixed(2) + '" transform="rotate(-90 38 38)" class="oseo-gauge-stroke--' + g.cls + '"/>';
    return '<div class="oseo-gauge">' +
      '<svg width="' + px + '" height="' + px + '" viewBox="0 0 76 76" role="img" aria-label="' + escHtml(label + ': ' + (val == null ? 'no score' : val + ' out of 100, ' + g.label.toLowerCase())) + '">' +
      '<circle cx="38" cy="38" r="' + radius + '" fill="none" stroke-width="6" class="oseo-gauge-track"/>' +
      dash +
      '<text x="38" y="38" text-anchor="middle" dominant-baseline="central" class="oseo-gauge-val tabular">' + (val == null ? '\\u2014' : val) + '</text>' +
      '</svg>' +
      '<div><p class="oseo-gauge-label">' + escHtml(label) + '</p><p class="oseo-gauge-grade">' + escHtml(g.label) + '</p></div>' +
      '</div>';
  }
  function trendStripHtml(values, label) {
    if (!Array.isArray(values) || values.length < 2) return '<span class="oseo-faint">\\u2014</span>';
    const w = 64, h = 18;
    const max = Math.max(1, ...values);
    const x = (i) => 2 + (i / (values.length - 1)) * (w - 4);
    const y = (v) => h - 2 - (v / max) * (h - 4);
    const pts = values.map((v, i) => x(i).toFixed(1) + ',' + y(v).toFixed(1)).join(' ');
    const lastX = x(values.length - 1).toFixed(1);
    const lastY = y(values[values.length - 1] || 0).toFixed(1);
    return '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + escHtml(label + ': ' + values.join(', ')) + '" class="oseo-trend"><polyline points="' + pts + '" fill="none" stroke-width="1.5" class="oseo-trend-line"/><circle cx="' + lastX + '" cy="' + lastY + '" r="2" class="oseo-trend-dot"/></svg>';
  }
  function buildFixBriefMd(run) {
    if (!run || run.kind !== 'audit') return '';
    const lines = [
      '# OpenSEO AI Fix Brief',
      '',
      '- **Target:** ' + (run.url || ''),
      '- **Health score:** ' + (run.health ?? '—') + '/100',
      (run.ai ? '- **AI discoverability:** ' + run.ai.score + '/100' : null),
      '- **Pages crawled:** ' + (run.pages ?? 0) + ' (' + (run.errors ?? 0) + ' errors, ' + (run.warnings ?? 0) + ' warnings, ' + (run.notices ?? 0) + ' notices)',
      (run.engine ? '- **Engine:** ' + run.engine : null),
      '',
      '## Prioritized Issues to Fix',
      '',
    ].filter((x) => x !== null);
    for (const f of (run.findings || [])) {
      lines.push('### [' + String(f.level || 'notice').toUpperCase() + '] ' + (f.label || f.id) + ' (' + (f.count || 0) + ' URLs · ' + (f.category || 'Technical') + ')');
      if (f.about) lines.push('', f.about);
      if (f.fix) lines.push('', '**How to fix:** ' + f.fix);
      if ((f.pages || []).length) {
        lines.push('', 'Affected URLs (sample):');
        for (let i = 0; i < Math.min(20, f.pages.length); i++) {
          const det = (f.details || [])[i];
          const bt = String.fromCharCode(96);
          lines.push('- ' + bt + f.pages[i] + bt + (det ? ' — ' + det : ''));
        }
      }
      lines.push('');
    }
    if (run.ai && (run.ai.blocked_bots || []).length) {
      lines.push('## AI Crawlers Blocked by robots.txt', '');
      for (const b of run.ai.blocked_bots) lines.push('- ' + b);
      lines.push('');
    }
    return lines.join('\\n');
  }
  function csvCell(v) {
    const s = String(v == null ? '' : v);
    return /[",\\r\\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function buildIssuesCsv(run) {
    if (!run || run.kind !== 'audit') return '';
    const rows = [['Severity', 'Category', 'Issue', 'Issue ID', 'URL Count', 'How to Fix', 'Sample URLs']];
    for (const f of (run.findings || [])) {
      rows.push([f.level, f.category || '', f.label || '', f.id || '', f.count || 0, f.fix || '', (f.pages || []).slice(0, 10).join(' | ')]);
    }
    return rows.map((r) => r.map(csvCell).join(',')).join('\\r\\n');
  }
  function buildPagesCsv(run) {
    if (!run || run.kind !== 'audit') return '';
    const rows = [['URL', 'Status', 'Response ms', 'Depth', 'Indexable', 'Words', 'Issues', 'Title']];
    for (const p of (run.checked || [])) {
      rows.push([p.url, p.status, p.ms, p.depth ?? '', p.indexable === undefined ? '' : p.indexable ? 'yes' : 'no', p.words ?? '', p.issues ?? 0, p.title || '']);
    }
    return rows.map((r) => r.map(csvCell).join(',')).join('\\r\\n');
  }
  return { LOGO_SVG, ICONS, iconSvg, escHtml, msLabel, gradeOf, scoreGaugeHtml, trendStripHtml, buildFixBriefMd, buildIssuesCsv, buildPagesCsv };
})();
`;

function buildJs() {
  const catalogMod = stripAndWrap('packages/crawler/src/catalog.ts');
  const lighthouseMod = stripAndWrap('packages/shared/src/lighthouse.ts');
  const cleanMod = stripAndWrap('packages/shared/src/clean.ts', (raw) => {
    const cut = raw.indexOf('// ── Zod schemas');
    return cut === -1 ? raw : raw.slice(0, cut);
  });
  const urlMod = stripAndWrap('apps/app/src/lib/url.ts');
  const typesMod = stripAndWrap('apps/app/src/components/audit/types.ts');
  const toolCatalogMod = stripAndWrap('apps/app/src/components/research/tool-catalog.ts', (raw) => {
    return raw
      .replace(/^import\s*\{[^}]+\}\s*from\s*"lucide-react";\s*/m, '')
      .replace(/icon:\s*([A-Za-z0-9]+)/g, (_, iconName) => `icon: '${iconName.toLowerCase()}'`)
      .replace(/\s+as const;/, ';');
  });

  const modelsRaw = readFileSync(join(HOME, 'packages/shared/src/models.json'), 'utf8').trim();
  const curatedRaw = readCuratedModels();

  const js = `/* OpenSEO's issue catalog, tool catalog, clean/URL/Lighthouse utilities, and SVG UI helpers from its own source.
 * Original: ${SOURCE.fork || SOURCE.repo} (upstream ${SOURCE.repo}) at commit ${SOURCE.commit}.
 * MIT: webui/static/third_party/OPENSEO-LICENSE.
 * GENERATED by webui/scripts/gen_openseo_ui.mjs. Don't edit this file by hand.
 */
(function (root) {
'use strict';
${catalogMod}
${lighthouseMod}
${cleanMod}
${urlMod}
${typesMod}
${toolCatalogMod}
const MODEL_CATALOG = ${modelsRaw};
const CURATED_MODELS = ${curatedRaw};
${ICONS_HELPER_CODE}
const api = Object.freeze(Object.assign(
  { source: { repo: ${JSON.stringify(SOURCE.fork || SOURCE.repo)}, upstream: ${JSON.stringify(SOURCE.repo)}, commit: ${JSON.stringify(SOURCE.commit)} }, MODEL_CATALOG, CURATED_MODELS },
  ${ident('packages/crawler/src/catalog.ts')},
  ${ident('packages/shared/src/lighthouse.ts')},
  ${ident('packages/shared/src/clean.ts')},
  ${ident('apps/app/src/lib/url.ts')},
  ${ident('apps/app/src/components/audit/types.ts')},
  ${ident('apps/app/src/components/research/tool-catalog.ts')},
  M_ui_helpers
));
if (typeof module === 'object' && module.exports) module.exports = api;
else root.OpenSEO = api;
})(typeof window !== 'undefined' ? window : globalThis);
`;

  const sandbox = { module: { exports: {} } };
  vm.runInNewContext(js, sandbox, { filename: 'openseo.js', timeout: 2000 });
  const exp = sandbox.module.exports;
  if (!exp.ISSUE_CATALOG || Object.keys(exp.ISSUE_CATALOG).length < 100) {
    throw new Error('openseo.js failed ISSUE_CATALOG check');
  }
  if (!Array.isArray(exp.TOOLS) || exp.TOOLS.length !== 17) {
    throw new Error(`openseo.js expected 17 TOOLS, got ${exp.TOOLS && exp.TOOLS.length}`);
  }
  for (const fn of ['lighthouseSeverity', 'sortLighthouseAudits', 'cleanDomain', 'cleanUrl', 'cleanTarget', 'hostOf', 'scoreGaugeHtml', 'buildFixBriefMd']) {
    if (typeof exp[fn] !== 'function') throw new Error(`openseo.js missing function ${fn}`);
  }
  return js;
}

function transformGlobalsCss() {
  let raw = readFileSync(join(HOME, 'apps/app/src/app/globals.css'), 'utf8');
  raw = raw.replace(/@import\s+"tailwindcss";\s*\n/, '');
  raw = raw.replace(/@theme\s*\{/, ':root {');
  raw = raw.replace(/@utility\s+tabular\s*\{/, '.tabular {');
  // Unwrap @layer base { ... } by matching braces cleanly
  const layerIdx = raw.indexOf('@layer base');
  if (layerIdx !== -1) {
    const braceStart = raw.indexOf('{', layerIdx);
    let depth = 1;
    let i = braceStart + 1;
    while (i < raw.length && depth > 0) {
      if (raw[i] === '{') depth++;
      else if (raw[i] === '}') depth--;
      i++;
    }
    const inner = raw.slice(braceStart + 1, i - 1);
    raw = raw.slice(0, layerIdx) + inner + raw.slice(i);
  }
  return raw.trim() + '\n';
}

const OPENSEO_COMPONENTS_CSS = `
/* ---- OpenSEO Shell, Layout & Data Components (components/openseo/apps/app/src/components/) ---- */
*, *::before, *::after { box-sizing: border-box; }
html, body { margin: 0; padding: 0; min-height: 100%; }
h1, h2, h3, h4, p, dl, dd, dt, ul { margin: 0; }
ul { padding: 0; list-style: none; }
button, input, select, textarea { font-family: inherit; color: inherit; }
button { cursor: pointer; }
a { color: inherit; }

/* Shell (components/shell.tsx) */
.oseo-shell {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  background: var(--color-bg);
  color: var(--color-ink);
  font-family: var(--font-sans);
  font-size: 14px;
  line-height: 1.5;
}
.oseo-mobile-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid var(--color-line);
  background: var(--color-surface);
  padding: 10px 16px;
}
.oseo-aside {
  display: none;
  flex-direction: column;
  border-right: 1px solid var(--color-line);
  background: var(--color-surface);
  padding: 12px;
}
.oseo-aside.is-open { display: flex; }
@media (min-width: 960px) {
  .oseo-shell { display: grid; grid-template-columns: 232px 1fr; }
  .oseo-mobile-header { display: none; }
  .oseo-aside { display: flex; position: sticky; top: 0; height: 100dvh; overflow: hidden; }
}
.oseo-logo {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  text-decoration: none;
  padding: 4px 10px 16px;
}
.oseo-logo-mark { width: 24px; height: 24px; flex-shrink: 0; display: block; }
.oseo-logo-wordmark {
  font-family: var(--font-display);
  font-weight: 700;
  font-size: 18px;
  letter-spacing: -0.02em;
  color: var(--color-ink);
}
.oseo-aside-scroll { flex: 1; min-height: 0; overflow-y: auto; }
.oseo-nav { display: flex; flex-direction: column; gap: 2px; }
.oseo-nav + .oseo-nav { margin-top: 16px; }
.oseo-nav-section {
  padding: 0 10px 4px;
  font-family: var(--font-mono);
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--color-faint);
}
.oseo-nav-link {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  border: 0;
  background: transparent;
  border-radius: var(--radius-md);
  padding: 6px 10px;
  font-size: 13px;
  text-align: left;
  color: var(--color-muted);
  text-decoration: none;
  transition: background-color 120ms ease, color 120ms ease;
}
.oseo-nav-link:hover { background: var(--color-sunken); color: var(--color-ink); }
.oseo-nav-link[aria-current="page"], .oseo-nav-link.is-active {
  background: var(--color-accent-soft);
  color: var(--color-accent-text);
  font-weight: 500;
}
.oseo-ic { width: 16px; height: 16px; flex-shrink: 0; display: inline-block; }
.oseo-ic--sm { width: 14px; height: 14px; }
.oseo-aside-foot {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--color-line);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.oseo-main { min-width: 0; flex: 1; }
.oseo-container { max-width: 1152px; margin: 0 auto; padding: 24px 16px; }
@media (min-width: 960px) {
  .oseo-container { padding: 32px; }
}

/* PageHeader (components/ui.tsx) */
.oseo-page-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 20px;
}
.oseo-page-title {
  font-family: var(--font-display);
  font-size: 24px;
  font-weight: 600;
  letter-spacing: -0.02em;
  line-height: 1.2;
}
.oseo-page-desc {
  margin-top: 4px;
  font-size: 13px;
  color: var(--color-muted);
  word-break: break-word;
}
.oseo-page-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }

/* Buttons & Form Controls (components/ui.tsx) */
.oseo-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  height: 36px;
  padding: 0 14px;
  border-radius: var(--radius-md);
  border: 1px solid var(--color-edge);
  background: var(--color-surface);
  color: var(--color-ink);
  font-size: 13.5px;
  font-weight: 500;
  white-space: nowrap;
  text-decoration: none;
  transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease;
}
.oseo-btn:hover:not(:disabled) { border-color: var(--color-faint); }
.oseo-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.oseo-btn--sm { height: 32px; padding: 0 10px; font-size: 13px; }
.oseo-btn--primary {
  border-color: var(--color-accent);
  background: var(--color-accent);
  color: var(--color-accent-fg);
  box-shadow: var(--shadow-card);
}
.oseo-btn--primary:hover:not(:disabled) {
  border-color: var(--color-accent-hover);
  background: var(--color-accent-hover);
}
.oseo-btn--ghost { border-color: transparent; background: transparent; color: var(--color-muted); }
.oseo-btn--ghost:hover:not(:disabled) { background: var(--color-sunken); color: var(--color-ink); border-color: transparent; }
.oseo-btn--danger { border-color: var(--color-line); background: var(--color-surface); color: var(--color-neg); }
.oseo-btn--danger:hover:not(:disabled) { border-color: var(--color-neg); }

.oseo-input, .oseo-select, .oseo-textarea {
  width: 100%;
  height: 36px;
  border-radius: var(--radius-md);
  border: 1px solid var(--color-edge);
  background: var(--color-surface);
  padding: 0 12px;
  font-size: 14px;
  color: var(--color-ink);
}
.oseo-input::placeholder, .oseo-textarea::placeholder { color: var(--color-faint); }
.oseo-input:hover, .oseo-select:hover, .oseo-textarea:hover { border-color: var(--color-faint); }
.oseo-input:focus, .oseo-select:focus, .oseo-textarea:focus {
  border-color: var(--color-accent);
  box-shadow: 0 0 0 3px rgb(35 80 230 / 0.18);
  outline: none;
}
.oseo-input--sm, .oseo-select--sm { height: 32px; font-size: 13px; }
.oseo-select { width: auto; padding-right: 28px; }
.oseo-textarea { height: auto; min-height: 76px; padding: 8px 12px; resize: vertical; }
.oseo-field { display: block; min-width: 0; }
.oseo-field-label { display: block; margin-bottom: 6px; font-size: 13px; font-weight: 500; color: var(--color-ink); }
.oseo-field-hint { display: block; margin-top: 6px; font-size: 12px; color: var(--color-muted); }

/* Cards, Panels, Stats, Badges (components/ui.tsx & tracking/kit.tsx) */
.oseo-card {
  border-radius: var(--radius-lg);
  border: 1px solid var(--color-line);
  background: var(--color-surface);
  box-shadow: var(--shadow-card);
  overflow: hidden;
}
.oseo-card-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border-bottom: 1px solid var(--color-line);
  padding: 12px 16px;
}
.oseo-card-title { font-family: var(--font-display); font-size: 16px; font-weight: 600; }
.oseo-card-desc { margin-top: 2px; font-size: 13px; color: var(--color-muted); }
.oseo-panel {
  border-radius: var(--radius-lg);
  border: 1px solid var(--color-line);
  background: var(--color-surface);
  padding: 16px;
  box-shadow: var(--shadow-card);
}
.oseo-panel-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
.oseo-panel-title { font-family: var(--font-display); font-size: 15px; font-weight: 600; }
.oseo-stat {
  border-radius: var(--radius-lg);
  border: 1px solid var(--color-line);
  background: var(--color-surface);
  padding: 12px 16px;
}
.oseo-stat-label { font-family: var(--font-mono); font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--color-muted); }
.oseo-stat-val { margin-top: 4px; font-family: var(--font-display); font-size: 24px; font-weight: 600; line-height: 1.15; }
.oseo-stat-sub { margin-top: 2px; font-size: 12px; color: var(--color-muted); }

.oseo-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-line);
  padding: 2px 6px;
  font-family: var(--font-mono);
  font-size: 11px;
  line-height: 1.1;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--color-muted);
  white-space: nowrap;
}
.oseo-badge--pos { border-color: color-mix(in srgb, var(--color-pos) 45%, transparent); color: var(--color-pos); }
.oseo-badge--neg { border-color: color-mix(in srgb, var(--color-neg) 45%, transparent); color: var(--color-neg); }
.oseo-badge--warn { border-color: color-mix(in srgb, var(--color-warn) 45%, transparent); color: var(--color-warn); }
.oseo-badge--accent { border-color: var(--color-accent-line); background: var(--color-accent-soft); color: var(--color-accent-text); }

.oseo-seg {
  display: inline-flex;
  flex-wrap: wrap;
  border-radius: var(--radius-md);
  border: 1px solid var(--color-line);
  background: var(--color-sunken);
  padding: 2px;
  gap: 2px;
}
.oseo-seg-btn {
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-muted);
  font-size: 13px;
  font-weight: 500;
}
.oseo-seg-btn:hover { color: var(--color-ink); }
.oseo-seg-btn[aria-checked="true"], .oseo-seg-btn.is-active {
  background: var(--color-surface);
  color: var(--color-ink);
  box-shadow: var(--shadow-card);
}

/* Tabs (tracking/kit.tsx) */
.oseo-tabs {
  display: flex;
  gap: 4px;
  overflow-x: auto;
  border-bottom: 1px solid var(--color-line);
  margin-bottom: 20px;
}
.oseo-tab {
  margin-bottom: -1px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  padding: 8px 12px;
  font-size: 13px;
  font-weight: 500;
  color: var(--color-muted);
  white-space: nowrap;
}
.oseo-tab:hover { color: var(--color-ink); }
.oseo-tab[aria-selected="true"], .oseo-tab.is-active {
  border-bottom-color: var(--color-accent);
  color: var(--color-ink);
}
.oseo-tab-count { font-family: var(--font-mono); font-size: 11px; color: var(--color-faint); }

/* Grids */
.oseo-stack { display: flex; flex-direction: column; gap: 16px; }
.oseo-grid-2 { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); }
.oseo-grid-3 { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); }
.oseo-grid-4 { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); }
.oseo-vitals-grid { display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); }
.oseo-run-bar { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 10px; padding: 14px 16px; border-bottom: 1px solid var(--color-line); background: var(--color-surface); }
.oseo-run-grow { flex: 1 1 220px; min-width: 0; }

/* ScoreGauge, BarList, Meter, Facts, Vital (audit/bits.tsx & tracking/kit.tsx) */
.oseo-gauge-row { display: flex; align-items: center; gap: 18px; }
.oseo-gauge { display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; }
.oseo-gauge-track { stroke: var(--color-sunken); }
.oseo-gauge-stroke--pos { stroke: var(--color-pos); }
.oseo-gauge-stroke--warn { stroke: var(--color-warn); }
.oseo-gauge-stroke--neg { stroke: var(--color-neg); }
.oseo-gauge-stroke--neutral { stroke: var(--color-line); }
.oseo-gauge-val { fill: var(--color-ink); font-family: var(--font-display); font-size: 20px; font-weight: 600; }
.oseo-gauge-label { font-size: 13px; font-weight: 500; }
.oseo-gauge-grade { font-family: var(--font-mono); font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--color-muted); }

.oseo-barlist { display: flex; flex-direction: column; gap: 6px; }
.oseo-bar-row { display: grid; grid-template-columns: minmax(90px, 130px) 1fr auto; align-items: center; gap: 10px; font-size: 13px; }
.oseo-bar-lbl { color: var(--color-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.oseo-bar-track { height: 8px; border-radius: var(--radius-sm); background: var(--color-sunken); overflow: hidden; }
.oseo-bar-fill { display: block; height: 8px; border-radius: var(--radius-sm); background: var(--color-accent); }
.oseo-bar-num { min-width: 64px; text-align: right; font-family: var(--font-mono); font-size: 12px; }

.oseo-meter-track { height: 10px; border-radius: var(--radius-sm); background: var(--color-sunken); overflow: hidden; }
.oseo-meter-fill { height: 10px; border-radius: var(--radius-sm); background: var(--color-neg); }
.oseo-meter-fill--accent { background: var(--color-accent); }
.oseo-meter-meta { margin-top: 6px; display: flex; justify-content: space-between; font-family: var(--font-mono); font-size: 11px; color: var(--color-muted); }

.oseo-facts { display: grid; grid-template-columns: minmax(110px, auto) 1fr; gap: 8px 16px; font-size: 13px; }
.oseo-facts dt { font-family: var(--font-mono); font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--color-muted); }
.oseo-facts dd { min-width: 0; overflow-wrap: anywhere; }

.oseo-vital { border-radius: var(--radius-md); border: 1px solid var(--color-line); padding: 8px 12px; }
.oseo-vital dt { font-family: var(--font-mono); font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--color-muted); }
.oseo-vital dd { margin-top: 2px; display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px; }
.oseo-vital-val { font-family: var(--font-mono); font-size: 16px; font-weight: 500; }

/* Tables */
.oseo-table-wrap { position: relative; overflow-x: auto; }
.oseo-table { width: 100%; border-collapse: collapse; text-align: left; font-size: 13px; }
.oseo-table th, .oseo-table td { border-bottom: 1px solid var(--color-line); padding: 8px 12px; vertical-align: top; }
.oseo-table th {
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--color-muted);
  background: var(--color-sunken);
  white-space: nowrap;
}
.oseo-table tbody tr:hover { background: color-mix(in srgb, var(--color-sunken) 60%, transparent); }
.oseo-table tbody tr:last-child td { border-bottom: 0; }
.oseo-table tr.is-you td { background: var(--color-accent-soft); }

/* Issue groups & accordions */
.oseo-issue-cat { border-radius: var(--radius-lg); border: 1px solid var(--color-line); background: var(--color-surface); overflow: hidden; }
.oseo-issue-cat-head {
  padding: 10px 16px;
  border-bottom: 1px solid var(--color-line);
  background: var(--color-sunken);
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-family: var(--font-display);
  font-size: 14px;
  font-weight: 600;
}
.oseo-issue-det { border-bottom: 1px solid var(--color-line); }
.oseo-issue-det:last-child { border-bottom: 0; }
.oseo-issue-det > summary {
  list-style: none;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 16px;
  font-size: 13.5px;
}
.oseo-issue-det > summary::-webkit-details-marker { display: none; }
.oseo-issue-det > summary:hover { background: color-mix(in srgb, var(--color-sunken) 55%, transparent); }
.oseo-issue-det[open] > summary { background: var(--color-sunken); font-weight: 500; }
.oseo-issue-body { padding: 12px 16px; border-top: 1px solid var(--color-line); background: color-mix(in srgb, var(--color-sunken) 40%, transparent); display: flex; flex-direction: column; gap: 10px; font-size: 13px; }
.oseo-issue-urls { margin: 0; padding-left: 18px; list-style: disc; display: flex; flex-direction: column; gap: 4px; font-family: var(--font-mono); font-size: 12px; }

/* AI Assistant chips & Lobe icons */
.oseo-ai-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.oseo-ai-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: 999px;
  border: 1px solid var(--color-line);
  background: var(--color-surface);
  padding: 3px 10px 3px 6px;
  font-size: 12px;
  color: var(--color-ink);
}
.oseo-ai-chip img { width: 15px; height: 15px; display: block; flex-shrink: 0; }
.oseo-ai-mono {
  width: 15px;
  height: 15px;
  display: inline-block;
  flex-shrink: 0;
  background: currentColor;
  mask-size: contain;
  mask-repeat: no-repeat;
  mask-position: center;
  -webkit-mask-size: contain;
  -webkit-mask-repeat: no-repeat;
  -webkit-mask-position: center;
}

/* Tool catalog grid */
.oseo-tools-grid { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); }
.oseo-tool-card {
  border-radius: var(--radius-lg);
  border: 1px solid var(--color-line);
  background: var(--color-surface);
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  text-align: left;
  transition: border-color 120ms ease;
}
.oseo-tool-card:hover { border-color: var(--color-accent); }
.oseo-tool-title { display: flex; align-items: center; gap: 8px; font-family: var(--font-display); font-size: 14px; font-weight: 600; color: var(--color-ink); }
.oseo-tool-blurb { font-size: 12.5px; color: var(--color-muted); line-height: 1.4; }

/* Notes, Errors, EmptyState, Trend, Links */
.oseo-note {
  border-radius: var(--radius-md);
  border: 1px solid var(--color-line);
  background: color-mix(in srgb, var(--color-sunken) 65%, transparent);
  padding: 8px 12px;
  font-size: 13px;
  color: var(--color-muted);
}
.oseo-note--warn { border-color: color-mix(in srgb, var(--color-warn) 50%, transparent); background: color-mix(in srgb, var(--color-warn) 6%, transparent); color: var(--color-ink); }
.oseo-error-note { border-radius: var(--radius-md); border: 1px solid color-mix(in srgb, var(--color-neg) 45%, transparent); background: color-mix(in srgb, var(--color-neg) 6%, transparent); padding: 8px 12px; font-size: 13px; color: var(--color-neg); }
.oseo-empty { border-radius: var(--radius-lg); border: 1px dashed var(--color-line); padding: 36px 20px; text-align: center; }
.oseo-empty-title { font-family: var(--font-display); font-size: 16px; font-weight: 600; }
.oseo-empty-sub { margin: 4px auto 0; max-width: 440px; font-size: 13px; color: var(--color-muted); }
.oseo-link { overflow-wrap: anywhere; text-decoration: underline; text-decoration-color: var(--color-line); text-underline-offset: 2px; }
.oseo-link:hover { text-decoration-color: var(--color-ink); }
.oseo-mono { font-family: var(--font-mono); }
.oseo-muted { color: var(--color-muted); }
.oseo-faint { color: var(--color-faint); }
.oseo-pos { color: var(--color-pos); }
.oseo-neg { color: var(--color-neg); }
.oseo-warn { color: var(--color-warn); }
.oseo-trend { display: block; }
.oseo-trend-line { stroke: var(--color-accent); }
.oseo-trend-dot { fill: var(--color-accent); }
.oseo-chips-wrap { display: flex; flex-wrap: wrap; gap: 6px; }
.oseo-word-chip { display: inline-flex; align-items: center; gap: 6px; border-radius: var(--radius-sm); border: 1px solid var(--color-line); background: var(--color-sunken); padding: 2px 8px; font-size: 12px; }
.oseo-history-bar { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-size: 12.5px; }
.oseo-history-pill { display: inline-flex; align-items: center; border: 1px solid var(--color-line); border-radius: var(--radius-md); background: var(--color-surface); overflow: hidden; }
.oseo-history-pill.is-active { border-color: var(--color-accent); background: var(--color-accent-soft); }
.oseo-history-pill button { border: 0; background: transparent; padding: 4px 8px; font-size: 12px; }
`;

function splitSelectors(selText) {
  const parts = [];
  let cur = '';
  let depth = 0;
  let quote = '';
  for (let i = 0; i < selText.length; i++) {
    const ch = selText[i];
    if (quote) {
      cur += ch;
      if (ch === quote && selText[i - 1] !== '\\') quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '(' || ch === '[') { depth++; cur += ch; continue; }
    if (ch === ')' || ch === ']') { depth = Math.max(0, depth - 1); cur += ch; continue; }
    if (ch === ',' && depth === 0) {
      if (cur.trim()) parts.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

function scopeSingleSelector(sel) {
  let s = sel.trim();
  if (!s) return s;
  if (s === ':root') return '.oseo-app';
  if (s.startsWith(':root[')) return '.oseo-app' + s.slice(5);
  if (s.startsWith(':root:')) return '.oseo-app' + s.slice(5);
  if (s.includes(':root')) s = s.replace(/:root/g, '.oseo-app');
  if (s.startsWith('.oseo-app')) return s;
  if (/^(html|body|#root)$/.test(s)) return '.oseo-app';
  if (s === '*') return '.oseo-app, .oseo-app *';
  if (s === '*::before') return '.oseo-app::before, .oseo-app *::before';
  if (s === '*::after') return '.oseo-app::after, .oseo-app *::after';
  if (s.startsWith(':')) return '.oseo-app ' + s;
  return '.oseo-app ' + s;
}

function scopeCssBlock(cssText) {
  const clean = cssText.replace(/\/\*[\s\S]*?\*\//g, '');
  let out = '';
  let i = 0;
  const n = clean.length;
  while (i < n) {
    while (i < n && /\s/.test(clean[i])) i++;
    if (i >= n) break;
    const brace = clean.indexOf('{', i);
    if (brace === -1) break;
    const prelude = clean.slice(i, brace).trim();
    let depth = 1;
    let j = brace + 1;
    let quote = '';
    while (j < n && depth > 0) {
      const ch = clean[j];
      if (quote) {
        if (ch === quote && clean[j - 1] !== '\\') quote = '';
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '{') {
        depth++;
      } else if (ch === '}') {
        depth--;
      }
      j++;
    }
    const body = clean.slice(brace + 1, j - 1);
    if (prelude.startsWith('@keyframes') || prelude.startsWith('@-webkit-keyframes')) {
      out += `${prelude} {${body}}\n`;
    } else if (prelude.startsWith('@media') || prelude.startsWith('@supports')) {
      out += `${prelude} {\n${scopeCssBlock(body)}}\n`;
    } else if (prelude.startsWith('@')) {
      out += `${prelude} {${body}}\n`;
    } else {
      const scopedList = splitSelectors(prelude).map(scopeSingleSelector);
      const uniqueList = [...new Set(scopedList)];
      out += `${uniqueList.join(', ')} {${body}}\n`;
    }
    i = j;
  }
  return out;
}

function buildStyles() {
  const banner = `/* OpenSEO's exact stylesheet, generated directly from components/openseo/apps/app/src/app/globals.css\n` +
    ` * and components/openseo/apps/app/src/components/ layout rules.\n` +
    ` * Original: ${SOURCE.fork || SOURCE.repo} (upstream ${SOURCE.repo}) at commit ${SOURCE.commit}.\n` +
    ` * MIT: webui/static/third_party/OPENSEO-LICENSE.\n` +
    ` * GENERATED by webui/scripts/gen_openseo_ui.mjs. Do not edit by hand.\n */\n`;
  const globalsTransformed = transformGlobalsCss();
  const rawCss = banner + `/* ---- components/openseo/apps/app/src/app/globals.css ---- */\n${globalsTransformed}\n${OPENSEO_COMPONENTS_CSS}\n`;

  const scopedOverrides = `
/* Assimilis canvas container overrides: scope OpenSEO cleanly inside .oseo-app without overflowing cards */
.oseo-app {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  border-radius: var(--radius-md);
  background: var(--color-bg);
  color: var(--color-ink);
  font-family: var(--font-sans);
  font-size: 13px;
  line-height: 1.45;
  text-align: left;
}
.oseo-app .oseo-card-body { flex: 1; min-height: 0; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 12px; }
.oseo-app .oseo-top-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--color-line);
  background: var(--color-surface);
}
.oseo-app .oseo-tabs { margin-bottom: 10px; }
.oseo-app .oseo-shell { min-height: 0; height: 100%; display: flex; flex-direction: column; }
.oseo-app.oseo-full .oseo-shell { display: grid; grid-template-columns: 204px 1fr; }
.oseo-app.oseo-full .oseo-aside { display: flex; height: auto; max-height: 100%; position: static; }
.oseo-app:not(.oseo-full) .oseo-grid-3 { grid-template-columns: 1fr; }
.oseo-app:not(.oseo-full) .oseo-grid-2 { grid-template-columns: 1fr; }
.oseo-app .oseo-panel { padding: 12px; }
`;
  const scopedCss = banner + scopeCssBlock(globalsTransformed) + '\n' + scopeCssBlock(OPENSEO_COMPONENTS_CSS) + scopedOverrides;
  return { rawCss, scopedCss };
}

const js = buildJs();
const { rawCss, scopedCss } = buildStyles();
const outputs = [
  [OUT_JS, js],
  [OUT_CSS, rawCss],
  [OUT_SCOPED_CSS, scopedCss],
];

if (process.argv.includes('--check')) {
  let ok = true;
  for (const [path, content] of outputs) {
    let matches = false;
    try { matches = readFileSync(path, 'utf8') === content; } catch { matches = false; }
    if (!matches) {
      ok = false;
      console.log(`out of date: ${path.slice(ROOT.length + 1)} (run node webui/scripts/gen_openseo_ui.mjs)`);
    }
  }
  if (ok) console.log('up to date');
  process.exit(ok ? 0 : 1);
}

for (const [path, content] of outputs) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content, 'utf8');
  console.log(`wrote ${path.slice(ROOT.length + 1)} (${content.length} bytes)`);
}
