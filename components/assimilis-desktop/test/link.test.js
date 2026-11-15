// The agent link on the desktop: Ask mode by default, running programs always asks, only safe links open.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const link = require('../lib/link');

test('Ask mode asks for everything; Auto still asks before running a program', () => {
  for (const k of link.KINDS) assert.equal(link.needsApproval(k, 'ask'), true, k);
  assert.equal(link.needsApproval('shell', 'auto'), true);
  assert.equal(link.needsApproval('open_url', 'auto'), false);
  assert.equal(link.needsApproval('status', undefined), true);          // unknown mode = Ask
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
  assert.match(main, /if \(mode !== 'full' && link\.needsApproval\(msg\.kind, mode\)\) \{\s*const r = await dialog\.showMessageBox/);   // Full Auto skips the dialog
  assert.match(main, /buttons: \['Allow', 'Decline'\], defaultId: 1, cancelId: 1/);   // Decline is the default
  assert.match(main, /exec\(value, \{ timeout: 60000/);
});
