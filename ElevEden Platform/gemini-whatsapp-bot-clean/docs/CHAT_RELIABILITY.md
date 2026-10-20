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

The existing Hermes HTTP listener and Antigravity owner fallback are privileged agent paths. They must not receive public customer input. Root and service-user provider accounts are distinct. Do not copy CLI credentials into the application, relax owner-only checks, or infer quota from a successful model listing. Any safe fallback must preserve final Burmonte instructions, playbook, current facts, customer-specific history/progress, personality and output guards, and must have zero tools/private memory/project context.
