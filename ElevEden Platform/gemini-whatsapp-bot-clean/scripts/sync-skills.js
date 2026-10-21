'use strict';
// Copies the canonical skills/ folder into the places agents read from:
//   .agents/skills  (Antigravity, Codex, Claude)   hermes/skills  (Hermes on the VPS)
// Usage: node scripts/sync-skills.js          copy
//        node scripts/sync-skills.js --check  exit 1 if a copy is out of date
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'skills');
const TARGETS = [path.join(ROOT, '.agents', 'skills'), path.join(ROOT, 'hermes', 'skills')];

const skillDirs = () => fs.readdirSync(SRC, { withFileTypes: true }).filter((d) => d.isDirectory() && fs.existsSync(path.join(SRC, d.name, 'SKILL.md'))).map((d) => d.name);
const files = (dir, base = dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? files(path.join(dir, e.name), base) : [path.relative(base, path.join(dir, e.name))]);
const norm = (b) => b.toString('utf8').replace(/\r\n/g, '\n');

function sync({ check = false } = {}) {
  const stale = [];
  if (!check) fs.writeFileSync(path.join(SRC, 'INDEX.md'), require('./build-skill-index').build()); // keep the index current
  const rootFiles = ['INDEX.md'];
  for (const f of rootFiles) for (const t of TARGETS) { const to = path.join(t, f), from = path.join(SRC, f); if (fs.existsSync(to) && norm(fs.readFileSync(from)) === norm(fs.readFileSync(to))) continue; stale.push(path.relative(ROOT, to)); if (!check) { fs.mkdirSync(t, { recursive: true }); fs.copyFileSync(from, to); } }
  for (const name of skillDirs()) for (const t of TARGETS) for (const f of files(path.join(SRC, name))) {
    const from = path.join(SRC, name, f), to = path.join(t, name, f);
    const same = fs.existsSync(to) && norm(fs.readFileSync(from)) === norm(fs.readFileSync(to));
    if (same) continue;
    stale.push(path.relative(ROOT, to));
    if (!check) { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); }
  }
  return stale;
}

if (require.main === module) {
  const check = process.argv.includes('--check');
  const stale = sync({ check });
  if (check && stale.length) { console.error('Out of date (run node scripts/sync-skills.js):\n  ' + stale.join('\n  ')); process.exit(1); }
  console.log(check ? 'Skill copies are up to date.' : 'Synced ' + skillDirs().length + ' skills (' + stale.length + ' files updated).');
}
module.exports = { sync, skillDirs, SRC };
