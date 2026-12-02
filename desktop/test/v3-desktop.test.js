// Assimilis V3 Slices 1 & 2: local-first defaults, compact tray menu, setup.html vertical layout,
// desktop version propagation, and bundled OpenMausBot / Electron-Node runtime wiring.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const localServer = require('../lib/localserver');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

test('setup.html overrides quick.css form flex layout and places Brain above optional VPS', () => {
  const html = read('app/setup.html');
  assert.match(html, /form[^{]*\{[^}]*display:\s*block/i, 'every form in setup.html must stack vertically');
  const brainIdx = html.indexOf('id="brainForm"');
  const vpsIdx = html.indexOf('id="f"');
  assert.ok(brainIdx > 0 && vpsIdx > 0 && brainIdx < vpsIdx, 'Brain must appear above optional VPS form');
});

test('main.js defaults V3 desktop to local-first even when legacy settings.origin exists', () => {
  const main = read('main.js');
  assert.match(main, /const brainIsHere = \(\) => \(settings\.brain === 'here' \|\| !settings\.brain\) && hereAvailable\(\);/);
  assert.doesNotMatch(main, /const brainIsHere = \(\) => \(settings\.brain === 'here' \|\| \(!settings\.brain && !settings\.origin\)\)/);
});

test('main.js tray menu stays compact with submenus so Settings and Assimilis here never clip off screen', () => {
  const main = read('main.js');
  const m = main.match(/tray\.setContextMenu\(Menu\.buildFromTemplate\(\[([\s\S]*?)\]\)\);/);
  assert.ok(m, 'tray menu template must exist');
  const body = m[1];
  // Top-level entries appear at 4-space indent (`    {`), submenu entries are deeper.
  const topLevel = body.split('\n').filter((l) => /^    \{/.test(l));
  assert.ok(topLevel.length <= 16, `expected <= 16 top-level tray items, got ${topLevel.length}`);
  assert.match(body, /label:\s*'Open Assimilis World'/);
  assert.match(body, /label:\s*'Assimilis here: '/);
  assert.match(body, /label:\s*'Settings \(brain, voice, shortcuts\)…'/);
  assert.match(body, /label:\s*'Updates \(version '/);
});

test('localserver.serverEnv wires desktop version, Electron Node, and bundled OpenMausBot when present', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'assimilis-v3-rt-'));
  try {
    const omb = path.join(tmp, 'components', 'openmausbot');
    fs.mkdirSync(path.join(omb, 'dist'), { recursive: true });
    fs.mkdirSync(path.join(omb, 'dist-server'), { recursive: true });
    fs.writeFileSync(path.join(omb, 'dist', 'index.html'), '<!doctype html>');
    fs.writeFileSync(path.join(omb, 'dist-server', 'index.js'), '// server');

    assert.equal(localServer.openmausbotAvailable(tmp), true);
    const env = localServer.serverEnv({}, tmp, path.join(tmp, 'data'), 18790, 'linux', 0, 18793, '0.2.300', '/usr/bin/electron');
    assert.equal(env.ASSIMILIS_DESKTOP_LOCAL, '1');
    assert.equal(env.ASSIMILIS_DESKTOP_VERSION, '0.2.300');
    assert.equal(env.ASSIMILIS_NODE_BIN, '/usr/bin/electron');
    assert.equal(env.ASSIMILIS_NODE_IS_ELECTRON, '1');
    assert.equal(env.ASSIMILIS_MAUSBOT_DIR, omb);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('build-runtime.sh bundles Bot Kit GUI, Hermes WebUI, OpenMausBot, OpenCode, Open Design, and T3 Code', () => {
  const sh = read('scripts/build-runtime.sh');
  assert.match(sh, /components\/botkit\/build\.sh/);
  assert.match(sh, /deploy\/vps\/build-hermes-web\.sh/);
  assert.match(sh, /components\/openmausbot\/build\.sh/);
  assert.match(sh, /\$OUT\/components\/openmausbot\/dist-server/);
  assert.match(sh, /deploy\/vps\/build-opencode\.sh/);
  assert.match(sh, /deploy\/vps\/build-opendesign\.sh/);
  assert.match(sh, /deploy\/vps\/build-t3code\.sh/);
});

test('localserver.serverEnv wires bundled OpenCode, Open Design, and T3 Code when present', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'assimilis-v3-s3-'));
  try {
    const ocBin = path.join(tmp, 'components', 'opencode', 'bin', 'opencode.exe');
    const odCli = path.join(tmp, 'components', 'opendesign', 'apps', 'daemon', 'dist', 'cli.js');
    const t3Entry = path.join(tmp, 'components', 't3code', 'apps', 'server', 'dist', 'bin.mjs');
    for (const p of [ocBin, odCli, t3Entry]) {
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, '// bundled');
    }
    const env = localServer.serverEnv({}, tmp, path.join(tmp, 'data'), 18790, 'win32', 0, 18793, '0.2.301', 'C:\\Assimilis\\Assimilis.exe');
    assert.equal(env.ASSIMILIS_CODE_BIN, ocBin);
    assert.equal(env.ASSIMILIS_OPENDESIGN_HOME, path.join(tmp, 'components', 'opendesign'));
    assert.equal(env.ASSIMILIS_T3CODE_ENTRY, t3Entry);
    assert.equal(env.ASSIMILIS_NODE_BIN, 'C:\\Assimilis\\Assimilis.exe');
    assert.equal(env.ASSIMILIS_NODE_IS_ELECTRON, '1');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
