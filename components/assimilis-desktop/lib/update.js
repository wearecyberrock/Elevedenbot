// Assimilis Desktop updates from the owner's own server (the repo is private, so no GitHub token in the app).
// The server keeps latest.json and the installers (webui/deployment/desktop-updates); the app fetches them with
// the signed-in session, checks the SHA-512, then installs: on Windows silently, then it restarts itself.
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

// The whole check, with the fetch and the file system passed in (so it can be tested without Electron).
async function check({ origin, current, platform, arch, fetchJson }) {
  if (!origin) return { state: 'no-server' };
  let manifest;
  try { manifest = await fetchJson(origin + '/assimilis-desktop-updates/latest.json'); }
  catch (e) { return { state: 'unreachable', error: String((e && e.message) || e) }; }
  if (!manifest || !isNewer(manifest.version, current)) return { state: 'current', version: current };
  const file = pickFile(manifest, platform, arch);
  if (!file) return { state: 'no-file', version: manifest.version };
  return { state: 'available', version: manifest.version, file, url: origin + '/assimilis-desktop-updates/' + file.name };
}

module.exports = { isNewer, pickFile, sha512Base64, check };
