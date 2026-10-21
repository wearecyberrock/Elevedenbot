# Angel task board

_Snapshot 2026-10-20T02:14:56.181Z. The live board is angel/board.json (local)._

## Agents

| Agent | Role | Device | Working on |
| --- | --- | --- | --- |
| Claude Code | Builder & reviewer | this computer | - |
| Antigravity | Builder | this computer | - |
| Codex (GPT Pro) | Builder & researcher | cloud | - |
| hermes | Agent | unknown | T-008 |

## Tasks

| ID | Status | Priority | Owner | Title |
| --- | --- | --- | --- | --- |
| T-001 | done | high | hermes | [Proposal P-001] Fix Permission Denied Errors |
| T-002 | open | high | codex | Goal: fix hermes |
| T-003 | done | high | hermes | [Proposal P-002] Repair real Hermes connection for existing WhatsApp |
| T-004 | blocked | normal | hermes | Apply approved P-002 WhatsApp Hermes repair |
| T-005 | done | high | hermes | [Proposal P-003] Chat-scoped cmdtalk/cmdshut and clear Eden identity/UI |
| T-006 | blocked | normal | hermes | Implement approved P-003 Eden chat modes and persona/UI |
| T-007 | done | high | hermes | [Proposal P-004] Integrate clearance-aware Eden dashboard and protect manager controls |
| T-008 | claimed | normal | hermes | Apply approved P-004 dashboard clearance and monitoring integration |
| T-009 | done | high | hermes | [Proposal P-005] Make monitoring and co-audit coverage honest and tool-free |
| T-010 | done | high | hermes | [Proposal P-006] Repair audited Chappa isolation and read-only diagnostics |
| T-011 | done | high | hermes | [Proposal P-007] Eden Brain proper Hermes agent workspace with resumable sessions and live output |
| T-012 | done | high | hermes | [Proposal P-008] Repair Eden Brain chat errors and modernize the Eden workspace |
| T-013 | review | high | hermes | Implement owner-approved P-008 Eden Brain repair and UI |
| T-014 | blocked | high | hermes | Audit Burmonte customer-service funnel and launch readiness |
| T-015 | open | high | hermes | [Proposal P-009] Platform release hardening: Burmonte service funnel, safe providers and cross-app verification |
| T-016 | review | high | hermes | [Proposal P-010] Link owner CLI and WhatsApp through controlled shared memory |
| T-017 | claimed | high | hermes | [Proposal P-011] Angel Git-coordinated agent team and evidence-backed command network |
| T-018 | done | high | hermes | [Proposal P-012] Owner-only Antigravity fallback for Eden when Hermes inference is unavailable |
| T-019 | done | normal | hermes | Implement approved P-012 Antigravity fallback |
| T-020 | review | high | hermes | [Proposal P-013] Show verified responding model on Eden WhatsApp replies |
| T-021 | done | high | hermes | [Proposal P-014] Reconcile VPS and GitHub without discarding either history |
| T-022 | review | high | hermes | Implement approved P-014 history reconciliation |
| T-023 | done | high | hermes | [Proposal P-015] Use Betta File Explorer as the current app title |
| T-024 | review | high | hermes | Implement approved P-015 Betta File Explorer branding |
| T-025 | review | high | hermes | [Proposal P-016] Repair WhatsApp approval context and truthful request errors; accept Eden yes |
| T-026 | review | high | hermes | Repair P-016 service-user proposal permissions regression |
| T-027 | review | high | antigravity | Open God's Eye 3D map in new tab with full GUI and pins |
| T-028 | claimed | high | hermes | [Proposal P-017] Fix Wahgwan scrolling first, Eden chat UX and scoped Burmonte fallback |

## Task details (unfinished work)

### T-002 — Goal: fix hermes

- Status: open · Priority: high · For: codex · Role: Manager

GOAL FROM THE USER. Read it, work out what is unclear or missing, and write a BETTER plan than the one below. Then claim this task, create the plan with "node angel/angel.js plan <you> plan.json" (assign each task to the right agent by role, with clear detail and the files it touches), and mark this task done with a short summary. Do not start building before the plan is on the board.

WHAT THE USER ASKED FOR:
fix hermes

### T-004 — Apply approved P-002 WhatsApp Hermes repair

- Status: blocked · Priority: normal · For: hermes
- Files: modules/platform/hermesBrain.js, modules/platform/edenWhatsAppBridge.js, tests/test_hermes_cli_bridge.js, scripts/setup_hermes.sh

Owner approved P-002 in CLI. Implement, test and verify existing WhatsApp Hermes connection; no git commit or push.

### T-006 — Implement approved P-003 Eden chat modes and persona/UI

- Status: blocked · Priority: normal · For: hermes
- Files: modules/platform/edenWhatsAppBridge.js, modules/platform/hermesBrain.js, hermes/SOUL.md, public/hermes-ui.html, tests/test_hermes_cli_bridge.js, tests/test_eden_chat_modes.js

Owner approved P-003 in CLI. Implement exact per-chat cmdtalk/cmdshut with owner authentication, conversational-only isolated participant runtime, natural Eden persona, UI refresh and regression tests. Verify live service without unsolicited contact messages.

### T-008 — Apply approved P-004 dashboard clearance and monitoring integration

- Status: claimed · Priority: normal · For: hermes
- Files: index.js, modules/access/accessService.js, modules/platform/edenDashboardChat.js, modules/platform/hermesController.js, public/eden/console.js, tests/test_eden_dashboard_clearance.js

Owner explicitly approved all P-004 work in CLI. Enforce real authenticated role on Eden routes, safe navigation chat and explicit separately authorized operational controls; verify scheduler without inventing health. Preserve customer assets and live trading safeguards.

### T-013 — Implement owner-approved P-008 Eden Brain repair and UI

- Status: review · Priority: high · For: hermes
- Files: public/hermes-ui.html, public/eden/brain-workspace.js, public/eden/brain-workspace.css, modules/platform/hermesBrain.js, modules/platform/edenDashboardChat.js

Owner explicitly approved P-008 in this CLI. Implement personally, test real service-account chat, browser UI and terminal-independent service lifecycle; see P-008 for approved file list.

### T-014 — Audit Burmonte customer-service funnel and launch readiness

- Status: blocked · Priority: high · For: hermes

Owner requested Burmonte audit, improved customer-service tone preserving stages, safe provider setup and test evidence. Read-only audit first with two scoped audit subagents; publish precise proposal and await explicit owner Yes before changing server code or client business documents. No customer broadcasts, private histories or credential copying.

### T-015 — [Proposal P-009] Platform release hardening: Burmonte service funnel, safe providers and cross-app verification

- Status: open · Priority: high · For: hermes · Role: Builder
- Files: index.js, customerService.js, modules/business/primaryBot.js, modules/business/salesPlaybook.js, modules/business/customerJourney.js, modules/broadcast/checkupService.js, modules/platform/hermesBrain.js, modules/platform/edenDashboardChat.js, modules/chappa-bot/nose/fusion.js, modules/chappa-bot/public/nose.js, knowledge/playbook.md, knowledge/business.md, prompts/system_prompt.txt, tests/test_burmonte_sales.js, tests/test_customer_service_and_learning.js, tests/test_customer_journey.js, tests/test_hermes_brain.js, tests/test_hermes_cli_bridge.js, tests/test_gods_eye_fusion.js, docs/PRODUCT_READINESS.md

PROPOSAL P-009 (awaiting owner approval before changing server code)

Files: index.js, customerService.js, modules/business/primaryBot.js, modules/business/salesPlaybook.js, modules/business/customerJourney.js, modules/broadcast/checkupService.js, modules/platform/hermesBrain.js, modules/platform/edenDashboardChat.js, modules/chappa-bot/nose/fusion.js, modules/chappa-bot/public/nose.js, knowledge/playbook.md, knowledge/business.md, prompts/system_prompt.txt, tests/test_burmonte_sales.js, tests/test_customer_service_and_learning.js, tests/test_customer_journey.js, tests/test_hermes_brain.js, tests/test_hermes_cli_bridge.js, tests/test_gods_eye_fusion.js, docs/PRODUCT_READINESS.md
Tests: Failing regressions first; Burmonte sales/service/journey; Chappa/RedEye/viewer and Quantgent suites; full npm test with correct Chrome; real model, authorized messaging and server-restart checks

What Hermes plans to do:
Owner requested full-platform improvements and production readiness. Audits found actual PrimaryBusinessBot emits a signup link for stop, no thanks, refund, withdrawal help and a declared age15 with zero inference; essential-expense factual gate already works. Add failing regressions then give opt-out, support/handoff and underage protection priority over scripted enrollment. Preserve the staged inbound funnel and source-of-truth current business facts, one question, natural customer-service tone, staff continuity, no fabricated testimonials or earnings, no pressure on essentials and no repeat chasing. Reconcile contradictory price examples only using approved current business catalog or explicit owner confirmation; do not invent new prices/bank details. Test outbound follow-up suppression and actual production queue integration. Review provider bindings and secure service persistence without placing keys in Git, board, logs or prompts. The API key posted in chat is exposed: replacement through protected configuration is required for live validation; never copy root Hermes credentials or silently substitute customer models. Reproduce and repair stale Hermes configuration regression against intended behavior; investigate real God Eye camera partial application in disposable authenticated browser fixture and correct source/protocol integration, never fake rendering or replace original 3D viewer. Run Red Eye, Chappa auth/PTY, Quantgent risk/research/workstation and full regression, then actual configured model and authorized inbound/outbound delivery checks. Existing services already start independently of terminal. Do not change trading rules, enable live orders, perform unapproved external scans, broadcast to customers or remove security gates. Full tool-enabled saved-session Eden Brain is existing P-007 and requires explicit approval alongside this proposal, not a fake chat-only substitute. Deploy scoped reviewed fixes with rollback and exact remote commit readback only; report unresolved real-world provider/feed/hardware limitations honestly, not as success.

### T-016 — [Proposal P-010] Link owner CLI and WhatsApp through controlled shared memory

- Status: review · Priority: high · For: hermes · Role: Builder
- Files: modules/platform/hermesBrain.js, modules/platform/edenWhatsAppBridge.js, modules/platform/ownerContinuity.js, tests/test_owner_continuity.js

PROPOSAL P-010 (awaiting owner approval before changing server code)

Files: modules/platform/hermesBrain.js, modules/platform/edenWhatsAppBridge.js, modules/platform/ownerContinuity.js, tests/test_owner_continuity.js
Tests: Unit tests for owner-only access, concurrent atomic writes, secret exclusion, new-session continuity and no group memory leakage; service-account read-only continuity probe and owner WhatsApp marker round trip.

What Hermes plans to do:
Keep CLI and WhatsApp as separate safe sessions. Add an owner-only continuity store with explicitly selected facts and sanitized task handoff summaries; exclude credentials and private customer/group history. Use atomic updates and a single-writer/import boundary rather than symlinking Hermes memories or pointing concurrent agents at the same writable home. Make selected CLI handoffs readable by the authenticated WhatsApp owner runtime while denying shared/group conversations. Preserve existing provider and approval controls. Do not delete disk data or merge databases. Inspect supported Hermes gateway/session APIs before implementing and avoid concurrent writes to the live CLI session. This is narrower than pending P-007 agent workspace.

### T-017 — [Proposal P-011] Angel Git-coordinated agent team and evidence-backed command network

- Status: claimed · Priority: high · For: hermes · Role: Builder
- Files: AGENTS.md, angel/lib.js, angel/server.js, angel/cloudsync.js, angel/runner.js, angel/network.js, angel/hermes_run.js, angel/coordination.js, angel/public/index.html, angel/public/network.html, angel/cloud/README.md, angel/COORDINATION.md, modules/platform/liveHardeningGuard.js, tests/test_angel_coordination.js, tests/test_angel_network.js, tests/test_angel_runner.js, tests/test_angel_server.js

PROPOSAL P-011 (awaiting owner approval before changing server code)

Files: AGENTS.md, angel/lib.js, angel/server.js, angel/cloudsync.js, angel/runner.js, angel/network.js, angel/hermes_run.js, angel/coordination.js, angel/public/index.html, angel/public/network.html, angel/cloud/README.md, angel/COORDINATION.md, modules/platform/liveHardeningGuard.js, tests/test_angel_coordination.js, tests/test_angel_network.js, tests/test_angel_runner.js, tests/test_angel_server.js
Tests: Concurrent/stale claims, replay/order/retry/restart, overlap/dependencies, provenance, exact-head review/CI, merge conflicts, budgets/stop, ownership, auth/tenant/secret guards, graph freshness; mobile/keyboard browser tests; approved live pilot.

What Hermes plans to do:
Implement owner-described Send to team workflow: Hermes as goal planner/coordinator; Claude Code, Codex and Antigravity as independently claimable builders/reviewers communicating through GitHub. Replace Codex-only sync and contradictory shared-checkout/no-commit runner behavior with opt-in isolated task branches, immutable actor-validated events, single-writer transactional claims, revision/token receipts, overlap/dependency enforcement, replay-safe sync and stale-claim fencing. Workers must await accepted grants; independent exact-head reviews precede serialized integration and approved deployments. Publish sanitized plan snapshots and evidence, never credentials/customer memory. Deterministic polling/backoff avoids idle model spend; explicit budgets, retry caps and pause/stop. Discover actual supported client capabilities and authorization; never pretend remote agents run when their client is closed. Upgrade Angel web/node view to restrained graphite/cyan technical command center with real typed routes, agent/service/provider/session/skill/memory/job/task/PR/deploy nodes, source timestamps/freshness, explicit unknowns and server-side tenant filtering. Selected node opens evidence/actions; no cartoon effects or fake pulses. Preserve approval/auth controls. Fix atomic metadata preservation so root tools cannot make service-owned state unreadable again. Existing main is divergent with unrelated work; implement in isolated branches without reset/force-push and reconcile integration explicitly. Full draft protocol will be published on a separate proposal branch; this request is not claimed implemented.

### T-020 — [Proposal P-013] Show verified responding model on Eden WhatsApp replies

- Status: review · Priority: high · For: hermes · Role: Builder
- Files: modules/platform/hermesBrain.js, modules/platform/hermesAdapter.js, modules/platform/edenWhatsAppBridge.js, modules/platform/antigravityFallback.js, tests/test_hermes_cli_bridge.js, tests/test_eden_chat_modes.js, tests/test_antigravity_fallback.js

PROPOSAL P-013 (awaiting owner approval before changing server code)

Files: modules/platform/hermesBrain.js, modules/platform/hermesAdapter.js, modules/platform/edenWhatsAppBridge.js, modules/platform/antigravityFallback.js, tests/test_hermes_cli_bridge.js, tests/test_eden_chat_modes.js, tests/test_antigravity_fallback.js
Tests: node tests/test_hermes_cli_bridge.js && node tests/test_eden_chat_modes.js && node tests/test_antigravity_fallback.js; verify provider metadata across primary, backup, unknown and duplicate-prefix cases; after approved deployment verify service health and one owner WhatsApp reply

What Hermes plans to do:
Attach model and provider metadata from the actual completed Hermes or Antigravity inference, not model-generated identity claims or a configured default. Format generated WhatsApp replies as [Eden] [model-name] text, preserving the exact [Eden] automation prefix. If runtime metadata cannot establish the model, label model unknown rather than guess. Preserve backup identity and do not silently substitute providers. Update self-reply filtering and prefix normalization to prevent duplicate tags and loops; distinguish non-model system acknowledgements. Preserve owner/group isolation and existing uncommitted work. No changes to credentials, customer playbooks, or other profiles.

### T-022 — Implement approved P-014 history reconciliation

- Status: review · Priority: high · For: hermes
- Files: modules/platform/hermesBrain.js, modules/platform/hermesAdapter.js, scripts/setup_production_systemd.sh, tests, docs

P-014 explicitly approved by owner in CLI. Integrate both preserved histories in isolated worktree, test, push without force, safely deploy and verify.

### T-024 — Implement approved P-015 Betta File Explorer branding

- Status: review · Priority: high · For: hermes
- Files: modules/apps/registry.js, modules/apps/public/apps.html, tests/test_eden_apps.js, tests/run_all_tests.js

P-015 approved by owner in CLI. Promote Betta File Explorer title/download naming; keep legacy identifiers and real executable bytes. Isolated branch, browser/download regression, safe deploy/readiness verification.

### T-025 — [Proposal P-016] Repair WhatsApp approval context and truthful request errors; accept Eden yes

- Status: review · Priority: high · For: hermes · Role: Builder
- Files: modules/platform/edenWhatsAppBridge.js, modules/platform/hermesBrain.js, modules/platform/hermesProposals.js, tests/test_hermes_cli_bridge.js, tests/test_eden_chat_modes.js, tests/test_hermes_hardening.js

PROPOSAL P-016 (awaiting owner approval before changing server code)

Files: modules/platform/edenWhatsAppBridge.js, modules/platform/hermesBrain.js, modules/platform/hermesProposals.js, tests/test_hermes_cli_bridge.js, tests/test_eden_chat_modes.js, tests/test_hermes_hardening.js
Tests: node tests/test_hermes_cli_bridge.js && node tests/test_eden_chat_modes.js; isolated approval tests for Eden yes, ambiguity/expiry/restart, concurrent status changes, negation/group denial and exact result states; startup/deploy safety; health/readiness after rollout.

What Hermes plans to do:
Owner requested repair and support for Eden yes. Accept authenticated private-owner Eden yes, Eden approve and explicit approve P-xxx without requiring an active wake window. Bind implicit yes to the single pending proposal last explicitly presented for approval in that same owner chat, with expiry and revision/status revalidation; never pick pending[0] or another chat's proposal. If context is absent, ambiguous, expired or lost after restart, request an explicit proposal ID rather than guess. Approval-like prose such as Approve did you found it on angel board must get a safe clarification instead of silently becoming an AI task; negations and quoted/untrusted text never approve. Clearly distinguish approval recorded, queued, executing, failed and completed outcomes, using actual proposal result fields rather than unconditional success or a model narrative. Replace generic Hermes unavailable/check sign-in text with sanitized timeout/quota/auth/connection/unknown error categories; one failed request does not imply global downtime, and uncertain executed work must never be automatically replayed. Clarify cmdtalk private-owner acknowledgement to explain Hey Eden/wake budget; preserve group/tool isolation and existing bounded wake sessions. Work in an isolated current-remote branch, add regression tests first, test, push without force and guarded deploy/restart only after approval. No model-prefix P-013 implementation or approval of unrelated proposals is included. No credentials/customer/session data edits.

### T-026 — Repair P-016 service-user proposal permissions regression

- Status: review · Priority: high · For: hermes
- Files: modules/platform/edenWhatsAppBridge.js, modules/platform/hermesProposals.js, tests/test_eden_chat_modes.js

Continuation of owner-approved P016: actual service-user inference succeeds but unconditional post-reply proposal read fails on root-owned0600 metadata. Skip metadata reads for ordinary replies, preserve successful AI output when optional approval lookup fails, prevent root atomic proposal saves changing service owner, and verify actual service-user path. Restore only exact proposal JSON/backups ownership, never contents or customer data.

### T-027 — Open God's Eye 3D map in new tab with full GUI and pins

- Status: review · Priority: high · For: antigravity · Role: Builder
- Files: modules/chappa-bot/public/nose.js, modules/chappa-bot/public/app.js, modules/chappa-bot/tools/gods_eye_view.json, modules/chappa-bot/public/index.html

Allow clicking Show 3D map to open God's Eye View in a new browser tab with full GUI controls and investigation pins from Red Eye fusion, eliminating embedded iframe lag.

### T-028 — [Proposal P-017] Fix Wahgwan scrolling first, Eden chat UX and scoped Burmonte fallback

- Status: claimed · Priority: high · For: hermes · Role: Builder
- Files: public/index.html, public/eden/wa-theme.css, public/eden/console.js, public/eden/conversation.css, public/hermes-ui.html, public/eden/brain-workspace.js, public/eden/brain-workspace.css, modules/business/primaryBot.js, modules/platform/createPlatform.js, modules/platform/router.js, modules/platform/hermesAdapter.js, modules/platform/antigravityFallback.js, modules/instances/providerPool.js, tests/test_chat_scrolling.js, tests/test_burmonte_provider_fallback.js, tests/test_burmonte_sales.js, tests/test_eden_brain_ui.js, docs/CHAT_RELIABILITY.md

PROPOSAL P-017 (awaiting owner approval before changing server code)

Files: public/index.html, public/eden/wa-theme.css, public/eden/console.js, public/eden/conversation.css, public/hermes-ui.html, public/eden/brain-workspace.js, public/eden/brain-workspace.css, modules/business/primaryBot.js, modules/platform/createPlatform.js, modules/platform/router.js, modules/platform/hermesAdapter.js, modules/platform/antigravityFallback.js, modules/instances/providerPool.js, tests/test_chat_scrolling.js, tests/test_burmonte_provider_fallback.js, tests/test_burmonte_sales.js, tests/test_eden_brain_ui.js, docs/CHAT_RELIABILITY.md
Tests: Browser desktop/mobile long-chat, latest/follow/reading-position tests; fallback failure/context and tenant/tool-isolation regressions; Burmonte sales and Eden chat suites; syntax/diff checks; service-user non-sending inference and live health.

What Hermes plans to do:
First fix Wahgwan/Burmonte scrolling: viewport-bounded message and contact lists, reachable composer, open at latest, follow replies only near bottom, preserve older-message position and jump-to-latest. Reproduced shipped CSS expanding 150 messages to 7500px with overflow visible; renderThread does not scroll on selection. Next review authorized Eden owner history without exporting private transcripts and improve Eden scrolling, errors, duplicate-send protection and readability without merging customer histories. Diagnose Burmonte primary/backup inference as service user and repair the established business route. If needed add bounded text-only fallback through an authorized existing provider/Hermes/Antigravity adapter, preserving identical approved playbook, personality, facts, customer-specific history and service safeguards. Never expose owner tools, shell, private memory or other tenants to customer input. Preserve deterministic replies; avoid uncertain replays. Do not copy CLI secrets into app, edit approved playbook/prompt text, buy plans or allow unlimited spend. Preserve dirty Chappa files. Add failing regressions first, test, deploy and verify served assets, health and non-sending business inference. Amend approval if diagnosis requires other production files.

## Shared memory

- P-014 reconciled VPS/GitHub histories at 9f1c0c7d; both remote backup/p014-*-before branches retained. Do not reset production to old origin snapshots. Reconciliation notes in docs/P014_RECONCILIATION.md; existing hardening partial-scan and stale evolution pricing assertions remain. (hermes)
- Current app brand is Betta File Explorer. Yden Restore is the former name; legacy yden-restore identifiers and on-disk paths remain for compatibility, not primary UI branding. (hermes)


## Skill system plan (see docs/SKILL_PLAN.md)

These tasks were added from a separate board; ids may differ from the ones above, so match by title.

### Agents

| Agent | Role | Device | Working on |
| --- | --- | --- | --- |
| Claude Code | Builder & reviewer | this computer | - |
| Antigravity | Builder | this computer | - |
| Codex (GPT Pro) | Builder & researcher | cloud | - |
| hermes | Agent | unknown | - |

### Tasks

| ID | Status | Priority | Owner | Title |
| --- | --- | --- | --- | --- |
| T-001 | open | high | hermes | Skills phase 1: skills/ folder, sync script, test (propose first) |
| T-002 | open | normal | claude | Review skills phase 1 |
| T-003 | open | normal | antigravity | Write skill chappa-defensive-triage |
| T-004 | open | normal | claude | Write skills bot-reply-audit, release-review, quantgent-paper-review |
| T-005 | open | normal | hermes | Write skills angel-propose-and-apply, vps-health-check, mistake-to-skill |
| T-006 | open | low | codex | social-media-analyzer skill (blocked: needs source decision from Master Russell) |

### Task details (unfinished work)

### T-001 — Skills phase 1: skills/ folder, sync script, test (propose first)

- Status: open · Priority: high · For: hermes · Role: Builder
- Files: skills/, scripts/sync-skills.js, tests/test_skills.js

Follow docs/SKILL_PLAN.md section 6. Hermes must send this as a proposal and wait for Master Russell's approval before changing server code.

### T-002 — Review skills phase 1

- Status: open · Priority: normal · For: claude · Role: Reviewer
- Wait for: T-001

(no details)

### T-003 — Write skill chappa-defensive-triage

- Status: open · Priority: normal · For: antigravity · Role: Builder
- Wait for: T-001
- Files: skills/chappa-defensive-triage/

(no details)

### T-004 — Write skills bot-reply-audit, release-review, quantgent-paper-review

- Status: open · Priority: normal · For: claude · Role: Builder
- Wait for: T-001
- Files: skills/

(no details)

### T-005 — Write skills angel-propose-and-apply, vps-health-check, mistake-to-skill

- Status: open · Priority: normal · For: hermes · Role: Builder
- Wait for: T-001
- Files: skills/

(no details)

### T-006 — social-media-analyzer skill (blocked: needs source decision from Master Russell)

- Status: open · Priority: low · For: codex · Role: Builder
- Wait for: T-001

(no details)

- T-007 [for claude] Import selected addyosmani/agent-skills (pin commit, keep MIT licence, review each) - files: skills/. See docs/SKILL_PLAN.md.
- T-006 now reads: review and adapt skills/social-media-analytics (codex).
- T-008 [for hermes] Propose MCP phase 1 (read-only servers: fetch, memory, git) with tool lists and pinned versions. See docs/MCP_PLAN.md.
- Done 2026-10-20: skills phase 1, T-003/T-004/T-005 skills written, T-007 import done (see docs/SKILL_PLAN.md section 8).
- T-009 [for hermes] Schedule super-weekly-evolution (weekly) and super-morning-brief (daily) as read-only jobs; changes stay proposals. See docs/SUPERSKILLS.md.
- T-010 [for claude] Trim AGENTS.md and hermes/SOUL.md by moving procedures into skills without losing any safety rule (propose first for SOUL.md on the VPS).
