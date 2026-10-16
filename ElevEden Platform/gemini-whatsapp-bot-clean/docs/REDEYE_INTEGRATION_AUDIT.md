# Red Eye integration audit — 2026-10-16

Audited GitHub main `411d7d3`, including Antigravity's integration commit `9e91c2a`. Scope: verify the quoted fusion, offline-test, deployment and batch-processing claims, then repair reproducible integration failures. No client messages, live scans, trading operations or real viewer launches were used. Unrelated sales files and the pure Red Eye/vendored libraries were left unchanged.

| Claim | Evidence and verdict |
| --- | --- |
| Fusion wired into Nose | Partly implemented. The service called the real library, but appended findings without their derived evidence sources, warnings or updated counts. Fixed by a validated merge that preserves scanner evidence and reports unavailable enrichment explicitly. |
| `/api/chappa/fusion` mounted and working | Mounted, but broken: its callback called nonexistent `nose.service.getScan`. A request against actual `setupChappa` returned HTTP 500 in a sanitized offline fixture. Fixed to use actor-scoped `get`, reject unfinished results with 409, apply the Nose shell-access gate and avoid duplicate derived report findings. |
| Regions and attribution visible | Missing from the previous integration. Added coordinate-derived region text, map credits and explicit GeoJSON, flythrough and Markdown downloads. Source strings render as text. |
| Batch processing implemented | No multi-target submission API or UI. The existing job queue accepts separate one-target requests: default concurrency 2, global running/queued cap 20, per-actor cap 4. The fusion library splits map views into groups of at most 24 pins; this does not collect multiple targets. The Angel task-board batch feature is unrelated. |
| God's Eye source available | Yes: vendored MIT source by Bilawal Sidhu at upstream `6be25595b16491ce01ffd8d81e66921f321ee200`. Region and data-center enrichment read its offline datasets. |
| Working 3D globe/evidence bridge deployed | Unproven and incomplete in app integration. No completed `gev:ready` / `gev:view` / `gev:view-applied` adapter; status truthfully leaves renderer and bridge unverified. Embed requests now use `?embed=1` while preserving upstream framing restrictions. The regular deploy script does not build or install the viewer. |
| EXIF/photo scanning works inside Nose | Standalone library and CLI parsing are tested. The Nose file path still uses signature collection; upload/GPS integration remains unfinished. |
| A Git push proves VPS deployment | No. `scripts/deploy_cloud.sh` pulls the app and restarts it when server files change, but something on the VPS must invoke it. This audit has no authenticated server revision/process evidence. Unauthenticated read-only requests to the supplied VPS on port 3000 timed out; a firewall or private service can cause that, so it does not establish server failure. |

## Verification

`tests/test_redeye.js` checks the pure engine, datasets, EXIF fuzzing, exports, CLI and compatibility with the vendored viewer's own parsers. It does not exercise the mounted host callback, real collectors, rendering or production deployment. The original passing standalone router tests therefore did not detect the HTTP 500.

New `tests/test_redeye_integration.js` exercises actual access middleware, `setupChappa`, the durable Nose lifecycle and all five mounted fusion routes using a synthetic scanner executor. It verifies actor isolation, shell-access denial, pending/unknown/invalid scans, source resolution, consistent counts, idempotent enrichment, nonduplicated Markdown and explicit unavailable-enrichment behavior. Historical display restores the saved fusion evidence without rerunning collectors or rewriting the original record. No external target is scanned.

The Nose UI browser fixture covers region/provenance/credits, hostile markup, deliberate downloads, unchanged frame documents, cancellation/races and 1280/800/390/320-pixel layouts. Viewer transport fixtures check embed-mode identity probes, header/credential isolation, framing denial and bounded responses; they do not claim WebGL or tiles rendered.

The master harness now bounds each suite to 180 seconds by default (`ELEVEDEN_TEST_TIMEOUT_MS`, 1000–900000 ms) and continues after failures/timeouts. On POSIX it kills only the timed-out suite's own process group; on Windows it bounds the direct child. HUD fixtures now clean up even when Chromium cannot launch. Synthetic pass/fail/hang tests confirmed continuation and owned-process cleanup. Missing-browser HUD exits promptly and a real Chromium run passes.

Final verification: **47/47 registered suites passed**, exit 0, in a sanitized disposable app copy with `/usr/bin/chromium` and provider credentials removed. This includes all five suites named in the claim, the new mounted-route regression, Nose contracts/jobs/UI, Chappa Windows/cloud compatibility, application cold startup and HUD. After the final unavailable-history guard, the affected mounted integration and Nose job suites were rerun and passed.

The first full run completed 44/47. Its failures were diagnosed and corrected:

- `test_angel_runner`: a real Linux Stop all/disable defect passed a PID-only object to a helper calling `.kill()`. The helper now signals the validated owned PID. Tests confirm actual process termination for Stop all, disabling and timeout, and always clean up fixtures.
- `test_eden_speed_and_output`: `compression` was already declared in the lockfile but missing from this cloud machine. A frozen `npm ci` refreshed dependencies with a writable `/tmp` cache; no manifest or lockfile was changed.
- `test_command_reference`: an obsolete assertion expected the previous CHAPPA identity instead of the user's shared E.D.E.N. identity. Updated that expectation and verified the accessible canvas label; retained the behavior/permission/navigation checks.

The saved environment draft's install/start instructions were also corrected from the old project folder to `ElevEden Platform/gemini-whatsapp-bot-clean`, with the tested writable-cache dependency command and isolated credential-free validation workflow. Saving that draft does not publish an environment snapshot or deploy the VPS.

## Remaining work

1. Build/configure the vendored viewer as a separate production service, implement the acknowledged bridge and verify it in a real browser on the deployed host (T-010 and remainder of T-009).
2. [COMPLETED] Bounded actor-scoped batch submission (`/api/chappa/nose/scans/batch`) and comma/newline parsing implemented within queue limits.
3. [COMPLETED] Pure JS EXIF parser wired into Nose file investigations with verified GPS entity attachment.
4. Verify the server's deployed Git revision, service restart and authenticated routes from a reachable machine. Offline tests cannot establish those facts.
