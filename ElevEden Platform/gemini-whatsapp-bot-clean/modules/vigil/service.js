'use strict';
// The defence cycle: run Chappa's defense_guard (read-only), turn the report into rated findings, ask the owner
// where a person must decide, and say what happened on WhatsApp. Nothing here changes the server.
const path = require('path');
const { spawn } = require('child_process');
const { findingsFromReport, rateAll, fingerprint } = require('./findings');
const { rateFinding, decide } = require('./riskRating');

const MIN_GAP_MS = 60 * 1000; // an agent asking again within a minute gets the last result
const MAX_OUTPUT = 1024 * 1024;

function runDefenseAudit({ repoRoot, spawnFn = spawn, platform = process.platform, timeoutMs = 90000 }) {
  return new Promise((resolve) => {
    const script = path.join(repoRoot, 'modules', 'chappa-bot', 'scripts', 'defense_guard.py');
    const [bin, args] = platform === 'win32' ? ['py', ['-3', script, '--json']] : ['python3', [script, '--json']];
    let child;
    try { child = spawnFn(bin, args, { cwd: repoRoot, windowsHide: true }); } catch (e) { return resolve({ ok: false, error: `could not start: ${e.message}` }); }
    let out = '', err = '', done = false;
    const finish = (r) => { if (done) return; done = true; clearTimeout(timer); resolve(r); };
    const timer = setTimeout(() => { try { child.kill(); } catch {} finish({ ok: false, error: 'timed out' }); }, timeoutMs);
    child.stdout?.on('data', (d) => { if (out.length < MAX_OUTPUT) out += d.toString('utf8'); });
    child.stderr?.on('data', (d) => { if (err.length < 4000) err += d.toString('utf8'); });
    child.on('error', (e) => finish({ ok: false, error: e.message }));
    child.on('close', (code) => {
      try { finish({ ok: true, report: JSON.parse(out) }); } catch { finish({ ok: false, error: (err || out || `exit ${code}`).trim().slice(0, 200) }); }
    });
  });
}

function createService({ repoRoot, store, notifier, approvals, modes, now = Date.now, runAudit = runDefenseAudit, spawnFn }) {
  const st = store.state;
  st.checks = st.checks || []; st.notes = st.notes || [];
  let inflight = null, last = null;

  async function cycle(source) {
    const run = await runAudit({ repoRoot, spawnFn });
    let findings;
    let report = null;
    if (run.ok) { report = run.report; findings = rateAll(findingsFromReport(report), modes); }
    else {
      const f = { kind: 'audit_failed', title: 'The Chappa defence check could not run', detail: String(run.error || 'unknown error'), severity: 'medium', confidence: 0.9, asset: 'high', exposure: 'none',
        recommended: 'Ask Hermes to check python3 and the Chappa scripts on the server (read-only).', action: { kind: 'read_only', readOnly: true }, source: 'chappa-defense-guard', fingerprint: fingerprint('audit_failed', 'x') };
      const rating = rateFinding(f);
      findings = [{ ...f, rating: { score: rating.score, tier: rating.tier, reasons: rating.reasons }, decision: decide(rating, modes) }];
    }
    const counts = {};
    const items = [];
    for (const f of findings) {
      counts[f.rating.tier] = (counts[f.rating.tier] || 0) + 1;
      let approval = null;
      const loud = f.rating.tier === 'MEDIUM' || f.rating.tier === 'HIGH' || f.rating.tier === 'CRITICAL';
      if (loud && f.decision.needsHuman && !f.decision.readOnly) {
        approval = approvals.request({ title: f.title, summary: f.detail, recommended: f.recommended, rating: f.rating, decision: f.decision, action: f.action, fingerprint: f.fingerprint });
      }
      const sent = approval && approval.status !== 'pending' ? { sent: false, why: `already-${approval.status}` } : await notifier.notifyFinding(f, approval);
      items.push({ title: f.title, tier: f.rating.tier, score: f.rating.score, fingerprint: f.fingerprint, needsHuman: f.decision.needsHuman && !f.decision.readOnly, approval: approval?.id || null, notified: sent.sent, why: sent.why });
    }
    notifier.clearResolved(findings.map((f) => f.fingerprint));
    st.checks = st.checks.filter((t) => t > now() - 24 * 3600e3); st.checks.push(now()); st.cycles++;
    const summary = {
      at: new Date(now()).toISOString(), source, ok: run.ok, score: report?.security_score ?? null, complete: report?.scan_complete ?? false, counts, findings: items,
      quiet: items.filter((i) => i.tier === 'LOW' || i.tier === 'INFO').map((i) => ({ tier: i.tier, title: i.title })),
    };
    st.lastAudit = summary;
    store.audit('defense_cycle', { source, ok: run.ok, score: summary.score, counts });
    store.save();
    last = { at: now(), summary };
    return summary;
  }

  function runCycle({ source = 'schedule' } = {}) {
    if (inflight) return inflight;
    if (source !== 'schedule' && last && now() - last.at < MIN_GAP_MS) return Promise.resolve({ ...last.summary, cached: true });
    inflight = cycle(source).finally(() => { inflight = null; });
    return inflight;
  }

  async function sendDigest() {
    st.checks = st.checks.filter((t) => t > now() - 24 * 3600e3);
    const base = st.lastAudit || {};
    const notes = st.notes.splice(0).slice(-3).map((n) => ({ tier: 'NOTE', title: n.text }));
    const summary = { counts: base.counts, score: base.score, complete: base.complete, checksToday: st.checks.length, quiet: [...(base.quiet || []), ...notes] };
    const r = await notifier.deliver(notifier.formatDigest(summary, approvals.list('pending').length), { kind: 'digest' });
    if (r.sent) st.lastDigestAt = now();
    store.save();
    return r;
  }

  const addNote = (text) => { st.notes.push({ at: now(), text: String(text).slice(0, 200) }); if (st.notes.length > 10) st.notes.shift(); store.save(); };

  function status() {
    return { modes, lastAudit: st.lastAudit || null, pending: approvals.list('pending'), checksToday: st.checks.filter((t) => t > now() - 24 * 3600e3).length, lastDigestAt: st.lastDigestAt || null, recent: store.recentAudit(20) };
  }

  return { runCycle, sendDigest, addNote, status };
}

module.exports = { createService, runDefenseAudit };
