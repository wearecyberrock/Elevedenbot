# Assimilis account control plane

## Current deployment

**Login, invite-only registration, account controls and isolated native client execution are deployed.** See `../webui/docs/ASSIMILIS_NATIVE_CLIENTS.md` and `../webui/docs/ASSIMILIS_SHARED_MODEL_ACCESS.md` for the current native/runtime release, developer root authority and creator-funded OpenRouter setup. A disconnected Wha Gwan metadata/queue preview is also live at `https://elevedenbot.tech/wahgwan`; see `../organelle/channels/wahgwan/README.md`. No channel is connected by that preview.

- Sign in / invitation registration: `https://elevedenbot.tech/assimilis-login`
- Account and creator invitation controls: `https://elevedenbot.tech/assimilis-account`
- Creator-only Hermes workspace: `https://elevedenbot.tech/assimilis/`
- Public account API: `/assimilis-api/v1/`, backed by `assimilis-accounts.service` on loopback 8793.

The immutable `SHAKIRCREATOR` account has internal role `developer` and server-derived status **Prime · Developer/Creator**. Administrators, clients and staff cannot enter the root-powered owner workspace. Calling a chat Prime or supplying identity headers grants no authority. Prime naming is deployed; forwarding WebUI images/messages into the exact live CLI chat is **pending**, not active.

Assimilis is Shakir Russell's integration/product. Hermes Agent by Nous Research remains the execution foundation; preserve its attribution and licenses. Waitress retains its ZPL-2.1 license and upstream notices under `vendor/`.

## State and operator controls

Canonical deployed state is `/var/lib/assimilis-controlplane`, private to the dedicated `assimilis-account` OS account. The owner launcher drops to that account for `assimilis accounts ...`. The earlier `/root/.local/state/assimilis-controlplane` store was preserved for recovery; it is **not** a second synchronized live store.

The configured creator ID, username, password salt/hash and vault key were preserved during the copy and compared without printing secrets. No old client/WhatsApp account database was deleted or rewritten. Existing legacy client logins no longer authorize the Assimilis owner workspace.

Use `assimilis accounts --help` for local masked password setup/rotation, invitation issue/list/revoke. New invitation output files must be in a directory writable by the service account, not `/root`. Never put passwords or invitation secrets in argv, logs or chat. The authenticated creator portal offers one-time key display/copy without writing raw keys to the database or browser storage.

See [LOGIN_ROLLOUT.md](LOGIN_ROLLOUT.md) for current evidence, fallback and limits. [OWNER_ONBOARDING.md](OWNER_ONBOARDING.md) preserves the original staged contract; its historical deployment/state instructions are superseded by this document.

## Released HTTP boundary

`deployment_app.py` exposes `/v1/login`, `/v1/register`, `/v1/logout`, `/v1/me`, `/v1/invites`, scoped invitation revocation, and the explicitly enabled `/v1/wahgwan/{status,accounts,bots,messages}` metadata/local-queue preview. The wrapper now also releases own encrypted credential management and developer-authorized account/role controls. Context/note/legacy run APIs remain staged; native execution uses the separate authenticated native broker. Creator-funded model controls live at `/assimilis-shared-api/` and never return the provider key.

- Anonymous registration requires a pending single-use invitation. Role/business are recovered server-side; registration cannot choose authority. Registration does not log in automatically.
- Ordinary/developer password login sets `__Host-assimilis_account`; only the immutable creator receives `__Host-assimilis_creator`. Each has with `Path=/; Secure; HttpOnly; SameSite=Strict`, no Domain and eight-hour expiry. These are distinct from the native Hermes session cookie. Duplicate account cookies are denied.
- Canonical enabled developer role is checked on every developer session resolution; the immutable creator binding remains separate. Other developers use their own root workspace/profile, never the creator process. Root administrators are trusted and cannot be promised host-file secrecy. The owner gate requires canonical username, developer role and an actual Boolean enabled flag. It forwards only the host-scoped account cookie, never caller role headers or legacy credentials.
- Logout revokes the explicitly selected session and clears that cookie without revoking the other surface. The native owner sign-out endpoint is routed through this same account logout.
- Exact configured HTTPS Host/Origin and JSON writes are required. Nginx supplies trusted client IP and bounds request bodies. Per-process admission is five attempts/address per 300 seconds; Nginx additionally limits login/registration. This is not distributed/global brute-force protection.
- Unknown/disabled accounts still perform password derivation to reduce the obvious enumeration timing difference; this is not a constant-time end-to-end guarantee.

The account service runs non-root with a read-only system, protected home directories, no capabilities, no-new-privileges, bounded resources and denied outbound `connect` syscall. It does not load the Hermes engine or the owner's profile. The gate uses native Node HTTP to preserve the exact Host header; Node fetch replaced it with the loopback host during the live integration test.

## Staged functionality not publicly released

`api.py` and `storage.py` also implement contexts, private/context notes and audited developer inspection. Users/roles and encrypted selected-provider BYOK management are released separately. Those legacy context/note/run resources remain staged, not the native worker implementation. Skills remain quarantined data. Authorized staged run admission returns `503 contained_runtime_not_available`; it never forwards a customer into the root owner runtime. Those routes are not exposed by the current public deployment.

Remaining gates are path-specific: real client BYOK inference, long-duration streams, unsupported subscription delegation, broad security/backup testing and the unpublished legacy run APIs are not established by the native shared-API checks. The shared-model release document records actual contained inference/tool execution separately from fixture tests. Offline worker import success alone is not production inference.

## Verification

```sh
/usr/bin/python3 -m unittest discover -s /opt/assimilis/controlplane/tests -v
node /opt/assimilis/webui/tests/test_assimilis_auth_ui.cjs
node --test /opt/assimilis/webui/tests/test_owner_gate.mjs /opt/assimilis/webui/tests/test_assimilis_prime.cjs /opt/assimilis/webui/tests/test_assimilis_account.cjs
```

The current run passed 44 backend tests, 28 auth-UI fixture tests and 14 combined gate/Prime/account regressions. Seven real HTTPS browser checks additionally exercised creator invitation issuance, disposable customer registration/password login, root/creator-API denial, logout revocation and desktop/mobile Prime rendering. The disposable account/invitation were removed and the ephemeral creator verification session revoked. The creator password was preserved, not read or typed by automation.
