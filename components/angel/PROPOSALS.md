# Eden / Hermes Code Change Proposals

_Before Hermes changes any code on the server, its plan is written here and in the Agent Evolution / Angel Proposals dashboard so the owner can read it and say Yes (Approve) or No (Reject)._

| ID | Status | By | Title | Files | Task |
| --- | --- | --- | --- | --- | --- |
| P-024 | approved | hermes | Assimilis owner WhatsApp-WebUI continuity and identity | `modules/platform/ownerConversation.js`, `modules/platform/edenWhatsAppBridge.js`, `modules/platform/hermesBrain.js`, `modules/platform/hermesAdapter.js`, `modules/platform/edenDashboardChat.js`, `modules/platform/router.js`, `public/hermes-ui.html`, `tests/test_owner_conversation.js`, `tests/test_hermes_cli_bridge.js`, `docs/ASSIMILIS_CONTINUITY.md` | - |
| P-023 | approved | hermes | Unname agent product rebuild: Eden Memory and multi-client Wahgwan | `edenweb.md`, `modules/access`, `modules/business`, `modules/instances`, `modules/platform`, `modules/vigil`, `modules/whatsapp`, `public`, `tests`, `docs`, `skills`, `hermes/skills`, `.agents/skills` | T-039 |
| P-022 | approved | hermes | Deploy hardened Vigil in private shadow mode | `index.js`, `modules/platform/edenWhatsAppBridge.js`, `modules/access/accessService.js`, `modules/vigil`, `modules/chappa-bot/scripts/defense_guard.py`, `modules/chappa-bot/tools/defense_guard.json`, `tests/test_vigil.js`, `tests/test_vigil_hardening.js` | - |
| P-021 | approved | hermes | Harden Vigil approvals before shadow activation | `modules/vigil/riskRating.js`, `modules/vigil/approvals.js`, `modules/vigil/mcp.js`, `modules/vigil/findings.js`, `modules/vigil/notifier.js`, `modules/vigil/index.js`, `tests/test_vigil.js`, `tests/test_vigil_hardening.js` | - |
| P-020 | approved | hermes | Two-number WhatsApp rehearsal gate before model spend and before sends | `index.js`, `modules/platform/edenWhatsAppBridge.js`, `modules/instances/instanceService.js`, `modules/access/businessRoutes.js`, `modules/whatsapp/testModeGate.js`, `tests/test_whatsapp_test_mode_gate.js` | - |
| P-019 | approved | hermes | Burmonte question-first replies and provider-independent client output checks | `modules/business/primaryBot.js`, `modules/business/salesPlaybook.js`, `modules/business/clientResponsePolicy.js`, `knowledge/burmonte-response-policy.json`, `skills/burmonte-response-check/SKILL.md`, `tests/test_burmonte_response_policy.js`, `tests/test_burmonte_sales.js`, `tests/test_burmonte_provider_fallback.js` | - |
| P-018 | approved | hermes | Embed Hermes dashboard in Eden Settings using existing administrator login | `index.js`, `modules/access/accessService.js`, `modules/platform/hermesDashboardProxy.js`, `public/index.html`, `public/eden/hermes-dashboard.js`, `tests/test_hermes_dashboard_proxy.js`, `tests/test_hermes_dashboard_ui.js`, `docs/HERMES_DASHBOARD_ACCESS.md` | - |
| P-017 | approved | hermes | Fix Wahgwan scrolling first, Eden chat UX and scoped Burmonte fallback | `public/index.html`, `public/eden/wa-theme.css`, `public/eden/console.js`, `public/eden/conversation.css`, `public/hermes-ui.html`, `public/eden/brain-workspace.js`, `public/eden/brain-workspace.css`, `modules/business/primaryBot.js`, `modules/platform/createPlatform.js`, `modules/platform/router.js`, `modules/platform/hermesAdapter.js`, `modules/platform/antigravityFallback.js`, `modules/instances/providerPool.js`, `tests/test_chat_scrolling.js`, `tests/test_burmonte_provider_fallback.js`, `tests/test_burmonte_sales.js`, `tests/test_eden_brain_ui.js`, `docs/CHAT_RELIABILITY.md` | - |
| P-016 | approved | hermes | Repair WhatsApp approval context and truthful request errors; accept Eden yes | `modules/platform/edenWhatsAppBridge.js`, `modules/platform/hermesBrain.js`, `modules/platform/hermesProposals.js`, `tests/test_hermes_cli_bridge.js`, `tests/test_eden_chat_modes.js`, `tests/test_hermes_hardening.js` | - |
| P-015 | approved | hermes | Use Betta File Explorer as the current app title | `modules/apps/registry.js`, `modules/apps/public/apps.html`, `tests/test_eden_apps.js`, `tests/run_all_tests.js` | T-023 |
| P-014 | approved | hermes | Reconcile VPS and GitHub without discarding either history | `index.js`, `customerService.js`, `modules/platform/hermesBrain.js`, `modules/platform/hermesAdapter.js`, `modules/platform/edenWhatsAppBridge.js`, `modules/platform/hermesScheduler.js`, `modules/platform/productionReadiness.js`, `scripts/setup_production_systemd.sh`, `scripts/deploy_cloud.sh`, `tests`, `docs`, `.gitignore`, `angel/PROPOSALS.md`, `angel/TASKS.md` | T-021 |
| P-013 | failed | hermes | Show verified responding model on Eden WhatsApp replies | `modules/platform/hermesBrain.js`, `modules/platform/hermesAdapter.js`, `modules/platform/edenWhatsAppBridge.js`, `modules/platform/antigravityFallback.js`, `tests/test_hermes_cli_bridge.js`, `tests/test_eden_chat_modes.js`, `tests/test_antigravity_fallback.js` | T-020 |
| P-012 | approved | hermes | Owner-only Antigravity fallback for Eden when Hermes inference is unavailable | `modules/platform/antigravityFallback.js`, `modules/platform/hermesBrain.js`, `modules/platform/hermesAdapter.js`, `modules/platform/edenDashboardChat.js`, `modules/platform/edenWhatsAppBridge.js`, `tests/test_antigravity_fallback.js`, `tests/test_hermes_cli_bridge.js`, `tests/test_eden_dashboard_clearance.js`, `docs/ANTIGRAVITY_FALLBACK.md` | - |
| P-011 | failed | hermes | Angel Git-coordinated agent team and evidence-backed command network | `AGENTS.md`, `angel/lib.js`, `angel/server.js`, `angel/cloudsync.js`, `angel/runner.js`, `angel/network.js`, `angel/hermes_run.js`, `angel/coordination.js`, `angel/public/index.html`, `angel/public/network.html`, `angel/cloud/README.md`, `angel/COORDINATION.md`, `modules/platform/liveHardeningGuard.js`, `tests/test_angel_coordination.js`, `tests/test_angel_network.js`, `tests/test_angel_runner.js`, `tests/test_angel_server.js` | - |
| P-010 | pending | hermes | Link owner CLI and WhatsApp through controlled shared memory | `modules/platform/hermesBrain.js`, `modules/platform/edenWhatsAppBridge.js`, `modules/platform/ownerContinuity.js`, `tests/test_owner_continuity.js` | T-016 |
| P-009 | approved | hermes | Platform release hardening: Burmonte service funnel, safe providers and cross-app verification | `index.js`, `customerService.js`, `modules/business/primaryBot.js`, `modules/business/salesPlaybook.js`, `modules/business/customerJourney.js`, `modules/broadcast/checkupService.js`, `modules/platform/hermesBrain.js`, `modules/platform/edenDashboardChat.js`, `modules/chappa-bot/nose/fusion.js`, `modules/chappa-bot/public/nose.js`, `knowledge/playbook.md`, `knowledge/business.md`, `prompts/system_prompt.txt`, `tests/test_burmonte_sales.js`, `tests/test_customer_service_and_learning.js`, `tests/test_customer_journey.js`, `tests/test_hermes_brain.js`, `tests/test_hermes_cli_bridge.js`, `tests/test_gods_eye_fusion.js`, `docs/PRODUCT_READINESS.md` | - |
| P-008 | approved | hermes | Repair Eden Brain chat errors and modernize the Eden workspace | `public/hermes-ui.html`, `public/eden/brain-workspace.css`, `public/eden/brain-workspace.js`, `public/eden/shell.js`, `public/eden/workspace.js`, `modules/access/public/hub.html`, `angel/public/index.html`, `angel/public/network.html`, `index.js`, `modules/platform/edenDashboardChat.js`, `modules/platform/hermesBrain.js`, `tests/test_eden_brain_ui.js`, `tests/test_eden_dashboard_clearance.js`, `tests/test_hermes_cli_bridge.js` | T-012 |
| P-007 | approved | hermes | Eden Brain proper Hermes agent workspace with resumable sessions and live output | `public/hermes-ui.html`, `public/eden/brain-workspace.js`, `public/eden/brain-workspace.css`, `modules/platform/edenAgentWorkspace.js`, `index.js`, `tests/test_eden_agent_workspace.js`, `tests/test_eden_brain_ui.js` | T-011 |
| P-006 | approved | hermes | Repair audited Chappa isolation and read-only diagnostics | `modules/chappa-bot/pty_manager.js`, `modules/chappa-bot/runner.js`, `index.js`, `tests/test_chappa_manager_boundaries.js` | T-010 |
| P-005 | approved | hermes | Make monitoring and co-audit coverage honest and tool-free | `modules/chappa-bot/scripts/defense_guard.py`, `modules/platform/hermesCoAudit.js`, `tests/test_hermes_coaudit.js`, `tests/test_super_osint_and_defense.js` | T-009 |
| P-004 | approved | hermes | Integrate clearance-aware Eden dashboard and protect manager controls | `index.js`, `modules/access/accessService.js`, `modules/platform/edenDashboardChat.js`, `modules/platform/hermesBrain.js`, `modules/platform/hermesController.js`, `public/eden/console.js`, `tests/test_eden_dashboard_clearance.js` | T-007 |
| P-003 | approved | hermes | Chat-scoped cmdtalk/cmdshut and clear Eden identity/UI | `modules/platform/edenWhatsAppBridge.js`, `modules/platform/hermesBrain.js`, `hermes/SOUL.md`, `public/hermes-ui.html`, `tests/test_hermes_cli_bridge.js`, `tests/test_eden_chat_modes.js` | T-005 |
| P-002 | approved | hermes | Repair real Hermes connection for existing WhatsApp | `modules/platform/hermesBrain.js`, `modules/platform/edenWhatsAppBridge.js`, `tests/test_hermes_cli_bridge.js`, `scripts/setup_hermes.sh` | T-003 |
| P-001 | approved | hermes | Fix Permission Denied Errors | `index.js` | T-001 |

## P-024 — Assimilis owner WhatsApp-WebUI continuity and identity

- **Status:** `approved` (by owner via explicit CLI confirmation at 2026-10-23T20:31:29.077Z)
- **Proposed by:** `hermes` at 2026-10-23T20:28:16.821Z
- **Angel task:** none
- **Files to change:** `modules/platform/ownerConversation.js`, `modules/platform/edenWhatsAppBridge.js`, `modules/platform/hermesBrain.js`, `modules/platform/hermesAdapter.js`, `modules/platform/edenDashboardChat.js`, `modules/platform/router.js`, `public/hermes-ui.html`, `tests/test_owner_conversation.js`, `tests/test_hermes_cli_bridge.js`, `docs/ASSIMILIS_CONTINUITY.md`
- **Tests to run:** `node tests/test_owner_conversation.js && node tests/test_hermes_cli_bridge.js; existing WhatsApp/dashboard/isolation suites; live owner marker and unauthorized denial`

### What Hermes plans to do

Fix audited owner continuity with a stable server-derived canonical session, supported Hermes continuity headers, one execution owner and authorized WebUI transcript/session navigation. Preserve existing sessions; no database merge. Bind trusted owner identities, prevent forged session IDs and group/customer access, duplicate execution and unsafe retries. Keep Assimilis identity consistent without breaking legacy automation loop guards. Back up exact source, test candidate/service-user routes, deploy verified scoped changes with controlled eleveden restart if needed, then verify readiness and a harmless owner continuity marker. No customer history, keys, provider billing changes or automatic assimilation promotion.

### Owner note

Owner selected Approve P-024: implement, test and deploy in the interactive approval form, including controlled restart.

## P-023 — Unname agent product rebuild: Eden Memory and multi-client Wahgwan

- **Status:** `approved` (by owner-cli-explicit-approval at 2026-10-23T05:09:04.650Z)
- **Proposed by:** `hermes` at 2026-10-23T05:08:55.157Z
- **Angel task:** T-039
- **Files to change:** `edenweb.md`, `modules/access`, `modules/business`, `modules/instances`, `modules/platform`, `modules/vigil`, `modules/whatsapp`, `public`, `tests`, `docs`, `skills`, `hermes/skills`, `.agents/skills`
- **Tests to run:** `TDD;20-tenant REST/WebSocket/data/provider/budget isolation;service-user startup;Burmonte baseline hashes;mobile/keyboard bounded chat;memory identity/archive/approval tests;AGY review;deploy/rollback and notification readback`

### What Hermes plans to do

Owner explicitly granted full staged rebuild approval in this CLI and corrected placeholder name to unname agent. Build original product using Hermes execution core, scoped AGY workers and Vigil defensive review. ANANSI becomes Eden Memory component with compatible aliases, not the product name. Product blueprint edenweb.md. Prioritize Wahgwan managing 20 isolated customer bots; preserve Burmonte as one client, including approved playbook/personality/facts/history. Use isolated source snapshots, one writer per scope, review exact revisions, test before backed-up rollout. Preserve all unrelated work and customer/credential/session stores. No live ad spending, training charges, unrestricted downloads, customer owner-tools or broad security changes. Adjacent memory-component migration is tracked separately in the product blueprint.

### Owner note

Owner explicitly authorized full rebuild and scoped AGY/Vigil assistance in the immediately preceding CLI messages, then corrected the product placeholder to unname agent. This records that direct approval; it is not an independent reviewer approval or a fabricated dashboard click. Stage implementation and review before deployment.

## P-022 — Deploy hardened Vigil in private shadow mode

- **Status:** `approved` (by owner via CLI at 2026-10-22T00:41:13.013Z)
- **Proposed by:** `hermes` at 2026-10-22T00:41:12.945Z
- **Angel task:** none
- **Files to change:** `index.js`, `modules/platform/edenWhatsAppBridge.js`, `modules/access/accessService.js`, `modules/vigil`, `modules/chappa-bot/scripts/defense_guard.py`, `modules/chappa-bot/tools/defense_guard.json`, `tests/test_vigil.js`, `tests/test_vigil_hardening.js`
- **Tests to run:** `Vigil9 hardening + original suite; offline defense; cold startup; business access/CSRF; P020 gate; post-start admin status/modes; Docker private binds and health; no remediation; original accounts ready`

### What Hermes plans to do

Owner explicitly requested activate vigil and push after P021 was verified. Push the hardened branch without merging dirty main. Deploy a scoped combined-source overlay preserving P019/P020 and all unrelated edits, wire owner-only approvals and admin-only status/audit routes. Keep dry-run, force-approval and auto-response ON in both adapter and SOC; do not execute remediation. Generate credentials privately, never print them or commit runtime state. Install Docker/Compose dependency, clone only the pinned upstream SOC revision, keep API/UI/daemon/storage ports loopback and MCP loopback or private Docker gateway, cap resource usage, and verify actual health and original WhatsApp identities. No third-party scans, customer chat export, public exposure, firewall default/SSH changes, key rotation or unrelated service restart. Audit notification destination from verified private metadata and preserve two-number rehearsal allowlist. Real provider integration requires a supported authorised provider and a non-sensitive test; do not claim inference if not verified. Record partial activation blockers separately. Back up before root-owned config/scoped source changes and provide rollback.

### Owner note

Explicit owner request: activate vigil and push. Authorised safe shadow deployment only; all safety modes remain on.

## P-021 — Harden Vigil approvals before shadow activation

- **Status:** `approved` (by owner via CLI at 2026-10-21T21:40:40.114Z)
- **Proposed by:** `hermes` at 2026-10-21T20:17:19.483Z
- **Angel task:** none
- **Files to change:** `modules/vigil/riskRating.js`, `modules/vigil/approvals.js`, `modules/vigil/mcp.js`, `modules/vigil/findings.js`, `modules/vigil/notifier.js`, `modules/vigil/index.js`, `tests/test_vigil.js`, `tests/test_vigil_hardening.js`
- **Tests to run:** `node tests/test_vigil.js && node tests/test_vigil_hardening.js; actual approval bypass/expiry/payload/mode/IP/dedup/bind regressions; owner auth and CSRF; source isolation; no real sends`

### What Hermes plans to do

Owner requested Vigil activation and error review. Independent isolated review and parent reproduction found seven real defects: dangerous action kinds can claim readOnly and bypass default approval/dry-run; approval fingerprints do not bind the full action; misspelled safety modes fail open; approved decisions outlive expiry; invalid IPv4 addresses enter block suggestions; generic owner alerts duplicate. Also enforce loopback/private MCP bind addresses. Repair using RED/GREEN tests in isolated pinned source; preserve live WhatsApp tests, P019/P020 overlays and every unrelated dirty edit. Bind immutable canonical action payload and verified owner identity to an expiring decision; do not present already consumed/replaced/expired approvals as executable. Deny contradictory safety labels, reject invalid mode values, validate IPv4 octets and deduplicate generic alerts. Full exact-source independent review and existing suites required. No automatic firewall/SSH/service/data/code remediation, real customer exports or changed notification destination. This proposal authorizes the scoped repair and verification only; full SOC activation remains blocked by missing Docker and requires a separate bounded deployment/resource/network review. Keep all three safety modes ON for any later shadow activation.

### Owner note

Owner replied aprove to P021 scoped Vigil security repairs and verification. Not approval for full SOC deployment or disabling safety modes.

## P-020 — Two-number WhatsApp rehearsal gate before model spend and before sends

- **Status:** `approved` (by owner via CLI at 2026-10-21T15:38:23.285Z)
- **Proposed by:** `hermes` at 2026-10-21T15:35:18.491Z
- **Angel task:** none
- **Files to change:** `index.js`, `modules/platform/edenWhatsAppBridge.js`, `modules/instances/instanceService.js`, `modules/access/businessRoutes.js`, `modules/whatsapp/testModeGate.js`, `tests/test_whatsapp_test_mode_gate.js`
- **Tests to run:** `node tests/test_whatsapp_test_mode_gate.js; blocked inbound/media/fallback cause zero calls; allowed phone/LID role separation; queued-send revalidation; groups/spoofing/alias failures; existing owner and business regressions`

### What Hermes plans to do

Owner requests only the two already verified rehearsal numbers may chat during testing. Add a server-side authenticated, persisted test-mode allowlist for those two identities using runtime-only configuration, not committed phone numbers or prompt instructions. Resolve phone/LID aliases using trusted WhatsApp metadata and existing verified mappings. Restrict primary/business-instance inbound routes BEFORE history imports, profiling, media downloads/transcription/vision, provider selection, fallbacks or paid calls. Also revalidate exact sending-account and destination at final outbound/queued/follow-up sends, so stale queued or in-flight work cannot message outsiders after activation. Unknown identities, groups, statuses and spoofed message-body claims must fail closed; no rejection AI calls or broadcasts. Keep caller roles separate from allowlisting: the test customer sender must not gain creator/admin access because it is permitted to converse. Preserve owner Eden vs Burmonte business identities, tool isolation, budgets and existing handoffs. Test-mode switch must be authorised server-side and restored explicitly before public launch. No global memory wipe, customer history mutation, paid overages or current price changes. Work in isolated combined-source staging, preserve all unrelated dirty production edits, use synthetic blocked/allowed tests and independent review before authorised rollout. This proposal does not yet fix the separately observed multi-question pricing shortcut, excessive name use, image download/vision failure or broader sales-tone issues; those remain recorded review findings.

### Owner note

Owner explicitly replied approve after P020 two-number test gate was presented. Preserve customer/admin role separation and unrelated edits.

## P-019 — Burmonte question-first replies and provider-independent client output checks

- **Status:** `approved` (by owner via CLI at 2026-10-21T14:26:11.010Z)
- **Proposed by:** `hermes` at 2026-10-21T13:07:09.926Z
- **Angel task:** none
- **Files to change:** `modules/business/primaryBot.js`, `modules/business/salesPlaybook.js`, `modules/business/clientResponsePolicy.js`, `knowledge/burmonte-response-policy.json`, `skills/burmonte-response-check/SKILL.md`, `tests/test_burmonte_response_policy.js`, `tests/test_burmonte_sales.js`, `tests/test_burmonte_provider_fallback.js`
- **Tests to run:** `node tests/test_burmonte_response_policy.js; node tests/test_burmonte_sales.js; node tests/test_customer_journey.js; node tests/test_burmonte_provider_fallback.js; node tests/test_skills.js; authorised non-sending inference and live role-play`

### What Hermes plans to do

Fix observed rehearsal failure: mixed setup-completed plus explain-more request is bypassed by stage3_verification with known-name context. Add shared Burmonte question-first policy and bounded final-output checks across deterministic early returns, primary API, native business fallback, repair and final formatting. Avoid unsolicited earnings-disclaimer boilerplate in ordinary explanations; preserve truthful direct guarantee/risk answers, no profit promises, safeguarding, opt-outs, support, client facts, continuity, tenant budgets and tool-free customer inference. Hermes coordinates policy; do not expose privileged owner tools to customer chat. Canonical policy and skill must be injected into every backend through the shared application, not assumed from root-local skills. Client Google Doc 1LUZnx3EKA7iDEi3xsA1tfqfRa39ywXRC requires sign-in and remains UNREAD: obtain authorised readable export before reconciliation or claiming full document compliance. Do not overwrite approved knowledge/baselines from an unread document. After owner approval use isolated worktree, one writer, preserve unrelated live edits, TDD and independent exact-head review. Guarded deploy/rollback and authorised live rehearsal required. No paid overages or provider/account switching implied. Acceptance covers mixed requests, informal information requests without question marks, follow-up references, all output routes, factual accuracy, safety and no duplicate sends.

### Owner note

Owner explicitly replied approve after P-019 was presented. Hermes integrates; Antigravity helps under isolated review/write scopes. Client Google Doc remains unreadable (HTTP401); full document compliance cannot be claimed until an authorised readable copy is supplied.

## P-018 — Embed Hermes dashboard in Eden Settings using existing administrator login

- **Status:** `approved` (by you at 2026-10-21T04:05:48.251Z)
- **Proposed by:** `hermes` at 2026-10-21T04:03:47.976Z
- **Angel task:** none
- **Files to change:** `index.js`, `modules/access/accessService.js`, `modules/platform/hermesDashboardProxy.js`, `public/index.html`, `public/eden/hermes-dashboard.js`, `tests/test_hermes_dashboard_proxy.js`, `tests/test_hermes_dashboard_ui.js`, `docs/HERMES_DASHBOARD_ACCESS.md`
- **Tests to run:** `node tests/test_hermes_dashboard_proxy.js; node tests/test_hermes_dashboard_ui.js; access regression suites; cold-start/readiness checks; authenticated browser plus live WebSocket verification`

### What Hermes plans to do

Add an owner/admin-only Hermes tab within Eden Settings, reusing the existing eleveden_session login; no separate password and no customer/staff access. Mount a fixed loopback reverse proxy under /hermes-dashboard/ to the existing Hermes dashboard on 127.0.0.1:9119. Use its supported X-Forwarded-Prefix to preserve SPA assets, API calls and navigation. Authorize every HTTP request and WebSocket upgrade through Eden AccessService, validate same-origin browser requests, adapt Eden CSRF handling for proxied writes without weakening other routes, and terminate upgraded sockets on session expiry/logout/revocation. Do not forward Eden cookies or client-supplied proxy headers upstream. Keep dashboard port private and retain upstream token checks. Embed lazily with a bounded responsive frame, clear connection/login errors and open-in-new-tab fallback. Preserve unrelated live work and other agent claims; implement from an isolated branch with strict test-first coverage and independent review before guarded deployment. Existing Git skills safe-production-deployment and security-and-hardening are being used. No secret/customer/session files will be edited. Acceptance: existing admin login opens actual dashboard without second sign-in, anonymous/customer/staff and expired sessions are denied for HTML/assets/API/WebSockets, real assets/navigation/streaming work and Eden health remains unchanged.

### Owner note

Owner approved in CLI: approve and continue implementation, testing and deployment automatically without routine reapproval.

## P-017 — Fix Wahgwan scrolling first, Eden chat UX and scoped Burmonte fallback

- **Status:** `approved` (by owner at 2026-10-20T02:16:51.178Z)
- **Proposed by:** `hermes` at 2026-10-20T02:14:56.173Z
- **Angel task:** none
- **Files to change:** `public/index.html`, `public/eden/wa-theme.css`, `public/eden/console.js`, `public/eden/conversation.css`, `public/hermes-ui.html`, `public/eden/brain-workspace.js`, `public/eden/brain-workspace.css`, `modules/business/primaryBot.js`, `modules/platform/createPlatform.js`, `modules/platform/router.js`, `modules/platform/hermesAdapter.js`, `modules/platform/antigravityFallback.js`, `modules/instances/providerPool.js`, `tests/test_chat_scrolling.js`, `tests/test_burmonte_provider_fallback.js`, `tests/test_burmonte_sales.js`, `tests/test_eden_brain_ui.js`, `docs/CHAT_RELIABILITY.md`
- **Tests to run:** `Browser desktop/mobile long-chat, latest/follow/reading-position tests; fallback failure/context and tenant/tool-isolation regressions; Burmonte sales and Eden chat suites; syntax/diff checks; service-user non-sending inference and live health.`

### What Hermes plans to do

First fix Wahgwan/Burmonte scrolling: viewport-bounded message and contact lists, reachable composer, open at latest, follow replies only near bottom, preserve older-message position and jump-to-latest. Reproduced shipped CSS expanding 150 messages to 7500px with overflow visible; renderThread does not scroll on selection. Next review authorized Eden owner history without exporting private transcripts and improve Eden scrolling, errors, duplicate-send protection and readability without merging customer histories. Diagnose Burmonte primary/backup inference as service user and repair the established business route. If needed add bounded text-only fallback through an authorized existing provider/Hermes/Antigravity adapter, preserving identical approved playbook, personality, facts, customer-specific history and service safeguards. Never expose owner tools, shell, private memory or other tenants to customer input. Preserve deterministic replies; avoid uncertain replays. Do not copy CLI secrets into app, edit approved playbook/prompt text, buy plans or allow unlimited spend. Preserve dirty Chappa files. Add failing regressions first, test, deploy and verify served assets, health and non-sending business inference. Amend approval if diagnosis requires other production files.

### Owner note

Owner replied yes in CLI after publication and explicit request for P-017 approval.

## P-016 — Repair WhatsApp approval context and truthful request errors; accept Eden yes

- **Status:** `approved` (by you at 2026-10-19T05:48:36.854Z)
- **Proposed by:** `hermes` at 2026-10-19T05:47:09.469Z
- **Angel task:** none
- **Files to change:** `modules/platform/edenWhatsAppBridge.js`, `modules/platform/hermesBrain.js`, `modules/platform/hermesProposals.js`, `tests/test_hermes_cli_bridge.js`, `tests/test_eden_chat_modes.js`, `tests/test_hermes_hardening.js`
- **Tests to run:** `node tests/test_hermes_cli_bridge.js && node tests/test_eden_chat_modes.js; isolated approval tests for Eden yes, ambiguity/expiry/restart, concurrent status changes, negation/group denial and exact result states; startup/deploy safety; health/readiness after rollout.`

### What Hermes plans to do

Owner requested repair and support for Eden yes. Accept authenticated private-owner Eden yes, Eden approve and explicit approve P-xxx without requiring an active wake window. Bind implicit yes to the single pending proposal last explicitly presented for approval in that same owner chat, with expiry and revision/status revalidation; never pick pending[0] or another chat's proposal. If context is absent, ambiguous, expired or lost after restart, request an explicit proposal ID rather than guess. Approval-like prose such as Approve did you found it on angel board must get a safe clarification instead of silently becoming an AI task; negations and quoted/untrusted text never approve. Clearly distinguish approval recorded, queued, executing, failed and completed outcomes, using actual proposal result fields rather than unconditional success or a model narrative. Replace generic Hermes unavailable/check sign-in text with sanitized timeout/quota/auth/connection/unknown error categories; one failed request does not imply global downtime, and uncertain executed work must never be automatically replayed. Clarify cmdtalk private-owner acknowledgement to explain Hey Eden/wake budget; preserve group/tool isolation and existing bounded wake sessions. Work in an isolated current-remote branch, add regression tests first, test, push without force and guarded deploy/restart only after approval. No model-prefix P-013 implementation or approval of unrelated proposals is included. No credentials/customer/session data edits.

### Owner note

Owner replied yes in CLI and additionally requested clear fallback/system reply labeling. Approved scoped implementation by this session; no duplicate execution.

## P-015 — Use Betta File Explorer as the current app title

- **Status:** `approved` (by you at 2026-10-19T05:38:15.393Z)
- **Proposed by:** `hermes` at 2026-10-19T05:37:23.024Z
- **Angel task:** T-023
- **Files to change:** `modules/apps/registry.js`, `modules/apps/public/apps.html`, `tests/test_eden_apps.js`, `tests/run_all_tests.js`
- **Tests to run:** `node tests/test_eden_apps.js with real browser; node --check modules/apps/registry.js; verify Betta File Explorer title/download filename, legacy-link compatibility, exact download bytes/hash and admin-only access; guarded deploy plus live health/readiness.`

### What Hermes plans to do

Owner clarified that Yden Restore is the old name and Betta File Explorer is the current title. Update Eden Apps primary name, headings/cards, download display filename, installation/hash/uninstall/self-test instructions and current-brand test expectations to Betta File Explorer. Label Yden Restore only as the former name where useful. The Windows source already uses Betta File Explorer for its window/tray/UI; do not rebuild or relabel binary metadata without a verified Windows build. Keep existing on-disk Yden Restore directory/executable and yden-restore API/deep-link identifier intact for compatibility; use Content-Disposition Betta File Explorer.exe for the same verified bytes. Work from freshly fetched origin/main in an isolated branch, preserve existing live pending proposal markdown, test and publish without committing routine work on live main. After approval deploy through guarded fast-forward, restart eleveden and verify health/readiness. No credential, customer/session data or business-copy changes.

### Owner note

Owner replied yes in CLI to P-015. This session implements; do not launch duplicate execution.

## P-014 — Reconcile VPS and GitHub without discarding either history

- **Status:** `approved` (by you at 2026-10-19T05:14:51.025Z)
- **Proposed by:** `hermes` at 2026-10-19T05:10:37.583Z
- **Angel task:** T-021
- **Files to change:** `index.js`, `customerService.js`, `modules/platform/hermesBrain.js`, `modules/platform/hermesAdapter.js`, `modules/platform/edenWhatsAppBridge.js`, `modules/platform/hermesScheduler.js`, `modules/platform/productionReadiness.js`, `scripts/setup_production_systemd.sh`, `scripts/deploy_cloud.sh`, `tests`, `docs`, `.gitignore`, `angel/PROPOSALS.md`, `angel/TASKS.md`
- **Tests to run:** `Run deployment guard, production readiness/systemd, Hermes bridge/failover, Antigravity fallback, Burmonte customer service/journey and Eden Apps suites, then npm test where feasible; verify exact remote SHA, live HEAD, service active after 10 seconds and HTTP health/access boundaries.`

### What Hermes plans to do

Owner requested fix both. Preserve VPS main a451894a and freshly fetched origin/main with backup refs; reconcile all 8 server-only and 9 remote-only commits in an isolated integration worktree. Preserve Burmonte safeguards, WhatsApp connectivity, gateway supervision, native provider failover, new Antigravity fallback and Eden Apps/Yden Restore. Inspect all overlapping files and resolve conflicts semantically; no blanket ours/theirs and no hard reset of production. Existing committed Burmonte content is retained, not rewritten as new business copy. Keep secrets, customer/session data and untracked runtime artifacts untouched; compare source-only untracked fallback artifacts with incoming tracked versions before rollout. Test combined history, fetch/rebase the publication branch against latest origin/main, push without force only after approval, safely fast-forward live main to integrated history, restart eleveden and verify health. If concurrent ownership conflict or failed tests blocks rollout, preserve working live checkout and report it.

### Owner note

Owner replied yes in this CLI session to P-014. Execution performed by this session, no duplicate worker.

## P-013 — Show verified responding model on Eden WhatsApp replies

- **Status:** `failed` (by shakiradmin at 2026-10-20T03:07:46.244Z)
- **Proposed by:** `hermes` at 2026-10-18T19:04:56.329Z
- **Angel task:** T-020
- **Files to change:** `modules/platform/hermesBrain.js`, `modules/platform/hermesAdapter.js`, `modules/platform/edenWhatsAppBridge.js`, `modules/platform/antigravityFallback.js`, `tests/test_hermes_cli_bridge.js`, `tests/test_eden_chat_modes.js`, `tests/test_antigravity_fallback.js`
- **Tests to run:** `node tests/test_hermes_cli_bridge.js && node tests/test_eden_chat_modes.js && node tests/test_antigravity_fallback.js; verify provider metadata across primary, backup, unknown and duplicate-prefix cases; after approved deployment verify service health and one owner WhatsApp reply`

### What Hermes plans to do

Attach model and provider metadata from the actual completed Hermes or Antigravity inference, not model-generated identity claims or a configured default. Format generated WhatsApp replies as [Eden] [model-name] text, preserving the exact [Eden] automation prefix. If runtime metadata cannot establish the model, label model unknown rather than guess. Preserve backup identity and do not silently substitute providers. Update self-reply filtering and prefix normalization to prevent duplicate tags and loops; distinguish non-model system acknowledgements. Preserve owner/group isolation and existing uncommitted work. No changes to credentials, customer playbooks, or other profiles.

### Owner note

Approved in Eden Brain

### Execution result

Hermes execution failed: Hermes HTTP request aborted

## P-012 — Owner-only Antigravity fallback for Eden when Hermes inference is unavailable

- **Status:** `approved` (by you at 2026-10-18T14:28:28.624Z)
- **Proposed by:** `hermes` at 2026-10-18T14:11:00.360Z
- **Angel task:** none
- **Files to change:** `modules/platform/antigravityFallback.js`, `modules/platform/hermesBrain.js`, `modules/platform/hermesAdapter.js`, `modules/platform/edenDashboardChat.js`, `modules/platform/edenWhatsAppBridge.js`, `tests/test_antigravity_fallback.js`, `tests/test_hermes_cli_bridge.js`, `tests/test_eden_dashboard_clearance.js`, `docs/ANTIGRAVITY_FALLBACK.md`
- **Tests to run:** `Primary retained; injected quota -> real Antigravity marker; JSON/error/auth/quota/timeout/cancel/concurrency; no shell interpolation; no private/tenant leakage; deny group/client/anonymous; no retry after uncertain execution; existing bridge/dashboard suites.`

### What Hermes plans to do

Add an explicitly identified agent-level Antigravity backup after the existing Hermes routes fail with classified provider quota/auth/unavailability errors. Use installed /home/eleveden/.local/bin/agy under its authenticated eleveden account, explicit tested gemini-3.8-flash-low, argument-array subprocess and JSON envelope, bounded queue/concurrency/output/timeouts and cancellation. Preserve working primary and existing provider fallback; do not enable purchased-credit overages or poll models when idle. Allow only authenticated owner WhatsApp and platform-admin web requests; public/group/client routes cannot reach privileged fallback. Preserve sanitized request history/persona and permitted workspace facts, label replies and backend provenance as Antigravity; do not claim identical Hermes tools/memory or an in-place provider switch. Native Antigravity has its own tools/account access; do not copy root credentials, expose private memory, recursively call a failed Hermes brain over MCP or replay partially executed actions on an uncertain timeout. Keep code-change approval gates and independent reviews intact despite the interactive turbo alias. Fail closed if both engines fail. Native Hermes-provider interoperability is not shipped here; investigate separately before promising full Hermes tool continuation. Add meaningful regression tests and live fault-injection probe using a harmless request. Existing live Git divergence must be preserved; publish in isolated branch, reconcile before main deployment, never reset or force-push.

### Owner note

Owner approved P-012 explicitly in CLI.

## P-011 — Angel Git-coordinated agent team and evidence-backed command network

- **Status:** `failed` (by shakiradmin at 2026-10-20T03:08:00.473Z)
- **Proposed by:** `hermes` at 2026-10-18T13:05:57.220Z
- **Angel task:** none
- **Files to change:** `AGENTS.md`, `angel/lib.js`, `angel/server.js`, `angel/cloudsync.js`, `angel/runner.js`, `angel/network.js`, `angel/hermes_run.js`, `angel/coordination.js`, `angel/public/index.html`, `angel/public/network.html`, `angel/cloud/README.md`, `angel/COORDINATION.md`, `modules/platform/liveHardeningGuard.js`, `tests/test_angel_coordination.js`, `tests/test_angel_network.js`, `tests/test_angel_runner.js`, `tests/test_angel_server.js`
- **Tests to run:** `Concurrent/stale claims, replay/order/retry/restart, overlap/dependencies, provenance, exact-head review/CI, merge conflicts, budgets/stop, ownership, auth/tenant/secret guards, graph freshness; mobile/keyboard browser tests; approved live pilot.`

### What Hermes plans to do

Implement owner-described Send to team workflow: Hermes as goal planner/coordinator; Claude Code, Codex and Antigravity as independently claimable builders/reviewers communicating through GitHub. Replace Codex-only sync and contradictory shared-checkout/no-commit runner behavior with opt-in isolated task branches, immutable actor-validated events, single-writer transactional claims, revision/token receipts, overlap/dependency enforcement, replay-safe sync and stale-claim fencing. Workers must await accepted grants; independent exact-head reviews precede serialized integration and approved deployments. Publish sanitized plan snapshots and evidence, never credentials/customer memory. Deterministic polling/backoff avoids idle model spend; explicit budgets, retry caps and pause/stop. Discover actual supported client capabilities and authorization; never pretend remote agents run when their client is closed. Upgrade Angel web/node view to restrained graphite/cyan technical command center with real typed routes, agent/service/provider/session/skill/memory/job/task/PR/deploy nodes, source timestamps/freshness, explicit unknowns and server-side tenant filtering. Selected node opens evidence/actions; no cartoon effects or fake pulses. Preserve approval/auth controls. Fix atomic metadata preservation so root tools cannot make service-owned state unreadable again. Existing main is divergent with unrelated work; implement in isolated branches without reset/force-push and reconcile integration explicitly. Full draft protocol will be published on a separate proposal branch; this request is not claimed implemented.

### Owner note

Approved in Eden Brain

### Execution result

Hermes execution failed: Hermes HTTP request aborted

## P-010 — Link owner CLI and WhatsApp through controlled shared memory

- **Status:** `pending`
- **Proposed by:** `hermes` at 2026-10-18T12:39:20.088Z
- **Angel task:** T-016
- **Files to change:** `modules/platform/hermesBrain.js`, `modules/platform/edenWhatsAppBridge.js`, `modules/platform/ownerContinuity.js`, `tests/test_owner_continuity.js`
- **Tests to run:** `Unit tests for owner-only access, concurrent atomic writes, secret exclusion, new-session continuity and no group memory leakage; service-account read-only continuity probe and owner WhatsApp marker round trip.`

### What Hermes plans to do

Keep CLI and WhatsApp as separate safe sessions. Add an owner-only continuity store with explicitly selected facts and sanitized task handoff summaries; exclude credentials and private customer/group history. Use atomic updates and a single-writer/import boundary rather than symlinking Hermes memories or pointing concurrent agents at the same writable home. Make selected CLI handoffs readable by the authenticated WhatsApp owner runtime while denying shared/group conversations. Preserve existing provider and approval controls. Do not delete disk data or merge databases. Inspect supported Hermes gateway/session APIs before implementing and avoid concurrent writes to the live CLI session. This is narrower than pending P-007 agent workspace.

## P-009 — Platform release hardening: Burmonte service funnel, safe providers and cross-app verification

- **Status:** `approved` (by you at 2026-10-18T02:39:48.763Z)
- **Proposed by:** `hermes` at 2026-10-18T02:34:09.510Z
- **Angel task:** none
- **Files to change:** `index.js`, `customerService.js`, `modules/business/primaryBot.js`, `modules/business/salesPlaybook.js`, `modules/business/customerJourney.js`, `modules/broadcast/checkupService.js`, `modules/platform/hermesBrain.js`, `modules/platform/edenDashboardChat.js`, `modules/chappa-bot/nose/fusion.js`, `modules/chappa-bot/public/nose.js`, `knowledge/playbook.md`, `knowledge/business.md`, `prompts/system_prompt.txt`, `tests/test_burmonte_sales.js`, `tests/test_customer_service_and_learning.js`, `tests/test_customer_journey.js`, `tests/test_hermes_brain.js`, `tests/test_hermes_cli_bridge.js`, `tests/test_gods_eye_fusion.js`, `docs/PRODUCT_READINESS.md`
- **Tests to run:** `Failing regressions first; Burmonte sales/service/journey; Chappa/RedEye/viewer and Quantgent suites; full npm test with correct Chrome; real model, authorized messaging and server-restart checks`

### What Hermes plans to do

Owner requested full-platform improvements and production readiness. Audits found actual PrimaryBusinessBot emits a signup link for stop, no thanks, refund, withdrawal help and a declared age15 with zero inference; essential-expense factual gate already works. Add failing regressions then give opt-out, support/handoff and underage protection priority over scripted enrollment. Preserve the staged inbound funnel and source-of-truth current business facts, one question, natural customer-service tone, staff continuity, no fabricated testimonials or earnings, no pressure on essentials and no repeat chasing. Reconcile contradictory price examples only using approved current business catalog or explicit owner confirmation; do not invent new prices/bank details. Test outbound follow-up suppression and actual production queue integration. Review provider bindings and secure service persistence without placing keys in Git, board, logs or prompts. The API key posted in chat is exposed: replacement through protected configuration is required for live validation; never copy root Hermes credentials or silently substitute customer models. Reproduce and repair stale Hermes configuration regression against intended behavior; investigate real God Eye camera partial application in disposable authenticated browser fixture and correct source/protocol integration, never fake rendering or replace original 3D viewer. Run Red Eye, Chappa auth/PTY, Quantgent risk/research/workstation and full regression, then actual configured model and authorized inbound/outbound delivery checks. Existing services already start independently of terminal. Do not change trading rules, enable live orders, perform unapproved external scans, broadcast to customers or remove security gates. Full tool-enabled saved-session Eden Brain is existing P-007 and requires explicit approval alongside this proposal, not a fake chat-only substitute. Deploy scoped reviewed fixes with rollback and exact remote commit readback only; report unresolved real-world provider/feed/hardware limitations honestly, not as success.

### Owner note

Owner explicitly directed: run without the terminal and continue, following publication of P-007 and P-009; authorize the published implementation scope. Execute through durable serial server workers, not duplicate automatic proposal execution.

## P-008 — Repair Eden Brain chat errors and modernize the Eden workspace

- **Status:** `approved` (by you at 2026-10-18T01:30:13.603Z)
- **Proposed by:** `hermes` at 2026-10-18T01:22:57.384Z
- **Angel task:** T-012
- **Files to change:** `public/hermes-ui.html`, `public/eden/brain-workspace.css`, `public/eden/brain-workspace.js`, `public/eden/shell.js`, `public/eden/workspace.js`, `modules/access/public/hub.html`, `angel/public/index.html`, `angel/public/network.html`, `index.js`, `modules/platform/edenDashboardChat.js`, `modules/platform/hermesBrain.js`, `tests/test_eden_brain_ui.js`, `tests/test_eden_dashboard_clearance.js`, `tests/test_hermes_cli_bridge.js`
- **Tests to run:** `node tests/test_eden_brain_ui.js && node tests/test_eden_dashboard_clearance.js && node tests/test_hermes_cli_bridge.js && node tests/test_platform_startup.js; authenticated browser chat, responsive screenshots and service health`

### What Hermes plans to do

Reproduce authenticated HTML-as-JSON chat failure and trace auth/proxy/runtime before fixing; anonymous direct/public POST currently return JSON 401, so root cause is not yet established. Add failing regression then correct actual verified transport/runtime problem; handle HTTP, content-type, redirects and timeouts clearly. Rename visible workspace to Eden Brain, retain Hermes engine attribution. Modern original Claude Code-inspired dark chat-first layout with compact navigation dropdown, accessible collapsible host/tools/proposals inspectors and existing Eden Jarvis face with truthful idle/running/error states and reduced motion. Keep explicit controls, admin authorization, tenant isolation and escaping. No commands or inference on page load; no fake streaming, tools or session sharing. Web and CLI chats remain separate unless P-007 full session workspace is separately approved and implemented. Verify real service-account reply, authenticated browser chat, mobile/desktop and keyboard behavior before deployment. Commit approved files only; restart and health-check with rollback on failure. Nginx changes need additional approval if found necessary. This focused repair/UI proposal does not approve pending P-007.

### Owner note

Owner approved in CLI: yes, implement yourself; ensure Eden runs directly on server independently of Hostinger terminal.

## P-007 — Eden Brain proper Hermes agent workspace with resumable sessions and live output

- **Status:** `approved` (by you at 2026-10-18T02:39:48.755Z)
- **Proposed by:** `hermes` at 2026-10-18T00:49:19.938Z
- **Angel task:** T-011
- **Files to change:** `public/hermes-ui.html`, `public/eden/brain-workspace.js`, `public/eden/brain-workspace.css`, `modules/platform/edenAgentWorkspace.js`, `index.js`, `tests/test_eden_agent_workspace.js`, `tests/test_eden_brain_ui.js`
- **Tests to run:** `node tests/test_eden_agent_workspace.js && node tests/test_eden_brain_ui.js && node tests/test_eden_dashboard_clearance.js && node tests/test_hermes_cli_bridge.js && node tests/test_platform_startup.js`

### What Hermes plans to do

Build an original command-first agent GUI with session sidebar, new/resume controls, saved history, streaming replies and structured tool activity, run status, stop/cancel, reconnect/replay and explicit permission/proposal controls. Use the real Hermes supported session/event protocol, not a simulated agent or shell-output parser. Preserve admin access, customer-channel isolation and approval-before-server-code-edit policy. Keep conversational navigation separate from explicit privileged Agent mode. Display actual provider/model and honest runtime errors. Start or resume a Hermes session from Eden Brain; only label it this CLI conversation when its exact stored session is selected with concurrent-writer protection. Keep credentials server-side and terminal/files/scans in secondary inspectors. No inference, shell execution, broadcasts or timer resets on page load. Test session isolation, persistence, streaming, cancellation, approvals, concurrency and unauthorized denial; check escaping, responsive layout and keyboard access in browser. Verify real non-mutating service-account inference and authenticated GUI output before deployment; rollback on failed service health. Investigate the isolated-runtime error only as needed; seek separate approval if more runtime files need edits.

### Owner note

Owner explicitly directed: run without the terminal and continue, following publication of P-007 and P-009; authorize the published implementation scope. Execute through durable serial server workers, not duplicate automatic proposal execution.

## P-006 — Repair audited Chappa isolation and read-only diagnostics

- **Status:** `approved` (by you at 2026-10-17T23:01:26.706Z)
- **Proposed by:** `hermes` at 2026-10-17T23:01:19.139Z
- **Angel task:** T-010
- **Files to change:** `modules/chappa-bot/pty_manager.js`, `modules/chappa-bot/runner.js`, `index.js`, `tests/test_chappa_manager_boundaries.js`
- **Tests to run:** `node tests/test_chappa_manager_boundaries.js; existing Chappa runtime/UI and platform access tests; syntax and live service health checks`

### What Hermes plans to do

Owner authorized continuation of audited fixes. Restrict administrator PTY history and streaming to authorized sockets; resolve awaited command completion internally rather than relying on Socket.IO broadcast loopback. Make GET diagnostics snapshot-only, keeping evolution writes/inference behind explicit authenticated POST actions. Preserve trading rules, customer data and existing explicit execution controls. Regression tests use fake terminal/subprocess fixtures only.

### Owner note

Owner explicitly authorized safe audited fixes, automatic yes, then returned and said continue.

## P-005 — Make monitoring and co-audit coverage honest and tool-free

- **Status:** `approved` (by you at 2026-10-17T23:01:19.087Z)
- **Proposed by:** `hermes` at 2026-10-17T22:33:38.670Z
- **Angel task:** T-009
- **Files to change:** `modules/chappa-bot/scripts/defense_guard.py`, `modules/platform/hermesCoAudit.js`, `tests/test_hermes_coaudit.js`, `tests/test_super_osint_and_defense.js`
- **Tests to run:** `node tests/test_hermes_coaudit.js && node tests/test_super_osint_and_defense.js && node tests/test_hermes_hardening.js; service-user read-only scan coverage check`

### What Hermes plans to do

Owner granted automatic approval for safe system integration. Correct verified monitoring gap: Sekki reports 100 with inaccessible firewall/auth telemetry. Add explicit coverage/unavailable fields and warnings, never claiming full protection. Do not alter firewall rules or SSH. Co-audit summaries must use isolated tool-free Hermes rather than a server-capable agent on untrusted commit metadata. Update static-only co-audit test to disable inference explicitly under existing local-URL defaults; preserve real revision/static checks.

### Owner note

Owner returned and explicitly said continue after granting full scope approval.

## P-004 — Integrate clearance-aware Eden dashboard and protect manager controls

- **Status:** `approved` (by you at 2026-10-17T22:24:58.816Z)
- **Proposed by:** `hermes` at 2026-10-17T22:23:55.843Z
- **Angel task:** T-007
- **Files to change:** `index.js`, `modules/access/accessService.js`, `modules/platform/edenDashboardChat.js`, `modules/platform/hermesBrain.js`, `modules/platform/hermesController.js`, `public/eden/console.js`, `tests/test_eden_dashboard_clearance.js`
- **Tests to run:** `node tests/test_eden_dashboard_clearance.js && node tests/test_hermes_hardening.js && node tests/test_eden_chat_modes.js; existing access/platform and dashboard UI tests; service health`

### What Hermes plans to do

Owner granted broad integration permission in CLI. Restore authenticated actor/CSRF enforcement on Eden and dual-manager routes; client owner role must not mean platform administrator. Extract a testable dashboard conversation handler using real server identity and allowed workspaces only. Route dashboard navigation help through isolated tool-free Eden, never inferred clearance from user text or history. Retain explicit authorized operational controls separately. Make monitoring source/status truthful and configure existing continuous scan schedule using supported controls. Fix verified navigation mismatch without changing customer prompts, live trading policy or tenant data. Deploy only after targeted regression tests and health verification; no unsolicited third-party messages.

### Owner note

Owner explicitly approved: automatic yes full go ahead; integrate safely across dashboard, apps and monitoring.

## P-003 — Chat-scoped cmdtalk/cmdshut and clear Eden identity/UI

- **Status:** `approved` (by you at 2026-10-17T22:20:34.000Z)
- **Proposed by:** `hermes` at 2026-10-17T22:16:41.065Z
- **Angel task:** T-005
- **Files to change:** `modules/platform/edenWhatsAppBridge.js`, `modules/platform/hermesBrain.js`, `hermes/SOUL.md`, `public/hermes-ui.html`, `tests/test_hermes_cli_bridge.js`, `tests/test_eden_chat_modes.js`
- **Tests to run:** `node tests/test_eden_chat_modes.js && node tests/test_hermes_cli_bridge.js && node tests/test_eden_whatsapp_bridge.js && node tests/test_hermes_hardening.js; GUI desktop/mobile checks; service health`

### What Hermes plans to do

Refresh Brain UI with readable dark chat-first styling and honest runtime labels. Audit and pass Eden SOUL into real Hermes routing; use direct natural speech, not forced butler titles or fabricated self-awareness/health. Add exact owner-only cmdtalk/cmdshut scoped to the current DM/group, off by default. cmdtalk allows replies to participants only in that chat; cmdshut disables and cancels queued replies. Verify group author independently of chat ID; reject participant controls and ignore own/bot/status messages. Keep histories separate and non-owner conversation isolated from server tools, secrets, private owner context and code authority; fail closed if isolation is unavailable. Preserve customer bot assets and data. Inspect auto-pull before publication to avoid duplicate deployment; do not change deployment or vendored core. Use synthetic tests, not unsolicited live messages. Await owner approval before editing code.

### Owner note

Owner approved in CLI: yes, plus Eden persona and 24/7 availability/monitoring request.

## P-002 — Repair real Hermes connection for existing WhatsApp

- **Status:** `approved` (by you at 2026-10-17T21:59:57.236Z)
- **Proposed by:** `hermes` at 2026-10-17T21:59:08.756Z
- **Angel task:** T-003
- **Files to change:** `modules/platform/hermesBrain.js`, `modules/platform/edenWhatsAppBridge.js`, `tests/test_hermes_cli_bridge.js`, `scripts/setup_hermes.sh`
- **Tests to run:** `Failing CLI transport regression first; Hermes brain and WhatsApp bridge tests; real non-mutating Hermes reply as eleveden; service and routing verification`

### What Hermes plans to do

Confirmed: no listener on 127.0.0.1:8642; WhatsApp logs show fetch failed. The eleveden service cannot run its Hermes launcher because it points to Python under /root (permission denied). Provision or repair a service-user-owned Hermes runtime using the supported package manager, without exposing root credentials or granting root access. Replace shell-interpolated CLI execution with argument-safe execution, verify supported CLI flags, retain conversation context, report actual transport failures, and stop silently presenting another agent as real Hermes. Preserve the existing WhatsApp session and customer data. Test as the eleveden user, restart eleveden only after tests pass, and verify real Hermes routing. No commit or push without owner authorization.

### Owner note

Owner replied yes in CLI; implementation performed in this session, no commit/push.

## P-001 — Fix Permission Denied Errors

- **Status:** `approved` (by admin at 2026-10-17T19:45:12.257Z)
- **Proposed by:** `hermes` at 2026-10-17T14:18:17.112Z
- **Angel task:** T-001
- **Files to change:** `index.js`
- **Tests to run:** `npm test`

### What Hermes plans to do

I plan to investigate and modify the file permissions for 'variant_assignments.json' to ensure that the application has the necessary access rights to open and modify this file, as the current permission settings are causing 'EACCES: permission denied' errors.

### Owner note

Approved in Hermes Brain UI

### Execution result

Approved by owner. Queued for Hermes to apply on the server once HERMES_API_URL and HERMES_API_KEY are active.
