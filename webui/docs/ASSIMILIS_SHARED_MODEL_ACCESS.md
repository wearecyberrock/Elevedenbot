# Developer authority and creator-funded models

Status: LIVE. Developer authority and shared-access UI/backend are deployed.
Creator-funded inference stays OFF/unconfigured until the creator privately sets
the shared-access password and chooses the allowed models.

## Role contract

The creator remains the immutable `creator_binding` record. Other enabled accounts
may have role `developer`: they authenticate with the ordinary account cookie and
use their own native workspace/profile, not the creator's WebUI process or history.
Developers run as trusted root/system administrators and can manage roles/invitations.
Creator demotion/disable is blocked. A developer is NOT a hostile tenant sandbox:
root access inherently permits reading/modifying host files. Assign this role only
to trusted administrators. Client/admin/staff keep the existing non-root containment.
Role changes revoke that account's login sessions; browser streams are role-rechecked.
Stable private `/state` and `/ipc` binds preserve workspace paths across promotion and
demotion. A real client → root developer → client test preserved root-written 0600
files and restored non-root containment; systemd performs the ownership migration.
The lifecycle watcher switches worker authority after a role change (bounded polling).

## Two funding sources behind one password

The same 12–128-character shared password unlocks both kinds of model:

- **Paid API (OpenRouter)** — metered in USD against a hard **$5/account/UTC-day**
  admission budget, reserved atomically before dispatch.
- **Subscription / OAuth (this owner's own sign-ins)** — Nous Portal, OpenAI Codex
  (ChatGPT), xAI Grok, Qwen and MiniMax where present. These ride Hermes' own native
  OAuth clients inside the root broker; the access/refresh token never leaves the
  broker and is never copied into a worker.

Subscription usage draws on the creator's own plan, so it is metered in **requests
per account per UTC day** (creator-set, default 20), not dollars, and the UI states
that it consumes the creator's plan quota and may be subject to provider
account-sharing terms. A single upstream subscription call is serialized
(one in flight) so a shared tenant cannot exhaust the creator's personal capacity.
Subscription models are addressed as `oauth/<provider>/<model>` and are catalogued
only when that provider actually has a usable OAuth credential.

## Shared API contract

The creator configures a separate 12–128-character shared-access password and an
explicit model allowlist. Only its scrypt salt/digest is stored. Enabled signed-in
accounts unlock an eight-hour account grant. Password rotation revokes all grants;
per-account revocation blocks subsequent calls (already admitted calls may finish).
Five failed attempts per account per fifteen minutes are persisted in SQLite.

The service reads only the named saved OpenRouter API key for inference, never hands
it to the browser or worker, and only sends it to the fixed HTTPS OpenRouter chat
endpoint; HTTP redirects and ambient proxy routing are refused on credentialed
requests. A real local redirect test confirms no second request is sent.
Subscription/OAuth logins are not shared. Only eligible paid text/tool-chat
models with bounded pricing are offered; image/audio/ancillary-billed requests are
currently refused rather than claiming unsupported cost control. Responses are
buffered upstream and emitted in standard OpenAI SSE form; token-by-token upstream
streaming is not provided in this first version.

The hard admission budget is $5 USD per authenticated account per UTC day. Amounts
are integer USD micros. Before dispatch, a SQLite write transaction reserves the
entire selected model context at provider-enforced prompt/completion price ceilings,
plus up to 4096 output tokens. Explicit reasoning budgets are clamped to that cap;
explicit cache-write directives are refused. Concurrent admissions cannot use the same balance.
Known actual provider cost settles the reservation, rounded up. Missing/failed-call
costs retain the conservative reservation. This can deny a short request earlier than
its actual cost would imply, particularly on expensive/large-context models. Any
reported over-reservation cost disables sharing pending owner attention. Do not call
this an upstream billing guarantee: provider metadata/price-cap behavior is a dependency.

Each sandbox connects through its own short Unix socket (`m.sock`); peer UID is checked
against that worker. A worker-local httpx adapter routes only the exact synthetic
provider host to that socket. The creator's API key and personal profile are never
mounted. Native custom-provider registration uses the supported Hermes CLI and keeps
existing BYOK/custom providers/defaults. The host-specific httpx mount is needed because
Hermes keepalive clients install transports that override httpx's default transport.
The worker adapter also routes the native urllib catalog probe through the same UDS.
Explicit model refresh invalidates both the static and active-profile live caches;
locked → unlocked settings discovery was exercised against the installed source.

## Entry points

- Chat: **Shared key**, alongside the model selector.
- Models & routing: **Creator shared models / shared key**.
- First-run setup: **Use creator shared access**.
- Account: **Creator shared models**; the canonical creator can set/rotate the password
  and select models privately. Model sharing stays unconfigured/off until then.
- Developer account controls: role selection with a root-authority confirmation;
  the creator also has per-account shared-model revocation controls.

## Verification

Staged real tests used disposable state, not live shared passwords:
- Root developer worker started with UID 0, own HERMES_HOME and healthy native UI.
- Actual native contained chat through the proxy returned `SHARED_AGENT_OK`; ledger
  recorded 593 USD micros. A separate tool-enabled run actually invoked a terminal
  tool and returned `SHARED_TOOL_OK`; ledger recorded 236 USD micros.
- A direct bounded provider probe returned `SHARED_MODEL_OK` and reported
  $0.000010142; conservative ledger charge was 11 USD micros.
- **Real subscription inference**: a disposable contained native client agent
  requested `oauth/openai-codex/gpt-6.1-sol` through the broker and returned
  `SUBSCRIPTION_AGENT_OK`, with 0 USD charged and no owner token copied into the
  worker. Adapters present in this build: Nous Portal and xAI; Codex reached via the
  native Codex OAuth client.
- Ledger concurrency/password rotation/revoke/disabled-user tests, real Unix-socket
  transport, explicit provider browser selection/draft preservation, account API,
  canonical role changes, admission revocation and login/layout regressions passed.
- No actual owner password was captured. No existing customer account was promoted;
  disposable public verification accounts were removed. No invitation was delivered.

An independent review was obtained but its listed concerns were adjudicated against
actual code: creator checks run before grant deletion; Decimal conversion is exact;
subprocess uses argv (no shell) and repr-escaped trusted paths; developer startup
requires euid 0 as well as its service flag; the pre-existing owner bridge checks
SO_PEERCRED; cookie selectors only select a separately verified opaque session;
cleanup unlinks a validated hashed alias rather than following it. These are not
accepted as proven exploits. Runtime tests remain stronger evidence than that review,
and neither a scan nor a passing fixture proves code harmless.

## Deployment and rollback

Install `deployment/assimilis-shared-models.service`; create its root-only state
directory before startup; bind control API only to loopback 8795. Nginx exposes its
small authenticated control namespace at `/assimilis-shared-api/`, not inference.
The worker Unix sockets carry inference; shared-model API has no arbitrary URL route.
Back up touched source/nginx and the canonical account DB privately. Restart account
service/broker and only idle client workers; leave the owner WebUI/current chat alone.
Verify public anonymous denial, creator status/configuration UI, ordinary configure
403, exact served JS bytes, own developer route, and live gateway status after rollout.

Rollback: first disable sharing and stop its service; restore nginx/UI/broker/native
launcher backups and recreate idle client workers without deleting their state.
Keep the new creator-binding-compatible storage code while extra developer rows exist,
or demote those extra developers using the new Store before restoring the old Store
(which rejects multiple developers). Revoke affected account sessions. The budget DB
is separate; do not discard it when restoring source. No history/key migration occurs.

Hermes Agent by Nous Research remains the execution foundation; upstream attribution
and licenses are unchanged.
