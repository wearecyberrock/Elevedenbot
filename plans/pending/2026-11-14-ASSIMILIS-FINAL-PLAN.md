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
* **The phone app** is **hands plus a light brain**:
  * it controls the phone's screen: buy, subscribe, download X, search X, text X;
  * the thinking happens on your VPS or PC over the agent link;
  * a small optional on-device model handles offline basics.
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

## How big Assimilis is (measured 2026-11-14)
| Part | Size |
| --- | --- |
| Whole repo (code and assets) | ~540 MB on disk (≈210 MB git), 238 MB of it `ElevEden Platform` |
| World UI (what browsers, the desktop and the phone load) | 1.1 MB (≈250 KB compressed) |
| Desktop app installer | ~121 MB (Electron) |
| Phone app (target) | 30–60 MB |
| Server core RAM (agent, World, WhatsApp hub) | ~1.5–3 GB; services wake only when used (World manager) |
| Docker image (target) | core ~1.5 GB; each tool service separate and pulled only when first used |
| Local models (optional) | from ~4 GB (a 7–8B chat model) to 12–24 GB of GPU memory for video |

So the phone never runs the whole server. It runs the World UI, the phone controls and the link, and the brain
stays on the VPS or PC.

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
4. **Done when:**
   * "open YouTube and comment X" works in Ask mode;
   * a 5-step Excel task works in Auto mode;
   * the panic key stops everything.

### Step 5: The phone (Android hands, light brain)
1. The same World UI in a Capacitor shell.
2. An **Android adapter** for the act interface (Accessibility Service, private-agent approach, in its own
   module).
3. Phone jobs: **buy, subscribe, download, search, text**:
   * buying, subscribing and sending always confirm;
   * the brain is the VPS or PC over the link, **or a model API directly** (the owner's key), or an optional
     small on-device model for offline basics.
4. Camera (receipts, IDs), share-to Assimilis, notifications, voice.
5. iPhone gets talk, share, notifications and Shortcuts only (Apple blocks control of other apps).
6. **Done when:**
   * "open WhatsApp and text Y 'on my way'" works in Ask mode;
   * "search for X on Amazon" works;
   * the app is under 60 MB.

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
