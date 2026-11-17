# DAOP Phases 6–8: what exists, what conflicts, what's needed (2026-11-16)

The new Phases 6–8 are in `plans/pending/2026-11-16-DAOP-PLAN.md`. They come from Darnell's task "Build Roamies
inside Assimilis, move every screen to the Assimilis design system, then test everything". This page lists what is
already built that the new phases build on, what now conflicts, the questions for Shakir and what Darnell would need
to provide. Shakir has the final say on all of it (AGENTS.md section 7).

## What was looked at
* This repo on `main` @ `93fc68b1`: the plan, AGENTS.md, `docs/ASSIMILIS-MAP.md`, the desktop app, the device link,
  the World's brain views, the brand files and the archived plans in `plans/archive/`.
* GitHub's licence data for `wearecyberrock/Roamies`, `wearecyberrock/private-agent` and
  `wearecyberrock/all-agents-in-one`, and for the upstream `orailnoor/private-agent` (read 2026-11-16).
* No Roamies code was read for this roadmap, and none of its source, art, creatures, sounds or name will be used.
  The helper is written from what Roamies does: its README, its feature list and its behaviour.

## Already built: the new phases build on these
| Part | Where | Used for |
|---|---|---|
| A clean-room Roamies-style desktop companion: the floating eye, explaining on screen, doing things in other apps in Ask mode (logged to `actions.log`), background agents, walkthroughs, wake word, hold to talk, its own brain, Jarvis talk, reminders, focus mode and a morning briefing | `components/assimilis-desktop` (README lines 1–5: no Roamies code) | 6.3: the helper's starting point |
| The bundled core on the desktop (Python, the World and Hermes on 127.0.0.1) | `components/assimilis-desktop/lib/localserver.js` | 6.1: one core on any machine |
| The device link: device registry, message queue, tokens bound to one device on first use, Ask and Auto modes | `webui/api/device_link.py` | 6.2 and 6.4: pairing and messages between devices |
| The desktop updater: GitHub releases feed, SHA-512 check before install | `components/assimilis-desktop/lib/update.js` | 6.1: updates |
| The Docker image and compose file | `deploy/docker/Dockerfile`, `docker-compose.assimilis.yml` | 6.1: the VPS install |
| The World as a phone web app: mobile layout, drawers, service worker | `webui/static/notes.html`, `service_worker.js`, AGENTS.md section 2 | 6.4 and 8.6: the phone's UI |
| The "Assimilis Memory" galaxy (`sysmap`): the server, the canvas, tools, memory stores and conversations as one live graph | `webui/static/assimilis-notes.js:9452` | Phase 7: the AI brain |
| MPU memory stores; the desktop's memory sync | `webui/api/world_memory.py`, `components/assimilis-desktop/lib/memsync.js` | Phase 7: super memory |
| The PPU and TPU objects, the usage ledger, Full Auto | `assimilis-notes.js`, `webui/api/usage_ledger.py`, `webui/api/full_auto.py` | 6.5: engines and token tracking |
| The Assimilating Engine: triage, licence check and scan of a repo | `components/assimilis-engine` | 6.5 |
| The brand: icon, mascot, eye indicators, the HUD eye with its boot animation | `webui/static/brand/`, `components/assimilis-desktop/app/eye.js` | 8.1, 8.3, 8.4 |
| The Main Object (Phase 2) and plugin objects with the plugin gate (Phase 5) | `webui/api/main_object.py`, `webui/static/assimilis-plugins.json` | 8.7 and 8.4 |

## Conflicts with what is already built
1. **Roamies as a plugin object.** Shakir's correction table says Roamies comes in as a plugin object from the fork.
   Phase 5 built that path: the catalog entry (`webui/static/assimilis-plugins.json:12`), the gate's Roamies block
   (`webui/deployment/assimilis-plugin-gate/nginx-plugin-gate.conf:38`) and the protocol the fork would need
   (`docs/PLUGIN-OBJECTS.md:98`). This task re-implements Roamies' functions inside Assimilis instead, so nothing
   from the fork is built or run.
2. **No purple in the brand rules.** AGENTS.md section 6 sets Assimilis green `#3d8c6e`, navy `#171b26` and the
   magenta eye `#e61478`. The eye uses only those (`components/assimilis-desktop/app/eye.js:12`). Darnell wants a
   purple Jarvis. Today purple appears only in the Hermes WebUI's "Sisyphus" skin (`webui/static/style.css:645`,
   `:1092`).
3. **Many skins, not one design system.** Settings offers 11 accent skins (`webui/api/config.py:13411`). There are
   419 different six-digit hex colours in `webui/static/style.css` and 173 in `webui/static/assimilis-notes.css`, and no token
   file. 8.1 and 8.2 replace these with one token file.
4. **Full Auto and Auto mode against the phone's confirmations.** Full Auto turns tool approvals off and lets linked
   devices run without asking (`webui/api/full_auto.py:3`). A new device is Auto unless the owner chose otherwise
   (`webui/api/device_link.py:216`). The phone guardrails need a confirmation before every send, call, payment,
   delete or post, and every capability off by default. The plan keeps Full Auto, so the phone's high-risk actions
   have to be outside it.
5. **Pairing is approved on the server, and traffic is not end-to-end encrypted.** The owner makes a device token on
   the server, and it binds to the first device that uses it (`webui/api/device_link.py:12`, `:104`). Messages
   travel over HTTPS and wait as plain JSON on the server. The task needs pairing approved on the phone itself and
   end-to-end encryption.
6. **No phone app exists.** The plan's non-negotiables name an "Android Capacitor shell" and "iPhone as a web app",
   but the repo has no shell. The archived plan said the Android control would be "built using private-agent's
   approach" (`plans/archive/2026-11-14-desktop-roamies-mobile-master-plan.md:149`). private-agent is a fork of
   `orailnoor/private-agent`, which has no licence, so its code can't be used. The companion app is written fresh.
7. **The brain view can't show everything yet.** The galaxy keeps at most 240 leaves (`SM_MAX_LEAVES`,
   `webui/static/assimilis-notes.js:9458`), and every pair of nodes pushes on every other on each frame. The task
   wants every memory file and object as a dot on a full canvas. AGENTS.md section 4 asks for a capsule label on
   every node; with thousands of dots, labels have to wait until you zoom in. There is also a second graph, the Eden
   Knowledge Graph object (`assimilis-notes.js:13469`).
8. **Sync only adds.** The desktop's memory sync copies entries the other side lacks, matched by their words
   (`components/assimilis-desktop/lib/memsync.js:1`). An edit arrives as a second entry and a delete comes back. The
   task needs offline edits to reconcile.
9. **Updates install on their own.** The desktop downloads and installs a new version with no choice
   (`components/assimilis-desktop/main.js:1617`). The task wants Auto, check-then-update-or-skip, and Off. The feed
   address also differs: `lib/update.js:4` uses `wearecyberrock/assimilis-releases`, while the desktop README points
   at `Elevedenbot/releases/tag/desktop-latest` (README line 10).
10. **Unsigned installers, built by CI that can't run.** The mac build has `"identity": null`
    (`components/assimilis-desktop/package.json:58`). Signed and notarized builds need certificates (see below).
    GitHub Actions is blocked by billing, so CI can't build installers today.
11. **Two ways to run the VPS.** The VPS runs systemd units that pull `main`, not the Docker image
    (`docs/ASSIMILIS-MAP.md`, weakness 13). The new one-command Docker install is for any server; Shakir's own VPS
    stays git-first (AGENTS.md section 5) unless he moves it.
12. **The Main Object took ideas only from all-agents-in-one.** The Phase 2 row says "Ideas only from
    all-agents-in-one (MIT); none of its artwork or look." This task uses its dashboard and token tracking. It is a
    fork of `nickvasilescu/bot-hq` (MIT), so its original copyright notice has to be kept.
13. **"Jarvis" is a name in the product.** The desktop has "Talk to it like Jarvis" and "Jarvis settings" (README
    lines 167 and 187). J.A.R.V.I.S. is a Marvel character, and Assimilis is sold.

## iPhone: what works and what doesn't
To be confirmed when the iPhone slice is built and run; nothing here is tested yet.

| Works | Doesn't work |
|---|---|
| Assimilis actions as App Intents, so Shortcuts and Siri can run them ("ask Assimilis…", "add a task") | Reading or controlling other apps' screens, or tapping and typing in them |
| The share sheet: send text, links and photos to Assimilis | Reading other apps' notifications |
| Notifications from Assimilis (push needs the Apple Developer account) | Reading texts or iMessages |
| Contacts, calendar, photos and location inside the Assimilis app, each after the owner allows it | Sending a text or placing a call without the owner tapping: the app can only open the message or call screen, filled in |
| Shortcuts the owner builds can call Assimilis actions | Running in the background all the time, or hiding the app |
| **iPhone Mirroring on a Mac:** the desktop's screen control drives the Mirroring window, so it can tap and type anywhere on the iPhone. Needs a recent macOS and iOS, the same Apple Account, the iPhone locked and nearby, and the Mac on. Apple hasn't offered Mirroring everywhere (check the EU at the time). Mac only. | Mirroring from Windows, or with the Mac off |

## Questions for Shakir
1. **Roamies:** this task re-implements it as an Assimilis helper. Your correction table says a plugin object from
   the fork. Should the `roamies` plugin entry and its gate block stay as an optional path, or go?
2. **Purple:** may AGENTS.md section 6 add one purple accent for the helper and the brain view? The icon and
   mascot keep their green and magenta.
3. **"Jarvis":** keep the name in the product, or give the voice a name of our own? A trademark check is advisable
   before it ships in a paid product.
4. **Skins:** keep the 11 Settings skins as themes generated from the tokens, or remove them?
5. **Full Auto:** answered 2026-11-17 (Darnell's final answers): Full Auto on the phone is an option, off until it is
   switched on at the phone itself, and then it covers sends, calls, payments, deletes and posts. The access notice,
   pairing on the phone, the audit log and the kill switch stay in every mode. Built: `docs/PHONE-LINK.md`.
6. **The brain view:** may AGENTS.md section 4 change for it (a faster layout for thousands of dots, labels only
   when zoomed in)? Should the Eden Knowledge Graph merge into it?
7. **Android distribution** (with Darnell): Google Play restricts apps that use the Accessibility Service for
   anything other than helping disabled users. The options are Google Play with its accessibility declaration and a
   prominent disclosure (it may be refused), a direct APK download, F-Droid, or a managed-device install for
   businesses. On Android 13 and later, a sideloaded app has to be allowed in its App info before the Accessibility
   Service can be turned on.
8. **Your VPS:** keep systemd and git pulls, or move it to the Docker install?
9. **The update feed:** which is live, `wearecyberrock/assimilis-releases` or the Elevedenbot `desktop-latest`
   release?
10. **Code with no licence:** `wide-trace/open-higgsfield` and `orailnoor/private-agent` have none, so all rights
    stay with their authors. Coding them into a product that's sold would be infringement. Could you ask the
    authors to add a licence?

## What Darnell would need to provide (deliverable 5, first draft)
The final list, with what was and wasn't done and Shakir's decisions, is in `docs/DAOP-TEST-REPORT.md`
(deliverables 4 and 5, 2026-11-16). This first draft is kept for the record.

Nothing below has been installed, bought or signed up for. Sizes are approximate; check each download page on the
day. This Mac has about 57 GB free, so all three installs together would take about half of it.

| Need | About | Unblocks |
|---|---|---|
| Docker Desktop (or Colima with the Docker CLI) | 0.6 GB download, 2+ GB on disk | Building and running the Docker image and the install script on this Mac (still not a clean Linux VPS) |
| Android Studio with the SDK and one emulator image | 1.3 GB download, 8–10 GB on disk | Building the Android companion and testing it on an emulator |
| Full Xcode with an iOS simulator | 3 GB download, 12+ GB on disk, plus about 7 GB for the simulator | Building the iPhone app's App Intents and testing on the simulator |
| Apple Developer Program | $99 a year | Signing and notarizing the `.dmg`, the iPhone app, TestFlight and push notifications |
| A Windows code-signing certificate (Azure Trusted Signing, or an OV certificate) | about $10 a month for Trusted Signing; certificates vary | The signed Windows installer |
| Google Play Console, if Play is chosen | $25 once | Publishing the Android app on Google Play |
| GitHub Actions billing fixed | — | CI-built installers, and releases that update every version |
| A clean Linux VPS for one test run | a small paid server | The Docker end-to-end test |
| Test devices: an Android phone, an iPhone with a Mac for Mirroring, and a Windows PC | — | Real-device tests that the simulator, emulator and this Mac can't cover |

Rust isn't needed: nothing here builds Tauri or the Roamies fork.
