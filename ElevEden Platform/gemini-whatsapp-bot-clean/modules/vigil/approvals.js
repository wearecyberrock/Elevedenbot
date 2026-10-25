'use strict';
// The owner's yes/no queue. An approval is an id (V-1, V-2, ...) plus what Vigil wants to do and how risky it is.
// Only the verified owner can decide one (the WhatsApp bridge checks that before calling handleOwnerText),
// or an administrator from the dashboard. Vigil never applies a change itself: its agent asks `check_approval`
// and acts only when `proceed` is true, which also needs dry-run to be off.
const { PREFIX } = require('./notifier');

const TTL_MS = 24 * 3600e3;
const CMD = /^(?:(?:hey|yow|yo)\s+eden[\s,:!.-]*)?(approve|yes|deny|no|reject)\s+v-?(\d{1,6})\s*[.!]?$/i;
const STATUS = /^(?:(?:hey|yow|yo)\s+eden[\s,:!.-]*)?vigil\s+(?:status|pending|list)\s*[.!]?$/i;

function createApprovals({ store, modes, now = Date.now }) {
  const st = store.state;
  const label = (a) => `V-${a.n}`;
  const expireOld = () => {
    let changed = false;
    for (const a of Object.values(st.approvals)) if ((a.status === 'pending' || a.status === 'approved') && (!Number.isFinite(a.expiresAt) || a.expiresAt <= now())) { a.status = 'expired'; a.decidedAt = now(); changed = true; store.audit('approval_expired', { id: label(a) }); }
    if (changed) store.save();
  };

  function request({ title, summary, recommended, rating, decision, action, fingerprint, scope }) {
    expireOld();
    // Same question already open, or the owner answered it less than 24 hours ago: do not ask again.
    const existing = Object.values(st.approvals).find((a) => fingerprint && a.fingerprint === fingerprint && (a.status === 'pending' || ((a.status === 'approved' || a.status === 'denied' || a.status === 'consumed') && (a.decidedAt || 0) > now() - TTL_MS)));
    if (existing) return { ...existing, id: label(existing), reused: true };
    const n = st.nextApproval++;
    const a = { n, status: 'pending', createdAt: now(), expiresAt: now() + TTL_MS, title: String(title || '').slice(0, 160), summary: String(summary || '').slice(0, 400), recommended: String(recommended || '').slice(0, 300),
      score: rating?.score, tier: rating?.tier, reasons: decision?.reasons || [], action: JSON.parse(JSON.stringify(action || {})), scope: scope ? JSON.parse(JSON.stringify(scope)) : null, fingerprint: fingerprint || null, dryRun: modes.dryRun };
    st.approvals[n] = a;
    store.audit('approval_requested', { id: label(a), title: a.title, tier: a.tier, score: a.score });
    store.prune(); store.save();
    return { ...a, id: label(a) };
  }

  const find = (id) => { const n = Number(String(id).replace(/^v-?/i, '')); return Number.isInteger(n) ? st.approvals[n] : null; };

  function get(id) {
    expireOld();
    const a = find(id);
    if (!a) return null;
    // Status reads never grant execution; consume is the only one-use grant.
    return { id: label(a), status: a.status, title: a.title, tier: a.tier, score: a.score, proceed: false, dryRun: modes.dryRun, decidedAt: a.decidedAt || null, expiresAt: a.expiresAt,
      fingerprint: a.fingerprint, scope: a.scope ? JSON.parse(JSON.stringify(a.scope)) : null };
  }

  function consume(id, fingerprint) {
    expireOld();
    const a = find(id);
    if (!a) return { status: 'not-found', proceed: false };
    if (a.status !== 'approved' || modes.dryRun || !a.scope || !fingerprint || fingerprint !== a.fingerprint) return get(id);
    // Synchronous state transition and persistence precede the grant. No await
    // allows concurrent calls in this process to obtain the same authorization.
    a.status = 'consumed'; a.consumedAt = now();
    store.audit('approval_consumed', { id: label(a), fingerprint: a.fingerprint });
    store.save();
    return { ...get(id), proceed: true };
  }

  function list(status) {
    expireOld();
    return Object.values(st.approvals).filter((a) => !status || a.status === status).sort((x, y) => y.n - x.n).map((a) => ({ id: label(a), status: a.status, title: a.title, tier: a.tier, score: a.score, recommended: a.recommended, expiresAt: a.expiresAt }));
  }

  function decide(id, decision, via = 'unknown') {
    expireOld();
    const a = find(id);
    if (!a) return { ok: false, error: 'not-found' };
    if (a.status !== 'pending') return { ok: false, error: a.status, id: label(a) };
    const verdict = /^(approve|yes)$/i.test(decision) ? 'approved' : 'denied';
    a.status = verdict; a.decidedAt = now(); a.decidedVia = via;
    store.audit('approval_decided', { id: label(a), verdict, via });
    store.save();
    return { ok: true, id: label(a), status: verdict, title: a.title, dryRun: modes.dryRun, proceed: false };
  }

  const parseCommand = (text) => {
    const body = String(text || '').trim();
    const m = CMD.exec(body);
    if (m) return { kind: /^(approve|yes)$/i.test(m[1]) ? 'approve' : 'deny', id: `V-${Number(m[2])}` };
    if (STATUS.test(body)) return { kind: 'status' };
    return null;
  };

  // Called by the WhatsApp bridge for verified owner messages. Returns the reply text, or null if it was not for Vigil.
  function handleOwnerText(text) {
    const cmd = parseCommand(text);
    if (!cmd) return null;
    if (cmd.kind === 'status') {
      const pending = list('pending');
      const head = `Mode: auto-response ${modes.autoResponse ? 'on' : 'off'}, force-approval ${modes.forceApproval ? 'on' : 'off'}, dry-run ${modes.dryRun ? 'on' : 'off'}.`;
      return PREFIX + (pending.length ? `${pending.length} waiting:\n${pending.slice(0, 6).map((p) => `${p.id} ${p.tier} ${p.title}`).join('\n')}\n${head}` : `Nothing is waiting for you.\n${head}`);
    }
    const r = decide(cmd.id, cmd.kind, 'whatsapp');
    if (!r.ok) return PREFIX + (r.error === 'not-found' ? `I have no ${cmd.id}.` : `${cmd.id} is already ${r.error}.`);
    if (r.status === 'denied') return PREFIX + `Denied ${r.id}. Nothing will be done: ${r.title}`;
    return PREFIX + (r.dryRun ? `Approved ${r.id}: ${r.title}\nDRY RUN is on, so nothing is changed yet. Turn dry-run off when you want approved actions carried out.`
      : `Approved ${r.id}: ${r.title}\nVigil may carry it out now and will report back here.`);
  }

  return { request, get, consume, list, decide, parseCommand, handleOwnerText, expireOld, TTL_MS };
}

module.exports = { createApprovals, TTL_MS };
