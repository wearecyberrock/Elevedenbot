#!/usr/bin/env node
// Copies the World's own files (webui/static) into www/static/, in the folder the phone shell carries. The same World
// as the VPS and the desktop: nothing is rewritten. www/index.html is the World's page, so the shell opens straight
// into it; the page finds its files under static/, as it does on a server (it sets its own base address).
//   node scripts/sync-world.js [out-dir]      (default: www/ next to this file's folder)
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const HERE = path.resolve(__dirname, '..');
const REPO = path.resolve(HERE, '..', '..');
const SRC = path.join(REPO, 'webui', 'static');
// Not needed on a phone: the retired classic shell's stylesheet and scripts, and source maps.
const SKIP = new Set(['style.css', 'index.html']);

function sync(out = path.join(HERE, 'www')) {
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.join(out, 'static'), { recursive: true });
  let files = 0, bytes = 0;
  const walk = (dir, rel) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const from = path.join(dir, e.name), to = path.join(out, 'static', rel, e.name);
      if (e.isSymbolicLink() || e.name.startsWith('.') || e.name.endsWith('.map')) continue;
      if (e.isDirectory()) { fs.mkdirSync(to, { recursive: true }); walk(from, path.join(rel, e.name)); continue; }
      if (!rel && SKIP.has(e.name)) continue;
      fs.copyFileSync(from, to);
      files += 1; bytes += fs.statSync(from).size;
    }
  };
  walk(SRC, '');
  fs.copyFileSync(path.join(SRC, 'notes.html'), path.join(out, 'index.html'));
  let commit = '';
  try { commit = execFileSync('git', ['-C', REPO, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim(); } catch (_) {}
  fs.writeFileSync(path.join(out, 'assimilis-phone.json'), JSON.stringify({ world_from: 'webui/static', commit, files }, null, 1) + '\n');
  return { out, files, bytes, commit };
}

if (require.main === module) {
  const r = sync(process.argv[2] ? path.resolve(process.argv[2]) : undefined);
  console.log(`world: ${r.files} files, ${(r.bytes / 1048576).toFixed(1)} MB, from ${r.commit || 'this checkout'} -> ${path.relative(process.cwd(), r.out) || r.out}`);
}
module.exports = { sync, SRC };
