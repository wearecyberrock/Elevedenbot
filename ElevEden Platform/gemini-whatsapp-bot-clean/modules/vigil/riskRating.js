'use strict';
// Vigil risk rating: one transparent 0-100 score, five tiers, and a policy that says whether a person must approve.
//
//   score = severity (0-40) + confidence (0-20) + asset (0-15) + exposure (0-10) + action risk (0-15)
//
// Reading the score:
//   INFO < 25 <= LOW < 45 <= MEDIUM < 65 <= HIGH < 80 <= CRITICAL
//
// Fail-safe: anything missing or unrecognised is rated as if it were worse, never better.
// Read-only work (a Chappa check, a notification) never needs approval because it changes nothing.
// Anything that changes the server needs a person unless every safeguard below says it is safe.

const SEVERITY_POINTS = { info: 0, low: 10, medium: 20, high: 32, critical: 40 };
const ASSET_POINTS = { low: 0, normal: 5, high: 10, protected: 15 };
const EXPOSURE_POINTS = { none: 0, internal: 4, public: 10 };
const ACTION_POINTS = { readonly: 0, reversible: 5, hard: 10, irreversible: 15 };

const TIERS = ['INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const TIER_FLOORS = [0, 25, 45, 65, 80];

// Actions that never run without a person, whatever the score says.
const NEVER_AUTO_KINDS = new Set([
  'isolate_host', 'stop_service', 'restart_service', 'restart_eleveden', 'change_ssh', 'change_firewall_default',
  'delete_data', 'modify_env', 'modify_secrets', 'rotate_credentials', 'disable_account', 'kill_process', 'modify_code',
]);

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const pick = (table, value, fallback) => (Object.prototype.hasOwnProperty.call(table, value) ? value : fallback);

function normalize(input = {}) {
  const action = input.action || {};
  const confidenceRaw = Number(input.confidence);
  // Only an explicit, recognised read-only label (or an omitted label with a
  // read-only claim) is safe. A conflicting change/unknown label wins.
  const kind = String(action.kind || '').toLowerCase();
  const readOnly = (!kind || kind === 'read_only') &&
    (action.readOnly === true || action.reversibility === 'readonly') &&
    (action.reversibility === undefined || action.reversibility === 'readonly');
  return {
    severity: pick(SEVERITY_POINTS, String(input.severity || '').toLowerCase(), 'medium'),
    confidence: Number.isFinite(confidenceRaw) ? clamp(confidenceRaw, 0, 1) : 0.5,
    asset: pick(ASSET_POINTS, String(input.asset || '').toLowerCase(), 'normal'),
    exposure: pick(EXPOSURE_POINTS, String(input.exposure || '').toLowerCase(), 'internal'),
    action: {
      kind: String(action.kind || (readOnly ? 'read_only' : 'unspecified')).toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 48),
      readOnly,
      // An action we do not recognise is treated as hard to undo.
      reversibility: readOnly ? 'readonly' : action.reversibility === 'irreversible' ? 'irreversible' : (['block_ip', 'change_firewall'].includes(kind) || NEVER_AUTO_KINDS.has(kind)) && action.reversibility !== 'readonly'
        ? pick(ACTION_POINTS, String(action.reversibility || '').toLowerCase(), 'hard') : 'hard',
      protectedAsset: action.protectedAsset === true,
    },
  };
}

function tierOf(score) {
  let tier = 0;
  for (let i = 0; i < TIER_FLOORS.length; i++) if (score >= TIER_FLOORS[i]) tier = i;
  return TIERS[tier];
}

function rateFinding(input) {
  const n = normalize(input);
  const parts = {
    severity: SEVERITY_POINTS[n.severity],
    confidence: Math.round(n.confidence * 20),
    asset: ASSET_POINTS[n.asset],
    exposure: EXPOSURE_POINTS[n.exposure],
    action: ACTION_POINTS[n.action.reversibility],
  };
  let score = clamp(parts.severity + parts.confidence + parts.asset + parts.exposure + parts.action, 0, 100);
  const reasons = [`${n.severity} severity`, `${Math.round(n.confidence * 100)}% sure`];
  if (n.exposure === 'public') reasons.push('reachable from the internet');
  if (n.asset === 'protected' || n.action.protectedAsset) reasons.push('touches a protected asset');
  if (!n.action.readOnly) reasons.push(`action: ${n.action.reversibility === 'reversible' ? 'reversible change' : n.action.reversibility === 'hard' ? 'hard to undo' : 'cannot be undone'}`);
  // A confident critical finding is never rated below HIGH.
  let floored = false;
  if (n.severity === 'critical' && n.confidence >= 0.8 && score < TIER_FLOORS[3]) { score = TIER_FLOORS[3]; floored = true; }
  if (floored) reasons.push('confident critical finding');
  return { score, tier: tierOf(score), parts, confidence: n.confidence, severity: n.severity, normalized: n, reasons };
}

function modesFromEnv(env = process.env) {
  const on = (v, dflt) => {
    if (v === undefined || v === '') return dflt;
    if (/^(1|true|yes|on)$/i.test(String(v))) return true;
    if (/^(0|false|no|off)$/i.test(String(v))) return false;
    throw new Error('Invalid Vigil safety boolean');
  };
  // All three default to ON: nothing is applied until the owner turns them off on purpose.
  return {
    autoResponse: on(env.VIGIL_AUTO_RESPONSE, true),
    forceApproval: on(env.VIGIL_FORCE_APPROVAL, true),
    dryRun: on(env.VIGIL_DRY_RUN, true),
  };
}

// Decide what may happen. `proceed` is the single answer the agent obeys: true only when the action may be carried out now.
function decide(rating, modes = modesFromEnv({})) {
  const a = rating.normalized.action;
  const reasons = [];
  if (a.readOnly) {
    return { needsHuman: false, proceed: true, dryRun: false, readOnly: true, reasons: ['read-only: changes nothing'], tier: rating.tier };
  }
  let needsHuman = false;
  const need = (why) => { needsHuman = true; reasons.push(why); };
  if (modes.forceApproval) need('force-approval is on');
  if (rating.tier === 'MEDIUM' || rating.tier === 'HIGH' || rating.tier === 'CRITICAL') need(`rated ${rating.tier} (${rating.score}/100)`);
  if (a.reversibility === 'hard' || a.reversibility === 'irreversible') need('hard to undo');
  if (a.protectedAsset || rating.normalized.asset === 'protected') need('touches a protected asset');
  if (rating.confidence < 0.6) need(`only ${Math.round(rating.confidence * 100)}% sure`);
  if (NEVER_AUTO_KINDS.has(a.kind) || a.kind === 'unspecified') need(`"${a.kind}" always needs a person`);
  if (!needsHuman) reasons.push(`rated ${rating.tier} (${rating.score}/100), reversible, confident: safe to do without asking`);
  const dryRun = modes.dryRun === true;
  if (dryRun) reasons.push('dry-run is on: nothing is changed');
  if (!modes.autoResponse && !needsHuman) reasons.push('auto-response is off: ask before acting');
  // Without a person's yes the action may only proceed when auto-response is on and dry-run is off.
  const proceedWithoutPerson = !needsHuman && modes.autoResponse && !dryRun;
  return { needsHuman: needsHuman || !modes.autoResponse, proceed: proceedWithoutPerson, dryRun, readOnly: false, reasons, tier: rating.tier };
}

module.exports = { rateFinding, decide, modesFromEnv, normalize, tierOf, TIERS, TIER_FLOORS, NEVER_AUTO_KINDS, SEVERITY_POINTS, ASSET_POINTS, EXPOSURE_POINTS, ACTION_POINTS };
