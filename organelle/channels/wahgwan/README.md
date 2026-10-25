# Wha Gwan unified communications — disconnected preview

**New completion staging:** see [COMPLETION_STAGING.md](COMPLETION_STAGING.md) and `completion-stage-results.json` for the exercised dispatch/vault core and actual contained Hermes fixture turns. Those additions are staged, not connected or promoted; the public preview boundary below remains in force.

## What is live

https://elevedenbot.tech/wahgwan

Open it from the Assimilis Tools menu or the account portal. The preview preserves a WhatsApp-style green/dark inbox layout and uses the existing canonical login. It is a **local metadata/queue preview, not a connected messaging service or client-shipping approval**.

Working functions:

- Server-scoped account metadata for WhatsApp, Gmail, email, Telegram, Discord, Slack, Signal, Matrix, Teams and web chat.
- Multiple account/phone records and per-account bot/playbook metadata.
- Private durable local queue records, per-account/conversation idempotency, conflicting-replay rejection and bounded capacity.
- Creator/admin personal scopes; canonical client-business scopes; staff readiness only until assignments exist.
- Independent transcript/list scrolling, desktop and phone layouts, reachable composer, preserved per-account/bot/conversation drafts and stale-response fencing.
- Explicit disconnected, no inference and not-delivered labels. Metadata does not establish a phone or OAuth session.

No provider credentials are collected, no physical phone is paired, no Gmail mailbox is authorized, and no message has been sent to a provider by this work. Existing Eleveden/Eden, Burmonte and other client bots were not migrated, edited or restarted. The owner's client-testing phone is not bound as Prime authority.

## Implementation and deployment

- `hub/__init__.py`: new stdlib SQLite metadata/queue core. No LangBot core or GPL SDK source was imported.
- `tests/test_hub_store.py`: durable state, authority, concurrent limits, scope separation and duplicate-event regressions.
- `/opt/assimilis/controlplane/api.py`: canonical session-resolved HTTP glue under `/v1/wahgwan/{status,accounts,bots,messages}`.
- `/opt/assimilis/controlplane/deployment_app.py`: explicit hub enablement; other staged runtime/credential routes remain unavailable.
- `/opt/assimilis/webui/deployment/wahgwan.{html,css,js}`: new preview UI, no legacy admin socket proxy or shared customer-history feed.
- Service: `assimilis-accounts`, dedicated UID 997, loopback 8793. Existing no-new-privileges, read-only system, private homes, resource bounds and outbound-connect denial remain. Preview flag: `/etc/systemd/system/assimilis-accounts.service.d/wahgwan-preview.conf`.
- State: `/var/lib/assimilis-controlplane/wahgwan/hub.sqlite3`, private to that service account. No legacy session, chat store or provider key was copied into it.

The old `service.mjs` remains an **owner-only staged v1**; it is not exposed as a customer API and was not converted by silently trusting tenant IDs in request bodies.

## Evidence actually run

- Parent reran 14 core tests successfully.
- 50 control-plane/backend tests passed, including two overlapping real threaded HTTP clients against the actual hub/store, foreign-account denial, restart durability, duplicate events, conflict and capacity HTTP responses.
- 38 combined browser/gate/owner-navigation regressions passed, including 23 Wha Gwan cases. The separate authentication UI suite passed 28 cases.
- A private-network, non-root Waitress fixture exercised 14 real HTTP checks with the hub enabled and no real accounts changed.
- Five real public HTTPS checks passed: anonymous redirect, canonical Prime identity/readiness, account/bot form save/readback, durable local message/reload, desktop/mobile bounds and reachable composer. The fixture account metadata, bot and local message were removed and the ephemeral verification session revoked in that successful run.
- Live screenshots were inspected. A clipped raw-JSON capacity paragraph was replaced with readable local-limit labels and a failing-then-passing regression.
- A later full screenshot/check retake was interrupted. No check process or verification-labelled account rows remained when inspected afterward. The successful earlier run and fixture suites, not that interrupted retake, are the basis for the claims above.

Owner-local receipts: `/root/.hermes/cache/scratch/wahgwan-live-checks.json`; desktop/mobile screenshots `/root/.hermes/cache/scratch/wahgwan-live-{1440,320}.png`. Screenshots can contain synthetic verification labels; those records were removed. Do not treat those labels as real connected accounts.

## Source review and legal/safety boundaries

Review: `/opt/assimilis/digestion/reports/wahgwan-unified-source-review.{md,json}`. Parent verified its report binding and 46 reviewed file hashes.

- Hermes and the legacy application Git base: `61675f1c0ccd9615934e2d88e585576c954752d5`; existing legacy working modifications were preserved.
- Owner-confirmed LangBot: https://github.com/wearecyberrock/LangBot.git at `b8f7b295ba9efbfcbd4557161cd53ab9231be72b`.
- Hermes already contains linked-phone and Cloud WhatsApp adapters; source presence does not mean they have been connected to this hub.
- LangBot has no direct WhatsApp adapter. Its GPL subtree, deeper notice conflicts, custom distribution license, external SDK, default telemetry and runtime installation surfaces block blind adoption. Full source/license/dependency/security promotion is **not approved**.
- Legacy Wha Gwan has explicit proprietary notices despite package ISC metadata. This new private preview references its visual language; it does not declare the legacy product or assets open-source.

Preserve Hermes Agent/Nous Research attribution and every adopted component's licenses/notices. A source review or passing scan is not proof of harmlessness.

## Capacity: what the measurement means

`local-admission-benchmark.json` records one synthetic, local-only test: four tenant fixtures, eight account records each, 256 new queue records and 32 duplicate replays across eight threads. Scope and duplicate checks passed; there were **zero connected phone sessions, provider sends or inference calls**. Its elapsed time, latency and admission rate are not WhatsApp/Gmail/customer-delivery capacity.

Current configurable per-scope defaults are 64 account records, 256 bot records, 256 pending local records and 65536 bytes per envelope. These are protective software defaults, **not 64 active phone connections or a measured maximum customer count**. Provider quotas, consent, template/window rules, worker/browser memory, model spending, global fairness and persistence all need their own acceptance tests before increasing live traffic.

## Still required before client shipping

Transport adapter lifecycle and credential brokerage; per-client Gmail OAuth; official WhatsApp setup and optional separately paired linked-phone workers; verified incoming media; real contained Hermes inference; staff/bot assignments; handoff/pause/send races; queue lease/drain/dead-letter/uncertain-send logic; actual receipt ledger; provider-aware fairness/rate/budget controls; sustained load tests and migration/backup/rollback. Prime exact-session ingress is separate and remains pending.

Do not retry uncertain sends or repurpose a client's transport as the creator's private assistant. Keep current client playbooks, persona and history unchanged until a separately tested migration exists.

## Fallback

Verified account/configuration originals are in `/opt/assimilis/rollbacks/wahgwan-preview-20261024T145938Z`. To withdraw this preview, preserve hub state, disable/remove the preview service drop-in and restart only `assimilis-accounts`, then restore/validate the saved nginx configuration and menu/account entry files before reload. Do not delete new hub state or restore an older account database over newly registered users. No live rollback switchback was performed; backup integrity and feature-disabled behavior were checked separately.
