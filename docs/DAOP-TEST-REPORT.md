# DAOP Phases 6–8: test report and what's needed (deliverables 4 and 5, 2026-11-16)

This report covers the DAOP 6–8 work from Darnell's task (`plans/pending/2026-11-16-DAOP-PLAN.md`, item 8.8). It
lists only what actually ran, on Darnell's MacBook Air (M2, macOS), on 2026-11-16 and 17. Nothing was run on the VPS
from here: there was no SSH, by rule. GitHub Actions is blocked by billing, so every PR's CI checks are red without
having run.

## The work, PR by PR
All are draft PRs, each stacked on the one before. #32 is merged; Shakir deployed the commits of #33–#35 to the VPS
on 2026-11-17.

| PR | What | Its doc | VPS step |
|---|---|---|---|
| #32 | The roadmap: Phases 6–8 rewritten (deliverable 1) | `docs/DAOP-PHASES-6-8.md` | — |
| #33 | 8.1: one token file for every screen and platform | `docs/DESIGN-SYSTEM.md` | 30 |
| #34 | 6.3/8.3: the helper's voice orb in the World | `docs/DESIGN-SYSTEM.md` | 31 |
| #35 | 6.4: the phone link's guardrails in the core | `docs/PHONE-LINK.md` | 32 |
| #36 | 6.4: the World's phone panel and the kill switches | `docs/PHONE-LINK.md` | 33 |
| #37 | Phase 7: a brain layout that scales | `docs/BRAIN-VIEW.md` | 34 |
| #38 | Phase 7: drawing measured, the cap raised to 1,000 | `docs/BRAIN-VIEW.md` | 35 |
| #39 | Phase 7: memories you can open and find | `docs/BRAIN-VIEW.md` | 36 |
| #40 | 8.2: screens onto the tokens, the four contrast fixes | `docs/DESIGN-SYSTEM.md` | 37 |
| #41 | The security pass: five fixes in our own code | `docs/SECURITY-PASS.md` | 38 |
| #42 | Voice typing from OpenWhispr (MIT), in the desktop app | `NOTICE.md` | 39 |
| #43 | The productivity pass | `docs/PRODUCTIVITY-PASS.md` | 40 |
| #44 | 8.7/6.5: the Main Object's Agents view, spend per agent | `docs/MAIN-DASHBOARD.md` | 41 |
| #45 | Quantgent, software only | `docs/QUANTGENT-PASS.md` | 42 |
| #46 | Updates: automatic, ask first or by hand (deliverable 2) | `docs/UPDATES.md` | 43 |
| this | This report (deliverables 4 and 5) | — | — |

The VPS steps are in `plans/pending/2026-11-15-VPS-AGENT-DO-THIS.md`.

## Deliverable 4: the test report

### Summary
| Area (8.8) | Result |
|---|---|
| Unit and integration: the core service (`webui/`) | **Ran,** the whole suite: 21,472 passed. The 328 failures and 110 errors are older than this series, except one test that fails only in the full run; it passes on its own, and the series didn't touch its code. |
| Unit: the desktop app and its helper | **Ran.** 90 of 90 passed, after the app's packages were installed (2026-11-17). |
| Unit: Quantgent's offline tests | **Ran** for the three that need no packages: all passed. The rest need packages that aren't installed. |
| The design tokens | **Ran.** Every generated file matches `design/tokens.json`. |
| The World in a real browser | **Ran,** in the desktop app's browser pane, with each slice. |
| End to end: Docker on a clean Linux VPS | **Untested.** There's no Docker on this Mac, no clean VPS, and no SSH. |
| End to end: the macOS app | **Partly ran** (2026-11-17): the smoke test, start-up time, the tray's Updates menu and the eye's states, on this Mac. **Untested:** voice typing and `npm run e2e` (see below). |
| End to end: the Windows app | **Untested.** There's no Windows PC. |
| End to end: the phone (simulator or emulator) | **Untested.** There's no Android SDK or full Xcode, and the phone apps aren't written yet. |
| Phone control | **Ran in the core's unit tests** (permissions, confirmations, kill switch, audit). **Untested** on a phone. |
| Sync (offline on the phone, then the desktop) | **Untested.** It isn't built yet (6.2). |
| Visual: every screen on every platform | **Partly.** The World was checked in the browser pane; the desktop and phone weren't run. |
| Security: pairing, revocation, refusing an unpaired device | **Ran in unit tests.** On the live VPS, Shakir's deploy recorded the phone link refusing a call with no token. |
| Performance | **Partly.** The World's start and the brain's drawing were measured here. The VPS and the phone weren't. |

### Unit and integration tests

**The core service: `webui/`, the whole suite.**
* **Command:** `pytest tests --continue-on-collection-errors`, at the top of the stack (this branch, on #46).
* **Result:** 21,472 passed, 532 skipped, 328 failed and 110 errors, in 24 min 42 s.
* **Were the failures already there?** The 208 files with a failure or error were run again on `main` at `93fc68b1`,
  the commit this series starts from. 436 of the 437 failing tests fail there too.
* **The one that doesn't:** `test_workspace_upload.py::…test_zip_extracts_to_workspace_root_when_no_subpath`.
  * It failed only in the full run, on a file another test had removed. Run on its own, the file passes (27 of 27).
  * This series didn't change the upload code.
* **What the older failures are:**
  * **Most read the classic web UI, retired in `eca43c06`** (`static/index.html`, `static/outline.js`,
    `static/extension_settings.js`). That's 94 files that can't load, and about 170 more tests.
  * **Others expect the old Hermes wording, locale keys or chat scripts** that have since changed.
  * **6 read the VPS path `/opt/assimilis`.**
  * **A few depend on this Mac:**
    * two memory-socket tests hit macOS's socket path limit under the long temporary folder used here;
    * a file-permission test;
    * a missing terminal launcher;
    * a package build.

**The World's test files**, run with every slice. These are the 37 files that read `assimilis-notes.js`, plus each
slice's new file:
* **Result at #46:** 307 passed, 2 skipped, 5 failed.
* **The same 5 fail without these changes:**
  * four harnesses read the VPS path `/opt/assimilis/...`;
  * `test_world_manager.py` reads Linux's `/proc`.

**New tests in this series**, each passed when its PR went up:

| PR | New tests |
|---|---|
| #33 | `test_design_tokens.py`: every generated file is up to date, the brand colours match AGENTS.md, text pairs meet AA, the World takes every colour from the tokens, and the proposed violet stays unused until Shakir agrees |
| #34 | `test_world_voice_orb.py`: an idle orb schedules no frames, it follows the mic, the voice and the brains, and the World and the desktop share one eye file |
| #35 | `test_phone_link.py`, 9 tests: pairing approved on the phone, sealed messages, capabilities off by default, confirmations, audit, kill switch, revocation, refusing an unpaired device |
| #36 | `test_world_phones.py` and desktop link tests: the phone panel and the kill switches |
| #37 | `test_brain_layout.py`: small galaxies are computed exactly as before, large ones stay close to the exact forces (1.7% measured), and the force law is still Coulomb |
| #38 | The 1,000-leaf cap matches the measurement, and the benchmark page still fits the code |
| #39 | `test_brain_memories.py`: entering a memory store and searching the brain |
| #40 | `test_hardcoded_colours.py`: the colour counts can only go down, and the four contrast pairs pass AA |
| #41 | 5 security tests: handler strings escaped, a desktop risky action, device tokens bound, keys never in plain text, colours checked |
| #42 | `voicetype.test.js`, 6 tests |
| #44 | `test_world_main_dashboard.py` (8 tests) and 2 usage-ledger tests |
| #45 | `test_world_quantgent_card.py`, 8 tests |
| #46 | 4 desktop update tests and `test_world_update_notice.py` (4 tests) |

**The desktop app** (`components/assimilis-desktop`, `node --test test/*.test.js`):
* **Result:** 90 of 90 passed (2026-11-17), after `npm ci` with Darnell's yes. The test that failed before,
  `brain.test.js`'s "Claude path", talks to a local stand-in server with a dummy key, not to Anthropic.

**Quantgent** (`organelle/quantgent`):
* **Passed:** `deriv-modern.test.js` (9), `live-readiness.test.js` (4) and `test_quant_engine.js`.
* **Not run:** `service.test.js`, `markets-multiplier.test.js`, `ultimate-bot.test.js`, `test_quantgent_research.js`
  and the browser tests. They need `express`, `ws` or `puppeteer`, which aren't installed.
* **Credentials tests:** these weren't run here, because the task file keeps broker tokens off this Mac.

**The design tokens** (`node design/build_tokens.mjs --check`): every generated file is up to date.

**Not run:** the controlplane's tests (`controlplane/tests`, 81 files). This series didn't touch the controlplane.

### End to end on every target
| Target | Status | Why |
|---|---|---|
| Docker on a clean Linux VPS | Untested | There's no Docker on this Mac, no clean VPS, and no SSH. The existing `deploy/docker/Dockerfile` and `dist/vps/install.sh` weren't changed or run in this series. |
| The macOS app | **Partly ran** (2026-11-17) | Electron 45.3.2 from the lockfile, with a throwaway settings folder, no sign-in, no key and no link to the VPS. Results in "The macOS app, run" below. Voice typing and `npm run e2e` are untested. |
| The Windows app | Untested | There's no Windows PC. The signed installer also needs a certificate and CI. |
| Android, on an emulator | Untested | There's no Android SDK or emulator. The companion app isn't written. |
| iPhone, on a simulator | Untested | There's no full Xcode. The App Intents aren't written. |
| The World in a browser | **Ran**, every slice | The desktop app's browser pane, from a static server, so API calls fail by design. Checked at desktop width and 375 px, in dark (and light where it changed), with no script errors. |
| The live VPS | Not run from here | Shakir's deploy of #32–#35 (main 9ebdbd48) recorded 42 Python and 12 desktop tests passing there, `nginx -t` OK, and the phone link refusing a call with no token (401). Steps 30–43 list what to check for each PR. |

### Phone control
* **Ran:** the core's guardrails are covered by unit tests (`test_phone_link.py`, and #36's tests):
  * every capability starts off, and only the phone can switch one on;
  * sends, calls, payments, deletes and posts wait for the owner's yes, and Full Auto doesn't skip it;
  * every action is in the audit log (summaries only);
  * the kill switch cuts access at once, from the World, the desktop or the phone, and only the phone can undo it.
* **Untested:** every capability on a real phone, with its permission on and off.
  * The Android companion app isn't written, and there's no SDK here to build it.
  * Its required always-visible notice ("the agent has access") is specified in `docs/PHONE-LINK.md` but not built.

### Sync
**Untested.** Offline editing on the phone and reconciling with the desktop (6.2) isn't built yet.

### The macOS app, run (2026-11-17)
`npm ci` in `components/assimilis-desktop` (295 packages from the lockfile, 413 MB with Electron's binary; Darnell's
yes). Run with a throwaway `--user-data-dir`, so nothing was saved in `~/Library/Application Support`. No account
sign-in, no API key, no device token, so the app never contacted the VPS.

| Check | Result |
|---|---|
| Smoke test (`electron . --smoke-test`) | **Passed:** `{"smoke":"ok","buddy":true,"mode":"eye","tray":true,"setup":true}` |
| Start-up, launch to the windows loaded | **1.3–1.9 s** over three runs (time to the smoke line, less its fixed 4 s wait). Quitting then took about 10 s, which is worth a look. |
| The tray's Updates menu | **Works.** The submenu reads "Version 0.1.0", "Check for updates now", then the three modes with Install automatically ticked. Choosing "Ask me before updating" and then "Only when I check" saved each mode and moved the tick. "Check for updates now" wasn't clicked: with no server set it has nothing to ask. |
| The eye's states | **Work.** Driven through the app's own channels: calm, thinking, listening and speaking each set the right state and look different (window captures checked by eye). |
| The eye when calm | **Draws all the time:** 179 frames in 3 s (about 60 a second) with the cursor still. That's by design (the calm eye is a slow orbit; only the World's orb draws once and stops), but it costs CPU and battery. A lower frame rate when calm is worth a decision. |
| Voice typing | **Untested.** It needs macOS Microphone, Input Monitoring and Accessibility permissions for the app, which only Darnell can grant. With those, test it into a window the tester opened, not one Darnell is using. |
| `npm run e2e` | **Untested.** It needs Playwright, which isn't one of the app's packages and wasn't approved, and Xvfb, which is Linux only. It also captures the screen, which needs the Screen Recording permission. |

The checks ran from a small preload outside the repo (`electron -r <preload> .`), which read the tray menu and sent
the eye its states.

### Visual
* **Checked:** each slice's World screens in the browser pane, at desktop width and at 375 px:
  * the orb;
  * the phone panel;
  * the brain;
  * the Main Object's Agents view;
  * the Quantgent card;
  * the update notice.
* **Saved (8.8):** the screenshot set in `docs/screenshots/` (`docs/DESIGN-SYSTEM.md`, Screenshots). Not in it: the
  phone apps, the desktop app's own windows, and a World with data.
* **Off-brand or not on the tokens yet** (`python3 design/colour_report.py`):
  * the World's styles: 128 hard-coded colours. Most are the Settings skins and the code editor's syntax colours.
  * the World's script: 85;
  * the classic stylesheet: 419. It's now used only by `share.html`.
  * the desktop pages: 9;
  * other pages: 80.
* **Purple:** AGENTS.md has no purple. The proposed violet is unused until Shakir agrees.

### Security
* **Ran, in unit tests:**
  * pairing (approved on the phone, a one-time 10-minute offer, a 6-digit check code);
  * token revocation;
  * refusing an unpaired device;
  * device tokens bound to their device;
  * #41's five fixes.
* **On the live VPS:** the phone link refused a call with no token, as recorded at Shakir's deploy of #35.
* **The threat model:** Grim Prompter ran read-only on the repo. Its output stays out of git. The summary and the
  items for Shakir are in `docs/SECURITY-PASS.md`.
* **Not covered:** see that doc's "Not covered" list. Strix and `hackingtools/` weren't run, by rule.

### Performance
| What | Measured | Where |
|---|---|---|
| The World's first paint | 0.36 s, from a local server (the floor; no network time) | `docs/PRODUCTIVITY-PASS.md` |
| The World's first download | about 1.5 MB → about 400 KB with compression (needs VPS step 40) | `docs/PRODUCTIVITY-PASS.md` |
| The brain's layout | 5,000 dots: 49.4 → 13.2 ms per step | `docs/BRAIN-VIEW.md` |
| The brain's drawing | 1,000 leaves: 2.2 ms per frame (p95 3.3 ms), settled in 0.5 s | `docs/BRAIN-VIEW.md` |
| Quantgent's card | about 140 KB → under 2 KB per 4-second poll, none while hidden | `docs/QUANTGENT-PASS.md` |
| Start-up of the desktop app | 1.3–1.9 s from launch to the windows loaded (three warm runs, this Mac) | This report, "The macOS app, run" |
| Idle CPU and RAM on the VPS | Not measured: no SSH | — |
| Battery on the phone | Not measured: no phone app | — |

### Failures and errors, all from before this series
* **5 World tests** read VPS paths (`/opt/assimilis/...`) or Linux's `/proc`. They pass only on the VPS.
* **94 test files can't load,** and about 170 more tests fail, because they read the classic web UI retired in `eca43c06`.
  They fail the same way on `main` before this series.
* **`test_bugfix_sweep.py`**'s boot-storage check fails without these changes too (seen in #43).

## Deliverable 5: what couldn't be done, and what's needed

### Not done in this series
| Item | Why |
|---|---|
| The Docker image and install script, tested | There's no Docker here and no clean VPS. The existing files weren't changed. |
| A signed `.dmg` | It needs the Apple Developer Program, and CI (blocked by billing). |
| A signed Windows `setup.exe` | It needs a Windows signing certificate, and CI. |
| Phone builds (the Android companion, the iPhone App Intents) | Not written: there's no Android SDK or full Xcode to build or test them. The core's guardrails are done (#35, #36). |
| Sync between devices (6.2) | Not started. Linking exists (the device link), but offline edits don't reconcile yet. |
| The orb at the centre of the brain | Next brain slice (`docs/BRAIN-VIEW.md`). |
| Every screen on the components (8.2) | The first slice moved the desktop pages and four contrast pairs. The colours left are counted above. |
| Branding on every surface (8.4) and the accessibility pass (8.5) | Not audited beyond the four contrast fixes. Keyboard and screen-reader checks are still to do. |
| The design system doc's screenshots (deliverable 3) | The doc has tokens and components, but no screenshot set yet. |
| Spend per account | It waits on per-account sign-in (Phase 1). |
| Playwright end-to-end tests | Playwright isn't installed. |

### What's needed from Darnell
Nothing below has been installed, bought or signed up for. Sizes are approximate; check each download page on the
day.

**Installs on this Mac** (each needs your yes):

| Install | About | Unblocks |
|---|---|---|
| ~~The desktop app's packages~~ | Installed 2026-11-17 with Darnell's yes (413 MB) | Done: see "The macOS app, run" |
| Quantgent's packages (`npm install` in `organelle/quantgent`: express, ws, puppeteer with its Chromium) | 300–500 MB | Quantgent's service and browser tests here. They can run on the VPS instead (step 42). |
| Docker Desktop, or Colima with the Docker CLI | 0.6 GB download, 2+ GB on disk | Building and running the Docker image and install script on this Mac (still not a clean VPS) |
| Android Studio with the SDK and one emulator image | 1.3 GB download, 8–10 GB on disk | Building the Android companion and testing it on an emulator |
| Full Xcode with an iOS simulator | 3 GB download, 12+ GB on disk, plus about 7 GB for the simulator | The iPhone app's App Intents, on the simulator |
| nginx (Homebrew) | about 10 MB | `nginx -t` on the site config here, before the VPS |

This Mac had about 57 GB free when this was first drafted. Docker, Android Studio and Xcode together would take about
half of it.

**Accounts and purchases:**

| Need | About | Unblocks |
|---|---|---|
| GitHub Actions billing fixed | — | CI on every PR, CI-built installers, and releases the update flow can find |
| Apple Developer Program | $99 a year | Signing and notarizing the `.dmg`, the iPhone app, TestFlight and push notifications |
| A Windows code-signing certificate (Azure Trusted Signing, or an OV certificate) | about $10 a month for Trusted Signing; certificates vary | The signed Windows installer |
| Google Play Console, if Play is chosen | $25 once | Publishing the Android app on Google Play |
| A clean Linux VPS for one test run | a small paid server | The Docker end-to-end test |

**Devices:** an Android phone, an iPhone (with a Mac for iPhone Mirroring), and a Windows PC. These are for the
real-device tests that a simulator, an emulator and this Mac can't cover.

Rust isn't needed: nothing here builds Tauri or the Roamies fork.

### What's needed from Shakir
**To run on the VPS:** steps 30–43 in `plans/pending/2026-11-15-VPS-AGENT-DO-THIS.md`. They include Quantgent's own
tests (step 42) and a real new version reaching an open World (step 43).

**Decisions:**

| # | Question | Where it's explained |
|---|---|---|
| 1 | Roamies: this task re-implements it as an Assimilis helper. Keep the plugin path from the fork as an option, or drop it? | `docs/DAOP-PHASES-6-8.md`, question 1 |
| 2 | Purple: may AGENTS.md section 6 add one purple accent for the helper and the brain? | question 2 |
| 3 | "Jarvis": keep the name in a paid product (a trademark check is advisable), or name the voice ourselves? | question 3 |
| 4 | The 11 Settings skins: keep them as themes generated from the tokens, or remove them? | question 4; `docs/DESIGN-SYSTEM.md` |
| 5 | ~~Full Auto never covers the phone's sends, calls, payments, deletes and posts. Confirm?~~ Answered 2026-11-17: Full Auto on the phone is an option, switched on only at the phone, and covers them. Built in `api/phone_link.py` | question 5; `docs/PHONE-LINK.md` |
| 6 | The brain: a lower minimum zoom (about 0.1×), or a tighter layout, so 1,000 dots fit on screen? Labels only when zoomed in? Merge the Eden Knowledge Graph? | question 6; `docs/BRAIN-VIEW.md` |
| 7 | Android distribution (with Darnell): Play with its accessibility declaration, a direct APK, F-Droid, or managed devices? | question 7 |
| 8 | The VPS: keep systemd and git pulls, or move to the Docker install? | question 8 |
| 9 | The update feed: is `wearecyberrock/assimilis-releases` the live one? | question 9; `docs/UPDATES.md` |
| 10 | Code with no licence (`open-higgsfield`, `private-agent`): ask the authors for a licence? | question 10 |
| 11 | Full Auto from the World skips every desktop dialog, `shell` included. Should `shell` and opening files ask unless Full Auto was turned on on that computer? | `docs/SECURITY-PASS.md` |
| 12 | Drop `unsafe-inline` from the CSP (about 530 inline handlers to move first)? | `docs/SECURITY-PASS.md` |
| 13 | Put `/assimilis/static/` behind the owner check? | `docs/SECURITY-PASS.md` |
| 14 | The desktop's device-link calls go to `/api/device-link`, which the repo's nginx answers with 404. Is that route live on the VPS? | #36 |
| 15 | The phone link's core holds its own key, so a core on the VPS can read phone traffic. Run the core on the owner's computer, with the VPS only relaying? | `docs/PHONE-LINK.md` |
| 16 | Load each object type's code when it's first used, to cut the World's 1.08 MB start-up script? | `docs/PRODUCTIVITY-PASS.md` |
| 17 | Quantgent's kill switch still asks first. One tap would be faster in an emergency. | `docs/QUANTGENT-PASS.md` |
| 18 | The desktop's update default: keep **Install automatically**, or **Ask me before updating**? | `docs/UPDATES.md` |
| 19 | The tests that still read the retired classic web UI (94 files that can't load, about 170 more tests): delete them, or point them at the World? | this report |
