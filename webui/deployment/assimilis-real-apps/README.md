# The real apps, installed natively (no Docker)

> **Superseded approach (owner, 2026-11-21, ONE ASSIMILIS RULE in `AGENTS.md`):** apps are no longer run as their own
> programs. Every app's GUI code and backend code is copied into Assimilis itself, and Assimilis fills the gaps. What is
> here is kept only as reference and test beds for reading how each app behaves. Don't extend it, and don't ask the
> owner to install it. The plan to follow is `plans/pending/claude-do-this-updated-plan.md`, section 0.


Owner, 2026-11-21: "every object should use their actual GUI", "use the actual GUI", "no Docker".

Each navbar tab and each canvas object opens the **real app's own GUI**:

* Its "built-in version" (the Assimilis page) shows only while the real app is not installed, and only when you press
  "Use the built-in version".
* Each real app's **full source is in this repo**, unchanged, in `components/<app>/` (owner, 2026-11-21: "put the full
  code and GUI in like Open Design"). Each installer builds the app from that folder and runs it as its own program
  on the server, like Open Design. Nothing is downloaded from the apps' GitHub repositories.
* Each folder keeps the app's own licence files. The owner is sorting out the licence question; agents do not change
  any licence file (AGENTS.md).

| App | Source in this repo | Install | Address | Memory while running | Tested |
|---|---|---|---|---|---|
| Apache Superset | `components/superset` (Apache-2.0) | `superset/install.sh` | `https://elevedenbot.tech:8446/` | about 0.6 GB; starts on first use, stops after 30 min idle | **Yes** (2026-11-21): built from the folder (frontend and Python), signed in through its nginx site and owner gate, SQL Lab opened |
| OpenProject 15 | `components/openproject` (GPL-3.0) | `openproject/install.sh` | `https://elevedenbot.tech/openproject/` | about 2 GB (about 4 GB while it builds) | **Partly**: Ruby, gems, npm and its Angular frontend built from the folder (the frontend once stalled and passed on a rerun); not yet seen running |
| ERPNext + Frappe HRMS v15 | `components/frappe`, `components/erpnext`, `components/frappe-hrms` (MIT, GPL-3.0, GPL-3.0) | `frappe/install.sh` | `https://elevedenbot.tech:8444/app` (ERPNext), `/app/hr` (HR desk); employees' own app at `/hrms` | about 2–3 GB | **Yes** (2026-11-21): bench built from the folders, site made with both apps, signed in through its nginx site and owner gate; ERPNext opened its own setup wizard |
| AppFlowy | `components/appflowy-web`, `appflowy-cloud`, `appflowy-auth` (AGPL-3.0, AGPL-3.0, MIT) | `appflowy/install.sh` | `https://elevedenbot.tech:8447/app` | about 160 MB (with PostgreSQL and Redis shared) | **Yes** (2026-11-21), by hand in the build session; `install.sh` repeats those steps, not yet run as one script: GUI and backend built from the folders; signed in; page tree; a page edited and kept after reload; realtime connected; the navbar tab and the expanded canvas object show it. Assimilis supplies the file store (`assimilis_s3.py`, MinIO is archived), gap/AI/chat/SSO answers (`appflowy_gaps.py`, `/api/ai/*`, `/api/chat/*`, `/api/assimilis/sso`, nginx rewrites), and Markdown vault sync (`webui/api/appflowy_vault_sync.py`, `POST /api/world/vault` `op: "sync_appflowy"`). AI, SSO, and vault sync tested in `webui/tests/test_appflowy_gaps.py`; not yet tested live against the VPS server |
| Chatwoot | `components/chatwoot` (MIT, no `enterprise/`) | `chatwoot/install.sh` | `https://elevedenbot.tech:8445/` | about 1.5 GB | **Not yet**: follows its own setup script; not seen running |
| Open SEO | `components/openseo` (MIT) | `openseo/install.sh` | `https://elevedenbot.tech:8448/` | about 0.35 GB; starts on first use, stops after 30 min idle | **Not yet run on VPS**: `install.sh` syntax-checked, systemd + nginx owner-gate verified in `test_real_apps_13.py`; Next.js + Fastify build runs when installed on the server |
| Open Notebook | `components/open-notebook` (MIT) | `open-notebook/install.sh` | `https://elevedenbot.tech:8449/` | about 0.45 GB; starts on first use, stops after 30 min idle | **Not yet run on VPS**: `install.sh` syntax-checked, systemd + nginx owner-gate verified in `test_real_apps_13.py`; Next.js + FastAPI build runs when installed on the server |
| OmniRoute | `components/omniroute` (MIT) | `omniroute/install.sh` | `https://elevedenbot.tech:8450/` | about 0.35 GB; starts on first use, stops after 30 min idle | **Not yet run on VPS**: full Next.js GUI synced in `components/omniroute/`, `install.sh` syntax-checked, systemd + nginx verified; `next build` runs when installed on the server |
| Nod | `components/nod` (Apache-2.0) | `nod/install.sh` | `https://elevedenbot.tech:8451/` | about 0.30 GB; starts on first use, stops after 30 min idle | **Not yet run on VPS**: `install.sh` syntax-checked, systemd + nginx verified; Node/tsx build runs when installed on the server |
| Parallax | `components/parallax` (MIT) | `parallax/install.sh` | `https://elevedenbot.tech:8452/` | about 0.35 GB; starts on first use, stops after 30 min idle | **Not yet run on VPS**: `install.sh` syntax-checked, systemd + nginx verified; Next.js build runs when installed on the server |
| Open Generative AI | `components/open-generative-ai` (MIT) | `open-generative-ai/install.sh` | `https://elevedenbot.tech:8453/` | about 0.35 GB; starts on first use, stops after 30 min idle | **Not yet run on VPS**: `install.sh` syntax-checked, systemd + nginx verified; Next.js build runs when installed on the server |
| Cal.com | `components/calcom` (MIT) | `calcom/install.sh` | `https://elevedenbot.tech:8454/` | about 0.9 GB (about 3–4 GB during `next build`); starts on first use, stops after 30 min idle | **Not yet run on VPS**: full `apps/web` + `packages/` synced in `components/calcom/`, `install.sh` syntax-checked, systemd + nginx verified; Postgres + Prisma + Next.js build runs when installed on the server |
| VoiceStudio | `components/voicestudio` (AGPL-3.0) | `voicestudio/install.sh` | `https://elevedenbot.tech:8455/` | about 0.6 GB (more with local TTS weights); starts on first use, stops after 30 min idle | **Not yet run on VPS**: full source in `components/voicestudio/`, `install.sh` syntax-checked, systemd + nginx verified; `electron` web build + FastAPI backend install runs on the server |
| Blender MCP | `components/blender-mcp` (MIT) | `blender-mcp/install.sh` | `https://elevedenbot.tech:8456/` | about 35 MB; starts on first use, stops after 30 min idle | **Yes (local server + browser, 2026-11-21)**: `blender_viewport_server.py` serves real `src/blender_mcp/apps/viewport.html`, `/api/health`, `/api/addon.py`, telemetry off; tested live in `test_real_apps_13.py` and real Chromium; `install.sh` not yet run on VPS |
| Astryx | `components/astryx` (MIT) | `astryx/install.sh` | `https://elevedenbot.tech:8457/` | about 35 MB; starts on first use, stops after 30 min idle | **Yes (local server + browser, 2026-11-21)**: `astryx_studio_server.py` serves live themes & packages directly from `components/astryx/packages/`; tested live in `test_real_apps_13.py` and real Chromium; `install.sh` not yet run on VPS |
| book-to-skill | `components/book-to-skill` (MIT) | `book-to-skill/install.sh` | `https://elevedenbot.tech:8458/` | about 40 MB; starts on first use, stops after 30 min idle | **Yes (local server + browser, 2026-11-21)**: `book_to_skill_server.py` serves native engine studio, scripts, and `SKILL.md` directly from `components/book-to-skill/`; tested live in `test_real_apps_13.py` and real Chromium; `install.sh` not yet run on VPS |

Desktop-only real apps (run on the owner's own PC because they require local microphone, global hotkeys, or screen/camera capture):

* **OpenWhispr** (`components/openwhispr/SOURCE.json`, MIT): canvas card provides **Open OpenWhispr on this PC** (`openwhispr://`, or via `window.assimilisDesktop.launchApp`), alongside its dictionary, tones, history, and insights.
* **Cap** (`components/cap/`, AGPL-3.0 / MIT camera crates): canvas card provides **Open Cap on this PC** (`cap://`, or via `window.assimilisDesktop.launchApp`), alongside the built-in browser recorder fallback.

Already native and already the real GUI:

* OpenCode: `../assimilis-code`, on :8443.
* Open Design: `../assimilis-opendesign`, at `/design/`.
* Open Higgsfield: `../assimilis-open-higgsfield`, at `/higgsfield`.
* Quantgent's desk, at `/assimilis/quantgent/`.

## Carmic Studio: the owner's own studio, inside Assimilis (no separate program)

Carmic is not one of the real apps above: it is Assimilis's own code, served by the Assimilis web server. It is listed
here so its honest status sits beside the others.

| Feature | Where | Needs on the server | Tested |
|---|---|---|---|
| **Clips**: one long video in, draft 9:16 shorts out (word times, scored moments, the camera follows the speaker's face, word-timed captions, MP4 + poster + `.srt` + draft title and description) | Navbar tab **Carmic** → **Clips**; the Carmic object on the canvas → Open studio → Clips. Code: `webui/api/world_clips.py`, `world_clips_worker.py`, `components/carmic/README.md` | ffmpeg (the recorder already uses it). To do more than cut: Pillow (captions), faster-whisper and its model (word times), MediaPipe and a face model file (face following). See step 95 in `plans/pending/2026-11-15-VPS-AGENT-DO-THIS.md` | **Yes, on Darnell's Mac (2026-11-21)**, in a real headless Chromium through the navbar tab and the canvas object (`tests/browser_carmic_clips_e2e.mjs`, 42 checks with the Vault and canvas ones, 0 failed, on each video): a real 4-minute and a real 30-minute talking recording were uploaded and cut into 3 clips each; every clip decoded in the browser at 1080×1920 with sound, followed the face and had captions burned in; a title edit saved and survived a reload; a clip was cut by hand and cut again; delete worked; phone width fits. 32 unit tests pass (`webui/tests/test_world_clips.py`). **Not tested:** titles written by a real model (no model on the test server; that path ran with a stand-in), two speakers in one frame, and anything on the VPS. **Not on the VPS yet:** it needs step 95. |
| **Clips to the Vault and the canvas**: Save to Vault (the MP4 and a note at `Clips/<title>.md`), Put on canvas (a video object) | Buttons on each clip card. Code: `_to_vault` in `webui/api/world_clips.py`, `clipsToCanvas` in `assimilis-notes.js` | Nothing new (step 96) | **Yes, on Darnell's Mac (2026-11-21)**, in the same browser test: the note was read back from the Vault, the clip played at 1080×1920 in a video object on the Canvas tab after being sent from the Carmic tab, and was added at once from the canvas object. A clip put on the canvas stops playing if its video is deleted in Carmic (the delete prompt says so). **Not on the VPS yet.** |
| **Clips: other shapes and "Look for"**: 4:5, 1:1 and 16:9 beside 9:16; a few words to look for move the moments about them up | The Shape and Look for boxes on the Clips screen, then Make clips or Find moments again | Nothing new (step 97) | **Yes, on Darnell's Mac (2026-11-21)**, same browser test: the moments were found again as 1080×1080 squares, looking for a word the video says, with a Focus bar on the cards. Unit tests cut a square and a wide clip with ffmpeg and check the caption strip. 4:5 and 16:9 were not run in a browser. **Not on the VPS yet.** |
| Editor (scenes, Library images, proof sheets, MP4 export): scenes up to 10 minutes, 60 fps and 1,000 layers; exports in 9:16, 1:1 and 16:9 at 720p, 1080p, 1440p and 4K, at 24, 30 or 60 fps; a long export goes to the server in pieces | The same tab and object → **Editor**. Code: `components/carmic/` (limits in `adapter.mjs`), `webui/static/carmic/` (the built editor), `webui/api/world_carmic_export.py` | A workspace session. Chrome or Edge to export. Step 100 in `plans/pending/2026-11-15-VPS-AGENT-DO-THIS.md` (restart for the new route) | **Yes, on Darnell's Mac (2026-11-22)**, through the navbar's Carmic tab (`tests/browser_carmic_editor_e2e.mjs`), in headless Google Chrome and in Playwright's headless Chromium (software rendering). A scene was made and exported at 1080×1920 (30 fps), 1920×1080 (60), 1080×1080 (24), 2560×1440 (30) and 3840×2160 (30); each MP4 was decoded by the browser and by ffprobe and ffmpeg for its size, frame rate, length and that its frames differ. A ten-minute, 60 fps, 1,000-layer scene (4 MB of `scene.yaml`) saved and loaded again. An export over 16 MiB went to the server in pieces (21.7 MB in 3 in Chrome, 55.1 MB in 7 in Chromium) and decoded whole. In Chrome a whole ten-minute scene (720×1280, 30 fps) exported in 111 seconds: 230.7 MB, 18,000 frames, every one decoded. **Not tested:** 1440p or 4K for longer than a second, a ten-minute export at 1080p, Edge, a browser without a private file store, the sandboxed server render, and anything on the VPS. The server render queue, H.265, WebM, GIF, PNG sequences and transparent output are not built. |

Clips never posts, publishes or sends anything: every clip is a draft file on this server until the owner downloads it.

## Why some apps have their own port

OpenProject supports a path prefix, so it lives on the main site.

Frappe, Chatwoot, Superset, AppFlowy, and the 11 Item 3 apps serve their files from the root of their address, so each
one gets its own port (`8444`–`8458`), like OpenCode's `8443`. Each port's nginx site:

* sends every request through the same owner sign-in gate;
* allows only `https://elevedenbot.tech` to show it in a frame (`frame-ancestors`);
* fronts an on-demand `systemd-socket-proxyd` socket so idle apps consume 0 MB RAM until opened.

## Install (as root on the VPS, after `git pull`)

Every newly added app (`8448`–`8458`) uses on-demand systemd socket activation (`--exit-idle-time=30m`), so you can
install as many as you want without paying idle RAM on an 8 GB server (avoid building Cal.com and OpenProject at the
same time while other heavy services are running).

```bash
# Core business apps
sudo bash /opt/assimilis/webui/deployment/assimilis-real-apps/superset/install.sh
sudo bash /opt/assimilis/webui/deployment/assimilis-real-apps/openproject/install.sh
sudo bash /opt/assimilis/webui/deployment/assimilis-real-apps/frappe/install.sh
sudo bash /opt/assimilis/webui/deployment/assimilis-real-apps/chatwoot/install.sh
sudo bash /opt/assimilis/webui/deployment/assimilis-real-apps/appflowy/install.sh

# Item 3 apps (lightweight Python studios first — seconds to install)
sudo bash /opt/assimilis/webui/deployment/assimilis-real-apps/blender-mcp/install.sh
sudo bash /opt/assimilis/webui/deployment/assimilis-real-apps/astryx/install.sh
sudo bash /opt/assimilis/webui/deployment/assimilis-real-apps/book-to-skill/install.sh

# Item 3 Node / Next.js / FastAPI apps (each socket-activated on demand)
sudo bash /opt/assimilis/webui/deployment/assimilis-real-apps/openseo/install.sh
sudo bash /opt/assimilis/webui/deployment/assimilis-real-apps/open-notebook/install.sh
sudo bash /opt/assimilis/webui/deployment/assimilis-real-apps/omniroute/install.sh
sudo bash /opt/assimilis/webui/deployment/assimilis-real-apps/nod/install.sh
sudo bash /opt/assimilis/webui/deployment/assimilis-real-apps/parallax/install.sh
sudo bash /opt/assimilis/webui/deployment/assimilis-real-apps/open-generative-ai/install.sh
sudo bash /opt/assimilis/webui/deployment/assimilis-real-apps/voicestudio/install.sh
sudo bash /opt/assimilis/webui/deployment/assimilis-real-apps/calcom/install.sh
```

Then the nginx sites, one per installed app.

1. Each port-based app (`8444`–`8458`) has its own `nginx-<app>-<port>.conf`. The head of each `.conf` file gives the
   copy/symlink commands and the firewall port to open.
2. OpenProject: add `openproject/nginx-openproject.conf` inside the main HTTPS server block, above
   `location /assimilis/`.
3. Then:

```bash
sudo nginx -t && sudo systemctl reload nginx
```

Passwords made by the installers stay on the server, readable by root only:

* Superset: `/var/lib/assimilis-superset/admin-password`.
* ERPNext + HRMS: `/var/lib/assimilis-frappe/admin-password`.
* OpenProject: `admin`, with the password in `/var/lib/assimilis-openproject/admin-password`.

In Chatwoot you create the first account yourself. The first time ERPNext opens, it runs its own setup wizard
(company, currency, year).

## One-command sequential install & shared AI provider sync

To check swap (preventing OOM on an 8 GB VPS), install apps strictly one at a time, inject Assimilis's shared
OpenAI-compatible provider (`http://127.0.0.1:8790/api/public/assimilis/v1` + server-local Bearer key) into all 6 AI
apps (`openseo`, `open-notebook`, `omniroute`, `nod`, `parallax`, `open-generative-ai`), install owner-gated nginx
sites, open UFW ports, and verify loopback health:

```bash
# Preview the exact plan without changing the system
bash /opt/assimilis/webui/deployment/assimilis-real-apps/install-all.sh --dry-run

# Install the 3 instant lightweight Python apps (~35 MB on demand, 0 MB idle)
sudo bash /opt/assimilis/webui/deployment/assimilis-real-apps/install-all.sh --tier light

# Or install everything sequentially (auto-creating a 4 GB swapfile if swap < 4 GB)
sudo bash /opt/assimilis/webui/deployment/assimilis-real-apps/install-all.sh --ensure-swap

# Re-sync Assimilis's shared model provider key into all installed AI apps anytime
sudo bash /opt/assimilis/webui/deployment/assimilis-real-apps/sync-provider-env.sh
```

## Backend Control Bridge & Vault Sync

Assimilis's backend (`webui/api/real_app_bridge.py`) controls every live app over loopback (auto-authenticating via
root-only secrets when available) and falls back cleanly to Assimilis's built-in `world_*.py` store when offline:

* `GET /api/world/bridge/status` — live loopback health, shared provider status, and auth readiness for all apps
* `POST /api/world/bridge/control` — `{"app": "...", "action": "...", "params": {...}, "sync_vault": true}`
* `POST /api/world/bridge/sync` — sync snapshots from one or all apps into `<ASSIMILIS_NOTES_VAULT>/Apps/<App>/`
* `POST /api/world/bridge/provider-sync` — ensure and sync Assimilis's shared provider URL & key into AI app `.env` files

## Different host or ports

The navbar and canvas objects work out the addresses from the host they are served on (`REAL_APP_PORTS` in
`webui/api/routes.py`). To override any app, set `ASSIMILIS_<APP>_FULL_URL` (for example `ASSIMILIS_SUPERSET_FULL_URL`,
`ASSIMILIS_FRAPPE_FULL_URL`, `ASSIMILIS_CHATWOOT_FULL_URL`, `ASSIMILIS_OPENCODE_FULL_URL`, `ASSIMILIS_APPFLOWY_FULL_URL`,
`ASSIMILIS_OPENSEO_FULL_URL`, `ASSIMILIS_OPEN_NOTEBOOK_FULL_URL`, `ASSIMILIS_OMNIROUTE_FULL_URL`,
`ASSIMILIS_NOD_FULL_URL`, `ASSIMILIS_PARALLAX_FULL_URL`, `ASSIMILIS_OPEN_GENERATIVE_AI_FULL_URL`,
`ASSIMILIS_CALCOM_FULL_URL`, `ASSIMILIS_VOICESTUDIO_FULL_URL`, `ASSIMILIS_BLENDER_MCP_FULL_URL`,
`ASSIMILIS_ASTRYX_FULL_URL`, `ASSIMILIS_BOOK_TO_SKILL_FULL_URL`).
