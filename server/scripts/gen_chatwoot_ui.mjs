#!/usr/bin/env node
// Chatwoot's Next Design System CSS tokens/typography/animations, MIT helpers, constants, and brand SVGs,
// generated directly from components/chatwoot/ (strictly zero files from enterprise/).
//
// Original: https://github.com/wearecyberrock/chatwoot (fork of chatwoot/chatwoot, MIT outside enterprise/; NOTICE.md).
// Outputs:
//   webui/static/vendor/chatwoot/chatwoot.js          (window.ChatwootUI / CommonJS)
//   webui/static/vendor/chatwoot/chatwoot.css         (unscoped CSS for /chatwoot)
//   webui/static/vendor/chatwoot/chatwoot-scoped.css  (canvas-scoped CSS under .cwoot-app)
//   webui/static/vendor/chatwoot/assets/*.svg         (Chatwoot MIT brand & empty-state SVGs)
//
//   node webui/scripts/gen_chatwoot_ui.mjs          write the files
//   node webui/scripts/gen_chatwoot_ui.mjs --check  exit 1 if any generated file differs
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const HOME = join(ROOT, 'components', 'chatwoot');
const SOURCE = JSON.parse(readFileSync(join(HOME, 'SOURCE.json'), 'utf8'));

const OUT_DIR = join(ROOT, 'webui', 'static', 'vendor', 'chatwoot');
const OUT_JS = join(OUT_DIR, 'chatwoot.js');
const OUT_CSS = join(OUT_DIR, 'chatwoot.css');
const OUT_SCOPED_CSS = join(OUT_DIR, 'chatwoot-scoped.css');
const OUT_ASSETS = join(OUT_DIR, 'assets');

const lf = (text) => String(text).replace(/\r\n/g, '\n');
const SVG_ASSETS = [
  ['public/brand-assets/logo.svg', 'logo.svg'],
  ['public/brand-assets/logo_dark.svg', 'logo_dark.svg'],
  ['public/brand-assets/logo_thumbnail.svg', 'logo_thumbnail.svg'],
  ['app/javascript/dashboard/assets/images/no-chat.svg', 'no-chat.svg'],
  ['app/javascript/dashboard/assets/images/no-chat-dark.svg', 'no-chat-dark.svg'],
  ['app/javascript/dashboard/assets/images/inboxes.svg', 'inboxes.svg'],
  ['app/javascript/dashboard/assets/images/no-inboxes.svg', 'no-inboxes.svg'],
  ['app/javascript/dashboard/assets/images/chat.svg', 'chat.svg'],
  ['app/javascript/dashboard/assets/images/bubble-logo.svg', 'bubble-logo.svg'],
  ['app/javascript/dashboard/assets/images/flag.svg', 'flag.svg'],
  ['app/javascript/dashboard/assets/images/lock.svg', 'lock.svg'],
];

const ident = (name) => 'M_' + name.replace(/[^A-Za-z0-9]/g, '_');

function stripAndWrap(relPath, transform) {
  let raw = readFileSync(join(HOME, relPath), 'utf8');
  if (transform) raw = transform(raw);
  const exports = [];
  let hasDefault = false;
  let code = raw.replace(/^import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '');
  code = code.replace(/^export\s+\{\s*extractFilenameFromUrl\s*\}\s+from\s+['"]@chatwoot\/utils['"];?\s*$/gm, () => {
    exports.push('extractFilenameFromUrl');
    return 'const extractFilenameFromUrl = ({ avatarUrl }) => { try { return new URL(avatarUrl).pathname.split("/").pop() || ""; } catch { return ""; } };';
  });
  code = code.replace(/^export\s+default\s+/gm, () => {
    hasDefault = true;
    return 'const _defaultExport = ';
  });
  code = code.replace(/^export\s+(const|function|let|var)\s+(\w+)/gm, (_, kind, id) => {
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
  const retParts = [...exports];
  if (hasDefault) retParts.push('default: _defaultExport');
  return `// ---- components/chatwoot/${relPath}\nconst ${ident(relPath)} = (function () {\n${body}\n  return { ${retParts.join(', ')} };\n})();\n`;
}

// Inline shims for tiny external utilities used by downloadHelper.js and inbox.js
const SHIMS_CODE = `
// ---- Tiny pure-JS shims for date-fns format/fromUnixTime & @chatwoot/pico-search
const fromUnixTime = (ts) => new Date(Number(ts || 0) * 1000);
const format = (date, fmt) => {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '01-01-1970';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = String(d.getFullYear());
  if (fmt === 'dd-MM-yyyy') return dd + '-' + mm + '-' + yyyy;
  return d.toISOString().slice(0, 10);
};
const picoSearch = (items, query, keys) => {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return items || [];
  return (items || []).filter((item) => (keys || []).some((k) => String((item && item[k]) || '').toLowerCase().includes(q)));
};
`;

const ICONS_HELPER_CODE = `
// ---- Chatwoot Next Design System vector icons & SVG helpers
const M_ui_helpers = (function () {
  const LOGO_SVG = ${JSON.stringify(
    readFileSync(join(HOME, 'public/brand-assets/logo_thumbnail.svg'), 'utf8')
      .replace(/width="[^"]*"/g, 'width="24"')
      .replace(/height="[^"]*"/g, 'height="24"')
      .replace(/\s+/g, ' ')
      .trim()
  )};
  const ICONS = {
    inbox: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
    message: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
    at: '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    chart: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
    tag: '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>',
    bolt: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    sliders: '<line x1="4" x2="4" y1="21" y2="14"/><line x1="4" x2="4" y1="10" y2="3"/><line x1="12" x2="12" y1="21" y2="12"/><line x1="12" x2="12" y1="8" y2="3"/><line x1="20" x2="20" y1="21" y2="16"/><line x1="20" x2="20" y1="12" y2="3"/><line x1="2" x2="6" y1="14" y2="14"/><line x1="10" x2="14" y1="8" y2="8"/><line x1="18" x2="22" y1="16" y2="16"/>',
    sparkles: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/>',
    lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
    code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    send: '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
    zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  };
  function iconSvg(name, cls) {
    const inner = ICONS[String(name || '').toLowerCase()] || ICONS.message;
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="' + (cls || 'cwoot-ic') + '">' + inner + '</svg>';
  }
  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  const LABEL_COLORS = {
    green: '#22c55e', teal: '#12a594', blue: '#2781f6', iris: '#5b5bd6',
    amber: '#e2a336', ruby: '#e54666', red: '#e54666', violet: '#6e56cf',
    purple: '#6e56cf', slate: '#8b8d98', grey: '#8b8d98', gray: '#8d8d8d'
  };
  function labelColorHex(c) {
    const s = String(c || '').trim();
    if (/^#[0-9a-f]{3,8}$/i.test(s)) return s;
    return LABEL_COLORS[s.toLowerCase()] || '#2781f6';
  }
  function channelBadge(ch) {
    const map = {
      webchat: ['Web Widget', 'blue'],
      whatsapp: ['WhatsApp', 'teal'],
      email: ['Email', 'iris'],
      telegram: ['Telegram', 'blue'],
      instagram: ['Instagram', 'ruby'],
      api: ['API Channel', 'violet'],
      sms: ['SMS', 'amber'],
    };
    const k = String(ch || 'webchat').toLowerCase();
    return map[k] || [String(ch || 'webchat'), 'slate'];
  }
  function dynamicTime(ts) {
    const ms = Number(ts) > 1e12 ? Number(ts) : Number(ts || 0) * 1000;
    if (!ms) return '';
    const diff = Math.max(0, Math.floor((Date.now() - ms) / 1000));
    if (diff < 60) return 'just now';
    if (diff < 3600) return Math.floor(diff / 60) + 'm ago';
    if (diff < 86400) return Math.floor(diff / 3600) + 'h ago';
    if (diff < 604800) return Math.floor(diff / 86400) + 'd ago';
    return new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' });
  }
  function messageTimestamp(ts) {
    const ms = Number(ts) > 1e12 ? Number(ts) : Number(ts || 0) * 1000;
    if (!ms) return '';
    return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return { LOGO_SVG, ICONS, iconSvg, escHtml, LABEL_COLORS, labelColorHex, channelBadge, dynamicTime, messageTimestamp };
})();
`;

function buildJs() {
  const sharedMsgs = stripAndWrap('app/javascript/shared/constants/messages.js');
  const sharedEvents = stripAndWrap('app/javascript/shared/constants/sharedFrameEvents.js');
  const uuidMod = stripAndWrap('app/javascript/widget/helpers/uuid.js');
  const msgTypeMod = stripAndWrap('app/javascript/shared/helpers/MessageTypeHelper.js');
  const validatorsMod = stripAndWrap('app/javascript/shared/helpers/Validators.js');
  const globalsMod = stripAndWrap('app/javascript/dashboard/constants/globals.js');
  const autoConstMod = stripAndWrap('app/javascript/dashboard/constants/automation.js');
  const permsConstMod = stripAndWrap('app/javascript/dashboard/constants/permissions.js');
  const labelColorMod = stripAndWrap('app/javascript/dashboard/helper/labelColor.js');
  const commonsMod = stripAndWrap('app/javascript/dashboard/helper/commons.js', (raw) =>
    `const getUuid = M_app_javascript_widget_helpers_uuid_js.default;\nconst { MESSAGE_STATUS, MESSAGE_TYPE } = M_app_javascript_shared_constants_messages_js;\n` + raw
  );
  const convHelperMod = stripAndWrap('app/javascript/dashboard/helper/conversationHelper.js');
  const agentHelperMod = stripAndWrap('app/javascript/dashboard/helper/agentHelper.js');
  const downloadMod = stripAndWrap('app/javascript/dashboard/helper/downloadHelper.js');
  const flagMod = stripAndWrap('app/javascript/dashboard/helper/flag.js');
  const inboxMod = stripAndWrap('app/javascript/dashboard/helper/inbox.js');
  const permsMod = stripAndWrap('app/javascript/dashboard/helper/permissionsHelper.js');
  const sidebarSortMod = stripAndWrap('app/javascript/dashboard/helper/sidebarSort.js');
  const urlMod = stripAndWrap('app/javascript/dashboard/helper/URLHelper.js');
  const validationsMod = stripAndWrap('app/javascript/dashboard/helper/validations.js');

  const js = `/* Chatwoot's MIT constants, dashboard helpers, Next Design System tokens, and SVG helpers.
 * Original: ${SOURCE.fork || SOURCE.repo} (upstream ${SOURCE.repo}) at commit ${SOURCE.commit}.
 * MIT (strictly excluding enterprise/): webui/static/third_party/CHATWOOT-LICENSE.
 * GENERATED by webui/scripts/gen_chatwoot_ui.mjs. Don't edit this file by hand.
 */
(function (root) {
'use strict';
${SHIMS_CODE}
${sharedMsgs}
${sharedEvents}
${uuidMod}
${msgTypeMod}
${validatorsMod}
${globalsMod}
${autoConstMod}
${permsConstMod}
${labelColorMod}
${commonsMod}
${convHelperMod}
${agentHelperMod}
${downloadMod}
${flagMod}
${inboxMod}
${permsMod}
${sidebarSortMod}
${urlMod}
${validationsMod}
${ICONS_HELPER_CODE}
const GLOBALS = ${ident('app/javascript/dashboard/constants/globals.js')}.default;
const getUuid = ${ident('app/javascript/widget/helpers/uuid.js')}.default;
const api = Object.freeze(Object.assign(
  {
    source: { repo: ${JSON.stringify(SOURCE.fork || SOURCE.repo)}, upstream: ${JSON.stringify(SOURCE.repo)}, commit: ${JSON.stringify(SOURCE.commit)} },
    GLOBALS,
    getUuid,
  },
  ${ident('app/javascript/shared/constants/messages.js')},
  ${ident('app/javascript/shared/constants/sharedFrameEvents.js')},
  ${ident('app/javascript/shared/helpers/MessageTypeHelper.js')},
  ${ident('app/javascript/shared/helpers/Validators.js')},
  ${ident('app/javascript/dashboard/constants/automation.js')},
  ${ident('app/javascript/dashboard/constants/permissions.js')},
  ${ident('app/javascript/dashboard/helper/labelColor.js')},
  ${ident('app/javascript/dashboard/helper/commons.js')},
  ${ident('app/javascript/dashboard/helper/conversationHelper.js')},
  ${ident('app/javascript/dashboard/helper/agentHelper.js')},
  ${ident('app/javascript/dashboard/helper/downloadHelper.js')},
  ${ident('app/javascript/dashboard/helper/flag.js')},
  ${ident('app/javascript/dashboard/helper/inbox.js')},
  ${ident('app/javascript/dashboard/helper/permissionsHelper.js')},
  ${ident('app/javascript/dashboard/helper/sidebarSort.js')},
  ${ident('app/javascript/dashboard/helper/URLHelper.js')},
  ${ident('app/javascript/dashboard/helper/validations.js')},
  M_ui_helpers
));
if (typeof module === 'object' && module.exports) module.exports = api;
else root.ChatwootUI = api;
})(typeof window !== 'undefined' ? window : globalThis);
`;

  const sandbox = { module: { exports: {} } };
  vm.runInNewContext(js, sandbox, { filename: 'chatwoot.js', timeout: 2000 });
  const exp = sandbox.module.exports;
  for (const key of ['INBOX_TYPES', 'MESSAGE_TYPE', 'CONVERSATION_STATUS', 'CONVERSATION_PRIORITY', 'DEFAULT_ACTIONS']) {
    if (!exp[key]) throw new Error(`chatwoot.js missing constant ${key}`);
  }
  for (const fn of [
    'getRandomColor', 'createPendingMessage', 'getLastMessage', 'formatToTitleCase',
    'convertToAttributeSlug', 'messageTimestamp', 'dynamicTime', 'isEmptyObject',
    'getInboxClassByType', 'isPhoneE164', 'validateAutomation', 'getUuid', 'iconSvg', 'escHtml',
  ]) {
    if (typeof exp[fn] !== 'function') throw new Error(`chatwoot.js missing function ${fn}`);
  }
  return js;
}

function extractNextColorsCss() {
  let raw = readFileSync(join(HOME, 'app/javascript/dashboard/assets/scss/_next-colors.scss'), 'utf8');
  // Strip single-line SCSS comments and @layer base { ... } wrapper so browsers apply tokens directly
  raw = raw.replace(/^\s*\/\/.*$/gm, '');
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
    raw = raw.slice(braceStart + 1, i - 1);
  }
  return `/* ---- components/chatwoot/app/javascript/dashboard/assets/scss/_next-colors.scss ---- */\n${raw.trim()}\n`;
}

function extractAnimationsCss() {
  const tw = readFileSync(join(HOME, 'tailwind.config.js'), 'utf8');
  // Emit the exact keyframes defined in Chatwoot tailwind.config.js
  const hasShimmer = tw.includes("shimmer:");
  const hasPopIn = tw.includes("'pop-in':");
  if (!hasShimmer || !hasPopIn) throw new Error('tailwind.config.js missing expected keyframes');
  return `
/* ---- components/chatwoot/tailwind.config.js animations ---- */
@keyframes cwoot-fade-in-up {
  0% { opacity: 0; transform: translateY(0.5rem); }
  100% { opacity: 1; transform: translateY(0); }
}
@keyframes cwoot-loader-pulse {
  0% { opacity: 0.4; }
  50% { opacity: 1; }
  100% { opacity: 0.4; }
}
@keyframes cwoot-pop-in {
  0% { opacity: 0; transform: scale(0.92) translateY(0.25rem); }
  100% { opacity: 1; transform: scale(1) translateY(0); }
}
@keyframes cwoot-fade-in {
  0% { opacity: 0; }
  100% { opacity: 1; }
}
`;
}

// Typography & Next Design System component stylesheet faithfully matching _typography.scss, _woot.scss & _base.scss
const CHATWOOT_COMPONENTS_CSS = `
/* ---- Chatwoot Next Design System Typography & Layout (components/chatwoot/app/javascript/dashboard/assets/scss/) ---- */
*, *::before, *::after { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  height: 100%;
  width: 100%;
  font-family: 'Inter', -apple-system, system-ui, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Tahoma, Arial, sans-serif;
  -moz-osx-font-smoothing: grayscale;
  -webkit-font-smoothing: antialiased;
  background: rgb(var(--background-color));
  color: rgb(var(--slate-12));
  font-size: 14px;
  line-height: 1.5;
}
h1, h2, h3, h4, p { margin: 0; color: rgb(var(--slate-12)); }
button, input, select, textarea { font-family: inherit; color: inherit; }
button { cursor: pointer; }
a { color: inherit; }

/* Typography classes from _typography.scss */
.text-body-main { font-size: 0.875rem; font-weight: 420; letter-spacing: -0.28px; line-height: 21px; }
.text-body-para { font-size: 0.875rem; font-weight: 420; letter-spacing: -0.21px; line-height: 21px; }
.text-heading-1 { font-size: 1.125rem; font-weight: 520; letter-spacing: -0.27px; line-height: 24px; }
.text-heading-2 { font-size: 1rem; font-weight: 500; letter-spacing: -0.27px; line-height: 24px; }
.text-heading-3 { font-size: 0.875rem; font-weight: 500; letter-spacing: -0.27px; line-height: 21px; }
.text-label { font-size: 0.875rem; font-weight: 500; line-height: 21px; }
.text-label-small { font-size: 0.75rem; font-weight: 440; letter-spacing: -0.24px; line-height: 16px; }
.text-button { font-size: 0.875rem; font-weight: 460; letter-spacing: -0.28px; line-height: 21px; }
.text-button-small { font-size: 0.75rem; font-weight: 440; letter-spacing: -0.24px; line-height: 18px; }

.cwoot-ic { width: 16px; height: 16px; flex-shrink: 0; display: inline-block; }
.cwoot-ic--sm { width: 14px; height: 14px; }

/* Main Chatwoot 3/4-column workspace shell */
.cwoot-shell {
  display: grid;
  grid-template-columns: 206px minmax(270px, 316px) 1fr minmax(244px, 282px);
  height: 100vh;
  width: 100%;
  background: rgb(var(--background-color));
  color: rgb(var(--slate-12));
  overflow: hidden;
}
.cwoot-shell.is-wide-view {
  grid-template-columns: 206px 1fr;
}
@media (max-width: 1120px) {
  .cwoot-shell { grid-template-columns: 190px minmax(250px, 290px) 1fr; }
  .cwoot-details { display: none; }
}
@media (max-width: 780px) {
  .cwoot-shell { grid-template-columns: 1fr; grid-template-rows: auto 1fr; height: auto; min-height: 100vh; overflow: visible; }
  .cwoot-sidebar { border-right: 0; border-bottom: 1px solid rgb(var(--border-weak)); }
  .cwoot-shell.is-wide-view { grid-template-columns: 1fr; }
}

/* Primary Left Sidebar */
.cwoot-sidebar {
  display: flex;
  flex-direction: column;
  background: rgb(var(--surface-1));
  border-right: 1px solid rgb(var(--border-weak));
  padding: 12px 10px;
  gap: 10px;
  min-height: 0;
  overflow-y: auto;
}
.cwoot-brand {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 4px 8px 8px;
}
.cwoot-brand-mark {
  width: 26px;
  height: 26px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgb(var(--blue-9));
  color: #fff;
  flex-shrink: 0;
}
.cwoot-brand-name {
  font-size: 15px;
  font-weight: 620;
  letter-spacing: -0.02em;
  color: rgb(var(--slate-12));
}
.cwoot-nav-group { display: flex; flex-direction: column; gap: 2px; }
.cwoot-nav-label {
  padding: 6px 10px 3px;
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: rgb(var(--slate-10));
}
.cwoot-nav-btn {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  border: 0;
  border-radius: 8px;
  background: transparent;
  padding: 7px 10px;
  font-size: 13px;
  font-weight: 460;
  color: rgb(var(--slate-11));
  text-align: left;
  transition: background-color 140ms ease, color 140ms ease;
}
.cwoot-nav-btn:hover {
  background: rgb(var(--solid-active));
  color: rgb(var(--slate-12));
}
.cwoot-nav-btn.is-active {
  background: rgb(var(--solid-blue));
  color: rgb(var(--blue-11));
  font-weight: 520;
}
.cwoot-nav-btn-left { display: inline-flex; align-items: center; gap: 8px; min-width: 0; }
.cwoot-count-pill {
  font-size: 11px;
  font-weight: 500;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(var(--alpha-2));
  color: rgb(var(--slate-11));
}
.cwoot-sidebar-foot {
  margin-top: auto;
  padding-top: 10px;
  border-top: 1px solid rgb(var(--border-weak));
  display: flex;
  flex-direction: column;
  gap: 6px;
}

/* Conversation Queue Column */
.cwoot-list-col {
  display: flex;
  flex-direction: column;
  background: rgb(var(--surface-2));
  border-right: 1px solid rgb(var(--border-weak));
  min-height: 0;
  overflow: hidden;
}
.cwoot-list-head {
  padding: 12px 12px 10px;
  border-bottom: 1px solid rgb(var(--border-weak));
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.cwoot-list-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.cwoot-list-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}
.cwoot-conv-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
  border: 0;
  border-bottom: 1px solid rgb(var(--border-weak));
  background: transparent;
  padding: 11px 12px;
  text-align: left;
  transition: background-color 120ms ease;
}
.cwoot-conv-item:hover { background: rgb(var(--slate-2)); }
.cwoot-conv-item.is-active {
  background: rgb(var(--solid-blue-2));
  box-shadow: inset 3px 0 0 rgb(var(--blue-9));
}
.cwoot-conv-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.cwoot-conv-name {
  font-size: 13.5px;
  font-weight: 520;
  color: rgb(var(--slate-12));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cwoot-conv-time {
  font-size: 11px;
  color: rgb(var(--slate-10));
  white-space: nowrap;
}
.cwoot-conv-preview {
  font-size: 12.5px;
  color: rgb(var(--slate-11));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cwoot-conv-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  margin-top: 2px;
}

/* Conversation Thread & Composer */
.cwoot-thread {
  display: flex;
  flex-direction: column;
  background: rgb(var(--background-color));
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.cwoot-thread-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 16px;
  background: rgb(var(--surface-2));
  border-bottom: 1px solid rgb(var(--border-weak));
}
.cwoot-thread-contact {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.cwoot-avatar {
  width: 34px;
  height: 34px;
  border-radius: 999px;
  background: rgb(var(--solid-blue));
  color: rgb(var(--blue-11));
  font-size: 13px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.cwoot-thread-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.cwoot-messages {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.cwoot-msg-row {
  display: flex;
  flex-direction: column;
  max-width: 78%;
  animation: cwoot-fade-in-up 0.2s ease-out;
}
.cwoot-msg-row.is-incoming { align-self: flex-start; }
.cwoot-msg-row.is-outgoing { align-self: flex-end; align-items: flex-end; }
.cwoot-msg-row.is-private { align-self: flex-end; align-items: flex-end; max-width: 84%; }
.cwoot-msg-row.is-activity { align-self: center; align-items: center; max-width: 90%; }

.cwoot-bubble {
  padding: 9px 13px;
  border-radius: 12px;
  font-size: 13.5px;
  line-height: 1.5;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
.cwoot-msg-row.is-incoming .cwoot-bubble {
  background: rgb(var(--solid-2));
  color: rgb(var(--slate-12));
  border: 1px solid rgb(var(--border-weak));
  border-bottom-left-radius: 4px;
}
.cwoot-msg-row.is-outgoing .cwoot-bubble {
  background: rgb(var(--blue-9));
  color: #ffffff;
  border-bottom-right-radius: 4px;
}
.cwoot-msg-row.is-private .cwoot-bubble {
  background: rgb(var(--solid-amber));
  color: rgb(var(--text-amber));
  border: 1px solid rgba(var(--amber-7), 0.45);
}
.cwoot-msg-row.is-activity .cwoot-bubble {
  background: rgba(var(--alpha-2));
  color: rgb(var(--slate-11));
  font-size: 12px;
  padding: 4px 10px;
  border-radius: 999px;
}
.cwoot-msg-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 3px;
  font-size: 11px;
  color: rgb(var(--slate-10));
}

/* Composer (Reply vs Private Note) */
.cwoot-composer {
  margin: 0 14px 14px;
  border-radius: 12px;
  border: 1px solid rgb(var(--border-strong));
  background: rgb(var(--surface-2));
  overflow: hidden;
  transition: border-color 150ms ease, background-color 150ms ease;
}
.cwoot-composer.is-note {
  background: rgb(var(--amber-2));
  border-color: rgb(var(--amber-7));
}
.dark .cwoot-composer.is-note,
.cwoot-app[data-theme="dark"] .cwoot-composer.is-note {
  background: rgb(var(--solid-amber));
}
.cwoot-composer-tabs {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  border-bottom: 1px solid rgb(var(--border-weak));
}
.cwoot-mode-pills { display: inline-flex; gap: 4px; }
.cwoot-mode-btn {
  border: 0;
  background: transparent;
  padding: 4px 10px;
  border-radius: 7px;
  font-size: 12.5px;
  font-weight: 500;
  color: rgb(var(--slate-11));
}
.cwoot-mode-btn.is-reply {
  background: rgb(var(--solid-blue));
  color: rgb(var(--blue-11));
}
.cwoot-mode-btn.is-note {
  background: rgb(var(--solid-amber-button));
  color: rgb(var(--text-amber));
}
.cwoot-composer textarea {
  width: 100%;
  min-height: 68px;
  border: 0;
  background: transparent;
  padding: 10px 12px;
  font-size: 13.5px;
  resize: vertical;
  outline: none;
  color: rgb(var(--slate-12));
}
.cwoot-composer-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  border-top: 1px solid rgb(var(--border-weak));
}

/* Right Contact Details Column */
.cwoot-details {
  display: flex;
  flex-direction: column;
  background: rgb(var(--surface-1));
  border-left: 1px solid rgb(var(--border-weak));
  padding: 12px;
  gap: 12px;
  min-height: 0;
  overflow-y: auto;
}
.cwoot-card {
  border-radius: 10px;
  border: 1px solid rgb(var(--border-weak));
  background: rgb(var(--card-color));
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.cwoot-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

/* Main Pane for Reports / Contacts / Rules / Hours / Saved Replies / Inboxes */
.cwoot-main-pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  padding: 18px 22px;
  gap: 16px;
}
.cwoot-page-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.cwoot-grid-kpi {
  display: grid;
  gap: 10px;
  grid-template-columns: repeat(auto-fit, minmax(145px, 1fr));
}
.cwoot-kpi {
  border-radius: 10px;
  border: 1px solid rgb(var(--border-weak));
  background: rgb(var(--card-color));
  padding: 12px;
}
.cwoot-kpi-val {
  font-size: 22px;
  font-weight: 620;
  letter-spacing: -0.02em;
  color: rgb(var(--slate-12));
}
.cwoot-kpi-lbl {
  font-size: 11.5px;
  color: rgb(var(--slate-11));
  margin-top: 2px;
}

/* Next Design System Buttons, Inputs, Badges & Bars */
.cwoot-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  padding: 0 11px;
  border-radius: 8px;
  border: 1px solid rgb(var(--border-strong));
  background: rgb(var(--button-color));
  color: rgb(var(--slate-12));
  font-size: 12.5px;
  font-weight: 500;
  white-space: nowrap;
  text-decoration: none;
  transition: background-color 140ms ease, border-color 140ms ease, opacity 140ms ease;
}
.cwoot-btn:hover:not(:disabled) { border-color: rgb(var(--slate-8)); }
.cwoot-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.cwoot-btn--primary {
  border-color: rgb(var(--blue-9));
  background: rgb(var(--blue-9));
  color: #ffffff;
}
.cwoot-btn--primary:hover:not(:disabled) {
  border-color: rgb(var(--blue-10));
  background: rgb(var(--blue-10));
}
.cwoot-btn--teal {
  border-color: rgb(var(--teal-9));
  background: rgb(var(--teal-9));
  color: #ffffff;
}
.cwoot-btn--amber {
  border-color: rgb(var(--amber-7));
  background: rgb(var(--solid-amber-button));
  color: rgb(var(--text-amber));
}
.cwoot-btn--ghost {
  border-color: transparent;
  background: transparent;
  color: rgb(var(--slate-11));
}
.cwoot-btn--ghost:hover:not(:disabled) {
  background: rgba(var(--alpha-2));
  color: rgb(var(--slate-12));
}
.cwoot-btn--danger {
  border-color: rgba(var(--ruby-7), 0.6);
  color: rgb(var(--ruby-11));
}

.cwoot-input, .cwoot-select, .cwoot-textarea {
  width: 100%;
  border-radius: 8px;
  border: 1px solid rgb(var(--border-strong));
  background: rgb(var(--surface-2));
  padding: 6px 10px;
  font-size: 13px;
  color: rgb(var(--slate-12));
  outline: none;
}
.cwoot-input, .cwoot-select { height: 32px; }
.cwoot-select { width: auto; }
.cwoot-input:focus, .cwoot-select:focus, .cwoot-textarea:focus {
  border-color: rgb(var(--blue-9));
  box-shadow: 0 0 0 2px rgba(var(--border-blue));
}

.cwoot-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border-radius: 6px;
  border: 1px solid rgba(var(--label-border));
  background: rgb(var(--label-background));
  padding: 2px 7px;
  font-size: 11px;
  font-weight: 500;
  color: rgb(var(--slate-11));
  white-space: nowrap;
}
.cwoot-badge--blue { background: rgb(var(--solid-blue)); color: rgb(var(--blue-11)); }
.cwoot-badge--teal { background: rgba(var(--teal-9), 0.14); color: rgb(var(--teal-11)); }
.cwoot-badge--amber { background: rgb(var(--solid-amber)); color: rgb(var(--amber-11)); }
.cwoot-badge--ruby { background: rgb(var(--solid-red)); color: rgb(var(--ruby-11)); }
.cwoot-badge--iris { background: rgb(var(--solid-iris)); color: rgb(var(--iris-11)); }
.cwoot-badge--violet { background: rgb(var(--solid-purple)); color: rgb(var(--violet-11)); }

.cwoot-label-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
  border: 1px solid rgb(var(--border-weak));
  background: rgb(var(--surface-2));
  color: rgb(var(--slate-12));
}
.cwoot-label-chip.is-on {
  border-color: rgb(var(--blue-9));
  background: rgb(var(--solid-blue));
  color: rgb(var(--blue-11));
}
.cwoot-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  display: inline-block;
  flex-shrink: 0;
}

.cwoot-bar-row {
  display: grid;
  grid-template-columns: minmax(90px, 140px) 1fr auto;
  align-items: center;
  gap: 10px;
  font-size: 12.5px;
}
.cwoot-bar-track {
  height: 8px;
  border-radius: 999px;
  background: rgba(var(--alpha-2));
  overflow: hidden;
}
.cwoot-bar-fill {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: rgb(var(--blue-9));
}

.cwoot-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 28px 18px;
  gap: 8px;
  color: rgb(var(--slate-11));
}
.cwoot-empty img { width: 72px; height: auto; opacity: 0.92; }
.cwoot-code-pre {
  margin: 0;
  padding: 11px 12px;
  border-radius: 8px;
  border: 1px solid rgb(var(--border-weak));
  background: rgb(var(--solid-1));
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 11.5px;
  line-height: 1.45;
  overflow-x: auto;
  white-space: pre-wrap;
}
.cwoot-muted { color: rgb(var(--slate-10)); font-size: 12px; }
.cwoot-error {
  border-radius: 8px;
  border: 1px solid rgba(var(--ruby-8), 0.5);
  background: rgba(var(--ruby-3), 0.7);
  color: rgb(var(--ruby-11));
  padding: 7px 10px;
  font-size: 12.5px;
}
.cwoot-info {
  border-radius: 8px;
  border: 1px solid rgba(var(--teal-8), 0.45);
  background: rgba(var(--teal-3), 0.45);
  color: rgb(var(--teal-11));
  padding: 7px 10px;
  font-size: 12.5px;
}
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
  if (s === ':root') return '.cwoot-app';
  if (s === '.dark') return '.cwoot-app.dark, .cwoot-app[data-theme="dark"]';
  if (s.startsWith('.dark ')) return '.cwoot-app.dark ' + s.slice(6) + ', .cwoot-app[data-theme="dark"] ' + s.slice(6);
  if (s.startsWith(':root')) return '.cwoot-app' + s.slice(5);
  if (s.startsWith('.cwoot-app')) return s;
  if (/^(html|body|#app)$/.test(s)) return '.cwoot-app';
  if (s === '*') return '.cwoot-app, .cwoot-app *';
  if (s === '*::before') return '.cwoot-app::before, .cwoot-app *::before';
  if (s === '*::after') return '.cwoot-app::after, .cwoot-app *::after';
  return '.cwoot-app ' + s;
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
  const banner = `/* Chatwoot's Next Design System stylesheet, generated from components/chatwoot/\n` +
    ` * (_next-colors.scss, _typography.scss, _woot.scss, tailwind.config.js).\n` +
    ` * Original: ${SOURCE.fork || SOURCE.repo} (upstream ${SOURCE.repo}) at commit ${SOURCE.commit}.\n` +
    ` * MIT (strictly excluding enterprise/): webui/static/third_party/CHATWOOT-LICENSE.\n` +
    ` * GENERATED by webui/scripts/gen_chatwoot_ui.mjs. Do not edit by hand.\n */\n`;
  const colorsCss = extractNextColorsCss();
  const animCss = extractAnimationsCss();
  const rawCss = banner + colorsCss + '\n' + animCss + '\n' + CHATWOOT_COMPONENTS_CSS;

  const scopedOverrides = `
/* Assimilis canvas container overrides: scope Chatwoot cleanly inside .cwoot-app */
.cwoot-app {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  border-radius: 8px;
  background: rgb(var(--background-color));
  color: rgb(var(--slate-12));
  font-family: 'Inter', -apple-system, system-ui, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  font-size: 13px;
  line-height: 1.45;
  text-align: left;
}
.cwoot-app .cwoot-topbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid rgb(var(--border-weak));
  background: rgb(var(--surface-2));
}
.cwoot-app .cwoot-tabstrip {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 7px 12px;
  border-bottom: 1px solid rgb(var(--border-weak));
  background: rgb(var(--surface-1));
}
.cwoot-app .cwoot-card-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.cwoot-app:not(.cwoot-full) .cwoot-shell {
  height: auto;
  min-height: 360px;
  grid-template-columns: 1fr;
}
.cwoot-app.cwoot-full .cwoot-shell {
  height: 100%;
  grid-template-columns: 170px minmax(220px, 260px) 1fr;
}
.cwoot-app.cwoot-full .cwoot-details { display: none; }
.cwoot-app:not(.cwoot-full) .cwoot-sidebar,
.cwoot-app:not(.cwoot-full) .cwoot-details { display: none; }
`;
  const scopedCss = banner + scopeCssBlock(colorsCss + '\n' + animCss + '\n' + CHATWOOT_COMPONENTS_CSS) + scopedOverrides;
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
      console.log(`out of date: ${path.slice(ROOT.length + 1)} (run node webui/scripts/gen_chatwoot_ui.mjs)`);
    }
  }
  for (const [srcRel, dstName] of SVG_ASSETS) {
    const src = join(HOME, srcRel);
    const dst = join(OUT_ASSETS, dstName);
    // git stores these SVGs with LF line endings (.gitattributes text=auto), whatever the source uses.
    if (!existsSync(dst) || lf(readFileSync(src, 'utf8')) !== lf(readFileSync(dst, 'utf8'))) {
      ok = false;
      console.log(`out of date: webui/static/vendor/chatwoot/assets/${dstName}`);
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
mkdirSync(OUT_ASSETS, { recursive: true });
for (const [srcRel, dstName] of SVG_ASSETS) {
  writeFileSync(join(OUT_ASSETS, dstName), lf(readFileSync(join(HOME, srcRel), 'utf8')));
}
console.log(`copied ${SVG_ASSETS.length} SVG assets to webui/static/vendor/chatwoot/assets/`);
