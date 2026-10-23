'use strict';
// Vigil's small on-disk memory: an audit log (one JSON line per event) and a state file (approvals, cooldowns, counters).
// It lives in data/vigil/, which is not in git. Writes are atomic so a crash cannot leave half a file.
const fs = require('fs');
const path = require('path');

const AUDIT_MAX_BYTES = 2 * 1024 * 1024;
const APPROVAL_KEEP_MS = 30 * 24 * 3600 * 1000;

function createStore(dir, { now = Date.now } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const auditFile = path.join(dir, 'audit.jsonl');
  const stateFile = path.join(dir, 'state.json');
  const readJson = (file, dflt) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return dflt; } };
  const state = Object.assign({ nextApproval: 1, approvals: {}, sent: {}, hourly: [], lastDigestAt: 0, lastStartupAt: 0, lastAudit: null, cycles: 0 }, readJson(stateFile, {}));

  const save = () => {
    const tmp = stateFile + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(state, null, 1));
    fs.renameSync(tmp, stateFile);
  };
  const audit = (type, data = {}) => {
    try {
      const line = JSON.stringify({ at: new Date(now()).toISOString(), type, ...data }) + '\n';
      try { if (fs.statSync(auditFile).size > AUDIT_MAX_BYTES) fs.renameSync(auditFile, auditFile.replace(/\.jsonl$/, '.1.jsonl')); } catch {}
      fs.appendFileSync(auditFile, line);
    } catch {}
  };
  const recentAudit = (limit = 50) => {
    try { return fs.readFileSync(auditFile, 'utf8').trim().split('\n').slice(-limit).map((l) => JSON.parse(l)); } catch { return []; }
  };
  const prune = () => {
    const cutoff = now() - APPROVAL_KEEP_MS;
    for (const [id, a] of Object.entries(state.approvals)) if ((a.decidedAt || a.expiresAt || 0) < cutoff && a.status !== 'pending') delete state.approvals[id];
  };
  return { state, save, audit, recentAudit, prune, dir };
}

module.exports = { createStore };
