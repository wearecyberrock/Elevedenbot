# Assimilis FINAL PLAN: the Roamies-style desktop, phone, .exe, Docker and everything between

Owner: Agentsar (the company). Assimilis is the product. Assimilis Marketplace is the next project, a separate piece
of software (see `2026-11-14-agentsar-marketplace-vision.md`).

The details behind each step (licences, Docker explained, Nod vs Hermes, living objects, the World manager, models,
copy protection) are in `2026-11-14-desktop-roamies-mobile-master-plan.md`. This file is the **order**.

## Owner decisions (2026-11-14)
* **One codebase**, with three ways to run it: the desktop app (.exe/.dmg), the Docker image (VPS or Docker
  Desktop), and the phone app.
* **Licence:** clean-room for AGPL and GPL code; MIT and Apache code is reused with credit; repos with no licence
  file but an author who publicly says "open source" are used as separate, swappable modules.
* **Full Assimilis on every device (owner, 2026-11-14).** Phone, desktop and VPS each get the **whole**
  Assimilis: the agent, the World, memory, objects, living agents, the World manager, and control of that device.
  * Someone who wants an AI agent to run their life may only have a phone, so the phone must stand on its own.
  * Size is acceptable: the owner compares it to 2.5 GB phone games and 6 GB PC games.
  * Each device can still use the others over the agent link, and any device can use a model API directly, local
    models, or the shared brain.
* **Cross-device commands:** Ask mode by default. A command from another device shows a one-tap OK; a pair of
  devices can be switched to Auto.
* **Users:** the owner and businesses from the start.
* **Nothing paid for distribution:** no code signing, no Microsoft Store, no Google Play fee.
  * Windows: the direct .exe (GitHub download and auto-update from your server). People see "Windows protected
    your PC" once (More info, then Run anyway); the installer and website say so plainly.
  * Android: a direct APK download from your server, with an "install from this source" step in the guide.
  * Free options can be added later if the owner wants (e.g. a free Store developer account).
* **The phone's brain, the owner's choice in its settings:** the VPS or PC over the agent link (default), **or a
  model API directly** (your key: OpenAI, Google, OpenRouter, etc.), or a small on-device model offline.
* **Slim down:** check `ElevEden Platform` (238 MB, nearly half the repo) and archive what is unused.

## Progress (updated 2026-11-14)
| Step | State |
| --- | --- |
| 0.1 Slim-down | **Done.** Unused built output and plugin caches removed; the rest is in use (`2026-11-14-step0-slim-audit.md`). |
| 0.3 Model layer | **Done.** Backup models (`/api/fallback-chain`, Settings > Backup models), local models (Settings > Ollama / LM Studio), plain-word key errors in chat, voice and desktop. |
| 1 Desktop fixes | **Done.** Quick box has an X, the answer shows above the input, and it can be dragged; Ctrl+Shift+Space and changeable shortcuts. |
| 1 Auto-update | **Done in code.** CI publishes `latest.json`; the VPS mirrors it (needs the VPS steps in `2026-11-14-vps-agent-desktop-updates.md` and a read-only token from the owner). |
| 4 Desktop control (Roamies-level, clean-room) | **Done.** Built from the clean-room spec (`2026-11-15-desktop-functional-spec.md`).<br>**What it has:**<ul><li>companion and cards (timeline, photo, note, list, table, bars, flow, quiz, maths, reminders, point), caption, speech bubble, offline voice;</li><li>hold Ctrl+Alt to talk, tap for hands-free, the wake word, circle while talking;</li><li>ask about an area;</li><li>seeing the screen: screenshot plus the Windows UI Automation and Mac Accessibility control lists;</li><li>acting: click, fill, type, keys, scroll, open, with background mode (no mouse) and a polite cursor borrow;</li><li>walkthroughs that wait for your click;</li><li>background agents (3 at once);</li><li>Ask/Auto, always-allow per app, risky steps always ask, never-touch apps, Esc and stop shortcut, Keep going?, an action log, our windows left out of screenshots.</li></ul>**Needs a real Windows or Mac to confirm:**<ul><li>clicks and typing;</li><li>the UI Automation and Accessibility lists;</li><li>hearing the wake word through a real microphone.</li></ul> |
| 3 World manager | **First version done.** Add object > World manager: machine memory/disk, every Assimilis service with memory/CPU, Sleep/Wake for non-core services (core never stops), budget warning naming what to sleep first, linked devices (`/api/world/manager`). Still to do: schedules (e.g. Vigil on at night), auto-sleep when idle, learning patterns. |
| 3 Docker image | **Image done.** `docker-compose.assimilis.yml` builds, starts and answers in about 25 s (CI `docker.yml` checks it every change). Moving the VPS onto it, the World manager and the virtual computer are still to do. |
| 0.2 One-codebase layout (`core/` + `shells/`) | Next. |
| 2 Agent link | **Done (desktop ↔ server ↔ World).** Devices link themselves; commands (open a link, file or app, show a message, run a command, status, ask) go through `/api/device-link`; Ask mode by default with an OK dialog on the device; running programs always asks; results come back; World > Settings > Devices; the agent uses `controlplane/device_link_cli.py`. The phone joins in step 5. |
| 3 (rest), 4–9 | To do, in order. |

## How big Assimilis is (measured 2026-11-14)
| Part | Size |
| --- | --- |
| Whole repo (code and assets) | ~540 MB on disk (≈210 MB git), 238 MB of it `ElevEden Platform` |
| World UI (what browsers, the desktop and the phone load) | 1.1 MB (≈250 KB compressed) |
| Desktop app installer | ~121 MB (Electron) |
| Phone app (target) | ~1–2.5 GB full app with a small local model (less without one) |
| Server core RAM (agent, World, WhatsApp hub) | ~1.5–3 GB; services wake only when used (World manager) |
| Docker image (target) | core ~1.5 GB; each tool service separate and pulled only when first used |
| Local models (optional) | from ~4 GB (a 7–8B chat model) to 12–24 GB of GPU memory for video |

Every device runs the full Assimilis (owner's decision). On phones the World manager keeps it light: objects sleep,
and heavy jobs wait for charging and Wi-Fi.

## The build order (each step unlocks the next)
Why this order:
* the **model layer** and the **one-codebase structure** come first, because everything uses them;
* the **agent link** comes before the phone and remote commands;
* the **"see and act" interface** is built once and tested headless in Docker first (easiest), then on Windows,
  then on Android, with the same code and only a new adapter each time.

### Step 0: Foundation
1. Slim the repo: audit `ElevEden Platform` and archive what is unused (moved out, not deleted).
2. One-codebase layout: `core/` (agent link, permissions, the act interface, model layer, the World) plus thin
   `shells/` (desktop, server, phone). One CI build makes all of them from one commit.
3. **Model layer:**
   * local models first (Ollama, LM Studio, llama.cpp, vLLM; Whisper for voice; ComfyUI for images and video);
   * then your provider keys, then the original services' APIs and MCP servers;
   * a fallback chain per job, and a clear message when a key expires.
4. **Done when:** the main flows run with only Ollama; one build makes every package.

### Step 1: Desktop fixes and auto-update (you are using it now)
1. The quick box gets an X, shows the answer above the input, and can be dragged.
2. Ctrl+Shift+Space, with every shortcut changeable.
3. The reference icon everywhere.
4. **Auto-update** through your server.
6. **Done when:** these work on your PC and an update installs itself.

### Step 2: The agent link (VPS ↔ desktop ↔ phone)
1. Pair devices with a code or QR, over one signed channel built on Wha Gwan's line model.
2. Messages: ask, answer, **run command**, result, file, status.
3. Commands from another device use **Ask mode by default** (a one-tap OK on the target, or on your phone).
4. Every remote command is logged on both sides and can be undone where possible.
5. It works offline and catches up later.
6. **Done when:**
   * "VPS, what's on my business canvas?" is answered from the desktop;
   * "Desktop, open my sales sheet" is sent from the VPS and approved on the desktop.

### Step 3: Docker image, World manager, virtual computer, living agents
1. One `assimilis` image (agent, World, WhatsApp hub, automations); the VPS moves to it.
2. A one-command guide for Docker Desktop at home.
3. **The World manager:**
   * idle objects sleep, using only storage;
   * a keep-warm list, budgets (memory, CPU, tokens), schedules, failover;
   * the Manager object in the World.
4. **The virtual computer:** Nod's computer part, as Hermes's `computer` tool. This is the **first adapter of
   the act interface** (`see`, `click`, `type`, `open`).
5. **Living agents:** Vigil (security/SOC) as the first, on a schedule and waking when something breaks.
6. **Done when:**
   * `docker compose up` works on a clean VPS and on Docker Desktop;
   * the virtual computer completes a web task;
   * an idle object sleeps and wakes when used;
   * Vigil wakes when a service goes down.

### Step 4: Full Roamies-style desktop (clean-room)
1. A **Windows adapter** for the same act interface (screenshot plus UI Automation), then macOS.
2. Auto and Ask modes, the panic key, risky actions always confirmed.
3. Point and draw, local voice (OpenWhispr approach), many buddies at once, recipes, desktop tasks as objects.
4. **Built (2026-11-15), all covered by the desktop e2e:**
   * seeing and doing: background mode (UI Automation / Mac Accessibility), OCR, walkthroughs, Esc and the stop key;
   * explaining: cards, ink marks, a natural voice, hold-to-talk, circle-while-talking and the wake word;
   * a helper: background agents, reminders, focus mode and a morning briefing;
   * a first-run guide.
   * Still to prove on real Windows and Mac hardware: the three checks below.
5. **Done when:**
   * "open YouTube and comment X" works in Ask mode;
   * a 5-step Excel task works in Auto mode;
   * the panic key stops everything.

### Step 5: The phone (full Assimilis on Android, the most Apple allows on iPhone)
1. **Android, full app:**
   * the same World UI in a Capacitor shell;
   * **the Hermes agent runs on the phone** (embedded Python and Node, the same code as the server);
   * memory and canvases are stored on the phone;
   * the World manager keeps battery and memory use low: objects sleep, and heavy jobs wait for charging and
     Wi-Fi.
   * Expected install size is about 1–2.5 GB with a small local model, less without one.
2. **Brain choice in Settings:**
   * on-phone (local model via llama.cpp, e.g. 1–4B models on recent phones);
   * a model API directly with your key;
   * or your VPS or PC over the link.
   * Default: an API or link for quality, and the on-phone model when offline.
3. **Phone control:** an Android adapter for the act interface (Accessibility Service, private-agent approach,
   in its own module).
   * Jobs: buy, subscribe, download, search, text. Buying, subscribing and sending always confirm.
4. Camera (receipts, IDs), share-to Assimilis, notifications, voice, background tasks (within Android's limits).
5. **iPhone:**
   * the full World, agent and memory run in the app;
   * Apple blocks controlling other apps and long background work, so iPhone control is Shortcuts, share-to and
     notifications.
6. **Done when:**
   * on Android, with no PC or VPS and only an API key, "open WhatsApp and text Y 'on my way'" works in Ask mode;
   * canvases, memory and objects work offline;
   * a living agent runs on its schedule.

### Step 6: Premium setup, branding, business-ready
1. A branded installer with terms to accept, start with Windows and a shortcut.
2. First-run onboarding: sign in, Auto or Ask, microphone check, shortcut, a tour.
3. The Astryx design system restyled to the brand.
4. **For businesses:**
   * accounts and roles;
   * licence keys;
   * per-business budgets in the World manager;
   * a support inbox (the Chatwoot object, step 7).
5. **Done when:** a fresh PC goes from download to working in under 3 minutes.

### Step 7: The repos become World objects (most useful first)
1. Customer inbox (chatwoot) plus Wha Gwan.
2. Bookings (cal.com).
3. Media studio (parallax).
4. AI video (open-higgsfield, free and self-hosted).
5. SEO (openseo).
6. Screen recorder (Cap, MIT folders only).
7. Clean-room objects: Docs (AppFlowy-like), Projects (OpenProject-like), Voice studio.

* Each object has a catalogue entry, so a plain request ("I want a video studio") builds the whole system.
* Each object is always on, on demand or local/API, managed by the World manager.
* **Done when:** "I want a video making studio" builds a working studio with nothing else typed.

### Step 8: The research and assimilation engine
* It scans daily: GitHub, model releases, arXiv, Hugging Face, AI law, and your YouTube channels.
* It sends a link and summary to WhatsApp and the World, with **Assimilate, Save, Ignore**.
* Licences are checked first, and nothing goes in without your OK.
* **Done when:** a weekly digest arrives.

### Step 9: Protection and release
1. The brains stay on the server; the shipped apps are thin, obfuscated shells with no secrets.
2. Per-user keys and licence checks, updates checked against a hash from your own server, rate limits and bot blocking,
   watermarks.
3. A release checklist: one build, all tests pass, then the direct downloads (.exe, APK) and the Docker image.
4. **Done when:** a scan of the public site finds no secrets and is rate-limited; v2.0 is released.

### Then: Assimilis Marketplace (the next project, separate software)
See `2026-11-14-agentsar-marketplace-vision.md`.
