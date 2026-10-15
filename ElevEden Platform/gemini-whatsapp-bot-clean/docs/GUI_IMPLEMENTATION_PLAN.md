# GUI implementation plan

User-directed follow-up to T-004 and T-008, based on the current main branch and the screenshot of the Burmonte console. The revised source of truth is EDEN_HUD_DESIGN.md.

1. **Shared shell and conversation — Codex.** Replace fixed panel sizing and Focus mode with an auto-height app document. Put the persistent core at top-right. Reuse the core and conversation across Home, Skills and app pages; expand it centrally with answers above the composer, and restore app context on close. Update workspace.js, console.js, app.css, Home integration and shared frame sizing.
2. **WhatsApp and bot workspaces — Codex, parallel implementation.** Audit the legacy console, business desk, role dashboard and WhatsApp styles. Remove nested work-content and sidebar scrolling, keep bot identity and grouped navigation, size nested admin frames naturally, preserve customer/staff/admin actions and messaging behavior.
3. **Specialist apps — Codex, parallel implementation.** Make Chappa and Quantgent use document flow, compact app navigation, readable outputs and responsive data surfaces. Preserve hacker/trader identity and all tool/trading logic. Update shared legacy stage styling so it cannot reintroduce a trapped work panel.
4. **Remaining admin surfaces — Codex.** Apply the document-scroll contract to System, customer/phone setup, platform jobs and Angel lists without changing their authorization or business behavior.
5. **Verification and handoff — Codex.** Browser-test long and short pages, frame growth/shrink, desktop/phone/short-height layouts, same-core center/corner morph, conversation ordering/context restoration, browser history, safe answer rendering, role restrictions and reduced motion. Run the relevant existing dashboard, WhatsApp, Chappa and Quantgent checks. Record progress and review in angel/cloud/codex.json; push a reviewable PR with the task IDs.

Parallel workers own separate file groups; the shared shell is integrated centrally. No changes to live messaging, broker accounts, external credentials or deployment are part of this GUI work.
