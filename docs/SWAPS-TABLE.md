# The swaps table: Roamies and the 9 free swaps (counted 2026-11-17)

The owner's rule (final answers, 2026-11-17): "Roamies and all 9 swaps go in and work, each at 90% or more of the
original's functions. Keep a table of each repo's functions marked done, partial or missing, so 90% is counted, not
guessed." This is that table. It is the starting count; each change that moves a row updates it.

## How it was counted
* **The function list** is each original's own user-facing functions, from its README and docs: 19 to 26 per repo,
  230 in all. Each list says where it came from.
* **Status** is what Assimilis does today, in this repo's own code:
  * **done**: Assimilis does it itself, with the file and line that does it;
  * **partial**: part of it is there, and the row says which part is missing;
  * **missing**: nothing here does it.
* **Score** = (done + ½ × partial) ÷ total, rounded down.
* **The plugin card isn't counted.** Each tool has a card in `webui/static/assimilis-plugins.json` that opens the
  original's own GUI, once the owner runs the original and types its address. Nothing was run here, so it adds
  nothing to the count.
* **How the lists were read.** The originals were read with `gh api` (README, docs, file tree, LICENSE). Nothing was
  cloned, installed or run. Four research agents wrote the first count, and their file and line references were
  spot-checked against the code.

## Where each one stands

| Tool | Replaces | Licence (LICENSE file, today) | Comes in as | Done | Partial | Missing | Total | Score | Points to 90% |
|---|---|---|---|---|---|---|---|---|---|
| Roamies (our fork) | the desktop companion | AGPL-3.0 | clean rewrite (the desktop app) | 17 | 7 | 1 | 25 | **82%** | 2 |
| Open Higgsfield | Higgsfield | none | code in (its catalog, settings parser and labels run; the rest is ours) | 13 | 4 | 2 | 19 | **78%** | 2.1 |
| VoiceStudio | ElevenLabs | AGPL-3.0 | clean rewrite, or plugin | 10 | 9 | 4 | 23 | **63%** | 6.2 |
| openseo | Semrush | MIT | code in (its crawler, its 117 checks and its Lighthouse rule run; the rest needs a paid data key) | 1 | 5 | 16 | 22 | **16%** | 16.3 |
| AppFlowy | Notion | AGPL-3.0 | clean rewrite (the workspace) | 20 | 3 | 1 | 24 | **89%** | 0.1 |
| OpenWhispr | Wispr Flow | MIT | code in (its dictation code, ported file by file) | 11 | 7 | 3 | 21 | **69%** | 4.4 |
| OpenProject | Asana | GPL-3.0 | clean rewrite, or plugin | 10 | 11 | 5 | 26 | **59%** | 7.9 |
| Cal.com (= cal.diy) | Calendly | MIT | code in | 12 | 4 | 7 | 23 | **60%** | 6.7 |
| Chatwoot | Intercom | MIT, except `enterprise/` | code in (its website SDK runs; the help desk is our own code) | 11 | 9 | 5 | 25 | **62%** | 7 |
| Cap | Loom | AGPL-3.0 (two crate families MIT) | clean rewrite (the recorder) | 12 | 6 | 4 | 22 | **68%** | 4.8 |
| **All ten** | | | | **117** | **65** | **48** | **230** | **65%** | |

"Points to 90%" is how many points are still needed: a missing row that becomes done is 1, and a partial row that
becomes done is ½. Roamies was 74% before this count; three rows were built the same day (below).

**Worst gap first:** openseo (16%), OpenProject (59%), Cal.com (60%), Chatwoot (62%), VoiceStudio (63%),
Cap (68%), OpenWhispr (69%), Open Higgsfield (78%), Roamies (82%), AppFlowy (89%).

## What the count corrected
* **Cap is AGPL-3.0, not MIT.** The DAOP table said MIT, but Cap's LICENSE file says AGPL-3.0, except the
  `cap-camera*` and `scap-*` crates (MIT). The catalog had it right. Cap comes in as a clean rewrite or a plugin,
  never as code. The DAOP table is corrected.
* **Roamies is AGPL-3.0.** Its LICENSE file was MIT from 2026-11-12 to 2026-11-14 (commits `a9bf8714`, `1bd9beb8`), when
  the first triage read it (`digestion/reports/assimilation-roamies.md`). That report is out of date. The DAOP table
  and the catalog are right.
* **Cal.com and cal.diy are the same repository now.** `calcom/cal.com` resolves to `calcom/cal.diy`, the community
  edition, with the enterprise code removed. The `ee/` folders DAOP warned about are gone; the few folders with
  their own LICENSE file are MIT.
* **Two Open SEOs.** DAOP names `duckduckdeploy/openseo`; the catalog's card uses `every-app/open-seo` (MIT too, and far
  more used). They aren't forks of each other, and every one of every-app's six workflows is also in
  duckduckdeploy's list, so this table counts duckduckdeploy's.

## Why the objects "don't work"
* **Every swap card needs the original running.** Each card is a plugin card: it checks an address and opens the
  original's GUI there. On a fresh World nothing runs at any address, so the card says "Not set up yet: say where it
  runs" and does nothing. The fix is an Assimilis version of each tool that works with nothing else running. The
  card keeps its address field for owners who do run the original.
* **The Image object doesn't generate.** Its Generate button redraws a procedural canvas
  (`webui/static/assimilis-notes.js`, the image object); real image and video generation exists only as the agent's
  `image_gen` tool. The Video object is a preview or a file player.
* **Fixed so far (2026-11-17):**
  * The Open Higgsfield card is now the Assimilis studio until the owner runs their own copy (`docs/PLUGIN-OBJECTS.md`,
    "Assimilis versions").
    Its gallery pass (runs in the background, up to four a press, favorites, the viewer, selection, failed tiles)
    took Open Higgsfield from 42% to 73%.
  * The Image object's Generate makes a real image through the same route, or says plainly that it drew a sketch.
  * The Open SEO card is now the Assimilis SEO checks: a site audit, one-page checks and Lighthouse
    (`docs/PLUGIN-OBJECTS.md`). openseo went from 2% to 13%, and AI answers (row 15) took it to 16%. Since the copy-first
    pass (2026-11-17) the audit and the page checks are OpenSEO's own crawler and checks, run in Node, and Lighthouse is
    rated by its own rule; that changed how much of the original is in (`docs/COPY-LEDGER.md`), not the score. The
    rest of its rows need a paid SEO data source.
  * The Cal.com card is now the Assimilis booking pages (`docs/PLUGIN-OBJECTS.md`). Cal.com went from 4% to 47%.
    The second pass (repeats weekly or monthly, a Jitsi room for each booking, time off and trips for every event
    type, and embedding on the owner's own sites) took it to 60%. What's still missing needs mail, a payment
    provider, team members or calendar sign-ins, plus webhooks and an API.
  * The Cap card is now the Assimilis recorder (`docs/PLUGIN-OBJECTS.md`): screen and camera recording in the browser,
    a watch link the moment recording stops, edits, MP4 and GIF exports, captions, comments and screenshots. Cap went
    from 6% to 68%. Exports and captions need ffmpeg on the server.
  * The Chatwoot card is now the Assimilis help desk's set-up and reports, and the Communication object's inbox has
    its labels, private notes with @mentions, saved replies, details and views (`docs/PLUGIN-OBJECTS.md`). Chatwoot
    went from 44% to 62%. What's still missing is mostly other channels, teams and CSAT.
  * The VoiceStudio card is the Assimilis voice studio (`docs/PLUGIN-OBJECTS.md`). Its second pass added workflows
    (saved steps run over many sound files or many lines of words), a clean-up step, and speech for other tools: an
    OpenAI-shaped speech API with keys, and an MCP tool. VoiceStudio went from 50% to 63%. What's still missing needs
    a voice model on the owner's machine: cloning, voice design, local engines, speaker labels.
* **Speech out is cloud only.** `/api/tts` offers Edge, ElevenLabs and OpenAI. No voice model runs on the owner's
  machine, and there's no cloning or dubbing yet.

## Built on 2026-11-17 (Roamies, 74% → 82%)
* **Repeating reminders at an interval** (row 6): "every 2 hours", "every 30 minutes", "every 3 days", "hourly".
  * At most every 5 minutes, at least every 90 days.
  * After a long sleep, a reminder fires once and moves to its next slot.
* **Gemini, Grok and Kimi** as brains with the owner's own key (row 13), through their OpenAI-compatible endpoints.
  The models are starting points the owner can change. None of the three was called: there are no keys on this Mac.
* **Command-line flags for Linux on Wayland** (row 25): `--talk` (again to send), `--summon`, `--ask`, `--list`,
  `--panel`, plus `--world` and `--stop`. A second start passes its flag to the running app. Not run on a Linux
  desktop.
* **The name.** The desktop helper still called itself Jarvis in places, against the rule that the name is Assimilis:
  * the tray menu, the shortcut labels and the two voice personas' labels ("Assimilis UK", "Assimilis US");
  * its greeting ("Assimilis here");
  * its system prompt ("think Jarvis").

  The saved settings keys stay as they were, so existing settings still load. A test now keeps "Jarvis" out of
  everything a person sees.
* **Tests:** `components/assimilis-desktop`, `node --test test/`: 96 passed, 0 failed (5 new).

## Each tool's table

### Roamies (wearecyberrock/Roamies, fork of KenKaiii/Roamies)
- Replaces: no paid tool (the owner's Roamies task; the desktop companion).
- Licence: **AGPL-3.0**, read today (2026-11-17) from `gh api repos/wearecyberrock/Roamies/contents/LICENSE` (starts "GNU AFFERO GENERAL PUBLIC LICENSE Version 3", 378 lines). The upstream KenKaiii/Roamies is AGPL-3.0 too and its README badge says AGPL-3.0. GitHub's licence API says NOASSERTION for the fork only because the file is not matched by its detector; the text is AGPL v3.
  The LICENSE file did change. History from `gh api .../commits?path=LICENSE`:
  - 3329a825, 2026-10-29: "License under AGPL-3.0"
  - a9bf8714, 2026-11-12: "Add LICENSE file" (this version reads "MIT License, Copyright (c) 2026 wearecyberrock")
  - 1bd9beb8, 2026-11-14: "Switch repository license from MIT to GNU AGPL v3" (current)
  So the earlier triage (digestion/reports/assimilation-roamies.md line 10, "MIT (from LICENSE)") was right on the day it read the file (inside the 11-12 to 11-14 MIT window) and is out of date now. The DAOP plan and the catalog (`webui/static/assimilis-plugins.json:13`, "AGPL-3.0") are right today. Treat Roamies as AGPL: plugin boundary rules apply. Note: THIRD_PARTY_NOTICES.md exists in the repo; the voice model (Parakeet) is CC BY 4.0; fonts under OFL. Not read in full.
- Function list from: upstream README (`gh api repos/KenKaiii/Roamies/readme`: "Why Roamies", "JARVIS shows you how", "JARVIS explains anything", "Also included", the platform table, "Local models", "Linux (beta)"), AGENTS.md, and the file tree (showcase/roamies, showcase/tauri/sidecar, src-tauri hands and voice helpers). No source was read beyond README and AGENTS.md.

Assimilis side: `components/assimilis-desktop/` (Electron; README says clean-room, no Roamies code). All paths below are relative to the repo root; `D/` = `components/assimilis-desktop/`.

| # | Function | Status | In Assimilis (file:line) / what's missing |
|---|---|---|---|
| 1 | Hold a key to talk, let go to send | done | `D/lib/core.js:45-46` shortcuts; key hook `D/main.js:915,972` (uiohook, Ctrl+Alt); `D/lib/talk.js:32` |
| 2 | Tap a key to type a question in a small box by the cursor | done | `D/lib/core.js:45` (Ctrl+Shift+Space quick box); `D/main.js:4` |
| 3 | Circle something with the cursor while talking, it sees what you mean | done | `D/main.js:935,955` (loop snaps shut, circled area goes with the words) |
| 4 | Spoken replies in its own voice (Fish Audio, or a Gemini voice with your own key) | partial | Fish Audio and ElevenLabs premium voice: `D/lib/brain.js:150-155`, key slots `D/main.js:337`. No Gemini voice anywhere in `D/`. No per-character voices |
| 5 | Remembers what matters to you, list and forget | done | `D/main.js:379-386` (remember), `D/main.js:1260-1263` (list, "forget everything") |
| 6 | Reminders, once or repeating ("every weekday at 9", "every 2 hours") | done | Once, snooze, daily, weekdays, weekly, monthly, yearly (`D/lib/helper.js:31-38`), and now intervals "every 2 hours", "every 30 minutes", "every 3 days" (`D/lib/helper.js` `cleanRepeat`, `everyMs`; the agent's remind cards take them, `D/lib/cards.js:90`). Tests: `D/test/helper.test.js`, `D/test/cards.test.js` |
| 7 | Walkthrough: rings the exact button, says the step, waits for your click | done | `D/lib/hands.js:146-148`, `D/main.js:780,828` |
| 8 | Draws answer cards beside what you read: timeline, list, table, bar and line chart, flow diagram, quiz, maths, photo | partial | `D/lib/cards.js:47-145` (timeline, photo, note, list, table, bars, line, flow, quiz, maths, point), render `D/app/overlay.js:28-42`. Missing: 3D turning models, molecules, maps, geometry figures, photos with named parts, models whose parts move, "change any one part" edits |
| 9 | Sketches/underlines/rings things on the screen in glowing ink; clear all | done | `D/app/overlay.js:174,196` (ink marks, circle), `D/app/overlay.js:436` (clearAll); cards `type: 'mark'` `D/lib/cards.js:137` |
| 10 | Does the clicking: opens apps/sites/files, clicks and types in other apps (Mac, Windows) | done | `D/lib/hands.js:168-200` (PowerShell, osascript, xdotool), README "Does things on your computer" |
| 11 | Safe by default: risky steps ask, some apps never touched, file/command tools ask | done | `D/lib/hands.js:228-229` (never apps), `D/lib/hands.js:13` (step cap), `D/lib/tools.js:14,57` (files only in home, never secrets); actions log `D/main.js:747-758` |
| 12 | Sign in with a Claude or ChatGPT subscription | missing | Only API keys: providers listed `D/lib/brain.js:8-13`. No subscription sign-in in `D/` |
| 13 | Use an API key for other providers (Gemini, Grok, Kimi Code and more) | done | Anthropic, OpenAI, OpenRouter, Groq, and now Gemini, Grok (xAI) and Kimi (Moonshot) through their OpenAI-compatible endpoints, plus any OpenAI-compatible address: `D/lib/brain.js:7-17`. Test: `D/test/brain.test.js`. Not run against the real services (no keys on this Mac) |
| 14 | Run on local models (Ollama, LM Studio, any OpenAI-compatible server) | partial | Connect both and a custom address: `D/lib/brain.js:12-13`. Missing: filter of models that see images and call tools, 32k-context warning, "its models can see images" toggle, pointing-precision guidance |
| 15 | Pick your Roamie (6 characters, 3 sizes incl. a Cursor size) | partial | One character (the Assimilis eye) in 3 looks `D/main.js:125`, sizes cursor/small/medium/large `D/lib/core.js:6`. No other characters. (Brand rule is one mascot, so this is by design) |
| 16 | Ask about an area of the screen (drag a box) | done | `D/lib/core.js:50` (Ctrl+Shift+Alt+E) |
| 17 | Show/hide shortcut; Esc stops a reply | done | `D/lib/core.js:47`, `D/main.js:1573`, `D/main.js:1924` |
| 18 | The panel: what it is doing, what it remembers, every setting | partial | Settings window shortcut `D/lib/core.js:51`, tray menu `D/main.js:1568`, action log `D/main.js:1503`. No single panel showing live activity and memory together |
| 19 | Speech runs on your own PC (Parakeet), no cloud for hearing | partial | Server or cloud transcription by default; small offline Vosk model as a rough backup only: `D/main.js:1009,1597,1878`, `D/lib/core.js:40`. Not the full local model; guess never moves the mouse |
| 20 | API keys kept in the OS keystore | done | `D/main.js:337-359` (Electron safeStorage: DPAPI, Mac keychain) |
| 21 | Signature-checked self-updates | done | `D/lib/update.js:2,24` (SHA-512 per installer; not a Tauri signature, same purpose) |
| 22 | Quick setup: permissions, sign-in, a short chat | done | `D/main.js:1519` (welcome guide), `D/main.js:1530` (permissions check) |
| 23 | Shows its work: every tool plays its own animation | partial | Live step checklist `D/app/overlay.js:247-250`; no per-tool animations seen |
| 24 | Reads other apps' windows and points at the exact control | done | Windows UI Automation `D/lib/uia.js:1`; Mac via Accessibility `D/main.js:1530`, `D/lib/hands.js:182` |
| 25 | Linux: bind `roamies --talk / --summon / --ask / --list / --panel` to keys on Wayland | done | The app's command plus `--talk` (again to send; on Linux the AppImage file, e.g. `Assimilis-<version>.AppImage --talk`), `--summon`, `--ask`, `--list`, `--panel`, plus `--world` and `--stop`: `D/lib/core.js` `cliAction`, wired to the running app's second start and to the first start in `D/main.js` (`runCliFlag`). Test: `D/test/core.test.js`. Not run on a Linux desktop |

**Count:** done 17 · partial 7 · missing 1 · total 25 · **score 82%** ((17 + 3.5) / 25 = 82.0%). It was 74% before the three rows above were built on 2026-11-17.

Not counted, and not in Roamies: Assimilis also has a wake word (`D/main.js:1596`), background agents (`D/main.js:1034`), focus mode (`D/main.js:1217`), voice typing (`D/lib/voicetype.js`), and the full World on the computer. The World's own helper orb/buddy (`webui/tests/test_desktop_buddy.py`, `webui/tests/test_world_voice_orb.py`) and phone/device links (`webui/api/phone_link.py`, `webui/api/device_link.py`) were not opened for this count; they are extra surfaces, not Roamies functions. Nothing was run, so every status is from reading code, not from testing.

**Biggest gaps** (in order):
1. Sign in with a Claude or ChatGPT subscription (#12). A Claude plan is never offered to power Assimilis (the provider's terms; `docs/MEMBERS.md`), so only the ChatGPT half can be built.
2. 3D, molecule, map, geometry and "labelled photo" cards, plus editing one part of a card (#8).
3. Spoken replies in a Gemini voice, and fully local speech on the PC (#4, #19).
4. Local-model checks: image/tool support filter and context warning (#14).

**Plugin card:** `webui/static/assimilis-plugins.json:12-18` ("Roamies · assimilated", repo wearecyberrock/Roamies, AGPL-3.0, plugin, connects to `http://127.0.0.1:47811` and opens `/assimilis/panel`) only opens the fork's GUI when the owner runs it and types its address. It is not counted.

### Open Higgsfield (wide-trace/open-higgsfield)
- Replaces: Higgsfield (AI video and image)
- Licence: none. `gh api repos/wide-trace/open-higgsfield/license` returns 404, and the file tree (HEAD, read 2026-11-17) has no LICENSE, LICENCE or COPYING file; `package.json` names no licence either. By default the authors keep all rights. No folder has its own licence. This matches the catalog (`webui/static/assimilis-plugins.json:22` "licence": "none") and the DAOP table (`plans/archive/2026-11-16-DAOP-PLAN.md:44`, "No licence file"). No mismatch.
- Function list from: https://github.com/wide-trace/open-higgsfield (README "Features": Generate, Gallery, State and errors; "Architecture"). The README is the only doc; there is no docs folder. Repo last pushed 2026-09-17.

| # | Function | Status | In Assimilis (file:line) / what's missing |
|---|---|---|---|
| 1 | One prompt bar drives both image and video (the chosen model decides which) | done | The studio on the Open Higgsfield card: one prompt bar, Image or Video (`webui/static/assimilis-notes.js` `studioHtml`, `studioMake`; `webui/api/world_studio.py`). Built 2026-11-17 |
| 2 | Generate images from a prompt with real models (8 image models) | done | The studio and the Image object's Generate make real images through the server's own image model, the one the agent's `image_generate` tool uses (`webui/api/world_studio.py` `make_image`). Which model is the server's setting; choosing per run is row 4. Checked with a stand-in model, not a paid one |
| 3 | Generate video from a prompt, start frame or references with real models (30 video models) | partial | Text to video through the agent's video tool, or with a catalog model through the agent's FAL backend: 15 of the 30 video models are the same model and version there (`webui/api/open_higgsfield/__init__.py` `HERE`; `webui/api/world_studio.py` `_video_call`). Missing: start frame and references, and the 15 that only Higgsfield's platform runs. Not run against a real video model (no FAL key on this Mac) |
| 4 | Catalog of 38 models with a searchable picker | done | Open Higgsfield's own catalog, all 38, made from its files (`webui/static/vendor/open-higgsfield/open-higgsfield.js`, `webui/scripts/gen_open_higgsfield.mjs`). The picker on the studio's bar is a port of its `model-picker.tsx`: search over name and description, the count while searching, the empty state (`studioPickerRows`, `assimilis-notes.js`). The 20 that this server can't run are marked "Not on this server". Seen working in the World, 2026-11-17 (an example server) |
| 5 | Per-model settings (aspect ratio, resolution, duration, format, audio, batch, enhance prompt) | partial | With a catalog model the bar shows exactly that model's settings, from its own allow-lists, checked by its own `parseSettings` in the browser and by the Python port on the server (`studioSettingsHtml`; `webui/api/open_higgsfield/__init__.py`). Aspect ratio, video resolution, duration and audio reach the backend. Missing: image resolution and Seedance 2.5's output format are shown but not passed on (the agent's FAL calls don't take them); batch size and prompt enhancement belong to Soul, which runs only on Higgsfield's platform |
| 6 | Media inputs by role (start frame, end frame, references, video, audio) with per-role caps | missing | The chat can attach files (`assimilis-notes.js:15776`, `stageAiFiles`) but not by role, and no model reads them as frames or references. |
| 7 | Asset picker: attach from your uploads or from any finished run | missing | Nothing lists past runs to pick from as an input. |
| 8 | Batch: up to 4 results per press | done | How many per press, ×1 to ×4, on the studio's bar. Each image gets its own seed, so the four differ (`start`, `webui/api/world_studio.py:250`). Built 2026-11-17 (the gallery pass) |
| 9 | Live run lifecycle: skeleton tiles, polling every 4 s, a 10-minute deadline | done | Runs go in the background (`start`, `jobs`, `webui/api/world_studio.py:250, 278`). The card shows a skeleton tile in the run's true shape with a seconds count, asks every 4 s (`studioPoll`, `assimilis-notes.js:8078`), and gives up after 10 minutes (`DEADLINE_S`, `webui/api/world_studio.py:40`). A server restart loses waiting runs, and the card then says they were lost |
| 10 | Gallery with scopes (Image, Video, Assets, Favorites), masonry grid at true aspect ratio | partial | The studio's gallery: scopes All, Images, Videos, Favorites and Failed, in a masonry grid at each run's true shape (`STUDIO_SCOPES`, `studioShown`, `assimilis-notes.js:7980, 7987`), the same on every room and device because it is kept on the server. Missing: the Assets scope, which needs uploads (row 7) |
| 11 | Favorite a run (kept past the history cap) | done | ★ on a tile, in the viewer or on a selection (`favorite`, `webui/api/world_studio.py:299`). Favorites are kept past the 200-run cap, up to 500 (`_write_gallery`, `webui/api/world_studio.py:74`) |
| 12 | Recreate: reuse a run's model, settings and prompt | done | Recreate in the viewer puts the run's prompt, kind, shape, resolution and length back on the bar, and a catalog run's model and settings too (`studioRecreate`, `assimilis-notes.js`); Retry sends the same model and settings |
| 13 | Full-size viewer with prompt (copy), model, settings, timestamp, download, favorite, Recreate | done | The viewer opens over the gallery (`studioViewHtml`, `assimilis-notes.js:8018`): the full image or video, the prompt with Copy, the model, shape, resolution, length, when it was made and how long it took, Download, Favorite, Recreate, Place on canvas and Delete. Escape closes only the viewer |
| 14 | Download a result | done | `downloadImageNode` (`assimilis-notes.js:14345`) saves the image as PNG; chat media have Open and download buttons (`assimilis-notes.js:5650, 5660`). |
| 15 | Selection mode: select tiles, shift-click range, bulk download, bulk favorite, bulk delete | done | Select in the gallery: click tiles or shift-click a range (`studioTile`, `assimilis-notes.js:21050`), then download, favorite or delete them all (`studioBulk`, `assimilis-notes.js:21082`; `forget` with ids, `webui/api/world_studio.py:325`) |
| 16 | Undo a delete for 6 seconds | done | A delete hides the tiles and shows Undo for 6 s before it reaches the server (`studioForget`, `assimilis-notes.js:8143`; `studioUndoDelete`, `assimilis-notes.js:21091`) |
| 17 | History persists in this browser (60 records); result URLs may expire | done | The gallery is kept on the server (`<STATE_DIR>/assimilis-studio.json`, 200 runs), so it survives a reload and shows on every device (`world_studio.gallery`) |
| 18 | Failed, NSFW and canceled runs recorded as tiles with the reason and a retry | done | A failed, refused (safety) or canceled run is kept as a tile with its reason (`_work`, `cancel`, `webui/api/world_studio.py:222, 285`) and a Retry button (`studioRetry`, `assimilis-notes.js:21113`). Cancel can't stop the model, so a result that still arrives is kept and marked "came after Cancel" |
| 19 | Your own generation key, entered once, kept server side, with a prompt when missing | partial | The key stays on the server (the agent's own image backend); when none is set up, the studio says how (`world_studio.status`). Missing: entering the key from the studio |

**Count:** done 13 · partial 4 · missing 2 · total 19 · **score 78%** ((13 + 2) / 19 = 78.9%). It was 73% before Open Higgsfield's own catalog came in (2026-11-17). It was 42% after the studio's first pass and 28% before the studio (2026-11-17).

**Its own app (2026-11-17):** the original Next.js app can now run unchanged beside the studio, behind the card's Open button, with its runs made by this server's studio (`components/open-higgsfield/ASSIMILIS.md`, "Its own app"). It isn't counted above: the app has not run yet (VPS step 92), and this table counts what runs.

**Biggest gaps** (in order): (1) video from a start frame or references (row 3), with media inputs by role and the asset picker, and the Assets scope (rows 6, 7, 10), from Open Higgsfield's `media-tray.tsx`, `asset-picker.tsx` and `uploads.ts`; (2) the two settings not passed on (row 5); (3) entering the generation key from the studio (row 19).

**Plugin card:** `open-higgsfield` in `webui/static/assimilis-plugins.json:21` opens the original's own page when the owner runs it somewhere and types its address; nothing was run here, so it is not counted. (The catalog has a second card, `open-generative-ai`, MIT, `assimilis-plugins.json:123`, which is a separate repo and not part of this count.)

### VoiceStudio (debpalash/VoiceStudio)
- Replaces: ElevenLabs (local AI voice: TTS, cloning, dubbing)
- Licence: AGPL-3.0, read from `gh api repos/debpalash/VoiceStudio/license` (SPDX AGPL-3.0, file `LICENSE`) and `LICENSE-NOTICE.md` ("AGPL-3.0-only"). Folders with their own licence text: `electron/src/main/fixtures/LICENSE`, `docs/assets/platforms/LICENSE-CC0.md`, `mobile/android/app/src/main/assets/licenses/*` (third-party notices). Model weights keep their own terms (the notice says so). Contributors assign rights to the maintaining company under a CLA, and a closed "Pro" build and a paid commercial licence exist. This matches the catalog (`webui/static/assimilis-plugins.json:32` "licence": "AGPL-3.0", `comes_in: plugin`) and the DAOP table (`plans/archive/2026-11-16-DAOP-PLAN.md:45`). No mismatch.
- Function list from: README "What you can do" and the line "Clone, design, dub, dictate, transcribe and narrate"; https://github.com/debpalash/VoiceStudio/blob/main/docs/feature-catalog.md (Features, Speech generation, Transcription); docs/electron-dubbing.md, electron-voice-design.md, electron-gallery.md, electron-batch.md, electron-longform.md, electron-transcriptions.md, electron-workflows.md, electron-projects.md, audio-quality.md, expressive-speech.md, agentic-voice.md.

| # | Function | Status | In Assimilis (file:line) / what's missing |
|---|---|---|---|
| 1 | Clone a voice from a clean reference recording and speak new text in it | missing | No cloning in this repo. The desktop can use a Fish Audio voice id the owner pastes in (`components/assimilis-desktop/lib/brain.js:149-156`), but that is a voice the owner made elsewhere. |
| 2 | Design a voice by describing it in words (traits, seed) | missing | Nothing builds a voice from a description. |
| 3 | Generate speech from text with a chosen voice | done | `/api/tts` makes audio from text with Edge, ElevenLabs or OpenAI voices (`_handle_tts` at `webui/api/routes.py:24534`, engines from `routes.py:24678`); the World reads replies aloud (`webui/static/assimilis-notes.js:4350-4374`) and hands audio to the desktop (`tts` at `assimilis-notes.js:23483`). |
| 4 | Run speech models on your own computer, offline (about 20 local engines) | missing | All three server engines are online services (Edge, ElevenLabs, OpenAI from `routes.py:24678`). The browser voice (`assimilis-notes.js:4374`) is the system's own and has no model choice. No local TTS model ships. |
| 5 | Pick the engine and download only the models you want (Model Manager) | partial | Settings stores one engine of three (`webui/api/config.py:13402`, `tts_engine`). Missing: a model manager, downloads, the other engines. |
| 6 | Many languages (README: 646) | partial | Edge neural voices are chosen by locale (`assimilis-notes.js:23489-23493`, names like `en-GB-RyanNeural`); desktop personas are English only (`brain.js:18-23`). Speech-to-text takes a language hint in the agent's STT config (`ElevEden Platform/eden-agent/tools/transcription_tools.py:102-106`). Far short of the engines' range. |
| 7 | Speed and pitch controls for generated speech | done | Rate and pitch are accepted and checked by `/api/tts` (`routes.py:24565-24566`, `_normalize_tts_prosody` at `routes.py:24300`); Settings has a speed slider (`assimilis-notes.js:20538`, `tts_rate` at `config.py:13404`). |
| 8 | Audio quality and export controls (16/24/32-bit WAV, mastering, sampling steps) | partial | The voice studio exports MP3 or 16-, 24- or 32-bit WAV, with an optional loudness pass (`loudnorm`, 48 kHz) (`webui/api/world_voice.py:68-69`, export at `webui/api/world_voice.py:1063-1078`; picker at `webui/static/assimilis-notes.js:9727`). Missing: sampling steps and other model settings (no local model). |
| 9 | Expressive tags in the script: pauses, laughter, sighs, breaths, per-line emotion | partial | Scripts take pauses and breaths (`[pause]`, `[pause 2s]`, `[long pause]`, `[breath]`, `webui/api/world_voice.py:67`) and a mood per line, which sets speed and pitch (`webui/api/world_voice.py:65-66`, parsed in `parse_script` at `webui/api/world_voice.py:288`). Missing: laughter, sighs and real emotion, which need an expressive model. |
| 10 | Saved voice profiles you pick and reuse | done | Named voice profiles with their own voice, speed and pitch, saved, edited and deleted in the voice studio (`profile_save` at `webui/api/world_voice.py:247`, card at `webui/static/assimilis-notes.js:9625`); stories pick a profile per speaker. |
| 11 | Voice gallery: browse by age, gender, accent and language, preview, star favorites | partial | The voice studio's gallery lists every Edge voice by language and gender, with search, a preview and starred favourites (`webui/static/assimilis-notes.js:9625`, `voice_list` at `webui/api/world_voice.py:211`, favourites at `webui/api/world_voice.py:987-989`). Missing: browsing by age, which the voice list doesn't give. |
| 12 | Video dubbing: translate and re-speak a video, timed to the original, with an editable transcript | partial | Upload a video or audio file, edit the timed transcript, then dub it: the model translates each piece, the voice says it at its time, and a video comes back with the new sound (`translate` at `webui/api/world_voice.py:503`, `_render_dub` at `webui/api/world_voice.py:526`; card at `webui/static/assimilis-notes.js:9749`). Missing: matching each original speaker's voice, and lip timing finer than the pieces. |
| 13 | Dictation widget: speak into any app | done | Hold-to-talk with the words typed at the cursor in any app (`components/assimilis-desktop/main.js:1016-1018`, `lib/voicetype.js:38-60`, chord in `lib/talk.js:27-48`); the overlay shows what it heard (`main.js:1019`). |
| 14 | Transcribe an audio file, with timings and SRT or text export | done | Upload any audio or video file (in 4 MB pieces, `webui/static/assimilis-notes.js:9837`); it is cut into 15-second pieces and transcribed with times (`_render_transcript` at `webui/api/world_voice.py:461`), edited on screen, and downloaded as SRT or text (`srt` at `webui/api/world_voice.py:446`). Every transcript stays in the library. |
| 15 | Speaker diarization (who said what) | missing | No speaker labels anywhere in the STT path (`upload.py:540-552` returns one string). |
| 16 | Vocal isolation (separate voice from background) | partial | A workflow's "Clean up" step cuts hiss, hum and steady background noise with ffmpeg filters (`CLEAN_FILTER` at `webui/api/world_voice.py:56`, run in `_run_steps` at `webui/api/world_voice.py:678`). Missing: separating a voice from music or other voices, which needs a separation model. |
| 17 | Stories and audiobooks: multi-voice scripts, chapters, long-form render, resume | done | Stories: `# Chapter` headings, `Name:` lines for each speaker, long scripts split into pieces, one file per chapter plus the whole, and a render that keeps pieces already made when it resumes (`parse_script` at `webui/api/world_voice.py:288`, `_render_narration` at `webui/api/world_voice.py:391`; card at `webui/static/assimilis-notes.js:9735`). |
| 18 | Batch queue and watch folders for dubbing and narration | partial | Stories, transcripts and dubs wait in one queue that a single worker runs in order, with cancel (`work_once` at `webui/api/world_voice.py:813`, `_kick` at `webui/api/world_voice.py:840`). Missing: watch folders. |
| 19 | Reusable workflows over many inputs (Speak, Convert, Transcribe, Translate, Normalize steps) | done | Saved workflows of up to 8 steps (speak, translate, transcribe, clean, normalize, convert to MP3 or 16-, 24- or 32-bit WAV), checked so each step takes what the one before gives (`STEPS` at `webui/api/world_voice.py:52`, `clean_workflow` at `webui/api/world_voice.py:593`). A run takes up to 50 sound files from the library, a run's own results, or lines of words; one failed input never stops the rest (`workflow_run` at `webui/api/world_voice.py:649`, `_render_batch` at `webui/api/world_voice.py:748`). Card: the Workflows tab (`vsWorkflowsHtml` at `webui/static/assimilis-notes.js:9679`). |
| 20 | Local speech API other tools can use (OpenAI-compatible `/v1/audio/speech`, streaming) | done | `POST /assimilis-speech/v1/audio/speech` takes OpenAI's request (`input`, `voice`, `response_format` mp3 or wav, `speed`) with a speech key, and streams the MP3 a sentence group at a time; `GET …/audio/voices` lists the voices (`webui/api/world_speech_api.py:103`, route `_speech_api_post` at `webui/api/routes.py:16266`, nginx at `webui/deployment/assimilis-nginx-site.conf:72`). Keys are made and deleted on the card and kept only as a SHA-256 (`key_new` at `webui/api/world_voice.py:780`); each key gets 20 requests a minute. |
| 21 | MCP server so agents can call speech | done | `webui/scripts/assimilis_speech_mcp.py` is a standard-library MCP server (stdio) with `speak` and `list_voices`, calling the speech API with a key; the card shows the settings snippet (`vsKeysHtml` at `webui/static/assimilis-notes.js:9658`). |
| 22 | Projects library: save and reopen dubs, stories, voices, transcripts | done | The voice studio's library keeps every story, transcript and dub with its files, to reopen, make again or delete (`webui/static/assimilis-notes.js:9765`, `state` at `webui/api/world_voice.py:898`). |
| 23 | AI watermark on generated audio | partial | Every file the voice studio makes carries an "AI-generated speech (Assimilis)" tag in its metadata (`webui/api/world_voice.py:64`, written at `webui/api/world_voice.py:385`, `webui/api/world_voice.py:574` and `webui/api/world_voice.py:1078`). Missing: a watermark you can hear or detect after re-encoding. |

**Count:** done 10 · partial 9 · missing 4 · total 23 · **score 63%** (26% before the voice studio, 50% after its first pass, 2026-11-17)

**Biggest gaps** (in order): (1) voice cloning and voice design (rows 1, 2); (2) speech models that run on the owner's own machine (row 4), which rows 1, 2, 8 and 9 also wait on; (3) diarization and real vocal separation (rows 15, 16). Each of these needs a local model installed, which this Mac may not do.

**Plugin card:** `voicestudio` in `webui/static/assimilis-plugins.json:30` (`comes_in: plugin`, `"native": "voice"`) now opens the voice studio, written fresh in Assimilis (`webui/api/world_voice.py`, card `PLUG_NATIVE.voice` in `webui/static/assimilis-notes.js:9858`); the owner can still type the address of their own VoiceStudio under "Run your own VoiceStudio instead". No VoiceStudio code was copied: it is AGPL-3.0.

### OpenSEO (duckduckdeploy/openseo)
- Replaces: Semrush
- Licence: MIT, read from `gh api repos/duckduckdeploy/openseo/license` (root `LICENSE`) on 2026-11-17. Two folders have their own licence note: `apps/app/public/ai-icons/LICENSE.md` and `apps/web/public/brands/LICENSE.md` (brand and AI logos). `every-app/open-seo` is MIT too.
  Matches the DAOP table (`plans/archive/2026-11-16-DAOP-PLAN.md:46`, MIT, "Code in or plugin"). The catalog card (`webui/static/assimilis-plugins.json`, id `open-seo`) does not point at this repo: its "repo" is `https://github.com/every-app/open-seo` (MIT), and its `licence_note` says it was "Chosen over duckduckdeploy/openseo (also MIT): far more used and still maintained." So the licence agrees, the repo does not. DAOP line 61 says the two overlap, "keep the better one".
- Which repo, and fork or not: the catalog uses `every-app/open-seo` (28,001 stars, last push 2026-11-13). `gh api repos/duckduckdeploy/openseo --jq '.parent.full_name, .fork'` returned `null` and `false`: **duckduckdeploy/openseo is not a fork** of every-app/open-seo (52 stars, last push 2026-10-31). Different stacks too: duckduckdeploy is Next.js + Fastify + Postgres with data from YepAPI, 76 MCP tools, 14 listed workflows; every-app is Cloudflare-or-Docker with a DataForSEO key, six listed workflows (keyword research, rank tracking, competitor insights, backlinks, site audits, AI visibility) and an MCP server with skills. Everything every-app lists is also in duckduckdeploy, which adds the audit, local rank, Search Console, SERP, page analyser, free checkers and spend caps. `webui/static/third_party/skills.json:52-63` leaves both out of the skills list for the same reason (small project, overlap).
- Function list from: the README of duckduckdeploy/openseo (https://github.com/duckduckdeploy/openseo, the "Workflows" table, "Try it free" table, "Why OpenSEO", MCP and skills sections) and its API routes folder `apps/api/src/routes` (audit, keywords, rank, lookups, local, google, ai, indexing, public-tools). Read with `gh api`; nothing run. The every-app README was read for the overlap note only.

In this repo, grep for seo, keyword, backlink, rank tracking, audit, crawl, sitemap, SERP over `webui/api`, `webui/static/*.js`, `components/`, `controlplane/`, `runtime/` and `docs/` found no SEO code (the hits were unrelated: Python keyword arguments, the chat's "keyword" slash-command search, the Cesium library, and the Markdown vault's "backlinks" doc). The Marketer business agent (`webui/static/assimilis-business-agents.json:38`) drafts text and has no SEO data tool.

| # | Function | Status | In Assimilis (file:line) / what's missing |
|---|---|---|---|
| 1 | Full SEO audit of any domain on one page (findings by importance, traffic, authority, keyword and backlink gaps) | partial | The site audit gives OpenSEO's findings by importance, its health score and its AI search score on one card (`webui/api/world_seo.py`, `run_audit`). Traffic, authority, and keyword or backlink gaps need a paid SEO data source. |
| 2 | Keyword overview: difficulty, volume, traffic potential, by country, down to a city | missing | No code. |
| 3 | Keyword ideas: matching terms, questions, volume, CPC, intent, saved lists with tags | missing | No code. |
| 4 | Keyword difficulty checker for a batch of keywords | missing | No code. |
| 5 | SERP checker: live top 10 to 20, desktop and mobile, with each result's authority | missing | No code. |
| 6 | Rank tracking on a schedule: by country, city or coordinates, desktop and mobile, history | missing | No code. A scheduled Automation object exists (`webui/static/assimilis-notes.js:12516`) but no rank data source. |
| 7 | Google Search Console and Analytics dashboard (queries near page one, opportunity scores) | missing | No Search Console or Analytics code. |
| 8 | Domain overview: estimated traffic, ranking distribution, top keywords and pages | missing | No code. |
| 9 | Page analyser: one page's authority, links, on-page checks, keywords | partial | One page: OpenSEO's on-page checks run on it, its headings, links in and out, structured data, and the words and phrases it uses most (`world_seo.py`, `run_page`). Authority needs a paid data source. |
| 10 | Backlink checker: summary, monthly history, referring domains, anchors, top pages, link intersect | missing | No code. |
| 11 | Competitor analysis and keyword gap | missing | No code. |
| 12 | Backlink gap with competitors | missing | No code. |
| 13 | Technical site audit with its own crawler (59 checks, health score) | done | OpenSEO's own crawler, copied in (`components/openseo/packages/crawler`, made runnable as `webui/api/openseo/crawler/`, called from `world_seo.py`, `run_audit`): it stays on the host, follows robots.txt and the sitemap, checks images, scripts and styles, and stops at 100 pages or 40 seconds. Its catalog has 117 issue types (the README says 59), each with its own title, explanation and fix, and it gives findings by importance, a health score and an AI search score. Tested against a sample site served on this machine, and OpenSEO's own 115 tests pass against the copy (`webui/tests/test_world_seo.py`). |
| 14 | Lighthouse audits with failed audits rated by severity | partial | Lighthouse runs through Google's free PageSpeed Insights, with failed audits rated and ordered by OpenSEO's own rule (`packages/shared/src/lighthouse.ts`, ported in `webui/api/openseo/__init__.py` and tested against the original; `world_seo.py`, `run_speed`). It's tested with a stand-in report. The one live call (2026-11-17) was refused because Google's shared keyless quota was used up. It needs the owner's free Google key (`PAGESPEED_API_KEY`). |
| 15 | AI visibility tracker (mentions, citations, share of voice across chat models) | partial | The card's AI answers tab asks the World's own model a buyer's questions and scores each answer: whether the brand is named, its position among the competitors tracked, its share of voice, and which sites are cited, with the trend over runs (`world_seo.py`, `ask` and `run_visibility`). One model at a time (the owner's), not several chat models side by side. |
| 16 | Local rank tracker: business lookup, reviews, geo-grid rank maps | missing | No code. |
| 17 | Website traffic checker (several sites at once) | missing | No code. |
| 18 | Website authority checker (domain rating, referring domains, backlinks) | missing | No code. |
| 19 | AI Overview checker (does Google show one, which sites it cites) | missing | No code. |
| 20 | Agent access: MCP server with 76 tools, REST API, ready-made SEO skills | partial | Only the pipe exists: an MCP Tool Runner object (`assimilis-notes.js:34`) and MCP runtime (`webui/api/mcp_runtime.py:36`) can call any MCP server the owner adds. No OpenSEO server is configured. Its seven skills and its MCP config are copied in (`components/openseo/plugins/openseo`) but not wired: they talk to an OpenSEO server (`api.openseo.gg` or the owner's own), which needs its key. |
| 21 | Spending caps on paid lookups (`dry_run`, `max_cost_usd`, monthly limit, per-call prices listed) | missing | No SEO lookups to cap. (AI model spend is metered elsewhere: `webui/api/metering.py`; not SEO data.) |
| 22 | Accounts for a team on one install (first user is admin, invite links, OAuth sign-in for MCP clients) | missing | Not an SEO feature in this repo; Assimilis has its own accounts (`controlplane/api.py:203`) but nothing for OpenSEO. |

**Count:** done 1 · partial 5 · missing 16 · total 22 · **score 16%** ((1 + 2.5) / 22 = 15.9%). Was 2% before the SEO checks and 13% before AI answers (2026-11-17).

**Overlap with every-app/open-seo:** its six workflows are rows 2-3 (keyword research), 6 (rank tracking), 11 (competitors), 10 (backlinks), 13 (site audit) and 15 (AI visibility), plus row 20 (MCP and skills). That is 8 of the 22 rows; the other 14 exist only in duckduckdeploy/openseo. On every-app's own list the score would be the same shape: 0 done, 1 partial.

**Biggest gaps** (most missed first): (1) rank tracking (6); (2) keyword research: overview, ideas, difficulty (2, 3, 4); (3) backlink checker (10); (4) the SEO audit of any domain (1). All of them need a paid search-data provider key (YepAPI for duckduckdeploy, DataForSEO for every-app), so none can be done natively without that dependency; this is the strongest case in the licence rules for wiring OpenSEO in as a separate plugin (it is MIT, so code could also go in directly).
**Plugin card:** `webui/static/assimilis-plugins.json` id `open-seo` ("Open SEO · assimilated", MIT, repo every-app/open-seo, "comes_in": "code") opens Open SEO's own web page when the owner types the address of an instance they run. Nothing was run here, so it is not counted.

### AppFlowy (AppFlowy-IO/AppFlowy)
- Replaces: Notion
- Licence: AGPL-3.0, read from `gh api repos/AppFlowy-IO/AppFlowy/license` (root `LICENSE`) on 2026-11-17. Some Flutter sub-packages (`frontend/appflowy_flutter/packages/appflowy_ui/LICENSE`, `appflowy_backend/LICENSE`, and others under `packages/`) contain only the placeholder "TODO: Add your license here."; the root AGPL-3.0 is the licence that applies. Bundled fonts carry their own licences (e.g. Roboto Mono).
  Matches the catalog (`webui/static/assimilis-plugins.json`, "AGPL-3.0") and the DAOP table (`plans/archive/2026-11-16-DAOP-PLAN.md:47`, AGPL-3.0, "Plugin object"). No mismatch.
- Function list from: the README (https://github.com/AppFlowy-IO/AppFlowy, "AI workspace", Kanban board, databases, docs, team wikis with ask-AI, mobile apps, comments on row pages), plus the upstream source tree under `frontend/appflowy_flutter/lib/plugins/` (document, database with grid/board/calendar, ai_chat, trash, emoji, inline_actions) and `lib/mobile/`. Read with `gh api` only; nothing run.

Re-counted 2026-11-17 after the workspace (AppFlowy · assimilated, `"native": "workspace"`) went in. It is a clean
rewrite: no AppFlowy code was copied. The rows are judged against the workspace card (`webui/static/assimilis-notes.js`, the `ws…` functions) and its
server (`webui/api/world_workspace.py`). Block commands are `prompt(...)` (AGENTS.md), never slash commands.

| # | Function | Status | In Assimilis (file:line) / what's missing |
|---|---|---|---|
| 1 | Rich-text pages: headings, bold/italic/underline, bullet lists | done | `webui/static/assimilis-notes.js:9757` (`wsBlockView`: H1–H3, paragraph, bullet, numbered, to-do, quote, callout, toggle, code, maths, divider, image) and `:9627` (`wsInline`: bold, italic, underline, strike, inline code, links). No text colour or alignment. |
| 2 | Slash / block menu to insert blocks into a page | done | `webui/static/assimilis-notes.js:9841` (`wsInsertMenuHtml`, the + beside each block), `:9759` (turn into, move, duplicate, delete), `:20886` (`wsKey`: `prompt(todo)`, `prompt(h2)`, `prompt(table)`… and ```` ``` ````, `---`, `$$`) and `:20864` (`wsInput`: `#`, `-`, `1.`, `[]`, `>` shortcuts). |
| 3 | Page tree: sidebar of pages with nested sub-pages and spaces | done | `webui/static/assimilis-notes.js:9652` (`wsTreeHtml`: nested, fold, + a page inside), `:21123` (`wsDrop`: drag to nest or reorder), `webui/api/world_workspace.py:370` (`page_move`). One space: the top-level pages play that part. |
| 4 | Embed maths, diagrams, code and images in a page | done | `webui/static/assimilis-notes.js:9757`: maths with KaTeX (`wsMath`), a code block in the `mermaid` language drawn with the chat's Mermaid renderer, code with its language, images by address with a caption. |
| 5 | Database grid view (spreadsheet of rows) | done | `webui/static/assimilis-notes.js:9940` (`wsGridHtml`: typed cells, column order, hide and width, row drag) and `:9846` (`wsCellHtml`). |
| 6 | Typed properties: text, number, date, single/multi select, checkbox, URL, checklist, relation | done | `webui/api/world_workspace.py:65` (`PROP_TYPES`, plus created and edited time), `:553` (`prop_save`, converting values when the type changes); `webui/static/assimilis-notes.js:10003` (`wsPropPanelHtml`, options with colours). No file/media property. |
| 7 | Board view (kanban) grouped by a select property | done | `webui/static/assimilis-notes.js:9958` (`wsBoardHtml`: group by any select, multi-select or checkbox; drag cards between columns; + New per column); `webui/api/world_workspace.py:702` (`row_move`). |
| 8 | Calendar view of a database by date property | done | `webui/static/assimilis-notes.js:9971` (`wsCalHtml`: month grid, today, drag a row to a day, + New on a day, the undated rows listed). |
| 9 | Filters, sorts and groups on a database view | done | `webui/api/world_workspace.py:811` (`run_view`: filters with all/any, stable sorts with empties last, groups) and `:603` (`_view_clean`); `webui/static/assimilis-notes.js:10023` (`wsViewPanelHtml`). |
| 10 | Several saved views on one database (grid, board, calendar side by side) | done | `webui/api/world_workspace.py:648` (`view_save`: grid, board, calendar, list); `webui/static/assimilis-notes.js:10053` (`wsDbHtml`: view tabs, + View). |
| 11 | Open a row as its own page with fields and a body | done | `webui/static/assimilis-notes.js:10067` (`wsRowPropsHtml`: every property, checklist and relation editors) above the row's own blocks; comments work on rows too. |
| 12 | Calculations in a grid (sum, count, average) | done | `webui/api/world_workspace.py:70` (`CALCS`: count, empty, filled, unique, sum, average, median, min, max, range, percent checked) shown in the grid's footer (`webui/static/assimilis-notes.js:9940`). |
| 13 | Comments and reactions on pages and rows | done | `webui/api/world_workspace.py:865` (`comment_add`, on a page or one block) and `:879` (`react`); `webui/static/assimilis-notes.js:9859` (`wsPanelHtml`). |
| 14 | Link pages together: @-mention a page, backlinks | done | `webui/static/assimilis-notes.js:20936` (`@` opens the page picker), `:9627` (mentions render as links), `:9826` (`wsFootHtml`: Linked from); `webui/api/world_workspace.py:860` (`backlinks`). |
| 15 | Search across all pages and databases | done | `webui/api/world_workspace.py:911` (`search`: titles, blocks and row cells, with where and in which database); `webui/static/assimilis-notes.js:9723` (hits with the match marked; opening one scrolls to the block). |
| 16 | Chat with an AI on your own or local models (Ollama) | done | AI Brain object (`webui/static/assimilis-notes.js:33`); local-model settings with Ollama. |
| 17 | AI writes and edits inside a page (summarise, continue, improve) | done | `webui/api/world_workspace.py:1303` (`ai`: summarise, continue, improve, shorter, longer, fix, translate) and `:1338` (`ai_fill`: fill a column's empty cells, matching existing options only); `webui/static/assimilis-notes.js:9824` and `:21278`. Checked with a stub model only. |
| 18 | Templates for pages and databases | done | `webui/api/world_workspace.py:1177` (`_builtin`: meeting notes, to-do list, project tracker with three views, reading list) and `:1282` (`template_save`: save any page or database as one). |
| 19 | Import and export (Markdown, CSV, PDF) | done | `webui/api/world_workspace.py:952` (`export_md`), `:1085` (`import_md`), `:1094` (`export_csv`, formula cells escaped), `:1128` (`import_csv`, types guessed); `webui/static/assimilis-notes.js:21142` (`wsPrint`: Print / PDF). |
| 20 | Team workspace: members, roles, shared editing | partial | Comments carry the member's position or role; members and roles as before (`controlplane/accounts_cli.py:22`). Missing: live co-editing of one page, per-page permissions. |
| 21 | Publish a page to the web / share a read-only link | missing | Needs a public route and an nginx change; not done here. |
| 22 | Local-first: works offline, data on your own machine | partial | The World is local-first (`webui/static/assimilis-notes.js:10-13`, IndexedDB). The workspace's pages are kept on the Assimilis server (the owner's own, `webui/api/world_workspace.py`), so they need it: there is no offline copy yet. |
| 23 | Trash and page history (restore deleted pages, earlier versions) | done | `webui/api/world_workspace.py:378` (`page_trash`), `:386` (`page_restore`), 30 days in the trash; `:419` (`history_restore`: a snapshot when you come back after 2 minutes, 30 kept). |
| 24 | Mobile app (iOS and Android) | partial | The card has a phone layout (`webui/static/assimilis-notes.css:3328`: the page tree folds behind ☰ Pages). Missing: native apps with offline sync. |

**Count:** done 20 · partial 3 · missing 1 · total 24 · **score 89%** ((20 + 1.5) / 24 = 89.6%, rounded down)

**Biggest gaps** (most missed first): (1) publish a page to the web (21); (2) an offline copy of the workspace (22);
(3) live co-editing and per-page permissions (20); (4) native mobile apps (24).
**Plugin card:** `webui/static/assimilis-plugins.json` id `appflowy` ("AppFlowy · assimilated", `"native": "workspace"`) now opens the workspace above. "Run your own AppFlowy instead" still takes the address of an AppFlowy Cloud the owner runs; nothing of that was run here, so it is not counted.

### OpenWhispr (OpenWhispr/openwhispr)
- Replaces: Wispr Flow (voice typing, dictation)
- Licence: MIT, read from `gh api repos/OpenWhispr/openwhispr/license` (SPDX MIT, file `LICENSE`, "Copyright (c) 2024 OpenWhispr Team"). Folders with their own licence: `openwhispr-mobile/LICENSE` (MIT, Gizmo Labs Inc., 2026) and `resources/mediaremote-adapter/LICENSE` (BSD-3-Clause, Jonas van den Berg and contributors). This matches the catalog (`webui/static/assimilis-plugins.json:57` "licence": "MIT", `comes_in: code`) and the DAOP table (`plans/archive/2026-11-16-DAOP-PLAN.md:48`). No mismatch. Assimilis already carries the MIT text for the part it borrowed (`components/assimilis-desktop/lib/OPENWHISPR-LICENSE`; `NOTICE.md:29`). The README also sells a hosted "OpenWhispr Cloud", which is not part of the MIT repo's code.
- Function list from: README "Features" (https://github.com/OpenWhispr/openwhispr) and its CHANGELOG.md (Dictionary, Tone & Style, Dictation, Notes, Meetings, Sync sections); the docs site (docs.openwhispr.com) was not fetched. Repo file names (`DictionaryView.tsx`, `HistoryView.tsx`, `InsightsView.tsx`, `LocalWhisperPicker.tsx`, `cleanup.js`) were used to confirm each row exists.

Re-counted 2026-11-17 after Dictation (OpenWhispr · assimilated, `"native": "dictation"`) went in. MIT allows its
code, but this part is our own code: the World does the work (`webui/api/world_dictation.py`, route
`/api/world/dictation`) with its model, and Assimilis Desktop sends what it heard there before typing it
(`components/assimilis-desktop/main.js:1047-1096`, `lib/dictate.js`, the translate key in `lib/talk.js:51-63`). The
card (`webui/static/assimilis-notes.js:10221-10302`) has Try it, Settings, Dictionary, Apps, History and Insights.
Rows 5, 8, 9, 10, 11 and 19 moved to done. The desktop half ran in node tests only, not in Electron on a real app.

Copy-first pass, 2026-11-17 (no row changes, so the score stays 69%: the table counts what runs, and these rows ran
already). OpenWhispr's own code now does the work in rows 5, 8, 9, 10 and 11, in place of our thin version. Its
original files are in `webui/api/openwhispr/upstream/` (commit `1611a290440c`), and each is ported to Python next to
them, because the server does the polishing. A test runs the originals in Node against the ports. The desktop runs
`toneAppCategories.js` itself (`components/assimilis-desktop/lib/openwhispr/`). What came in: the cleanup prompt
(`prompts.json`) with `<transcript>` wrapping, Tone & Style (four kinds of app, the tone rules, the labels and sample
texts), the app classifier, the check that refuses a cleanup that repeats the transcript, `<think>` stripping, the
cleanup-then-translate chain with the translate prompt, the JSON selection-edit protocol, and the correction learner
(History or Try it › "Fix the words" offers the corrected words for the dictionary).

| # | Function | Status | In Assimilis (file:line) / what's missing |
|---|---|---|---|
| 1 | Dictate into any app: press a hotkey, speak, the words are pasted at the cursor, and your clipboard comes back | done | `components/assimilis-desktop/main.js:1025-1029` and `voiceTypeIt` at `:1050` (Voice typing option, line 1642) call `typeAtCursor` (`components/assimilis-desktop/lib/voicetype.js:38-60`): clipboard, paste keys for macOS, Windows and Linux (X11 and Wayland), then the old clipboard returns. Adapted from OpenWhispr (`voicetype.js:1-9`). |
| 2 | Choose the hotkey; hold to talk or tap for hands-free | partial | Hold-to-talk and tap-to-start-hands-free (`components/assimilis-desktop/lib/talk.js:80-95`) with four chords to choose from: Right Ctrl, Ctrl+Win, Ctrl+Alt, Right Shift (`talk.js:27-48`). Missing: any key or combination you record yourself. |
| 3 | Local, private transcription with Whisper, Parakeet or Cohere models; GPU speed-up; pick the model | partial | The agent's STT can run `faster-whisper` on the server (`ElevEden Platform/eden-agent/tools/transcription_tools.py:4`, `:174`), reached from `webui/api/upload.py:513-552`. The desktop has a 41 MB offline model as a fallback "rough guess" (`main.js:1001`, tray option `main.js:1587`). Missing: a model picker with downloads, Parakeet, Cohere, GPU packs. |
| 4 | Cloud transcription with your own keys | done | Providers `groq`, `openai`, `mistral`, `xai`, `elevenlabs`, `deepinfra`, plus command and plugin providers (`transcription_tools.py:4-9`); the World uses them through `/api/transcribe` (`webui/api/routes.py:18268`, `upload.py:513`) and reports which is active (`upload.py:684`). |
| 5 | Dictation translation: a second hotkey dictates in one language and pastes another | done | Hold Left Shift with the talk keys (`lib/talk.js:51-63`, only when a language is set) and the words are translated by the World's model into the language chosen on the card (`world_dictation.py` `polish`, mode `translate`). It is OpenWhispr's chain: the cleanup first, then its translate prompt (`webui/api/openwhispr/translation_chain.py`, `prompts.py`). An empty translation types the cleaned words, as OpenWhispr does; if the World can't be reached, nothing is typed (`lib/dictate.js` `fallback`). |
| 6 | Voice assistant hotkey: what you say goes to the AI as a command, with no wake word | done | With Voice typing off, the same hold-to-talk sends the words to the agent (`main.js:1021-1028`, `route(said, { voice: true })`) and speaks the answer. |
| 7 | AI agent you talk to by name, with your choice of models (GPT, Claude, Gemini, local, and so on) | done | Wake word "Hey Assimilis" (`main.js:1596`), a model provider list (`components/assimilis-desktop/lib/brain.js:7`, exported at `brain.js:188`), and the World's AI Brain objects. |
| 8 | Edit highlighted text in place by voice | done | With "edit a selection" on (Settings, off by default), the desktop reads the selection with a marker copy (`lib/dictate.js` `grabSelection`), and the World's model edits it with OpenWhispr's selection-edit prompt and JSON answer (`webui/api/openwhispr/selection_editing.py`): an answer that isn't the JSON object, or a question about the selection, is never pasted. If it fails, the selection is left as it was. Editors that copy the whole line when nothing is selected (VS Code) will hand that line over. |
| 9 | AI cleanup of dictation (filler words, punctuation, repeats) | done | OpenWhispr's cleanup prompt, read from its own `prompts.json`, with the transcript in `<transcript>` tags (`webui/api/openwhispr/prompts.py`; `world_dictation.py` `_cleanup`). A reasoning model's `<think>` blocks are stripped and a reply that repeats the transcript is refused (`strip_thinking.py`, `cleanup_output.py`). Without a model, or when its answer fails, plain rules do it (`rule_cleanup`). The words are never lost. |
| 10 | Tone and style for each kind of app (personal, work, email) | done | OpenWhispr's Tone & Style: personal messages, work messages, emails and other apps, each with the tone you pick from its sample texts (Settings), and its tone sentences in the prompt (`webui/api/openwhispr/tone_style.py`). The desktop finds the kind of app with OpenWhispr's own classifier on the app's name, bundle id and window title (`components/assimilis-desktop/lib/openwhispr/toneAppCategories.js`, `lib/dictate.js` `toneCategory`); only the kind is sent, never the title. Apps you name on the Apps tab keep our tones on top. |
| 11 | Custom dictionary of names and terms (import, shared team list) | done | Words with what the speech model hears instead, applied before and after the cleanup and given to the model with OpenWhispr's dictionary sentence (`apply_dictionary`, `prompts.py` `append_dictionary_suffix`); import a text or CSV list and export it. OpenWhispr's correction learner offers words from a dictation you correct ("Fix the words", `correction_learner.py`). Kept on the World, so everyone on it shares the list. It corrects the text after transcription; it is not fed to the speech model as hotwords. |
| 12 | Send a screenshot or a circled part of the screen as context with what you say | done | Circling while the talk keys are held, the circled area goes with the words (`main.js:925-930`, `pendingArea` at `main.js:565`). OpenWhispr's is an opt-in full screenshot; this is the same idea. |
| 13 | Meeting transcription: auto-detect Zoom, Teams, FaceTime and record live | missing | No meeting detection or call recording. |
| 14 | Local speaker diarization and voice fingerprints | missing | No speaker labels (`upload.py:540-552` returns one text string). |
| 15 | Calendar links (Google, Microsoft, Apple) for meeting notes | missing | No calendar integration in the World or the desktop. |
| 16 | Notes: create, organize in folders, search, AI actions on a note | partial | The World's Notes object has Books, sections and pages (`webui/static/assimilis-notes.js:15917`, `addNoteBook` `:19945`) and the agent can work on them. Missing: semantic search over notes, the one-click AI actions and templates, a voice-first note. |
| 17 | Team spaces and sharing notes on the web (link, domain, invite only) | partial | Public read-only share links for a conversation (`webui/api/shares.py:1-8`, `/api/share/create` `webui/api/routes.py:18561`, revoke `:18534`). Missing: notes sharing, team spaces with roles, domain or invite-only visibility. |
| 18 | Import audio or video files, or paste a YouTube URL, and transcribe, with optional speakers | partial | `/api/transcribe` accepts an uploaded file of any audio type and returns text (`upload.py:513-552`, 25 MB cap in the World's helper `assimilis-notes.js:19559`). Missing: a drop-in screen, batch upload, URL import, speakers, timings. |
| 19 | Dictation history and insights (what you dictated, usage) | done | History on the card with search, copy, delete and clear; counts are always kept, the words only when "Keep what I dictate" is on (default off). Insights: dictations, words, minutes spoken, words a minute, minutes saved against typing, by app and by day (`insights` `:333`). |
| 20 | Public API and MCP to manage notes and transcriptions | partial | The World has its own authed HTTP API (for example `/api/transcribe` `routes.py:18268`) and an MCP client view (`webui/api/mcp_runtime.py`). I did not find an MCP server for notes or transcripts. |
| 21 | Enterprise controls: organization policy, company SSO and SCIM, managed cloud access | partial | OIDC sign-in exists (`webui/api/auth_oidc.py`). Missing: policy, SCIM, centrally managed provider access. |

**Count:** done 11 · partial 7 · missing 3 · total 21 · **score 69%** ((11 + 3.5) / 21 = 69.0%). It was 40% before Dictation (2026-11-17).

**Biggest gaps** (in order): (1) meeting transcription with speakers (rows 13, 14); (2) a model picker for local speech models with GPU (row 3); (3) a hotkey you record yourself (row 2); (4) calendar links for meeting notes (row 15).

**Plugin card:** `openwhispr` in `webui/static/assimilis-plugins.json` ("OpenWhispr · assimilated", `"native": "dictation"`) opens the Dictation card. Voice typing itself is still switched on in Assimilis Desktop (Tray > Voice typing).

### OpenProject (opf/openproject)
- Replaces: Asana
- Licence: GPL-3.0, read from `gh api repos/opf/openproject/license` (root `LICENSE`) and the README ("licensed under the terms of the GNU General Public License version 3", with a `COPYRIGHT` file) on 2026-11-17. Folders with their own licence text: `lib_static/plugins/acts_as_journalized/LICENSE` (parts under different copyright terms, derived from Redmine/vestal_versions), `modules/gitlab_integration/LICENSE`, `modules/openid_connect/.../LICENSE.md` (images), fonts under `public/fonts/*` (OFL), and the OpenProject icon font (CC BY 3.0).
  Matches the catalog (`webui/static/assimilis-plugins.json`, "GPL-3.0") and the DAOP table (`plans/archive/2026-11-16-DAOP-PLAN.md:49`, GPL-3.0, "Plugin object"). No mismatch.
- Function list from: the README key-features list (https://github.com/opf/openproject), and the upstream `modules/` folder (backlogs, boards, budgets, calendar, costs, documents, gantt, github_integration, gitlab_integration, meeting, team_planner, wikis, webhooks, storages, xls_export, overviews, reporting, llm, and others), read with `gh api`; nothing run.

Where Assimilis does this today: the agent task board is `webui/api/kanban_bridge.py` (a bridge to the Hermes kanban DB, routes `/api/kanban/*`, `handle_kanban_get` `:1183`, post `:1247`, patch `:1301`, delete `:1342`) and the World `board` object (`webui/static/assimilis-notes.js:7087`). Those are agent task cards, not a project-management system. `webui/api/goals.py` is the persistent chat-session goal for the agent (`goal_command_payload` `:525`, `evaluate_goal_after_turn` `:656`), not project goals, so no row counts it.

| # | Function | Status | In Assimilis (file:line) / what's missing |
|---|---|---|---|
| 1 | Work packages: create and edit tasks, bugs, features with status, priority, assignee, description | done | `webui/api/world_projects.py:444` (`package_save`: task, feature, bug or milestone; status, priority, assignee, start, working days, estimate, version, sprint, parent, notes), edited in the projects card (`assimilis-notes.js:9203`, `projPkgEditor`). |
| 2 | Parent/child and task relations (blocks, follows, precedes) | partial | `world_projects.py:506` (`link`: follows and precedes with a lag in working days; loops refused, `:250`), parent and child (`:444`); drawn on the Gantt (`assimilis-notes.js:9028`). Missing: "blocks", "relates to" and "duplicates". |
| 3 | Comments and activity history on a work package | partial | `kanban_bridge.py:490` (comment), `:533` (detail with comments, events, runs), `:550` events, `:1084` live SSE. The World `board` card (`assimilis-notes.js:7149-7153`) shows no comments. |
| 4 | Agile boards (Kanban) with status columns and moving cards | partial | `assimilis-notes.js:7088-7098` and `:7149`: six fixed columns (`BOARD_COLUMNS` `:7034`), move by drop-down; server columns `kanban_bridge.py:32`. Missing: drag and drop, assignee/version/subproject boards, custom columns. |
| 5 | Several boards, create/rename/delete/switch | done | `kanban_bridge.py:830` (list), `:868` (create), `:911` (update), `:947` (delete), `:985` (switch); `assimilis-notes.js:7089` (`boardId`). |
| 6 | Gantt chart with bars, dependencies and critical path | done | `assimilis-notes.js:9028` (`projGanttHtml`: bars by day, days off shaded, milestones, link arrows, today line); critical path by the critical path method, `world_projects.py:288`. |
| 7 | Scheduling: automatic rescheduling, milestones, working days | done | `world_projects.py:265` (`schedule`: followers move after what they follow, never earlier; runs after every change and link, `:604`); "Keep my dates" (manual) packages stay put; working weekdays and days off per project (`:147`). |
| 8 | Projects, sub-projects and portfolios | done | `world_projects.py:395` (`project_save`, parent projects, loops refused); the "All projects" view (`assimilis-notes.js:9190`): progress, late work, next milestone, dates and hours per project, from `derived` (`world_projects.py:349`). |
| 9 | Time tracking (log hours on a work package, timesheets) | done | `world_projects.py:558` (`time_log`: package, day, hours, who, note); the Time view logs and lists them, with a weekly timesheet per person (`assimilis-notes.js:9158`, `:9176`). |
| 10 | Cost reporting and budgets | partial | An hour budget and an hourly rate per project: hours logged, estimated, % of budget used and the cost (`world_projects.py:349`, shown at `assimilis-notes.js:9158`). Missing: cost types, material costs and cost reports. |
| 11 | Product roadmap, versions and release planning | done | Versions with a due date and status (`world_projects.py:525`); the Roadmap view shows each version's progress and its work packages (`assimilis-notes.js:9144`). |
| 12 | Scrum: backlog, sprints, task board per sprint, burndown | done | Sprints (`world_projects.py:525`), burndown by day with the ideal line (`:333`); the Sprints view has the backlog, "Add to sprint" and the burndown chart (`assimilis-notes.js:9126`, `:9112`); the Board shows one sprint's packages by status (`:9100`). |
| 13 | Wiki pages per project | partial | Note object with books, sections, pages: `assimilis-notes.js:15893`. Missing: wiki tree, page history, per-project scope. |
| 14 | Forums and news | missing | None. |
| 15 | Meeting agendas and minutes | missing | None. |
| 16 | Filter, sort, group and save work package views | partial | `kanban_bridge.py:206-264` (filter by tenant, assignee, include archived), `:660` assignee list. Missing: saved queries, sort, group-by, field filters. |
| 17 | Custom fields on work packages | partial | Custom schema exists for records objects (`assimilis-notes.js:7191-7193`), not for kanban tasks. |
| 18 | Roles, permissions and members per project | partial | Roles admin/client/staff `controlplane/accounts_cli.py:22`; positions with access per collection `assimilis-notes.js:8549`. Not per project or per board. |
| 19 | Calendar and team planner views | done | Month calendar (`assimilis-notes.js:9079`); the Team view is the planner: a band per person with their open work on the days it runs (`:9028`, `team`). |
| 20 | Bulk edit of work packages | partial | `kanban_bridge.py:700` (`_bulk_tasks_payload`: status, assignee, priority, archive on many ids). The World board has no multi-select (`assimilis-notes.js:7149`). |
| 21 | REST API for work packages | done | `kanban_bridge.py:1183-1342` (GET/POST/PATCH/DELETE under `/api/kanban/*`, tasks, links, comments, boards, bulk, stats `:641`, events). |
| 22 | Integrations: GitHub, GitLab, Nextcloud/file storage | missing | No GitHub or GitLab link to tasks (only env-token handling in `webui/api/config.py:2281`). |
| 23 | Export work package lists (Excel, CSV, PDF) | partial | CSV that opens in Excel, with formula-looking cells made text (`world_projects.py:581`, "Export CSV" `assimilis-notes.js:9307`). Missing: PDF, and a real .xlsx. |
| 24 | Attachments on work packages | missing | No attachments on kanban tasks. |
| 25 | Project overview with dashboards and widgets | partial | `kanban_bridge.py:641` (`_stats_payload`: counts by status and assignee); Main Object deck `webui/api/main_object.py:20-32`. Missing: configurable widgets per project, charts of work package data. |
| 26 | Notifications and reminders on work package changes | missing | Task events stream to the page (`kanban_bridge.py:1084`) but nothing notifies a person; Automation object (`assimilis-notes.js:12516`) is not tied to tasks. |

**Count:** done 10 · partial 11 · missing 5 · total 26 · **score 59%** ((10 + 5.5) / 26 = 59.6%, rounded down). It was 26% before the projects card (2026-11-17).

**The projects card** (OpenProject · assimilated, our own code, `webui/api/world_projects.py` and `PLUG_NATIVE.projects`) is separate from the agents' kanban (`kanban_bridge.py`), which stays the agents' task queue with no dates or links. Rows 3, 4, 5, 16, 17, 18, 20, 21 and 25 still count the kanban, as before.

**Biggest gaps** (most missed first): (1) meetings, forums and wikis per project (rows 13, 14, 15); (2) attachments, notifications and the GitHub/GitLab links (24, 26, 22); (3) members and roles per project (18); (4) saved filters, sort and group (16); (5) cost types and PDF export (10, 23).
**Plugin card:** `webui/static/assimilis-plugins.json` id `openproject` ("OpenProject · assimilated", plugin, GPL-3.0) opens OpenProject's own web page when the owner types the address of an instance they run (hint: Docker, usually http://localhost:8080). Nothing was run here, so it is not counted.

### Cal.com (calcom/cal.com)
- Replaces: Calendly
- Licence: MIT, read today (2026-11-17) from `gh api repos/calcom/cal.com/license` and the raw `LICENSE` file ("Copyright (c) 2020-present Cal.com, Inc."). **No folder has a non-MIT licence any more.** The tree has no `ee/` folder at all (0 paths match `/ee/`), so `packages/features/ee` and an "ee" part of `apps/api/v2` do not exist today. The only extra `LICENSE` files are `apps/api/v2/src/platform/LICENSE`, `packages/app-store/hitpay/LICENSE`, `packages/app-store/stripepayment/LICENSE` and `packages/embeds/embed-{core,react,snippet}/LICENSE`; I read the top of each and all are the same MIT text. DAOP's "ask Shakir before using any folder with its own licence" has nothing to apply to right now (the folders above are MIT; ask anyway if a future pull brings back an `ee/` folder).
- **Important finding: `calcom/cal.com` and `calcom/cal.diy` are now the same repository.** `gh api repos/calcom/cal.com` returns `full_name: calcom/cal.diy`, id 350360184, homepage `https://cal.diy`, README titled "Cal.diy". Cal.diy is Cal.com's open source community edition, a fork with all enterprise/commercial code removed (README: "No enterprise features — Teams, Organizations, Insights, Workflows, SSO/SAML, and other EE-only features have been removed"), self-host only, "strictly recommended for personal, non-production use". The README says commercial use should go to the hosted Cal.com. So "the original" for this table is what is in the repo today; hosted Cal.com's EE features (Workflows, Insights, Organizations, SSO) are not in the code.
- Licence mismatch with catalog / DAOP: **no mismatch on the SPDX id** (catalog `"licence": "MIT"` at `webui/static/assimilis-plugins.json:72`; DAOP table line 50 says MIT). Both should say "the repo is now Cal.diy, no `ee/` folder exists". The catalog note at `webui/static/assimilis-plugins.json:77` already says the two are the same repo.
- Function list from: the repo README (`gh api repos/calcom/cal.com/readme`, which is the Cal.diy README), the Prisma schema `packages/prisma/schema.prisma` (models `EventType`, `Schedule`, `Availability`, `Host`, `BookingSeat`, `HashedLink`, `Webhook`, `ApiKey`, `OutOfOfficeEntry`, `TravelSchedule`, `InstantMeetingToken`, `Payment`; enum `SchedulingType` = ROUND_ROBIN / COLLECTIVE / MANAGED; EventType columns such as `seatsPerTimeSlot`, `recurringEvent`, `requiresConfirmation`, `minimumBookingNotice`, `beforeEventBuffer`, `bookingLimits`, `durationLimits`, `bookingFields`, `successRedirectUrl`), the tRPC router folders under `packages/trpc/server/routers/viewer/`, `packages/features/*`, `packages/app-store/*` (154 entries) and `packages/embeds/*`. The docs site files in the repo (`apps/docs/content/`) cover only install, deploy and a few app set-ups, so they are not a feature list.

| # | Function | Status | In Assimilis (file:line) / what's missing |
|---|---|---|---|
| 1 | Public booking page with a shareable link per event type | done | The booking page at `/book/<token>` (nginx), served by `webui/api/world_booking.py` (`public_get`, `public_post`). Each event type has its own secret link. |
| 2 | Event types (title, length, several lengths, description, location) | done | Event types with a title, one or more lengths, a description and a location (`clean_type`). They're made in the World's booking card. |
| 3 | Availability schedules: weekly hours and date overrides, several schedules | done | Weekly hours in the event type's own time zone, plus date overrides for a day off or other hours (`hours`, `overrides`, `free_slots`). Each event type is its own schedule. Since 2026-11-17 the times come from Cal.com's own `buildDateRanges` and `getSlots` (`webui/api/calcom`, run in Node; `_calcom_ask` turns the hours into its Availability rows). |
| 4 | Time zones: booker's zone detected, host travel schedule | done | The booker's time zone is picked from the browser by a tiny script under a nonce CSP, and can be changed. The host's zone is set per event type. Trips (`travel`, `_spans`) are date ranges with a zone: on those days the hours are read in the trip's zone, for every event type (`free_slots`); Cal.com's own `travelSchedules` code does that now. |
| 5 | Check connected calendars for conflicts (Google, Outlook, Apple, CalDAV, ICS feed) | partial | Reads Google Calendar events only: `ElevEden Platform/eden-agent/skills/productivity/google-workspace/scripts/google_api.py:526` (`calendar_list`). No Outlook/Apple/CalDAV/ICS, and no free/busy check against slots. World lists Google Calendar as a connection: `webui/static/assimilis-notes.js:12628`. |
| 6 | Write each booking to a destination calendar | partial | Can create and delete a Google event with attendees: `google_api.py:580` (`calendar_create`, attendees at 590), `google_api.py:618` (`calendar_delete`). Not tied to any booking record. |
| 7 | Video link on the booking (Cal Video, Zoom, Meet, Teams, etc.) | done | "A new Jitsi room for each booking" (`video: jitsi`): each booking gets its own unguessable `meet.jit.si` room, shown after booking, on the owner's card and in the calendar file, with no account. A fixed link per event type still works. Zoom, Meet and Teams rooms aren't made (each needs a sign-in). |
| 8 | Booker confirms, reschedules and cancels from email links | partial | The booker's own link (`?manage=<secret>`) cancels or moves the booking, and gives a calendar file. Nothing is emailed. |
| 9 | Buffers, minimum notice, booking window, slot interval, daily/weekly booking and duration limits | done | Buffers before and after, minimum notice, days ahead, slot step, the most a day and a week, and the most minutes a day (`free_slots`). All the owner's bookings block each other. The buffers follow Cal.com's `getBusyTimes.ts` (ported line for line in `webui/api/calcom/__init__.py`: both event types' buffers), and the minimum notice and slot step are its `getSlots`; days ahead and the limits per day, week and minutes are still our code. |
| 10 | Opt-in bookings: host must confirm | done | "I confirm each booking first": a booking waits until the owner confirms or declines it on the card. It holds its time meanwhile. |
| 11 | Round-robin team scheduling | missing | None (Cal.diy keeps `SchedulingType.ROUND_ROBIN` and `Host`). |
| 12 | Collective team scheduling (everyone must be free) | missing | None. |
| 13 | Recurring bookings | done | The booker picks up to `repeat_max` times (12 at most), every 1 to 4 weeks or months (`book`, `_add_months`). All or nothing; each time keeps its wall-clock time; "Cancel this one and the later ones" (`cancel_series`); the calendar file has the whole series. |
| 14 | Seated / group events (many attendees in one slot) | done | Seats per time: several people book the same time until it's full (`seats`); the seats rule is Cal.com's (`getBusyTimes.ts`: a seat doesn't block until the time is full, for the same event type only). |
| 15 | Custom booking questions | done | Up to 10 questions per event type, each optional or needed (`questions`). |
| 16 | Take payment when booking (Stripe, PayPal, others) | missing | No booking payments in `webui/api` or `controlplane/`. |
| 17 | Email/SMS/WhatsApp reminders to attendees | missing | HES reminders are for the owner's own tasks (`organelle/hes/store.py:489`), not attendees. |
| 18 | Webhooks on booking created, rescheduled, cancelled | missing | Hermes has an inbound webhook platform (`ElevEden Platform/eden-agent/gateway/platforms/webhook.py`), which is the opposite direction. |
| 19 | Public REST API and API keys | missing | None for bookings. |
| 20 | Embed the booker in a website (inline, popup, React) | done | The card gives an inline iframe snippet and a button snippet that opens the page in a dialog (`bookEmbedHtml`). The CSP allows framing only by the https sites listed on that event type (`csp`, `_embed_for`). No React package; the iframe works inside React. |
| 21 | Out-of-office and public-holiday blocks | partial | Time off is date ranges for every event type (`away`, `_spans`), as well as days off per type; both go through Cal.com's own out-of-office and zero-length override code. There are no public-holiday calendars, and no "send bookers to someone else" while away (that needs team members). |
| 22 | Private one-time or hashed links for an event type | done | Every event type's link is a secret token. "New link" replaces it (the old one stops at once), and switching the type off makes its link show nothing. |
| 23 | Instant meetings (book "now") | missing | None. |

**Count:** done 12 · partial 4 · missing 7 · total 23 · **score 60%** ((12 + 2) / 23 = 60.9%, rounded down). Was 4% before the booking pages and 47% after the first pass (2026-11-17). Running Cal.com's own slot code (copy-first, 2026-11-17) didn't change the count: rows 3, 4, 9, 14 and 21 were already done or partial, and now run its code. Its own 93 tests for that code pass here, in UTC (`webui/tests/test_world_booking.py`). On a server without Node the World's own slot code still gives the times; for plain hours they are the same.

**Biggest gaps** (in order): 18 webhooks, 19 API keys and REST, 17 reminders (needs mail or a message channel), 16 payments (needs a payment provider), 11 and 12 team scheduling (needs team members), 5 connected calendars (needs sign-ins).
**Plugin card:** `webui/static/assimilis-plugins.json:71-77` ("Cal.com · assimilated", `comes_in: code`, `runs: either`) opens Cal.com's own GUI when the owner runs it and types its address (hint `http://localhost:3000`); nothing was run here, so it is not counted. Optional extra not counted: Hermes ships a Calendly MCP entry (`ElevEden Platform/eden-agent/optional-mcps/calendly/manifest.yaml`), which is the paid tool, not this swap.

### Chatwoot (chatwoot/chatwoot)
- Replaces: Intercom
- Licence: `gh api repos/chatwoot/chatwoot/license` reports `NOASSERTION` (GitHub cannot name it because of the split), and the raw `LICENSE` (read 2026-11-17) says: everything outside `enterprise/` is MIT Expat ("Copyright (c) 2017-2026 Chatwoot Inc."); everything under `enterprise/` is under `enterprise/LICENSE` (the Chatwoot Enterprise licence: usable in production only with a Chatwoot subscription / agreement and a valid licence for the number of seats); third-party components keep their own licences. The `enterprise/` folder exists and is large: Captain (AI agent: assistants, documents, custom tools, MCP), SLAs, agent capacity policies, SAML, Twilio voice and calls, custom domains, campaign recipients. Those are marked "(enterprise)" below. DAOP says to ask Shakir before using `enterprise/`.
- Licence mismatch: none. Catalog `webui/static/assimilis-plugins.json:81` says `MIT` with the note "MIT, except enterprise/" (line 86) and DAOP table line 51 says the same. Accurate, with the caveat that the SPDX field alone reads "MIT" while a large part of the product's AI and SLA features is not MIT.
- Function list from: the Chatwoot README (`gh api repos/chatwoot/chatwoot/readme`: "Omnichannel Support Desk", "Help center portal", "Collaboration & Productivity", "Customer Data & Segmentation", "Integrations", "Reports & Insights", "Captain"), plus the repo tree (`app/models/channel/*.rb`: api, email, facebook_page, instagram, line, sms, telegram, tiktok, twilio_sms, twitter_profile, web_widget, whatsapp; `app/javascript/dashboard/routes/dashboard/*`: campaigns, contacts, conversation, customviews, helpcenter, inbox, captain, settings, shopify; `enterprise/app/models/*`). Pre-chat forms are folded into the widget row.

| # | Function | Status | In Assimilis (file:line) / what's missing |
|---|---|---|---|
| 1 | One inbox across channels, one queue | done | Communication object ("All channels · one queue", filter chips, per-conversation list): `webui/static/assimilis-notes.js:7531` (`buildCommBodyHtml`), queue banner at 7569; the object type at 70; server `organelle/channels/wahgwan/hub/linked.py:701` (`queue`), route `controlplane/api.py:403`. Test: `webui/tests/test_object_world_comms.py:15`. |
| 2 | Live chat widget on a website (visitor id, poll, origin allow-list, embed code); pre-chat form | done | The bubble is Chatwoot's own website SDK, run as it is (2026-11-17): `components/chatwoot/app/javascript/entrypoints/sdk.js` and `sdk/*`, served as modules from `controlplane/webchat_sdk/` (`controlplane/api.py:366`, `webchat_sdk_file`); the "Website code" is Chatwoot's embed code (`webui/static/assimilis-notes.js:23446`, `commWidgetCode`, from `app/models/channel/web_widget.rb`). Inside the SDK's window is our own page in Chatwoot's place (`controlplane/webchat_frame.js`, served by `controlplane/api.py:383`, framed only by the listed websites: `organelle/channels/wahgwan/hub/webchat.py:48`), speaking the SDK's messages, on the same visitor routes (`webchat.py:59` post, 105 poll). Checked in a browser on a sample page: the bubble, its window, sending, the owner's reply, the unread dot, the visitor kept by the SDK's cookie, `setUser`'s name, dark mode and phone width. Tests `controlplane/tests/test_webchat_chatwoot.py` (with Chatwoot's own 67). The old `controlplane/webchat_widget.js` still answers for sites that carry it. No pre-chat form (only `setUser`'s name), no popout. |
| 3 | Email channel in the inbox | partial | Hub lets an owner add `email`/`gmail` account records (`organelle/channels/wahgwan/hub/__init__.py:181`) and Hermes has an email adapter for the agent (`ElevEden Platform/eden-agent/plugins/platforms/email/adapter.py:449`). Missing: no email ingest into the hub inbox (the only ingest functions are `ingress.py:60` WhatsApp and the web chat). |
| 4 | WhatsApp channel | done | Verified WhatsApp ingress `organelle/channels/wahgwan/hub/ingress.py:60` (`ingest_whatsapp`), linked-phone chats and profiles `hub/linked.py:1`, send queue `hub/dispatch.py:69`; Hermes Cloud adapter `ElevEden Platform/eden-agent/gateway/platforms/whatsapp_cloud.py`. Note: `organelle/channels/wahgwan/README.md` calls the deployed state a disconnected preview (no phone paired); the code is here, a live connection was not checked. |
| 5 | Telegram channel | partial | Account type accepted by the hub (`hub/__init__.py:181`); Hermes Telegram adapter `ElevEden Platform/eden-agent/plugins/platforms/telegram/adapter.py:514`. Not ingested into the hub inbox. |
| 6 | Facebook, Instagram, X (Twitter) and TikTok channels | missing | Not in the hub channel list (`hub/__init__.py:181`) and no Hermes adapter for them. |
| 7 | SMS and LINE channels | partial | Hermes adapters exist (`ElevEden Platform/eden-agent/plugins/platforms/sms/adapter.py:85`, `.../line/adapter.py:378`) but they are not in the hub channel list (`hub/__init__.py:181`). |
| 8 | Assign a conversation to an agent (open, claim, assign, resolve) | done | `organelle/channels/wahgwan/hub/team.py:187` (`change_handoff`, actions open/claim/assign/resolve, version check, "Already assigned" guard); buttons "Take over" / "Give back to AI" `webui/static/assimilis-notes.js:18955`. |
| 9 | Teams and agent roles | partial | Per-bot staff grants and owner/staff roles: `hub/team.py:155` (`set_staff_grant`). Missing: named teams, team inboxes. |
| 10 | Auto-assignment by availability and agent capacity (capacity policy is enterprise) | missing | Assignment is manual only (`team.py:187`). |
| 11 | Private notes and @mentions between agents | done | Notes on each conversation, never sent to the customer, up to 200 each; @mentions only reach people who can see the conversation (the owner, staff granted on it); "Notes for you" with unread counts and mark read: `organelle/channels/wahgwan/hub/helpdesk.py:445` (`_hd_add_note`), 105 (`_hd_people`), ops `note`, `delete_note`, `mentions`, `read` from 528. In the World inbox `webui/static/assimilis-notes.js:7570` (`hdConvHtml`), 7589 (mentions); for staff on the Wha Gwan page `webui/deployment/wahgwan.js:995` (`hdRender`). Tests `organelle/channels/wahgwan/tests/test_helpdesk.py:117`, 185. |
| 12 | Labels to categorise conversations | done | Owner-made labels with colours (up to 50), up to 10 on a conversation, a filter chip per label with counts, a dot on each row; rules can add them: `organelle/channels/wahgwan/hub/helpdesk.py:178` (`_hd_labels`), op `tag`; card tab `webui/static/assimilis-notes.js:10632` (`hdCardHtml`), inbox 7570. The fixed pipeline stages stay as they were. Test `test_helpdesk.py:65`. |
| 13 | Canned responses | done | Saved replies (up to 60) with `{name}` filled in, picked into the reply box: `organelle/channels/wahgwan/hub/helpdesk.py:196` (`_hd_canned`); "Saved reply…" in the inbox `webui/static/assimilis-notes.js:22830` (`hdCanned`); staff can read them (`test_helpdesk.py:65`). The staff reply box on the Wha Gwan page does not offer them yet. |
| 14 | Search, filters, saved views | done | Search plus filters by status, stage, label, channel and attribute, combined; each person's own saved views (up to 20): `organelle/channels/wahgwan/hub/helpdesk.py:635` (`views`, `save_views`); `webui/static/assimilis-notes.js:7595` (`hdViewsHtml`). Test `test_helpdesk.py:234`. |
| 15 | Contacts: profile, history, corrections, export, delete | done | `organelle/channels/wahgwan/hub/customers.py:89` (directory), 108 (`correct_customer`), 149 (`customers_csv`), 164 (`delete_customer`); profile and remembered facts panel `assimilis-notes.js:7544`. |
| 16 | Custom attributes and contact segments | done | Owner-defined attributes (text, number, date, list, checkbox; up to 30) filled in on each conversation, filterable, and a filtered list saved as a view is the segment: `organelle/channels/wahgwan/hub/helpdesk.py:213` (`_hd_attributes`), 321 (`_hd_values`), op `attrs`; inbox "Details" `webui/static/assimilis-notes.js:7570`. The auto-filled facts (`hub/linked.py:15`) stay. A campaign cannot target a view yet (row 19). |
| 17 | Business hours and auto-responders | partial | Weekly hours in the business's time zone (up to 3 spans a day), "Open now" or when it opens next on the inbox, and an away message with `{opens}` and `{ref}` that replaces the holding message while a customer waits for a person: `organelle/channels/wahgwan/hub/helpdesk.py:242` (`_hd_hours`), 355 (`_hd_open`), 372 (`_hd_away`), used at `hub/holding.py:63`. Test `test_helpdesk.py:212`. Missing: the web chat bubble does not show away or online, and a closed hour with no one waiting gets no away reply (the AI answers, by design). |
| 18 | Automation rules and macros | partial | Rules (up to 20) on every customer message, from verified WhatsApp ingress and the web chat: when words, channels, first message or closed hours match, they add labels, fill attributes, and leave a note that tells people. They never reply, assign or pause the AI, and a broken rule never loses the message: `organelle/channels/wahgwan/hub/helpdesk.py:276` (`_hd_rules`), 383 (`_hd_inbound`), called at `hub/ingress.py:115` and `hub/webchat.py:86`. Test `test_helpdesk.py:153`. Missing: macros (one button that runs several actions), and rules on other events (assignment, resolve). The card has no editor for a rule's attributes (the API takes them). |
| 19 | Campaigns: proactive messages (campaign recipients are enterprise) | partial | Quiet-lead follow-up and "Hunt" mode: `hub/config.py:26` (`follow_up_minutes`), button `assimilis-notes.js:18978`. Missing: broadcast campaigns, widget triggers. |
| 20 | Live view of ongoing conversations | partial | Manual refresh plus counts by stage and "need a person": `assimilis-notes.js:7519` (`commSummary`), 7565 (refresh), `commReport` 7593. No live push, no agent activity view. |
| 21 | Reports (conversation, agent, inbox, label, team), CSAT, downloadable | partial | 7, 30 or 90 days: conversations, new customers, messages in, replies by the AI and by people, taken over, given back, waiting now, median first reply and time to give back, by person, label, channel and day (in the business's time zone), and a CSV: `organelle/channels/wahgwan/hub/helpdesk.py:461` (`_hd_report`); card `webui/static/assimilis-notes.js:10563` (`hdReportHtml`), CSV 22079. Test `test_helpdesk.py:247`. Missing: CSAT (needs a survey sent after each conversation) and team reports (no teams, row 9). |
| 22 | AI agent / bots answer customers, with handoff to a person (Captain is enterprise; Dialogflow) | done | Engine stages `organelle/channels/wahgwan/engine/pipeline.py:125` (`bot_stage`), auto-reply setting `hub/config.py:20`, handoff pause `hub/team.py:187`, AI draft from conversation and memory `assimilis-notes.js:18984`. Native code, not Captain's. |
| 23 | Help Center portal (articles, FAQs) | missing | None. |
| 24 | Integrations: Slack, Shopify, Linear, Dashboard Apps, Google Translate | missing | Slack/Discord appear only as channel account types (`hub/__init__.py:181`); no Shopify, Linear, dashboard apps or translation. |
| 25 | Public API and webhooks | missing | The hub HTTP API (`controlplane/api.py:403`) is session-scoped for the owner's browser, not a third-party API; no outgoing webhooks. |

**Count:** done 11 · partial 9 · missing 5 · total 25 · **score 62%** (was 44%; counting `enterprise/` features as part of the original, as the README sells them: 3 of the 25 rows are mostly enterprise, rows 10, 19 and 22).

**Biggest gaps** (in order): 6 social channels (Facebook, Instagram, X, TikTok), 10 auto-assignment, 23 help center, 24 integrations, 25 public API and webhooks; then CSAT (21), macros (18) and teams (9).

**The help desk (built 2026-11-17):** rows 11, 12, 13, 14 and 16 are now done and 18 and 21 partial. It is our own code in the hub (`organelle/channels/wahgwan/hub/helpdesk.py`), written from Chatwoot's feature list; nothing from `enterprise/` is used.
**Chatwoot's code in (2026-11-17):** row 2's bubble is now Chatwoot's own website SDK (above), from commit `d4433cfe1bee`, with js-cookie 3.0.5 and color2k 2.0.3 under it (`NOTICE.md`, `docs/COPY-LEDGER.md`). It was already counted done, so the score stays 62%. The owner sets it up on the Chatwoot card (`"native": "helpdesk"`), works it in the Communication object's inbox, and staff see their notes on the Wha Gwan page.
**Plugin card:** `webui/static/assimilis-plugins.json:80-87` ("Chatwoot · assimilated", `comes_in: code`) opens Chatwoot's own GUI when the owner runs it and types its address (hint `http://localhost:3000`); nothing was run here, so it is not counted. Note `webui/api/gateway_chat.py` is the browser-to-Hermes chat bridge for the owner's own agent chat, not a customer inbox, so it is not counted.

### Cap (CapSoftware/Cap)
- Replaces: Loom
- Licence: **AGPL-3.0 for everything except the `cap-camera*` and `scap-*` crate families, which are MIT.** Read 2026-11-17 from the raw `LICENSE` file (`gh api repos/CapSoftware/Cap/license`; GitHub shows `NOASSERTION` because of the split) and the README "License" section. The LICENSE says: "All code residing in the `cap-camera*` and `scap-*` families of crates is licensed under the MIT License (see licenses/LICENSE-MIT)... All other content not mentioned above is available under the AGPLv3 license". `licenses/LICENSE-MIT` exists in the tree. Third-party code (for example `vendor/wgpu-hal`, `crates/rnnoise/vendor`) keeps its own licence. No separate "enterprise" folder.
- **Licence mismatch: DAOP is wrong, the catalog is right.** The DAOP table (`plans/archive/2026-11-16-DAOP-PLAN.md`, the Cap row near line 52) says MIT and "Code in or plugin". The LICENSE file says AGPL-3.0 (MIT only for the camera and screen-capture crates). The catalog card `webui/static/assimilis-plugins.json:90` already says `AGPL-3.0`, `comes_in: plugin`, with a licence note (line 95). So Cap must be a separate plugin under the AGPL rules in `AGENTS.md` section 7; only the MIT crates (`cap-camera*`, `scap-*`) could be copied into base code.
- Function list from: README "Why Cap", "Recording Modes" and "Data Ownership" (`gh api repos/CapSoftware/Cap/readme`), the web app's server actions under `apps/web/actions/` (caps/share, collections, folders, organization/*: members, spaces, sso, slack, storage, domains; developers/*: apps, webhooks; loom.ts), `apps/web/app/embed`, and the desktop app `apps/desktop-gpui/src/` (editor_*, screenshot_*, transcription.rs, teleprompter_window.rs).

| # | Function | Status | In Assimilis (file:line) / what's missing |
|---|---|---|---|
| 1 | Record the screen (full screen, window, region) as video | done | The recorder card asks the browser for the screen, a window or a tab (`getDisplayMedia`) and records it with `MediaRecorder`: `webui/static/assimilis-notes.js:8682` (`recStart`). A region is a crop afterwards (row 7). Checked 2026-11-17 in the built-in browser with a drawn test stream standing in for the screen picker, which needs a person. |
| 2 | Record webcam and microphone with the screen | partial | The microphone and the screen's own sound are mixed into the recording (`webui/static/assimilis-notes.js:8682`). The camera shows as a round bubble in the recording dock (`webui/static/assimilis-notes.js:8588`), and "Float the camera" puts it on top of everything, so a whole-screen recording captures it. Missing: the camera drawn into the file itself when a single window is recorded. |
| 3 | Instant Mode: upload while recording, link ready at stop | done | A piece goes to the server every 2 seconds (`webui/static/assimilis-notes.js:8682`, `rec.start(2000)`; `webui/api/world_recorder.py:615` `put_chunk`, in order, resent pieces ignored); the link is shown while recording and works the moment it stops. |
| 4 | Studio Mode: record locally, then edit | done | Studio keeps the recording in the browser, plays it back, and saves or throws it away (`webui/static/assimilis-notes.js:8857`); every saved recording can then be edited (row 7). |
| 5 | Instant share link to a watch page, private or public, revocable | done | `/v/<token>` watch page (`webui/api/world_recorder.py:1010`), nginx location in both site configs; "Anyone with the link" on or off, and "New link" replaces it (the old one shows nothing). |
| 6 | Password, private access and custom domain for share pages | partial | Password (PBKDF2, then a key that lasts 6 hours: `webui/api/world_recorder.py:976`) and private done. Missing: a custom domain per recording. |
| 7 | Editor: trim, cut, zoom, backgrounds, crop, cursor effects | partial | Trim and cuts apply while playing, in the card and on the watch page (`webui/static/assimilis-notes.js:8894`, the page's own script); crop, a background with padding and zooms go into the MP4 export (`webui/api/world_recorder.py:249` `export_filters`). Missing: cursor effects (the browser gives no cursor positions). |
| 8 | Export video (MP4, GIF) | done | MP4 (H.264/AAC, fast start) and GIF (first 30 s, own palette) through ffmpeg on the server (`webui/api/world_recorder.py:249`); the watch page plays the MP4 while it matches the edits, and viewers may download it if the owner allows. Needs ffmpeg on the server. |
| 9 | Captions and transcripts | partial | The audio goes to the server's speech to text in 15-second pieces and becomes WebVTT captions on both players (`webui/api/world_recorder.py:425`). Missing: word-level timing and a readable transcript on the page. |
| 10 | AI title, summary and chapters for a video (Cap AI) | done | The server's own model writes them from the captions (`webui/api/world_recorder.py:487`); chapters are buttons on the watch page, and "Use this title" applies the title. Checked with a stub model only. |
| 11 | Comments and reactions on a video | done | Comments at the moment of the video, six reactions, a hidden field for bots, a daily cap (`webui/api/world_recorder.py:1130`); the owner deletes comments from the card. |
| 12 | Viewer analytics (who watched, how much) | partial | Views, different viewers (a salted hash; no address kept: `webui/api/world_recorder.py:1067`) and how much they watched on average (`webui/api/world_recorder.py:560`). Missing: who watched by name (viewers don't sign in). |
| 13 | Team workspaces: organisations, spaces, member roles, invites | missing | The recorder is the owner's alone. |
| 14 | Library with folders and collections | done | Folders, a folder filter and a thumbnail list in the card (`webui/api/world_recorder.py:779`). |
| 15 | Own storage: S3-compatible bucket (S3, R2, B2, MinIO) | missing | Recordings live on the server's disk (`<STATE_DIR>/assimilis-recorder/`), with a size limit per recording and in all. |
| 16 | Import existing Loom videos | partial | "Add a video or picture" takes any MP4, WebM, PNG or JPEG file (`webui/static/assimilis-notes.js:8842`). Missing: importing from Loom itself. |
| 17 | Embed a recording in another page | done | `?embed=1` is a bare player that other sites may frame; "Copy embed code" in the card. |
| 18 | Screenshots with crop and annotations | done | "Screenshot" grabs one frame of the screen; box, arrow, pen, text, crop and undo, saved as a PNG with its own watch link (`webui/static/assimilis-notes.js:8740`). |
| 19 | Developer API, SDKs and webhooks for recordings | missing | Only the owner's own calls (`POST /api/world/recorder`). |
| 20 | Notifications and chat integrations on new views and comments (Slack, Discord) | missing | Comments and views show in the card only. |
| 21 | Teleprompter while recording | done | The text scrolls in a small window of its own (Document Picture-in-Picture) or in the dock (`webui/static/assimilis-notes.js:8613`); click to pause it. A whole-screen recording shows that window too, which the card says. |
| 22 | Full self-hosting of the sharing platform (web, database, storage) | done | Recording, storage, the watch page and the exports all run on the owner's own server. |

**Count:** done 12 · partial 6 · missing 4 · total 22 · **score 68%** (was 6%)

**Biggest gaps** (in order): 2 the camera drawn into the file, 9 a readable transcript, 15 own storage, 20 notifications, 13 teams.
**Plugin card:** `webui/static/assimilis-plugins.json` ("Cap · assimilated", `native: "recorder"`). Until the owner types the address of their own Cap, the card is the Assimilis recorder (our own code; Cap is AGPL, so none of its code is in it).
**Cap's MIT crates (2026-11-17):** the twelve `cap-camera*` and `scap-*` crates are copied into `components/cap/` (`NOTICE.md`, `docs/COPY-LEDGER.md`). They are Rust and nothing builds them on this Mac, so nothing above changes: the table counts what runs. What they would add, once Assimilis Desktop builds them: native screen, window and camera capture, and camera background blur.
