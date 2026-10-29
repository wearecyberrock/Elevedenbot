# Assimilis fix checkpoint

This checkpoint publishes VPS source plus the local scan findings. It is NOT an
alpha/beta release and does not certify the code as clean. No release tag exists.

Read REPORT.md first. Fix only the four findings before expanding features:
1. Creator shared-model form shadows api(), so saving raises TypeError.
2. Subscription probe matches the user prompt and does not fail its process.
3. OAuth credential persistence conflicts with the service read-only home.
4. Subscription unit test imports depend on ambient working-directory paths.

The scan was pinned to the main SHA recorded in summary.json. The checkpoint also
includes the previously uncommitted HES negative-scoring implementation and tests;
those changes were outside that pinned scan. Preserve this distinction.

Use offline fixture checks first. Do not run paid inference/subscription probes or
install packages without budget approval. No real credentials, customer histories,
private account databases, or live runtime state are included here.

The original audit evidence remains in the VPS scratch path stated in the report.
Replace scratch-only fixture paths with proper repository-relative test paths when
adding permanent regressions; do not make the tests borrow the live checkout.

Checkpoint-only check: the 6 HES negative-scoring tests passed in a network-disabled
sandbox. This does not clear the four alpha-release blockers. The browser repro
uses fixture-only data and expects the audit source mounted at /audit/source.
