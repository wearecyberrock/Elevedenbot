# P-018: Hermes inside Eden Settings

## Access

Administrators can open Settings in the existing Eden dashboard, then choose **Open Hermes dashboard**. The real Hermes web application loads lazily inside a bounded, internally scrolling frame. Retry and a same-origin new-tab fallback are available. Existing Eden administrator login is required: business owners and staff are not platform administrators.

The upstream is managed by `hermes-dashboard.service`, listening only on `127.0.0.1:9119` for the default profile. There is no new public port or second password. The Eden proxy namespace is `/hermes-dashboard/`. Admin access exposes the real privileged Hermes management interface; do not grant it to customers.

## Security and integration

`modules/platform/hermesDashboardProxy.js` authorizes every HTTP request and WebSocket upgrade using `AccessService.actor`. It denies unauthenticated, disabled, expired and non-admin sessions, rejects cross-origin traffic and requires Origin on writes/upgrades. It rechecks established streams/sockets for revocation. Host cookies and client proxy headers are not passed upstream; Hermes token authentication remains intact. Responses are non-cacheable and same-origin framed. Prefix support is provided by the actual installed Hermes dashboard, not HTML replacement by Eden.

The proxy precedes generic Eden CSRF middleware because Hermes supplies its own token protocol. This exception is restricted to the authorized namespace and does not weaken other Eden routes. Socket.IO uses `destroyUpgrade:false` so Engine.IO does not kill Hermes upgrades after its default cleanup delay. Eden Socket.IO authentication is unchanged.

## Verification completed on the candidate

- `node --test tests/test_hermes_dashboard_proxy.js tests/test_hermes_dashboard_ui.js`: ten test-runner entries pass, including HTTP/WS denial, credential stripping, origin checks, logout revocation, staff/expired-session rejection and real delayed-upgrade coexistence with Socket.IO.
- Browser UI fixtures verify admin-only lazy opening, retries, timeout and new-tab fallback, desktop/mobile bounded layout and no duplicate loads.
- Actual running Hermes upstream through an isolated real AccessService fixture login: bootstrap prefix/token presence (token not printed), read-only status/profiles/config endpoints, JSON-RPC WebSocket ping, real browser assets and rendering all pass.
- `test_access_and_staff_handoff.js`, `test_eden_system_boot.js` and `test_deploy_safety.js` pass with `PUPPETEER_EXECUTABLE_PATH=/usr/bin/google-chrome-stable`.
- Broader `test_dashboard_entry.js` fails at line 69 because the current hub includes Angel Network and Eden Brain in addition to its three expected tiles. The identical failure was reproduced on extracted unchanged HEAD; the assertion was not weakened.

Fixture verification is not a production administrator-login browser test. No real model inference, Hermes mutation or outbound message was performed as part of this dashboard check.

## Deployment boundary

Do not overwrite or stash unrelated live edits. The guarded `scripts/deploy_cloud.sh` refuses a dirty live tracked checkout, as intended. Reconcile other agents' unpublished work before deploying this candidate. After a guarded deployment, verify the exact remote/live SHA, service state, health/readiness, anonymous denial and production authenticated administrator access. A private upstream already running does not mean this integration is deployed.
