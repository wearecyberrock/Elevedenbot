'use strict';
// Browser-free checks for the HES page, its PWA files, the tools registry, the menu rule and nginx.
// Runs anywhere with node >= 18: node --test webui/tests/test_hes_static.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const web = path.resolve(__dirname, '..');
const dep = path.join(web, 'deployment');
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');

test('changed scripts parse', () => {
 for (const file of [path.join(dep, 'hes.js'), path.join(dep, 'app.js'), path.join(web, 'static', 'assimilis-notes.js'), path.join(__dirname, 'test_hes_ui.cjs'), path.join(__dirname, 'test_assimilis_shell.cjs'), path.join(__dirname, 'fixtures', 'hes_fixture.cjs')]) {
  const r = spawnSync(process.execPath, ['--check', file], {encoding: 'utf8'});
  assert.equal(r.status, 0, file + '\n' + r.stderr);
 }
});

test('hes.html has no inline script, style or handlers and only same-origin resources', () => {
 const html = read(dep, 'hes.html');
 for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {assert.match(m[1], /\bsrc="\/hes\.js\?v=[a-z0-9.-]+"/); assert.equal(m[2].trim(), '', 'inline script body');}
 assert.doesNotMatch(html, /<style\b/i);
 assert.doesNotMatch(html, /\sstyle\s*=/i);
 assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
 assert.doesNotMatch(html, /javascript:/i);
 for (const m of html.matchAll(/\b(?:src|href)="([^"]*)"/g)) assert.match(m[1], /^\/[a-z0-9-]*(\.[a-z]+)?$|^\/hes\.js\?v=[a-z0-9.-]+$|^\/assimilis-app$/, 'same-origin path: ' + m[1]);
 assert.match(html, /<link rel="manifest" href="\/hes\.webmanifest">/);
 assert.match(html, /<link rel="stylesheet" href="\/hes\.css">/);
 // Every id the script looks up exists in the page (or is created by the script itself).
 const js = read(dep, 'hes.js');
 const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
 const created = new Set(['reminders-slot','notifications-slot','alerts-state','confirm-typed', 'settings-save', 'status-window', 'player-name', 'level-value', 'overall-rank', 'total-power', 'coins', 'ap', 'daily-quest', 'recent-feed']);
 for (const m of js.matchAll(/\$\('([a-z0-9-]+)'\)/g)) assert.ok(ids.has(m[1]) || created.has(m[1]), 'missing element #' + m[1]);
});

test('hes.js never parses server text as HTML and calls only contract routes', () => {
 const js = read(dep, 'hes.js');
 for (const banned of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function', 'setAttribute(\'style\'']) assert.ok(!js.includes(banned), banned);
 assert.equal((js.match(/localStorage\./g)||[]).length,2,'storage confined to preference wrappers');
 assert.match(js,/localStorage\.getItem\(prefKey\(suffix\)\)/);
 assert.match(js,/localStorage\.setItem\(prefKey\(suffix\), value\)/);
 const urls = [...js.matchAll(/https?:\/\/[^\s'"]+/g)].map(m => m[0]);
 assert.deepEqual([...new Set(urls)], ['http://www.w3.org/2000/svg'], 'only the SVG namespace');
 const heads = new Set([...js.matchAll(/'hes\/([a-z-]+)/g)].map(m => m[1]));
 // The contract is the server itself: every route the page calls is handled by the HES API.
 const apiSrc = read(web, '..', 'controlplane', 'hes_api.py');
 for (const h of heads) assert.ok(apiSrc.includes("'" + h + "'"), 'route not served by controlplane/hes_api.py: ' + h);
 for (const need of ['status', 'profile', 'onboarding', 'stats', 'events', 'log', 'modules', 'missions', 'abilities', 'backlog', 'settings', 'export', 'delete', 'redeem']) assert.ok(heads.has(need), 'route unused: ' + need);
 assert.match(js, /\/assimilis-api\/v1\//);
 assert.match(js, /location\.replace\('\/assimilis-login'\)/);
 assert.match(js, /prefers-reduced-motion/);
 for (const w of ['bar', 'heatmap', 'streak', 'gauge', 'split', 'quiz', 'checkin']) assert.match(js, new RegExp('\\b' + w + '\\(m, s\\)'), 'widget ' + w);
});

test('hes.css is self-contained and respects reduced motion', () => {
 const css = read(dep, 'hes.css');
 assert.doesNotMatch(css, /@import|url\(\s*['"]?(https?:)?\/\//i);
 assert.match(css, /prefers-reduced-motion:\s*reduce/);
 for (const r of ['e', 'd', 'c', 'b', 'a', 's', 'ss', 'sss', 'ex', 'national', 'monarch']) assert.match(css, new RegExp('\\.rank-' + r + '\\b'), 'rank colour ' + r);
});

function png(file) {
 const b = fs.readFileSync(file);
 assert.deepEqual([...b.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], 'PNG signature ' + file);
 assert.equal(b.subarray(12, 16).toString('latin1'), 'IHDR');
 return {w: b.readUInt32BE(16), h: b.readUInt32BE(20), size: b.length};
}
test('manifest and icons install as an app', () => {
 const m = JSON.parse(read(dep, 'hes.webmanifest'));
 assert.equal(m.name, 'HES — Human Efficiency System'); assert.equal(m.short_name, 'HES');
 assert.equal(m.start_url, '/hes'); assert.equal(m.scope, '/hes'); assert.equal(m.display, 'standalone');
 assert.match(m.theme_color, /^#[0-9a-f]{6}$/i); assert.match(m.background_color, /^#[0-9a-f]{6}$/i);
 for (const icon of m.icons) {
  const file = path.join(dep, icon.src.slice(1));
  assert.ok(fs.existsSync(file), icon.src);
  assert.ok(fs.statSync(file).size < 256 * 1024, icon.src + ' under 256 KB');
  if (icon.type === 'image/png') {const p = png(file); assert.equal(icon.sizes, p.w + 'x' + p.h);}
 }
 assert.ok(m.icons.some(i => i.sizes === '192x192') && m.icons.some(i => i.sizes === '512x512') && m.icons.some(i => i.type === 'image/svg+xml'));
 const svg = read(dep, 'hes-icon.svg');
 assert.match(svg, /^<svg[^>]+xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
 assert.doesNotMatch(svg, /<script|on[a-z]+=|href="http/i);
});

test('tools registry lists HES at /hes', () => {
 const tools = JSON.parse(read(web, 'static', 'assimilis-tools.json')).tools;
 const hes = tools.find(t => t.id === 'hes');
 assert.equal(hes.url, '/hes'); assert.equal(hes.name, 'HES');
 assert.equal(new Set(tools.map(t => t.id)).size, tools.length, 'unique ids');
});

test('Quantgent stays external (AGENTS.md rule 1) and nginx keeps its single-segment redirect', () => {
 const tools = JSON.parse(read(web, 'static', 'assimilis-tools.json')).tools;
 assert.equal(tools.find(t => t.id === 'quantgent'), undefined);
 assert.match(read(dep, 'assimilis-nginx-site.conf'), /location = \/quantgent \{ return 302 \/assimilis\/quantgent\/; \}/);
});

test('tools menu links only preview/live tools with a same-origin single-segment url', () => {
 const tools = JSON.parse(read(web, 'static', 'assimilis-tools.json')).tools;
 // One path segment, with a trailing slash for apps mounted under their own prefix (/opencode/).
 const isSingleSegmentUrl = u => typeof u === 'string' && /^\/[a-z0-9-]+\/?$/.test(u);
 for (const t of tools) {
  assert.ok(['preview', 'live'].includes(t.status), t.id + ' status: ' + t.status);
  if ('url' in t) assert.ok(isSingleSegmentUrl(t.url), t.id + ' url: ' + t.url);
  else assert.ok(typeof t.action === 'string' && /^[a-z0-9-]+$/.test(t.action), t.id + ' action');
 }
 for (const [u, want] of [
  ['/wahgwan', true], ['/hes', true], ['/ok-live', true],
  ['https://evil.example', false], ['//x', false], ['javascript:alert(1)', false],
  ['/a/b', false], ['/opencode/', true], ['/a//', false], ['/x?next=//evil', false], ['/Evil', false], ['/', false],
  [{toString: () => '/x'}, false], ['/x\n', false],
 ]) assert.equal(isSingleSegmentUrl(u), want, JSON.stringify(u));
});

test('nginx serves /hes and its assets with the Wha Gwan CSP plus manifest-src', () => {
 const conf = read(dep, 'assimilis-nginx-site.conf');
 const block = name => {const m = new RegExp('location = ' + name.replace(/[.]/g, '\\.') + ' \\{([\\s\\S]*?)\\n    \\}|location = ' + name.replace(/[.]/g, '\\.') + ' \\{([^\\n]*)\\}').exec(conf); assert.ok(m, 'location ' + name); return m[1] || m[2];};
 assert.match(block('/hes/'), /return 302 \/hes;/);
 const page = block('/hes'), wahgwan = block('/wahgwan');
 assert.match(page, /alias \/opt\/assimilis\/server\/deployment\/hes\.html;/);
 const csp = s => /Content-Security-Policy "([^"]+)"/.exec(s)[1];
 assert.match(csp(page), /manifest-src 'self'/);
 assert.match(csp(page), /img-src 'self' data:/);
 assert.match(csp(page), /media-src 'self' data: blob:/);                       // HES voice replies play audio
 assert.equal(csp(page).replace(" manifest-src 'self';", '').replace(" media-src 'self' data: blob:;", ''), csp(wahgwan),
   'same CSP as Wha Gwan apart from manifest-src and media-src');
 for (const h of ['Cache-Control "no-store"', 'X-Frame-Options "DENY"', 'Referrer-Policy "no-referrer"', 'default_type text/html', 'return 308']) assert.ok(page.includes(h), h);
 for (const asset of ['hes.css', 'hes.js', 'hes.webmanifest', 'hes-192.png', 'hes-512.png', 'hes-icon.svg']) {
  const b = block('/' + asset);
  assert.match(b, new RegExp('alias /opt/assimilis/server/deployment/' + asset.replace('.', '\\.') + ';'));
  assert.ok(fs.existsSync(path.join(dep, asset)), asset);
 }
 assert.match(block('/hes.webmanifest'), /default_type application\/manifest\+json;/);
 assert.ok(conf.indexOf('location = /hes ') < conf.indexOf('location / { return 404; }'));
});

test('dashboard rail links to HES only after hes/status succeeds', () => {
 const html = read(dep, 'app.html'), js = read(dep, 'app.js');
 assert.match(html, /<a class="sidebar-link" id="hes-link" href="\/hes" target="_blank" rel="noopener" hidden>HES · Life stats<\/a>/);
 assert.match(js, /api\('hes\/status'\)\.then\(\(\) => \{\$\('hes-link'\)\.hidden = false;\}, \(\) => \{\}\)/);
});

test('Wha Gwan has a Connections view that reads the integrations map and saves keys through the tool-key route', () => {
 const html = read(dep, 'wahgwan.html'), js = read(dep, 'wahgwan.js');
 assert.match(html, /data-view="connections"/);
 assert.match(html, /<div id="connections" class="connections"><\/div>/);
 assert.match(js, /roleViews=\{staff:\['inbox','handoffs'\],client:\[[^\]]*'connections'/);
 assert.match(js, /api\('assimilis\/agent\/integrations'\)/);
 assert.match(js, /api\('assimilis\/agent\/tool-keys', 'POST', \{name: item\.keys\[i\], key: values\[i\]\}\)/);
 assert.doesNotMatch(js, /innerHTML/);
});

test('Get started shows the connection cards in a scroll-snap rail fed by the integrations map', () => {
 const html = read(dep, 'wahgwan.html'), js = read(dep, 'wahgwan.js'), css = read(dep, 'wahgwan.css');
 assert.match(html, /<div id="start-connections" class="connection-sections"/);
 assert.match(js, /if\(view==='start'\)renderConnectionCards\('start-connections'\);/);
 assert.match(css, /\.connection-sections\{display:flex/);
});

test('every Wha Gwan menu view has a CSS rule that shows it', () => {
 const html = read(dep, 'wahgwan.html'), css = read(dep, 'wahgwan.css');
 const views = [...html.matchAll(/<button type="button" data-view="([a-z]+)"/g)].map(m => m[1]);
 for (const view of views) assert.match(css, new RegExp('body\\[data-view=' + view + '\\] \\.view\\[data-for=' + view + '\\]'), view + ' has no display rule');
});

test('AI model (Hermes engine) and Memory live in Wha Gwan; the dashboard links to the keys there', () => {
 const html = read(dep, 'wahgwan.html'), js = read(dep, 'wahgwan.js'), app = read(dep, 'app.js');
 for (const view of ['ai', 'memory']) {
  assert.match(html, new RegExp('data-view="' + view + '"'));
  assert.match(html, new RegExp('data-for="' + view + '"'));
 }
 assert.match(js, /client:\[[^\]]*'connections','ai','memory','tools','channel','settings'\]/);
 assert.match(js, /api\('assimilis\/agent\/keys', 'POST', \{provider, key, label: label\.value\.trim\(\)\}\)/);
 assert.match(js, /'assimilis\/agent\/keys\/' \+ provider \+ '\/' \+ key\.slot \+ '\/use'/);
 assert.match(js, /api\('assimilis\/memory\/' \+ id \+ '\/' \+ action, 'POST', \{\}\)/);
 assert.match(app, /manage\.href = '\/wahgwan#ai'/);
 assert.doesNotMatch(app, /api\('credentials\/' \+ v, 'POST'/, 'keys are saved in Wha Gwan, not the dashboard');
});

test('fixture follows the contract: 409 before onboarding, profile after', () => {
 const {createApi} = require('./fixtures/hes_fixture.cjs');
 const api = createApi({onboarded: false});
 assert.equal(api.handle('GET', 'hes/profile').status, 409);
 assert.equal(api.handle('POST', 'hes/onboarding', '', {answers: {name: 'X'}}).status, 200);
 const p = api.handle('GET', 'hes/profile').data.profile;
 for (const key of ['onboarded', 'user', 'level', 'xp', 'xp_next', 'ap', 'coins', 'rank', 'power', 'branches', 'abilities', 'titles', 'streaks', 'today', 'recent']) assert.ok(key in p, key);
 assert.equal(api.handle('POST', 'hes/log', '', {text: 'did 20 pushups'}).status, 201);
 assert.equal(api.handle('POST', 'hes/log', '', {text: 'studied'}).status, 202);
 assert.equal(createApi({forbidden: true}).handle('GET', 'hes/status').status, 403);
 assert.equal(createApi({anonymous: true}).handle('GET', 'me').status, 401);
});
