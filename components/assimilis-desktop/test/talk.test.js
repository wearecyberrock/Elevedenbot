// Hold-to-talk rules: Right Ctrl by default (changeable), AltGr always ignored, ink only while chord held,
// tap = hands-free, chord + another key = shortcut (not the mic), wake word requires 2 hits within 1.5 s.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { createTalk, CHORDS, CTRL_LEFT, CTRL_RIGHT, ALT_LEFT, ALT_RIGHT, WIN_LEFT, SHIFT_RIGHT, MAX_MS } = require('../lib/talk');
const SPACE = 57, A = 30;

test('default hold Right Ctrl: listening starts after a moment, stops on release', () => {
  const k = createTalk();
  assert.equal(k.chord, 'rctrl');
  assert.equal(k.keyDown(CTRL_RIGHT, 0), null);
  assert.equal(k.tick(100), null);
  assert.equal(k.tick(300), 'start'); assert.equal(k.state, 'hold');
  assert.equal(k.keyUp(CTRL_RIGHT, 2000), 'stop'); assert.equal(k.state, 'idle');
});

test('Left Ctrl or AltGr never triggers default Right Ctrl, and Ctrl+Alt ignores AltGr', () => {
  const k = createTalk();
  assert.equal(k.keyDown(CTRL_LEFT, 0), null);
  assert.equal(k.tick(300), null); assert.equal(k.state, 'idle');
  assert.equal(k.keyDown(ALT_RIGHT, 310), null);
  assert.equal(k.tick(700), null); assert.equal(k.state, 'idle');
  k.keyUp(ALT_RIGHT, 800); k.keyUp(CTRL_LEFT, 810);

  // Even when configured to ctrl+alt, Windows AltGr (Left Ctrl + Right Alt) must be ignored and never latch on release.
  const ca = createTalk('ctrl+alt');
  ca.keyDown(CTRL_LEFT, 0);
  ca.keyDown(ALT_RIGHT, 2);
  assert.equal(ca.tick(400), null); assert.equal(ca.state, 'idle');
  assert.equal(ca.keyUp(ALT_RIGHT, 500), null);
  assert.equal(ca.keyUp(CTRL_LEFT, 510), null);
  assert.equal(ca.state, 'idle');
});

test('configurable chords: Ctrl+Win and Right Shift work too', () => {
  const cw = createTalk('ctrl+win');
  cw.keyDown(CTRL_LEFT, 0); cw.keyDown(WIN_LEFT, 10);
  assert.equal(cw.tick(300), 'start'); assert.equal(cw.state, 'hold');
  assert.equal(cw.keyUp(WIN_LEFT, 900), 'stop');

  const rs = createTalk();
  rs.setChord('rshift');
  assert.ok(CHORDS[rs.chord]);
  rs.keyDown(SHIFT_RIGHT, 0);
  assert.equal(rs.tick(300), 'start'); assert.equal(rs.state, 'hold');
  assert.equal(rs.keyUp(SHIFT_RIGHT, 800), 'stop');
});

test('a quick tap starts hands-free; a pause or another tap ends it', () => {
  const k = createTalk();
  k.keyDown(CTRL_RIGHT, 0);
  assert.equal(k.keyUp(CTRL_RIGHT, 120), 'start'); assert.equal(k.state, 'free');
  assert.equal(k.silence(), 'stop');
  k.keyDown(CTRL_RIGHT, 1000); k.keyUp(CTRL_RIGHT, 1100);
  assert.equal(k.state, 'free'); assert.equal(k.tapWhileFree(), 'stop');
});

test('talk chord plus another key is a shortcut, never the microphone', () => {
  const k = createTalk();
  k.keyDown(CTRL_RIGHT, 0); k.keyDown(SPACE, 50);
  assert.equal(k.tick(400), null); assert.equal(k.state, 'idle');
  k.keyUp(SPACE, 500); assert.equal(k.keyUp(CTRL_RIGHT, 510), null);
  const h = createTalk();
  h.keyDown(CTRL_RIGHT, 0); h.tick(300);
  assert.equal(h.keyDown(A, 900), 'cancel');
  assert.equal(h.keyDown(ALT_RIGHT, 950), null);
});

test('listening never runs longer than a minute; key repeat is ignored', () => {
  const k = createTalk();
  k.keyDown(CTRL_RIGHT, 0); k.keyDown(CTRL_RIGHT, 50); k.tick(300);
  assert.equal(k.tick(300 + MAX_MS), 'stop');
});

test('the key hook ships as its own replaceable file with its LGPL notice', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.deepEqual(pkg.build.asarUnpack, ['**/node_modules/uiohook-napi/**']);
  assert.equal(pkg.build.npmRebuild, false);
  const notice = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'NOTICE.md'), 'utf8');
  assert.match(notice, /libuiohook[\s\S]*GNU Lesser General Public License v3[\s\S]*github\.com\/kwhat\/libuiohook/);
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /uIOhook\.on\('keydown', \(e\) => \{/);
  assert.ok(!/fs\.\w+\([^)]*e\.keycode/.test(main));
});

test('ink draws ONLY while the chord is physically held; Esc is only taken while busy', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /if \(talk\.state === 'hold'\) inkPoint\(e\.x, e\.y\)/);
  assert.ok(!/if \(talk\.state === 'hold' \|\| talk\.state === 'free'\)/.test(main));
  assert.match(main, /if \(rect\.w < 40 \|\| rect\.h < 40\) return;/);
  assert.match(main, /The person circled this part of their screen while speaking/);
  assert.match(main, /if \(busy && !escOn\) \{ try \{ escOn = globalShortcut\.register\('Escape', escPressed\)/);
  assert.match(main, /else if \(!busy && escOn\) \{ try \{ globalShortcut\.unregister\('Escape'\)/);
});

test('wake word: off by default, requires 2 hits within 1.5 s, offline model from one local file', () => {
  const core = require('../lib/core');
  assert.equal(core.DEFAULTS.wakeWord, false);
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /net\.fetch\(pathToFileURL\(wakeModelFile\(\)\)\.toString\(\)\)/);
  assert.match(main, /buf\[0\] !== 0x1f \|\| buf\[1\] !== 0x8b/);
  assert.match(main, /wakePause\(busy\)/);
  const wakeJs = fs.readFileSync(path.join(__dirname, '..', 'app', 'wake.js'), 'utf8');
  assert.match(wakeJs, /1500/);
  assert.match(wakeJs, /rec\.on\('result'/);
  const wake = fs.readFileSync(path.join(__dirname, '..', 'app', 'wake.html'), 'utf8');
  assert.match(wake, /connect-src assimilis-model:;/);
  for (const page of ['buddy.html', 'quick.html', 'setup.html', 'overlay.html'])
    assert.ok(!fs.readFileSync(path.join(__dirname, '..', 'app', page), 'utf8').includes('unsafe-eval'), page);
  const k = createTalk(); assert.equal(k.startFree(0), 'start'); assert.equal(k.startFree(1), null);
});

test('listening pill always ends on silence or after 8s with no speech', () => {
  const overlayJs = fs.readFileSync(path.join(__dirname, '..', 'app', 'overlay.js'), 'utf8');
  assert.match(overlayJs, /8000/);
  assert.match(overlayJs, /Escape/);
  assert.match(overlayJs, /listenEl\.hidden = true/);
});

test('the character has moods and hops beside the spot it works on', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  for (const m of ['happy', 'surprised', 'concerned', 'determined', 'listening', 'speaking', 'sleepy']) assert.ok(main.includes(`mood('${m}'`) || main.includes(`'${m}'`), m);
  assert.match(main, /await hopTo\(/); assert.match(main, /hopBack\(\);/);
  assert.match(main, /if \(hopping\) return;/);
  const html = fs.readFileSync(path.join(__dirname, '..', 'app', 'buddy.html'), 'utf8');
  assert.match(html, /#buddy\[class\*="mood-"\] \{ animation: none !important; \}/);
});
