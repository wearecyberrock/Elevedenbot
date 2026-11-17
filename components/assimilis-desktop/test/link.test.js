// The agent link on the desktop: Ask mode by default, running programs always asks, only safe links open.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const link = require('../lib/link');

test('Ask mode asks for everything; Auto still asks before running a program', () => {
  for (const k of link.KINDS) assert.equal(link.needsApproval(k, 'ask'), true, k);
  assert.equal(link.needsApproval('shell', 'auto'), true);
  assert.equal(link.needsApproval('open_path', 'auto'), true);          // opening an app or script runs it
  assert.equal(link.needsApproval('open_url', 'auto'), false);
  assert.equal(link.needsApproval('status', undefined), true);          // unknown mode = Ask
});

test('FULL AUTO asks for nothing, opening files and apps included (the final answers, 2026-11-17)', () => {
  for (const k of link.KINDS) assert.equal(link.needsApproval(k, 'full'), false, k);
  assert.equal(link.needsApproval('open_path', 'full'), false);
  assert.equal(link.needsApproval('open_path', 'auto'), true);          // Auto alone still asks
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /linkHandle\(msg, fullAuto\(\) \? 'full' : res\.mode\)/);  // this computer's or the World's
});

test('only web and mail links open; empty or odd commands are refused', () => {
  assert.deepEqual(link.check({ kind: 'open_url', payload: { url: 'https://youtube.com' } }), { ok: true, value: 'https://youtube.com/' });
  for (const bad of ['javascript:alert(1)', 'file:///etc/passwd', 'ms-settings:', 'not a url']) {
    assert.equal(link.check({ kind: 'open_url', payload: { url: bad } }).ok, false, bad);
  }
  assert.equal(link.check({ kind: 'shell', payload: { command: '' } }).ok, false);
  assert.equal(link.check({ kind: 'format_disk', payload: {} }).ok, false);
  assert.match(link.describe({ kind: 'shell', from: 'world' }, 'dir'), /RUN THIS COMMAND on this computer:\ndir/);
});

test('a stable, safe device id', () => {
  assert.equal(link.deviceIdFor('Shakir-PC', 'AB12CD'), 'pc-shakir-pc-ab12cd');
  assert.match(link.deviceIdFor('!!!', ''), /^pc-pc-$/);
  assert.equal(link.platformName('win32'), 'windows');
});

test('the desktop polls /api/device-link over HTTPS with a device token, handles chat, and removes hidden VPS windows', () => {
  assert.deepEqual(link.check({ kind: 'chat', payload: { text: 'hello desktop' } }), { ok: true, value: 'hello desktop' });
  assert.equal(link.check({ kind: 'chat', payload: { text: '   ' } }).ok, false);
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.ok(!/createVpsWin|vpsWin|linkWin\(/.test(main));
  assert.match(main, /origin \+ '\/api\/device-link'/);
  assert.match(main, /authorization: 'Bearer ' \+ token/);
  assert.match(main, /role: 'vps-in', label: 'from VPS'/);
  assert.match(main, /role: 'vps-out', label: 'to VPS'/);
  assert.match(main, /if \(link\.needsApproval\(msg\.kind, mode\)\) \{[^\n]*\n\s*const r = await dialog\.showMessageBox/);   // Full Auto skips the dialog
  assert.match(main, /buttons: \['Allow', 'Decline'\], defaultId: 1, cancelId: 1/);   // Decline is the default
  assert.match(main, /exec\(value, \{ timeout: 60000/);
});

test('the tray stops every phone with the device token, and says what happened', () => {
  const token = 'adlk_' + 'x'.repeat(40);
  const req = link.phoneStopRequest('https://assimilis.example.com', token);
  assert.equal(req.url, 'https://assimilis.example.com/assimilis-link/api/phone-link');        // nginx's bearer route
  assert.deepEqual(JSON.parse(req.init.body), { op: 'kill', phone: 'all' });                 // stop, nothing else
  assert.equal(req.init.headers.authorization, 'Bearer ' + token);
  assert.equal(link.phoneStopRequest('http://localhost:8790', token).url, 'http://localhost:8790/api/phone-link');
  assert.equal(link.phoneStopRequest('https://assimilis.example.com', ''), null);
  assert.equal(link.phoneStopRequest('https://assimilis.example.com', 'aphn_' + 'x'.repeat(40)), null);
  assert.equal(link.phoneStopRequest('', token), null);
  assert.match(link.phoneStopMessage(200, { killed: ['ph-1', 'ph-2'] }), /2 phones\. Only the phone can turn it back on/);
  assert.match(link.phoneStopMessage(404, null), /No phone is paired/);
  assert.match(link.phoneStopMessage(0, null), /Stop them in the World or on the phone/);
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.ok(main.includes("{ label: 'Stop the agent on my phones', click: () => stopPhones().catch(() => {}) }"));
});

test('keys are never written to disk in plain text (security pass, 2026-11-16)', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  const save = main.slice(main.indexOf('function saveKeys('), main.indexOf('const localCfg ='));
  assert.ok(save.length > 0 && !/Buffer\.from\(/.test(save), 'saveKeys must not write a plain buffer');
  assert.ok(save.indexOf('if (!keysEncrypted())') < save.indexOf('fs.writeFileSync'), 'no keyring: nothing is written');
  assert.match(save, /fs\.writeFileSync\(keysFile\(\), safeStorage\.encryptString\(/);
  assert.match(main, /keysSaved: keysEncrypted\(\)/);                     // the setup page can say "this session only"
});
