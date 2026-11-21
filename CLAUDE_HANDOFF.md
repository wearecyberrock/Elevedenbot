# Assimilis / Wha Gwan — current-source handoff for Claude

> **READ FIRST (2026-11-21):** `CLAUDE.md` and the ONE ASSIMILIS RULE in `AGENTS.md` section 7 override this file
> wherever they conflict. Every app becomes an Assimilis feature: its GUI code and backend code are copied into
> Assimilis, and Assimilis fills the gaps. No separately running apps. The current plan is
> `plans/pending/claude-do-this-updated-plan.md`, starting at Section 0.


## Purpose and status
Shakir requested this current-source snapshot on `main` so Claude can help finish implementation. Preserve the existing code and product direction rather than redesigning or treating this commit as a production release. **The replacement product is not verified client-ready.** This is a work-in-progress source checkpoint, not a clean-machine deployment or operational-state backup.

## Start here
- `organelle/channels/wahgwan/IMPLEMENTATION_CHECKLIST.md`: remaining work packages and individual original-feature acceptance.
- `organelle/channels/wahgwan/ORIGINAL_FEATURE_PARITY.md`: 64 source-backed original features, constraints and test oracles. Inventory is not implemented parity.
- `organelle/channels/wahgwan/COMPLETION_STAGING.md`, `README.md`, and `controlplane/README.md`: boundaries and earlier evidence. Some reports are earlier snapshots, not final current-suite results.
- `digestion/WAHGWAN_UNIFIED_COMMUNICATIONS.md`, `ASSIMILATION_QUEUE.md`, `NOTICE.md`: product direction and component attribution.
- `runtime/authority_ipc.py`, `egress_broker.py`, `tenant_worker.py`, `verify_authority_units.py`: staged isolated execution and broker boundary.
- `controlplane/api.py`, `wahgwan_connectors.py`, `egress_policy.py`, and `organelle/channels/wahgwan/hub/`: server authority, credential lifecycle, storage and dispatch.
- `webui/deployment/wahgwan.*` and Wha Gwan browser tests: current setup/inbox implementation.

## Last coordinator-verified stages
1. Staged dispatch core, encrypted vault/OAuth state and connector revision/conditional-save fencing were implemented and exercised.
2. Parent reran the restricted-unit broker integration: two overlapping actual contained AIAgent turns using a local fixture provider, selected key/model/history checks, provider failure/cancellation denial and cleanup. This is NOT real-provider inference or a production deployment.
3. Reduced tool-free text runtime license identity check passed with no unresolved identities. Promotion/distribution approval remained false. Independent final review, binary distribution obligations and excluded media dependencies are still separate gates.
4. Setup UI and first-party OAuth callback passed frontend review and parent browser/gate regressions. Real accounts have not thereby been authorized or connected.
5. Full integration was next: first finite slice is server-enforced staff/bot grants, atomic human handoff/AI pause, canonical revocation/race tests and actual UI/HTTP controls. Check source and tests for subsequent work; do not assume that slice is complete.

## Work still requiring acceptance
Finish staff/assignment/handoff and bot configuration integration; verified inbound WhatsApp/Gmail routing and dedupe; tenant-scoped history and text/media handling; actual contained inference wiring; approved immutable-recipient send coordination and verified receipts; phone pairing/reconnect; remaining original features and capacity/consent/budget/retention controls. Then independently review, test migration/restore/rollback, deploy only approved artifacts, and obtain private authorization for real-account acceptance. A passing fixture or process startup is not proof of real delivery.

## Important constraints
- Assimilis is Shakir's product; Hermes Agent by Nous Research is the execution foundation. Retain upstream licenses/notices and component provenance. LangBot is a capability/source input, not permission to import mixed-license code or enable telemetry blindly.
- Creator Prime, owner Eden/Eleveden, Burmonte, Jahtaria and other customers remain distinct. Names, phone numbers, browser claims and admin badges do not confer owner authority.
- Canonical server identity controls tenant/account/context access. Do not forward customers to the privileged owner runtime or fall back to owner provider credentials.
- Preserve approved client playbooks, legacy transports/automation markers, existing services and working fallback. No implicit migration or automatic draining of old local preview queues.
- Keep connector managers disabled until their boundaries pass. Preserve the deployed account service's denied-connect/network policy; use the accepted-connection IPC design instead of weakening it.
- Real sends, provider authorization, pairing and billing require the proper private flow and exact intended account. Do not request passwords/tokens in chat.
- Unknown or uncertain sends cannot automatically retry or allow same-conversation overtaking. Recheck authority and credential revisions at last-mile send.
- Protect the live owner session from second transcript writers. The Prime badge is not a completed exact-session bridge.

## Collaboration and reproducibility
Work in a separate clone/branch and coordinate ownership before touching the live VPS. The VPS may still have a gateway-owned implementation worker; inspect its current status before taking over the same source. Git changes must not silently overwrite concurrent work; do not force-push.

The snapshot includes current Assimilis source and unpublished tracked/source additions from the live legacy application/engine checkout. Code bytes are copied without refactoring. It excludes credentials, customer data, private sessions/memories, runtime databases, node_modules/environments, source quarantine clones, rootfs images/native binaries and downloaded runtime caches. Those missing deployment artifacts are intentional exclusions, not evidence that the code should invent a fallback. Inspect pinned provenance/planners and reconstruct artifacts in quarantine/sandbox before executing; the clone alone is not a working production installation.

Tests used on the VPS include Python unittest suites in `controlplane/tests`, `organelle/channels/wahgwan/tests` and selected `runtime/test_*.py`, plus `node --test webui/tests/test_wahgwan_hub_ui.cjs webui/tests/test_wahgwan_setup.cjs webui/tests/test_owner_gate.mjs`. Inspect test dependencies/interpreter requirements first. Do not describe old test counts as verification of later edits. Run and save actual results against the exact revision being proposed.

Previous progress stalled on quota-retry loops, oversized work units and an opaque tool batch/session-lease failure. Use finite vertical slices, hard command timeouts, durable checkpoints and source-hash-bound evidence. Continue engineering rather than another architecture proposal.
