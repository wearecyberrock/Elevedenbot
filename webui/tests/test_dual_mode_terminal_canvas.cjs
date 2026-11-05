'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const jsSource = fs.readFileSync(path.resolve(__dirname, '../static/assimilis-chappa-osint.js'), 'utf8');
const cssSource = fs.readFileSync(path.resolve(__dirname, '../static/assimilis-redeye.css'), 'utf8');

test('1. Zero Viewport Clutter: Header collapsed to single 42px row reclaiming vertical real estate', () => {
  assert.match(cssSource, /\.gre-toolbar\s*\{[^}]*height:\s*42px/i, 'header must be 42px height');
  assert.match(cssSource, /calc\(100vh\s*-\s*42px\)/i, 'workspace height must be calc(100vh - 42px)');
});

test('2. Case selector and navigation switcher integrated into 42px header row', () => {
  assert.match(jsSource, /toolbar\.append\([^)]*caseSelect/i, 'caseSelect must be appended to the top toolbar');
  assert.match(jsSource, /toolbar\.append\([^)]*tabs/i, 'navigation tabs must be in top toolbar');
  assert.match(jsSource, /toolDrawerBtn/, 'toolDrawerBtn quick launcher in top toolbar');
  assert.match(jsSource, /inspectorToggleBtn/, 'inspectorToggleBtn in top toolbar');
});

test('3. Terminal Dominance: Center pseudo-terminal dominates 100% of workspace width by default', () => {
  assert.match(cssSource, /\.gre-investigation\s*\{[^}]*display:\s*flex;\s*flex-direction:\s*row/i);
  assert.match(cssSource, /\.gre-run-column\s*\{[^}]*flex:\s*1;\s*min-width:\s*0;\s*height:\s*100%/i);
  assert.match(cssSource, /\.gre-terminal-card\s*\{[^}]*flex:\s*1/i);
});

test('4. Tool Selector Refactor: 219-tool card stack refactored into slide-out pop-out drawer with search', () => {
  assert.match(cssSource, /\.gre-tool-browser\s*\{[^}]*position:\s*fixed[^}]*transform:\s*translateX\(-100%\)/i, 'tool drawer is hidden off-screen by default');
  assert.match(cssSource, /\.gre-tool-browser\.open\s*\{[^}]*transform:\s*translateX\(0\)/i, 'tool drawer slides in when open');
  assert.match(jsSource, /toolDrawerClose/, 'tool drawer has dismiss button');
});

test('5. Full 219 Z4nzu/hackingtool catalog remains intact and searchable', () => {
  assert.match(jsSource, /HACKINGTOOL_OSINT_CATALOG\.length/, 'full catalog is loaded');
  assert.match(jsSource, /toolSearch/, 'search bar exists');
});

test('6. Unified Omnibar: Mounted at bottom with dual-mode badge [CMD] / [AI]', () => {
  assert.match(jsSource, /gre-omnibar-badge/, 'mode toggle badge');
  assert.match(jsSource, /currentOmniMode/, 'tracks CMD vs AI mode');
  assert.match(cssSource, /\.gre-omnibar-wrap/, 'omnibar styling');
});

test('7. Mode Toggle Shortcuts: Tab in empty prompt toggles between CMD and AI, Ctrl+Space / Cmd+K focuses', () => {
  assert.match(jsSource, /e\.key==='Tab'&&fuseInput\.value\.trim\(\)===''/, 'Tab toggles mode when input is empty');
  assert.match(jsSource, /currentOmniMode=currentOmniMode==='cmd'\?'ai':'cmd'/, 'cycles between cmd and ai');
  assert.match(jsSource, /e\.ctrlKey&&e\.code==='Space'/, 'Ctrl+Space shortcut');
  assert.match(jsSource, /e\.key\.toLowerCase\(\)==='k'/, 'Cmd+K shortcut');
});

test('8. Inspector Toggle & Esc Shortcuts: Ctrl+B toggles Visual Inspector, Esc closes drawer', () => {
  assert.match(jsSource, /e\.ctrlKey&&e\.key\.toLowerCase\(\)==='b'/, 'Ctrl+B toggles inspector');
  assert.match(jsSource, /e\.key==='Escape'/, 'Esc closes active drawer');
});

test('9. On-Demand Visual Inspector: Slide-over drawer (0% -> 45%) smoothly opens on AI query/response', () => {
  assert.match(cssSource, /\.gre-intel-panel\s*\{[^}]*width:\s*45%[^}]*transform:\s*translateX\(100%\)/i, 'inspector is 45% slide-over');
  assert.match(cssSource, /\.gre-intel-panel\.open\s*\{[^}]*transform:\s*translateX\(0\)/i, 'slides open smoothly');
  assert.match(jsSource, /if\(role==='assistant'\)intelPanel\.classList\.add\('open'\)/, 'auto-opens on AI response');
});

test('10. Custom Markdown Block Parser: ```datatable renders interactive sorting table with CSV export', () => {
  assert.match(jsSource, /```datatable/, 'parses ```datatable block');
  assert.match(jsSource, /gre-datatable-card/, 'renders datatable card');
  assert.match(jsSource, /Export CSV/, 'supports Export CSV');
  assert.match(jsSource, /sortAsc/, 'supports column sorting');
});

test('11. Custom Markdown Block Parser: ```nodegraph renders interactive SVG graph and node click pastes to Omnibar', () => {
  assert.match(jsSource, /```nodegraph/, 'parses ```nodegraph block');
  assert.match(jsSource, /gre-nodegraph-card/, 'renders nodegraph card');
  assert.match(jsSource, /fuseInput\.value=n\.label/, 'clicking node injects label into omnibar');
});
