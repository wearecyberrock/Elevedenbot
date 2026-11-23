// Assimilis Desktop updates itself straight from GitHub: a public releases page that CI fills on every build
// (no server and no token needed). The owner's server mirror is the backup. Each installer's SHA-512 from
// latest.json is checked before it runs; on Windows it installs silently, then the app restarts itself.
const GITHUB_FEED = 'https://github.com/wearecyberrock/assimilis-releases/releases/latest/download/';
const crypto = require('crypto');

// "0.2.14" > "0.2.9"; anything that is not a version is never newer.
function isNewer(candidate, current) {
  const parse = (v) => (/^\d+(\.\d+){0,3}$/.test(String(v || '')) ? String(v).split('.').map(Number) : null);
  const a = parse(candidate), b = parse(current);
  if (!a || !b) return false;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] || 0, y = b[i] || 0;
    if (x !== y) return x > y;
  }
  return false;
}

// Which installer in latest.json is for this machine.
function pickFile(manifest, platform, arch) {
  const files = (manifest && manifest.files) || {};
  const key = platform === 'win32' ? 'win-x64' : platform === 'darwin' ? (arch === 'arm64' ? 'mac-arm64' : 'mac-x64') : null;
  const f = key && files[key];
  if (!f || !/^Assimilis-[A-Za-z0-9._-]+\.(exe|dmg|AppImage)$/.test(String(f.name || '')) || typeof f.sha512 !== 'string') return null;
  return { name: f.name, sha512: f.sha512, size: Number(f.size) || 0 };
}

function sha512Base64(buffer) { return crypto.createHash('sha512').update(buffer).digest('base64'); }

// Where to look, in order: GitHub first, then the owner's server (when one is set).
function sources(origin) {
  const out = [{ base: GITHUB_FEED, via: 'github' }];
  if (origin) out.push({ base: origin + '/assimilis-desktop-updates/', via: 'server' });
  return out;
}

// The whole check, with the fetch passed in (so it can be tested without Electron). The first source that answers
// decides; a newer version anywhere wins.
async function check({ origin, current, platform, arch, fetchJson, list }) {
  let best = null, lastErr = '';
  for (const src of list || sources(origin)) {
    let manifest;
    try { manifest = await fetchJson(src.base + 'latest.json', src.via); }
    catch (e) { lastErr = String((e && e.message) || e); continue; }
    if (!manifest || !isNewer(manifest.version, current)) { if (!best) best = { state: 'current', version: current, via: src.via }; continue; }
    const file = pickFile(manifest, platform, arch);
    if (!file) { if (!best) best = { state: 'no-file', version: manifest.version }; continue; }
    return { state: 'available', version: manifest.version, file, url: src.base + file.name, via: src.via };
  }
  return best || { state: 'unreachable', error: lastErr };
}

// How this computer takes updates (the tray's Updates menu):
//   auto   - check every 6 hours, then download, verify and install (Windows restarts the app by itself)
//   ask    - check every 6 hours, then offer it: Update now, Skip this version, or Later
//   manual - never check by itself; only "Check for updates now"
// A version the owner skipped is never offered again by a background check; checking by hand still shows it.
const MODES = Object.freeze(['auto', 'ask', 'manual']);
const VERSION = /^\d+(\.\d+){0,3}$/;
function cleanMode(mode) { return MODES.includes(mode) ? mode : 'auto'; }
function cleanVersion(v) { return VERSION.test(String(v || '')) ? String(v) : ''; }
function shouldCheck(mode, byHand) { return !!byHand || cleanMode(mode) !== 'manual'; }

// What to do with a check's result: 'install', 'offer', 'skip' (the owner skipped this version) or 'none'.
// Checking by hand always offers, so the owner chooses: update, skip, or later.
function decide(found, { mode, skipped, byHand } = {}) {
  if (!found || found.state !== 'available') return 'none';
  if (byHand) return 'offer';
  const m = cleanMode(mode);
  if (m === 'manual') return 'none';
  if (cleanVersion(skipped) && cleanVersion(skipped) === found.version) return 'skip';
  return m === 'auto' ? 'install' : 'offer';
}

// One line for the tray menu.
function statusText(st, current) {
  const s = (st && st.state) || 'idle';
  if (s === 'available') return 'Version ' + st.version + ' is ready (you have ' + current + ')';
  if (s === 'downloading') return 'Downloading version ' + st.version + '…';
  if (s === 'installing') return 'Installing version ' + st.version + '…';
  if (s === 'current') return 'Up to date (version ' + current + ')';
  if (s === 'no-file') return 'Version ' + st.version + ' has no installer for this computer yet';
  if (s === 'failed') return 'The last update failed: ' + String(st.error || 'unknown error').slice(0, 80);
  if (s === 'unreachable') return 'Could not check for updates';
  return 'Version ' + current;
}

module.exports = { GITHUB_FEED, MODES, sources, isNewer, pickFile, sha512Base64, check, cleanMode, cleanVersion, shouldCheck, decide, statusText };
