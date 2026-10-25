# Wha Gwan completion staging — not a production release

The public `/wahgwan` remains the disconnected metadata/local-queue preview. The work below is real code with executed tests, but is **not connected, not customer-shipping approval, and not a completed product**. No production send worker, credential endpoint or tenant inference endpoint was enabled by this staging work.

## Implemented and exercised

### Durable dispatch core

`hub/dispatch.py`, mixed into `HubStore`, adds explicit proposals, immutable payload/recipient binding, scoped approval/cancellation, private claims, send-start admission, settlement, pause, verified receipt progression and expired-lease recovery. Original local metadata stays intact; old `queued_local` records are not automatically proposed or sent.

Unstarted expired leases can return to approval-ready state. A possibly started send becomes `delivery_unknown`, never automatically retries, and fences subsequent messages in that conversation until resolved. A late authoritative acknowledgement can settle that exact private lease. Public delivery dictionaries do not contain lease tokens. Provider message identities cannot bind two operations in the same scoped account. Gmail does not inherit WhatsApp delivery/read receipt semantics.

Defaults limit active dispatch to four operations per scope and one per account; constructor bounds are configurable. These are software admission limits, not measured connected-phone or customer throughput. Terminal operations release pending admission slots without deleting metadata/idempotency history. Global/provider scheduling, long-term retention and provider consent/window policy remain integration work.

Actual tests cover concurrent exclusive claims, FIFO, uncertain-lane fencing, pause/cancel/disable checks, post-lock revocation, tenant changes, metadata migration, restart recovery, receipt spoofing/downgrades and admission reuse. Independent review found the older metadata methods lacked post-lock authorization checks; a regression reproduced the issue and all seven affected transaction paths were fixed.

### Connector vault

`hub/credentials.py` adds AES-GCM encrypted per-scope/per-account configuration with an independent private key, authenticated ownership callbacks, private-path/link checks and metadata-only public results. Saved configuration is explicitly `not_verified`. Internal `read_for_transport` is not an HTTP method; a future coordinator must separately validate its scoped operation lease.

Gmail OAuth state is random, hashed at rest, bound to canonical user/account/scope, short-lived and single-use. Tests include concurrent redemption with exactly one winner, expiry after database-lock admission, restart, deletion, ciphertext AAD swaps and revocation during read/write lock waits. This is state/storage plumbing, **not a deployed OAuth callback or an authorized mailbox**.

### Transport staging

`transports/__init__.py` contains staged Cloud/Gmail clients and OAuth/webhook helpers. Parent tests exercised actual local HTTP serialization, explicit Cloud credential formats, verified Gmail sender selection and ambiguous-send/no-retry classification. These are synthetic socket fixtures, not provider delivery. Security/compatibility coverage is incomplete: authenticated setup/webhook HTTP glue, strict field consistency throughout helpers, provider-policy integration and optional QR workers are not release approved.

### Actual contained Hermes fixture turn

`/opt/assimilis/runtime/tenant_worker.py` runs the pinned real `AIAgent` in a fresh, tool-free process with a separately supplied trusted broker policy, explicit selected credential, bounded JSON and sanitized failure output. Missing broker policy fails closed.

`verify_tenant_turn.py` successfully exercised two overlapping non-root Docker workers against a clearly labelled local OpenAI-compatible fixture **inside network-none containers**. It verified exact selected model/key/history, no other tenant sentinel, empty tools, malformed-job refusal, provider-error refusal, read-only mounts, resource limits and container cleanup. The fixture implements SSE because the actual agent requests streaming. Its canned text lives only in the verifier, not the production worker.

The old image lacked `libgcc_s.so.1`; the installed Ubuntu package checksum and static ELF dependencies were inspected, and a hash-pinned copy plus original licenses were quarantined and mounted read-only for this test. The original frozen image, engine inventory and dependency inventory were not replaced. Native/library and other dependency promotion remain unapproved. The pinned engine also requires at least a 64,000-token configured context; the private worker configuration was corrected accordingly.

**This proves actual agent-loop/fixture plumbing, not real model inference, production egress brokerage or comprehensive containment security.**

## Connector HTTP follow-up

An optional `ConnectorManager` and authenticated setup routes are now implemented in staging. Parent reran the final source/test revision: **57 control-plane tests and 50 Wha Gwan tests passed**. The current follow-up receipt is `/opt/assimilis/controlplane/connector-stage-results.json`; the earlier 98-test snapshot below remains a separate historical run.

The staged routes cover connection metadata, encrypted Cloud setup, explicit verification, Gmail OAuth start/completion and local disconnect. `Application` defaults to `connectors=None`, and production deployment was not enabled. No real Google/WhatsApp authorization or delivery was exercised.

**Do not promote this slice yet:** post-network metadata comparison is not atomic conditional-save protection. Disconnect/reconfiguration needs persisted revision/CAS fencing and in-flight race regressions, followed by independent connector review. Callback/setup UI, verified webhook ingress, controlled egress and actual send coordination remain unfinished. The coding worker has exited; its launch is not evidence of an ongoing worker.

## Evidence

- `completion-stage-results.json`: 45 Wha Gwan tests, 50 control-plane tests and 3 worker validation tests passed in the recorded parent run: 98 tests total.
- `/opt/assimilis/runtime/tenant-turn-results.json`: actual two-worker fixture result, artifact hashes, Docker checks, overlap and cleanup. Recorded `passed: true`; remaining gates are included.
- `/opt/assimilis/runtime/native-libs-quarantine/provenance.json`: native-library origin, version, checksum, license and limitations. Original notices are retained alongside it.
- Official programmatic integration documentation was retrieved by the parent through the browser after the text extraction backend rejected URL extraction: https://hermes-agent.nousresearch.com/docs/developer-guide/programmatic-integration . The executable adapter uses the pinned source API actually exercised, not an assumed newer API.

## Gates still open

1. Integrate reviewed credential/setup endpoints, operator-owned OAuth application configuration, authenticated callbacks and account-specific verified webhook ingress without weakening the existing account service network restrictions.
2. Finish staff assignments, handoff and setup/delivery UI; retain the green/dark WhatsApp design and separate business identities.
3. Build/review controlled egress brokerage and connect selected real-user inference credentials; complete license/security promotion and cancellation/revocation/stream tests.
4. Obtain each intended account's private authorization, then run real inbound text/image and outbound phone/mail receipt tests. Never borrow owner or legacy client credentials.
5. Test provider policy/rate/fairness, sustained workloads, full live-state migration/restore/rollback and source publication before promotion.

Prime exact-session ingress is separate and remains pending. Existing client bots and their approved playbooks are not migration inputs without a separately tested, authorized plan.
