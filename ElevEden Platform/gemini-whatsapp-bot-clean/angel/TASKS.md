# Angel task board

_Snapshot 2026-10-18T02:34:09.515Z. The live board is angel/board.json (local)._

## Agents

| Agent | Role | Device | Working on |
| --- | --- | --- | --- |
| Claude Code | Builder & reviewer | this computer | - |
| Antigravity | Builder | this computer | - |
| Codex (GPT Pro) | Builder & researcher | cloud | - |
| hermes | Agent | unknown | T-006 |

## Tasks

| ID | Status | Priority | Owner | Title |
| --- | --- | --- | --- | --- |
| T-001 | done | high | hermes | [Proposal P-001] Fix Permission Denied Errors |
| T-002 | open | high | codex | Goal: fix hermes |
| T-003 | done | high | hermes | [Proposal P-002] Repair real Hermes connection for existing WhatsApp |
| T-004 | blocked | normal | hermes | Apply approved P-002 WhatsApp Hermes repair |
| T-005 | done | high | hermes | [Proposal P-003] Chat-scoped cmdtalk/cmdshut and clear Eden identity/UI |
| T-006 | claimed | normal | hermes | Implement approved P-003 Eden chat modes and persona/UI |
| T-007 | done | high | hermes | [Proposal P-004] Integrate clearance-aware Eden dashboard and protect manager controls |
| T-008 | claimed | normal | hermes | Apply approved P-004 dashboard clearance and monitoring integration |
| T-009 | done | high | hermes | [Proposal P-005] Make monitoring and co-audit coverage honest and tool-free |
| T-010 | done | high | hermes | [Proposal P-006] Repair audited Chappa isolation and read-only diagnostics |
| T-011 | review | high | hermes | [Proposal P-007] Eden Brain proper Hermes agent workspace with resumable sessions and live output |
| T-012 | done | high | hermes | [Proposal P-008] Repair Eden Brain chat errors and modernize the Eden workspace |
| T-013 | review | high | hermes | Implement owner-approved P-008 Eden Brain repair and UI |
| T-014 | claimed | high | hermes | Audit Burmonte customer-service funnel and launch readiness |
| T-015 | open | high | hermes | [Proposal P-009] Platform release hardening: Burmonte service funnel, safe providers and cross-app verification |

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

- Status: claimed · Priority: normal · For: hermes
- Files: modules/platform/edenWhatsAppBridge.js, modules/platform/hermesBrain.js, hermes/SOUL.md, public/hermes-ui.html, tests/test_hermes_cli_bridge.js, tests/test_eden_chat_modes.js

Owner approved P-003 in CLI. Implement exact per-chat cmdtalk/cmdshut with owner authentication, conversational-only isolated participant runtime, natural Eden persona, UI refresh and regression tests. Verify live service without unsolicited contact messages.

### T-008 — Apply approved P-004 dashboard clearance and monitoring integration

- Status: claimed · Priority: normal · For: hermes
- Files: index.js, modules/access/accessService.js, modules/platform/edenDashboardChat.js, modules/platform/hermesController.js, public/eden/console.js, tests/test_eden_dashboard_clearance.js

Owner explicitly approved all P-004 work in CLI. Enforce real authenticated role on Eden routes, safe navigation chat and explicit separately authorized operational controls; verify scheduler without inventing health. Preserve customer assets and live trading safeguards.

### T-011 — [Proposal P-007] Eden Brain proper Hermes agent workspace with resumable sessions and live output

- Status: review · Priority: high · For: hermes · Role: Builder
- Files: public/hermes-ui.html, public/eden/brain-workspace.js, public/eden/brain-workspace.css, modules/platform/edenAgentWorkspace.js, index.js, tests/test_eden_agent_workspace.js, tests/test_eden_brain_ui.js

PROPOSAL P-007 (awaiting owner approval before changing server code)

Files: public/hermes-ui.html, public/eden/brain-workspace.js, public/eden/brain-workspace.css, modules/platform/edenAgentWorkspace.js, index.js, tests/test_eden_agent_workspace.js, tests/test_eden_brain_ui.js
Tests: node tests/test_eden_agent_workspace.js && node tests/test_eden_brain_ui.js && node tests/test_eden_dashboard_clearance.js && node tests/test_hermes_cli_bridge.js && node tests/test_platform_startup.js

What Hermes plans to do:
Build an original command-first agent GUI with session sidebar, new/resume controls, saved history, streaming replies and structured tool activity, run status, stop/cancel, reconnect/replay and explicit permission/proposal controls. Use the real Hermes supported session/event protocol, not a simulated agent or shell-output parser. Preserve admin access, customer-channel isolation and approval-before-server-code-edit policy. Keep conversational navigation separate from explicit privileged Agent mode. Display actual provider/model and honest runtime errors. Start or resume a Hermes session from Eden Brain; only label it this CLI conversation when its exact stored session is selected with concurrent-writer protection. Keep credentials server-side and terminal/files/scans in secondary inspectors. No inference, shell execution, broadcasts or timer resets on page load. Test session isolation, persistence, streaming, cancellation, approvals, concurrency and unauthorized denial; check escaping, responsive layout and keyboard access in browser. Verify real non-mutating service-account inference and authenticated GUI output before deployment; rollback on failed service health. Investigate the isolated-runtime error only as needed; seek separate approval if more runtime files need edits.

### T-013 — Implement owner-approved P-008 Eden Brain repair and UI

- Status: review · Priority: high · For: hermes
- Files: public/hermes-ui.html, public/eden/brain-workspace.js, public/eden/brain-workspace.css, modules/platform/hermesBrain.js, modules/platform/edenDashboardChat.js

Owner explicitly approved P-008 in this CLI. Implement personally, test real service-account chat, browser UI and terminal-independent service lifecycle; see P-008 for approved file list.

### T-014 — Audit Burmonte customer-service funnel and launch readiness

- Status: claimed · Priority: high · For: hermes

Owner requested Burmonte audit, improved customer-service tone preserving stages, safe provider setup and test evidence. Read-only audit first with two scoped audit subagents; publish precise proposal and await explicit owner Yes before changing server code or client business documents. No customer broadcasts, private histories or credential copying.

### T-015 — [Proposal P-009] Platform release hardening: Burmonte service funnel, safe providers and cross-app verification

- Status: open · Priority: high · For: hermes · Role: Builder
- Files: index.js, customerService.js, modules/business/primaryBot.js, modules/business/salesPlaybook.js, modules/business/customerJourney.js, modules/broadcast/checkupService.js, modules/platform/hermesBrain.js, modules/platform/edenDashboardChat.js, modules/chappa-bot/nose/fusion.js, modules/chappa-bot/public/nose.js, knowledge/playbook.md, knowledge/business.md, prompts/system_prompt.txt, tests/test_burmonte_sales.js, tests/test_customer_service_and_learning.js, tests/test_customer_journey.js, tests/test_hermes_brain.js, tests/test_hermes_cli_bridge.js, tests/test_gods_eye_fusion.js, docs/PRODUCT_READINESS.md

PROPOSAL P-009 (awaiting owner approval before changing server code)

Files: index.js, customerService.js, modules/business/primaryBot.js, modules/business/salesPlaybook.js, modules/business/customerJourney.js, modules/broadcast/checkupService.js, modules/platform/hermesBrain.js, modules/platform/edenDashboardChat.js, modules/chappa-bot/nose/fusion.js, modules/chappa-bot/public/nose.js, knowledge/playbook.md, knowledge/business.md, prompts/system_prompt.txt, tests/test_burmonte_sales.js, tests/test_customer_service_and_learning.js, tests/test_customer_journey.js, tests/test_hermes_brain.js, tests/test_hermes_cli_bridge.js, tests/test_gods_eye_fusion.js, docs/PRODUCT_READINESS.md
Tests: Failing regressions first; Burmonte sales/service/journey; Chappa/RedEye/viewer and Quantgent suites; full npm test with correct Chrome; real model, authorized messaging and server-restart checks

What Hermes plans to do:
Owner requested full-platform improvements and production readiness. Audits found actual PrimaryBusinessBot emits a signup link for stop, no thanks, refund, withdrawal help and a declared age15 with zero inference; essential-expense factual gate already works. Add failing regressions then give opt-out, support/handoff and underage protection priority over scripted enrollment. Preserve the staged inbound funnel and source-of-truth current business facts, one question, natural customer-service tone, staff continuity, no fabricated testimonials or earnings, no pressure on essentials and no repeat chasing. Reconcile contradictory price examples only using approved current business catalog or explicit owner confirmation; do not invent new prices/bank details. Test outbound follow-up suppression and actual production queue integration. Review provider bindings and secure service persistence without placing keys in Git, board, logs or prompts. The API key posted in chat is exposed: replacement through protected configuration is required for live validation; never copy root Hermes credentials or silently substitute customer models. Reproduce and repair stale Hermes configuration regression against intended behavior; investigate real God Eye camera partial application in disposable authenticated browser fixture and correct source/protocol integration, never fake rendering or replace original 3D viewer. Run Red Eye, Chappa auth/PTY, Quantgent risk/research/workstation and full regression, then actual configured model and authorized inbound/outbound delivery checks. Existing services already start independently of terminal. Do not change trading rules, enable live orders, perform unapproved external scans, broadcast to customers or remove security gates. Full tool-enabled saved-session Eden Brain is existing P-007 and requires explicit approval alongside this proposal, not a fake chat-only substitute. Deploy scoped reviewed fixes with rollback and exact remote commit readback only; report unresolved real-world provider/feed/hardware limitations honestly, not as success.
