# Wha Gwan private setup frontend — staged source

Task t_cbf3f402. This is an implemented, locally exercised frontend slice, not deployment, live authorization, active messaging, whole-product parity or security certification. Backend/runtime source was read-only. No existing client bot, Prime, service configuration, provider selection, billing, credentials or profile was changed. No commits or pushes.

## Implemented contract

The green/dark inbox retains bounded thread and list panes, a reachable mobile composer, per-account/bot/conversation in-memory drafts, keyboard-native controls, canonical logout and epoch/abort stale-response fencing. Private setup also fences same-account operations with a browser revision: a mutation supersedes older reads, only the latest read may repaint, and refresh cannot release mutation-owned controls. Readback, errors and finalizers must match account, epoch and operation revision. This is display ordering, not server cancellation or cross-tab synchronization. Bot cards and selected thread have initials rather than invented logos. Channel filtering uses only canonical owned-account records; conversation search is case-insensitive ID substring search over loaded, selected-account/selected-bot local records. It is not global/customer/full-text/provider-history search. Empty/error states distinguish unavailable transport from local queue records. No fabricated timestamps, CRM facts, counts, staff grants or delivery badges.

Private setup is offered for a selected server-returned account to canonical developer/admin/client roles, never from local role hints. Staff remain readiness-only. Server authority remains definitive for every route. Cloud uses masked access_token/app_secret/verify_token inputs and explicit phone_number_id/graph_version; app_secret and verify_token are the backend's only optional fields. Inputs are cleared on submission, failure, context change, pagehide and logout; no secrets are read into forms or browser storage.

Actual routes below /assimilis-api/v1/wahgwan/accounts/{encoded-id}/:

- GET connection: nested connection configured/channel/status metadata; configured is not connected.
- POST credentials: {credential:{access_token,phone_number_id,graph_version, optional app_secret, optional verify_token}}. Cloud only. Read safe connection metadata back before claiming saved.
- POST verify: {}. Nested verification.status must be verified. Label is account identity verified for this request, NOT listening, connected or active messaging.
- POST disconnect: {}. Read configured=false back. Local removal is not provider revocation; verification disabled after removal.
- POST oauth/start: {}. Nested oauth.authorization_url/expires_at. Only explicit click navigates, and only to HTTPS accounts.google.com /o/oauth2/v2/auth with exact same-origin /wahgwan-oauth-callback redirect. Unsafe/expired targets fail closed.
- POST oauth/complete: {code,state}. Callback requires fresh canonical GET /me, matching principal, enabled=true and allowed canonical role before authenticated same-origin completion; read configured Gmail metadata back afterward.

404/503 are unavailable, not success. The connectors=None preview remains usable for metadata/local queues. No operation is automatically retried after uncertainty. Disconnect never calls provider revocation. Browser abort is not represented as server cancellation or rollback.

## Callback assets and downstream routing gate

Exact public landing needed: https://elevedenbot.tech/wahgwan-oauth-callback (or the same path on another explicitly configured canonical HTTPS origin). Serve deployment/wahgwan-oauth-callback.html at that path and deployment/wahgwan-oauth-callback.js at /wahgwan-oauth-callback.js; existing /wahgwan.css is the only stylesheet. The server OAuth application's redirect_uri must exactly match the landing. This task does NOT configure routes/nginx, operator OAuth app, consent screen, cookies or callback access logging.

Callback script executes before stylesheet resources, captures code/state only in memory, immediately removes the query/fragment with history.replaceState, consumes and deletes tab-local routing context, uses no-referrer and authenticated same-origin requests with redirect:error, and displays only generic outcomes. HTML supplies no-referrer and a self-only restrictive CSP, no third-party assets. Deploy with Cache-Control:no-store and Referrer-Policy:no-referrer; ensure ingress/access/error logs suppress callback query values before enabling real OAuth. An initial HTTP request can reach server logs before JS can scrub it; these assets alone cannot prevent that.

Only nonsecret {principal_id,account_id} is stored under sessionStorage key wahgwan.oauth.context. It survives the explicit Google departure only, not logout or ordinary pagehide, and is consumed once by the callback. No code/state/token is stored there, in cookies, localStorage, logs or the DOM. Server state binding/TTL/revision/CAS is authoritative; missing context, changed/anonymous login, forged/replayed/expired state must restart. The real backend TTL/replay tests pass; no real Google callback, consent or browser-cookie deployment is certified.

## Source-backed parity coverage (partial unless stated)

- F01: owned bot/account cards, initials fallback and selected bot context tested; logo upload, operational counts, Handoffs/Settings destinations still open.
- F02: green/dark split inbox retained and inspected at desktop/mobile widths; full original navigation still open.
- F03/F12: canonical role gating, logout, stale fencing and honest errors tested; theme preference/help and full account product acceptance remain separate.
- F14/F22: account/channel/bot switching fences stale data and preserves drafts for local records; live phone activation, business memberships, pagination and operational counts remain open.
- F15/F17/F18: private Cloud save/probe/local removal and truthful configured versus verified labels tested. No worker start/stop, QR, webhook ingress/signature setup, provider revocation or real connected-state lifecycle is claimed.
- F23: selected-account/bot local ID search, mixed case, no-match state and keyboard selection tested. Limited to loaded records; server-side paged search/history remains open.
- F27: retained drafts and independent long thread/list scrolling, desktop/mobile composer reachability and keyboard navigation tested. This is local queue acceptance, not send/delivery acceptance.
- F58/F59: no root tools/global socket/owner bridge introduced; source has only canonical scoped APIs. No new owner routing implemented.

Gmail setup is a new capability, not original WhatsApp parity. All other F01–F64 requirements retain their existing open acceptance in ORIGINAL_FEATURE_PARITY.md and IMPLEMENTATION_CHECKLIST.md. This document does not silently defer or close those obligations. Staff grants, handoff controls, bot editing/versioning and CRM remain downstream t_0bbcb2ef / later integration work; there are no cosmetic fake controls for them here.

## Verification and evidence

From /opt/assimilis, using installed Chrome/Puppeteer only, no installation:

    WAHGWAN_SCREENSHOT_DIR=/root/.local/state/assimilis-build/wahgwan/04a-screenshots node --test webui/tests/test_wahgwan_hub_ui.cjs webui/tests/test_wahgwan_setup.cjs webui/tests/test_owner_gate.mjs
    node webui/tests/test_assimilis_auth_ui.cjs
    PYTHONDONTWRITEBYTECODE=1 python3 -B -m unittest discover -s controlplane/tests -v
    PYTHONDONTWRITEBYTECODE=1 python3 -B -m unittest discover -s organelle/channels/wahgwan/tests -v

Final round-2 results: 48 browser/gate tests (26 inbox, 13 setup, 9 gate), 28 neighboring auth tests, 67 control-plane tests and 54 hub/vault/dispatch/transport tests passed. Hub run emitted ResourceWarning for existing unclosed SQLite connections; no backend changes or warning suppression were made. Exact raw logs are 04a-round2-{browser,auth,controlplane,hub}.log under /root/.local/state/assimilis-build/wahgwan/; result: 04a-setup-frontend-result.md and hashes: 04a-final-manifest.json. Prior 44-test results are historical snapshots, superseded by round 2.

Independent round-1 review reproduced a same-account GET overwriting a completed save. The new regression failed before the fix (04a-race-red.log), then passed (04a-race-green.log). Four deterministic browser regressions cover disconnected GET after save, configured refresh after disconnect, refresh delivery during pending verification, and unavailable refresh after save. Barriers delay only real WSGI response delivery, never synthesize metadata; writes/readback and provider probes use the actual disposable fixture. All four passed together and in three additional fresh-fixture runs, with zero new scratch directories or remaining fixture processes (04a-round2-cleanup-check.json). Explicit refresh and no automatic write retries are retained.

The new test-only helper runs real temporary Store/HubStore/ConnectorVault/ConnectorManager/Application objects over random loopback HTTPS and a separate random loopback synthetic HTTP provider. It asserts pinned provider host/method/path and synthetic-only credentials, uses disposable TMPDIR state/certificate, preserves exact production Host/Origin checks and cleans up in finally. Google navigation is intercepted as an explicitly synthetic landing; no Google request occurs. Tampered OAuth response tests intentionally intercept only that response; baseline save/probe/exchange tests use the real backend and provider HTTP fixture, not invented fetch success.

Inspected screenshot evidence (all synthetic accounts, empty credential fields):

- /root/.local/state/assimilis-build/wahgwan/04a-before/wahgwan-1440.png
- /root/.local/state/assimilis-build/wahgwan/04a-screenshots/wahgwan-1440.png
- /root/.local/state/assimilis-build/wahgwan/04a-screenshots/wahgwan-320.png
- /root/.local/state/assimilis-build/wahgwan/04a-screenshots/wahgwan-setup-1440.png
- /root/.local/state/assimilis-build/wahgwan/04a-screenshots/wahgwan-setup-320.png

Desktop composer fits viewport; at 320px it is reachable by page scrolling to the bounded thread, not fixed to the viewport. Side panes intentionally scroll internally, so offscreen setup labels/search can require pane scrolling. No horizontal clipping was observed in the inspected states; automated geometry checks cover document width, save reachability and thread/list scrolling. No all-browser, live-mobile-keyboard, real provider or production network acceptance is claimed.
