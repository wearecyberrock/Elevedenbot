// Copies the shared brand files into the app, so the desktop character is the same code and art as the World's
// (webui/static/brand is the one source of truth; AGENTS.md section 6).
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.resolve(ROOT, '..', '..', 'webui', 'static', 'brand');
const FILES = ['assimilis-logo-live.js', 'assimilis-buddy.js', 'assimilis-mascot-animated.svg', 'assimilis-icon-128.png', 'assimilis-icon-64.png'];

function sync(dest = path.join(ROOT, 'app', 'brand')) {
  fs.mkdirSync(dest, { recursive: true });
  for (const f of FILES) fs.copyFileSync(path.join(SRC, f), path.join(dest, f));
  return FILES.length;
}

if (require.main === module) console.log(`brand: ${sync()} files copied`);
module.exports = { sync, FILES, SRC };
