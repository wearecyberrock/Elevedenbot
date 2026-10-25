# Wah Gwan local hub core (staged, not a connected messaging service)

Independent, standard-library Python implementation. Conceptual source credit:
Nous Research Hermes native messaging; Wah Gwan Bot multi-session experience;
LangBot channel/bot separation. No LangBot GPL source or legacy service code,
private histories, accounts, credentials, or operational state was imported.

## Integration contract

```python
from hub import HubStore, CapacityError, ConflictError
hub = HubStore(root, account_store.user)
```

`root` must be a **new, dedicated** state directory owned by the intended service
UID (997 for the planned account service). Do not point this at legacy bot state.
The parent owns provisioning, HTTP session authentication, feature gating, and
deployment. The planned `/var/lib/assimilis-controlplane/wahgwan` has not been
created by this work. Library tests use disposable directories under `$TMPDIR`.

Public signatures:

```python
HubStore(root, resolve_user, *, max_accounts=64, max_bots=256,
         max_pending=256, max_payload_bytes=65536)
create_account(actor, data) -> dict
accounts(actor) -> list[dict]
create_bot(actor, data) -> dict
bots(actor) -> list[dict]
enqueue(actor, data) -> dict
messages(actor, account_id=None) -> list[dict]
status(actor) -> dict
```

The only actor field used is `id`. **The HTTP wrapper must authenticate that ID**;
this library cannot authenticate a caller by itself. Each call resolves the user
again using the injected canonical resolver. Caller role, enabled and tenant
claims have no authority. The resolver must return canonical records with
`id`, `role`, Boolean `enabled`, and `tenant_id`.

- `developer` and `admin`: personal scope keyed by canonical user ID; no tenant
  inspection or administrative cross-scope privilege.
- `client`: business scope keyed by canonical tenant ID. Two clients canonically
  assigned the same business intentionally share that business's resources.
- `staff`: no resource scope or grants; account/bot/message reads and writes deny.
  Enabled staff may call `status` for readiness only (`queue_count=0`,
  `scope_access=False`). There is no fabricated assignment API.
- Disabled, missing, tenant-less clients and unknown roles deny.

Account input is exactly `{label, channel, connection_mode}`. Channels:
`whatsapp`, `telegram`, `discord`, `slack`, `email`, `gmail`, `signal`, `matrix`,
`teams`, `webchat`. WhatsApp modes: `cloud|qr`; Gmail: `oauth` only (a metadata
label, **not functioning OAuth**); all others: `native|api`. Account output adds
`id` and `connection_status='not_connected'`.

Bot input is exactly `{label, account_id, playbook}`; output adds `id`.
Playbooks are strings (empty allowed), private within the authorized resource
scope. The account must belong to that same scope. There is no inference.

Enqueue input is exactly `{account_id, bot_id, conversation_id, event_id, text}`
plus optional `attachments`. Bot and account must match both scope and each
other. Missing attachments normalize to `[]`. Up to 16 metadata records are
accepted, each exactly `{name, media_type, size}` with nonempty strings and an
integer byte size between 0 and 1 GiB. No URLs, paths, content blobs, connection
secrets or arbitrary nested fields are accepted. Labels and IDs have a 256
character ceiling, media types 128, text/playbooks 65536. The serialized-payload
byte ceiling also applies, including escaped Unicode and attachment metadata.
Unknown fields (including credential fields) reject before insertion. Message
text and playbooks are user content, **not a secret-detection or redaction API**;
do not put credentials into free text. No credential store exists.

Output adds `id`, normalized `attachments`, and `status='queued_local'`.
Idempotency is `(scope, account_id, conversation_id, event_id)` over the entire
normalized request, including bot, text, and attachments. Exact replays return
the original object even at queue capacity; changed payloads raise
`ConflictError(status=409)`. Different accounts/conversations/tenants cannot
collide. Messages return commit order, which guarantees per-conversation FIFO.

## Capacity and storage

Four positive-integer constructor caps: accounts **64**, bots **256**, pending
messages **256 per scope**, and serialized input payload **65536 bytes per
resource/message**. All cap violations raise `CapacityError(status=429)`;
validation raises `ValueError`; authorization raises `PermissionError`; unknown
or out-of-scope references raise the same `LookupError`. All instances sharing
a database must use the same configuration. Limits are checked in SQLite
`BEGIN IMMEDIATE` transactions with a 30-second lock timeout, including queue
idempotency checks and inserts. Each call uses a separate short-lived connection;
there is no shared connection or background worker.

These are **configured safety budgets, not benchmarked capacity**. There is no
global maximum-customer claim or host sizing guarantee. Admission, disk quotas,
request-rate limits, body-size limits before JSON parsing, and canonical account
lifecycle/revocation remain the parent's responsibility. A call resolves current
authority once; this is not an atomic cross-database revocation protocol.

Root permissions are 0700; database 0600. Symlinked ancestors, database and
SQLite sidecars are refused; linked/nonregular database files are refused.
Parents must be administrator-controlled, not writable by hostile users; these
checks are not OS containment against a hostile process with the service UID
or a privileged filesystem attacker. No service restart, transport, socket,
network request or existing state mutation occurs in this module.

## Deliberately incomplete

No transport adapters, phone sessions, webhook receiver, Gmail OAuth flow,
credential vault, inference/agent runtime, staff assignments, delivery receipts,
reserve/settle worker API, retries, retention, deletion, migration or HTTP API.
The bounded local queue does not drain: all persisted messages remain pending.
There is therefore no automatic retry of uncertain delivery and no claim of
actual delivery. Any future adapter needs a tested reservation/uncertainty
protocol before it may send. `status` always reports `transports_active=0`,
`customer_runtime_available=False`, scoped `queue_count`, configuration and
`capacity_basis='configured_not_benchmarked'`.

Test command (does not create bytecode in the source tree):

```sh
PYTHONDONTWRITEBYTECODE=1 python3 /opt/assimilis/organelle/channels/wahgwan/tests/test_hub_store.py -v
```
