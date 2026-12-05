// Assimilis Desktop: settings, which pages may load, how the character moves, and the safety of the bridge.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const core = require('../lib/core');

const ROOT = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('the Assimilis address is an https origin only (http just on this machine)', () => {
  assert.equal(core.normaliseOrigin('assimilis.example.com/assimilis/?x=1'), 'https://assimilis.example.com');
  assert.equal(core.normaliseOrigin('https://a.example:8443/path'), 'https://a.example:8443');
  assert.equal(core.normaliseOrigin('http://localhost:8787'), 'http://localhost:8787');
  assert.equal(core.normaliseOrigin('http://assimilis.example.com'), '');
  assert.equal(core.normaliseOrigin('https://user:pw@a.example'), '');
  assert.equal(core.normaliseOrigin('javascript:alert(1)'), '');
  assert.equal(core.normaliseOrigin('file:///etc/passwd'), '');
  assert.equal(core.worldUrl('a.example'), 'https://a.example/assimilis/');
});

test('the World window only shows the owner\'s server; other links go to the browser', () => {
  assert.ok(core.isSameOrigin('https://a.example/assimilis/', 'https://a.example'));
  assert.ok(!core.isSameOrigin('https://a.example.evil.com/', 'https://a.example'));
  assert.ok(!core.isSameOrigin('http://a.example/', 'https://a.example'));
  assert.ok(!core.isSameOrigin('https://a.example/', ''));
  assert.ok(core.isExternalLink('https://wa.me/1876'));
  assert.ok(!core.isExternalLink('file:///C:/Windows'));
  assert.ok(!core.isExternalLink('javascript:void 0'));
});

test('the character drifts beside the cursor, never under it, and stays on screen', () => {
  const area = { x: 0, y: 0, width: 1920, height: 1080 };
  let pos = { x: 0, y: 0 };
  for (let i = 0; i < 200; i++) pos = core.followStep(pos, { x: 500, y: 400 }, 112, area);
  assert.deepEqual(pos, { x: 522, y: 422, settled: true });
  pos = { x: 0, y: 0 };
  for (let i = 0; i < 200; i++) pos = core.followStep(pos, { x: 1910, y: 1075 }, 112, area);
  assert.ok(pos.x + 112 <= 1920 && pos.y + 112 <= 1080);
  assert.ok(pos.x + 112 < 1910 && pos.y + 112 < 1075);                 // flipped to the other side of the pointer
  const one = core.followStep({ x: 0, y: 0 }, { x: 500, y: 400 }, 112, area);
  assert.ok(one.x > 0 && one.x < 522 && !one.settled);                  // eases, does not jump
});

test('the quick box opens by the cursor inside the screen', () => {
  const area = { x: 0, y: 0, width: 1280, height: 720 };
  assert.deepEqual(core.quickBoxPosition({ x: 640, y: 300 }, 460, 132, area), { x: 410, y: 328 });
  assert.deepEqual(core.quickBoxPosition({ x: 5, y: 710 }, 460, 132, area), { x: 0, y: 588 });
});

test('settings survive a restart and bad values fall back to safe defaults', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'assimilis-desktop-'));
  const file = path.join(dir, 'settings.json');
  assert.deepEqual(core.loadSettings(file), core.DEFAULTS);
  core.saveSettings(file, { origin: 'a.example', size: 'large', follow: false, position: { x: 10.4, y: 20 }, extra: 'dropped' });
  const back = core.loadSettings(file);
  assert.deepEqual(back, { origin: 'https://a.example', size: 'large', follow: false, visible: true, look: 'classic', fishVoice: '', position: { x: 10, y: 20 }, quickAnchor: null, shortcuts: null, deviceId: '', speakAll: true, voiceV: 2, fullAuto: false, updateMode: 'auto', skipVersion: '', handsMode: 'auto', handsV: 2, allowExplicit: true, visualPanels: true, voicePersona: 'jarvis-uk', brain: '', local: null, talkHold: true, talkChord: 'rctrl', hideFromCapture: false, wakeWord: false, welcomed: false, muteWhileTalking: false, autoHide: false, openAtLogin: true, autoListen: false, lastBriefing: '', offlineSpeech: false, allowApps: [] });
  // Older settings had typed answers silent: they become spoken once; a choice made since is kept.
  assert.equal(core.cleanSettings({ speakAll: false }).speakAll, true);
  assert.equal(core.cleanSettings({ speakAll: false, voiceV: 2 }).speakAll, false);
  fs.writeFileSync(file, '{"origin":"http://evil.example","size":"huge","follow":"yes"}');
  assert.deepEqual(core.loadSettings(file), core.DEFAULTS);
  fs.writeFileSync(file, 'not json');
  assert.deepEqual(core.loadSettings(file), core.DEFAULTS);
  assert.equal(core.sizeOf('small'), 72); assert.equal(core.sizeOf('nope'), 112);
  assert.equal(core.cleanQuestion('  hi\u0000 '), 'hi');
  assert.equal(core.cleanQuestion('x'.repeat(30000)).length, 20000);
});

test('windows are locked down: no Node in pages, the World gets no bridge, local pages have a strict CSP', () => {
  const main = read('main.js');
  assert.match(main, /contextIsolation: true, sandbox: true, nodeIntegration: false/);
  assert.match(main, /webPreferences: webPrefs\(\{ partition: PARTITION \}\)/);         // World: no preload
  assert.ok(!/nodeIntegration: true|contextIsolation: false|webSecurity: false/.test(main));
  assert.match(main, /setWindowOpenHandler/);
  assert.match(main, /will-navigate/);
  assert.match(main, /url\.startsWith\('file:\/\/'\)/);                                   // IPC only from local pages
  assert.match(main, /window\.AssimilisWorld\.ask\(\$\{JSON\.stringify\(text\)\}/);                 // text reaches the World as data
  for (const page of ['app/buddy.html', 'app/quick.html', 'app/setup.html', 'app/overlay.html']) {
    const html = read(page);
    assert.match(html, /Content-Security-Policy" content="default-src 'none'; script-src 'self'/, page);
    assert.ok(!/<script>(?!<\/script>)/.test(html) && !/\son[a-z]+="/.test(html), page + ': no inline script');
  }
  const preload = read('preload.js');
  assert.ok(!/require\('(fs|child_process|path|os)'\)/.test(preload));
  assert.match(preload, /contextBridge\.exposeInMainWorld\('assimilisDesktop'/);
});

test('the character is the shared brand buddy, not a copy, and no third-party agent code is in the app', () => {
  const sync = require('../scripts/sync-brand');
  assert.ok(sync.FILES.includes('assimilis-buddy.js') && sync.FILES.includes('assimilis-app-icon-64.png'));
  assert.equal(sync.APP_ICON, 'assimilis-app-icon-512.png');                                  // the reference icon, not a logo frame
  assert.ok(!sync.FILES.some((f) => /mascot/.test(f)));                                     // no mascot
  assert.ok(fs.existsSync(path.join(sync.SRC, 'assimilis-buddy.js')));
  assert.ok(fs.statSync(path.join(ROOT, 'build', 'icon.png')).size > 10000);                // a real 512px installer icon
  // The character is the owner's pure Roamies Companion (wearecyberrock/clean-r-2, MIT; owner, 2026-12-04), not the
  // eye ("No eye, no mascot", AGENTS.md): the Roamies engine loads first, then buddy.js boots it.
  const buddyHtml = read('app/buddy.html');
  assert.match(buddyHtml, /roamies\/core\.js[\s\S]*roamies\/12-sidekick\.js[\s\S]*buddy\.js/);
  assert.ok(!/eye\.js|tentacle/i.test(buddyHtml));
  assert.match(fs.readFileSync(path.join(ROOT, '..', 'roamies', 'LICENSE'), 'utf8'), /^MIT License/);
  const pkg = JSON.parse(read('package.json'));
  assert.deepEqual(Object.keys(pkg.dependencies || {}).sort(), ['@anthropic-ai/sdk', 'uiohook-napi', 'vosk-browser']);   // Claude SDK + key hook + wake word
  assert.equal(pkg.dependencies['@anthropic-ai/sdk'], '1.8.0');
  assert.equal(pkg.dependencies['uiohook-napi'], '1.5.5');                                   // pinned
  assert.equal(pkg.dependencies['vosk-browser'], '0.0.8');
  assert.deepEqual(Object.keys(pkg.devDependencies).sort(), ['electron', 'electron-builder']);
  assert.equal(pkg.build.win.artifactName, 'Assimilis-Setup.${ext}');                         // the download link's file name
  assert.equal(pkg.build.publish, null);                                                     // CI publishes, not the builder
  assert.ok(fs.existsSync(path.join(ROOT, 'package-lock.json')));
  const all = ['main.js', 'preload.js', 'lib/core.js', 'lib/brain.js', 'lib/hands.js', '../server/static/brand/assimilis-eye.js', 'app/buddy.js', 'app/quick.js', 'app/setup.js'].map(read).join('\n');
  assert.ok(!/gg-agent|AGPL/i.test(all));                                                   // Roamies is the owner's own MIT code
});

test('shortcuts: Ctrl+Shift+Space by default, the owner can change them, bad ones are refused', () => {
  assert.equal(core.SHORTCUTS.ask, 'CommandOrControl+Shift+Space');
  assert.ok(core.isShortcut('CommandOrControl+Shift+K') && core.isShortcut('Alt+F9') && core.isShortcut('Ctrl+Shift+Space'));
  assert.ok(!core.isShortcut('Ctrl+A+S+K'));                 // a chord of letters is not a global shortcut
  assert.ok(!core.isShortcut('Space') && !core.isShortcut('Shift+Shift+A') && !core.isShortcut('Hyper+A'));
  const s = core.cleanSettings({ shortcuts: { ask: 'Alt+Shift+K', talk: 'nonsense', extra: 'Ctrl+X' } });
  assert.deepEqual(s.shortcuts, { ask: 'Alt+Shift+K' });
  assert.deepEqual(core.effectiveShortcuts(s), Object.assign({}, core.SHORTCUTS, { ask: 'Alt+Shift+K' }));
});

test('the quick box stays where it was dragged and grows upwards; else it opens under the cursor', () => {
  const area = { x: 0, y: 0, width: 1366, height: 728 };
  assert.deepEqual(core.quickBoxPlace({ x: 300, bottom: 700 }, { x: 5, y: 5 }, 460, 132, area), { x: 300, y: 568 });
  assert.deepEqual(core.quickBoxPlace({ x: 300, bottom: 700 }, { x: 5, y: 5 }, 460, 400, area), { x: 300, y: 300 });
  assert.deepEqual(core.quickBoxPlace(null, { x: 683, y: 300 }, 460, 132, area), { x: 453, y: 328 });
  assert.deepEqual(core.quickBoxPlace({ x: 5000, bottom: 9000 }, { x: 0, y: 0 }, 460, 132, area), { x: 906, y: 596 });
  const back = core.cleanSettings({ quickAnchor: { x: 10.2, bottom: 600 } });
  assert.deepEqual(back.quickAnchor, { x: 10, bottom: 600 });
});

test('provider errors are explained in plain words', () => {
  assert.match(core.friendlyError("API error: Error code: 401 - {'error': {'message': 'Your API key has expired.', 'code': 'expired_secret_key'}}", 'voice'), /has expired\. Renew it in World > Settings > Providers/);
  assert.match(core.friendlyError('Error code: 401 invalid_api_key', 'answers'), /was refused/);
  assert.match(core.friendlyError('429 insufficient_quota'), /out of quota/);
  assert.match(core.friendlyError('connect ECONNREFUSED 127.0.0.1:11434'), /local model is running/);
});

test('the quick box has a close button, a drag bar, and the answer above the input', () => {
  const html = read('app/quick.html');
  assert.ok(html.indexOf('id="answer"') < html.indexOf('id="form"'));
  assert.match(html, /id="close" aria-label="Close"/);
  assert.match(read('app/quick.css'), /#head \{[^}]*-webkit-app-region: drag/);
  assert.match(read('main.js'), /quickWin\.setBounds\(\{ x, y: Math\.max\(area\.y, bottom - height\)/);
});

test('"always allow in this app" is remembered, but never for protected apps', () => {
  const s = core.cleanSettings({ allowApps: ['Chrome', 'cmd', 'EXCEL', 'Bitwarden', 42] });
  assert.deepEqual(s.allowApps, ['chrome', 'excel']);
});

test('command-line flags map to the same actions as the shortcuts (for Linux on Wayland)', () => {
  const core = require('../lib/core');
  assert.strictEqual(core.cliAction(['/usr/bin/assimilis-desktop', '--talk']), 'talk');
  assert.strictEqual(core.cliAction(['x', '--summon']), 'buddy');
  assert.strictEqual(core.cliAction(['x', '--ask']), 'ask');
  assert.strictEqual(core.cliAction(['x', '--list']), 'list');
  assert.strictEqual(core.cliAction(['x', '--panel']), 'panel');
  assert.strictEqual(core.cliAction(['x', '--nope']), '');
  assert.strictEqual(core.cliAction(['x', '__proto__', 'toString']), '');
  assert.strictEqual(core.cliAction(null), '');
  for (const act of Object.values(core.CLI_FLAGS)) assert.ok(core.SHORTCUTS[act], act + ' is a shortcut action too');
  const src = fs.readFileSync(require('path').join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(src, /app\.on\('second-instance', \(e, argv\) => \{ if \(!runCliFlag\(argv\)\) showQuick\(false\); \}\);/);
  assert.match(src, /if \(talk\.state === 'free'\) talkAction\(talk\.tapWhileFree\(\)\);/);   // --talk again sends
});

test('the helper is called Assimilis, never Jarvis, wherever a person can see it', () => {
  const core = require('../lib/core');
  const brain = require('../lib/brain');
  assert.ok(!/jarvis/i.test(Object.values(core.SHORTCUT_LABELS).join(' ')));
  assert.ok(!/jarvis/i.test(Object.values(brain.PERSONAS).map((p) => p.label).join(' ')));
  assert.ok(!/jarvis/i.test(brain.SYSTEM || ''));
  const src = fs.readFileSync(require('path').join(__dirname, '..', 'main.js'), 'utf8');
  for (const m of src.matchAll(/(?:label|caption): '([^']*)'/g)) assert.ok(!/jarvis/i.test(m[1]), m[1]);
  assert.ok(!/'Jarvis here/.test(src));
});

// Open Higgsfield's own app, carried by the runtime and started beside the World's server (lib/localserver.js).
test('the runtime can carry Open Higgsfield, and each server gets only what it needs', () => {
  const localServer = require('../lib/localserver.js');
  const fs = require('fs'), os = require('os'), path = require('path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'assimilis-rt-'));
  assert.equal(localServer.higgsfieldAvailable(dir), false);
  fs.mkdirSync(localServer.higgsfieldDir(dir), { recursive: true });
  fs.writeFileSync(path.join(localServer.higgsfieldDir(dir), 'server.js'), '');
  assert.equal(localServer.higgsfieldAvailable(dir), true);
  const base = { PATH: '/usr/bin', NODE_OPTIONS: '--inspect', OPEN_HIGGSFIELD_READ_WRITE_TOKEN: 'x', ASSIMILIS_OPEN_HIGGSFIELD_PROXY: '1' };
  const app = localServer.higgsfieldEnv(base, 8942, 8941);
  assert.equal(app.ELECTRON_RUN_AS_NODE, '1');
  assert.equal(app.HOSTNAME, '127.0.0.1');
  assert.equal(app.PORT, '8942');
  assert.equal(app.HF_API_BASE_URL, 'http://127.0.0.1:8941/api/public/higgsfield');   // its runs go to the World here
  assert.equal(app.NODE_OPTIONS, undefined);
  assert.equal(app.OPEN_HIGGSFIELD_READ_WRITE_TOKEN, undefined);
  const withApp = localServer.serverEnv(base, dir, '/data', 8941, 'darwin', 8942);
  assert.equal(withApp.ASSIMILIS_OPEN_HIGGSFIELD_PORT, '8942');
  assert.equal(withApp.ASSIMILIS_OPEN_HIGGSFIELD_PROXY, '1');
  assert.equal(withApp.ASSIMILIS_WORLD_PUBLIC_BASE, '/');
  const without = localServer.serverEnv(base, dir, '/data', 8941, 'darwin', 0);
  assert.equal(without.ASSIMILIS_OPEN_HIGGSFIELD_PROXY, undefined);   // never inherited from the shell
  assert.equal(without.ASSIMILIS_OPEN_HIGGSFIELD_PORT, undefined);
  fs.rmSync(dir, { recursive: true, force: true });
});
