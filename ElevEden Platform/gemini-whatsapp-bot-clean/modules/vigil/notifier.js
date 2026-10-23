'use strict';
// Vigil's voice: short WhatsApp messages to the owner, with cooldowns and an hourly cap so a noisy night
// cannot flood the phone (or get the number flagged). Every message starts "[Eden] [Vigil]" so Eden's own
// self-loop guard never treats it as a command. Nothing secret-looking leaves: text is redacted first.

const ICON = { INFO: 'ℹ️', LOW: '🟡', MEDIUM: '🟠', HIGH: '🔴', CRITICAL: '🚨' };
const COOLDOWN_MS = { MEDIUM: 6 * 3600e3, HIGH: 2 * 3600e3, CRITICAL: 30 * 60e3 };
const MAX_SENDS_PER_FINDING = 4; // after that, stay quiet until it is resolved and comes back
const HOURLY_CAP = 8; // everything except CRITICAL
const HOURLY_CAP_CRITICAL = 20; // an absolute ceiling, even for CRITICAL
const MAX_CHARS = 900;
const PREFIX = '[Eden] [Vigil] ';

const SECRET = /(sk-[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{30,}|gh[pousr]_[A-Za-z0-9]{30,}|xox[abprs]-[A-Za-z0-9-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)|(?:bearer|token|password|passwd|secret|api[_-]?key)["'\s:=]+[A-Za-z0-9._~+/=-]{8,}|\b[A-Fa-f0-9]{40,}\b)/gi;
const redact = (text) => String(text == null ? '' : text).replace(SECRET, '[hidden]');
const clip = (text, n = MAX_CHARS) => (text.length > n ? text.slice(0, n - 1) + '…' : text);

function createNotifier({ send, recipients = () => [], store, modes, now = Date.now }) {
  const st = store.state;
  const stamp = () => now();

  const capLeft = (critical) => {
    const hourAgo = stamp() - 3600e3;
    st.hourly = st.hourly.filter((t) => t > hourAgo);
    return st.hourly.length < (critical ? HOURLY_CAP_CRITICAL : HOURLY_CAP);
  };

  async function deliver(body, { critical = false, kind = 'alert' } = {}) {
    const text = clip(PREFIX + redact(body));
    const to = recipients();
    if (!to.length) { store.audit('notify_skipped', { kind, why: 'no owner phone configured' }); return { sent: false, why: 'no-recipient' }; }
    if (!capLeft(critical)) { store.audit('notify_skipped', { kind, why: 'hourly cap' }); return { sent: false, why: 'hourly-cap' }; }
    let delivered = 0;
    for (const phone of to) {
      try { await send(phone, text); delivered++; } catch (e) { store.audit('notify_failed', { kind, error: String(e.message || e).slice(0, 120) }); }
    }
    if (delivered) { st.hourly.push(stamp()); store.audit('notify_sent', { kind, chars: text.length, to: delivered }); }
    store.save();
    return { sent: delivered > 0, why: delivered ? 'sent' : 'send-failed', text };
  }

  function formatFinding(f, approval) {
    const tier = f.rating.tier;
    const lines = [`${ICON[tier]} ${tier} ${f.rating.score}/100 — ${f.title}`];
    if (f.detail) lines.push(f.detail);
    lines.push(`Why: ${f.rating.reasons.join(', ')}.`);
    if (f.recommended) lines.push(`Suggest: ${f.recommended}`);
    if (approval) lines.push(`Needs you: reply "approve ${approval.id}" or "deny ${approval.id}" (expires in 24h).`);
    else if (f.decision && !f.decision.needsHuman) lines.push('No approval needed: it only reads or is low risk.');
    if (modes.dryRun && f.decision && !f.decision.readOnly) lines.push('Mode: DRY RUN, nothing has been changed.');
    return lines.join('\n');
  }

  // Immediate message for MEDIUM and above, once per cooldown; LOW and INFO wait for the digest.
  async function notifyFinding(f, approval) {
    const tier = f.rating.tier;
    if (!COOLDOWN_MS[tier]) return { sent: false, why: 'digest-only' };
    const rec = st.sent[f.fingerprint] || { at: 0, count: 0 };
    if (rec.count >= MAX_SENDS_PER_FINDING) return { sent: false, why: 'quiet-until-resolved' };
    if (rec.at && stamp() - rec.at < COOLDOWN_MS[tier]) return { sent: false, why: 'cooldown' };
    const r = await deliver(formatFinding(f, approval), { critical: tier === 'CRITICAL', kind: 'finding' });
    if (r.sent) { st.sent[f.fingerprint] = { at: stamp(), count: rec.count + 1, tier }; store.save(); }
    return r;
  }

  const textInflight = new Set();
  const TEXT_COOLDOWN_MS = 5 * 60e3;
  async function notifyText(message, { critical = false, kind = 'note' } = {}) {
    if (kind === 'digest') return deliver(String(message), { critical, kind });
    const key = require('crypto').createHash('sha256').update(JSON.stringify([kind, critical, clip(PREFIX + redact(message))])).digest('hex');
    st.textSent ||= {};
    for (const [id, at] of Object.entries(st.textSent)) if (!Number.isFinite(at) || stamp() - at >= TEXT_COOLDOWN_MS) delete st.textSent[id];
    if (textInflight.has(key)) return { sent: false, why: 'duplicate-inflight' };
    if (Object.prototype.hasOwnProperty.call(st.textSent, key)) return { sent: false, why: 'cooldown' };
    textInflight.add(key);
    try {
      const result = await deliver(String(message), { critical, kind });
      if (result.sent) {
        st.textSent[key] = stamp();
        const keys = Object.keys(st.textSent);
        for (const id of keys.slice(0, Math.max(0, keys.length - 200))) delete st.textSent[id];
        store.save();
      }
      return result;
    } finally { textInflight.delete(key); }
  }

  // Forget findings that no longer show up, so a return is announced again.
  function clearResolved(activeFingerprints) {
    const active = new Set(activeFingerprints);
    for (const fp of Object.keys(st.sent)) if (!active.has(fp)) delete st.sent[fp];
    store.save();
  }

  function formatDigest(summary, pendingCount) {
    const c = summary?.counts || {};
    const found = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'].filter((t) => c[t]).map((t) => `${c[t]} ${t}`).join(', ');
    const lines = [`🛡️ Daily report: ${summary?.checksToday || 0} checks, ${found || 'no findings'}.`];
    if (summary?.score != null) lines.push(`Host score ${summary.score}/100${summary.complete ? '' : ' (some checks could not run)'}.`);
    for (const f of (summary?.quiet || []).slice(0, 5)) lines.push(`• ${f.tier} ${f.title}`);
    lines.push(pendingCount ? `${pendingCount} waiting for your decision. Reply "vigil pending".` : 'Nothing is waiting for you.');
    lines.push(`Mode: auto-response ${modes.autoResponse ? 'on' : 'off'}, force-approval ${modes.forceApproval ? 'on' : 'off'}, dry-run ${modes.dryRun ? 'on' : 'off'}.`);
    return lines.join('\n');
  }

  return { deliver, formatFinding, notifyFinding, notifyText, clearResolved, formatDigest, ICON, PREFIX };
}

module.exports = { createNotifier, redact, clip, COOLDOWN_MS, HOURLY_CAP, HOURLY_CAP_CRITICAL, MAX_SENDS_PER_FINDING, PREFIX };
