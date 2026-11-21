# Plan: every object shows its original app's GUI, with Assimilis's backend where it fits

> **Superseded approach (owner, 2026-11-21, ONE ASSIMILIS RULE in `AGENTS.md`):** apps are no longer run as their own
> programs. Every app's GUI code and backend code is copied into Assimilis itself, and Assimilis fills the gaps. What is
> here is kept only as reference and test beds for reading how each app behaves. Don't extend it, and don't ask the
> owner to install it. The plan to follow is `plans/pending/claude-do-this-updated-plan.md`, section 0.


Owner: Shakir. Written 2026-11-21 from his answers:

* "For all objects, if they have an already existing GUI, use it. That is law."
* "Use the original GUI, then we copy or augment the backend to fit with the GUI and work in Assimilis… Keep their
  backend, but fit Assimilis's backend where it can go, to make things more efficient."
* "AppFlowy first." "Data in Assimilis's own stores." "Add Assimilis as a provider, and do it for all other agents,
  Higgsfield and more… if I am in any agent I can see all models from all agents."
* Higgsfield's picker: "groups, and the others not greyed out: we can still select them to see what happens."

## The pattern (one app at a time)

1. **Copy the code in.** The app's own GUI and its own backend go into `components/<app>/`, unchanged, with a
   `SOURCE.json` and their licence files as they came. The owner decides the licence question (AGENTS.md); agents do
   not change licence files.
2. **The original GUI is what you see.** It is built once from that folder and served by Assimilis behind the owner
   gate. No recreation is shown in its place.
3. **Its own backend runs, natively (no Docker), started on first use and stopped when idle**, like OpenCode. It is
   built from the same folder.
4. **Assimilis's backend takes over where it fits, to save memory and join things up:**
   * sign-in: the Assimilis owner gate, instead of a second login;
   * AI and models: the app's AI calls go to Assimilis (Hermes), so every Assimilis model works inside the app;
   * files: Assimilis's stores where the app allows;
   * the app's newer endpoints that its public backend lacks: answered by Assimilis.
5. **Data reaches Assimilis's stores** so agents can use it: pages become notes in the vault (Obsidian sees them),
   tables become Business records, and facts go to Memory. The app's own database stays its source of truth; the
   copy into Assimilis is kept up to date by its API.
6. **Wiring**: the canvas object opens the real GUI, and agents wired to it use the app's API.

## AppFlowy (the pilot)

| Part | What it is | Plan |
|---|---|---|
| GUI | `components/appflowy-web` (React/Vite, AGPL-3.0, 2026-11-19) | Built with pnpm into static files, served at `/appflowy/` behind the owner gate |
| Backend | `components/appflowy-cloud` (Rust, AGPL-3.0, legacy code, last commit 2026-09-11) | `cargo build --release`, run natively on loopback, started on first use |
| Auth | GoTrue (Go, AppFlowy's fork of Supabase's) | Phase 1: run it natively. Phase 2: Assimilis mints the same JWTs for the owner, so there is no second login |
| Database | Postgres 16 with pgvector | The server's own PostgreSQL (shared with OpenProject/Chatwoot if installed) |
| Cache/realtime | Redis | The server's own Redis |
| Files | S3 (MinIO in AppFlowy's compose) | Phase 1: MinIO's single binary, native. Later: Assimilis's file store if the S3 calls can be answered |
| AI | `appflowy_ai` (closed source, not in the repo) | Assimilis answers AppFlowy's AI and chat endpoints with Hermes and the shared model list |
| Newer endpoints | MCP, meetings, presentations, integrations, PDF export, link preview, YouTube audio, server info | The GUI is two months newer than the public backend. Assimilis answers these, or the GUI is pinned to a matching commit if that is simpler |

The GUI calls 285 API paths. The public backend has scopes for workspace, file_storage, user, chat, search,
sharing, template-center, import, ai, access-request and realtime: the core. The newer endpoints listed above are the
gap.

Status, 2026-11-21: **working**, tested in the build session through the nginx site and owner gate:
* signed in through AppFlowy's own screen;
* the page tree loads and a page opens in AppFlowy's editor;
* a page was edited, and the edit was still there after a reload;
* realtime editing connects;
* the navbar tab and the expanded canvas object show it.

Measured at about 160 MB with PostgreSQL and Redis shared. MinIO is archived, so Assimilis keeps the files
(`assimilis_s3.py`). Gap answers so far: page permissions (`appflowy_gaps.py`) and the page tree's new path (an nginx
rewrite).

Still to do, in order:
* ~~the gap endpoints behind the "We couldn't find this content" toast: inline comments, workspace profile, server info, error messages~~ (done);
* ~~AI through Assimilis~~ (done 2026-11-21: `/api/ai/*` and `/api/chat/*` in `appflowy_gaps.py` route to Assimilis's `/api/public/assimilis/v1/chat/completions`, tested in `test_appflowy_gaps.py`);
* ~~pages copied into the vault~~ (done 2026-11-21: `webui/api/appflowy_vault_sync.py` + `POST /api/world/vault` `op: "sync_appflowy"` writes `<ASSIMILIS_NOTES_VAULT>/AppFlowy/<Workspace>/<Page>.md`, tested in `test_appflowy_gaps.py`);
* ~~one sign-in through the owner gate~~ (done 2026-11-21: `GET /api/assimilis/sso` via loopback GoTrue / HS256 JWT + auto-bootstrap in `install.sh`, tested in `test_appflowy_gaps.py`);
* run `install.sh` on the server (its steps were tested here by hand; the combined `install.sh` has not yet been run end to end on the VPS).

Steps:

1. Copy both into `components/` (done 2026-11-21). Build the backend natively (done).
2. Build GoTrue natively; set up Postgres, Redis and MinIO without Docker; run AppFlowy-Cloud; build AppFlowy-Web;
   sign in and open a page in the real GUI (tested in the build session before it is called working).
3. Fill the gap endpoints from Assimilis, starting with the ones the GUI needs to start (done).
4. AI through Assimilis (done).
5. Pages to the vault; owner gate sign-in (done).
6. `webui/deployment/assimilis-real-apps/appflowy/install.sh`, nginx, socket activation; the AppFlowy object and a
   navbar entry open it (ready to run on VPS).

## The other 13, after AppFlowy works

* **Done in repo & wired (2026-11-21, v0.50.22):**
  * **Full source in `components/<app>/` (with `SOURCE.json`, untouched licence files, no `node_modules`/`.next`):**
    `openseo`, `open-notebook`, `omniroute` (full Next.js GUI synced), `nod`, `parallax`, `open-generative-ai`,
    `calcom` (full `apps/web` + `packages/` synced), `voicestudio` (full repo imported), `blender-mcp`, `astryx`,
    `book-to-skill`, `cap`, and `openwhispr` (desktop metadata).
  * **11 server-hosted native bundles (no Docker, on-demand `systemd-socket-proxyd` idle stop, owner-gated nginx TLS
    sites `8448`–`8458` with `frame-ancestors 'self' https://elevedenbot.tech`):**
    `openseo` (`:8448`), `open-notebook` (`:8449`), `omniroute` (`:8450`), `nod` (`:8451`), `parallax` (`:8452`),
    `open-generative-ai` (`:8453`), `calcom` (`:8454`), `voicestudio` (`:8455`), `blender-mcp` (`:8456`),
    `astryx` (`:8457`), `book-to-skill` (`:8458`).
  * **Wiring:** All 11 registered in `REAL_APP_PORTS` / `REAL_APP_LOCAL` (`webui/api/routes.py`), `assimilis-plugins.json`,
    `assimilis-shell.js` (`openseo` and `booktoskill` navbar tabs prefer the real app with built-in fallback), and
    `assimilis-notes.js` (every canvas object opens its real GUI when running).
  * **2 desktop-only PC launchers:** `openwhispr` (`openwhispr://`) and `cap` (`cap://`) render an **Open \<App\> on
    this PC** button via `AssimilisWorld.openDesktopApp()` (using `window.assimilisDesktop.launchApp` in Assimilis
    Desktop or custom protocol URI in the browser).
  * **Tested honestly:**
    * Live HTTP + real headless Chromium verified here: `blender_viewport_server.py` (real `viewport.html` +
      `/api/addon.py`), `astryx_studio_server.py` (live packages/themes), `book_to_skill_server.py` (native studio),
      plus real-app iframe rendering and desktop-launcher buttons on canvas objects (`test_real_apps_13.py` and
      `tests/browser_real_apps_13_e2e.mjs`).
    * Syntax/unit checked here, awaiting `install.sh` on the VPS: `openseo`, `open-notebook`, `omniroute`, `nod`,
      `parallax`, `open-generative-ai`, `calcom`, and `voicestudio` (their full Node/Next.js/FastAPI/Postgres builds run
      natively on the server via `webui/deployment/assimilis-real-apps/<app>/install.sh`).

## Every model in every agent

* **Done 2026-11-21 (v0.50.20):**
  * **Unified loopback OpenAI-compatible Assimilis provider** (`webui/api/assimilis_provider.py`, mounted at
    `/api/public/assimilis/v1/models` and `/api/public/assimilis/v1/chat/completions` with a server-local `0600`
    Bearer key; plus `GET /api/models/gateway-probe` to verify live whether the Hermes gateway accepts per-request
    models rather than assuming it). Routes text/code/subscription/OAuth/ACP models (Antigravity, OpenAI Codex,
    etc.) per request, studio image/video models via `world_studio`, and OpenCode-only models via `opencode_proxy`.
  * **OpenCode:** `opencode_proxy.sync_assimilis_provider()` writes typed `@ai-sdk/openai-compatible` providers
    (`Assimilis · Text`, `Assimilis · Code`, `Assimilis · Image`, `Assimilis · Video`, `Assimilis · Audio and
    voice`, `Assimilis · Embedding`) into `/var/lib/assimilis-code/opencode.json` (`0600`) and patches live
    OpenCode (`PATCH /config` + `PUT /auth/assimilis-*`), exposing Antigravity, Codex and studio models inside
    OpenCode's own picker. `model_catalog` ignores echoed `assimilis-*` providers so there are no duplicates.
  * **Open Higgsfield:** `webui/api/open_higgsfield/platform.py` adds `GET /models` (shared catalog) and
    `POST /assimilis/run` (text/code/audio models answer in text via Assimilis). `patch-shared-models.py` (run by
    `install.sh` on the build copy; `components/open-higgsfield` stays untouched) updates the real Next.js picker
    to group all models by type with zero greyed-out rows and renders text answers in gallery tiles and the viewer.
    The World's built-in studio card and Bot HQ / AI Brain pickers also make every model selectable and run
    cross-agent picks through Assimilis.
  * **Open Design:** `assimilis-opendesign.service` exposes `OPENCODE_CONFIG_DIR=/var/lib/assimilis-code` and
    `ASSIMILIS_PROVIDER_BASE_URL=http://127.0.0.1:8790/api/public/assimilis/v1`.
  * **Tested:** `webui/tests/test_assimilis_provider.py`, `webui/tests/test_model_catalog.py`, and real headless
    Chromium E2E (`tests/browser_shared_models_e2e.mjs`). Note: `patch-shared-models.py` was tested on a copy of
    `components/open-higgsfield` for patch/idempotency; a full `next build` + live VPS OpenCode/Higgsfield/gateway
    smoke check still runs when the installers are executed on the server.

## Memory

The server has 8 GB. AppFlowy's stack is about 1.5–2 GB while in use; it starts on first use and stops when idle.
