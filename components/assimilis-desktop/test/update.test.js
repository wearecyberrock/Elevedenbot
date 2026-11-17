// Updates come from the owner's server, are checked against SHA-512, and only newer versions are taken.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const u = require('../lib/update');

const manifest = {
  version: '0.2.20',
  files: {
    'win-x64': { name: 'Assimilis-Setup.exe', size: 3, sha512: u.sha512Base64(Buffer.from('abc')) },
    'mac-arm64': { name: 'Assimilis-mac-arm64.dmg', size: 3, sha512: 'x' }
  }
};

test('only a higher version is an update', () => {
  assert.ok(u.isNewer('0.2.20', '0.2.9') && u.isNewer('1.0', '0.9.9') && u.isNewer('0.2.1', '0.2'));
  assert.ok(!u.isNewer('0.2.9', '0.2.20') && !u.isNewer('0.2.9', '0.2.9') && !u.isNewer('', '0.1.0') && !u.isNewer('0.3.0-beta', '0.1.0'));
});

test('the right installer for this machine, and odd names are refused', () => {
  assert.equal(u.pickFile(manifest, 'win32', 'x64').name, 'Assimilis-Setup.exe');
  assert.equal(u.pickFile(manifest, 'darwin', 'arm64').name, 'Assimilis-mac-arm64.dmg');
  assert.equal(u.pickFile(manifest, 'darwin', 'x64'), null);
  assert.equal(u.pickFile({ files: { 'win-x64': { name: '../../evil.exe', sha512: 'x' } } }, 'win32', 'x64'), null);
});

test('check: GitHub first (no server needed), the server mirror as backup', async () => {
  const seen = [];
  const githubDown = async (url, via) => { seen.push(via); if (via === 'github') throw new Error('HTTP 404'); return manifest; };
  const got = await u.check({ origin: 'https://a.example', current: '0.2.9', platform: 'win32', arch: 'x64', fetchJson: githubDown });
  assert.deepEqual(seen, ['github', 'server']);
  assert.equal(got.state, 'available'); assert.equal(got.via, 'server');
  assert.equal(got.url, 'https://a.example/assimilis-desktop-updates/Assimilis-Setup.exe');
  const fromGithub = await u.check({ origin: '', current: '0.2.9', platform: 'win32', arch: 'x64', fetchJson: async () => manifest });
  assert.equal(fromGithub.via, 'github');
  assert.equal(fromGithub.url, u.GITHUB_FEED + 'Assimilis-Setup.exe');
  assert.match(u.GITHUB_FEED, /^https:\/\/github\.com\/wearecyberrock\/assimilis-releases\/releases\/latest\/download\/$/);
  assert.equal((await u.check({ origin: 'https://a.example', current: '0.2.20', platform: 'win32', arch: 'x64', fetchJson: async () => manifest })).state, 'current');
  const out = await u.check({ origin: 'https://a.example', current: '0.2.9', platform: 'win32', arch: 'x64', fetchJson: async () => { throw new Error('signed out'); } });
  assert.equal(out.state, 'unreachable');
});

test('the app verifies the download and installs silently; the server side is owner-only and checks checksums', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /updater\.sha512Base64\(buf\) !== found\.file\.sha512/);
  assert.match(main, /spawn\(file, \['\/S', '--force-run'\]/);
  assert.match(main, /if \(asking\) \{ setTimeout\(\(\) => installUpdate/);          // never mid-answer
  const repo = path.join(__dirname, '..', '..', '..');
  const script = fs.readFileSync(path.join(repo, 'webui/deployment/desktop-updates/fetch-desktop-release.sh'), 'utf8');
  assert.match(script, /checksum mismatch/);
  assert.match(script, /mv -f "\$work\/latest\.json" "\$DEST\/latest\.json"/);       // manifest last
  for (const conf of ['nginx-site.conf', 'assimilis-nginx-site.conf']) {
    const text = fs.readFileSync(path.join(repo, 'webui/deployment', conf), 'utf8');
    const i = text.indexOf('location ~ ^/assimilis-desktop-updates/');
    assert.ok(i > 0 && text.slice(i, i + 400).includes('auth_request /_assimilis_owner_check;'), conf);
  }
  const wf = fs.readFileSync(path.join(repo, '.github/workflows/desktop.yml'), 'utf8');
  assert.match(wf, /npm version --no-git-tag-version --allow-same-version "0\.2\.\$\{\{ github\.run_number \}\}"/);
  assert.match(wf, /installers\/latest\.json/);
});

// DAOP deliverable 2 (2026-11-16): the owner chooses how updates come: automatically, ask first, or only by hand,
// and can skip a version.
test('the three update modes and skipping a version', () => {
  const avail = { state: 'available', version: '0.2.20' };
  assert.equal(u.decide(avail, { mode: 'auto' }), 'install');                       // as before
  assert.equal(u.decide(avail, { mode: 'ask' }), 'offer');
  assert.equal(u.decide(avail, { mode: 'manual' }), 'none');
  assert.equal(u.decide(avail, { mode: 'nonsense' }), 'install');                   // an odd setting stays as before
  assert.equal(u.decide(avail, { mode: 'auto', skipped: '0.2.20' }), 'skip');
  assert.equal(u.decide(avail, { mode: 'ask', skipped: '0.2.20' }), 'skip');
  assert.equal(u.decide(avail, { mode: 'auto', skipped: '0.2.19' }), 'install');    // a skip is for one version
  for (const mode of ['auto', 'ask', 'manual']) {                                   // checking by hand always asks
    assert.equal(u.decide(avail, { mode, byHand: true }), 'offer');
    assert.equal(u.decide(avail, { mode, skipped: '0.2.20', byHand: true }), 'offer');
  }
  for (const state of ['current', 'no-file', 'unreachable']) assert.equal(u.decide({ state }, { mode: 'auto' }), 'none');
  assert.equal(u.decide(null, {}), 'none');
  assert.ok(!u.shouldCheck('manual', false) && u.shouldCheck('manual', true) && u.shouldCheck('ask', false) && u.shouldCheck('auto', false));
  assert.deepEqual(u.MODES, ['auto', 'ask', 'manual']);
  assert.equal(u.cleanVersion('0.2.20'), '0.2.20');
  assert.equal(u.cleanVersion('../x'), '');
});

test('the tray says where updates stand', () => {
  assert.equal(u.statusText({ state: 'available', version: '0.2.20' }, '0.2.9'), 'Version 0.2.20 is ready (you have 0.2.9)');
  assert.equal(u.statusText({ state: 'current' }, '0.2.9'), 'Up to date (version 0.2.9)');
  assert.equal(u.statusText({ state: 'downloading', version: '0.2.20' }, '0.2.9'), 'Downloading version 0.2.20…');
  assert.match(u.statusText({ state: 'failed', error: 'the download did not match its checksum' }, '0.2.9'), /^The last update failed: the download/);
  assert.equal(u.statusText({ state: 'idle' }, '0.2.9'), 'Version 0.2.9');
  assert.equal(u.statusText(null, '0.2.9'), 'Version 0.2.9');
});

test('the choice and the skipped version are saved and cleaned', () => {
  const core = require('../lib/core');
  const d = core.cleanSettings(null);
  assert.equal(d.updateMode, 'auto'); assert.equal(d.skipVersion, '');
  const s = core.cleanSettings({ updateMode: 'ask', skipVersion: '0.2.20' });
  assert.equal(s.updateMode, 'ask'); assert.equal(s.skipVersion, '0.2.20');
  const bad = core.cleanSettings({ updateMode: 'always', skipVersion: '0.2.20; rm -rf' });
  assert.equal(bad.updateMode, 'auto'); assert.equal(bad.skipVersion, '');
});

test('the app offers Update now, Skip this version or Later, and the tray has the choice', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /if \(!updater\.shouldCheck\(settings\.updateMode, byHand\)\) return updateState;/);
  assert.match(main, /const action = updater\.decide\(found, \{ mode: settings\.updateMode, skipped: settings\.skipVersion, byHand \}\);/);
  assert.match(main, /buttons: \['Update now', 'Skip this version', 'Later'\], defaultId: 0, cancelId: 2/);
  assert.match(main, /checkboxLabel: 'Install future updates automatically'/);
  assert.match(main, /if \(r\.response === 1\) \{ settings\.skipVersion = found\.version; save\(\);/);
  assert.match(main, /if \(updateOffered !== found\.version\) \{/);                 // a background offer, once per version
  assert.match(main, /\{ label: 'Updates \(version ' \+ app\.getVersion\(\) \+ '\)', submenu: updateMenu\(\) \}/);
  for (const label of ['Install updates automatically', 'Ask me before updating', 'Only when I check', 'Check for updates now'])
    assert.ok(main.includes("label: '" + label + "'"), label);
  assert.ok(!/Check for updates \(version/.test(main));
});
