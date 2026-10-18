# Angel task board

_Snapshot 2026-10-18T01:22:57.392Z. The live board is angel/board.json (local)._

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
| T-012 | review | high | hermes | [Proposal P-008] Repair Eden Brain chat errors and modernize the Eden workspace |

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

### T-012 — [Proposal P-008] Repair Eden Brain chat errors and modernize the Eden workspace

- Status: review · Priority: high · For: hermes · Role: Builder
- Files: public/hermes-ui.html, public/eden/brain-workspace.css, public/eden/brain-workspace.js, public/eden/shell.js, public/eden/workspace.js, modules/access/public/hub.html, angel/public/index.html, angel/public/network.html, index.js, modules/platform/edenDashboardChat.js, modules/platform/hermesBrain.js, tests/test_eden_brain_ui.js, tests/test_eden_dashboard_clearance.js, tests/test_hermes_cli_bridge.js

PROPOSAL P-008 (awaiting owner approval before changing server code)

Files: public/hermes-ui.html, public/eden/brain-workspace.css, public/eden/brain-workspace.js, public/eden/shell.js, public/eden/workspace.js, modules/access/public/hub.html, angel/public/index.html, angel/public/network.html, index.js, modules/platform/edenDashboardChat.js, modules/platform/hermesBrain.js, tests/test_eden_brain_ui.js, tests/test_eden_dashboard_clearance.js, tests/test_hermes_cli_bridge.js
Tests: node tests/test_eden_brain_ui.js && node tests/test_eden_dashboard_clearance.js && node tests/test_hermes_cli_bridge.js && node tests/test_platform_startup.js; authenticated browser chat, responsive screenshots and service health

What Hermes plans to do:
Reproduce authenticated HTML-as-JSON chat failure and trace auth/proxy/runtime before fixing; anonymous direct/public POST currently return JSON 401, so root cause is not yet established. Add failing regression then correct actual verified transport/runtime problem; handle HTTP, content-type, redirects and timeouts clearly. Rename visible workspace to Eden Brain, retain Hermes engine attribution. Modern original Claude Code-inspired dark chat-first layout with compact navigation dropdown, accessible collapsible host/tools/proposals inspectors and existing Eden Jarvis face with truthful idle/running/error states and reduced motion. Keep explicit controls, admin authorization, tenant isolation and escaping. No commands or inference on page load; no fake streaming, tools or session sharing. Web and CLI chats remain separate unless P-007 full session workspace is separately approved and implemented. Verify real service-account reply, authenticated browser chat, mobile/desktop and keyboard behavior before deployment. Commit approved files only; restart and health-check with rollback on failure. Nginx changes need additional approval if found necessary. This focused repair/UI proposal does not approve pending P-007.
