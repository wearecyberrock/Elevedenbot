# Claude: Do This Updated Plan (Owner Order — Shakir, 2026-11-21)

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
2. **Local OpenAI-Compatible TTS / Voice Cloning (ElevenLabs / VoiceStudio backend):**
   - Support local **Chatterbox** or **Qwen3-TTS** exposed as an OpenAI-compatible `/v1/audio/speech` endpoint (`ASSIMILIS_LOCAL_TTS_URL`) in `world_speech_api.py`, VoiceStudio, and `/api/public/assimilis/v1`.
3. **Local Automated Clipping Pipeline (Opus Clip replacement):**
   - Add a native agent pipeline/tool combining **Whisper** (word timestamps) + **LLM hook detection** + **FFmpeg** (9:16 smart crop + burned-in captions), outputting clips straight onto the Canvas and Vault.
4. **Model Routing Rule (Abliterated DeepSeek + Dedicated Tool-Caller):**
   - Support pairing a dedicated reliable tool-calling/orchestration model (e.g. Claude Sonnet 4.6 / GPT-5 / Qwen-Coder) as **Chief of Staff / Orchestrator** with a local abliterated DeepSeek build as a specialist reasoning/creative/uncensored worker model (so tool-call JSON stays rock-solid while creative/uncensored generation runs locally).
5. **Slack Integration (Agents ↔ Chief of Staff):**
   - Add a native Slack bridge (Socket Mode or Events API + bot token stored `0600`, channel/thread-to-session mapping, approval buttons) so agents and team members can talk directly to Chief of Staff in Slack and receive live updates.

---

## 4. Commit & Push Protocol

- Commit each completed phase cleanly to `main` and push to `origin/main` (`https://github.com/wearecyberrock/Elevedenbot.git`).
- Always bump `?v=` across `webui/static/` HTML & service worker files when static assets change.
- Run pytest + real headless Chromium E2E tests before every push and report plainly what was tested live vs. what needs to be run on the VPS.
