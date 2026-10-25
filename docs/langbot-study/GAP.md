# LangBot capabilities compared with Wha Gwan today

This compares each capability in `SPEC.md` with Wha Gwan on `main` at commit `1475733c`. That commit covers the hub (`organelle/channels/wahgwan/hub/`), transports, the control plane modules and `webui/deployment/wahgwan.*`.

"Wha Gwan today" means staged code. Nothing here is deployed or tested against real accounts (see `IMPLEMENTATION_CHECKLIST.md`).

Marks:

- **have**: Wha Gwan already does this, or does something equivalent.
- **adapt**: Wha Gwan has part of it, or the idea fits but needs reshaping to keep Wha Gwan's rules.
- **build**: missing and worth building.
- **skip**: Wha Gwan should not do this. Every item that would weaken one of the five rules below is marked skip.

The five rules:

- **R-scope**: tenant scope comes only from canonical server identity.
- **R-byok**: clients use only their own (BYOK) provider keys, never the owner's.
- **R-lastmile**: every send is rechecked at the last mile.
- **R-owner**: customers are never routed to the owner's privileged runtime.
- **R-noretry**: uncertain sends are never retried automatically.

## 1. Platform adapters and transport

| # | LangBot capability | Wha Gwan today | Mark | Reason |
|---|---|---|---|---|
| 1 | Common adapter contract (listeners, inbound/outbound converters, send, reply, capability declarations) | `transports` has WhatsApp Cloud and Gmail classes with verify and send. Account channels for ten networks exist only as metadata. | adapt | A formal per-channel contract with declared capabilities would make new channels routine. Send must stay behind the coordinator and broker. |
| 2 | Manifest-driven credential forms per adapter | The UI has hand-written WhatsApp Cloud and Gmail setup forms. Secrets are never returned to the browser. | adapt | Generating forms from a channel manifest saves UI work. Secret fields must stay write-only in the vault. |
| 3 | One webhook address per bot, with the tenant taken from the server-side bot lookup and never from headers | The WhatsApp webhook path carries the account ID. The scope is resolved on the server, and the signature is checked with that account's own app secret. | have | Same principle as R-scope, already enforced and stricter (per-account secret, foreign phone IDs ignored). |
| 4 | Long-polling, socket and gateway connections (Telegram, Discord, Slack socket mode, Matrix and others) | None. Gmail history polling is planned. | build | Needed for Gmail inbound and any later channel. Each must run as a supervised worker through exact broker routes. |
| 5 | More messengers (Telegram, Slack, Discord, LINE, Matrix and others) | Not built. The account form accepts them as labels only. | build | Product direction is unified communications. Build one at a time after WhatsApp and Gmail pass R18. |
| 6 | Generic signed HTTP bot (caller session ID, idempotency key, signed callback) | Not present. | adapt | Useful for webchat or CRM links. The callback must be a single attempt settled as sent, failed or unknown, never retried (see #7). |
| 7 | Automatic callback retries on server or transport errors | Not present. The send coordinator never retries and settles errors that may have reached the provider as delivery unknown. | skip | Breaks R-noretry: a timeout may mean the message was delivered. |
| 8 | Durable ingress dedupe for replaying sources | Durable dedupe per conversation and event, plus tombstones for deleted events. | have | Equal or stronger. |
| 9 | Bounded ingress (per-workspace worker pool, "too many requests" when full) | Hourly inbound bound per account. Inbound capacity is kept separate from outbound capacity. | have | Covered. A concurrency bound can be added when the webhook goes live. |
| 10 | Typed non-message events (edits, deletions, reactions, membership, friend requests) | Only delivery receipts are handled, and only verified ones. | build | Edits and deletions affect history accuracy. Accept them only from verified provider payloads. |
| 11 | Processing or typing indicator | None. | adapt | WhatsApp supports read and typing signals. Each needs an exact broker route and must not count as a customer-visible send. |

## 2. Normalized messages and media

| # | LangBot capability | Wha Gwan today | Mark | Reason |
|---|---|---|---|---|
| 12 | Ordered component chain (text, mention, image, voice, file, quote, forward, source ID and time) | Text plus up to sixteen strict attachment records, with a verified media path. | adapt | Add quote (reply-to) and mention components, but keep the strict field allowlist. |
| 13 | Images, voice and files as model input, gated by model vision ability | Verified, content-addressed blobs. `turn_input` joins text and media. | adapt | Add capability gating so images are dropped when the chosen BYOK model lacks vision. |
| 14 | Combine a quoted message into the turn | Not present. | build | Customers often reply to an earlier message. Use only quotes from the same verified conversation. |
| 15 | Voice handling | LangBot passes voice as a file and has no speech-to-text. Wha Gwan has no transcription yet (F44). | build | F44 needs transcription with the client's own key (R-byok). LangBot offers nothing to reuse here. |
| 16 | Expiring platform media URLs renewed through a URL catalogue | Media is fetched once into blobs. Provider URLs and IDs are never stored. | skip | Wha Gwan's design (no stored provider URLs) is safer, so renewing URLs would be a step back. |
| 17 | Outbound media (images, files, voice) | The send coordinator sends text only. | build | Needed for receipts, catalogues and documents. Media must be part of the approved, immutable send operation. |
| 18 | Media and record retention cleanup | Owner retention (30 to 3,650 days) purges conversations and blobs. | have | Covered. |

## 3. Groups, triggers and commands

| # | LangBot capability | Wha Gwan today | Mark | Reason |
|---|---|---|---|---|
| 19 | Group conversations (whole group shares one session) | No group handling. WhatsApp Cloud conversations are one-to-one. | build | Only when a group-capable transport arrives. Keep each group inside its tenant scope. |
| 20 | Group respond rules: mention, prefix, pattern | None. | build | Needed with #19, so the bot does not answer every group message. |
| 21 | Random-probability replies to unaddressed messages | None. | skip | Unprompted AI sends to customers conflict with consent and approval controls (R14), and each would still need last-mile approval. |
| 22 | Wake words in direct chats | LangBot has none. Wha Gwan needs per-bot wake words (WhatsApp state doc, section 3). | build | Build per bot from approved configuration. A client's wake word must never reach the owner session (R-owner). |
| 23 | Ignore rules (prefix or pattern) and loop markers | Bot-echo markers and dedupe exist in the legacy bot, not yet in the hub. | build | Required so Wha Gwan never reads its own sends back as input. |
| 24 | Access control by conversation (block list or allow list, wildcards) | Tenant pause, account pause and a Creator kill switch. No per-chat quiet or ignore list and no test allowlist. | adapt | Add per-conversation quiet and ignore (F33) and a test-mode allowlist. These must also be checked at the last mile. |
| 25 | Command prefix and command dispatch | None in the hub. | build | Needed for the help, status and learn command tiers (F51). |
| 26 | Admin privilege granted by a platform user ID on a per-bot admin list | None. Phone numbers grant nothing. | skip | Breaks R-scope and R-owner: a platform ID or phone number must not grant owner or admin authority. Privilege must come from canonical identity and the web UI. |
| 27 | Plugin-provided chat commands | None. | skip | Third-party code in the customer path. Revisit only after R03 provenance closure. |
| 28 | Built-in conversation commands, including "resend last message" | None. | skip | "Resend" replays a send (R-noretry). Switching conversations is not needed. |

## 4. Pipeline, memory and model call

| # | LangBot capability | Wha Gwan today | Mark | Reason |
|---|---|---|---|---|
| 29 | Ordered stage chain with continue or interrupt results | Admission is a set of explicit checks at proposal and at the last mile (`mark_sending`). | adapt | A named stage list would make policy order visible and testable. The last-mile recheck stays outside the chain and always runs. |
| 30 | Message aggregation (debounce and merge bursts) | None. Order is first-in, first-out per conversation. | build | WhatsApp users send in bursts. Merge only within one conversation and scope, and keep each caption with its media. |
| 31 | Per-conversation serial processing and global concurrency caps | First-in, first-out per conversation, leases, pending and outbox capacity errors. | have | Covered. |
| 32 | Steering new messages into an active run | None. | build | Useful later. It must never let a new message overtake an unsettled or unknown send. |
| 33 | Sessions and conversations in memory, with idle expiry and round trimming | The hub stores messages per conversation. No model-context window yet, because inference is not wired. | build | Needed for inference wiring (next step 6). History must be private to the tenant and conversation. |
| 34 | Durable transcript store for runners | Hub SQLite holds conversations. | have | The hub is already the durable record. |
| 35 | Plugin events that can rewrite prompts or replace replies | None. | skip | Lets outside code change customer replies after approval and get around the approved playbook. |
| 36 | LLM request policy (deadlines, zero retries by default, no retry after the first byte or on auth or quota errors) | Inference is not wired. The broker grant is single use and expires after 30 seconds. | adapt | Adopt the deadline set. Allow retries only before any response byte, and for inference only, never for sends. |
| 37 | Fallback models | One provider and model per bot. | adapt | Allowed only among the client's own BYOK models. Never fall back to owner credentials (R-byok). |
| 38 | Per-conversation fixed-window rate limit, drop or wait | Hourly inbound bound per account, plus allowances (spend reservation not yet wired). | adapt | Add a per-conversation limit. A "wait" queue must not reorder sends. |
| 39 | Content filter (sensitive words, mask or block, before and after the AI) | None. | build | Optional per tenant. The output filter must run before the proposal is approved, so the approved text stays unchanged. |

## 5. Output shaping and errors

| # | LangBot capability | Wha Gwan today | Mark | Reason |
|---|---|---|---|---|
| 40 | Streamed replies and edit-in-place cards | None. | skip | Each partial message would be a separate send outside approval. LangBot's resend on stream failure breaks R-noretry and R-lastmile. |
| 41 | Long-text handling | None. | build | WhatsApp limits text length. Split into parts at proposal time, and approve and settle each part separately. Do not use image rendering. |
| 42 | Forced random delay before sending | None. | adapt | Acceptable for natural pacing. It must sit before the last-mile recheck, never after it. |
| 43 | Remove model "thinking" content | Not wired. | build | Must not leak reasoning to customers. |
| 44 | Tool-call notices to users | None. Customer bots have no tools. | skip | Customer bots have no tools (R-owner). |
| 45 | Error modes: show hint or hide, custom texts for each failure kind, localised | Capability reasons are shown to the owner. Nothing is shown to customers yet. | build | Customers should get a neutral hint or nothing, with tenant-editable text. |
| 46 | "Show raw error" mode to end users | None. | skip | Leaks internal details, scopes or provider errors to customers. |
| 47 | Holding message while staff are busy | LangBot has none. Wha Gwan has holding messages with a reference (F35). | have | Wha Gwan already goes further. |

## 6. Configuration and binding

| # | LangBot capability | Wha Gwan today | Mark | Reason |
|---|---|---|---|---|
| 48 | Reusable pipeline or agent shared by many bots across platforms | Each bot belongs to one account and carries its own versioned, approved playbook. | adapt | Allow one approved behaviour profile to serve several accounts within the same tenant only. Never across tenants. |
| 49 | Event bindings: pattern, filters, priority, discard target, diagnostics | The first enabled bot on an account wins. | adapt | Explicit routing rules with a "why" view would help. Rules may only point at bots in the same scope. |
| 50 | Instance-wide YAML config with limits and retention | Server-owned config files, capacity constructor limits and owner policy. | have | Covered. |
| 51 | Workspaces, members, invitations, roles | Canonical users, roles and tenants from the Assimilis account store. Staff grants for each bot. | have | Covered by the Assimilis accounts service. |
| 52 | Stale-placement and generation fencing | Credential revision fencing, leases and revision-checked playbook saves. | have | Same idea, already present. |
| 53 | Global instance API key and LangBot's own MCP management server | None. | skip | One global key is a cross-tenant credential (R-scope). Management access must stay tied to canonical sessions. |

## 7. Models and providers

| # | LangBot capability | Wha Gwan today | Mark | Reason |
|---|---|---|---|---|
| 54 | Provider registry with about forty LLM requesters, abilities and context length | Four allowed providers (OpenAI, Anthropic, OpenRouter, Gemini). Keys are per actor in the vault. | adapt | Add providers one at a time with exact broker routes, plus ability metadata (vision, tools) for each model. |
| 55 | Several API keys for each provider, stepped through in turn | One key per actor and provider. | adapt | Only among the client's own keys (R-byok). Optional. |
| 56 | Hosted vendor models service added on account sign-in | None. | skip | Adds keys or credit the client does not own, or that belong to the owner or a vendor (R-byok). |
| 57 | Embedding and rerank models, knowledge bases (RAG) | Playbook only. | build | Later, for F47 knowledge files. Per tenant, using the client's own keys. |
| 58 | Pseudonymous conversation header sent to the provider | None. | adapt | Acceptable if the hash covers only the scope and no raw IDs. Optional. |

## 8. Plugins, agents and tools

| # | LangBot capability | Wha Gwan today | Mark | Reason |
|---|---|---|---|---|
| 59 | Plugin runtime, marketplace, GitHub and upload installs, plugin pages | None. | skip | Unreviewed third-party code in the tenant path. It blocks R03 licence closure and widens egress. |
| 60 | Pluggable agent runners (Dify, Coze, n8n, Claude Code, Codex and others) | One contained Hermes runtime through the broker (R02). | skip | External runners would send customer data and credentials around the broker. The coding runners are privileged runtimes (R-owner). |
| 61 | MCP servers, sandbox tools and skills for agents | Customer bots have no tools by design. | skip | Customers must never reach privileged tools (R-owner). |
| 62 | Platform actions as semantic tools, with event-scoped tools whose target is fixed by the host | The immutable leased recipient and text, revalidated at `mark_sending`. | have | Same principle: the target is fixed by the server, not chosen by the model. |
| 63 | Platform-scoped tools where the agent chooses the target (mute, kick, send to anyone) | None. | skip | A model choosing recipients breaks the approved immutable-recipient rule (R-lastmile). |
| 64 | Structured human input (forms and buttons) that resumes the run | Approval codes are planned ("yes" plus a code). | build | WhatsApp interactive buttons would suit approvals and quick replies. The resume must not replay held work. |
| 65 | Outbound webhooks for every inbound message, with "skip pipeline" | None. Sheets or webhook sync is planned as F41. | adapt | Allow only tenant-configured destinations through exact broker routes, and never with owner data. |

## 9. Monitoring and UI

| # | LangBot capability | Wha Gwan today | Mark | Reason |
|---|---|---|---|---|
| 66 | Monitoring of messages, LLM calls (timing, tokens, cost), errors, sessions, feedback, export | Deliveries list, desk audit trail and customer export. | adapt | Add LLM call and cost records for each bot (F09, F57). Keep them scoped and secret-free. |
| 67 | Vendor telemetry and surveys on by default | None. | skip | The handoff forbids enabling telemetry blindly. Customer data must not leave the tenant boundary. |
| 68 | Bot log viewer and session monitor in the UI | Desk view and audit trail. | adapt | Add a per-bot event log with redacted payloads. |
| 69 | Debug chat for testing a pipeline in the browser without a messenger | None. | build | Very useful for playbook approval. It must use the client's own key, or the fixture provider, and must never send. |
| 70 | First-run wizard (platform, AI engine, bot, done) | Setup forms for accounts and bots. | adapt | A guided flow fits Studio quick-create (F04). Capability reasons must stay truthful. |
| 71 | Sidebar app with Monitoring, Bots, Agents, Knowledge and Extensions pages | One page with accounts, bots, conversations and a thread pane. | adapt | Add routing and monitoring views later. Keep the green and dark style (R06). |
| 72 | Embeddable website chat widget with a human check | Webchat exists only as a channel label. | build | Fits the "webchat" channel. It needs per-tenant signing and must not use owner keys. |
| 73 | Login, passkeys, TOTP, password reset | Owned by Assimilis accounts. | skip | Not Wha Gwan's job. Keep it in the account service. |

## 10. Wha Gwan capabilities with no LangBot counterpart

These are Wha Gwan strengths, not gaps. LangBot has nothing equivalent, so no study input applies: human handoff and staff desk with claim and reassign, AI pause during handoff and resume without replay, delivery ledger with verified receipts and owner-confirmed unknown sends, WhatsApp 24-hour window, tenant pause and Creator kill switch, approved playbook versions, customer directory with audited corrections and typed-confirmation deletion, encrypted connector vault with revision fencing, and the egress broker.

## Counts

| Mark | Count |
|---|---|
| have | 11 |
| adapt | 22 |
| build | 22 |
| skip | 18 |
| **Total** | **73** |
