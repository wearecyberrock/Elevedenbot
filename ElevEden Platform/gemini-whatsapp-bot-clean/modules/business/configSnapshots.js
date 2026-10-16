'use strict';
// Versioned, hash-checked snapshots of one tenant's bot configuration (playbook, system prompt, business facts,
// hunt-mode playbook). The first capture is the baseline and is never overwritten; every later write to one of
// these files records a version first, so the client's approved script can always be brought back. Restores are
// scoped to the tenant, verified against the stored hashes, written atomically (temp file + rename, with rollback
// if a rename fails) and logged to an audit file. This versions configuration only: conversations, customer data
// and the database are outside its scope.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,80}$/; // tenant ids, file names and version ids: never path characters
const sha256 = (text) => crypto.createHash('sha256').update(String(text), 'utf8').digest('hex');
const readIf = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null);
const clip = (value, max) => String(value == null ? '' : value).slice(0, max);
const stamp = (date) => date.toISOString().replace(/[:.]/g, '-');

function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, file);
}

/**
 * @param {{root:string, tenant:string, files:Record<string,string>, now?:()=>Date, maxVersions?:number}} options
 *   root: directory for all tenants' snapshots (outside git); tenant: id; files: name -> absolute path.
 */
function createConfigSnapshots({ root, tenant, files, now = () => new Date(), maxVersions = 200 }) {
  if (!root) throw new TypeError('root is required.');
  if (!ID.test(String(tenant))) throw new TypeError('Invalid tenant id.');
  const names = Object.keys(files || {});
  if (!names.length) throw new TypeError('files must map names to paths.');
  for (const name of names) if (!ID.test(name)) throw new TypeError('Invalid file name: ' + name);

  const dir = path.join(root, tenant);
  const versionsDir = path.join(dir, 'versions');
  const indexFile = path.join(dir, 'index.json');
  const auditFile = path.join(dir, 'audit.log');

  const readIndex = () => {
    try {
      const idx = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
      if (idx.tenant === tenant && Array.isArray(idx.versions)) return idx;
    } catch { /* first use */ }
    return { tenant, versions: [] };
  };
  const writeIndex = (idx) => writeAtomic(indexFile, JSON.stringify(idx, null, 2));
  const audit = (entry) => {
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(auditFile, JSON.stringify({ at: now().toISOString(), tenant, ...entry }) + '\n', 'utf8');
  };
  const current = () => Object.fromEntries(names.map((n) => [n, readIf(files[n])]).filter(([, t]) => t !== null));
  const summarize = (contents) => Object.fromEntries(Object.entries(contents).map(([n, t]) => [n, { sha256: sha256(t), bytes: Buffer.byteLength(t, 'utf8') }]));
  const sameFiles = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // kinds: 'baseline' (first capture), 'version' (recorded before a write), 'reference' (a known-good set kept in
  // the repository). Only ordinary versions are ever pruned.
  function record(kind, { actor = 'system', reason = '', label = '' } = {}, contents = current()) {
    const at = now();
    const prefix = kind === 'baseline' ? 'baseline' : kind === 'reference' ? 'ref' : 'v';
    const id = `${prefix}-${stamp(at)}-${crypto.randomBytes(3).toString('hex')}`;
    const entry = { id, kind, tenant, createdAt: at.toISOString(), actor: clip(actor, 80), reason: clip(reason, 200), label: clip(label, 120), files: summarize(contents) };
    writeAtomic(path.join(versionsDir, id + '.json'), JSON.stringify({ ...entry, contents }, null, 2));
    const idx = readIndex();
    idx.versions.push(entry);
    const ordinary = idx.versions.filter((v) => v.kind === 'version'); // baselines and references are never pruned
    for (const old of ordinary.slice(0, Math.max(0, ordinary.length - maxVersions))) {
      try { fs.unlinkSync(path.join(versionsDir, old.id + '.json')); } catch { /* already gone */ }
      idx.versions = idx.versions.filter((v) => v.id !== old.id);
    }
    writeIndex(idx);
    audit({ action: kind, versionId: id, actor: entry.actor, reason: entry.reason, files: entry.files });
    return entry;
  }

  const api = {
    dir,
    tenant,
    /** Captures the first baseline once; later calls return that same baseline unchanged. */
    captureBaseline(meta = {}) {
      const existing = readIndex().versions.find((v) => v.kind === 'baseline');
      return existing || record('baseline', { reason: 'first baseline', ...meta });
    },
    /** Records the files as they are now (call it before writing one). Returns the last version if nothing changed. */
    snapshot(meta = {}) {
      const idx = readIndex();
      const last = idx.versions[idx.versions.length - 1];
      if (last && sameFiles(last.files, summarize(current()))) return last;
      return record('version', meta);
    },
    /**
     * Registers a known-good set of contents (for example the client-approved files kept in the repository under
     * knowledge/baselines/) as a restorable 'reference' version. The same contents are never recorded twice.
     */
    importVersion(contents, meta = {}) {
      const files = summarize(contents);
      if (!Object.keys(files).length) throw new TypeError('importVersion needs at least one file.');
      for (const name of Object.keys(files)) if (!names.includes(name)) throw new TypeError('Unknown file name: ' + name);
      const existing = readIndex().versions.find((v) => sameFiles(v.files, files));
      return existing || record('reference', meta, contents);
    },
    /** Newest first, without file contents; `current` marks versions identical to the files on disk now. */
    list() {
      const live = summarize(current());
      return readIndex().versions.map((v) => ({ ...v, current: sameFiles(v.files, live) })).reverse();
    },
    /** One version with its contents, verified against the stored hashes. */
    get(id) {
      if (!ID.test(String(id))) throw new Error('Invalid version id.');
      const file = path.join(versionsDir, id + '.json');
      if (!fs.existsSync(file)) throw new Error('Unknown version: ' + id);
      const version = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (version.tenant !== tenant) throw new Error('This version belongs to another tenant.');
      for (const [name, meta] of Object.entries(version.files || {})) {
        if (sha256(version.contents?.[name] ?? '') !== meta.sha256) throw new Error('Stored version is damaged (hash mismatch): ' + name);
      }
      return version;
    },
    /** Per file: 'same', 'changed' or 'missing' compared with the files on disk now. */
    diff(id) {
      const version = api.get(id);
      const live = summarize(current());
      return Object.fromEntries(Object.keys(version.files).map((n) => [n, !live[n] ? 'missing' : live[n].sha256 === version.files[n].sha256 ? 'same' : 'changed']));
    },
    /**
     * Restores every file of a version. The state before restoring is recorded first, every file is staged to a
     * temp file, then the renames happen together; if one fails the staged files are removed and the files already
     * swapped are put back, so the set is never left half restored.
     */
    restore(id, { actor = 'system', reason = '' } = {}) {
      const version = api.get(id);
      const before = api.snapshot({ actor, reason: 'before restore of ' + id });
      const plan = Object.entries(version.contents).filter(([name]) => files[name]).filter(([name, text]) => readIf(files[name]) !== text);
      const staged = [];
      try {
        for (const [name, text] of plan) {
          const tmp = `${files[name]}.${process.pid}.restore`;
          fs.mkdirSync(path.dirname(tmp), { recursive: true });
          fs.writeFileSync(tmp, text, 'utf8');
          staged.push({ name, tmp, previous: readIf(files[name]) });
        }
        const swapped = [];
        try {
          for (const s of staged) { fs.renameSync(s.tmp, files[s.name]); swapped.push(s); }
        } catch (e) {
          for (const s of swapped) if (s.previous !== null) fs.writeFileSync(files[s.name], s.previous, 'utf8');
          throw e;
        }
      } finally {
        for (const s of staged) { try { fs.unlinkSync(s.tmp); } catch { /* renamed or never written */ } }
      }
      const changed = plan.map(([name]) => name);
      audit({ action: 'restore', versionId: id, actor: clip(actor, 80), reason: clip(reason, 200), changed, before: before.id });
      return { restored: id, changed, before: before.id };
    },
    /** The audit trail, oldest first. */
    auditLog() {
      return (readIf(auditFile) || '').split('\n').filter(Boolean).map((line) => JSON.parse(line));
    },
  };
  return api;
}

module.exports = { createConfigSnapshots, sha256 };
