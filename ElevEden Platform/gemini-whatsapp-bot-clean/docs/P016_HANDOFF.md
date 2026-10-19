# P-016 checkpoint and continuation

## Published and deployed source

- `9f1c0c7d`: reconciled VPS and GitHub histories, retaining both sides.
- `15c68b34`: Betta File Explorer primary title, browser title, download filename and instructions; legacy paths/URLs retained.
- `8bf963a0`: context-bound owner `Eden yes`, explicit proposal IDs, truthful state/error messages and invocation-backed AI/transport labels.
- `010eaeaac8542847f855ad538ca409a3841039ca`: repair the live proposal-access regression and preserve service ownership on privileged proposal writes.

At the checkpoint, live application source and remote main both contain the last code revision. Original histories remain on remote backup/p014-server-before and backup/p014-remote-before. Do not hard-reset production to an older snapshot.

## WhatsApp behavior

Private-owner `Eden yes` approves only the exact proposal most recently presented by a successful same-chat system confirmation. Context expires after ten minutes, is invalidated by cancellation/reset/newer requests, and is not restored after restart. Missing/ambiguous/expired context asks for an explicit ID. Pending status and plan revision are rechecked before approval persistence. Verified self-chat phone/LID aliases share mode and approval state. Groups cannot approve or inherit owner tools.

Reply labels distinguish Hermes HTTP, direct Hermes CLI, CLI transport fallback, Antigravity backup, non-AI system responses and system errors. They establish the answering route, not the actual model identity. P-013 runtime model-name labeling remains pending and is not implemented by P-016.

## Live regression root cause and repair

The production application runs as `eleveden`, not the root coordinator. A genuine diagnostic under its actual systemd EnvironmentFiles returned the expected marker through Hermes HTTP. The newly added unconditional post-reply proposal lookup then failed because root CLI writes had recreated the proposal JSON and backup as root-owned 0600 files. This discarded valid AI output and produced System error.

Restored ownership of only the proposal metadata JSON, its backup and proposal Markdown to the owner/group of the application data directory. No contents were written, modes were preserved, and no recursive ownership change was performed. JSON and backup remained 0600. Customer/session/credential files were not modified or published.

The source now skips proposal-store access when there are no proposal identifiers. An unavailable optional approval lookup preserves the actual AI reply with a separate system warning and arms no approval. Approval-access exceptions are handled safely. Root proposal saves assign JSON/backup ownership to the state-directory owner, using file descriptors and no-follow semantics. Optional Git Markdown EACCES/EPERM cannot undo an already-persisted approval.

## Verification and its limits

- Full immutable-tree test at `8bf963a0`: 65/67 suites passed. Existing failures: partial defense scan incorrectly treated as healthy in test_hermes_hardening.js, and stale 90,000 JMD pricing assertion in test_evolution_cycle.js. Both previously reproduced on unchanged baseline; do not alter approved business copy to satisfy the stale assertion.
- Final `010eaeaa`: focused chat/approval, real HTTP/CLI/backup subprocess fixture, Hermes brain/proposals, dashboard clearance, cold-start, live guard and deployment safety suites passed. Added ownership/private-mode, unreadable metadata, safe approval denial and read-only Git-documentation regressions. The entire master suite was not rerun for this final focused follow-up.
- Independent review exposed cancellation/delayed-send, LID cmdshut and ordinary-question parsing defects; all were reproduced and regression-tested before deployment.
- Actual service-user handler diagnostic after final deployment used real Hermes inference and the existing connected WhatsApp client. Exact outgoing reply: `[Eden] [Hermes] Automated self-test: EDEN_CHAT_DIAGNOSTIC_OK.` Read back in verified self-chat with fromMe=true and acknowledgement 3. Initial phone-key lookup missed the LID alias; no duplicate message was sent. This was a programmatic handler invocation, not a fresh inbound human turn.
- After guarded restart, /health and /ready returned 200, both WhatsApp channels were ready, and NRestarts was zero. Readiness's inferenceVerified=false remains a structural endpoint field, not a record of the separate diagnostic.
- No Windows binary was rebuilt or executed on Linux. Apps tests verify real-browser UI, authorization, filenames, hashes and downloaded bytes.

## Known unfinished work

- P-013 model identity labels, P-010 selected CLI/WhatsApp continuity and P-011 coordination/network changes remain separate tasks/proposals. Do not assume an older approval chat implemented them.
- Pre-existing WhatsApp git-sync command still uses a hard reset. It was outside P-016 approval/error scope and was not used for deployment. Do not recommend it; use the guarded deploy script. Repair it under a scoped owner-approved change.
- Existing partial-scan health and stale evolution-pricing assertions remain unresolved.
- Ask the owner to send a fresh harmless wake-word message to verify the newly deployed live inbound path, rather than replaying an action or manufacturing an approval.

## Durable workflow notes

Repository copies of the deployment and WhatsApp reliability procedures are in docs/skills/. Active user-local Hermes skills remain in the default profile; these documents do not install hooks, alter other profiles or automatically configure other agents.

Unrelated untracked hi.txt and a live QR image were excluded. Never include credentials, customer data, session stores, local board state, dependency symlinks or QR artifacts in a checkpoint commit.
