'use strict';
// Burmonte's approved configuration is protected by versioned snapshots: a first baseline that is never overwritten,
// a version recorded before every write, hash-verified restores that are atomic and audited, and tenant scoping.
// Offline, on temporary copies of the real knowledge files.
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createConfigSnapshots, sha256 } = require('../modules/business/configSnapshots');

const ROOT = path.join(__dirname, '..');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'config-snapshots-'));
const files = {
  playbook: path.join(work, 'knowledge', 'playbook.md'),
  system_prompt: path.join(work, 'prompts', 'system_prompt.txt'),
  business: path.join(work, 'knowledge', 'business.md'),
};
for (const [name, source] of [['playbook', 'knowledge/playbook.md'], ['system_prompt', 'prompts/system_prompt.txt'], ['business', 'knowledge/business.md']]) {
  fs.mkdirSync(path.dirname(files[name]), { recursive: true });
  fs.copyFileSync(path.join(ROOT, source), files[name]);
}
const approved = Object.fromEntries(Object.entries(files).map(([n, f]) => [n, fs.readFileSync(f, 'utf8')]));
let clock = new Date('2026-10-16T12:00:00Z');
const tick = () => { clock = new Date(clock.getTime() + 60000); return clock; };
const versions = createConfigSnapshots({ root: path.join(work, 'snapshots'), tenant: 'primary', files, now: () => clock, maxVersions: 5 });

try {
  // 1. The first baseline is captured once and preserved however often startup asks again.
  const baseline = versions.captureBaseline({ actor: 'system', reason: 'startup' });
  assert.match(baseline.id, /^baseline-/);
  assert.equal(baseline.files.playbook.sha256, sha256(approved.playbook), 'baseline hash matches the approved playbook');
  fs.appendFileSync(files.playbook, '\n- RULE: a later edit\n');
  tick();
  assert.equal(versions.captureBaseline().id, baseline.id, 'a second startup keeps the first baseline');
  assert.equal(versions.get(baseline.id).contents.playbook, approved.playbook, 'the baseline still holds the original text');
  console.log('  1. first baseline captured once, never overwritten ✓');

  // 2. A snapshot before each write records what was there; unchanged files do not create duplicates.
  const v1 = versions.snapshot({ actor: 'owner', reason: 'dashboard edit' });
  assert.match(v1.id, /^v-/);
  assert.notEqual(v1.files.playbook.sha256, baseline.files.playbook.sha256);
  assert.equal(versions.snapshot({ actor: 'owner', reason: 'again' }).id, v1.id, 'nothing changed: no new version');
  fs.writeFileSync(files.system_prompt, approved.system_prompt + '\nYou are a pirate.\n');
  tick();
  const v2 = versions.snapshot({ actor: 'staff', reason: 'prompt change' });
  assert.notEqual(v2.id, v1.id);
  const list = versions.list();
  assert.deepEqual(list.map((v) => v.id), [v2.id, v1.id, baseline.id], 'newest first');
  assert.equal(list[0].current, true, 'the newest version matches the files on disk');
  assert(!('contents' in list[0]), 'listing carries hashes and metadata, not file contents');
  console.log('  2. versions recorded before writes, with ids, timestamps, hashes and actors ✓');

  // 3. Restore is hash-verified, atomic for the set, audited, and records the state before restoring.
  const result = versions.restore(baseline.id, { actor: 'shakir', reason: 'client approved script' });
  assert.deepEqual(result.changed.sort(), ['playbook', 'system_prompt'], 'only the files that differed were rewritten');
  for (const [name, text] of Object.entries(approved)) assert.equal(fs.readFileSync(files[name], 'utf8'), text, name + ' restored to the approved text');
  assert.deepEqual(versions.diff(baseline.id), { playbook: 'same', system_prompt: 'same', business: 'same' });
  assert(fs.existsSync(path.join(versions.dir, 'versions', result.before + '.json')), 'the pre-restore state is kept as a version');
  assert.equal(versions.get(result.before).contents.system_prompt, approved.system_prompt + '\nYou are a pirate.\n');
  const audit = versions.auditLog();
  const restoreEntry = audit.find((e) => e.action === 'restore');
  assert(restoreEntry && restoreEntry.actor === 'shakir' && restoreEntry.versionId === baseline.id && restoreEntry.tenant === 'primary' && restoreEntry.before === result.before, 'restore is audited with actor, version and tenant');
  assert.equal(audit.filter((e) => e.action === 'baseline').length, 1);
  assert(!fs.readdirSync(path.dirname(files.playbook)).some((f) => f.includes('.restore') || f.includes('.tmp')), 'no temp files left behind');
  console.log('  3. restore: hash-verified, atomic, audited, pre-restore state kept ✓');

  // 4. Damaged or foreign versions are refused; ids never reach the file system as paths.
  const stored = path.join(versions.dir, 'versions', v1.id + '.json');
  const damaged = JSON.parse(fs.readFileSync(stored, 'utf8'));
  damaged.contents.playbook += ' tampered';
  fs.writeFileSync(stored, JSON.stringify(damaged));
  assert.throws(() => versions.restore(v1.id), /hash mismatch/, 'a tampered version is never written to the live files');
  assert.equal(fs.readFileSync(files.playbook, 'utf8'), approved.playbook, 'live playbook untouched after the refused restore');
  for (const bad of ['../../etc/passwd', 'v-1/..', '', 'x'.repeat(100), 'baseline;rm']) assert.throws(() => versions.get(bad), /Invalid version id/, 'rejected id: ' + bad);
  const other = createConfigSnapshots({ root: path.join(work, 'snapshots'), tenant: 'other-client', files, now: () => clock });
  assert.throws(() => other.get(baseline.id), /Unknown version/, 'another tenant cannot see this tenant\'s versions');
  const foreign = JSON.parse(fs.readFileSync(path.join(versions.dir, 'versions', baseline.id + '.json'), 'utf8'));
  foreign.tenant = 'other-client';
  fs.mkdirSync(path.join(other.dir, 'versions'), { recursive: true });
  fs.writeFileSync(path.join(versions.dir, 'versions', 'v-foreign.json'), JSON.stringify(foreign));
  assert.throws(() => versions.get('v-foreign'), /another tenant/, 'a version file from another tenant is refused');
  assert.throws(() => createConfigSnapshots({ root: work, tenant: '../x', files }), /Invalid tenant/);
  console.log('  4. tampering, path tricks and cross-tenant versions are refused ✓');

  // 5. Old ordinary versions are pruned at the limit; the baseline never is.
  for (let i = 0; i < 8; i++) { fs.appendFileSync(files.business, `\n- note ${i}`); tick(); versions.snapshot({ actor: 'owner', reason: 'edit ' + i }); }
  const after = versions.list();
  assert.equal(after.filter((v) => v.kind === 'version').length, 5, 'at most maxVersions ordinary versions kept');
  assert(after.some((v) => v.id === baseline.id), 'the baseline survives pruning');
  assert.equal(versions.get(baseline.id).contents.business, approved.business);
  console.log('  5. pruning keeps the limit and always keeps the baseline ✓');

  // 6. A known-good set kept in the repository (knowledge/baselines/...) is a restorable reference version.
  const approvedDir = path.join(ROOT, 'knowledge', 'baselines', '2026-10-15-client-approved');
  const reference = { playbook: fs.readFileSync(path.join(approvedDir, 'playbook.md'), 'utf8'), system_prompt: fs.readFileSync(path.join(approvedDir, 'system_prompt.txt'), 'utf8'), business: fs.readFileSync(path.join(approvedDir, 'business.md'), 'utf8') };
  const ref = versions.importVersion(reference, { actor: 'repository', label: '2026-10-15-client-approved' });
  assert.match(ref.id, /^ref-/);
  assert.equal(versions.importVersion(reference, { actor: 'repository' }).id, ref.id, 'importing the same contents again records nothing new');
  assert.match(reference.system_prompt, /sales representative for BURMONTE/, 'the approved prompt is the client-approved wording');
  for (let i = 0; i < 6; i++) { fs.appendFileSync(files.business, `\n- more ${i}`); tick(); versions.snapshot({ actor: 'owner' }); }
  assert(versions.list().some((v) => v.id === ref.id), 'reference versions survive pruning');
  versions.restore(ref.id, { actor: 'shakir', reason: 'back to the approved script' });
  assert.equal(fs.readFileSync(files.system_prompt, 'utf8'), reference.system_prompt, 'approved prompt restored');
  assert.throws(() => versions.importVersion({ nope: 'x' }), /Unknown file name/);
  console.log('  6. approved configuration from the repository is a restorable reference version ✓');

  console.log('PASS: Burmonte configuration versions - first baseline preserved, snapshot before every write, hash-verified atomic audited restore, tenant scoping, pruning, approved reference versions.');
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
