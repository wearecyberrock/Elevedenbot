// Voice typing (OpenWhispr's approach, MIT): paste at the cursor, then give the person's clipboard back.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vt = require('../lib/voicetype');

function fakeDeps(over) {
  const calls = [];
  let board = 'what I copied earlier';
  const deps = Object.assign({
    platform: 'darwin', env: {},
    clipboard: { readText: () => board, writeText: (t) => { board = t; calls.push(['write', t]); } },
    run: async (file, args) => { calls.push(['run', file, args.join(' ')]); },
    wait: async (ms) => { calls.push(['wait', ms]); }
  }, over || {});
  return { deps, calls, board: () => board, setBoard: (t) => { board = t; } };
}

test('the paste keys are the system ones on each platform', () => {
  assert.deepStrictEqual(vt.pasteCommand('darwin').args, ['-e', 'tell application "System Events" to key code 9 using command down']);
  assert.match(vt.pasteCommand('win32').args.join(' '), /SendWait\('\^v'\)/);
  assert.equal(vt.pasteCommand('linux', { XDG_SESSION_TYPE: 'x11' }).file, 'xdotool');
  assert.equal(vt.pasteCommand('linux', { XDG_SESSION_TYPE: 'wayland' }).file, 'wtype');
  assert.equal(vt.pasteCommand('linux', { WAYLAND_DISPLAY: 'wayland-0' }).file, 'wtype');
});

test('it types the words, then gives the clipboard back', async () => {
  const f = fakeDeps();
  const r = await vt.typeAtCursor('  hello   there \n second  line ', f.deps);
  assert.deepStrictEqual(r, { ok: true, typed: 'hello there\nsecond line' });
  assert.deepStrictEqual(f.calls.map((c) => c[0]), ['write', 'wait', 'run', 'wait', 'write']);
  assert.equal(f.calls[1][1], vt.PASTE_DELAY_MS.darwin);
  assert.equal(f.calls[3][1], vt.RESTORE_DELAY_MS.darwin);
  assert.equal(f.board(), 'what I copied earlier');
});

test('if the person copies something meanwhile, theirs is kept', async () => {
  const f = fakeDeps();
  f.deps.wait = async (ms) => { if (ms === vt.RESTORE_DELAY_MS.darwin) f.setBoard('copied just now'); };
  await vt.typeAtCursor('hello', f.deps);
  assert.equal(f.board(), 'copied just now');
});

test('when the paste keys fail, the words stay on the clipboard and it says how to paste', async () => {
  const f = fakeDeps({ platform: 'win32', run: async () => { throw new Error('not allowed'); } });
  const r = await vt.typeAtCursor('hello', f.deps);
  assert.equal(r.ok, false);
  assert.equal(r.copied, true);
  assert.match(r.error, /paste with Ctrl\+V/);
  assert.equal(f.board(), 'hello ');                                 // as it would have been pasted
});

test('what is pasted ends with OpenWhispr\'s smart space, by its own rules', async () => {
  const pasted = async (text, extra) => {
    const f = fakeDeps(extra);
    let at = null;
    f.deps.run = async () => { at = f.board(); };
    const r = await vt.typeAtCursor(text, f.deps);
    return [at, r.typed];
  };
  assert.deepStrictEqual(await pasted('hello there'), ['hello there ', 'hello there']);   // so the next dictation doesn't run into it
  assert.deepStrictEqual(await pasted('你好'), ['你好', '你好']);                              // not after Chinese or Japanese
  assert.deepStrictEqual(await pasted('です。'), ['です。', 'です。']);
  assert.deepStrictEqual(await pasted('안녕하세요'), ['안녕하세요 ', '안녕하세요']);             // Korean separates words with spaces
  const f = fakeDeps(); f.deps.raw = true; let at = null; f.deps.run = async () => { at = f.board(); };
  await vt.typeAtCursor('hello', f.deps);
  assert.equal(at, 'hello');                                         // raw: as it is
  // The file that decides is OpenWhispr's own, unchanged.
  const ours = fs.readFileSync(path.join(__dirname, '..', 'lib', 'openwhispr', 'smartSpacing.js'), 'utf8');
  const theirs = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'webui', 'api', 'openwhispr', 'upstream', 'src', 'helpers', 'smartSpacing.js'), 'utf8');
  assert.equal(ours, theirs);
});

test('nothing heard, nothing typed', async () => {
  const f = fakeDeps();
  assert.equal((await vt.typeAtCursor('   ', f.deps)).ok, false);
  assert.equal(f.calls.length, 0);
});

test('OpenWhispr keeps its licence and notice, and the desktop wires it in', () => {
  const lic = fs.readFileSync(path.join(__dirname, '..', 'lib', 'OPENWHISPR-LICENSE'), 'utf8');
  assert.match(lic, /^MIT License/);
  assert.match(lic, /Copyright \(c\) 2024 OpenWhispr Team/);
  const src = fs.readFileSync(path.join(__dirname, '..', 'lib', 'voicetype.js'), 'utf8');
  assert.match(src, /OpenWhispr/);
  assert.match(src, /lib\/OPENWHISPR-LICENSE/);
  const notice = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'NOTICE.md'), 'utf8');
  assert.match(notice, /OpenWhispr.*lib\/voicetype\.js.*OpenWhispr Team.*MIT/);
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.ok(pkg.build.files.includes('lib/**'), 'the licence ships with the app');
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /if \(settings\.voiceTyping\) \{/);
  assert.match(main, /logAction\(\{ voiceTyping: r\.ok \? 'typed' : 'failed', mode, chars: said\.length \}\)/);   // never the words
});
