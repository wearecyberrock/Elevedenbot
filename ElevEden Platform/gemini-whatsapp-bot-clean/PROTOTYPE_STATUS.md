# EDEN AI PLATFORM — PROTOTYPE: status

Stabilization pass of 2026-10-16 on `main` (app `eleveden-platform` 3.1.0-beta.1, Node 24.16 on Windows 11; the VPS runs Ubuntu). Everything below is what the code and the tests show, not what earlier documents claim. Readiness percentages, valuations and engineering hours in `A_MESSAGE_FOR_ADRIEL_CEO.md` and `VALUATION_AND_SYSTEM_CAPABILITIES.md` are the owner's statements and were not verified here.

Statuses: **PASS** verified by a command or test in this environment · **FAIL** observed failing · **BLOCKED** needs an owner action, access or hardware · **DEFERRED** not attempted in this pass.

## 1. Baseline (what exists)

| Area | What is really there |
|---|---|
| App | One Node/Express process (`index.js`, ~3,000 lines) serving the dashboard, Eden hub, Angel board, Burmonte console, Chappa and Quantgent; Socket.IO for live consoles. File-backed storage under `data/` (outside git). |
| Wha Gwan / Burmonte | `whatsapp-web.js` (unofficial, Puppeteer-driven WhatsApp Web session; `modules/whatsapp/sessionManager.js` adds backoff, heartbeat, session backup and message de-duplication). An official WhatsApp Cloud API client exists (`modules/whatsapp/cloudApiClient.js`, tested offline) but the live connector is the unofficial library. Sales logic: `modules/business/primaryBot.js`, `salesPlaybook.js`, `customerJourney.js`; the script is `knowledge/playbook.md` (29.7 kB), facts `knowledge/business.md`, character `prompts/system_prompt.txt`. |
| Eden’s Angel | `angel/` task board (claim/handoff/review rules, runner with attempt and hourly caps), mounted at `/angel` for administrators; the hub command bar posts to `/api/eden/chat`. |
| Quantgent | `modules/quantgent/` (engine, risk engine, adaptive risk, reconciliation, Deriv client, workstation UI). Paper/backtest paths are tested; live arming was not verified in this pass. |
| Chappa | `modules/chappa-bot/` with Nose (investigation jobs, result contract, dashboard), God's Red Eye fusion (`modules/redeye/`) and the vendored God's Eye View (`../gods-eye-view`, MIT, Bilawal Sidhu) as the 3D map. |
| Providers | `modules/platform/` registry and router: Gemini, OpenAI/OpenRouter adapters in use; an `ollama` adapter for a local OpenAI-style endpoint exists and reports "not configured" without credentials/endpoint. |
| Tests | `tests/run_all_tests.js` registers 51 suites after this pass. |

## 2. Changes in this pass

Security (priority 1)
- Removed the built-in administrator default password (`modules/access/accessService.js`): with no `DASHBOARD_PASS`/`ADMIN_PASSWORD` that login is disabled instead of accepting a value written in code.
- Demo accounts (owner/burmonte/staff, password `123`) are created only with `SEED_DEMO_USERS=true` (tests set it; a server never should).
- Chappa's dashboard unlock no longer falls back to `123`; without a configured value only administrators pass (`index.js`, `verify_chappa_auth`).
- `config/gemini-fallback.env` (a real Gemini key, committed 2026-10-11 in `eea6ead`) is no longer tracked and is git-ignored. **The key is still in git history and must be rotated** (owner action 1).
- Repository root `.gitignore` now ignores the loose `openai_key_for_vps.txt` and `.env` on the Desktop.

Burmonte protection (priority 2)
- `modules/business/configSnapshots.js` + `tests/test_config_snapshots.js`: versioned, sha256-checked snapshots of playbook, system prompt, business facts and hunt playbook under `data/config-snapshots/primary/`. First baseline captured once and never overwritten; a version is recorded before every write from the dashboard editor, approved lessons, applied recommendations and the owner's WhatsApp `learn` command; restores are tenant-scoped, hash-verified, atomic (staged temp files, rename, rollback on failure) and audited (`audit.log`). Restore is a System (administrator-only) socket action; the Burmonte console editor got a "Configuration versions" row with restore buttons.
- `knowledge/baselines/2026-10-15-client-approved/`: the client-approved files (playbook, business facts, hunt playbook, and the system prompt from before the 2026-10-16 "closer" rewrite) are kept in the repository and registered at startup as a restorable **APPROVED** reference version.
- Deviation to decide: on 2026-10-16 the owner asked for a stronger sales character, so `prompts/system_prompt.txt` was rewritten (commit `9e91c2a`) and the Deriv link is now sent on the first reply without an AI call (`68dc815`). The brief says the approved behaviour is the baseline; the approved prompt is one click away in the dashboard ("APPROVED · 2026-10-15-client-approved"). Owner action 3.

Chappa map
- Removed the stand-in "3D viewer" (a canvas drawing with five fixed dots and a fixed caption) that `7889253` had wired in; Chappa now points at the real God's Eye View served by `scripts/start_gods_eye.sh` under `/chappa/viewer/`, framable only by this origin. `modules/chappa-bot/public/nose.js` posts each investigation's fused view (from `/api/chappa/fusion/:id/view`) into the globe through God's Eye's own embed API (`gev:ready` → `gev:view` → `gev:view-applied`) and shows the bridge state in the Map tab. The viewer proxy keeps the last good health answer while re-probing, with longer per-file limits for large textures.

Documentation and UI
- `README.md` rewritten as a quick start (prerequisites, environment table, start/test commands, demo walkthrough, God's Eye, backups/release/rollback). `.env.example` lists every variable the code reads for these flows. Page titles are now "EDEN AI PLATFORM — PROTOTYPE" with "Powered by Eden’s Angel".

Owner requests added the same afternoon
- **Sign-in screen** (`modules/access/public/login.html`): same ids, roles, voice login, intro and form behaviour; new layout and branding ("EDEN AI PLATFORM — PROTOTYPE · Powered by Eden’s Angel"), segmented role control, show/hide password, Caps Lock warning, clearer errors and focus states, presentation picker moved to the footer.
- **One-click Evolve** (Burmonte console → Learning → "Evolve now", administrators): records and analyzes recent chats, runs two adversarial simulations (rotating), runs the Burmonte sales regression in a child process and reports proposals, simulation verdicts, the regression result and the newest configuration versions. Nothing is applied by itself. Approving a proposal now records a version first and re-runs the regression; a failure names the version to restore. Design and next stages, including where reverse engineering (REA) fits and that it is **not** integrated, are in `docs/EVOLUTION_LOOP.md`.

Tests touched: 17 suites received `SEED_DEMO_USERS: "true"` in their access fixture (same accounts as before); `test_platform_ui` accepts the new title; `test_access_and_staff_handoff`'s index.js sandbox gained the two symbols the `learn` command now uses. New: `test_config_snapshots.js`, `test_gods_eye_fusion.js` (skips unless the viewer runs).

## 3. Acceptance checks

| # | Check | Status | Evidence |
|---|---|---|---|
| 1 | Clean checkout installs and starts with documented commands | PASS (start) / DEFERRED (`npm ci` on a fresh clone) | `test_eden_system_boot.js` boots the whole application with provider keys removed (see §4 for the run). `npm ci` was not repeated on a clean clone in this pass. |
| 2 | Authentication and tenant isolation, cross-tenant rejection | PASS | `test_access_and_staff_handoff.js` (routes, cookies, business scoping, owner commands), `test_bot_rbac.js` (role/tool gates; the process prints PASS but does not exit: open handle), `test_platform.js` (budget/isolation/recovery). Socket.IO upgrades require the dashboard login; System events are administrator-only (`index.js` `io.engine.use`, `SYSTEM_SOCKET_EVENTS`). |
| 3 | Burmonte baseline preserved; authorized restore | PASS (module, wiring) / DEFERRED (browser click-through of the new buttons) | `test_config_snapshots.js`: 6 sections incl. tampering, path tricks, cross-tenant refusal, pruning, approved reference. Dashboard restore wired as admin-only socket events. |
| 4 | Wha Gwan test flow persists state, no duplicate sends | PASS (offline) / BLOCKED (live exchange) | `test_session_manager.js` (duplicate-message guard, backoff), `test_burmonte_sales.js` (link on first reply, funnel, follow-ups that respect "going to sleep"), `test_customer_journey.js`, `test_memory_production_path.js`, `test_instant_bot_voice_and_ledger.js`, `test_whatsapp_cloud_api.js`. No real WhatsApp message was sent; pairing needs the owner's phone. |
| 5 | Command-bar request reaches a real permitted handler | PASS (board/runner) / DEFERRED (browser round trip) | `test_angel.js`, `test_angel_runner.js` pass; `/api/eden/chat` exists behind the login. Not driven through a browser in this pass. |
| 6 | UI refresh / reconnect restores state | PASS with caveat | `test_chappa_experience.js` ("asynchronous shared-core restoration") passed earlier today with Chrome but never exits (open handle); `test_nose_ui.js` passes. |
| 7 | Configured adapter returns a real response; absent providers fail clearly | PASS (offline protocol tests) / BLOCKED (local model) | `test_platform.js`, `test_gateway_and_manager.js`, cold start without keys in `test_eden_system_boot.js`. The `ollama` adapter exists; no local endpoint on this machine, so it correctly reports not configured. No live paid call was made. |
| 8 | Quantgent labeled paper cycle; live connector, limits, arming, kill switch checked | PASS (paper/research) / DEFERRED (live connector checks) / BLOCKED (live release) | `test_quant_engine.js`, `test_gateway_and_manager.js`, `test_quantgent_workstation.js`, `test_quantgent_research.js` pass. Upstreams named in `docs/QUANT*.md`: DerivBots/Free-Dbots, HKUDS/Vibe-Trading, NoFxAiOS/nofx, deriv-com/bot, freqtrade/freqtrade, qusong0627/QuantMind (six, not four); "Jev's AI trading model" is not referenced anywhere in the repository and cannot be identified. Broker/account/limits are owner decisions; live arming stays off. |
| 9 | Chappa: one scoped defensive test with evidence | PASS (Nose fixtures, fusion, delivery to the globe) / PARTIAL (pin drawing not confirmed headless) | `test_nose_contract.js`, `test_nose_jobs.js`, `test_nose_ui.js`, `test_nose_phone.js`, `test_user_dataset.js`, `test_redeye.js`, `test_redeye_integration.js`, `test_gods_eye_transport.js`. `test_gods_eye_fusion.js` against the real God's Eye View running natively: the globe loads inside the Nose Map tab, Nose receives `gev:ready` (same origin, from the iframe), fetches Red Eye's fused view for the investigation and posts it with 1 pin (bridge state `sent`). God's Eye's `gev:view-applied` confirmation (camera flight and pins drawn) was not observed in headless Chrome here; see §4. |
| 10 | REA: development access, runtime access, ingestion assessed separately | DEFERRED | No REA integration, MCP client or reference to `morluto/rea` exists in the repository. Nothing was added; the core was left as is. |
| 11 | Injected tool/provider failures don't stop core workflows | PASS (existing tests) | `test_platform.js` recovery/isolation and the keyless cold start. No new fault injection was added in this pass. |
| 12 | Settings, backups, restart, rollback documented | PASS | `README.md` quick start; `.env.example`; `scripts/deploy_cloud.sh` (pull + restart); configuration versions. |

## 4. Test runs in this pass (Windows, Chrome at `C:\Program Files\Google\Chrome\Application\chrome.exe`)

PASS: test_config_snapshots, test_evolution_cycle, test_access_and_staff_handoff, test_platform_ui, test_bot_rbac (no exit), test_nose_ui, test_catalog_lifecycle, test_collective_workflows, test_platform, test_angel_runner, test_angel, test_whatsapp_cloud_api, test_redeye_integration, test_instant_bot_voice_and_ledger, test_customer_journey, test_burmonte_sales, test_memory_production_path, test_quant_engine, test_gateway_and_manager, test_quantgent_workstation, test_quantgent_research, test_eden_system_boot (first run, before the title change), test_session_manager, test_client_registry, test_database_persistence, test_nose_contract, test_nose_jobs (flaky once), test_nose_phone, test_user_dataset, test_redeye, test_gods_eye_transport (after the page-rule fix), test_chappa_experience (PASS printed, no exit).

FAIL / open:
- `test_chappa_runtime.js`: was failing on Windows because it expected the Windows workspace in the folder list, while Chappa on Windows deliberately lists WSL folders. The workspace assertions now apply off Windows only (like the suite's other host checks). PASS.
- `test_gods_eye_fusion.js`: root cause of the earlier failure was the WSL port relay (God's Eye ran inside WSL and WSL stopped responding, `Wsl/Service/0x8007274c`). With God's Eye installed natively on Windows (`npm ci` in `gods-eye-view`, Node 24) the bridge works up to delivery: `gev:ready` from the iframe, same origin, view posted with 1 pin. The viewer proxy itself was load-tested: 114 Cesium files at 24 in parallel, all 200 in 1.6 s. Across five native runs: every run delivered `gev:ready` to Nose; three posted the fused view (state `sent`); one received God's Eye's `gev:view-applied` with one step reported as not completed (which step was not recorded then; Nose now lists failed steps in the Map tab); the last stalled while fetching the fused view, with two Cesium worker files answered 502 under load. So delivery is verified and drawing is not. In this sandbox God's Eye's first restore keeps waiting on outside map/terrain servers that have no internet route here, so readiness and drawing are slow or never finish; on a machine or server with internet this is expected to complete, but it has not been seen yet.
- `test_eden_boot.js` (not registered in `npm test`): was failing because Chappa now opens on its conversation view (the command runner moved to Settings in the 2026-10-15 redesign) and the replay link sits in a collapsed status strip. The test now waits for the conversation view and triggers replay directly. PASS.
- Full `npm test` was not run to completion on this machine: two suites never exit after PASS and the browser suites take minutes each; the runner's per-suite timeout handles it but the whole run exceeds the session's command limit. Run it on the VPS or overnight.

After the sign-in redesign and the Evolve button: PASS `test_dashboard_entry` (32 s; drives the new sign-in page: roles, voice role selection, owner login → `/hub`), `test_platform_ui`, `test_evolution_cycle`, `test_eden_system_boot` (whole app boots with the Evolve code). The Evolve cycle itself was not run end to end here: it calls the configured AI provider and the live simulator, and no provider call was made in this pass.

Earlier rerun after the first fixes (one suite at a time, Chrome present): PASS `test_config_snapshots`, `test_evolution_cycle`, `test_access_and_staff_handoff`, `test_platform_ui`, `test_dashboard_entry` (33 s; it had timed out only while another Chrome job ran), `test_gods_eye_transport`, `test_eden_system_boot` (full application cold start). FAIL `test_eden_boot` (Chappa button, above). `test_gods_eye_fusion`: God's Eye reached `gev:ready` inside Nose; the pin step was not confirmed in this environment (details above).

## 5. Blockers and owner actions

1. **Rotate the Gemini API key** that was committed in `config/gemini-fallback.env` (history since `eea6ead`, 2026-10-11). Put the new key in the VPS `.env` as `GEMINI_API_KEY` **before** deploying this commit: the pull removes the tracked fallback file from the VPS checkout, so without it the Gemini fallback disappears.
2. **Confirm `DASHBOARD_USER`/`DASHBOARD_PASS` are set in the VPS `.env`** (they are set locally). After this commit there is no default administrator password. Rotate the previously shared dashboard password; it is not reproduced anywhere here.
3. **Decide Burmonte's character:** keep the 2026-10-16 "closer" system prompt or restore "APPROVED · 2026-10-15-client-approved" from the Burmonte console (one click, audited).
4. Set `bots.chappa.passwordHash` in `knowledge/multi_bot_config.json` (a value or its sha256) if non-administrators should be able to unlock Chappa; it currently holds a placeholder.
5. God's Eye on the VPS is now automatic: `scripts/deploy_cloud.sh` installs `gods-eye-view`'s packages when missing (or when its lock file changes) and ElevEden starts the viewer with the server, behind its login at `/chappa/viewer/`. Check after the first deploy that the log says "God's Eye View is running for Chappa"; Node 24.14+ is recommended (Vite 6 runs on Node 18+). `CHAPPA_GODEYE_AUTOSTART=false` turns it off.
6. Live WhatsApp verification (pairing, one test lead, follow-up timing) needs the owner's phone and a designated test recipient.
7. Quantgent live release: broker/account/instruments/limits are owner decisions; the connector checks listed in the brief (arming, reconciliation, kill switch, limits) remain to be verified and were not attempted here.

## 6. Known limitations

- WhatsApp runs on an unofficial session library; account restrictions by WhatsApp are a business risk the official Cloud API client would remove (it exists, untested live).
- One application process; file-backed state; `127.0.0.1` listener behind the VPS proxy.
- The playbook contains three identical "AUTO-LEARNED SOP RULE" blocks from 2026-10-08 and prices that differ from `knowledge/business.md` (Starter 40k vs 25k JMD, etc.); the bot uses business facts for prices. Clean-up is a content decision for the client.
- `test_chappa_experience.js` may not exit after passing (an open handle; the stand-in viewer server that kept it alive is gone, so recheck).

## 7. Roadmap (staged, not started)

1. Live Burmonte verification with the owner's phone; move follow-ups/broadcasts to explicit test-recipient lists per tenant.
2. Angel: drive one command-bar request end to end in a browser test; persist task state across reconnects (board already persists).
3. Quantgent: the live-connector checklist from the brief, PAPER/LIVE separation in the UI, server-enforced arming.
4. Local model: configure one Ollama/OpenAI-compatible endpoint and run the existing adapter against it.
5. REA: evaluate `morluto/rea` as a development tool first; a runtime adapter only after that.
6. Official WhatsApp Cloud API for Burmonte once the business account and templates exist.

## 8. Resume notes

Everything in §2 is committed on `main`. To continue: run `npm test` on the VPS (Chromium at `/usr/bin/chromium`) and attach the output here; then items 1–3 of §5 with the owner.
