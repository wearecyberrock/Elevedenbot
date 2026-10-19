# P-014: preserve and reconcile VPS / GitHub histories

Owner approved P-014 in the CLI after proposal publication.

## Preserved starting points

- VPS main: `6e619162df88b7cc986523c80f0ffa53dbaade4e`, remote backup branch `backup/p014-server-before`.
- GitHub main: `53f02bc4fe61229778faed63f3bf32e191f57b14`, remote backup branch `backup/p014-remote-before`.
- VPS approval record: `ab6c4c46`.
- Integration merge: `aa0214de`; approval record incorporated by `8d8dca58`.
- Both starting histories and the approval record remain ancestors. No hard reset or force push.

## Integration choices

Preserve VPS Burmonte safeguards, approved business copy, readiness diagnostics, foreground gateway supervision, executable resolution and native provider setup. Incorporate GitHub Eden Apps/Yden Restore and scoped Antigravity fallback, including fail-closed replay rules and owner/group isolation. The shared adapter already includes the VPS health diagnostics; remove its obsolete duplicate CLI transport in favor of the common bridge.

Retain the VPS production service setup, including app EnvironmentFile delivery to the gateway. Do not incorporate the incoming setup code that copies or rewrites profile credentials. No secrets, customer/session files, QR images or other runtime artifacts are part of this integration.

Update stale test fixtures for the shared CLI's chat/oneshot arguments, explicit ECONNREFUSED transport evidence and the private owner wake-word budget. Do not relax runtime replay or permission checks to satisfy old fixtures.

## Verification before publication

- All 18 changed JavaScript files pass `node --check`; setup script passes `bash -n`.
- Integration changes under the application pass `git diff --check` against origin/main. Existing whitespace in imported Yden files is not reformatted.
- Targeted Burmonte sales, customer-service learning, journey, provider setup, Antigravity fallback, CLI transport, chat isolation, dashboard clearance, production readiness, systemd setup, cold start and deployment guard/safety suites pass.
- Eden Apps passes real-browser UI, administrator authorization, traversal rejection and byte-identical SHA-256 download checks for both Windows executables. These checks do not execute the Windows applications.
- Settled-tree full master suite: 64/67 passed. Log: `/root/.hermes/cache/scratch/p014-master-final.log` (temporary runtime evidence, not committed).
- Existing failures reproduced on the unchanged live checkout: partial defense scan incorrectly reported healthy (`test_hermes_hardening.js`), and stale 90,000 JMD pricing expectation (`test_evolution_cycle.js`). Business content is not changed to satisfy that stale assertion.
- God's Eye fusion camera acknowledgement fails in the isolated checkout's headless browser (pins delivered; `failed: [camera]`). Same renderer/fusion source as before; unchanged live checkout passed a separate run. No renderer code changed, and full rendering is not claimed verified by integration.
- Baseline live `/health` and `/ready` returned HTTP 200; readiness explicitly reports `inferenceVerified: false`. Anonymous Eden and Apps APIs return HTTP 401.

## Rollout boundary

Publish only after checking the latest remote remains an ancestor. Before fast-forwarding live main, preserve the incoming-file collisions (six existing untracked source/docs/config artifacts) in a separate private backup, and verify they are byte-identical to the incoming tracked files. Leave unrelated untracked artifacts and all customer/credential stores untouched. Restart only eleveden; verify after ten seconds and check readiness/access boundaries. A source integration does not prove live model inference or actual WhatsApp message delivery.
