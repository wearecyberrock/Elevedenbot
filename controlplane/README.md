# Assimilis staged tenancy control plane

**Not deployed. Customer access remains closed.** This is an implementation of
scoped account/storage and HTTP policy boundaries, not a claim that a contained
Hermes customer runtime or account migration is complete.

Assimilis is Shakir Russell's integration/product. Hermes Agent by Nous Research
remains the execution foundation; this directory does not replace its attribution
or licenses. The existing owner WebUI and WhatsApp service are not modified by
this component.

## Files and verification

- `storage.py`: identity/session authority, encrypted credentials, scoped records.
- `api.py`: WSGI application, explicit operator-configured HTTPS origin and Host,
  opaque secure cookie sessions, origin checks for writes, bounded JSON requests,
  generic errors, no browser-claimed roles or user IDs used for authority.
- `tests/`: disposable fixtures, including real threaded loopback HTTP clients.

Run with an interpreter that already provides `cryptography`:

```
python3 -m unittest discover -s /opt/assimilis/controlplane/tests -v
```

Tests use `TemporaryDirectory` under `TMPDIR`, not real customer or owner state.
Dummy passwords/keys in tests are fixtures, never usable provider credentials.
The loopback HTTP server exists only for the duration of the test and stops on
completion. It is not a production server or an externally exposed preview.

## HTTP contract (staged)

All routes are under `/v1`. Every route except `POST /login` requires the
`assimilis_session` cookie. No header such as `X-Assimilis-Role`, request body
`user_id`, username display text or model-generated role grants authority.

- `POST /login`: username/password, generic authentication result, HttpOnly Secure
  SameSite=Strict cookie. Creator login is intentionally **not** enabled here.
- `POST /logout`: revokes the token and expires the cookie.
- `GET /me`: trusted account role and display status.
- `GET|POST /users`: developer-only listing/provisioning.
- `POST /users/{id}/enabled`: developer-only disable/re-enable, never creator.
- `GET|POST /contexts`: own contexts; `isolated` must be an actual JSON boolean.
- `GET /contexts/{id}`: own context only, not tenant-wide or admin-wide access.
- `GET|POST /notes/{memory|skills}`: own private records. Skills are quarantined
  data, not installed executable capabilities.
- `GET|POST /contexts/{id}/notes/{memory|skills}`: strictly context-scoped records;
  no automatic import from personal or neighboring context records.
- `POST /inspection/notes`: separate developer-only targeted inspection, requiring
  target user, scope and reason; records an audit before returning the response.
  Inspected data is never merged into the developer's personal notes.
- `GET /credentials`: labels/provider/status only, never decrypted keys.
- `POST|DELETE /credentials/{provider}`: own encrypted key save/revoke. A saved
  key is explicitly `not_inference_tested`; save success is not API entitlement.
- `POST /contexts/{id}/runs`: ownership checked, then **503
  contained_runtime_not_available**. There is no fallback into the root owner
  WebUI and no synthetic model response.

Non-GET requests require exact configured Origin and JSON content type. The
application does not trust forwarded-host or forwarded-role headers. TLS must be
provided by an approved reverse proxy before real credential submission.
The per-process login limiter is deliberately limited: edge/distributed rate
limiting and constant-time account-enumeration hardening remain release gates.
Do not deploy behind a proxy that lets callers replace trusted identity fields.

## Remaining release gates

1. Approved, backed-up legacy account migration and trusted immutable creator
   binding; this module's creator fixture does not prove legacy sign-in.
2. Shared pinned read-only runtime with enforced OS/process/filesystem/network
   isolation, resource limits, scoped capabilities and credentials.
3. Real Hermes inference using the selected user's credential with no fallback,
   including overlapping users, cancellation, revocation and stream lifecycle.
4. Context construction honoring strict isolation through memory, skill loading,
   search, export, jobs, attachments, caches and provider transmission.
5. Production WebUI routing and account settings, full lifecycle/security review,
   encrypted-state backup/recovery and tested rollback.

No deployment unit is installed. Rollback for this staging work is simply to keep
routing to the unchanged owner-gated WebUI; existing customer data is untouched.
