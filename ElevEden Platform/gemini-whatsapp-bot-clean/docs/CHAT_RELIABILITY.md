# P-017 chat reliability

## Approved scope and history review

Owner approved P-017 in the CLI after publication. Priority: Wahgwan/Burmonte scrolling, then Eden chat UX, then business provider recovery without changing the approved Burmonte identity. Relevant owner session-history searches confirmed recurring requirements: Eden Brain branding and Jarvis face, chat-first UI with explicit inspectors, truthful transport errors, and separate conversation contexts rather than claims that every surface shares a live CLI session. Private chat transcripts and credentials are not included here. This was a targeted history review, not an exhaustive audit of every tenant conversation.

## UI changes

- Wahgwan/Burmonte uses a viewport-bounded conversation, independently scrolling contact list and transcript, and a composer outside the transcript. Mobile uses a bounded contact-list row above the conversation.
- Opening or selecting a conversation shows the latest message. Updates follow only when the reader is near the bottom. Older-message reading position is preserved; a jump-to-latest control is available without expanding the page. Image previews reserve a fixed display box so delayed decoding cannot shift older messages. The transcript is labelled and keyboard-focusable.
- Eden Hub/console and Eden Brain also bound their transcripts, keep composers reachable, preserve reading position, and offer jump-to-latest. Existing embedded workspace documents, drafts and outer-page scroll are preserved when chat opens/closes.
- These changes do not change business prompts, personas, tools, clearance, or backend identities.

## Verification

Behavioral browser tests use synthetic local histories and controlled HTTP fixtures, not production customer messages. `tests/test_chat_scrolling.js` was first run against the previous source and failed because overflow was visible; desktop/mobile assertions now check bounded scrolling, composer visibility, latest, reading preservation and follow behavior. `tests/test_eden_brain_ui.js` adds the matching Brain/console checks, including response replacement while reading and embedded workspace preservation. Existing navigation/boot and deployment-safety suites were exercised separately.

Known unrelated/stale tests:

- `tests/test_platform_ui.js:111` expects PLATFORM in the title; it fails identically on the unchanged live baseline, whose title is EDEN META-AGENT ORCHESTRATOR — PROTOTYPE. Branding was not changed to satisfy it.
- `tests/test_eden_hud.js:73` explicitly expects a document-expanding transcript with overflow visible. That requirement conflicts with owner-approved P-017. The legacy test was not edited outside the approved file list; do not claim the complete historical suite is green.

## Burmonte provider boundary

Initial bounded non-sending probes as the actual eleveden service account returned OpenAI HTTP 429 credit_exhausted. Gemini was absent in the reproduced startup environment; this does not prove anything about a dashboard-added in-memory credential. Definitions of providers are not evidence of working backups. Existing deterministic playbook/service/pricing replies remain available, but are not a general AI replacement.

The existing Hermes HTTP listener and Antigravity owner fallback remain privileged agent paths and are not used for customers. Root and service-user provider accounts remain distinct. No CLI credentials were copied into the application.

## Native business fallback

The primary business bot now has a separate tool-free native Hermes text fallback, using the eleveden service account's existing Codex authorization and gpt-6.1-sol. It runs only after `providers_unavailable` for the primary business bot, not on policy/budget/input failures. The exact assembled approved business instructions and customer-specific history are forwarded over stdin, without an Eden identity suffix. Deterministic service/playbook responses, duplicate suppression, continuation handling and link guards remain in place.

Isolation is enforced before and after inference: no tools, project context, soul identity, owner memory, background review, session database or saved trajectories. Each request uses a fresh scratch home. A Python audit hook rejects private-context file opens and subprocess tools; this is additional defense, not an OS sandbox. Native dependency locks/leases and supported credential refresh are allowed. No privileged HTTP/Antigravity call is used. Native runtime resolution tries to inspect SOUL.md; the guard denies the open before contents are read.

Bounds: two concurrent native requests, at most one native fallback per customer turn, 512 output tokens, a 25-second native run budget and a 35-second subprocess deadline. Admission also reserves a fixed $0.05 subscription accounting allowance against the existing platform, tenant, bot and original workflow limits. This is an explicitly conservative budget estimate, not an API charge or provider price. Both completed and uncertain outcomes settle the allowance; missing budget service or unverified failed-job attribution fails closed. With the default $0.05 workflow cap, prior nonzero provider spend can prevent native fallback. Actual no-provider and cooling-provider router tests verify exhausted budgets, concurrent holds and prior-workflow spend cannot be bypassed. The native provider does not inherit an automatic provider-fallback chain. Failure remains a sanitized diagnostic, not fabricated AI output. This uses existing subscription access, not newly purchased API credit; provider availability can still change.

Parent verification before publication ran the exact runner as eleveden and received `P017_TOOL_FREE_OK`, completed true, zero tools, all effective isolation checks and zero persisted sessions. A separate candidate-adapter probe using production runtime path resolution returned `P017_PARENT_VERIFIED` from synthetic history with route `hermes-native-business`. A direct candidate-worktree invocation cannot bootstrap because that source worktree intentionally has no installed native dependency generation; this is separate from the production runtime. These were real inference probes, not customer messages or WhatsApp delivery tests.

## Deployed verification and remaining channel blocker

UI deployed as `aff086634a328858eb2d240ae842f36e009dc838`; budget-hardened business fallback deployed as `fca3ab4374d7ff8586c7ae03ff399e9c56722fc7`. Exact remote/main and live HEAD matched after each rollout. All 17 targeted final test scripts passed; this is not a claim that the complete historical suite is green. Scoped fast-forwards used the core revision syntax/conflict guard and deployment lock, preserving the four unrelated Chappa tracked edits byte-for-byte. Those edits predated the already-running service. Backend deployment restarted eleveden; service remained active with zero automatic restarts and `/health` returned 200.

A fresh nonsending integration test loaded the deployed PrimaryBusinessBot and current approved playbook/business facts/system prompt as UID 999, with synthetic lead history and no ordinary provider configured in isolated scratch platform storage. It invoked the native fallback once, returned the expected business setup guidance, and settled exactly the $0.05 accounting allowance with no outstanding hold. No customer memory or real WhatsApp message was written by this test.

After restart, the primary Burmonte WhatsApp session reported LOGOUT and requested a fresh QR scan. `/ready` returned 503 with primary WhatsApp not ready; Hermes, scheduler and the separate Eden WhatsApp channel were ready. This is a channel-relink blocker, not an inference success or delivery claim. The owner must scan the Burmonte QR shown in the dashboard, then readiness and an authorized real inbound/outbound conversation must be verified. No login bypass was used; authenticated live UI rendering was not verified because no dashboard login was saved in the browser vault.
