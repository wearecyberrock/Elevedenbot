// Copies the shared brand files into the app, so the desktop character is the same code and art as the World's
// (server/static/brand is the one source of truth; AGENTS.md section 6).
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.resolve(ROOT, '..', 'server', 'static', 'brand');
const ROAMIES_SRC = path.resolve(ROOT, '..', 'roamies', 'showcase', 'roamies');
const ROAMIES_FILES = ['core.js', '10-dither.js', '12-sidekick.js', 'sfx.js'];
const FILES = ['assimilis-logo-live.js', 'assimilis-buddy.js', 'assimilis-tokens.css', 'assimilis-eye.js', 'assimilis-app-icon-64.png', 'assimilis-app-icon-256.png'];
// The installer icon is the owner's reference icon (webui/scripts/gen_app_icon.py makes it from the brand reference).
const APP_ICON = 'assimilis-app-icon-512.png';

function sync(dest = path.join(ROOT, 'app', 'brand')) {
  fs.mkdirSync(dest, { recursive: true });
  for (const f of FILES) fs.copyFileSync(path.join(SRC, f), path.join(dest, f));
  const roamiesDest = path.join(ROOT, 'app', 'roamies');
  fs.mkdirSync(roamiesDest, { recursive: true });
  for (const f of ROAMIES_FILES) {
    const srcFile = path.join(ROAMIES_SRC, f);
    if (fs.existsSync(srcFile)) fs.copyFileSync(srcFile, path.join(roamiesDest, f));
  }
  fs.mkdirSync(path.join(ROOT, 'build'), { recursive: true });
  fs.copyFileSync(path.join(SRC, APP_ICON), path.join(ROOT, 'build', 'icon.png'));
  return FILES.length + ROAMIES_FILES.length;
}

if (require.main === module) console.log(`brand: ${sync()} files copied`);
module.exports = { sync, FILES, SRC, APP_ICON };
