# Production service repair

This repair targets the setup/readiness failures reproduced at `ba1e3d16`.
It starts the real gateway with `hermes gateway run --replace --external-supervisor`
and keeps both services supervised by system systemd after SSH closes.
The WhatsApp bridge also tries the real local CLI when HTTP settings are missing;
it no longer skips all Hermes calls behind an API-configuration check. Owner
and isolated conversation requests share the executable resolver with the
gateway launcher rather than assuming a vendored `.hermes/bin/hermes` exists.

## Apply on the VPS

After merging the repair branch into `main`, run:

```bash
cd "/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean"
git fetch origin main
git merge --ff-only origin/main
bash scripts/setup_production_systemd.sh
```

The merge preserves local edits and refuses a diverged checkout. Resolve that
condition before rerunning; do not use `reset --hard` to discard live changes.
The existing Node dependencies and an installed Hermes executable are required.
The script checks `hermes --version` before changing service configuration.

The installer fills missing local connection fields in the app `.env`:
`HERMES_API_KEY` is a random 32-byte local transport secret,
`HERMES_API_URL` defaults to `http://127.0.0.1:8642/v1`, and
`HERMES_CLI_PATH` points to the discovered executable. Existing values are
preserved; invalid values or conflicting shell overrides fail before service
restarts. This internal API key is not a model-provider credential.
The local launcher enables the API adapter with that same key and local host/port.
Configuration updates use a lock, a private one-time `.env.before-production-fix`
backup and atomic replacement. Existing ownership and service-group access are
preserved without granting world access. These secret files are Git-ignored.
The repair never creates, prints or copies provider credentials or changes
the model. For an existing custom/profile/remote gateway, keep its dedicated
service configuration rather than applying this local root-service installer.

Existing service users, profiles, environment and the ElevEden launch command
are preserved. `zz-eleveden-production.conf` drop-ins enforce `Restart=always`,
a five-second retry delay and boot enablement. The gateway foreground command
is replaced intentionally. An existing system unit wins over an old root user
unit. The old root user service is stopped/disabled to prevent duplicate workers;
its unit file is kept. SSH's missing `XDG_RUNTIME_DIR` is handled explicitly.
If the root user manager is running but unreachable, setup refuses to start a
second supervisor. An inactive manager's old boot link can be removed safely.
Any preexisting repair drop-in gets a one-time
`.before-production-fix` backup. The script does not change GitHub SSH trust or
make the Hermes directory world-readable.

## What success means

The script waits up to 90 seconds (override with
`READINESS_TIMEOUT_SECONDS=180 bash scripts/setup_production_systemd.sh`) and
exits zero only when both services are enabled and active and `/ready` returns
valid JSON with all three checks true:

- **Hermes:** the authenticated `/health/detailed` endpoint identifies
  `hermes-agent` and reports its runtime readiness as `ok`. HTTP 404, redirects,
  HTML, missing credentials, invalid JSON and executable presence cannot pass.
- **Scheduler:** this app process has started its scheduler, holds the leader
  lease and has at least one job registered. Failed Hermes heartbeat probes are
  recorded as failed jobs.
- **WhatsApp:** both automatically started channels (primary and Eden) are
  connected. A channel explicitly disabled by the existing startup flags is
  shown as not required; this does not label that channel connected.

`/health` is a minimal public process-liveness response. `/ready` is a minimal
public readiness response; neither exposes credentials, private paths, provider
configuration or customer data. Dashboard and administrative routes retain
authentication. There is no unconditional database-readiness assertion.

These probes do not spend model tokens, execute agent tools or send messages.
They report `inferenceVerified: false`. After setup, send an authorized test
message and confirm a real reply before claiming end-to-end model/delivery health.

## If setup exits nonzero

The script prints the safe readiness checks and service states; it never prints
the final success message on failure. Services stay configured for recovery.
Pair a waiting WhatsApp phone in the dashboard, or inspect errors locally:

```bash
systemctl status eleveden hermes-gateway --no-pager -l
journalctl -u eleveden -u hermes-gateway -n 100 --no-pager
curl --fail-with-body --max-time 5 http://127.0.0.1:3000/ready
```

Use the configured dashboard port if it differs from 3000. Do not post unredacted
logs or configuration. If another administrator drop-in overrides the restart
policy, setup fails before restarting services and identifies the unit to inspect.

## Validation

`node tests/test_production_readiness.js` exercises real local HTTP responses,
authentication, gateway failures/recovery, both WhatsApp requirements, scheduler
state and heartbeat persistence using disposable fixtures. No provider is called.
`node tests/test_production_systemd.js` executes the actual setup script with
disposable service files and command doubles, checks existing/fresh/promoted
units, boot/restart policy, duplicate-user supervision, startup recovery and
failure exits. It also runs `systemd-analyze verify` when available. These are
local regressions, not evidence of a deployment, VPS reboot or a real message reply.

At this repair, eleven scoped suites passed: production readiness, production
systemd setup, adapter/scheduler, Hermes brain, dashboard clearance, staff
access, bot RBAC, complete cold start, deploy safety, Brain UI and CLI bridge. Browser tests
used the installed Chromium. Read-only Git audits used the real source commit
metadata in the disposable copy. The CLI bridge fixture now uses the current
Node executable and its own dummy local API key, with no dependence on inherited
credentials. It replays the reported update/wake/question sequence through a
real test CLI subprocess with HTTP unconfigured. The same regression failed
with the reported unavailable message before the bridge fix.

Two broader failures were reproduced unchanged against `ba1e3d16`, with the
same fixture environment: `test_eden_chat_modes.js:65` accesses a
missing reply; `test_hermes_hardening.js:73` expects a partial controller scan to
fail its health sign-off. Those files and their chat/controller implementations
are outside this service repair. The full master suite is not claimed green.
