# Chappa repair: Claude CLI pickup

Historical repair evidence below. The later owner-workstation completion (authorized Nose, clean offline globe and 12-hour time editor) is documented in `../osint/INTEGRATION.md`; its current capabilities supersede the earlier unmigrated OSINT status.

This repair continues the interrupted Chappa work without claiming that all Vigil capabilities, Nose, or the geographic 3D viewer have been completed.

## Implemented and exercised

- The extra chat persona/form is replaced by **Activity & chat → Continue with Assimilis**. It uses the existing native account chat, does not select a different model, does not copy or send a draft, and keeps case/request activity visible.
- The capability catalog reaches the page through the owner API. Typed boolean controls dispatch fixed CLI arguments; missing prerequisites and unimplemented integrations remain unavailable. Built-in MITRE tagging is not a pretend switch.
- Capability preferences for triage, approved fixes, alert imports and workflow-guided analysis are enforced at execution, not just drawn as buttons. They do not elevate the selected execution mode.
- Merely observing an unfamiliar SSH login no longer adds its address to the trusted baseline. Explicit approval is required. Stable finding identities prevent repeated observations creating duplicate alerts.
- Failed/unreadable sensor inputs are unknown, not clean. They cannot clear existing findings. Partial host checks only resolve categories actually observed. Missing audit tools do not count as a clean audit.
- Triage cache identity includes severity and evidence, so a changed attack is not represented by an old verdict solely because its finding ID stayed the same.
- Web probes receiving HTTP success are not described as refused. Query strings/fragments are stripped from stored path examples. An HTTP success is a reason to inspect, not proof of disclosure.
- Independent alert imports no longer overwrite each other's first rows. The alert identity is namespaced and hashed from source/external identity or canonical input content.
- God’s Red Eye links to the existing authenticated live infrastructure graph. The graph includes the scheduled checks, sensor watcher, case store and source-reviewed data paths. No coordinates, live person locations or geographic findings are invented.

## Watcher boundary

The watcher runs `assimilis-sekki watch --no-triage`: read-only SSH/web/certificate observations, findings, case notes and activity records. It does **not** invoke a model, send WhatsApp messages, apply fixes, enable full control or change the owner's three scheduled check times. The service restricts writable paths, masks selected credential and legacy/control-plane paths and has CPU/memory/time/process limits. These are mitigations, not a claim that code is harmless. The existing scheduled triage/reporting path is separate.

## Evidence and limitations

The focused isolated suites passed: 41 Sekki tests, 14 WebUI API/map tests and 16 browser contracts, including mobile bounds, drafts, owner approval confirmation and unchanged model selection. Fixtures are not production attack evidence or a live provider test. Copied upstream files were compared against Vigil fork commit `d09e363cda66dd1ae094fb92306be6da8a6de4d8`: 2,158 matched, with no mismatches. Apache-2.0 license/notice files remain present.

An attempted independent reviewer failed at provider budget admission and did no work. No independent review approval is claimed. No live model inference, WhatsApp delivery, offensive operation or customer-site scan is established by these tests.

Nose authorization/case workflow, geographic 3D God’s Eye migration, full Vigil workflow-executor parity, external SIEM/EDR/feed connectors and Sigma integration remain unfinished. `pip-audit` is not installed in the current Sekki environment and remains unavailable rather than being auto-installed. Malgent stays locked.

## Access and execution completion pass

See `ACCESS.md` for the implemented mode matrix and explicit limits. The final focused suites passed **46 Sekki backend tests, 16 API/map tests and 18 browser contracts**, with networking disabled and a nonroot identity. New regressions cover automatic triage/workflow Control downgrades, exact owner confirmation before analysis dispatch, manual-check failure/completion readback, schedule activation failure/rollback, protected management ports and post-command verification pending. No live security fix or owner preference change was used as a test.

The capability catalog now has a real case-level workflow-analysis launch path in the owner console/API, with enabled-preference and catalog validation. Successful process creation is reported as started, not completed inference. Results are recorded separately in Activity. Automatic analysis cannot inherit `--yolo`; Full remains instruction-based read-only, not an OS sandbox. Existing request-mode expiry and queued-request downgrade behavior are retained and tested. Full-control expiry does not kill an already-running process; Activity is not a complete command audit. The UI now states those limits rather than promising them away.

A second independent review attempt also failed at the same provider-budget admission wall before reviewing. These are self-tested changes, not independently approved. No live model inference or message delivery is claimed.

The legacy geographic viewer build was inspected, not promoted. Its own license identifies non-commercial third-party datasets and separately licensed data/models; the MIT source grant does not cover those assets. Nose migration and a compatible-data viewer rebuild remain blocked/incomplete. The OSINT card now labels migration blocked; the infrastructure graph remains a separate available tool.

Source publication uses an isolated worktree based on freshly fetched `origin/main`, preserving the serving `deploy` checkout and unrelated dirty files. The scoped commit contains the repair delta, not another wholesale import of the already-committed Vigil copy or unrelated Quantgent work. Publication, main-branch merge and deployment are separate states.

## Recovery

Scoped pre-repair UI/API/core copies and a private SQLite backup are in `/opt/assimilis-reviews/chappa-repair/`. Never reset the owner's modes, schedules, cases or baselines to test recovery. Stop/disable the new watch timer before reverting its adapter. Restore only affected files; preserve unrelated dirty-tree work and the original Vigil source. Keep the serving checkout on `deploy`; a local repair is not a merge or push to `main`.
