# Plan: every object shows its original app's GUI, with Assimilis's backend where it fits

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
* the gap endpoints behind the "We couldn't find this content" toast: inline comments, workspace profile, server
  info, error messages;
* AI through Assimilis;
* pages copied into the vault;
* one sign-in through the owner gate;
* run `install.sh` on the server (its steps were tested here by hand, not yet as one script).

Steps:

1. Copy both into `components/` (done 2026-11-21). Build the backend natively (done).
2. Build GoTrue natively; set up Postgres, Redis and MinIO without Docker; run AppFlowy-Cloud; build AppFlowy-Web;
   sign in and open a page in the real GUI (tested in the build session before it is called working).
3. Fill the gap endpoints from Assimilis, starting with the ones the GUI needs to start (server info, auth providers).
4. AI through Assimilis.
5. Pages to the vault; owner gate sign-in.
6. `webui/deployment/assimilis-real-apps/appflowy/install.sh`, nginx, socket activation; the AppFlowy object and a
   navbar entry open it.

## The other 13, after AppFlowy works

Cal.com, Open SEO, Open Notebook, OmniRoute, Cap, OpenWhispr, VoiceStudio, Nod, Astryx, Parallax, Blender MCP,
Open Generative AI, book-to-skill. For each: does it have its own GUI (web or desktop), what backend it needs, and
what Assimilis can take over. Desktop-only apps (OpenWhispr, Cap) open their real app on the owner's PC.

## Every model in every agent

* **Assimilis as a provider everywhere.** Each agent's own model picker gets an "Assimilis" group with every model
  Assimilis can run, subscriptions included. Picking one sends the work through Assimilis (the Hermes gateway). A
  model of another type still runs: a text model picked in a picture studio answers in text.
  * OpenCode: a custom provider in its config (OpenAI-compatible, through the Hermes gateway).
  * Open Higgsfield: its picker (built from `components/open-higgsfield` at install) gets groups by type, with the
    other agents' models selectable, not greyed.
  * Open Design and the rest: the same, each where its own picker reads models.
* **Done 2026-11-21:** while OpenCode runs, Assimilis gives it its provider keys, so OpenCode lists those providers.

## Memory

The server has 8 GB. AppFlowy's stack is about 1.5–2 GB while in use; it starts on first use and stops when idle.
