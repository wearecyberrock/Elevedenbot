# Assimilis v4.5: rules for every AI working here

**Current release: Assimilis v4.5** (owner, 2026-12-12) — Assimilis V3 refined on `main`. The separate V4 rebuild
(`wearecyberrock/assimilis-v4`) is not the product. Read the V2 notice below as history: the rules still apply.

Claude, Antigravity, Codex and any other agent: read this first. It replaces every rule from Assimilis V1.

## NOTICE TO EVERY AGENT (2026-11-23): V1 IS RETIRED

The owner, Shakir, decided: **Assimilis V2 is `main` and the only Assimilis on the server.** V1 is frozen on branch
`assimilis-v1`.

* **Stop all V1 work.** The V1 plans (`claude-do-this-updated-plan.md`, the DAOP2 plan, the "ONE ASSIMILIS RULE",
  copying business apps into Assimilis) are cancelled. Do not continue them, and do not bring V1 files back in bulk.
* **Your clone of the old `main` must be reset**, not merged (V2's history is new): `git fetch origin && git checkout
  main && git reset --hard origin/main`. Save any unfinished V1 work on a branch first.
* **The server switch** is in `docs/SWITCH-TO-V2.md`: one script (`deploy/vps/switch-to-v2.sh`), run once as root on the
  server. It backs everything up and rolls back by itself if V2 is unhealthy. Agents never SSH, SCP or tar to the server
  on their own; the owner runs it or tells the agent on the server to.
* **What to work on:** `docs/PLAN.md` (V2) and `docs/ASSIMILIS-V3-PLAN.md` (upcoming V3 architecture: all agents in code,
  all non-agent studios/apps external via MCP/plugins).
* **Where things are:** `docs/SOURCES.md` lists what came from V1 and from where.

## What Assimilis V2 is

A JARVIS-style holographic command centre for AI agents. One server program with a web UI:

* **Desktop (first — Source-Folder + Bot/MCP Workspace, owner order 2026-12-08):** runs directly from source files & folders via `start.bat` / `start.ps1` (Windows) or `./start.sh` (Mac/Linux), using a local `.venv`, gitignored `data/` folder, stable local URL (`http://127.0.0.1:8780/world`), and stdio MCP server (`server/mcp_server.py`) usable from Antigravity, Claude Code, Codex, or Hermes. Never depends on the VPS. The old Electron `.exe` wrapper in `desktop/` is frozen/deprecated for local desktop use.
* **VPS:** the same code, deployed via `deploy/vps/deploy.sh`, opened in a browser behind the one Assimilis login.

Desktop and VPS are **separate installs that share nothing**. If they need to talk, they message each other or
use a shared folder (e.g. Google Drive). Do not build sync between them.

## The rules

1. **Assimilis is an agent OS, not an app collection.** Business apps and standalone products (ERPNext, Chatwoot,
   OpenProject, Superset, Cal.com, AppFlowy, Chappa, Quantgent, Carmic, Open Higgsfield...) are **external** — connect
   them via MCP, plugins, or External Objects, never copy them into this repo. That was V1's mistake (2.4 GB and 116k
   files).
2. **All agents live in code (and run locally on both Desktop & VPS).** Do not commit build output (`node_modules/`, `dist/`,
   `.next/`, `.venv/`, `data/`), installer archives, or generated graphs — **but every real Assimilis agent's full source code belongs in
   this repo (`components/` / `hermes-agent/` / `roamies/`) and runs directly from this workspace (via `start.bat`/`start.ps1`/`start.sh` on Desktop and `deploy/vps/deploy.sh` on VPS)** so Desktop and VPS are equally complete and independent. Read `OPINION.md` for creative & engineering taste ("Folders beat agents").
3. **Copy from V1 on purpose, never in bulk.** V1 lives on branch `assimilis-v1`.
   `docs/SOURCES.md` lists what is taken from V1 and from where. Add to that list when you copy something.
4. **Minimum change to what we import.** Roamies (`wearecyberrock/clean-r-2`) and `jarvis_ai` come in whole;
   only names, icons and colours change to Assimilis. Keep their structure so upstream fixes can be pulled.
5. **Agents keep their full ability (Option 2 — Lean Core OS, owner decision 2026-12-12).** Core Assimilis keeps ONLY
   the lean core agents & centers: **Hermes** (+ WebUI/TUI), **Memory** (Obsidian vault / Graphify / Supermemory),
   **Coder** (runs local Claude Code, Codex, or Antigravity CLI in the job folder), **Bot HQ** (built-in UI in
   `server/static/`), **Companion/Roamies**, **HES / Wha Gwan**, and **ICM stage runs** (`icm_runner.py`), behind the
   one Assimilis login and running locally on both Desktop and VPS without requiring separate manual installs.
   * **OpenCode and T3 Code were removed (owner decision 2026-12-12).** Coding work goes to `coder`; `opencode` and
     `t3code` stay as aliases of `coder` so saved boards, delegations and canvas objects still run.
   * **Open Design was removed too (same decision) and stays removed.** Design work goes to Hermes (on the canvas, a
     "Designer" AI Brain); `opendesign` / `design` / `designer` are aliases of `hermes`, and saved Open Design cards load
     as a Designer brain. Hermes does the design work through the **external Assimilis Design MCP** (repo
     `Assimilis-Design`, server `mcp/server.mjs`, registered as `assimilis-design` in Hermes `mcp_servers`): tools such as
     `generate_design` and `export_png` / `export_pdf` / `export_pptx`. Its models come from Assimilis's own
     `/api/public/assimilis/v1`. Its previews show on the canvas through the "Assimilis Design" External Object (a gallery
     page served by its headless daemon). Never copy its code into Assimilis (rule 1).
   * **OpenMausBot (`components/openmausbot`), Bot Kit (`components/botkit`), and the vendored `components/all-agents-in-one`
     tree were removed (owner decision 2026-12-12, Option 2)** so `start.bat` / `start.ps1` boots cleanly in seconds with
     zero heavy Node builds blocking startup. Lightweight fallback aliases (`openmausbot` / `mausbot` / `botkit` → `hermes`,
     `/mausbot/*` & `/botkit/*` → `/world?depth=brain`, saved cards → AI Brain) keep old boards and canvases working cleanly.
   * Do not bring any of those removed bundled apps back.
6. **Hermes is the engine.** Every agent, panel and canvas action goes through the Hermes engine (from V1), including
   the Antigravity model hookup. One model list, grouped by type, used by every model picker.
7. **One memory.** Assimilis Memory (facts), the Obsidian vault, Graphify and Supermemory are one system. It lives in
   Assimilis's own data folder on whatever machine it runs on (never a server-only path).
8. **Same code everywhere — 100% local-first (no VPS required).** Everything must work locally on the owner's machine
   with or without a VPS (including all agents, memory, HES, PC/phone telemetry over LAN/Tailscale, live popups, and
   auto-evolution). No desktop-only or VPS-only forks of a feature. Differences (voice engine, GPU or not, models,
   optional VPS address) are settings, not code paths.
9. **Never commit secrets.** Keys go in the local `.env` / settings, never in git.
10. **Deploy through git only.** Never SSH, SCP or tar to the server. On the server, updates go through
    `deploy/vps/deploy.sh` (after the one-time `deploy/vps/switch-to-v2.sh`).
11. **Never edit or delete a `LICENSE` or `NOTICE` file** from imported code. Keep its licence next to it.
12. **Extend existing native Assimilis systems — never build parallel widgets or floating buttons (owner order 2026-12-11).**
    Before creating any new UI feature, hologram, object, or plugin, inspect the existing native registry and wire directly into it:
    * **3D Holograms (`kind: "hologram"`):** MUST register into the native **`HOLO`** system (`server/static/assimilis-holo-models.js` `BUILTINS` / `AssimilisHoloObjects.registerAddonHologram` / `data/addons/<id>/spec.json` SDF JSON spec) so they appear inside the left sidebar **`HOLO`** tab and render in the real Three.js WebGL `holo3d` viewer (with Spin, Explode, True Colour, Labels, `.PNG` export, and Save). **Never** create a standalone floating hologram popup or separate hologram button.
    * **Canvas Objects (`kind: "object"`):** MUST register into `AssimilisWorld` / `AssimilisHoloObjects` so they appear in the native `OBJECTS` sidebar and `+ Add object` menu.
    * **Delegation, Kanban, Model/Profile Routes, & Workbenches:** MUST live inside `/delegation` (`agent_registry.py`, `delegation_routes.py`, `delegation_board.py`, `icm_workbench.py`).
    * **External Apps / Studios:** MUST connect via MCP, Plugins, or External Objects (`world_external.py`), never copied into core.
13. **Zero-rebuild device export (owner order 2026-12-11).**
    Exporting or moving Assimilis to another device MUST NOT require rebuilding bundled frontends from scratch (`hermes-web`).
    * Built outputs stay out of git commits (GitHub 100 MB file limit + OS-specific binaries), **but** any export/installer/transfer flow MUST carry or auto-fetch prebuilt bundles (portable export archive with prebuilt outputs + build-stamp manifest, and/or GitHub Release `assimilis-prebuilt-<os>-<arch>.zip` auto-extracted before falling back to local compilation).
    * `scripts/build_components.py` must trust valid prebuilt outputs / manifest stamps across file copies and ZIP extractions rather than forcing unnecessary rebuilds when timestamps shift, and `scripts/bootstrap_local.py` runs any missing `hermes-web` build in the background so startup is never blocked.

## The look

* Iron-Man / JARVIS hologram: glass panels, glowing lines, depth. Dark background that feels like a hologram.
* The Assimilis Core keeps its colour choices (the colour dots). Default: magenta/purple.
* **No eye, no mascot.** The seven-armed tentacle logo stays as the app icon only
  (green `#3d8c6e` on navy `#171b26`).
* **Graphite** (owner's order, 2026-11-23) is a fourth colour choice on the Core: a quiet professional look (graphite
  greys, one blue accent, no glow) that switches the whole app. Carmic's screens wear it always. It is built from
  tokens in `server/static/brand/assimilis-graphite.css`. It is not the default: that is the owner's call.
* Animations respect `prefers-reduced-motion` and stop drawing when hidden.

## How to work

* Follow `docs/PLAN.md` in order. Small finished slices: build, test, commit, push (to a branch, then `main`).
* Each slice ends with: tests pass, it was opened in a real browser (or Electron), and the plan is ticked.
* If something needs the owner (accounts, passwords, paid services, a decision), write it in the plan under
  **Waiting on Shakir** and carry on with the rest.
* Report honestly: what was tested, what wasn't, what the owner must do.
