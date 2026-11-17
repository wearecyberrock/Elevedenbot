// Dictation (OpenWhispr · assimilated): the mode, reading the selection, and what happens when the World can't help.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const dz = require('../lib/dictate');

function fakeDeps(onCopy) {
  const calls = [];
  let board = 'what I copied earlier';
  const deps = {
    platform: 'darwin', env: {}, mark: 'MARK',
    clipboard: { readText: () => board, writeText: (t) => { board = t; calls.push(['write', t]); } },
    run: async (file, args) => { calls.push(['run', file, args.join(' ')]); if (onCopy) board = onCopy(board); },
    wait: async (ms) => { calls.push(['wait', ms]); }
  };
  return { deps, calls, board: () => board };
}

test('the copy keys are the system ones on each platform', () => {
  assert.deepStrictEqual(dz.copyCommand('darwin').args, ['-e', 'tell application "System Events" to key code 8 using command down']);
  assert.match(dz.copyCommand('win32').args.join(' '), /SendWait\('\^c'\)/);
  assert.equal(dz.copyCommand('linux', { XDG_SESSION_TYPE: 'x11' }).file, 'xdotool');
  assert.equal(dz.copyCommand('linux', { WAYLAND_DISPLAY: 'wayland-0' }).file, 'wtype');
});

test('the selected text is read, and the clipboard is given back', async () => {
  const f = fakeDeps(() => 'The selected sentence.');
  assert.equal(await dz.grabSelection(f.deps), 'The selected sentence.');
  assert.deepStrictEqual(f.calls.map((c) => c[0]), ['write', 'wait', 'run', 'wait', 'write']);
  assert.equal(f.calls[0][1], 'MARK');
  assert.equal(f.board(), 'what I copied earlier');
});

test('nothing selected: the marker is still there, so there is no selection', async () => {
  const f = fakeDeps((b) => b);
  assert.equal(await dz.grabSelection(f.deps), '');
  assert.equal(f.board(), 'what I copied earlier');
});

test('the copy keys failing means no selection, and the clipboard still comes back', async () => {
  const f = fakeDeps();
  f.deps.run = async () => { throw new Error('not allowed'); };
  assert.equal(await dz.grabSelection(f.deps), '');
  assert.equal(f.board(), 'what I copied earlier');
});

test('a huge selection is cut to the limit', async () => {
  const f = fakeDeps(() => 'x'.repeat(dz.MAX_SELECTION + 50));
  assert.equal((await dz.grabSelection(f.deps)).length, dz.MAX_SELECTION);
});

test('the mode: Left Shift translates when a language is set; a selection is edited only when that is on', () => {
  const both = { translate_to: 'French', edit_selection: true };
  assert.equal(dz.modeFor({ translate: true, selection: '', cfg: both }), 'translate');
  assert.equal(dz.modeFor({ translate: true, selection: 'text', cfg: both }), 'translate');
  assert.equal(dz.modeFor({ translate: false, selection: 'text', cfg: both }), 'edit');
  assert.equal(dz.modeFor({ translate: false, selection: 'text', cfg: { edit_selection: false } }), 'type');
  assert.equal(dz.modeFor({ translate: true, selection: '', cfg: { translate_to: '' } }), 'type');
  assert.equal(dz.modeFor({ translate: false, selection: '', cfg: null }), 'type');
  assert.equal(dz.wantsSelection({ translate: false, cfg: both }), true);
  assert.equal(dz.wantsSelection({ translate: true, cfg: both }), false);        // a translation never copies
  assert.equal(dz.wantsSelection({ translate: false, cfg: { edit_selection: false } }), false);
});

test('when the World cannot polish: typing still types the words; a translation or an edit types nothing', () => {
  assert.equal(dz.fallback('type', 'hello there', 'down').text, 'hello there');
  const ed = dz.fallback('edit', 'make it shorter', 'down');
  assert.equal(ed.text, '');
  assert.match(ed.note, /selection was left as it was/);
  assert.equal(dz.fallback('translate', 'hello', 'down').text, '');
  assert.equal(dz.caption('edit', 'anything'), 'Edited the selection');
  assert.equal(dz.caption('translate', 'Bonjour'), 'Translated: “Bonjour”');
});

test('main.js sends voice typing through the World and keeps the old path without one', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /window\.AssimilisWorld\.dictationPolish\(/);
  assert.match(main, /AssimilisWorld\.dictationSettings/);
  assert.match(main, /talk\.setTranslateKey\(/);
  assert.match(main, /dictateLib\.grabSelection\(deps\)/);
  assert.match(main, /logAction\(\{ voiceTyping: r\.ok \? 'typed' : 'failed', mode, chars: said\.length \}\)/);   // never the words
});

test('the kind of app comes from OpenWhispr\'s own classifier, and only the kind leaves the computer', () => {
  assert.equal(dz.toneCategory({ app: 'Mail', bundle: 'com.apple.mail', title: 'Inbox' }), 'email');
  assert.equal(dz.toneCategory({ app: 'Slack', bundle: 'com.tinyspeck.slackmacgap' }), 'work');
  assert.equal(dz.toneCategory({ app: '微信', bundle: 'com.tencent.xinWeChat' }), 'personal');          // by its bundle id
  assert.equal(dz.toneCategory({ app: 'Google Chrome', bundle: 'com.google.Chrome', title: 'Inbox (3) - me@example.com - Gmail - Google Chrome' }), 'email');
  assert.equal(dz.toneCategory({ app: 'Google Chrome', bundle: 'com.google.Chrome', title: 'Hey - Notion' }), 'other');
  assert.equal(dz.toneCategory({ app: 'OUTLOOK', title: 'Inbox - me@example.com - Outlook' }), 'email');       // Windows
  assert.equal(dz.toneCategory({ app: 'Notes', bundle: 'com.apple.Notes' }), 'other');
  assert.equal(dz.toneCategory(null), 'other');
  assert.deepEqual(dz.toneContext({ app: 'Mail', bundle: 'com.apple.mail', title: 'x' }), { appSignature: 'Mail com.apple.mail', windowTitle: 'x' });
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /dictationPolish\(\$\{JSON\.stringify\(\{ text: said, mode, app, category, selection/);   // no title sent
  const original = fs.readFileSync(path.join(__dirname, '..', 'lib', 'openwhispr', 'toneAppCategories.js'), 'utf8');
  assert.match(original, /^\/\/ What kind of writing a dictation is/);                                     // the upstream file, as it is
  const uia = require('../lib/uia');
  assert.ok(uia.MAC_FRONT_ID.join(' ').includes('bundle identifier of p'));
});
