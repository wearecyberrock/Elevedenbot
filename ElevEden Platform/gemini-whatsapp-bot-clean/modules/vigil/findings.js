'use strict';
// Turns a Chappa defense_guard.py --json report into rated findings. Read-only: nothing here touches the server.
const { isIPv4 } = require('net');
const crypto = require('crypto');
const { rateFinding, decide } = require('./riskRating');

const fingerprint = (...parts) => crypto.createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 16);
const tagSeverity = (text) => {
  const m = /^\[(critical|high|warning|medium|coverage warning)\]/i.exec(String(text).trim());
  const t = (m && m[1].toLowerCase()) || '';
  return t === 'critical' ? 'critical' : t === 'high' ? 'high' : t === 'warning' || t === 'medium' ? 'medium' : t === 'coverage warning' ? 'info' : 'medium';
};
const stripTag = (text) => String(text).replace(/^\[[^\]]+\]\s*/, '').trim();

// How much failed-login noise is worth saying anything about. Buckets stop the same total re-alerting.
const bruteBucket = (n) => (n >= 5000 ? 4 : n >= 500 ? 3 : n >= 50 ? 2 : n > 0 ? 1 : 0);

function findingsFromReport(report) {
  const out = [];
  const add = (f) => out.push({ source: 'chappa-defense-guard', ...f, fingerprint: fingerprint(f.kind, f.key || f.title) });

  for (const rec of report?.recommendations || []) {
    const text = String(rec);
    const port = /^\[[^\]]+\]\s*Port (\d+)\s*\(([^)]+)\)/i.exec(text);
    if (port) {
      add({ kind: 'exposed_port', key: port[1], title: `Port ${port[1]} (${port[2]}) is open to the internet`, detail: stripTag(text), severity: tagSeverity(text), confidence: 0.95,
        asset: 'high', exposure: 'public', recommended: `Bind ${port[2]} to 127.0.0.1 or block port ${port[1]} in UFW.`, action: { kind: 'change_firewall', reversibility: 'reversible' } });
    }
  }
  for (const issue of report?.integrity?.issues || []) {
    add({ kind: 'secret_tracked', key: String(issue).slice(0, 80), title: 'A secret or customer file is tracked by git', detail: stripTag(issue), severity: 'critical', confidence: 0.95,
      asset: 'protected', exposure: 'internal', recommended: 'Remove it from git history, then rotate every secret it contained.', action: { kind: 'rotate_credentials', reversibility: 'hard', protectedAsset: true } });
  }
  for (const w of report?.resources?.warnings || []) {
    add({ kind: 'low_memory', key: 'memory', title: 'The server is low on memory', detail: stripTag(w), severity: 'medium', confidence: 0.9, asset: 'high', exposure: 'none',
      recommended: 'Check which process is using the memory (read-only).', action: { kind: 'read_only', readOnly: true } });
  }
  const brute = report?.brute_force_attacks;
  const failed = Number(brute?.failed_attempts) || 0;
  const bucket = bruteBucket(failed);
  if (brute?.status === 'observed' && bucket >= 2) {
    const top = (brute.top_attacker_ips || []).filter((x) => x && typeof x.ip === 'string' && isIPv4(x.ip)).slice(0, 3);
    add({ kind: 'ssh_bruteforce', key: `bucket-${bucket}`, title: `${failed} failed SSH logins in the auth log`,
      detail: top.length ? `Top sources: ${top.map((x) => `${x.ip} (${x.count})`).join(', ')}.` : 'No single source stands out.',
      severity: bucket >= 4 ? 'medium' : bucket === 3 ? 'low' : 'info', confidence: 0.9, asset: 'normal', exposure: 'public', top,
      recommended: top.length ? `Block ${top.map((x) => x.ip).join(', ')} in UFW and prefer SSH keys only.` : 'Prefer SSH keys only and consider fail2ban.',
      action: top.length ? { kind: 'change_firewall', reversibility: 'reversible' } : { kind: 'read_only', readOnly: true } });
  }
  if (/inactive/i.test(String(report?.coverage?.firewall?.status || ''))) {
    add({ kind: 'firewall_inactive', key: 'ufw', title: 'The UFW firewall reports inactive', detail: 'UFW is installed but not enforcing rules.', severity: 'medium', confidence: 0.8, asset: 'high', exposure: 'public',
      recommended: 'Review the rules, allow SSH first, then enable UFW (enabling without an SSH rule can lock you out).', action: { kind: 'change_firewall_default', reversibility: 'hard' } });
  }
  for (const name of report?.unavailable || []) {
    add({ kind: 'coverage_gap', key: name, title: `Could not check ${name === 'ssh_auth' ? 'SSH logins' : name === 'firewall' ? 'the firewall' : name}`, detail: 'The check had no access to its data source, so its result is unknown.',
      severity: 'info', confidence: 0.9, asset: 'normal', exposure: 'none', recommended: 'Run the audit with permission to read the source (read-only).', action: { kind: 'read_only', readOnly: true } });
  }
  return out;
}

// Attach the rating and the decision to every finding.
function rateAll(findings, modes) {
  return findings.map((f) => {
    const rating = rateFinding(f);
    return { ...f, rating: { score: rating.score, tier: rating.tier, reasons: rating.reasons }, decision: decide(rating, modes) };
  });
}

module.exports = { findingsFromReport, rateAll, fingerprint, bruteBucket };
