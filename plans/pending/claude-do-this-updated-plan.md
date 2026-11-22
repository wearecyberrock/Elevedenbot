# Claude: Do This Updated Plan (Owner Order — Shakir, 2026-11-21)

> ## READ FIRST: Section 0, the ONE ASSIMILIS RULE (owner, 2026-11-21; overrides anything below that conflicts)
>
> The owner:
> > "Why are we trapped in this app thing? We want Assimilis to be able to do what they do, but in Assimilis's way.
> > Copying the frontend is just a way for us to get a nice GUI and to see the functions we must not miss. The backend
> > should copy the raw code; any caps that are missing are filled by Assimilis's backend. So it's not multiple apps
> > smashed into one: it's just Assimilis, which can do all these apps' functions."
>
> * **Every app below becomes an Assimilis feature, not a separate running app.** Don't build, install or run any
>   app as its own server, systemd service, port, database stack or login.
> * **Frontend:** copy the app's GUI code into Assimilis pages (`webui/static/...`), rewired to Assimilis's API. It is
>   the polished GUI and the checklist of every function to cover.
> * **Backend:** copy the app's raw backend code into Assimilis's backend (`webui/api/...`).
>   * Python code (Frappe/ERPNext/HRMS, Superset, Open Notebook, VoiceStudio and others): vendor or import directly.
>   * Ruby, Rust, Go or TypeScript (OpenProject, Chatwoot, AppFlowy, Cal.com and others): port faithfully.
>   * Every missing or paid capability is filled by Assimilis: models through Hermes, the vault, memory, the file
>     store, sign-in.
> * **Data:** in Assimilis's stores, so every agent can use every function through wiring.
> * **Superseded by this:**
>   * every "native backend as its own systemd service", "socket-activated bundle", "port 8443–8458",
>     "`install.sh` / `install-all.sh` on the VPS" and "SSO into the other app" instruction in sections 1–3 and 5.8;
>   * the `webui/deployment/assimilis-real-apps/` stacks and the AppFlowy pilot. Keep them only as reference and test
>     beds for reading how each app behaves.
> * **Still valid:**
>   * which apps and functions to cover (sections 2–3 list them);
>   * the Assimilis model provider for every model picker;
>   * the local GPU media and Slack work (section 4);
>   * sections 5 (everything else open) and 6 (Carmic);
>   * the testing and push rules.
> * **"Done"** means the function works inside Assimilis, through the Assimilis GUI and API, with the app's whole
>   feature checklist covered and tested in a real browser.
>
> **Order:** for each app, in the order of sections 2B then 2C:
> 1. list its functions from its own frontend (the checklist);
> 2. copy the GUI into Assimilis pages;
> 3. copy or port its backend into `webui/api`;
> 4. fill the gaps with Assimilis;
> 5. move its data into Assimilis's stores;
> 6. wire it to agents;
> 7. test, commit and push.


**Authority:** Shakir (`wearecyberrock`) owns Assimilis and has final say over everything in this repository (`AGENTS.md §7`). This document is the single up-to-date execution instruction for Claude and all agents.

---

## 1. Core Mandate (Non-Negotiable)

1. **Every object that comes with its own frontend MUST use its own native frontend.**
   - Do **not** show Assimilis-written fallback recreations (`erp.html`, `hrms.html`, `projects.html`, `chatwoot.html`, `superset.html`, `openseo.html`, `book-to-skill.html`, or custom built-in cards) as the primary UI when the app has its own real frontend.
   - Using every app's real frontend is how we make Assimilis look polished AND immediately discover every missing backend function.
   - Built-in Assimilis pages stay strictly behind **"Use the built-in version"** only while the real app is not yet installed.
2. **Use each app's own native backend (NO Docker) — and Assimilis fills in every backend gap.**
   - Every real app runs natively on the VPS as its own systemd service, started on first use via `systemd-socket-proxyd` and stopped after 30 min idle (so idle apps consume **0 MB RAM** on the 8 GB VPS).
   - Wherever an app's public backend is missing an endpoint, requires paid cloud services, requires a second sign-in, or needs shared AI/storage/memory: **Assimilis's backend answers that endpoint and fills the gap** (following the AppFlowy pilot pattern: `assimilis_s3.py`, `appflowy_gaps.py`, `appflowy_vault_sync.py`, `/api/public/assimilis/v1`, and owner-gate nginx rewrites).
3. **ALL code and ALL WebUIs are allowed.**
   - Shakir (the owner, a human) handles the licence question himself. Do **not** refuse to import, build, wire, or run an app's full upstream frontend or backend because of licence concerns.
   - Preserve each app's original `LICENSE` / `NOTICE` files unchanged inside `components/<app>/`, keep a `SOURCE.json` in each folder, and never alter root `LICENSE` or `NOTICE.md`.
   - (Roamies stays in its public fork `wearecyberrock/Roamies` as a plugin per `AGENTS.md`.)
4. **Navbar Law (Fixed in `v0.50.23`):**
   - The **top centered drop-down menu** (`#asDropHandle` + `#asDropMenu`, `html.as-drop-always`) is the navbar **everywhere** — on Canvas AND on every single app tab.
   - Never bring back the clipped long horizontal navbar (`#asBar`) on any tab.
   - Every app gets the full `inset: 0` viewport without double-stacked toolbars.
5. **Deployment & Hygiene Law:**
   - **Git-first only** (`origin/main`) — never SSH/SCP/tar directly to the VPS.
   - Never commit `node_modules/`, `.next/`, `target/`, `.venv/`, or secrets.
   - Always bump `?v=` cache-busting query strings across `webui/static/` HTML & service worker files when static JS/CSS changes.
   - Never claim an app works unless its real frontend and backend were actually built, booted, opened in a real browser, interacted with, and checked for console/network 4xx/5xx errors.

---

## 2. Current State of All 21 Real Apps (As of `v0.50.23`)

### A. Already Native & Real GUI Running
| App | Route / Port | Status |
|---|---|---|
| **OpenCode** | `:8443` | Real GUI + Assimilis shared model provider (`assimilis-*` including Antigravity & Codex) wired |
| **Open Design** | `/design/` | Real GUI + `ASSIMILIS_PROVIDER_BASE_URL` wired |
| **Open Higgsfield** | `/higgsfield` | Real GUI + grouped all-selectable shared model picker patch (`patch-shared-models.py`) wired |
| **Quantgent** | `/assimilis/quantgent/` | Real GUI running |

### B. Core Business Apps (Source in `components/`, Native Installers in `webui/deployment/assimilis-real-apps/`)
| App | Port / Path | Current State | What Claude Must Finish |
|---|---|---|---|
| **AppFlowy** | `:8447/app` | Real GUI + Rust backend + `assimilis_s3.py` + `appflowy_gaps.py` (AI, chat, SSO) + `appflowy_vault_sync.py` done | Run `install.sh` end-to-end on VPS (or include in `install-all.sh`), verify live SSO + AI + vault sync |
| **Apache Superset** | `:8446/` | Built & verified locally (SQL Lab opened) | Wire `world_superset.py` + Hermes tools to drive live Superset API; eliminate double sign-in via owner-gate / proxy auth; verify on VPS |
| **ERPNext + Frappe HRMS** | `:8444/app`, `:8444/app/hr` | Built & verified locally (setup wizard opened) | Wire `world_erp.py` & `world_hrms.py` + Hermes tools to live Frappe REST API; sync key records to Assimilis Memory; verify on VPS |
| **OpenProject** | `/openproject/` (`:6000`) | Angular + Rails built locally; not yet verified running | Finish booting & testing live GUI + wire `world_projects.py` to live OpenProject API + owner-gate SSO |
| **Chatwoot** | `:8445/` | Source (no `enterprise/`) + `install.sh` written; not yet verified running | Build & boot live Rails/Vite GUI, wire `world_chatwoot.py` + Hermes AI drafts to live Chatwoot API, verify in browser |

### C. All 11 Item 3 Server-Hosted Apps (Source in `components/`, Socket-Activated Bundles in `webui/deployment/assimilis-real-apps/`, Wired in `REAL_APP_PORTS` `8448`–`8458`)
| App | Source | Port / Local Socket | Current State | What Claude Must Finish |
|---|---|---|---|---|
| **Open SEO** | `components/openseo` | `:8448` / `:7500` | Installer, systemd, nginx & tab/card wired | Build Next.js + Fastify live, inject Assimilis AI provider, fill any missing API gaps (paid YepAPI -> Assimilis/free crawler fallback), wire `world_seo.py` to live API |
| **Open Notebook** | `components/open-notebook` | `:8449` / `:7502` | Installer, systemd, nginx & card wired | Build Next.js + FastAPI live, inject Assimilis AI provider (`http://127.0.0.1:8790/api/public/assimilis/v1`), sync notebooks to Assimilis Vault/Memory |
| **OmniRoute** | `components/omniroute` | `:8450` / `:7504` | Full Next.js GUI synced; installer, systemd, nginx & card wired | Build Next.js live, pre-seed Assimilis loopback provider as default upstream, wire `world_omniroute.py` to live API |
| **Nod** | `components/nod` | `:8451` / `:7505` | Installer, systemd, nginx & card wired | Build & boot live GUI, inject Assimilis AI provider, bridge approvals & tasks to Hermes / Chief of Staff |
| **Parallax** | `components/parallax` | `:8452` / `:7506` | Installer, systemd, nginx & card wired | Build Next.js live, replace Treg paid gateway calls with Assimilis provider (`/api/public/assimilis/v1` + `world_studio`), fill any missing auth/credits gaps in Assimilis |
| **Open Generative AI** | `components/open-generative-ai` | `:8453` / `:7507` | Installer, systemd, nginx & card wired | Build Next.js live, route model generation through Assimilis Studio / ComfyUI / MuAPI so it works out of the box |
| **Cal.com** | `components/calcom` | `:8454` / `:7508` | Full `apps/web` + `packages/` synced; installer, systemd, nginx & card wired | Build Prisma + Postgres + Next.js live (with swap), fill any self-hosted auth/email gaps via Assimilis, wire `world_booking.py` to live Cal.com API |
| **VoiceStudio** | `components/voicestudio` | `:8455` / `:7509` | Full source synced; installer, systemd, nginx & card wired | Build `electron` web bundle (`build:web`) + FastAPI backend live, connect local Chatterbox / Qwen3-TTS OpenAI-compatible endpoint & `world_voice.py` |
| **Blender MCP** | `components/blender-mcp` | `:8456` / `:7511` | **Tested live in Chromium**: serves real `viewport.html` + `/addon.py`, telemetry off | Add bidirectional MCP tool bridge so Hermes/agents drive scenes & update viewport live |
| **Astryx** | `components/astryx` | `:8457` / `:7512` | **Tested live in Chromium**: serves real themes & packages from `components/astryx/packages/` | Optional: build Astryx's own docs/Storybook static site if present in `components/astryx/` and serve it on `:8457` |
| **book-to-skill** | `components/book-to-skill` | `:8458` / `:7513` | **Tested live in Chromium**: serves native engine studio | Wire upload/convert/install-to-Hermes POST actions directly in `book_to_skill_server.py` (calling `webui/api/world_book_to_skill.py`) so the standalone GUI is 100% interactive |

### D. Desktop-Only PC Apps
| App | Source | Current State |
|---|---|---|
| **OpenWhispr** | `components/openwhispr/` | Card renders **Open OpenWhispr on this PC** (`openwhispr://` + `window.assimilisDesktop.launchApp`), tested in Chromium |
| **Cap** | `components/cap/` | Card renders **Open Cap on this PC** (`cap://` + `window.assimilisDesktop.launchApp`), tested in Chromium |

---

## 3. Execution Order for Claude (Step by Step)

> **Baseline already landed on `main` (`16f61ad22` + `v0.50.23`):** `webui/api/real_app_bridge.py`, `webui/deployment/assimilis-real-apps/sync-provider-env.sh`, `webui/deployment/assimilis-real-apps/install-all.sh`, and the universal top drop-down navbar (`as-drop-always`) are already in place and unit-tested. Build directly on top of them rather than recreating them.

### Phase 1 — Universal Assimilis AI Provider & Zero-Double-Login Injection
1. Verify and extend `sync-provider-env.sh` across every AI-powered app's systemd service / `install.sh` (`openseo`, `open-notebook`, `omniroute`, `nod`, `parallax`, `open-generative-ai`, `chatwoot`, `superset`, `calcom`, `voicestudio`):
   - Automatically read Assimilis's loopback Bearer key (`/var/lib/assimilis/provider-key` or `ASSIMILIS_PROVIDER_KEY`) and set `OPENAI_API_KEY`, `OPENAI_BASE_URL=http://127.0.0.1:8790/api/public/assimilis/v1`, and provider-specific env vars.
   - Result: every real app automatically sees and uses **all** Assimilis models (Antigravity, Codex, Claude, local DeepSeek, studio image/video, TTS) with zero manual key entry.
2. Add owner-gate SSO / reverse-proxy auto-auth (following `appflowy_gaps.py`'s `/api/assimilis/sso` pattern) for every app that supports header auth, JWT cookie injection, or auto-provisioned owner sessions.

### Phase 2 — Real-App Gap Fillers & Unified Backend Control Bridge
For every app in Sections B & C, follow the **AppFlowy rule** ("use their frontend, use their backend, and let Assimilis fill every backend gap"):
1. Extend `webui/api/real_app_bridge.py` (and add per-app gap proxies where needed, like `appflowy_gaps.py`):
   - **Gap filling:** Inspect browser DevTools Network tab on each real app's frontend. Any endpoint that returns 404/501, requires a closed-source cloud server (e.g. Parallax's Treg gateway, OpenSEO's paid YepAPI tools, AppFlowy's `appflowy_ai`), or hits an external paid billing wall MUST be intercepted in nginx/proxy and answered cleanly by Assimilis's backend.
   - **Backend control:** Verify every `webui/api/world_*.py` bridge (`world_chatwoot.py`, `world_superset.py`, `world_erp.py`, `world_hrms.py`, `world_projects.py`, `world_booking.py`, `world_seo.py`, `world_notebook.py`, `world_omniroute.py`, `world_voice.py`, `world_nod.py`, `world_blender.py`, `world_book_to_skill.py`) drives the live real app's API when running, and keep live-testing each endpoint against the real service.
   - **Vault & Memory sync:** Verify created notes, research notebooks, audits, invoices, bookings, and generated media metadata sync cleanly into Assimilis's Obsidian Markdown Vault and Assimilis Memory.

### Phase 3 — Run & Live-Verify `install-all.sh` + Real Browser Proof
1. Test and harden `webui/deployment/assimilis-real-apps/install-all.sh` live on the server:
   - Ensures adequate swap (at least 4–8 GB) on an 8 GB VPS so heavy Next.js / Angular builds (`calcom`, `openproject`, `chatwoot`) never OOM.
   - Runs each app's `install.sh` **sequentially** (supports `--only <app1,app2>` or all apps).
   - Installs and symlinks every `nginx-<app>-<port>.conf`, opens firewall ports `8443`–`8458`, runs `nginx -t && systemctl reload nginx`.
   - Runs a live curl + health check summary table across all apps at the end.
2. **Real verification per app (no skipping):**
   - Boot the real app, open it through Assimilis's navbar/canvas object in real headless Chromium, perform a real user flow (create/edit/save + reload), check DevTools Console & Network for 0 uncaught errors and 0 unhandled 404/500 gap calls, and record honest status in `webui/deployment/assimilis-real-apps/README.md`.

### Phase 4 — Local GPU Media Pipeline & Slack Chief-of-Staff Integration (New Requirements, 2026-11-21)
1. **Local ComfyUI Cinema/Video Provider (Higgsfield / Open Generative AI backend):**
   - Add a native ComfyUI adapter (`COMFYUI_BASE_URL`, e.g. GPU box over Tailscale/LAN) supporting workflow JSON submission & polling for **LTX-Video, Wan, Flux, camera control, and character swaps** (with FP8/GGUF + SageAttention + TeaCache workflows).
   - Expose it directly in Assimilis's shared model catalog and Open Higgsfield / Open Generative AI frontends so agents trigger local renders via API.
   - **Status 2026-11-21 (Darnell's Claude, branch `darnell/comfyui`):** the Assimilis side is built
     (`webui/api/comfyui/`). With `COMFYUI_BASE_URL` set, nine workflows are listed as models (`comfyui:<id>`) in the
     shared model list, and run through the studio's API (`/api/world/studio`), `/api/world/models/complete` and
     `/api/public/assimilis/v1`: Flux.1 dev and schnell; Wan 2.1 from text, from a picture, and with camera control;
     Wan 2.2 (5B) from text and from a picture; LTX-Video from text and from a picture. One run uploads the start
     picture, sends the workflow (`POST /prompt`), follows it (`/history`, `/queue`) and brings the file here
     (`/view`). The wait is bounded (`COMFYUI_TIMEOUT`), and a cancel or a timeout stops the run on the GPU box. With
     the address unset, nothing changes.
     * **Honest status:** every message names ComfyUI's host and says what is wrong: it did not answer, a node is
       missing, a model file is missing (by name), the GPU ran out of memory, or the run failed in a named node.
       `{"op": "comfyui"}` checks each workflow against the nodes and model files the box has.
     * **Tested** against a stand-in ComfyUI on localhost (47 tests). It answers in the real API's shapes and refuses
       a workflow as ComfyUI's own validation would, from node definitions copied from ComfyUI's source. Plus a live
       check through a running Assimilis server (17 checks).
     * **Not tested against a real ComfyUI.** None is installed here and no GPU was used, so no picture or video was
       made. Every workflow file says `"tested": false`. The graphs are ComfyUI's own templates.
     * **The pages offer and run them (2026-11-21, branch `darnell/comfyui-pages`, cache version 0.50.27):**
       * the studio card's model picker lists the `comfyui:` models from `/api/models/all` in their own group, first,
         naming the GPU box, and only when the list has any. When ComfyUI did not answer, the group says so in the
         server's words and each model is marked "Not reachable"; opening the picker asks the server again;
       * each model's shapes (with their pixel sizes), its lengths, and `wan-2.1-camera`'s camera move and speed are
         read from the workflow file and sent with the studio's status (`comfyui.models`: `aspects`, `sizes`,
         `seconds`, `options`), so the owner's own workflows show their own choices. Nothing about a model is written
         in the page;
       * a model that starts from a picture asks for one: a PNG, JPEG or WebP file from the device (up to 14 MB, sent
         as `image`) or a picture already in the gallery (sent as `image_run`). Retry and Recreate keep the model,
         shape, length, settings and the gallery picture a run started from;
       * an AI Brain, a conversation or a Bot HQ bot that picks a `comfyui:` model hands it to
         `/api/world/models/complete`, as for `higgsfield:` and `ogai:`;
       * a failed run's tile shows the server's message whole (the cut is now 700 letters, not 400), and is headed
         "Failed", not "Refused": "Connection refused" from a box that is switched off is not a model's refusal;
       * a run that finds ComfyUI not answering makes the model list ask again at once, and a "not reachable" is
         kept 5 seconds, not 30, so a box that was just switched on is offered as up;
       * **tested in a real browser** (`tests/browser_comfyui_studio_e2e.mjs`, 43 checks, headless Chromium through
         Playwright): it starts the stand-in ComfyUI and a real `server.py` itself, then on a studio card picks
         Flux.1 schnell and makes a picture that shows in the gallery, makes a video with a camera move from that
         picture, makes a video from a chosen file, switches the stand-in off and reads the failed tile, switches it
         on and retries, and has an AI Brain run Flux.1 dev. A second real server with no `COMFYUI_BASE_URL` shows
         no ComfyUI group. **Still no real ComfyUI and no GPU**: the stand-in's "picture" is a small real PNG and its
         "video" is bytes no browser can play, so what a model makes was not seen. Not driven in a browser: a Bot HQ
         bot's run with one of these models (its page lists them; the hand-off is the same one-line check).
     * **Not built:**
       * GGUF, SageAttention and TeaCache workflows: each needs custom nodes that differ from box to box. The owner
         adds his own exported workflow as a file (`COMFYUI_WORKFLOWS_DIR`, `webui/api/comfyui/workflows/README.md`);
       * character swaps: ComfyUI's own workflow (Wan 2.2 Animate) needs three custom node packs, a reference video
         and points clicked by hand. Assimilis sends one start picture per run, and no video yet;
       * camera control beyond Wan 2.1's nine preset moves and a speed.
     * Server step 99 in the VPS file.
2. **Local OpenAI-Compatible TTS / Voice Cloning (ElevenLabs / VoiceStudio backend):**
   - Support local **Chatterbox** or **Qwen3-TTS** exposed as an OpenAI-compatible `/v1/audio/speech` endpoint (`ASSIMILIS_LOCAL_TTS_URL`) in `world_speech_api.py`, VoiceStudio, and `/api/public/assimilis/v1`.
   - **Status 2026-11-21 (Darnell's Claude, branch `darnell/local-tts`):** the Assimilis side is built
     (`webui/api/local_tts.py`). With `ASSIMILIS_LOCAL_TTS_URL` set, the voice studio, the speech API and
     `/api/public/assimilis/v1/audio/speech` all speak through the local engine. Tested against a stand-in engine on
     localhost (11 tests). **Not tested against a real Chatterbox or Qwen3-TTS:** none is installed here, and
     running one needs the GPU box. Voice cloning is not built. The voice studio's card does not show the engine's
     name yet (its state carries it as `speech_engine`). Server step 98 in the VPS file.
3. **Local Automated Clipping Pipeline (Opus Clip replacement):**
   - Add a native agent pipeline/tool combining **Whisper** (word timestamps) + **LLM hook detection** + **FFmpeg** (9:16 smart crop + burned-in captions), outputting clips straight onto the Canvas and Vault.
4. **Model Routing Rule (Abliterated DeepSeek + Dedicated Tool-Caller):**
   - Support pairing a dedicated reliable tool-calling/orchestration model (e.g. Claude Sonnet 4.6 / GPT-5 / Qwen-Coder) as **Chief of Staff / Orchestrator** with a local abliterated DeepSeek build as a specialist reasoning/creative/uncensored worker model (so tool-call JSON stays rock-solid while creative/uncensored generation runs locally).
   - **Status 2026-11-22 (Darnell's Claude, branch `claude/model-routing-b24394`):** built as routing by task
     (`webui/api/model_router.py`; owner order of 2026-11-22, item 1). "Auto" in a picker sends each message to the
     model for its task: coding, reasoning, fast, vision, image, video, audio, or everything else. The owner sets his
     own model per task in **Routing by task** (the model menu's foot), kept on the server across restarts. The
     pairing is two rows: "Everything else" is the tool caller, "Reasoning" is the local DeepSeek worker (it has to
     be in the model list first: a custom provider with the Ollama or LM Studio address). Tested with stand-in model
     names and a stand-in ComfyUI; **no real model answered, and no local DeepSeek was run.** Handing a sub-task
     from the tool caller to the worker inside one turn is the engine's delegation setting, not changed. Server
     step 101 in the VPS file.
5. **Slack Integration (Agents ↔ Chief of Staff):**
   - Add a native Slack bridge (Socket Mode or Events API + bot token stored `0600`, channel/thread-to-session mapping, approval buttons) so agents and team members can talk directly to Chief of Staff in Slack and receive live updates.

---

## 4. Commit & Push Protocol

- Commit each completed phase cleanly to `main` and push to `origin/main` (`https://github.com/wearecyberrock/Elevedenbot.git`).
- Always bump `?v=` across `webui/static/` HTML & service worker files when static assets change.
- Run pytest + real headless Chromium E2E tests before every push and report plainly what was tested live vs. what needs to be run on the VPS.

---

## 5. Everything Else Still Open in the Repo (repo scan, 2026-11-21)

Added at the owner's request: "scan the repo for any unfinished work and insert it into that plan, so Darnell's
Claude can fix all of it."

Sources read:
* every file in `plans/pending/`;
* `CLAUDE_HANDOFF.md`, `docs/HANDOFF_NEXT_STEPS.md` and `ASSIMILATION_QUEUE.md`;
* `organelle/channels/wahgwan/IMPLEMENTATION_CHECKLIST.md`;
* the code and tests, searched for TODO, FIXME, "not built yet" and skipped tests.

Sections 1–4 above come first; this section is the rest. Read each item's source file before starting it.

### 5.1 Owner-reported problems to verify first
* **Higgsfield's model picker.** The owner's screenshot (after v0.50.19) shows only Higgsfield's own picture and
  video models, ungrouped, with no other agents' models. v0.50.20 added `patch-shared-models.py`, so:
  * confirm the patch is applied by Higgsfield's `install.sh`;
  * reinstall on the VPS;
  * check it in a real browser: grouped by type, every Assimilis model listed and selectable.
* **OpenCode's own picker:** confirm in a real browser that the `assimilis-*` provider lists the subscription models
  (Antigravity, Codex) as well as the keyed providers.
* **Open Design:** the same check.
* Report honestly what shows on the live server, not what the code is meant to do.
* **Status 2026-11-22 (Darnell's Claude):** not checked, because it cannot be from Darnell's Mac: none of the three
  runs there. What was checked is what they call: with the server's key, `/api/public/assimilis/v1/models` lists
  `auto` and every model of every type (text, code, image, video, audio), and requests for a picture model, the
  audio model and `auto` are answered (`tests/browser_model_pickers_e2e.mjs`). The three pickers themselves are VPS
  step 102, for whoever is at the live server.

### 5.2 Decisions waiting on the owner: ask Shakir, don't guess
* **Away mode:** agents answering while every page is closed need a hub grant that the owner creates.
  `plans/pending/2026-11-21-AUTO-AWAY-DECISION.md` has three questions.
* **Splitting the 37,000-line `assimilis-notes.js`:** `plans/pending/2026-11-21-SPLIT-WORLD-FILE.md` has two
  questions.
* **B6, organisations, products, invites and marketplace:** a design document only, no code until approved.
  `docs/HANDOFF_NEXT_STEPS.md`, "After B5".

### 5.3 DAOP2 left-overs (`plans/pending/2026-11-20-DAOP2-PLAN.md`, "Not done")
* **Phone shell:** check whether the v0.50.23 drop-down navbar now covers the phone app. If it doesn't, give the phone
  shell the same tabs.
* **WhatsApp login per Wha Gwan:** each Wha Gwan having its own WhatsApp login needs a change in the hub.
* **Model cost and speed hints:** there is no reliable price data. Find a real source, or leave them out and say so.

### 5.4 Memory, B5 (`docs/HANDOFF_NEXT_STEPS.md`, "Next step: B5")
The Assimilis Memory object (v0.50.14) already covers part of this:
* the Notes (vault), Agent memory, Memory stores and Coordination tabs;
* `op: "list"` for stores.

Still open:
* one recall path for the prompt bar that shows "used N memories";
* `remember` canvas actions with undo;
* plain names for memory kinds;
* `docs/OBJECT_WORLD_MEMORY.md`.

Confirm the scope with the owner in one short question first.

### 5.5 Wha Gwan, the communications product (`organelle/channels/wahgwan/IMPLEMENTATION_CHECKLIST.md`, `CLAUDE_HANDOFF.md`)
Open work packages:
* R03: licence and provenance closure;
* R06: inbox and mobile layout;
* R07: staff grants and human handoff (branch `claude/r07-staff-handoff`);
* R08: bot configuration;
* R09: verified WhatsApp and Gmail inbound;
* R10: text and media in one scoped turn;
* R11: the live send coordinator and delivery ledger;
* R12: phone lifecycle;
* R13: customer directory and exports;
* R14: consent, budgets and retention;
* R15: an independent security review;
* R16: backup and restore;
* R17: production deployment;
* R18: real-account acceptance.

There are also 64 original features (F01–F64) to accept. Follow `CLAUDE_HANDOFF.md`'s rules:
* finite slices;
* no real sends, pairing or provider authorization without the owner's private flow;
* never forward customers to the owner runtime;
* a passing fixture is not proof of real delivery.

### 5.6 The assimilation queue (`ASSIMILATION_QUEUE.md`)
* #1 WebUI shell: owner sign-in acceptance, streaming and terminal lifecycle, full root cutover.
* #3 Access and login: required before any multi-user release (`webui/docs/ASSIMILIS_TENANCY_CONTRACT.md`).
* #4 Assimilis Memory: backend migration partial.
* #9 Owner continuity across WhatsApp, WebUI and terminal (P-024).
* #10 Catalog, system health, tasks and budgets, folded into WebUI settings.
* #11 Skills library.
* #14 Retire the old ElevEden website, only after 1–10 are done.

Malgent (Chappa's red team) is deliberately not built: leave it.

### 5.7 Known test failures from before this work: fix them, don't hide them
* `webui/tests/test_index_shell_template_cache.py`, 5 tests. They fail on v0.50.15 itself.
* `controlplane/tests/test_webchat_chatwoot.py::test_chatwoots_own_tests_for_the_sdk_pass`: `node --test` is given a
  folder, which Node 22 rejects.
* `node webui/scripts/gen_chatwoot.mjs --check` reports `controlplane/webchat_sdk/GENERATED.json` out of date. It
  already did before the full Chatwoot copy.
* Many tests skip without Node or Playwright. Run the full suite where both are installed.

### 5.8 Cleanups
* **Move finished plans to `plans/archive/`,** with a one-line note of what superseded each:
  * `2026-11-16-DAOP-PLAN.md`: replaced by DAOP2. **Done 2026-11-21** (moved, noted, every reference updated);
  * `2026-11-18-BUSINESS-SUITE-DEPLOY.md`: the Docker plan, replaced by `assimilis-real-apps`. **Done 2026-11-21**;
  * the VPS checklist items already rolled out. **Not done:** `2026-11-15-VPS-AGENT-DO-THIS.md` is one file whose
    steps are numbered and referred to by number, and its rollout notes cover steps up to 94 only. Splitting it
    needs Shakir to say which steps are fully live.
* **`plans/pending/2026-11-21-HANDOFF-PROMPT.md`** is an earlier handoff. This file is canonical; that one points
  here.
* **Licence notes in `webui/static/assimilis-plugins.json`:** some still say a GPL app's code is not in Assimilis,
  but its full source is in `components/`. Make the notes match. Never change any licence file.

---

## 6. Carmic Studio to "Godly" Level (Owner Order, 2026-11-21: "improve Carmic to godly levels")

Carmic is the owner's own scene, animation and video studio. The code is his own, not a third-party app.

Where it is today:
* `components/carmic/`;
* the editor built from `components/carmic/build/` (Vite, Pixi WebGL, H264 WebCodecs);
* the CLI `components/carmic/carmic.py`;
* the World object `carmic` (`buildCarmicHtml` in `webui/static/assimilis-notes.js`);
* `window.AssimilisCarmic`.

Today it is a hardened proof of concept:
* scenes are `scene.yaml` plus `assets/` per project;
* the limits are **10 seconds, 1–30 fps, 100 layers, 500 keys per object, a 1 MB scene and 25 MiB uploads**
  (raised on 2026-11-21 to 10 minutes, 60 fps, 1,000 layers and a 4 MB scene, with 1080p to 4K exports: see the
  progress log, "Carmic's editor: the first section 6.1 slice");
* proof renders are 640×360, with a 12-frame proof limit;
* image layers come only from the Design Library.

Read `components/carmic/README.md`, `SOURCE.md` and its tests before changing anything, and keep its security
boundaries:
* no unauthenticated filesystem writes;
* containment, not sanitizing;
* nonroot, credential-stripped build and render units;
* checksum-verified publishing.

Make it a studio people choose over CapCut, After Effects and Runway. Every step must be tested in a real browser:
build, render, decode, and check the output frames, as Carmic's own `render-out/verification.json` does.

### 6.1 Limits and output
* **Scenes from seconds to minutes:**
  * raise the limits to at least 10 minutes, 60 fps, 1,000+ layers and multi-MB scenes;
  * stream the timeline and assets instead of holding them all in memory;
  * keep the size checks and make them configurable.
* **Exports:**
  * 1080p, 1440p and 4K, at 24, 30 and 60 fps;
  * vertical 9:16, square and 16:9 presets;
  * MP4 (H.264/H.265), WebM, GIF, PNG sequences and transparent WebM and ProRes-style alpha.
* **Rendering:**
  * a server-side render queue with progress, cancel and retry;
  * renders run in the existing sandboxed render units, so a long render never blocks the browser.

### 6.2 A real editor
* **Timeline:**
  * a multi-track timeline (video, image, text, shape, audio);
  * ripple, trim and split, snapping, markers;
  * zoom, a playhead scrubber and a frame-accurate preview.
* **Keyframes:**
  * a keyframe graph editor with easing curves (bezier, spring, steps);
  * motion paths;
  * parenting and grouping, masks and track mattes;
  * blend modes, filters and colour grading (LUTs).
* **Camera:**
  * a virtual 2.5D camera: pan, zoom, dolly, parallax depth and shake;
  * per-layer 3D transforms.
* **Text:**
  * kinetic typography presets;
  * auto captions (word-timed, from Whisper) in styled templates;
  * lower thirds.
* **Undo and redo:**
  * full undo and redo history;
  * autosave and project versions;
  * duplicating scenes and projects.
* **Assets:**
  * drag in any image, video or audio from the Vault, the Design Library, notes media (`attachments/`) and the canvas;
  * not just published Library PNGs.

### 6.3 AI inside Carmic, through Assimilis
* **Prompt to scene:**
  * describe a video and an Assimilis model writes the `scene.yaml` (layers, timing, keyframes, text);
  * then edit it by hand or by asking again ("make the intro faster").
  * Use the shared model list (`/api/models/all`, `/api/public/assimilis/v1`).
* **Generated media as layers:**
  * Studio image and video models (Higgsfield / Open Generative AI);
  * the local ComfyUI pipeline from section 4: LTX-Video, Wan, Flux, camera control, character swaps.
  * Generate a clip or frame in place and drop it on the timeline.
* **Voice and sound:**
  * a narration track from Assimilis TTS or the local Chatterbox / Qwen3-TTS endpoint (section 4);
  * voice cloning where the owner allows it;
  * music and sound effects layers;
  * automatic ducking under voice.
* **Smart edit:**
  * auto-cut a long video into highlights, using the clipping pipeline from section 4 (Whisper, LLM hook detection,
    FFmpeg 9:16);
  * B-roll suggestions;
  * beat-synced cuts to music;
  * reframing to vertical.
* **Agent tool:** a Hermes / Bot HQ tool so any agent (Chief of Staff, the canvas AI Brain, Bot HQ) can:
  * create and edit a Carmic project;
  * render it;
  * get the published file back on the canvas and in the Vault.
  * Wire it through the real wiring rules (DAOP2 step 4), so a Carmic object wired to an AI Brain shows up as a tool.

### 6.4 Templates and polish
* **Templates:** a template gallery (ads, reels, explainers, intros and outros, product demos, anime scenes, slides to
  video). The owner's own anime projects are a starting set.
* **Brand kit:** Assimilis brand colours, fonts and the logo per `AGENTS.md` §6; per-business brand kits from
  Business records.
* **Performance:**
  * GPU-accelerated preview at full frame rate;
  * proxy media for heavy clips;
  * no frame drops while scrubbing.
* **Fits everywhere:**
  * mobile and touch editing;
  * the universal drop-down navbar;
  * the full-window Expand.

### 6.5 Proof required before calling it done
* For each feature, a real headless-Chromium run that:
  * builds the editor;
  * performs the user flow (prompt a scene, edit it, add a generated layer and narration, render 1080p and vertical);
  * decodes the output and checks frames, duration and audio;
  * shows zero console errors and zero failed network calls.
* Update `components/carmic/README.md` and `render-out/verification.json`.
* Report plainly what was rendered and verified, and what still needs the VPS (GPU, ComfyUI box, local TTS).

---

## Progress log (Darnell's Claude; newest first)

A fresh session continues from here.

**Owner order (Shakir, 2026-11-22):** `364fddb70` (`v0.50.27`) is pulled and restarted live on the VPS. Complete all remaining undone work (unified models/pickers/routing, actual GUIs + raw backends inside ONE Assimilis per §0/§2B/§2C, Carmic Studio bugs & §6, `test_hardcoded_colours.py`, Slack bridge, §5 cleanups, and a **standalone Assimilis Desktop** in `components/assimilis-desktop/` that works completely on its own without a VPS) following **`plans/pending/2026-11-22-OWNER-ORDER-FOR-CLAUDE.md`**.

**2026-11-22, branch `claude/model-pickers-b24394` (pull request 118; owner order item 1, second slice, on top of the
routing slice; cache version `0.50.32`; on `main` since 2026-11-22 with #117, one fast-forward, after Darnell said
"Yes, push both" in the working session):** every picker shows and runs the full shared list, grouped by type, through Assimilis.
* **What was missing was audio.** The shared list's audio rows were provider names (`tts-1`, `whisper`) that nothing
  here could run. This server's speech engine is now an audio model in `/api/models/all`: `speech:local` when
  `ASSIMILIS_LOCAL_TTS_URL` is set (named with the engine's model, "Local speech (chatterbox)"), else `speech:edge`
  when the `edge-tts` package is installed; with neither, the list is as it was. Any agent runs it through
  Assimilis (`/api/world/models/complete`, `/api/public/assimilis/v1/chat/completions`, Open Higgsfield's own
  `/assimilis/run`): it says the words, keeps the MP3 in `<state>/assimilis-speech/`, and answers with a link the
  World, Bot HQ's page and the studio card play. OpenCode gets it as its "Assimilis · Audio and voice" block.
* **Routing:** the Audio task now has a model that runs. On Auto, "Read this aloud: ..." is said without the
  instruction; a speech model picked by name says everything it is given, and is only ever handed the person's own
  words (never the wired context or a swarm prompt).
* **Pickers put on the shared list:** a TPU's "Model for the AI it feeds" was a box to type a model name into and is
  now the same picker as everywhere else; the OpenCode card's picker has Auto (`assimilis-text/auto`); the studio
  card's row for a speech model says what it does, and its tile plays the answer.
* **Every picker, as checked in a browser here** (265 models on the scratch server: 4 text, 1 code, 101 image, 158
  video, 1 audio; all five types, none greyed): the chat bar, an AI Brain (the Canvas AI Brain is the same picker),
  a TPU, the Bot HQ card, Bot HQ's own page, the OpenCode card, the routing panel's rows (each limited to the types
  that fit its task), and the studio card (its own kind first, then text, code and audio "via Assimilis").
* **Left as they are, on purpose:** the Main Object's "How it runs" list when hiring an agent (it is about who pays:
  the server's key or a signed-in plan, and it leaves the Claude plan out; the hired agent is an AI Brain with the
  full picker); Settings' default model (it has to be a chat model); the ERP, HRMS, projects, Chatwoot, Superset,
  Open SEO and book-to-skill pages have no model picker.
* **Ran on Darnell's Mac:** `tests/test_model_pickers.py`, new, 16 tests (the engine listed or not, said words
  kept as an MP3, Auto leaving the instruction out, an engine that is off naming itself, the pickers' source).
  The World suites with the catalog, provider, ComfyUI, Bot HQ, local speech, router, picker and colour tests: 867
  passed, 3 skipped, 2 failed (the two colour tests, as on `main`). In Playwright's headless Chromium, the new
  `tests/browser_model_pickers_e2e.mjs`, 25 checks through a real `server.py`, the stand-in ComfyUI and a stand-in
  speech engine: every picker above opened and counted; the speech model run from the studio card, from an AI Brain
  (by name and on Auto) and from Bot HQ's page, each reply's player fetched (200, `audio/mpeg`); a TPU's pick
  reaching `/api/chat/start`; the list and three runs through `/api/public/assimilis/v1` with the server's key,
  and 401 without it. It counts page errors, console errors and every 4xx and 5xx: none from this change (eight
  set aside by name: the seven of the routing test, and OpenCode not running). Also run on this code: the routing
  test 33 checks, the ComfyUI studio test 57, the Bot HQ page test 54, navbar 16, expand 20, wiring 12, comms auto
  17, memory 15.
* **Only the live server can show these** (section 5.1; nothing here runs them): Open Higgsfield's own app, whose
  picker is patched at install time (`patch-shared-models.py`) and reads `/models` from Assimilis; OpenCode's own
  picker, fed by the `assimilis-*` provider blocks after key sharing; Open Design, which is pointed at
  `/api/public/assimilis/v1`. What was checked here is the server side they call: with the server's key,
  `/api/public/assimilis/v1/models` gives `auto` and every model of every type, and a text-typed request for the
  audio model or for `auto` is answered. **Not run:** a text model answering; a real Chatterbox, Qwen3-TTS or Edge
  voice (the stand-in engine answers 604 bytes that are not sound, so nothing was listened to); a real ComfyUI or
  GPU; Safari, Firefox, a phone; anything on the VPS. **`assimilis-webui.service` needs a restart** (VPS step 102).
* **Found, not fixed:**
  * A picture or video model picked by name in an AI Brain is still handed the whole prompt, wired context and
    instructions included (#114 noted the same for Bot HQ's swarm prompt). Only Auto, and speech, send the person's
    words alone.
  * Spoken answers are kept in `<state>/assimilis-speech/` and never removed. So are ComfyUI's results.
  * `/api/media` serves files under the engine's home, `/tmp` and the workspace. If the state folder is outside all
    three on the server, a spoken answer (and a ComfyUI result) would be kept but not served; `MEDIA_ALLOWED_ROOTS`
    adds a folder. On the scratch server the state folder is the engine's home, so this was not seen.

**2026-11-22, branch `claude/model-routing-b24394` (pull request 117; owner order item 1, first slice; plan section 4,
item 4; cache version `0.50.31`; on `main` since 2026-11-22, in the same fast-forward as #118):** Assimilis picks a model by the kind of task, and the owner can override the choice.
* **One place decides:** `webui/api/model_router.py`. It works out the task of a message from its words (general,
  coding, reasoning, fast, vision, image, video, audio; no model is asked), picks the model for it, and keeps the
  owner's own choices in `<state>/model-routing.json` (mode 0600), so they survive a restart.
* **Who uses it:** `GET` and `POST /api/models/routing` (the table and the owner's choice), `POST /api/models/route`
  (one message), `/api/chat/start` (a turn whose model is `auto`), and the Assimilis provider, so
  `/api/world/models/complete` and `/api/public/assimilis/v1/chat/completions` take `auto` or `auto:<task>` and say
  which model answered (`assimilis_routed`). `auto` is the first model of `/api/public/assimilis/v1/models` and of
  OpenCode's "Assimilis · Text" block.
* **In the World:** every chat picker (conversations, AI Brains, the Bot HQ card and Bot HQ's own page) has **Auto**
  above the list. A reply that Auto routed starts with a line such as `Auto · Coding · GPT-5.3 Codex` (hover it for
  why). The model menu's foot opens **Routing by task**: the eight tasks, the automatic pick and its reason, a model
  picker per task to override it, and a switch, off until ticked, that uses Auto in every chat with no model picked.
* **The pairing in section 4, item 4** (a steady tool caller with a local DeepSeek worker) is two rows of that
  table: "Everything else" is the tool caller, "Reasoning" is the worker. Handing a sub-task from one to the other
  inside a single turn is the engine's own delegation setting and was not changed.
* **What the automatic pick goes on:** each model's type in the shared list; its maker's name for it (a code model,
  the small tier, the reasoning tier); whether it reads pictures (the engine's own model data when the engine is
  installed, else the name); whether a studio model runs on this server, a local ComfyUI first. The model set in
  Settings is kept whenever it fits. **No price and no speed is used or shown** (section 5.3 says there is no data
  that can be trusted, and none was invented): "Fast" is the maker's small tier by name.
* Also fixed on the way: a Bot HQ bot **in the World's card** set to a studio or OpenCode model now runs it through
  `/api/world/models/complete` (only Bot HQ's own page did), and a picture model that Auto chose draws from the
  goal alone, not from the whole swarm prompt.
* **Ran on Darnell's Mac:** `tests/test_model_router.py`, new, 34 tests (the task of a message, the pick for every
  task, the owner's choice read back by a freshly loaded module, a choice that left the list, the provider and the
  routes). The World suites with the catalog, provider, ComfyUI, Bot HQ, local speech and router tests: 842 passed,
  3 skipped; `test_hardcoded_colours.py` on its own: the same two failures as on `main`, at the same place. In
  Playwright's headless Chromium, the new `tests/browser_model_routing_e2e.mjs`, 33 checks through a real
  `server.py` whose config names five text models, and the stand-in ComfyUI: the picker, a picture task (the
  picture shows), a coding task (the server gave the turn the code model), the panel, the owner's choice, **the
  server stopped and started again with the choice still there**, Auto for every chat, Bot HQ's page, the panel at
  390 px. It counts page errors, console errors and every 4xx and 5xx: none from this change (seven set aside by
  name, see "Found, not fixed"). Also run on this code: the ComfyUI studio test 57 checks, the Bot HQ page test
  54, navbar 16, expand 20, wiring 12, comms auto 17, memory 15.
* **Not run, said plainly:** a text model answering. This Mac has no engine and no model key, so a chat turn in the
  browser test starts and ends without text; the test reads which model the server gave the turn. Not run either:
  the engine's own model data for "reads pictures" (the name rule ran instead), a real ComfyUI or GPU, Safari or
  Firefox, a real phone, anything on the VPS. **`assimilis-webui.service` needs a restart** (VPS step 101).
* **Found, not fixed:**
  * A chat that was on Auto, or on any picked model, and is put back to "Default model" keeps its last turn's model:
    `/api/chat/start` uses the session's own model when none is sent. An Auto turn with no special task does go
    back to the Settings model.
  * **Audio** has no model that runs: the shared list's audio rows are provider names (`tts-1`, `whisper`) that
    nothing here can run, so an audio task is answered by the Settings model and the table says so. The speech
    engine joins the list in the next slice.
  * Bot HQ's own page asks for its scripts twice on every load: `bothq.html` writes its `<base>` with a script, and
    the browser's look-ahead fetches `bothq-app.js`, `assimilis-jarvis.js` and two vendor files from the wrong
    folder first (four 404s and two "Refused to apply style" lines in the console, then the right ones load).
  * On a server with no control plane and no engine, every World page logs 404 for `/assimilis-api/v1/me` and
    `/assimilis-api/v1/business/me` and 500 for `/api/skills`. The new browser test counts every 4xx, 5xx and
    console error and sets these aside by name; the older browser tests count page errors only.
  * The words that decide the task are English only.

**2026-11-22, branch `darnell/bothq-transcript-scroll` (pull request 116, on `main` since 2026-11-22 at `8f0ec31ab`, a fast-forward; cache
version `0.50.30`, after #115 took `0.50.29`):** Bot HQ's own page has a transcript that scrolls, with the original's text
styles. The page now writes the markup the copied stylesheet is written for (`Transcript.tsx`, `ActivityLine.tsx`):
`transcript-wrap`, `transcript`, `transcript__col`, `group`, `bubble-wrap`, `divider`, `system-event`, `steps`,
`sender-label`, the status block (`thinking__badge`, mascot, pill, caption, timer) and a reply's text in `.md`, a
table in `.md-table`. Seventeen class names it wrote in the transcript had no rule; every one it writes there now has one.
* The message box stays on the page and the transcript is the box that scrolls. At its end (within 40 px, the
  original's rule) it follows new replies; a reader who scrolled up stays there through redraws, a reply arriving and
  a picture above them loading late, and gets the original's jump button. Sending a message goes to the end.
* The page is drawn whole once a second during a run, so the status block's motions are given the point they had
  reached instead of starting over, and an open steps list rises in once.
* Two rules of Assimilis's own in `gen_all_agents_in_one.mjs`: a table keeps its words whole and scrolls sideways when
  it is wider than its bubble; and, for the page only, a narrow screen (780 px and under): the original is three fixed
  columns (350 + 424 + 360 px), so at 390 px the chat was 40 px wide. There the list of bots starts folded and the
  details closed, both open over the chat, and a bubble has the column's width.
Ran on Darnell's Mac: the new `tests/browser_bothq_e2e.mjs`, 54 checks through a real server and the stand-in ComfyUI
at 1440x900 and 390x844 (twice, all passing; before the change the message box ended at 13,020 px of a 900 px page);
`browser_comfyui_studio_e2e.mjs` 57 checks; the navbar browser test 16 checks; the World suites with the catalog, provider, ComfyUI and Bot HQ tests 819
passed, 3 skipped, 2 failed (the two colour tests, as before). Not run: Safari or Firefox, a real phone, a real model
(a bot's reply here is the stand-in's picture or text put into the saved team), the other browser tests, anything on
the VPS. No server change, so no restart. Run again after #115 was merged in (`1910c14ca`): the Bot HQ check 54, the
ComfyUI studio test 57, the World suites 822 passed, 3 skipped, 2 failed (the same two). Found, not fixed:
* The in-World Bot HQ card (`aaioRender`) already has this markup and scrolls. It has two other faults: every full
  redraw of the card puts the reader at the end; and its markdown reader (`renderSimpleMarkdown`) leaves headings,
  links, lists and tables as typed (`# Title`, `- one`, `| A | B |`).
* On Bot HQ's page the details panel slides in again on every redraw (once a second during a run), and class names
  outside the transcript still have no rule: the screen viewer (`viewer__*`), the create-bot and group dialogs
  (`create-modal__*`, `group-modal*`, `member-pick`, `shape-chip`, `color-row`, `field-box`), `task-row__main`,
  `task-row__actions`, `vcall__who`, `vcall__state`, `btn--danger`, `segmented--pill`, `members`, `screen--panel`.

**On `main` since 2026-11-22: #115, Carmic's editor: the first-load lease and the save deadline** (`db9400075`,
cache version 0.50.29; Darnell said yes to pushes in the working session). The two faults found by the limits and
output slice:
* **"Editor lease revoked" on a first load.** Reproduced on demand by holding two calls: when the server's copy of
  the tab's canvas arrived while the first Carmic object's session was still being named, the kept object's editor
  started, then the dropped object's `carmicInit` woke up and took the lease. `carmicInit` now looks again after its
  wait: an object that is gone takes no lease, and releases one it held. `ensureAiBrainSession` no longer makes two
  sessions when two callers ask for the same conversation's session at once (that also changed the lease's session
  under the editor).
* **The refused save that said nothing.** A save past its deadline now pauses saving with the message on the status
  line until that save settles. If it lands it is accepted and saving works again; if it fails, its own error is
  shown and a retry works; what was changed meanwhile is saved. The deadline is counted in one-second slices, so
  time the page could not run no longer uses it up. "Saved" is shown from one place, never while saving is paused.
* **Ran on Darnell's Mac, on this code with #114 under it,** through a real `server.py` and the navbar's Carmic tab,
  in Playwright's headless Chromium: `browser_carmic_editor_e2e.mjs` 91 checks (a new server and a new browser,
  first load, never reloaded) and `browser_carmic_clips_e2e.mjs` 46 checks (a 4-minute talking video). Both tests
  lost their "loaded again" allowance and now count every page error. Carmic's node tests 24 passed and 2 skipped;
  its Python tests 4 passed; the World suites, with #114's Bot HQ tests, 842 passed, 3 skipped and 2 failed (the two
  colour tests, as before).
* **Ran before #114 was taken in** (it changes Bot HQ's files only): the editor test in headless Google Chrome, 91
  checks; navbar 16 checks, expand 20, wiring 12, comms auto 17 and memory 15 in headless Chromium.
* **The old code fails the new checks:** the save checks in the browser test, five of the seven lifecycle tests,
  and `test_world_carmic_lease.py` (new: the World's own lease functions in Node with the calls held; the old code
  gives "Editor lease revoked" and two sessions).
* **The editor was rebuilt** with the recipe below, from packages an earlier session had already installed in its
  scratch folder (the same `package-lock.json`; nothing was installed or downloaded). Built first from the
  unchanged source, the result was byte for byte what was shipped; with the change, only `index.html` and
  `assets/index-*.js` differ. `BUILD-SHA256.json` lists all 57 files; the notice files were not touched.
* **Not run:** a real slow connection or a real 18-second freeze (the deadline was tripped by holding the save call
  and by a clock moved by hand), Edge, the sandboxed server render, anything on the VPS. No Python changed, so the
  server needs no restart for this: it only has to pull.
* **Run again by a second session before the push,** on the pull request's code as it went to `main`, on Darnell's
  Mac: the World suites 853 passed, 3 skipped and 2 failed (the two colour tests; two more test files were in this
  run than in the one above); Carmic's node tests 25 passed and 2 skipped, its Python tests 4 passed. In Playwright's
  headless Chromium, on a new server with new state and workspace folders: the editor test 91 checks, the clips test
  46, navbar 16, expand 20, wiring 12, comms auto 17 and memory 15. The editor rebuilt from `build/` came out byte
  for byte as shipped and all 57 hashes in `BUILD-SHA256.json` match. Not run in that check: the ComfyUI and note
  media browser tests, Google Chrome, a ten-minute export, anything on the VPS.

**On `main` since 2026-11-22: #114 (`9a81d5290`, cache version `0.50.28`; Darnell said yes to the push):**
Bot HQ's own page shows what a studio model made. A bot set to a `comfyui:`, `higgsfield:` or `ogai:` model got the
address of the file back and the transcript drew it as plain text. Now a picture shows in the reply and a video gets
a player, each with Open and Download; a drawn picture or player stays the same element when the page is drawn again
(the page is drawn whole on every change, which would start a playing video over). Only an address this server
serves (`api/media?path=...`, used as it is) is loaded; a picture at another site is a link that is not loaded. The
server also cleans the picture's alt text: Bot HQ's prompt starts with `[... Swarm ...]` and runs over several lines,
which ended the picture's markup early. Ran on Darnell's Mac: `browser_comfyui_studio_e2e.mjs` 57 checks through a
real server and the stand-in ComfyUI (13 of them new, in Bot HQ: a bot makes a picture, then a video); the navbar
browser test 16 checks; the World suites with the catalog, provider, ComfyUI and Bot HQ tests 819 passed, 3 skipped,
2 failed (the two colour tests, as before). Not run: a real ComfyUI or GPU (the stand-in's video cannot be played,
so no playback was seen), a Higgsfield or Open Generative AI model, the other browser tests, anything on the VPS. **`assimilis-webui.service`
needs a restart** for the alt-text change. Found, not fixed:
* ~~Bot HQ's transcript is not a scrolling box: the page writes `messages`, `messages__inner` and `markdown`, and the
  stylesheet copied from the original names them `transcript-wrap`, `transcript`, `transcript__col` and `md`. A long
  conversation pushes the message box off the page, and replies get none of the original's text styles.~~ (done, on
  `main` with pull request 116, see above).
* A Bot HQ bot hands a studio model its whole swarm prompt (`[All Agents in One · Bot HQ Swarm ...] You are ...
  Goal: ...`), not only what was asked for. A picture model draws from all of it.

**On `main` since 2026-11-22:** #111 (ComfyUI on the server side, `fb7af01e1`), then #112 (the studio card offers and
runs the ComfyUI models) and #113 (Carmic's editor: real export sizes, longer scenes, long exports in pieces) in one
tested push, with two fixes found while checking #112:
* An AI Brain that made a picture or video with a model whose result is kept on this server got a file row it could
  not open (the address `api/media?path=...` was wrapped in `api/media` a second time, and refused). It now shows
  the picture, or the video, in the reply.
* Recreate on a ComfyUI video lost the picked length on a workflow whose frame grid rounds it (3 s kept as 3.04 s).
  None of the nine bundled workflows rounds this way; an owner's own can.

Before the push, on the combined code (Darnell's Mac): the World suites 837 passed, 3 skipped and 2 failed (the two colour tests
below, as before); Carmic's node tests 19 passed and 2 skipped, its Python tests 4 passed; the browser tests through a real
server: Carmic's editor 72 checks, the ComfyUI studio card 44 (against the stand-in ComfyUI), Carmic clips 46,
navbar 16, expand 20, wiring 12, comms auto 17, memory 15, note media 9. The shipped editor was rebuilt from
`components/carmic/build/` and is byte for byte the same; all 57 hashes in `BUILD-SHA256.json` match. Not run:
`browser_shared_models_e2e.mjs` (it starts `/usr/bin/chromium`), the AppFlowy, projects and real-apps tests (they
need those apps running), `render.cjs` and `lease_browser.cjs` (they read `/opt/...` on the server), a real
ComfyUI or GPU, and anything on the VPS. **`assimilis-webui.service` needs a restart** for the new Python (VPS steps
99 and 100).

Still open from these two, not fixed:
* ~~Bot HQ's own page shows a studio model's result as plain text~~ (done in #114, see above).
* ~~Carmic's "Editor lease revoked" on a browser's first load of the tab, and the 15-second save deadline~~: both
  fixed 2026-11-22 (the entry at the top of this log).

**On `main` since 2026-11-21 (`f9ea315ef`):** everything in the table below, #105 to #110, in one tested push.
Darnell said yes to pushing finished slices, and `CLAUDE.md` asks for it. Before the push, on the combined code: the
World suites 740 passed and 2 failed (the two colour tests below, as before); the browser tests that can run on a Mac
passed (navbar 16 checks, expand 20, wiring 12, comms auto 17, memory 15, note media 9, Carmic clips 46).
`browser_shared_models_e2e.mjs` starts `/usr/bin/chromium` and the AppFlowy, projects and real-apps tests need those
apps running, so they were not run. **The server pulls `main` by itself, but the new Python routes need
`assimilis-webui.service` restarted** (VPS steps 95 to 98).

### 2026-11-21

| Pull request | Branch | What it is | Proof |
|---|---|---|---|
| #105 | `darnell/carmic-clipping` | Section 4 item 3 and section 6 "Smart edit": Carmic's Clips tab. One long video is cut into draft 9:16 shorts (word times, scored moments, face following, word-timed captions, titles). A Carmic tab in the navbar. | 34 browser checks at that commit; unit tests |
| #106 | `darnell/carmic-clips-canvas` (on #105) | Clips go to the notes Vault (with a note) and onto the canvas as a video object. | 42 browser checks on a 4-minute and a 30-minute real recording |
| #107 | `darnell/carmic-clips-shapes` (on #106) | 4:5, 1:1 and 16:9 shapes; a "Look for" box. | 46 browser checks; 35 unit tests |
| #108 | `darnell/fix-known-tests` (on `main`) | Section 5.7: the failing tests. See below. | The World suites go from 11 failures to 2 |
| #109 | `darnell/plan-cleanups` (on `main`) | Section 5.8: the two replaced plans are archived with a note, and every reference is updated. | Docs only; the tests that read `AGENTS.md` pass |
| #110 | `darnell/local-tts` (on `main`) | Section 4 item 2: Assimilis speaks through a local engine (`ASSIMILIS_LOCAL_TTS_URL`) in the voice studio, the speech API and the provider's new `/audio/speech`. | 11 tests against a stand-in engine; a live check through a running server. No real Chatterbox or Qwen3-TTS was run |
| #111 | `darnell/comfyui` (on `main`) | Section 4 item 1: ComfyUI on the owner's GPU box as a local image and video provider (`COMFYUI_BASE_URL`, `webui/api/comfyui/`): nine Flux, Wan and LTX-Video workflows in the shared model list, run through the studio's API. | 47 tests against a stand-in ComfyUI; a live check through a running server (17 checks). No real ComfyUI or GPU was used, and the pages do not offer the models yet |
| #112 | `darnell/comfyui-pages` (on `main`) | Section 4 item 1, the pages: the studio card lists the ComfyUI models in their own group and runs them (shape, length, start picture, camera move, all read from the server); an AI Brain or a Bot HQ bot that picks one hands it to `/api/world/models/complete`; a failed tile shows the server's message whole. Cache version 0.50.27. | 43 browser checks against the stand-in ComfyUI and a real `server.py`; 54 tests in `test_comfyui.py`. No real ComfyUI or GPU was used |
| #113 | `darnell/carmic-limits-output` (on `main`) | Section 6.1, first slice: Carmic's editor exports 9:16, 1:1 and 16:9 at 720p, 1080p, 1440p and 4K, at 24, 30 or 60 fps; scenes go to 10 minutes, 60 fps, 1,000 layers and 4 MB, with every limit in one block that Python reads too; a long export is written to the browser's file store and sent to the server in checked pieces; an export too heavy for the browser says it needs the render queue. | 72 browser checks through the navbar's Carmic tab, in headless Google Chrome and in Playwright's headless Chromium: exports at 1080×1920, 1920×1080, 1080×1080, 2560×1440 and 3840×2160 decoded for size, frame rate, length and distinct frames; a ten-minute 1,000-layer scene saved and reloaded; a long export in pieces; in Chrome a whole ten-minute export (18,000 frames, 230.7 MB, 111 s). 30 node tests and 21 Python tests |

**Section 5.7, what #108 fixes:**
* `test_index_shell_template_cache.py` (5 tests): the classic shell file they read was retired. Each test now gets a
  shell of its own (the real file when present), so the cache is still tested.
* `gen_chatwoot.mjs --check`: it called the files stale because a different Node ran the check. That one field is now
  left out of the comparison; every generated file is still compared byte for byte.
* `test_chatwoots_own_tests_for_the_sdk_pass`: the test files are named one by one, which Node 22 and later all take.
* Found while running the World suites, also fixed: Cal.com's generated slot code and OmniRoute's generated engine
  were behind `components/` (regenerated; OmniRoute's source had moved to a newer upstream commit); two tests compared
  a licence label that the source records have since lengthened; the plugin card test read today's catalogue, where
  every app is built in; the machine status reported 0 memory on a Mac (it now reads the size and what is free
  without `/proc`).

**Still failing, not hidden:** `test_hardcoded_colours.py`, 2 tests. The World's stylesheet has 50 hand-written
colours against a ceiling of 15, and its script 130 against 72: they came in with the Jarvis Core HUD (2026-11-18).
One memory link uses the brand green as text. The fix is to move the HUD's palette onto the tokens; it changes
static files, so it goes after #105–#107 to keep the cache version in one line. The ceilings were not raised.

**Not started:** sections 2B and 2C (turning each app into an Assimilis feature), section 3 phases 1–3, section 4
items 4 (model routing) and 5 (Slack), sections 5.2 to 5.6, the rest of 5.8, and the editor part of
section 6 beyond the first 6.1 slice (below). Section 5.1 was checked in the code only: Higgsfield's `install.sh`
does run `patch-shared-models.py` (line 31); what the live pickers show can only be reported from the server.

**Suggested next slices, in order, none needing an install, the VPS or a decision:**
1. ~~Section 4 item 1, the pages for ComfyUI~~: built, pull request #112, on `main` (see section 4 item 1).
2. Move the Jarvis Core HUD's palette onto the design tokens, so `test_hardcoded_colours.py` passes (after #105–#107).
3. Section 5.8: the licence notes in `webui/static/assimilis-plugins.json` (after #105–#107).
4. Section 4 item 5, the Slack bridge, built and tested against a stand-in; real pairing waits on Shakir's workspace.
5. Bot HQ's own page: draw a studio model's picture or video in the transcript (it is plain text today).
6. ~~Carmic's editor: take the lease only when the object is still there (`carmicInit`), and the save deadline~~:
   done 2026-11-22 (the entry at the top of this log).

### Carmic's editor: how to build it (checked 2026-11-21)

The editor's source is `components/carmic/build/` (Vite, Pixi, mp4-muxer); the built files are `webui/static/carmic/`.
Built on Darnell's Mac in a scratch folder, the result was **byte for byte the same** as what is shipped (same file
names, same contents, leaving out the notice files), so a source change can be rebuilt and trusted:

```
cp -R components/carmic/build <scratch>/build
cp components/carmic/adapter.mjs <scratch>/build/src/adapter.mjs      # build-render.sh does this too
cd <scratch>/build && npm ci --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org
npx vite build                                                        # writes <scratch>/dist (index.html, assets/, fonts/)
# then replace webui/static/carmic/ with dist/, keeping PROPRIETARY-NOTICE.txt and THIRD_PARTY_NOTICES/ as they are
```

Never commit `node_modules` or the scratch folder. `BUILD-SHA256.json` lists the built files' hashes: regenerate it
when the build changes. Carmic's node tests and `test_cli.py` and `test_tool_backend.py` now run from the repo
(`webui/tests/test_carmic_limits.py` runs the node ones); `render.cjs`, `lease_browser.cjs`, `native_handlers.py`,
`build-render.sh`, `verify_render.py` and `webui/tests/test_assimilis_carmic.cjs` still read `/opt/assimilis/...`.

### Carmic's editor: the first section 6.1 slice (2026-11-21), and what is left

What it did (`components/carmic/README.md`, "Limits and output", has the detail):
* **Limits in one place.** One JSON block in `components/carmic/adapter.mjs` (`LIMITS`) holds every limit, stage size
  and export size. `validate(scene, limits)` takes them; `carmic.py`, `tool_backend.py` and `render_job.cjs` read the
  same block. Now 10 minutes, 60 fps, 1,000 layers, 5,000 keys an object, a 4 MB scene.
* **Found on the way:** the old "1 MB scene" was 0.4 MB in practice, because the editor read `scene.yaml` through the
  native text route, which stops at 400,000 bytes. It now reads through `api/file/raw`.
* **Export sizes.** Shapes 9:16, 1:1 (new) and 16:9, and the 640×360 proof; sizes 720p, 1080p, 1440p and 4K, which
  scale the stage (so a scene keeps its layout, and a scene saved before exports at its old size); 24, 30 and 60
  fps; a bitrate that follows the size and frame rate.
* **The choice for long exports: pieces, with an honest stop.** A long export is written to the browser's private
  file store as it is encoded and sent to the server in ordered 8 MiB pieces (`webui/api/world_carmic_export.py`),
  each with its SHA-256, the saved file read back before the server answers. It was chosen over "cap it and wait
  for the render queue" because it makes real 1080p, 1440p and 4K exports work today with no new server process,
  and the render queue will need the same route to hand its files back. The stop: more than 40,000
  megapixel-frames (ten minutes of 1080p at 60 fps, or of 4K) does not start, and the editor says it needs the
  server render queue. Short exports keep the single upload, so the sandboxed render job is untouched.

What is left of section 6.1:
* **The server-side render queue** (progress, cancel, retry, in the sandboxed render units). Until it exists the
  heaviest scenes cannot be exported at full size, and `tool_backend.py`'s render still takes only 10 s, 30 fps and
  720p (it now says so). Note for whoever builds it: `render_job.cjs` and `tests/render.cjs` load
  `static/assimilis-carmic.js`, which was removed when the classic UI was retired, so the sandboxed render has to
  be pointed at the World (`assimilis-notes.js`) first.
* **Formats:** H.265, WebM, GIF, PNG sequences, transparent WebM and ProRes-style alpha. Only H.264 MP4 today.
* **Streaming:** a save still sends the whole scene, undo keeps whole scenes, assets are loaded whole, and the sound
  of a long scene is mixed in memory (about 230 MB for ten minutes). One asset upload is still 25 MiB at most.
* **Not tested:** 1440p or 4K for longer than a second, ten minutes at 1080p, Edge, a browser without a private
  file store, the sandboxed server render, and anything on the VPS.

Found in this slice (the first two were fixed on 2026-11-22: the entry at the top of this log):
* On a browser's first ever load of the Carmic tab, the World makes a Carmic object, takes the server's copy and
  drops its own; the editor lease can be left with the dropped object, and the editor shows "Editor lease revoked"
  or "Open Carmic through its owner workspace tool" until the page is loaded again (`carmicInit` in
  `assimilis-notes.js` takes the lease after an `await` without checking the object is still there). The browser
  tests print it and reload.
* The editor's save has a 15-second deadline that also counts time the page itself is blocked. With software
  rendering on a busy machine, drawing the first text layer blocked the page for 18 seconds: the deadline passed,
  the late save then cleared the error from the status line, and the editor went on refusing to save with nothing
  on screen saying so. A slow renderer or connection can do the same to a person (`lifecycle.mjs`, and `write` in
  `main.ts`, which clears the message when a save lands late).
* A local test server writes Carmic projects into the default workspace (`~/workspace` on a Mac) unless
  `HERMES_WEBUI_DEFAULT_WORKSPACE` is set. Set it for any scratch server.
* `BUILD-SHA256.json` was behind on `main` (an older `index-*.js`, and two notice-file hashes that did not match the
  files). It now lists what is shipped; the notice files were not touched.

### Waiting on Shakir
* #105 to #113 are pulled and restarted (Shakir's order of 2026-11-22). Still to do on the server: restart
  `assimilis-webui.service` for #114 (Python changed); #115 and #116 only need the pull. Say whether the Carmic navbar
  tab stays.
* The decisions in 5.2 (away mode, splitting the World file, B6) and the B5 scope question in 5.4: not guessed.
* 5.1 needs the live server: the model pickers of Higgsfield, OpenCode and Open Design can only be reported from it
  (VPS step 102 says what to look for in each, after the restart and a fresh key sharing for OpenCode).
* VPS steps 95 to 97 for Clips (`plans/pending/2026-11-15-VPS-AGENT-DO-THIS.md`, on the Carmic branches).
* VPS step 100 for Carmic's editor: restart for the long-export route, then try a 1080p export in Chrome or Edge.
* #117 and #118 are on `main` (2026-11-22): the server pulls them by itself, and **`assimilis-webui.service` needs a
  restart** for the new Python (VPS steps 101 and 102).
* Routing by task (VPS step 101): after the restart, send the four messages in step 2 on the live
  server and say what each reply's first line reads (no real model answered on Darnell's Mac). **One decision:**
  "Use Auto in every chat with no model picked" is off until it is ticked in Routing by task. Say if it should be on
  from the start.

### Waiting on Darnell (his own Mac)
* Answered 2026-11-21, in the working session: finished slices may go to `main`, and what the work needs may be
  installed on his Mac. Each new session still asks him once in its own chat.

