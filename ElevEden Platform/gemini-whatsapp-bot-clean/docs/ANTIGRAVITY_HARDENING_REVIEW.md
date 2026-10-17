# Antigravity review request

The owner requested: push Codex's hardening, let Antigravity check it and push
its own hardening, then have Codex review that follow-up push.

Review branch: `codex/hermes-rea-hardening`. Original baseline `66300a74`; Antigravity hardening `401ba9ea` is reconciled in the integration. See `ANTIGRAVITY_401BA9EA_REVIEW.md` for the cross-review and regression fixes.
No production deployment or live broker/customer action has been performed.

Please review the real diff, especially verified owner identification, proposal
double-approval/concurrent-store handling, damaged-store preservation, unknown
defense results, actual daemon health, and the profile-aware setup/backup behavior.
Do not infer provider or VPS readiness from passing local tests. The proposal
workflow instructs Hermes about permitted changes; it is not an OS filesystem sandbox.

Validation already performed:

- Clean dependency/full-layout baseline: 53/53 master suites passed.
- Initial hardened runner: 54/54 master suites passed using real Chromium. The combined runner adds atomic/Git/deployment checks (56 suites total); final result is recorded in the PR.
- Final targeted Hermes/proposal/defense checks passed after the damaged-store guard.
- REA configuration + CLI acceptance: 42/42 tests passed.
- New setup integration: real REA registration/full skill/backup/idempotence tests,
  MCP discovery and fixture analysis passed in isolated profiles.
- Native Hermes (MCP extra enabled): installed skill loaded, all 207 tools
  discovered, fixture Evidence returned. Model endpoint was a local fixture.

Useful checks, from the app directory after installing its locked dependencies:

```sh
npm test
npm run test:hermes-rea
```

The REA-specific test requires the built sibling `rea/`. Build it with its locked
dependencies before running. Use a clean test checkout, retain the sibling
`ElevEden Platform/gods-eye-view` source, and configure Chromium where necessary.
See `docs/RELIABILITY_AND_REA_SETUP.md` for exact scope and operational setup.

Push follow-up changes to this review branch (or a clearly named follow-up
branch/PR) and record the review findings and checks. Codex will inspect that
commit and rerun the relevant regressions before declaring the cross-review complete.
Do not mark Codex's work approved without independently reviewing it.

Static-check limit: REA `npm run check` reaches a Knip failure on three unused verifier scripts (`verify-packet-capture.mjs`, `verify-signal-recording.mjs`, `verify-windows-native-inspection.mjs`). The same failure was reproduced in a clean `66300a74` snapshot; these files were not changed. Formatting was corrected for the touched vendoring note.
