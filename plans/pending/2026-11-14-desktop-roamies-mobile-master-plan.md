# Assimilis master plan: from Roamies-style desktop down to the .exe and Docker

Owner decisions, 2026-11-14. Build order is top to bottom. One codebase throughout.

## The big picture (one codebase, three ways to run it)

```
                        ONE CODEBASE (this repo)
     World UI · Hermes agent · memory · permissions · objects · buddy
                 │                    │                    │
        Desktop app (.exe/.dmg)   Docker image          Phone app
        on your PC / laptop       VPS or a PC          Android (iPhone limited)
        controls YOUR screen      controls its OWN     controls YOUR phone
                                  virtual computer
                 └──────────── agent-to-agent link ───────────┘
```

**Hermes is the one brain.** Every place runs the same Hermes agent with the same skills. The places talk to each
other agent to agent (the desktop asks the VPS, the VPS asks the desktop, the phone asks either). Nothing is
mirrored, so nothing breaks from syncing.

## Docker explained: on the VPS, and on a PC with Docker Desktop
* **Docker** is a sealed box that holds a complete, ready-to-run Assimilis (the agent, the World, its tools). The
  same box runs the same way anywhere Docker is installed.
* **On the VPS:** this is the main server.
  * Always on: WhatsApp hub, automations, research engine.
  * It also has **its own virtual computer** inside: a browser and a workspace it can click and type in. It does web
    jobs, such as posting, checking sites and filling web forms, while you sleep.
* **On a PC (Docker Desktop):** the same box can run on your own computer instead of, or as well as, the VPS.
  * This suits people who want everything private on their own machine, or who have no server.
  * It needs Docker Desktop installed (free for personal and small-business use; a paid licence for bigger
    companies).
  * **The limit:** a Docker box on your PC still **cannot click on your real Windows screen**, because it lives
    in its own sealed box.
* **So:**
  * the **Docker image is the brain plus a virtual computer** (VPS or PC);
  * the **.exe is the hands on your real PC**;
  * the **phone app is the hands on your phone**.

| You want… | Install |
| --- | --- |
| Assimilis to use my real PC (Excel, Access, YouTube in my browser) | the **.exe** |
| Assimilis running 24/7, WhatsApp, automations, web jobs at night | the **Docker image on the VPS** |
| All of that, but private on my own PC, no server | **Docker Desktop + the image**, plus the **.exe** for my screen |
| Assimilis to use my phone | the **phone app** (Android) |

## Nod vs Hermes: is Nod redundant?
* **Hermes stays the brain.** It already has the agent loop, skills, memory, tools, WhatsApp and the World.
  Running Nod's agent as well would mean two brains, which is redundant.
* **What Nod has that we lack** is a clean "agent with its own computer": ready Docker images for a sandboxed
  browser and workspace, and the plumbing to drive them (Apache-2.0, so it may be reused with credit).
* **Decision:** we take **only Nod's computer** (its browser and workspace containers and its control layer) and
  make it a **Hermes tool**, `computer`. Nod's own agent is not used.

## Phase 1: Desktop fixes (small, first)
1. The quick box:
   * an X button;
   * the answer shows above the input;
   * it can be dragged anywhere and remembers its place.
2. Shortcut **Ctrl+Shift+Space**, and every shortcut can be changed in Settings.
3. The owner's reference icon everywhere: window, taskbar, tray, installer, World, sign-in, favicon.
4. Clear messages, e.g. "your voice key has expired, renew it in Settings".
5. **Auto-update** through your own server (the repo is private, so the app holds no GitHub token).

## Phase 2: Premium setup and branding
1. A Windows installer with:
   * a branded welcome page;
   * **terms you must accept**;
   * a folder choice;
   * "start with Windows" and "desktop shortcut" options;
   * a branded finish page.
2. First-run onboarding:
   * sign in;
   * choose **Auto** or **Ask** mode;
   * a microphone check;
   * the shortcut;
   * a 30-second tour by the buddy.
3. A consistent premium look, using the Astryx design system (MIT) restyled to the Assimilis brand.
4. Code signing later, before selling.

## Phase 3: Full Roamies-style desktop (clean-room, our own code)
1. **See and act on your real PC:**
   * Assimilis reads the screen (a screenshot and Windows UI Automation), then clicks, types, scrolls, and opens
     apps, sites and files;
   * e.g. "open YouTube, find X, comment Y", "fill this Excel sheet".
2. **Permission modes:**
   * **Auto:** no asking, except for posting publicly, paying, deleting, installing and system settings.
   * **Ask:** every step is shown first, with OK or Skip.
   * A **panic key** stops everything.
3. **Point and draw:** the buddy flies to the button, highlights it, and guides you step by step.
4. **Voice:** push-to-talk, using OpenWhispr's approach (MIT): local and private, with spoken replies.
5. **Innovations:**
   * **many buddies at once**, each on its own task, each a coloured eye, and they hand work to each other;
   * **recipes** (do it once, replay it on a schedule);
   * desktop tasks as **World objects**;
   * **watch mode**.

## Phase 4: The agent link (desktop ↔ VPS ↔ phone)
* The desktop has its own local agent, World and files, and the VPS has its own.
* They talk over one paired, signed channel (ask, answer, task, result, file), built on Wha Gwan's line model.
* It works offline and catches up later.
* Items marked "share" go into the shared memory.

## Phase 5: Docker image (the VPS, and Docker Desktop at home)
1. One `assimilis` Docker image built from this repo:
   * the agent, the World, the WhatsApp hub, automations;
   * the **Nod-derived virtual computer** as Hermes's `computer` tool.
2. The VPS moves to this image, so updates are "pull the new image".
3. A home guide: "Run Assimilis on your own PC with Docker Desktop" (one command), and pairing the .exe to it.
4. **Headless buddies** on the server do web tasks with no PC on.

## Phase 6: Phone (Android full, iPhone limited)
1. The Assimilis phone app is the same World code in a Capacitor shell (one codebase).
2. **Android control:**
   * an accessibility service reads the screen, then taps, types and scrolls in any app;
   * same Auto/Ask modes;
   * built using private-agent's approach (see the licence rules below).
3. Camera (receipts and IDs, linked to the WhatsApp proof checks), share-to Assimilis, notifications, voice.
4. **iPhone:** Apple allows no control of other apps. It gets talk, share, notifications and Shortcuts only.

## Phase 7: The repos become World objects
Each one is an object you add to a canvas. It runs as a service next to the server image (Docker) and is driven by
Hermes.

| Object | From | Licence | How it goes in |
| --- | --- | --- | --- |
| **Bookings** | cal.com | MIT (not `/ee`) | Reuse the core |
| **Customer inbox** (web chat, WhatsApp, email) | chatwoot | MIT (not the enterprise folder) | Reuse the core, linked to Wha Gwan |
| **SEO** | openseo | MIT | Reuse |
| **Voice typing** | openwhispr | MIT | Reuse (desktop) |
| **Media studio** (image, video, audio) | parallax | MIT | Reuse |
| **Virtual computer** | nod | Apache-2.0 | Reuse the computer part only (Hermes tool) |
| **Screen recorder** | Cap | Mixed per folder | Reuse only the MIT folders |
| **Docs** (Notion-style) | AppFlowy | AGPL | Clean-room, our own object |
| **Voice studio** | VoiceStudio | AGPL | Clean-room, our own object |
| **Projects** | openproject | GPL | Clean-room, our own object |
| **AI video** | open-higgsfield | No licence file, author says open source | See the rules below |
| **Phone control** | private-agent | No licence file, author says open source | See the rules below |

### How the objects stay efficient (owner question, 2026-11-14)
* **Ask in plain words, and the right tool is picked.**
  * Each object has a catalogue entry: what it does, example requests and what it needs.
  * When you say "I want a video making studio", Hermes matches the request to the catalogue (AI video + media
    studio).
  * It builds the system as a blueprint, e.g. a sub-canvas: prompt → AI video → library → post to WhatsApp or a
    site.
  * It starts only the services that system needs.
* **Nothing heavy runs until it is used.** Three kinds:
  * **Always on** (small): WhatsApp hub, customer inbox, bookings.
  * **On demand:** the service (a Docker container) starts when its object is used, and sleeps after about
    15 minutes idle. This covers video, docs, projects, the screen recorder and SEO.
  * **API only:** for heavy AI (video, images, voice) the object calls the model provider with your key, rather
    than running models on the VPS. No GPU is needed.
* **The VPS is protected:**
  * before starting a big service it checks free memory and disk;
  * if they are too low, it says so and offers the API-only way or a bigger server;
  * one Postgres and one Redis are shared by every service, not one each.
* **One codebase:** the catalogue, the blueprints and the start/sleep logic are ours. The services are the reused
  (MIT/Apache) or rebuilt (clean-room) parts, each behind the same object interface.

### Licence rules (owner decision)
* **MIT and Apache:** code may be reused, with the original copyright kept in `NOTICE.md`.
* **AGPL and GPL** (Roamies, clean-r-2, AppFlowy, VoiceStudio, openproject): **clean-room only**. Using their code
  would force Assimilis open source (decision A).
* **No licence file, but the author publicly says it is open source** (private-agent, open-higgsfield): the owner
  accepts this.
  * Their code is **kept in its own separate module** with the author's name and the link to their statement, so
    it can be swapped out quickly if the author ever objects.
  * We ask each author to add a LICENSE file. Without one the law treats the code as "all rights reserved", so a
    written statement is the safe step.

## Phase 8: Research and assimilation engine
* A daily server job watches:
  * GitHub (trending, releases);
  * model providers' changelogs;
  * arXiv and Hugging Face;
  * AI law news;
  * your chosen YouTube channels.
* For anything useful it sends you a **link and a short summary** (WhatsApp and the World inbox), with **Assimilate,
  Save, Ignore**.
* It checks licences first, and nothing goes in without your OK.
* This is the only way new things come in. **Scope freeze:** no other new repos.

## Phase 9: Protecting Assimilis from copying
* The brains (agent, prompts, skills, TPU) stay on the server.
* The apps people download are thin, obfuscated shells with no secrets in them.
* Per-user keys and licence checks, and signed updates.
* Rate limits and bot blocking on public pages and APIs.
* Hidden ownership watermarks, a private repo and your PolyForm licence, so a copy can be proven and acted on.

**Size:** Phase 1 small · 2 medium · 3 large · 4 medium · 5 medium · 6 large · 7 large (one object at a time) · 8
medium · 9 medium.
