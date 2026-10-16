# GUI implementation plan

User-directed follow-up to T-004 and T-008, based on the current main branch and the screenshot of the Burmonte console. The revised source of truth is EDEN_HUD_DESIGN.md.

1. **Shared shell and conversation — Codex.** Replace fixed panel sizing and Focus mode with an auto-height app document. Put the persistent core at top-right. Reuse the core and conversation across Home, Skills and app pages; expand it centrally with answers above the composer, and restore app context on close. Update workspace.js, console.js, app.css, Home integration and shared frame sizing.
2. **WhatsApp and bot workspaces — Codex, parallel implementation.** Audit the legacy console, business desk, role dashboard and WhatsApp styles. Remove nested work-content and sidebar scrolling, keep bot identity and grouped navigation, size nested admin frames naturally, preserve customer/staff/admin actions and messaging behavior.
3. **Specialist apps — Codex, parallel implementation.** Make Chappa and Quantgent use document flow, compact app navigation, readable outputs and responsive data surfaces. Preserve hacker/trader identity and all tool/trading logic. Update shared legacy stage styling so it cannot reintroduce a trapped work panel.
4. **Remaining admin surfaces — Codex.** Apply the document-scroll contract to System, customer/phone setup, platform jobs and Angel lists without changing their authorization or business behavior.
5. **Verification and handoff — Codex.** Browser-test long and short pages, frame growth/shrink, desktop/phone/short-height layouts, same-core center/corner morph, conversation ordering/context restoration, browser history, safe answer rendering, role restrictions and reduced motion. Run the relevant existing dashboard, WhatsApp, Chappa and Quantgent checks. Record progress and review in angel/cloud/codex.json; push a reviewable PR with the task IDs.

Parallel workers own separate file groups; the shared shell is integrated centrally. No changes to live messaging, broker accounts, external credentials or deployment are part of this GUI work.

## Implemented result

The shell now uses a recursive same-origin frame sizing bridge and explicit embedded-page styles, with observer cleanup and stable hidden app sizes. Eden uses one conversation and one canvas across Home and apps; nested views inherit shortcuts and appearance. App-to-conversation transitions retain drafts, deeply focused controls and page position. Top-level app navigation remains distinct from dismissing the assistant.

WhatsApp uses grouped page-flow tabs and natural transcripts, Chappa uses a page-flow tool library and findings, Quantgent uses compact navigation and visible mobile risk/activity data, and admin lists expand naturally. Light/dark appearance retains each app's semantic accents. The updated tests exercise wheel scrolling, frame growth/shrink, nested views, safe output ordering, context restoration, mobile/short-height screens and role gates.

## Implemented follow-up: Chappa / Nose

The next user review requests a conversation-first red Chappa identity, two explicit Chat/Command composer modes, a structured **Nose** OSINT skill fused with God's Eye, and searchable shell-specific command Help. Configuration and advanced job controls move into Settings. The pairing-card intrinsic sizing issue is the first small fix.

The review branch now implements this follow-up, including a local evidence map, structured private investigations, command reference, explicit execution and responsive pairing. External God's Eye 3D fusion remains gated on the absent upstream build/API. See [CHAPPA_NOSE_PLAN.md](CHAPPA_NOSE_PLAN.md), the revised [fusion plan](GODS_RED_EYE_FUSION_PLAN.md), and the staged [Angel task checklist](CHAPPA_TASK_PLAN.json). They supersede the earlier T-007 layout-only brief; reconcile completed stages with its live assignment before creating remaining work.
