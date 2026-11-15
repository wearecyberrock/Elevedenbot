// Assimilis's hands: steps are checked, risky ones flagged, and no model text ever becomes part of a command.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const h = require('../lib/hands');

const answer = `Opening YouTube and searching for it.
<desktop_actions>{"goal":"comment on the video","done":false,"risky":false,"steps":[
 {"do":"open","target":"https://youtube.com"},{"do":"wait","ms":2000},
 {"do":"click","x":0.42,"y":0.08,"why":"the search box"},{"do":"type","text":"black holes"},{"do":"key","keys":"Enter"},
 {"do":"click","x":3,"y":0.5},{"do":"rm","path":"/"},{"do":"open","target":"file:///C:/Windows/System32/cmd.exe"},
 {"do":"key","keys":"ctrl+alt+del+x"}]}</desktop_actions>`;

test('steps are read and checked; bad ones dropped', () => {
  const p = h.extractActions(answer);
  assert.equal(p.text, 'Opening YouTube and searching for it.');
  assert.deepEqual(p.steps.map((s) => s.do), ['open', 'wait', 'click', 'type', 'key']);
  assert.equal(p.steps[4].keys, 'enter');
  assert.equal(h.extractActions('Just words.').found, false);
  assert.equal(h.extractActions('x <desktop_actions>{bad').broken, true);
});

test('posting, sending, paying, deleting and subscribing are risky', () => {
  assert.ok(h.isRisky({ do: 'click', why: 'the Comment button' }));
  assert.ok(h.isRisky({ do: 'click', why: 'Subscribe' }));
  assert.ok(h.isRisky({ do: 'type', text: 'x', why: '' }, { risky: true }));
  assert.ok(!h.isRisky({ do: 'click', why: 'the search box' }));
});

test('requests that mean "do it on my computer" are recognised', () => {
  for (const t of ['open youtube and comment nice video', 'Please search for black holes', 'click the blue button', 'type my address in chrome'])
    assert.ok(h.looksLikeAction(t), t);
  for (const t of ['what is a black hole?', 'explain taxes', 'how are you']) assert.ok(!h.looksLikeAction(t), t);
});

test('screenshot fractions land on the real screen', () => {
  assert.deepEqual(h.toScreen({ x: 0.5, y: 0.25 }, { x: 0, y: 0, width: 1920, height: 1080 }), { x: 960, y: 270 });
  assert.deepEqual(h.toScreen({ x: 1, y: 1 }, { x: -1280, y: 0, width: 1280, height: 720 }), { x: 0, y: 720 });
});

test('commands carry values in environment variables or arguments, never in script text', () => {
  const evil = { do: 'type', text: '"; Remove-Item C:\\ -Recurse; "' };
  for (const plat of ['win32', 'darwin']) {
    const c = h.command(evil, plat, { x: 1, y: 2 });
    assert.equal(c.clipboard, evil.text);                         // typed via the clipboard
    assert.ok(!c.then.args.join(' ').includes('Remove-Item'));
  }
  const click = h.command({ do: 'click', x: 0.1, y: 0.1 }, 'win32', { x: 10, y: 20 });
  assert.deepEqual(click.env, { AX: '10', AY: '20' });
  assert.ok(!click.args.join(' ').includes(' 10,'));
  const key = h.command({ do: 'key', keys: 'ctrl+l' }, 'win32', {});
  assert.deepEqual(key.env, { AKEYS: '^l' });
  const lin = h.command(evil, 'linux', {});
  assert.deepEqual(lin.args, ['type', '--delay', '12', '--', evil.text]);
  assert.equal(h.winKeys('alt+tab'), '%{TAB}');
});

test('the app asks first (Ask mode), always confirms risky steps, and has a stop', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /\(settings\.handsMode \|\| 'ask'\) !== 'auto' && !\(await confirmBox\(/);
  assert.match(main, /hands\.isRisky\(step, plan\) && !\(await confirmBox\(/);
  assert.match(main, /defaultId: risky \? 1 : 0/);                       // risky: "Stop" is the default
  assert.match(main, /stop: \(\) => stopHands\(\)/);
  assert.match(main, /for \(const w of \[overlayWin, buddyWin, quickWin\]\) if \(w && w\.isVisible\(\)\) \{ w\.hide\(\)/);
});
