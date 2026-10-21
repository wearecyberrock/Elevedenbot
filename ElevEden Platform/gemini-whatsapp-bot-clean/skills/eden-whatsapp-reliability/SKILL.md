---
name: eden-whatsapp-reliability
description: >-
  When diagnosing why the Eden WhatsApp bridge is not replying, delivering or reading correctly. Separates channel, inference, routing and delivery faults before any code change.
---

# Eden WhatsApp reliability workflow

## Diagnose before changing code

Run Angel check and inspect actual service user, deployed revision and readiness. Distinguish channel readiness, inference, inbound routing and outbound delivery. GUI logs may not all appear in the service journal. Inspect only the authorized owner's chat, redact credential-looking content, and never dump customer chats or session files.

Reuse the existing WhatsApp browser, not another login. Discover loopback Chrome CDP ports dynamically and identify the Eden process through its user-data-dir argument. Inspect installed whatsapp-web.js APIs before invoking them. WAWebUserPrefsMeUser provides verified phone/LID self identifiers, and WAWebCollections.Chat exposes loaded chat models. Read a bounded owner-chat tail; disconnect Puppeteer without closing the browser. Resolve both self aliases when checking delivery.

A healthy endpoint does not prove a working reply. Reproduce with a harmless new marker as the actual application systemd user and its actual environment. Let systemd load EnvironmentFiles without displaying credentials or manually reading them. Exercise inference plus reply post-processing: a valid model answer can be lost by an optional metadata lookup afterward.

## Approval safety

Accept private-owner `Eden yes` only for the exact pending proposal successfully presented in that same chat, bound to its plan revision and short expiry. Never select the newest global pending proposal as a substitute. Missing, ambiguous, changed or restarted context requires an explicit proposal ID.

Consume context before awaiting work and revalidate status/revision before persistence. Use per-chat generations to fence late model responses and pending sends after cancellation, reset or a newer request. Canonicalize verified phone/LID aliases consistently for approval and mode controls. Do not intercept ordinary questions merely because they contain the word approval. Negated, quoted or qualified approval attempts must not execute anything. Groups never inherit owner approvals or tools.

Separate approval recorded, queued, executing, failed, execution reported and independently verified completion. Model prose is not deployment evidence. Clearing an approval prompt does not cancel work that already started.

## Truthful provenance and errors

Derive labels from completed transport metadata, not model-written prefixes or configured model names. Distinguish primary HTTP, direct CLI, CLI fallback transport, alternate AI backup, system acknowledgements and system errors. Keep the automation marker and suppress self-reply loops. Do not imply the alternate agent shares the current CLI session or privileges.

Classify a failed request narrowly. Timeout does not establish sign-in failure or global downtime. Diagnostic quota/auth classification is not evidence that no tools ran. Never replay an action whose prior execution is uncertain.

## Metadata must not break normal chat

Do not read the proposal store for replies without proposal IDs. If optional proposal lookup fails, preserve the real AI reply, append an accurate system warning and arm no approval. Catch approval-access errors without exposing private diagnostics.

Root atomic saves must not recreate service-owned private state as root-only files. Preserve the proposal state directory's service ownership on JSON and backup, keep 0600, and avoid following symlinks. Test with different UIDs. On a confirmed live mismatch, restore only the exact proposal metadata file ownership while preserving contents/modes; never recursively change customer data. Git Markdown permission errors must not undo durable approval state.

## Verification

Test exact owner wording, ambiguity, expiry/restart, changed plans/status, duplicate approvals, delayed-send cancellation, aliases, normal approval questions, unreadable metadata, root-write ownership and optional documentation failures. Use real subprocess fixtures to test transport/replay boundaries without consuming models.

Before declaring a live repair, run genuine inference under the service account and verify one clearly labelled harmless diagnostic reply in the exact owner chat. Read back exact body/fromMe/ack before any retry. State whether the test was programmatic handler invocation or actual human inbound routing. Apply the repository proposal/approval, Git and guarded-deployment rules; no skill bypasses them.
