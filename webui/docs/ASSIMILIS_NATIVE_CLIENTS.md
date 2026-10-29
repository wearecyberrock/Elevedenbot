# Exact native WebUI for client accounts — release gate

Status: LIVE since 2026-10-28 ~21:40 UTC (owner-authorized "switch everyone now").
Sign-in sends client, admin and staff to `/assimilis-client/` (developer/creator stays on
`/assimilis/`). Each person gets a sealed non-root native worker that starts EMPTY: they
enter their own AI key in the native onboarding/settings. Previous chats and saved
connections stay in the Classic workspace (`/assimilis-app`, Tools → Classic workspace,
and the account page link). No history or credential migration was performed.

Live wiring: `assimilis-native-clients.service` (loopback 8794, enabled; drop-in
ReadWritePaths=/run /var/lib/private/assimilis-native) and nginx `location /assimilis-client/`
(proxy_redirect off, identity headers blanked). Rollback: restore login.js, account.html,
assimilis-tools.json and the nginx site from /root/.local/state/assimilis/dashboard-parity-v2/,
nginx -t, reload; then `systemctl disable --now assimilis-native-clients`.

Verified: public anonymous -> sign-in; forged identity header -> 401; real disposable client
login through the public form landed on the native UI, onboarding offered, own routing
(primary unset, no owner model data), native session write 200, platform update 403; real
systemd containment/persistence/foreign-worker suite 3/3; worker Tools menu lists Classic
workspace. Disposable account and worker were removed afterwards. NOT verified: real
inference with a client's own key or long streams. The scheduler update below removes
the former one-hour worker lifetime cap; a >1h stream has not been exercised.

## Client scheduler update

Client native workers now run a genuine Hermes gateway child inside their existing
non-root sandbox, using only their own `/state/hermes` profile, credentials and cron
store. With no messaging adapters configured Hermes uses its supported cron-only mode.
No owner gateway, keys, history or cron store is shared. The gateway child is supervised
with bounded retry backoff. Workers no longer expire after one hour and systemd restarts
failed workers. `assimilis-client-schedulers.service` restores registered existing
workspaces after service/server startup, without waiting for a browser connection.
The root-only identity registry is checked against canonical enabled client/admin/staff
accounts; disabled accounts have their worker stopped on the next lifecycle check.
Only accounts with previously created state are restored; do not pre-provision every user.

The OS restrictions remain: read-only application sources, inaccessible owner/other-tenant
state, private-network denial, no capabilities, no namespace/privileged syscalls, bounded
CPU/memory/tasks. Blocked syscalls return EPERM rather than killing the process, allowing
Hermes to handle denied ownership changes. This is not a claim that arbitrary prompts
are safe or every external integration is configured. Own-provider inference still needs
the client's own valid key; messaging delivery needs their own connected platform.

Verified with disposable workers: automatic due local script execution without Run-now,
open browser, owner credentials or model requests; live gateway configured/running;
owner cron-store unchanged; original real containment/session-persistence/cross-worker
suite 3/3; scheduler contracts 4/4; broker policy suite 14/14. Long-duration streams,
real client-provider cron inference and external message delivery remain untested.

Deployment: install `deployment/assimilis-client-schedulers.service` into systemd and
enable it after installing `controlplane/native_workspace.py`. Restart existing workers
only after `/health` shows zero active runs/streams; keep their state directories intact.
Rollback: disable/stop only `assimilis-client-schedulers.service`, restore the previous
launcher from the operator's private rollout backup, and recreate idle tenant workers
with that launcher. No state format or credential migration is involved. Owner services
and the account broker are unaffected.

## Developer authority and creator-funded models

Enabled developers now have their own trusted root workspace (not a hostile-tenant
sandbox), while the canonical creator keeps a separate profile and creator cookie.
Client/admin/staff remain non-root. See `ASSIMILIS_SHARED_MODEL_ACCESS.md` for the
role transition, password-protected OpenRouter sharing, $5/account/UTC-day admission
budget, tested behavior, limitations and rollout/rollback. Sharing is off until the
creator sets a private shared password and model allowlist.

## Corrected owner requirement

Client accounts must use the same native HTML, JavaScript and CSS as the current
owner WebUI, not a separately implemented visual approximation. Permission and
resource scope may differ; the interface must not be replaced with a simpler app.
Clients may work in their own workspace, but must not modify platform/engine/UI
source, owner settings, approved client bot playbooks, host services, or another
principal's state. Enforce those boundaries in the backend and OS sandbox, not
only in system prompts.

The interim `/assimilis-app` shell remains the working fallback until the exact
native implementation passes all release gates. Its previous focused review
passed, but that does not satisfy the corrected exact-native-UI requirement.

## Components

- `deployment/client-native-gate.mjs`: authenticated root-owned loopback broker.
  Resolves only the canonical account cookie against `/v1/me` with an explicit
  `account` selector; never selects the creator cookie. Only enabled `client` and
  `admin` accounts are eligible. Server-side actor ID selects the private worker.
  Cookies, authorization and caller-supplied identity/forwarding headers are not
  forwarded. The broker adds a trusted worker identity header itself.
- `controlplane/native_workspace.py`: separate isolated native WebUI launcher,
  under implementation. It must use the existing native source, immutable code
  and principal-private operational state, non-root identity, bounded resources,
  and restricted network/filesystem access. Workers use private Unix sockets,
  not owner APIs or a shared privileged listener.
- `deployment/assimilis-native-clients.service`: staged broker service definition.
  No customer credentials or owner Hermes state are injected into it.

## Broker policy and tests

All proxied requests are authenticated. Mutations require exact same-origin
Origin. Platform updates and host gateway lifecycle endpoints are denied for
clients. Active response and WebSocket access is periodically rechecked against
the canonical session; revocation/identity changes close the connection.
Identity is also revalidated after asynchronous worker startup and before any
HTTP dispatch or WebSocket handshake. Pending upgrades are monitored, have a
response-header deadline, and clean up upstream sockets on early disconnect.
Early WebSocket bytes are buffered with a fixed bound until upgrade succeeds.
The native runtime's own CSRF handling remains active.

`node --test tests/test_client_native_gate.mjs` exercises canonical cookie
selection, request policy, real HTTP through a Unix socket, stripping untrusted
headers, actor-selected worker routing, rejected roles, live WebSocket upgrade
and stream/socket revocation. These are explicit disposable protocol fixtures,
not real customer inference evidence.

## Promotion must remain closed until verified

1. Native frontend HTML and static asset identity with the owner source.
2. Worker native session creation/read/reopen and separate private histories.
3. Non-root OS execution; platform source writes denied; owner homes/credentials,
   customer stores, other worker state and control sockets inaccessible.
4. Private/local network denial while selected provider egress remains usable.
5. Private credential setup; never reuse owner credentials or silently fall back.
6. Overlapping clients with colliding file/session names; foreign resources denied.
7. HTTP/CSRF, logout, expiry, disabled accounts, active streaming and socket
   revocation through the actual public route.
8. Browser desktop/mobile functional checks against the native UI, not a shell
   fixture or a success-shaped static page.
9. Preserved existing client history/settings/playbooks. No destructive migration
   or implicit merging into the new native session state.
10. Reviewed implementation, rollback and real public readback before changing
    login routing. Keep the owner route and gate unchanged.

Unknown containment, failed tests or missing dependencies block public cutover.
The owner WebUI must never serve as a fallback for a failed client worker.

## Attribution

Hermes Agent by Nous Research remains the execution foundation. The native
hermes-webui and dependency licenses/notices remain intact. Assimilis adds the
account boundary, policy, runtime packaging and product integration; reusing the
native UI does not transfer upstream code ownership.
