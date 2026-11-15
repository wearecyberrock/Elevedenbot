// Hold-to-talk rules: hold = talk until release; tap = hands-free; chord + another key = a shortcut, not the mic.
const test = require('node:test');
const assert = require('node:assert');
const { createTalk, MAX_MS } = require('../lib/talk');
const CTRL = 29, ALT = 56, SPACE = 57, A = 30;

test('hold Ctrl+Alt: listening starts after a moment, stops on release', () => {
  const k = createTalk();
  assert.equal(k.keyDown(CTRL, 0), null); assert.equal(k.keyDown(ALT, 10), null);
  assert.equal(k.tick(100), null);
  assert.equal(k.tick(300), 'start'); assert.equal(k.state, 'hold');
  assert.equal(k.keyUp(ALT, 2000), 'stop'); assert.equal(k.state, 'idle');
});

test('a quick tap starts hands-free; a pause or another tap ends it', () => {
  const k = createTalk();
  k.keyDown(CTRL, 0); k.keyDown(ALT, 5);
  assert.equal(k.keyUp(ALT, 120), 'start'); assert.equal(k.state, 'free');
  k.keyUp(CTRL, 130);
  assert.equal(k.silence(), 'stop');
  k.keyDown(CTRL, 1000); k.keyDown(ALT, 1005); k.keyUp(ALT, 1100);
  assert.equal(k.state, 'free'); assert.equal(k.tapWhileFree(), 'stop');
});

test('Ctrl+Alt plus another key is a shortcut, never the microphone', () => {
  const k = createTalk();
  k.keyDown(CTRL, 0); k.keyDown(ALT, 5); k.keyDown(SPACE, 50);
  assert.equal(k.tick(400), null); assert.equal(k.state, 'idle');
  k.keyUp(SPACE, 500); assert.equal(k.keyUp(ALT, 510), null);       // releasing after a shortcut is not a tap
  const h = createTalk();
  h.keyDown(CTRL, 0); h.keyDown(ALT, 5); h.tick(300);
  assert.equal(h.keyDown(A, 900), 'cancel');                         // a letter mid-hold cancels listening
});

test('listening never runs longer than a minute; key repeat is ignored', () => {
  const k = createTalk();
  k.keyDown(CTRL, 0); k.keyDown(ALT, 0); k.keyDown(ALT, 50); k.tick(300);
  assert.equal(k.tick(300 + MAX_MS), 'stop');
});

test('the key hook ships as its own replaceable file with its LGPL notice', () => {
  const fs = require('fs'); const path = require('path');
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.deepEqual(pkg.build.asarUnpack, ['**/node_modules/uiohook-napi/**']);
  assert.equal(pkg.build.npmRebuild, false);                                                 // ready-built for every system
  const notice = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'NOTICE.md'), 'utf8');
  assert.match(notice, /libuiohook[\s\S]*GNU Lesser General Public License v3[\s\S]*github\.com\/kwhat\/libuiohook/);
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /uIOhook\.on\('keydown', \(e\) => \{/);
  assert.ok(!/fs\.\w+\([^)]*e\.keycode/.test(main));                                       // key codes are never stored
});

test('circle while talking and Esc: the circled part goes with your words; Esc is only taken while busy', () => {
  const fs = require('fs'); const path = require('path');
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /if \(talk\.state === 'hold' \|\| talk\.state === 'free'\) inkPoint\(e\.x, e\.y\)/);
  assert.match(main, /if \(rect\.w < 40 \|\| rect\.h < 40\) return;/);                    // a wobble is not a circle
  assert.match(main, /The person circled this part of their screen while speaking/);
  assert.match(main, /if \(busy && !escOn\) \{ try \{ escOn = globalShortcut\.register\('Escape', escPressed\)/);
  assert.match(main, /else if \(!busy && escOn\) \{ try \{ globalShortcut\.unregister\('Escape'\)/);
});

test('wake word: off by default, offline model from one local file, eval allowed only in its own window', () => {
  const fs = require('fs'); const path = require('path');
  const core = require('../lib/core');
  assert.equal(core.DEFAULTS.wakeWord, false);
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /net\.fetch\(pathToFileURL\(wakeModelFile\(\)\)\.toString\(\)\)/);           // only the model file
  assert.match(main, /buf\[0\] !== 0x1f \|\| buf\[1\] !== 0x8b/);                                   // it must be the model
  assert.match(main, /wakePause\(busy\)/);
  const wake = fs.readFileSync(path.join(__dirname, '..', 'app', 'wake.html'), 'utf8');
  assert.match(wake, /connect-src assimilis-model:;/);
  for (const page of ['buddy.html', 'quick.html', 'setup.html', 'overlay.html'])
    assert.ok(!fs.readFileSync(path.join(__dirname, '..', 'app', page), 'utf8').includes('unsafe-eval'), page);
  const k = createTalk(); assert.equal(k.startFree(0), 'start'); assert.equal(k.startFree(1), null);
});

test('the character has moods and hops beside the spot it works on', () => {
  const fs = require('fs'); const path = require('path');
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  for (const m of ['happy', 'surprised', 'concerned', 'determined', 'listening', 'sleepy']) assert.ok(main.includes(`mood('${m}'`) || main.includes(`'${m}'`), m);
  assert.match(main, /await hopTo\(/); assert.match(main, /hopBack\(\);/);
  assert.match(main, /if \(hopping\) return;/);                                        // follow pauses while hopping
  const html = fs.readFileSync(path.join(__dirname, '..', 'app', 'buddy.html'), 'utf8');
  assert.match(html, /#buddy\[class\*="mood-"\] \{ animation: none !important; \}/);      // reduced motion
});
