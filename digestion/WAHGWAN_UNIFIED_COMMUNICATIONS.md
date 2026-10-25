# Wha Gwan — unified communications product contract

## Owner direction

Wha Gwan becomes Assimilis's main communications product, combining compatible capabilities from Hermes's native communication layer, the existing Wha Gwan/WhatsApp product, and the supplied LangBot repository. Preserve Wha Gwan's WhatsApp-style visual identity. This is one product interface and routing contract, not permission to merge all accounts, histories, dependencies or processes.

Eleveden/Eden, Burmonte, Jahtaria and other client bots remain separate identities. The owner's personal phone is used to test client bots; it is not an authorization shortcut or a configured Prime transport. Prime is the creator's private conversation, with its own authenticated route and single execution owner. Do not reuse client phone sessions as the owner's privileged assistant channel.

## Product boundaries

1. **Unified inbox and account control:** multiple channel accounts/phone sessions, bots, per-business membership, readiness, conversations, handoff, attachments, consent and delivery receipts.
2. **Wha Gwan visual shell:** green-accent WhatsApp-like navigation and chat layout, independently scrolling lists/history, reachable composer and explicit account/bot selectors. Preserve drafts on navigation.
3. **Hermes execution:** authorized requests enter Hermes's agent loop; customer messages never run in the root creator runtime. New transport wrappers do not make the current customer inference release gate disappear.
4. **Replaceable transport adapters:** shared envelope/capability contract with isolated credentials and resources. Reuse verified native integrations where compatible rather than importing every framework into one environment.
5. **LangBot:** source/version/license review before adoption. Its reviewed root is Apache-2.0 but contains a GPL-3.0 subtree and additional SDK dependencies. Do not copy that subtree or inherit telemetry/plugin auto-installation. Reference architecture is not an installed adapter.

## Authority and isolation

Resolve principal and business membership from the canonical authenticated session. Bind every resource/message to principal, business, bot, channel account and conversation. Ignore client-selected owner IDs, roles, phone-name claims and labels such as Prime/creator/admin.

Creator and platform administrator default to their own personal resources; neither receives all customers' conversations in model context. Client owners operate their assigned business. Staff are denied until explicit server-verified assignments exist. Cross-user inspection, if implemented, is a separate reason-required audited capability.

Keep credentials, memory, approved playbooks, sessions, budgets, logs, generated skills and delivery state within the same scope. Duplicate provider IDs or conversation names across accounts must not collide. Burmonte's baseline/personality and existing client conversations must not be overwritten by a generic assistant or global settings migration.

## Channel/account model

The first metadata contract covers WhatsApp, Telegram, Discord, Slack, email, Gmail, Signal, Matrix, Teams and web chat. Catalog visibility is not a connection or a completeness claim; source-review evidence determines additional adapters.

- WhatsApp: distinguish official Cloud API from optional QR/web sessions. Keep QR authentication/browser state isolated per phone and clearly identify its operational/account-risk limitations. No claim of unlimited sessions or no ban risk.
- Gmail: each user/business authorizes its own mailbox through an approved OAuth flow with minimal scopes, state/nonce binding and verified provider identity. Never route clients through the owner's Gmail account or infer authorization from an email address. Metadata registration is not OAuth completion.
- Other transports: report source availability, adapter implementation, credential connection, active listener and end-to-end receipt separately.

Accounts are created disconnected. Bot creation stores metadata and an approved-scope playbook, not a running bot process. No fake QR codes, connection badges or synthetic customer replies.

## Message and delivery contract

Normalize provider events into scoped envelopes with durable idempotency. Preserve text and typed attachment identity together. Do not resolve arbitrary host paths or fetch arbitrary attachment URLs from a message payload.

`queued_local` means only that this product stored local work. It does not mean inference, a network send, provider acceptance or customer delivery.

Future outbound progression must distinguish policy approval, send-queue admission, sending, provider acceptance, delivery and read acknowledgement. A timeout after a possible send is **uncertain**, not an automatic safe retry. Reconnect/lost-ACK handling must not duplicate messages. Proactive messages and broadcasts retain recipient consent, approval, budget and rate caps.

Incoming webhooks require the specific account's signature/verification policy and an atomic duplicate reservation before processing. Incoming media and a queued prompt must form one serialized turn; do not share a mutable image slot between unrelated senders.

## Scaling, measured rather than advertised

Use bounded global/per-business/per-account worker pools, ordered conversation lanes, backpressure, provider-aware rate limiting, fair scheduling and durable queues. A large client must not starve others. Costs and provider quotas are separate from CPU or queue throughput.

Configured metadata limits are not measured concurrent phone capacity. The initial account/bot/queue caps must be explicit and adjustable after tests; do not call them the maximum possible number of customers. Cloud API capacity, QR browser memory, OAuth/provider quotas, model inference and storage/network limits need separate measurements. Do not remove guardrails to produce a larger marketing number.

Capacity evidence must name workload, real versus simulated adapters, message/attachment sizes, concurrency, persistence, latency distribution, errors, duplicates, resource use and any external charges. A local SQLite admission benchmark is not WhatsApp/Gmail delivery throughput.

## Current implementation boundary

The original token-authenticated `service.mjs` is an owner-only staged component, not a multi-tenant communications API. New tenant-scoped core and UI work are now deployed as a disconnected metadata/local-queue preview at `/wahgwan`, behind canonical account authentication and the explicit `ASSIMILIS_WAHGWAN_HUB=1` feature flag. The old owner-token service remains separate. Existing client transports, playbooks and WhatsApp services were not migrated or restarted.

No new channel has been connected and no customer message has been sent as part of this contract. Full transport fusion, owner Prime ingress, provider OAuth, active phone capacity, customer Hermes inference, and migration/rollback remain explicit release gates.

## Acceptance before client shipping

- Three-source provenance/license/capability map and compatible adapter ownership.
- Two simultaneous clients with colliding resource names; cross-user read/write/search/export/job/attachment denial.
- Multiple phone/account bindings, wrong-phone/group/staff/admin rejection and per-bot policy preservation.
- Real supported-provider connect/disconnect/reconnect, inbound text/image, outbound receipt and logout/revocation.
- Exactly-once admission semantics, uncertain-send handling, queue recovery and fair load under saturation.
- Selected customer credentials only; no creator fallback, no root execution and no cross-channel private-context bleed.
- Tested live-state migration, backup/restore and rollback with working prior transports retained.

Retain Hermes Agent/Nous Research, LangBot and every adopted component's original attribution, licenses and notices. Source inspection or a passing scan is not a safety guarantee or production promotion.
