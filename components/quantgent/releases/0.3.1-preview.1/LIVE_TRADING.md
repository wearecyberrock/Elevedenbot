# Quantgent real-trading controls — 0.3.0-preview.1

## Owner workflow

1. Keep **Account environment → Demo** in Settings. Enter PAT, App ID and demo account ID, save, wait for the revision reload and verify the saved account. Use a trade-scoped PAT, never payment/withdrawal privileges, and never send the token through chat.
2. Choose a supported synthetic index and strategy on Trade. Start explicitly. The engine is a VPS service, not browser-side execution. Watch its risk/kill/connection status; a risk halt stops new entries and is not a promise of automatic recovery.
3. The readiness panel records observed demo engine runtime. Require at least 24 accumulated running hours, a settled demo trade, broker contract + signed statement matching for every recorded settlement, and a server-fetched historical-tick comparison for the current code signature. Paused time, process downtime and long observation gaps are not credited. Review generation rechecks pending proof for the currently configured demo account. Complete that before changing to real credentials.
4. Stop and drain the demo session. Generate/inspect the readiness report for the chosen market. It requests up to 5,000 public historical ticks (the broker may return fewer; the actual count is displayed), chronological holdouts, fixed risk controls and an explicit assumed net payout—not actual fills or profitability certification. The chosen strategy must have simulated holdout trades and its own reconciled demo trade on that market.
5. Once the independent release review also passes, save **Account environment → Real** with the actual real account ID and appropriate PAT. Save/reload and verify are separate from permission. A real account is never silently treated as demo: REST account type, official OTP socket path and account/currency identity are checked.
6. Click **Enable real trading** in Settings. Confirm the exact verified account ID, acknowledge possible loss and enter maximum stake and daily net-loss amounts in its account currency. The permission is scoped to that account, credential revision, strategy and market. These amounts can only tighten the fixed risk rules; a restart or strategy change cannot loosen stored same-day risk.
7. Enabling permission does not start the bot or submit a buy. Choose **Start bot** separately. Manual live purchases also require the exact live account ID. The transport rechecks runtime permission and budget immediately before a real buy.

## Revocation and limits

Pause, kill, process restart, credential changes, engine halt or generating a new readiness review revoke real permission. Disabling permission stops new entries; submitted contracts still settle. Unknown purchases remain persisted and block a new session until broker reconciliation. Never retry an uncertain buy blindly.

Fixed maximums remain 1% stake per trade, 2% daily loss, 5% drawdown, 50 trades/day, 3 consecutive losses before a 30-minute cooling-off period, and 60 seconds between trades. Explicit absolute limits are additionally bounded to stake 0.35–10 and daily net loss between stake and 100 account-currency units. Small accounts may have no affordable stake within these rules. Neither passing these operational checks nor a handful of wins demonstrates an edge.

## Independent review gate — currently BLOCKED

The available Antigravity review backend returned RESOURCE_EXHAUSTED / HTTP 429 on a harmless prerequisite check. It did not review this code. No approval receipt has been created. Production real permission must remain locked, even if request JSON claims readiness or review approval. The UI reports the missing approval.

After an actual independent review of the frozen candidate and any necessary fixes, the operator must bind the completed verdict to the exact `evidenceSignature()` and retain the reviewer/test evidence. Only a root-owned, non-group/world-writable `LIVE-REVIEW.json` in the immutable release, with genuine `passed: true`, nonempty `reviewer` and matching `codeSignature`, satisfies the production check. Do not fabricate this file to bypass the blocker. Install the reviewed release and restart at a stopped lifecycle boundary. Runtime approval is read at service creation; no automatic real permission is restored.

## Verification boundaries

Synthetic tests exercise real form submission, private fixture persistence, process reload, the permission modal, wrong-identity rejection, explicit risk amounts, revocation, low-level buy fencing and desktop/mobile layouts. A seeded synthetic readiness fixture is only a software test; it is not a completed 24-hour demo run, live broker settlement or trading-performance evidence. The production owner login and authenticated purchases still require the owner's credentials and consent. Local Unix-socket owner headers are not proof of the production login flow.

Keep 0.2.1-preview.1 and prior systemd units as fallback. Preserve `/var/lib/assimilis-quantgent` and the root-only credential file; never launch two execution workers for one account. Do not commit `[verified]` or claim independent approval while the reviewer is unavailable.
