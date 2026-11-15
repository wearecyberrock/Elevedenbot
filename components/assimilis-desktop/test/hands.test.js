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

test('Full Auto: nothing asks, except spending money your own words did not ask for', () => {
  assert.ok(!h.isRisky({ do: 'click', why: 'Delete video' }, { risky: true }, 'tidy my channel', false, true));
  assert.ok(!h.isRisky({ do: 'click', why: 'Uninstall' }, {}, '', false, true));
  assert.ok(h.isRisky({ do: 'click', why: 'Buy now' }, {}, 'look at this phone', false, true));
  assert.ok(!h.isRisky({ do: 'click', why: 'Buy now' }, {}, 'buy me this phone', false, true));
});

test('what YOU asked for (comment, send, post) just happens; money and deleting always ask', () => {
  const said = 'go on YouTube, play lo-fi, comment "great track" and send it';
  assert.ok(!h.isRisky({ do: 'click', why: 'the Comment button' }, {}, said, true));
  assert.ok(!h.isRisky({ do: 'key', keys: 'Enter', why: 'send the comment' }, { risky: true }, said, true));
  assert.ok(!h.isRisky({ do: 'type', text: 'please subscribe and buy merch', why: 'type the comment' }, {}, said, true));   // typed words are content
  assert.ok(h.isRisky({ do: 'click', why: 'the Comment button' }, {}, said, false));     // setting off: asks
  assert.ok(h.isRisky({ do: 'click', why: 'the Comment button' }, {}, 'play lo-fi', true)); // not asked for: asks
  assert.ok(h.isRisky({ do: 'click', why: 'Buy now' }, {}, 'buy it and comment', true));   // money always asks
  assert.ok(h.isRisky({ do: 'click', why: 'Delete video' }, {}, 'delete it', true));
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

test('Auto by default (Ask is a setting), risky steps confirm, and there is a stop', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.ok(main.includes("if (!fullAuto() && (settings.handsMode || 'auto') !== 'auto' && !trusted) {"));
  assert.equal(require('../lib/core').DEFAULTS.handsMode, 'auto');
  assert.equal(require('../lib/core').cleanSettings({ handsMode: 'ask' }).handsMode, 'auto');            // older settings move to Auto once
  assert.equal(require('../lib/core').cleanSettings({ handsMode: 'ask', handsV: 2 }).handsMode, 'ask');  // a choice made since is kept
  assert.match(main, /hands\.isRisky\(step, plan, text, settings\.allowExplicit !== false, fullAuto\(\)\) && !\(await confirmBox\(/);
  assert.match(main, /defaultId: risky \? 1 : 0/);                       // risky: "Stop" is the default
  assert.match(main, /stop: \(\) => stopHands\(\)/);
  assert.match(main, /for \(const w of \[overlayWin, buddyWin, quickWin\]\) if \(w && w\.isVisible\(\)\) \{ w\.hide\(\)/);
});

test('controls from UI Automation: exact clicks and fills by number, positions to screen pixels', () => {
  const p = h.extractActions('<desktop_actions>{"steps":[{"do":"click","control":7,"why":"Search"},{"do":"fill","control":3,"text":"black holes"},{"do":"fill","control":3},{"do":"click","control":-1}]}</desktop_actions>');
  assert.deepEqual(p.steps.map((s) => s.do + ':' + s.control), ['click:7', 'fill:3']);
  const ui = { app: 'chrome', title: 'YouTube', controls: [{ i: 3, type: 'Edit', name: 'Search', value: '', x: 100, y: 50, w: 400, h: 30 }, { i: 7, type: 'Button', name: 'Search', x: 510, y: 50, w: 40, h: 30 }] };
  assert.deepEqual(h.controlPoint(ui, 7), { x: 530, y: 65 });
  assert.equal(h.controlPoint(ui, 99), null);
  assert.match(h.controlsText(ui), /^CONTROLS in the front window "YouTube" \(chrome\):\n3: Edit "Search"\n7: Button "Search"$/);
  assert.equal(h.describe(p.steps[1]), 'Fill with "black holes"');
});

test('it never clicks or types in terminals, password managers, settings, the registry or installers', () => {
  for (const a of ['WindowsTerminal', 'cmd', 'powershell', 'Terminal', 'iTerm2', '1Password', 'Bitwarden', 'KeePassXC', 'regedit', 'Taskmgr', 'SystemSettings', 'System Settings', 'msiexec', 'Keychain Access'])
    assert.ok(h.isBlockedApp(a), a);
  for (const a of ['chrome', 'msedge', 'EXCEL', 'WINWORD', 'Brave Browser', 'notepad', '']) assert.ok(!h.isBlockedApp(a), a);
});

test('the UI Automation reader takes nothing from the model and its output is cleaned', () => {
  const u = require('../lib/uia');
  assert.ok(!/\$env:A(X|Y|KEYS|TARGET)/.test(u.SCRIPT));
  assert.match(u.SCRIPT, /if \(\$c\.IsPassword\) \{ \$v = '\(hidden\)' \}/);                // passwords never read
  const one = u.parse('{"app":"chrome","title":"T","controls":{"i":0,"type":"Button","name":"OK","x":1,"y":2,"w":3,"h":4}}');
  assert.equal(one.controls.length, 1);                                                    // a single control is still a list
  assert.equal(u.parse('not json'), null);
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /if \(hands\.isBlockedApp\(front\)\)/);
  assert.equal(require('../lib/core').DEFAULTS.hideFromCapture, false);
  assert.match(main, /const protect = !!settings\.hideFromCapture;[\s\S]*?w\.setContentProtection\(protect\)/);
  assert.match(main, /for \(const w of \[overlayWin, buddyWin, quickWin\]\) if \(w && w\.isVisible\(\)\) \{ w\.hide\(\)/);
  assert.match(main, /Keep going\?/);
  assert.match(main, /actions\.log/);
});

test('ask about an area: shortcut, crop, attach once, explain when empty', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /area: \(\) => pickArea\(\)/);
  assert.match(main, /const image = pendingArea; pendingArea = null;/);
  assert.match(main, /'Explain what is in this part of my screen\.'/);
  const core = require('../lib/core');
  assert.equal(core.SHORTCUTS.area, 'CommandOrControl+Shift+Alt+E');
});

test('"show me how" is a walkthrough: one step at a time, you do it, it waits for your click', () => {
  for (const t of ['show me how to change my wallpaper', 'How do I add a column in Excel?', 'walk me through signing up'])
    assert.ok(h.looksLikeGuide(t), t);
  assert.ok(!h.looksLikeGuide('open youtube'));
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /if \(guide\) \{[\s\S]*await waitForUser\(/);
  assert.ok(!/if \(guide\) \{[^}]*runStep\(/.test(main));                 // in a walkthrough it never clicks for you
  assert.match(main, /uIOhook\.on\('mousedown', \(e\) => \{ lastUserInput = Date\.now\(\); userActed\('click'/);
});

test('background mode: press or fill through UI Automation first; borrow the mouse only when needed, then put it back', () => {
  const u = require('../lib/uia');
  const a = u.actArgs({ i: 4, type: 'Button', name: 'Search' }, 'click');
  assert.deepEqual(a.env, { AI: '4', ATYPE: 'Button', ANAME: 'Search', AMODE: 'click', ATEXT: '' });
  assert.match(u.ACT_SCRIPT, /InvokePattern[\s\S]*TogglePattern[\s\S]*SelectionItemPattern[\s\S]*ExpandCollapsePattern/);
  assert.match(u.ACT_SCRIPT, /if \(\$ht -ne \$env:ATYPE -or/);                     // stale controls are refused
  assert.ok(!u.ACT_SCRIPT.includes('ConvertTo-Json'));
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /if \(res === 'ok'\) return;/);
  assert.match(main, /return borrowCursor\(/);
  assert.match(main, /Date\.now\(\) - lastUserInput < 1000/);                     // waits for you to pause
  assert.match(main, /\[System\.Windows\.Forms\.Cursor\]::Position = New-Object System\.Drawing\.Point\(\[int\]\$env:BX/);
});

test('"send an agent to…" starts a background agent with just the task', () => {
  assert.equal(h.agentTask('send an agent to research the best phones under $300'), 'research the best phones under $300');
  assert.equal(h.agentTask('Please have an agent find cheap flights to Miami'), '');                // "have an agent find" needs to/that/for
  assert.equal(h.agentTask('start a background agent that writes my weekly report'), 'writes my weekly report');
  assert.equal(h.agentTask('what is an agent?'), '');
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /Date\.now\(\) - a\.started > 30 \* 60 \* 1000/);           // 30 minutes at most
});

test('Mac: the same controls list and no-mouse press/fill through Accessibility; values via environment only', () => {
  const u = require('../lib/uia');
  assert.match(u.MAC_READ, /subrole\(\) === 'AXSecureTextField'/);                 // passwords never read
  assert.match(u.MAC_ACT, /e\.actions\.byName\('AXPress'\)\.perform\(\)/);
  assert.match(u.MAC_ACT, /if \(t !== \$\.getenv\('ATYPE'\) \|\| name !== \$\.getenv\('ANAME'\)\)/);   // stale refused
  assert.deepEqual(u.macReadArgs().args.slice(0, 2), ['-l', 'JavaScript']);
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /process\.platform === 'darwin' \? uia\.macActArgs\(ctl, step\.do, step\.text\)/);
});

test('smarter hands: click visible words, choose in dropdowns, scroll to the end, OCR fallback', () => {
  const p = h.extractActions('<desktop_actions>{"steps":[{"do":"click_text","text":"Sign in","near":"Email"},{"do":"select","control":4,"option":"Jamaica"},{"do":"scroll","dy":5,"to_end":true},{"do":"select","control":4}]}</desktop_actions>');
  assert.deepEqual(p.steps.map((s) => s.do), ['click_text', 'select', 'scroll']);
  assert.equal(p.steps[2].times, 12);
  const ui = { controls: [{ i: 1, name: 'Sign in', type: 'Button', x: 0, y: 0, w: 50, h: 20 }, { i: 2, name: 'Email', type: 'Edit', x: 400, y: 300, w: 200, h: 30 }, { i: 3, name: 'Sign in', type: 'Button', x: 420, y: 340, w: 60, h: 24 }, { i: 9, name: 'Sign in with Google', type: 'Button', x: 0, y: 500, w: 100, h: 30 }] };
  assert.equal(h.findByText(ui, 'sign in', 'Email').i, 3);                    // the one next to Email
  assert.equal(h.findByText(ui, 'google').i, 9);
  assert.equal(h.findByText(ui, 'nope'), null);
  const o = require('../lib/ocr');
  assert.deepEqual(o.find(o.parse('[{"text":"Accept all","x":10,"y":20,"w":100,"h":20},{"text":"Reject all","x":200,"y":20,"w":100,"h":20}]'), 'reject all'), { x: 250, y: 30 });
  assert.equal(o.parse('nope').length, 0);
  assert.ok(!/\$env:A(X|Y|TEXT)/.test(o.SCRIPT) && o.SCRIPT.includes('$env:OCRIMG'));
  const u = require('../lib/uia');
  assert.deepEqual(u.selectArgs({ i: 4, type: 'ComboBox', name: 'Country' }, 'Jamaica').env.AOPT, 'Jamaica');
});
