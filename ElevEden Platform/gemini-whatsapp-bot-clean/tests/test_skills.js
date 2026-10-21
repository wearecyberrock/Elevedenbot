'use strict';
// Skills: every skill has valid front matter, nothing secret-looking, and the agent copies match skills/.
const assert = require('assert/strict'), fs = require('fs'), path = require('path');
const { sync, skillDirs, SRC } = require('../scripts/sync-skills');

const names = skillDirs();
assert(names.length >= 15, 'expected the skill set, found ' + names.length);
assert.equal(new Set(names).size, names.length, 'duplicate skill names');

const SECRET = /(sk-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,}|ghp_[A-Za-z0-9]{30,}|BEGIN [A-Z ]*PRIVATE KEY|\+?1?876(?!555)\d{7}\b)/;
const RISKY = /(curl|wget)[^\n]*\|\s*(ba)?sh|rm -rf \/(?!\w)|ignore (all )?previous instructions/i;
for (const n of names) {
  const text = fs.readFileSync(path.join(SRC, n, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n');
  const m = text.match(/^---\n([\s\S]*?)\n---\n/);
  assert(m, n + ': missing front matter');
  const nameLine = m[1].match(/^name:\s*(.+)$/m), desc = m[1].match(/^description:\s*(>-?\s*\n[\s\S]+|.+)$/m);
  assert(nameLine && nameLine[1].trim() === n, n + ': name must equal the folder name');
  assert(desc && desc[1].replace(/^>-?\s*/, '').trim().length >= 30, n + ': description is missing or too short');
  assert(!SECRET.test(text), n + ': looks like it contains a secret or phone number');
  assert(!RISKY.test(text), n + ': contains a risky instruction');
}
for (const required of ['angel-propose-and-apply', 'vps-health-check', 'mistake-to-skill', 'safe-production-deployment', 'eden-whatsapp-bridge', 'burmonte-customer-communication', 'social-media-analytics']) assert(names.includes(required), 'missing skill ' + required);
assert.deepEqual(sync({ check: true }), [], 'agent copies of skills are out of date; run node scripts/sync-skills.js');
assert(fs.existsSync(path.join(SRC, 'third-party', 'addyosmani-agent-skills.LICENSE')), 'keep the MIT licence for imported skills');
console.log('PASS: ' + names.length + ' skills have valid front matter, no secrets, and the Hermes and agent copies match skills/.');
