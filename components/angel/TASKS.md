# Angel task board

_Snapshot 2026-10-23T20:28:16.827Z. The live board is angel/board.json (local)._

## Agents

| Agent | Role | Device | Working on |
| --- | --- | --- | --- |
| Claude Code | Builder & reviewer | this computer | - |
| Antigravity | Builder | this computer | - |
| Codex (GPT Pro) | Builder & researcher | cloud | - |
| hermes | Agent | unknown | T-030 |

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
| T-008 | open | normal | - | Apply approved P-004 dashboard clearance and monitoring integration |
| T-009 | done | high | hermes | [Proposal P-005] Make monitoring and co-audit coverage honest and tool-free |
| T-010 | done | high | hermes | [Proposal P-006] Repair audited Chappa isolation and read-only diagnostics |
| T-011 | done | high | hermes | [Proposal P-007] Eden Brain proper Hermes agent workspace with resumable sessions and live output |
| T-012 | done | high | hermes | [Proposal P-008] Repair Eden Brain chat errors and modernize the Eden workspace |
| T-013 | review | high | hermes | Implement owner-approved P-008 Eden Brain repair and UI |
| T-014 | blocked | high | hermes | Audit Burmonte customer-service funnel and launch readiness |
| T-015 | open | high | hermes | [Proposal P-009] Platform release hardening: Burmonte service funnel, safe providers and cross-app verification |
| T-016 | review | high | hermes | [Proposal P-010] Link owner CLI and WhatsApp through controlled shared memory |
| T-017 | blocked | high | hermes | [Proposal P-011] Angel Git-coordinated agent team and evidence-backed command network |
| T-018 | done | high | hermes | [Proposal P-012] Owner-only Antigravity fallback for Eden when Hermes inference is unavailable |
| T-019 | done | normal | hermes | Implement approved P-012 Antigravity fallback |
| T-020 | done | high | hermes | [Proposal P-013] Show verified responding model on Eden WhatsApp replies |
| T-021 | done | high | hermes | [Proposal P-014] Reconcile VPS and GitHub without discarding either history |
| T-022 | review | high | hermes | Implement approved P-014 history reconciliation |
| T-023 | done | high | hermes | [Proposal P-015] Use Betta File Explorer as the current app title |
| T-024 | review | high | hermes | Implement approved P-015 Betta File Explorer branding |
| T-025 | review | high | hermes | [Proposal P-016] Repair WhatsApp approval context and truthful request errors; accept Eden yes |
| T-026 | review | high | hermes | Repair P-016 service-user proposal permissions regression |
| T-027 | review | high | antigravity | Open God's Eye 3D map in new tab with full GUI and pins |
| T-028 | review | high | hermes | [Proposal P-017] Fix Wahgwan scrolling first, Eden chat UX and scoped Burmonte fallback |
| T-029 | blocked | high | hermes | Implement approved P-017 Wahgwan scrolling, Eden chat UX and business fallback |
| T-030 | claimed | normal | hermes | Implement approved P-013 verified responding model labels |
| T-031 | review | high | antigravity | Fix Burmonte AI credit chart contrast, uncorrupt Knowledge emojis, and set Quantgent login |
| T-032 | open | high | hermes | [Proposal P-018] Embed Hermes dashboard in Eden Settings using existing administrator login |
| T-033 | review | normal | hermes | Implement approved P-018 embedded Hermes dashboard |
| T-034 | review | high | hermes | [Proposal P-019] Burmonte question-first replies and provider-independent client output checks |
| T-035 | blocked | high | antigravity | Implement approved P-019 Burmonte question-first and shared output policy |
| T-036 | claimed | high | hermes | [Proposal P-020] Two-number WhatsApp rehearsal gate before model spend and before sends |
| T-037 | open | high | hermes | [Proposal P-021] Harden Vigil approvals before shadow activation |
| T-038 | open | high | hermes | [Proposal P-022] Deploy hardened Vigil in private shadow mode |
| T-039 | done | high | hermes | [Proposal P-023] Unname agent product rebuild: Eden Memory and multi-client Wahgwan |
| T-040 | claimed | high | hermes | Implement approved P-023 unname agent product rebuild |
| T-041 | blocked | high | antigravity | P023 unname agent: twenty-client Wahgwan boundary tests and repairs |
| T-042 | open | high | antigravity | P023 lightweight unname agent UI and Wahgwan client workspace |
| T-043 | open | high | antigravity | P023 package Eden Memory as component with legacy ANANSI compatibility |
| T-044 | open | high | hermes | P023 independent integration review and guarded release gate |
| T-045 | blocked | high | antigravity | P023 Hermes WebUI base: minimal chat, Wahgwan first tool, temporary branding |
| T-046 | open | high | hermes | [Proposal P-024] Assimilis owner WhatsApp-WebUI continuity and identity |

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

- Status: open · Priority: normal · For: anyone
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

- Status: blocked · Priority: high · For: hermes · Role: Builder
- Files: AGENTS.md, angel/lib.js, angel/server.js, angel/cloudsync.js, angel/runner.js, angel/network.js, angel/hermes_run.js, angel/coordination.js, angel/public/index.html, angel/public/network.html, angel/cloud/README.md, angel/COORDINATION.md, modules/platform/liveHardeningGuard.js, tests/test_angel_coordination.js, tests/test_angel_network.js, tests/test_angel_runner.js, tests/test_angel_server.js

PROPOSAL P-011 (awaiting owner approval before changing server code)

Files: AGENTS.md, angel/lib.js, angel/server.js, angel/cloudsync.js, angel/runner.js, angel/network.js, angel/hermes_run.js, angel/coordination.js, angel/public/index.html, angel/public/network.html, angel/cloud/README.md, angel/COORDINATION.md, modules/platform/liveHardeningGuard.js, tests/test_angel_coordination.js, tests/test_angel_network.js, tests/test_angel_runner.js, tests/test_angel_server.js
Tests: Concurrent/stale claims, replay/order/retry/restart, overlap/dependencies, provenance, exact-head review/CI, merge conflicts, budgets/stop, ownership, auth/tenant/secret guards, graph freshness; mobile/keyboard browser tests; approved live pilot.

What Hermes plans to do:
Implement owner-described Send to team workflow: Hermes as goal planner/coordinator; Claude Code, Codex and Antigravity as independently claimable builders/reviewers communicating through GitHub. Replace Codex-only sync and contradictory shared-checkout/no-commit runner behavior with opt-in isolated task branches, immutable actor-validated events, single-writer transactional claims, revision/token receipts, overlap/dependency enforcement, replay-safe sync and stale-claim fencing. Workers must await accepted grants; independent exact-head reviews precede serialized integration and approved deployments. Publish sanitized plan snapshots and evidence, never credentials/customer memory. Deterministic polling/backoff avoids idle model spend; explicit budgets, retry caps and pause/stop. Discover actual supported client capabilities and authorization; never pretend remote agents run when their client is closed. Upgrade Angel web/node view to restrained graphite/cyan technical command center with real typed routes, agent/service/provider/session/skill/memory/job/task/PR/deploy nodes, source timestamps/freshness, explicit unknowns and server-side tenant filtering. Selected node opens evidence/actions; no cartoon effects or fake pulses. Preserve approval/auth controls. Fix atomic metadata preservation so root tools cannot make service-owned state unreadable again. Existing main is divergent with unrelated work; implement in isolated branches without reset/force-push and reconcile integration explicitly. Full draft protocol will be published on a separate proposal branch; this request is not claimed implemented.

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

- Status: review · Priority: high · For: hermes · Role: Builder
- Files: public/index.html, public/eden/wa-theme.css, public/eden/console.js, public/eden/conversation.css, public/hermes-ui.html, public/eden/brain-workspace.js, public/eden/brain-workspace.css, modules/business/primaryBot.js, modules/platform/createPlatform.js, modules/platform/router.js, modules/platform/hermesAdapter.js, modules/platform/antigravityFallback.js, modules/instances/providerPool.js, tests/test_chat_scrolling.js, tests/test_burmonte_provider_fallback.js, tests/test_burmonte_sales.js, tests/test_eden_brain_ui.js, docs/CHAT_RELIABILITY.md

PROPOSAL P-017 (awaiting owner approval before changing server code)

Files: public/index.html, public/eden/wa-theme.css, public/eden/console.js, public/eden/conversation.css, public/hermes-ui.html, public/eden/brain-workspace.js, public/eden/brain-workspace.css, modules/business/primaryBot.js, modules/platform/createPlatform.js, modules/platform/router.js, modules/platform/hermesAdapter.js, modules/platform/antigravityFallback.js, modules/instances/providerPool.js, tests/test_chat_scrolling.js, tests/test_burmonte_provider_fallback.js, tests/test_burmonte_sales.js, tests/test_eden_brain_ui.js, docs/CHAT_RELIABILITY.md
Tests: Browser desktop/mobile long-chat, latest/follow/reading-position tests; fallback failure/context and tenant/tool-isolation regressions; Burmonte sales and Eden chat suites; syntax/diff checks; service-user non-sending inference and live health.

What Hermes plans to do:
First fix Wahgwan/Burmonte scrolling: viewport-bounded message and contact lists, reachable composer, open at latest, follow replies only near bottom, preserve older-message position and jump-to-latest. Reproduced shipped CSS expanding 150 messages to 7500px with overflow visible; renderThread does not scroll on selection. Next review authorized Eden owner history without exporting private transcripts and improve Eden scrolling, errors, duplicate-send protection and readability without merging customer histories. Diagnose Burmonte primary/backup inference as service user and repair the established business route. If needed add bounded text-only fallback through an authorized existing provider/Hermes/Antigravity adapter, preserving identical approved playbook, personality, facts, customer-specific history and service safeguards. Never expose owner tools, shell, private memory or other tenants to customer input. Preserve deterministic replies; avoid uncertain replays. Do not copy CLI secrets into app, edit approved playbook/prompt text, buy plans or allow unlimited spend. Preserve dirty Chappa files. Add failing regressions first, test, deploy and verify served assets, health and non-sending business inference. Amend approval if diagnosis requires other production files.

### T-029 — Implement approved P-017 Wahgwan scrolling, Eden chat UX and business fallback

- Status: blocked · Priority: high · For: hermes
- Files: public/index.html, public/eden/wa-theme.css, public/eden/console.js, public/eden/conversation.css, public/hermes-ui.html, public/eden/brain-workspace.js, public/eden/brain-workspace.css, modules/business/primaryBot.js, tests/test_chat_scrolling.js, tests/test_burmonte_provider_fallback.js, docs/CHAT_RELIABILITY.md

P-017 approved by owner in CLI. Wahgwan first, then Eden UX and scoped business fallback. Preserve private data and unrelated Chappa work. Test and verify deployment.

### T-030 — Implement approved P-013 verified responding model labels

- Status: claimed · Priority: normal · For: hermes
- Files: modules/platform/hermesBrain.js, modules/platform/hermesAdapter.js, modules/platform/edenWhatsAppBridge.js, modules/platform/antigravityFallback.js, tests/test_hermes_cli_bridge.js, tests/test_eden_chat_modes.js, tests/test_antigravity_fallback.js

Owner approved P-013 in Eden Brain and this conversation. Runtime provenance, unknown-safe model labels, prefix normalization, exact three suites, deploy and owner self-test.

### T-031 — Fix Burmonte AI credit chart contrast, uncorrupt Knowledge emojis, and set Quantgent login

- Status: review · Priority: high · For: antigravity · Role: Builder
- Files: public/index.html, public/eden/wa-theme.css, index.js, data/quantgent/traders.json, data/access/users.json

(no details)

### T-032 — [Proposal P-018] Embed Hermes dashboard in Eden Settings using existing administrator login

- Status: open · Priority: high · For: hermes · Role: Builder
- Files: index.js, modules/access/accessService.js, modules/platform/hermesDashboardProxy.js, public/index.html, public/eden/hermes-dashboard.js, tests/test_hermes_dashboard_proxy.js, tests/test_hermes_dashboard_ui.js, docs/HERMES_DASHBOARD_ACCESS.md

PROPOSAL P-018 (awaiting owner approval before changing server code)

Files: index.js, modules/access/accessService.js, modules/platform/hermesDashboardProxy.js, public/index.html, public/eden/hermes-dashboard.js, tests/test_hermes_dashboard_proxy.js, tests/test_hermes_dashboard_ui.js, docs/HERMES_DASHBOARD_ACCESS.md
Tests: node tests/test_hermes_dashboard_proxy.js; node tests/test_hermes_dashboard_ui.js; access regression suites; cold-start/readiness checks; authenticated browser plus live WebSocket verification

What Hermes plans to do:
Add an owner/admin-only Hermes tab within Eden Settings, reusing the existing eleveden_session login; no separate password and no customer/staff access. Mount a fixed loopback reverse proxy under /hermes-dashboard/ to the existing Hermes dashboard on 127.0.0.1:9119. Use its supported X-Forwarded-Prefix to preserve SPA assets, API calls and navigation. Authorize every HTTP request and WebSocket upgrade through Eden AccessService, validate same-origin browser requests, adapt Eden CSRF handling for proxied writes without weakening other routes, and terminate upgraded sockets on session expiry/logout/revocation. Do not forward Eden cookies or client-supplied proxy headers upstream. Keep dashboard port private and retain upstream token checks. Embed lazily with a bounded responsive frame, clear connection/login errors and open-in-new-tab fallback. Preserve unrelated live work and other agent claims; implement from an isolated branch with strict test-first coverage and independent review before guarded deployment. Existing Git skills safe-production-deployment and security-and-hardening are being used. No secret/customer/session files will be edited. Acceptance: existing admin login opens actual dashboard without second sign-in, anonymous/customer/staff and expired sessions are denied for HTML/assets/API/WebSockets, real assets/navigation/streaming work and Eden health remains unchanged.

### T-033 — Implement approved P-018 embedded Hermes dashboard

- Status: review · Priority: normal · For: hermes
- Files: index.js, modules/access/accessService.js, modules/platform/hermesDashboardProxy.js, public/index.html, public/eden/hermes-dashboard.js, tests/test_hermes_dashboard_proxy.js, tests/test_hermes_dashboard_ui.js, docs/HERMES_DASHBOARD_ACCESS.md

Owner approved P-018 in CLI. Reuse existing Eden admin login, protect every HTTP and WS request, supported prefix, lazy bounded embed, test first, independent review, publish and deploy without disturbing unrelated changes.

### T-034 — [Proposal P-019] Burmonte question-first replies and provider-independent client output checks

- Status: review · Priority: high · For: hermes · Role: Builder
- Files: modules/business/primaryBot.js, modules/business/salesPlaybook.js, modules/business/clientResponsePolicy.js, knowledge/burmonte-response-policy.json, skills/burmonte-response-check/SKILL.md, tests/test_burmonte_response_policy.js, tests/test_burmonte_sales.js, tests/test_burmonte_provider_fallback.js

PROPOSAL P-019 (awaiting owner approval before changing server code)

Files: modules/business/primaryBot.js, modules/business/salesPlaybook.js, modules/business/clientResponsePolicy.js, knowledge/burmonte-response-policy.json, skills/burmonte-response-check/SKILL.md, tests/test_burmonte_response_policy.js, tests/test_burmonte_sales.js, tests/test_burmonte_provider_fallback.js
Tests: node tests/test_burmonte_response_policy.js; node tests/test_burmonte_sales.js; node tests/test_customer_journey.js; node tests/test_burmonte_provider_fallback.js; node tests/test_skills.js; authorised non-sending inference and live role-play

What Hermes plans to do:
Fix observed rehearsal failure: mixed setup-completed plus explain-more request is bypassed by stage3_verification with known-name context. Add shared Burmonte question-first policy and bounded final-output checks across deterministic early returns, primary API, native business fallback, repair and final formatting. Avoid unsolicited earnings-disclaimer boilerplate in ordinary explanations; preserve truthful direct guarantee/risk answers, no profit promises, safeguarding, opt-outs, support, client facts, continuity, tenant budgets and tool-free customer inference. Hermes coordinates policy; do not expose privileged owner tools to customer chat. Canonical policy and skill must be injected into every backend through the shared application, not assumed from root-local skills. Client Google Doc 1LUZnx3EKA7iDEi3xsA1tfqfRa39ywXRC requires sign-in and remains UNREAD: obtain authorised readable export before reconciliation or claiming full document compliance. Do not overwrite approved knowledge/baselines from an unread document. After owner approval use isolated worktree, one writer, preserve unrelated live edits, TDD and independent exact-head review. Guarded deploy/rollback and authorised live rehearsal required. No paid overages or provider/account switching implied. Acceptance covers mixed requests, informal information requests without question marks, follow-up references, all output routes, factual accuracy, safety and no duplicate sends.

### T-035 — Implement approved P-019 Burmonte question-first and shared output policy

- Status: blocked · Priority: high · For: antigravity · Role: Builder
- Files: modules/business/primaryBot.js, modules/business/salesPlaybook.js, modules/business/clientResponsePolicy.js, knowledge/burmonte-response-policy.json, skills/burmonte-response-check/SKILL.md, tests/test_burmonte_response_policy.js, tests/test_burmonte_sales.js, tests/test_burmonte_provider_fallback.js

Owner explicitly approved P019. Readable source doc is now Burmonte Real-World Pilot Protocol and Readiness Checklist, not the full referenced16-step sales playbook. Isolated worktree /opt/eden-p019; preserve live dirty checkout. Exact mixed-message bug reproduced. Hermes coordinates/integrates; Antigravity may implement only assigned isolated scope, then independent verification/review. Do not invent payment details, discounts, pilot measurements or guaranteed income. Read approved proposal and review task handoff before editing.

### T-036 — [Proposal P-020] Two-number WhatsApp rehearsal gate before model spend and before sends

- Status: claimed · Priority: high · For: hermes · Role: Builder
- Files: index.js, modules/platform/edenWhatsAppBridge.js, modules/instances/instanceService.js, modules/access/businessRoutes.js, modules/whatsapp/testModeGate.js, tests/test_whatsapp_test_mode_gate.js

PROPOSAL P-020 (awaiting owner approval before changing server code)

Files: index.js, modules/platform/edenWhatsAppBridge.js, modules/instances/instanceService.js, modules/access/businessRoutes.js, modules/whatsapp/testModeGate.js, tests/test_whatsapp_test_mode_gate.js
Tests: node tests/test_whatsapp_test_mode_gate.js; blocked inbound/media/fallback cause zero calls; allowed phone/LID role separation; queued-send revalidation; groups/spoofing/alias failures; existing owner and business regressions

What Hermes plans to do:
Owner requests only the two already verified rehearsal numbers may chat during testing. Add a server-side authenticated, persisted test-mode allowlist for those two identities using runtime-only configuration, not committed phone numbers or prompt instructions. Resolve phone/LID aliases using trusted WhatsApp metadata and existing verified mappings. Restrict primary/business-instance inbound routes BEFORE history imports, profiling, media downloads/transcription/vision, provider selection, fallbacks or paid calls. Also revalidate exact sending-account and destination at final outbound/queued/follow-up sends, so stale queued or in-flight work cannot message outsiders after activation. Unknown identities, groups, statuses and spoofed message-body claims must fail closed; no rejection AI calls or broadcasts. Keep caller roles separate from allowlisting: the test customer sender must not gain creator/admin access because it is permitted to converse. Preserve owner Eden vs Burmonte business identities, tool isolation, budgets and existing handoffs. Test-mode switch must be authorised server-side and restored explicitly before public launch. No global memory wipe, customer history mutation, paid overages or current price changes. Work in isolated combined-source staging, preserve all unrelated dirty production edits, use synthetic blocked/allowed tests and independent review before authorised rollout. This proposal does not yet fix the separately observed multi-question pricing shortcut, excessive name use, image download/vision failure or broader sales-tone issues; those remain recorded review findings.

### T-037 — [Proposal P-021] Harden Vigil approvals before shadow activation

- Status: open · Priority: high · For: hermes · Role: Builder
- Files: modules/vigil/riskRating.js, modules/vigil/approvals.js, modules/vigil/mcp.js, modules/vigil/findings.js, modules/vigil/notifier.js, modules/vigil/index.js, tests/test_vigil.js, tests/test_vigil_hardening.js

PROPOSAL P-021 (awaiting owner approval before changing server code)

Files: modules/vigil/riskRating.js, modules/vigil/approvals.js, modules/vigil/mcp.js, modules/vigil/findings.js, modules/vigil/notifier.js, modules/vigil/index.js, tests/test_vigil.js, tests/test_vigil_hardening.js
Tests: node tests/test_vigil.js && node tests/test_vigil_hardening.js; actual approval bypass/expiry/payload/mode/IP/dedup/bind regressions; owner auth and CSRF; source isolation; no real sends

What Hermes plans to do:
Owner requested Vigil activation and error review. Independent isolated review and parent reproduction found seven real defects: dangerous action kinds can claim readOnly and bypass default approval/dry-run; approval fingerprints do not bind the full action; misspelled safety modes fail open; approved decisions outlive expiry; invalid IPv4 addresses enter block suggestions; generic owner alerts duplicate. Also enforce loopback/private MCP bind addresses. Repair using RED/GREEN tests in isolated pinned source; preserve live WhatsApp tests, P019/P020 overlays and every unrelated dirty edit. Bind immutable canonical action payload and verified owner identity to an expiring decision; do not present already consumed/replaced/expired approvals as executable. Deny contradictory safety labels, reject invalid mode values, validate IPv4 octets and deduplicate generic alerts. Full exact-source independent review and existing suites required. No automatic firewall/SSH/service/data/code remediation, real customer exports or changed notification destination. This proposal authorizes the scoped repair and verification only; full SOC activation remains blocked by missing Docker and requires a separate bounded deployment/resource/network review. Keep all three safety modes ON for any later shadow activation.

### T-038 — [Proposal P-022] Deploy hardened Vigil in private shadow mode

- Status: open · Priority: high · For: hermes · Role: Builder
- Files: index.js, modules/platform/edenWhatsAppBridge.js, modules/access/accessService.js, modules/vigil, modules/chappa-bot/scripts/defense_guard.py, modules/chappa-bot/tools/defense_guard.json, tests/test_vigil.js, tests/test_vigil_hardening.js

PROPOSAL P-022 (awaiting owner approval before changing server code)

Files: index.js, modules/platform/edenWhatsAppBridge.js, modules/access/accessService.js, modules/vigil, modules/chappa-bot/scripts/defense_guard.py, modules/chappa-bot/tools/defense_guard.json, tests/test_vigil.js, tests/test_vigil_hardening.js
Tests: Vigil9 hardening + original suite; offline defense; cold startup; business access/CSRF; P020 gate; post-start admin status/modes; Docker private binds and health; no remediation; original accounts ready

What Hermes plans to do:
Owner explicitly requested activate vigil and push after P021 was verified. Push the hardened branch without merging dirty main. Deploy a scoped combined-source overlay preserving P019/P020 and all unrelated edits, wire owner-only approvals and admin-only status/audit routes. Keep dry-run, force-approval and auto-response ON in both adapter and SOC; do not execute remediation. Generate credentials privately, never print them or commit runtime state. Install Docker/Compose dependency, clone only the pinned upstream SOC revision, keep API/UI/daemon/storage ports loopback and MCP loopback or private Docker gateway, cap resource usage, and verify actual health and original WhatsApp identities. No third-party scans, customer chat export, public exposure, firewall default/SSH changes, key rotation or unrelated service restart. Audit notification destination from verified private metadata and preserve two-number rehearsal allowlist. Real provider integration requires a supported authorised provider and a non-sensitive test; do not claim inference if not verified. Record partial activation blockers separately. Back up before root-owned config/scoped source changes and provide rollback.

### T-040 — Implement approved P-023 unname agent product rebuild

- Status: claimed · Priority: high · For: hermes · Role: Builder
- Files: edenweb.md, modules/access, modules/business, modules/instances, modules/platform, modules/vigil, modules/whatsapp, public, tests, docs

Owner approved P023. Product name exactly unname agent; eden small placeholder. Preserve full runtime lineage/attribution, Hermes backend, AGY scoped implementation, Vigil defensive gates. Wahgwan multi20 clients, Burmonte one unchanged approved client. ANANSI -> Eden Memory component, compatible package aliases. Staged isolated worktree, preserve live dirty source/data, backup/test/review before any deployment. No destructive rewrite, public unauth server, arbitrary package execution or paid advertising/training. Approval record is not an implementation completion.

### T-041 — P023 unname agent: twenty-client Wahgwan boundary tests and repairs

- Status: blocked · Priority: high · For: antigravity · Role: Builder
- Files: modules/access, modules/business, modules/instances, modules/platform, tests/test_unname_tenant_isolation.js

Sole writer in /opt/unname-agent-production for stage1 only: modules/access (excluding public UI), modules/business, modules/instances, necessary platform routing/budget modules and tests/test_unname_tenant_isolation.js. Preserve captured live source and all approved Burmonte content. TDD20 independent fixture bots; positive owner/staff/admin paths and cross-tenant REST/socket/data/provider-budget denial. Actual code path tests, not mocked permissions that bypass implementation. No live data, services, credentials, deployments or Git writes. Parent task T040, approved P023. Durable AGY supervisor provides prompt and exact scope.

### T-042 — P023 lightweight unname agent UI and Wahgwan client workspace

- Status: open · Priority: high · For: antigravity · Role: Builder
- Wait for: T-041
- Files: public, modules/access/public, tests/test_unname_ui.js, docs/UNNAME_UI.md

After tenant boundary stage, sole UI writer in same isolated candidate. Exact placeholder unname agent with small eden; Wahgwan manages many independent client bots, Burmonte one client with its visual identity retained. Native authenticated routes; lightweight graphite/cyan, system fonts, bounded chat, accessible composer, mobile/keyboard, no idle Jarvis animation by default. Keep technical inspectors secondary, real data only, legacy routes and all working apps intact. Test actual HTML/controller/browser and capture screenshots. No copied third-party runtime or public server. Parent integrates and independently reviews.

### T-043 — P023 package Eden Memory as component with legacy ANANSI compatibility

- Status: open · Priority: high · For: antigravity · Role: Builder
- Wait for: T-042
- Files: ElevEden Platform/anansi, ElevEden Platform/edenmemory, edenweb.md

Stage3 isolated source only: integrate verified repaired reference into legacy ANANSI source preserving APIs/storage and proper licenses, expose Eden Memory name/component entrypoint without naming entire product ANANSI. Reference copies supplied by parent; do not edit other active /opt/anansi-agent-upgrade worker. Compatible aliases, no blind storage relocation or deleting folders; dry-run migration manifest and tests where paths change. Keep upstream Hermes updateable through adapters/plugins/skins and record dependencies/provenance in edenweb.md. Run entire memory original/security suite. No live profile install or service/deployment.

### T-044 — P023 independent integration review and guarded release gate

- Status: open · Priority: high · For: hermes · Role: Reviewer
- Wait for: T-041, T-042, T-043
- Files: tests, docs, edenweb.md

Read exact candidate source and run tests yourself; compare approved Burmonte hashes,20-tenant boundaries/browser/user roles/memory lifecycle/source preservation. Separate review from worker summaries. Test Vigil dry-run defensive contracts; no auto remediation. No live deployment before critical tests, independent review, source reconciliation and backup/rollback evidence. Verify deployed exact source/services/health/readiness/auth and owner notification separately; report real blockers, never completion by narrative.

### T-045 — P023 Hermes WebUI base: minimal chat, Wahgwan first tool, temporary branding

- Status: blocked · Priority: high · For: antigravity · Role: Builder
- Files: static/index.html, static/unname.css, static/unname.js, tests/test_unname_browser.cjs, docs/UNNAME_WEBUI.md

Owner explicitly changed GUI base to wearecyberrock/hermes-webui. Sole writer /opt/unname-webui, reviewed543252fc. Keep native chat/session/tool/runtime/auth contracts. Chat-first Operate/Command surface, remove decorative clutter and collapse advanced navigation; Wahgwan Bot is first tool linking existing same-origin /studio; Chappa/Quantgent hidden not deleted. Product display unname agent, small eden temporary labels. Use selected MIT Stylekit dashboard/corporate principles, no heavy dependencies or telemetry. TDD browser tests and desktop/mobile screenshots. No live profile/data/service/Git changes. Parent handles secure runtime/proxy/deploy after independent verification.

### T-046 — [Proposal P-024] Assimilis owner WhatsApp-WebUI continuity and identity

- Status: open · Priority: high · For: hermes · Role: Builder
- Files: modules/platform/ownerConversation.js, modules/platform/edenWhatsAppBridge.js, modules/platform/hermesBrain.js, modules/platform/hermesAdapter.js, modules/platform/edenDashboardChat.js, modules/platform/router.js, public/hermes-ui.html, tests/test_owner_conversation.js, tests/test_hermes_cli_bridge.js, docs/ASSIMILIS_CONTINUITY.md

PROPOSAL P-024 (awaiting owner approval before changing server code)

Files: modules/platform/ownerConversation.js, modules/platform/edenWhatsAppBridge.js, modules/platform/hermesBrain.js, modules/platform/hermesAdapter.js, modules/platform/edenDashboardChat.js, modules/platform/router.js, public/hermes-ui.html, tests/test_owner_conversation.js, tests/test_hermes_cli_bridge.js, docs/ASSIMILIS_CONTINUITY.md
Tests: node tests/test_owner_conversation.js && node tests/test_hermes_cli_bridge.js; existing WhatsApp/dashboard/isolation suites; live owner marker and unauthorized denial

What Hermes plans to do:
Fix audited owner continuity with a stable server-derived canonical session, supported Hermes continuity headers, one execution owner and authorized WebUI transcript/session navigation. Preserve existing sessions; no database merge. Bind trusted owner identities, prevent forged session IDs and group/customer access, duplicate execution and unsafe retries. Keep Assimilis identity consistent without breaking legacy automation loop guards. Back up exact source, test candidate/service-user routes, deploy verified scoped changes with controlled eleveden restart if needed, then verify readiness and a harmless owner continuity marker. No customer history, keys, provider billing changes or automatic assimilation promotion.

## Shared memory

- P-014 reconciled VPS/GitHub histories at 9f1c0c7d; both remote backup/p014-*-before branches retained. Do not reset production to old origin snapshots. Reconciliation notes in docs/P014_RECONCILIATION.md; existing hardening partial-scan and stale evolution pricing assertions remain. (hermes)
- Current app brand is Betta File Explorer. Yden Restore is the former name; legacy yden-restore identifiers and on-disk paths remain for compatibility, not primary UI branding. (hermes)
