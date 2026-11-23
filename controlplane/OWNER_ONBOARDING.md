# Owner onboarding — historical staged contract

> **Deployment update:** login/registration/account controls are now live. Read
> [README.md](README.md) and [LOGIN_ROLLOUT.md](LOGIN_ROLLOUT.md) first. Canonical
> state is `/var/lib/assimilis-controlplane`, accessed by the launcher as the
> dedicated `assimilis-account` OS user; the earlier root staging store is a
> preserved recovery copy, not synchronized live state. Production uses the
> `__Host-assimilis_account` cookie. Creator status is Prime; exact CLI/WhatsApp
> chat bridging remains pending. The staging-only status and paths below are
> historical evidence and must not be used to reset or replace the live store.


**Not deployed; customer runtime access remains closed.** Creator password login
and anonymous invite-only registration are implemented in this staged control
plane. This note is not a live website sign-in instruction or deployment approval.
The existing owner WebUI/WhatsApp services and legacy login are unchanged. No live
account migration has been performed by this work.

## Creator identity and password setup

The intended creator username is exactly `SHAKIRCREATOR`, with internal role
`developer` and display status `Developer/Creator`. `storage.py` binds one creator
user ID and username in `creator_binding`. Reopening that store with a different
creator username fails closed; account management cannot create another developer
or disable the creator. A display name, role header or model assertion cannot
confer creator authority. The CLI's `--creator` option configures a new store; it
is not a way to rename or take over an existing binding. Keep the default here.

The default staged state path is `/root/.local/state/assimilis-controlplane`.
The handoff reports that its `accounts.sqlite` does not exist and no creator
password is provisioned there. This documentation task did not open any private
store or independently inspect its contents. An empty `Store` creates the creator
binding without a password; that alone does not enable password login.

**The previously exposed password must not be reused.** Choose a fresh unique
password in the local masked prompt; never put a password in chat, command-line
arguments, environment variables, shell history, documentation or logs. Staged
setup does not rotate a legacy website password; any legacy credential rotation
requires its own approved procedure.

For an authorized operator in a trusted interactive local terminal only, the
following command initializes or rotates the staged creator password. It is
provided for later use and was **not executed against real state** for this note:

```sh
assimilis accounts init-creator
```

It prompts twice using `getpass`; input must match and be 12–128 characters. Stop
if the terminal warns that password input may be echoed. There is no password
argument and no HTTP bootstrap/reset endpoint. Successful setup reports creator
and configuration status plus `legacy_login_changed: false`, not the password.
Rotation invalidates existing staged creator sessions and records an audit event.
Local OS ownership of this CLI/state is the operator authority; it is not an
API that customers should be allowed to invoke. State must be owner-private,
with no symlinked storage path, a private directory and private state/key files.

Once an approved HTTPS deployment and UI exist, the creator signs in by sending
username `SHAKIRCREATOR` and that newly configured password to `POST /v1/login`
through the approved login interface. The staged API then sets an opaque
`assimilis_session` cookie (`HttpOnly; Secure; SameSite=Strict`, eight-hour
lifetime). `GET /v1/me` returns the trusted role. The creator does **not** redeem
an invitation. There is no deployed URL or tested production login UI established
by these tests.

## Issue, list and revoke invitations

The CLI requires initialized creator password state before invitation operations.
Only the bound creator can issue, list or revoke invitations in the staged API;
`admin` is not equivalent to `developer` and cannot manage invitations/users.

These are exact command templates for later authorized use, **not commands run by
this documentation task**. Replace the output paths with new filenames in an
existing owner-only private directory. Do not use shared or symlinked directories.
Each output path is a placeholder, not an invitation already created here.
`business-a` is an example business identifier, not a claim about existing state.

```sh
assimilis accounts invite --role admin --ttl-seconds 86400 --output /OWNER_PRIVATE_DIRECTORY/NEW_ADMIN_INVITATION.json
assimilis accounts invite --role client --business business-a --ttl-seconds 86400 --output /OWNER_PRIVATE_DIRECTORY/NEW_CLIENT_INVITATION.json
assimilis accounts list-invites
assimilis accounts revoke-invite INVITE_ID_FROM_LIST
```

Only **after** the client invitation has been redeemed and established an enabled
client owner for `business-a`, a staff invitation can be issued:

```sh
assimilis accounts invite --role staff --business business-a --ttl-seconds 86400 --output /OWNER_PRIVATE_DIRECTORY/NEW_STAFF_INVITATION.json
```

- `--role` accepts only `admin`, `client`, `staff`; there is no creator invite.
- `admin` invitations must not include `--business`.
- `client` and `staff` require `--business` (stored/API field `tenant_id`). On
  client redemption, the business is registered to that client; a duplicate
  business owner conflicts. Staff issue and redemption both require that
  registered business's client owner to be enabled. A business string alone,
  or a client directly provisioned via `/v1/users`, is not business registration.
- Business IDs and usernames use 1–48 ASCII letters/digits/underscore/hyphen,
  beginning with a letter or digit. Registration reserves the creator username
  case-insensitively and also reserves `creator` and `developer`.
- Expiry defaults to 86400 seconds; an explicit integer TTL must be 1–604800.
- Each invitation has an independent random `secrets.token_urlsafe(32)` bearer
  secret. The database stores only its SHA-256 hash, not the raw token.
- CLI issue writes the secret and metadata to a **new 0600 file**, refuses to
  overwrite, and prints only metadata and the private file path. Symlinked output
  ancestors are refused. Do not display/upload/commit that file or paste its
  contents into chat. Deliver its secret only to the intended registrant over an
  approved private channel; no delivery service is implemented here.
- `list-invites` returns `id`, `role`, `tenant_id`, `expires_at`, `status`, never
  the secret. Status is pending, expired, revoked or redeemed. Use the public
  invitation **ID**, not its secret, for `revoke-invite`. Lost secrets cannot be
  recovered by listing; revoke a pending invitation and issue a replacement.
- Revocation prevents future redemption; it does not delete/disable a registered
  account. Existing account disablement is a separate creator-only operation.
  Disabling a client owner blocks pending/new staff invitation admission, but
  must not be assumed to disable already-registered staff accounts automatically.

For an explicitly selected operator-owned store, global options must precede the
subcommand; the same state must be selected for all subsequent operations:

```sh
assimilis accounts --state /OWNER_PRIVATE_DIRECTORY/STAGED_STATE --creator SHAKIRCREATOR init-creator
assimilis accounts --state /OWNER_PRIVATE_DIRECTORY/STAGED_STATE --creator SHAKIRCREATOR list-invites
```

Do not run setup casually against another state directory: it creates a separate
identity store, not a migration or a connection to the live website.

## Invitation registration is not subsequent login

In the staged HTTPS API, `POST /v1/register` accepts only `token`, `username`,
`password` and optional `display_name`. It does not require an existing session,
but requires a valid pending invitation. It rejects extra fields, including
client-selected roles or business IDs. Role and business come from the invitation
record. Registration checks expiry after acquiring database admission and consumes
the invitation atomically with account creation; concurrent redemption creates
only one account. Revoked, expired or already-redeemed secrets cannot be reused.

Successful registration returns HTTP 201 with `registered: true` **without a
session cookie**. The registrant then uses their chosen username/password at
`POST /v1/login`; future logins use that password, not the invitation secret.
Logout revokes the current session. An invitation is neither a reusable password
nor a provider API key. Password recovery/customer password rotation is not an
implemented onboarding interface in the reviewed routes.

Both anonymous endpoints still enforce the configured exact HTTPS Origin and
Host, JSON request rules and the shared per-process admission limiter. All other
routes require the session cookie. TLS must be supplied by an approved proxy;
the loopback tests are not a public HTTPS deployment. Do not put real credentials
or invitation secrets into curl arguments or example payloads.

## Verification evidence and limits

Reviewed sources: `accounts_cli.py`, `api.py`, `invitations.py`, `storage.py`,
`README.md` and all eight Python test modules under `tests/`.

The following **help-only** launcher commands were executed successfully (exit 0);
they did not initialize an account or issue a real invitation:

```sh
assimilis accounts --help
assimilis accounts init-creator --help
assimilis accounts invite --help
assimilis accounts list-invites --help
assimilis accounts revoke-invite --help
```

Top-level help lists `--state`, `--creator`, and the four subcommands.
Invite help confirms `--role {admin,client,staff}`, `--business`, `--ttl-seconds`
and required `--output`; revoke help requires `invite_id`. No password or token
argument is exposed.

Regression command executed from `/root`:

```sh
PYTHONDONTWRITEBYTECODE=1 TMPDIR=/root/.hermes/cache/scratch python3 -B -m unittest discover -s /opt/assimilis/controlplane/tests -v
```

Result: **39 tests passed, no failures or skips**. Tests use disposable temporary
stores and fixture credentials, and shut down their temporary loopback HTTP
servers. No persistent usable invitations or creator credentials were generated.
Coverage includes masked CLI setup/private output, creator session invalidation,
creator-only invitation operations, server-bound roles/businesses, expiration,
revocation, concurrent single-use redemption, anonymous registration followed by
password login, cookie/origin/ownership boundaries and fail-closed run requests.

These are control-plane/fixture results, not evidence of deployment, live account
migration, production sign-in, real provider inference or runtime containment.
No runtime/service files or live accounts were changed by this documentation work.

## Remaining gates before customer onboarding opens

- Approved backed-up legacy migration with explicit creator identity mapping,
  encrypted-state/key backup and recovery, and tested rollback. Never bypass a
  creator-binding mismatch by editing the database or initializing replacement
  state under a different creator.
- Approved production service/proxy/TLS configuration, exact Host/Origin routing,
  login/registration/invitation/account-settings UI and end-to-end security review.
  Edge/distributed rate limiting and account-enumeration timing hardening remain
  gates; the in-process limiter is not sufficient production protection.
- A pinned read-only Hermes runtime with enforced OS/process/filesystem/network
  isolation, resource limits, scoped capabilities and selected-user credentials.
  Dependency packaging work alone is not proof of those properties.
- Real selected-user provider inference with no owner-key fallback; overlapping
  users, cancellation, revocation and streaming lifecycle must be exercised.
- Strict context isolation through memory, executable skill loading, search,
  export, jobs, attachments, caches and provider transmission. Stored skills
  remain quarantined data, not installed capabilities.

`POST /v1/contexts/{id}/runs` still checks ownership and returns HTTP 503
`contained_runtime_not_available`. Authentication success does not open a customer
runtime, proxy into the privileged owner WebUI or justify exposing this service.
Keep routing to the unchanged owner-gated WebUI until release gates are approved.
