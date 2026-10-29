# Overlap and alpha-audit repairs

## Scope and results

Repairs the Wha Gwan navigation shown in the owner's screenshot and the four
findings in `REPORT.md`. The original report remains historical evidence; this
follow-up does not certify the entire platform or create a release tag.

- Navigation targets no longer flex-shrink beneath their content. Icons retain
  their height; the dashboard link uses the same phone-width sizing as buttons.
  Vertical desktop / horizontal phone navigation remains scrollable.
- Creator shared-model configuration no longer shadows the HTTP `api()` helper.
  The browser regression submits both model types and checks the actual request,
  creator scope, enabled field, request cap and cleared password input.
- Subscription probe accepts only an exact final assistant response in the
  requested session, with no tool calls and no active run. Missing or failed
  results exit nonzero. User/tool transcript markers cannot establish success.
  The real subscription probe was NOT run.
- Subscription tests resolve their controlplane parent from `__file__`, and pass
  from a clean working directory with isolated imports.
- Shared-model broker native auth writes use a root-only fixed-target Unix
  persistence adapter. The broker retains `ProtectHome=read-only` and only its
  native auth lock is writable. Native auth.lock still spans read/refresh/save.
  The helper performs bounded, fsynced atomic auth.json replacement and accepts
  no caller-selected paths. Owner credentials were not moved or duplicated.

## Credential persistence boundary

`shared_auth_persistence.py` is a purpose-limited root service, not an agent or
HTTP server. Its socket lives in a root-owned 0700 runtime directory, is 0600,
and checks Unix peer UID. It has a private network and only AF_UNIX sockets.
Requests have bounded frames and a shared frame deadline; failures do not log
payloads and the client never retries an uncertain dispatched write.

Atomic rename requires parent-directory write access. **The helper**, not the
network-facing model broker, therefore has `/root/.hermes` writable in its mount
namespace. Its small fixed-target implementation is the application-enforced
write boundary; this is not a claim that the helper is kernel-confined to one
filename or that trusted root is a hostile-tenant sandbox. Code review of this
component and retention of its narrow protocol are important release gates.
The native save hook is enabled only by the broker's explicit service variable;
upstream Hermes engine files and active owner conversations were not modified.

## Verification actually performed

78 tests passed with private networking, fake HOME/HERMES_HOME, inaccessible
live account/private stores, a clean working directory, and read-only source:

| Suite | Passed |
| --- | ---: |
| Shared ledger | 8 |
| Shared proxy | 3 |
| Credential-bearing redirect denial | 1 |
| Subscription adapter / quotas | 4 |
| Probe result validation | 2 |
| Persistence adapter | 6 |
| Browser: navigation, shared configuration, account and Wha Gwan neighbors | 54 |

An additional native-auth systemd fixture reproduced the original EROFS failure,
then passed a locked `_save_auth_store` and readback via the adapter with only
synthetic credentials. Direct config, memory and unrelated-new-file writes
remained denied; auth.json retained mode 0600. This exercises native persistence,
not a provider's token-refresh network protocol.

Navigation geometry covered 1024×500, 1440×640, 390×700, 320×568 and 760×500.
Screenshots and raw test logs remain private scratch evidence at:
`/root/.hermes/cache/scratch/overlap-audit-fixes-e02d5992`.
Native-auth fixture evidence:
`/root/.hermes/cache/scratch/auth-persistence-5421db8f`.

Selected Ruff runtime checks and `git diff --check` passed. Service-unit
verification exited zero, with an unrelated existing gateway EnvironmentFile
warning; that gateway unit was not changed. No package installs, paid reviewer,
provider call, OAuth login or model inference was performed for these checks.
This conversation's model usage is separate from those zero-provider-call tests.

## Deployment and rollback

Installed units were read back and match the tracked service files. Only the
shared-model broker was restarted; the new helper was enabled and started.
Both were active after rollout. A live malformed IPC request was rejected and
the canonical auth hash stayed unchanged. The live broker rejected an anonymous
status request with 403. Public `/wahgwan.css` and `/assimilis-shared-models.js`
returned HTTP 200, no-store, with bytes equal to the changed source files.
No authenticated owner settings were changed by the browser fixtures.

The prior broker unit was backed up privately at
`/root/.hermes/cache/scratch/shared-auth-rollout-99e4d87b`.
Rollback: restore that broker unit, daemon-reload, restart the broker, then stop
and disable the helper. Remove the broker's persistence environment/dependency
and lock exception together. No auth-store rollback or data migration is needed.
The rollout exception path implements unit restoration and broker restart;
a forced production failure/rollback was not exercised.

## Not claimed

No real subscription/OAuth refresh, paid inference, physical-phone installation,
full repository regression suite, dependency/CVE audit, independent model review
or general security certification. The four reported defects have scoped repairs
and offline evidence, but alpha release approval still requires its broader gates.
