# Assimilis — Owner Opinion & Engineering Direction

> *"Folders beat agents." · "Software is packaged opinion." · "Sell the tool, not the agent."*
> Aligned with Agentsar (`wearecyberrock/agentsar/business/FOUNDATION.md`) and `AGENTS.md`.

## 1. Architecture & Delivery Taste
- **Source-Folder + Bot/MCP first on Desktop:** Run Assimilis directly from source (`start.bat` / `start.ps1` / `start.sh`) using a local `.venv` and a clean gitignored `data/` folder. Never wrap Desktop in a brittle 300 MB `.exe` archive when source + local browser (`http://127.0.0.1:8780/world`) + MCP (`server/mcp_server.py`) boots in seconds and stays 100% inspectable by any AI harness (Antigravity, Claude Code, Codex, OpenMausBot, Hermes).
- **One clean local data folder (`./data/`):** Everything private (`accounts/`, `home/`, `memory/`, `sessions/`, `logs/`, `config.yaml`) lives under `./data/` (configurable via `ASSIMILIS_DATA_DIR`), never buried in hidden OS AppData mazes and never committed to git.
- **Stable local port (`127.0.0.1:8780`):** Bookmarks, cookies, and MCP bridges depend on a predictable port — never randomize it on every launch.
- **Zero duplicate server trees:** If Assimilis is already healthy on the configured port, print the live URL instead of spawning overlapping servers.

## 2. Model Selection — Single Source of Truth
- **One unified model catalog (`GET /api/models/all`):** Grouped cleanly by type (`text`, `code`, `image`, `video`, `audio`, `embedding`) with explicit readiness status (`ready` vs `needs_setup` + clear reason — never silent empty lists).
- **Immediate persistence without restarts:**
  - Changing the **default chat model** writes atomically to `config.yaml` (`model.default` + `model.provider`), reloads in-process config immediately, and takes effect on `/api/chat/start`, `/api/session/new`, `/world`, and `cron`.
  - Changing a **per-agent model** (`POST /api/agents/models`) validates and persists to `<STATE_DIR>/agent_models.json` and is read directly by `agent_delegation.py`, `world_manager.py`, and agent runners.
  - Every UI picker shows explicit error banners on failure — never silently reverts or drops a click.
- **Bot/MCP parity:** External agents can inspect readiness and switch default/per-agent models directly via `assimilis_list_models`, `assimilis_get_model_status`, and `assimilis_set_model`.

## 3. Look, Feel & Reliability
- **Iron-Man / JARVIS Hologram + Graphite option:** Dark glass panels, glowing depth, 4 Core theme dots (default violet/magenta, cyan, amber, and flat Graphite). No eye, no mascot; respect `prefers-reduced-motion` and stop drawing when hidden.
- **Zero console noise & zero crash loops:**
  - Local single-user desktop mode never spams `401 Unauthorized` on `/world` or `403 forbidden` on `http://localhost:<port>`.
  - Canvas autosaves never enter `HTTP 409` retry loops.
  - Fresh installs with no model configured yet skip cron runs gracefully instead of crashing in a loop.
- **Never commit secrets or personal data:** API keys belong in `.env` or encrypted `data/accounts/accounts.sqlite`, never in git.

## 4. Native Extension & Integration Discipline (Zero Parallel UIs)
- **Always use the native Assimilis slot — never bolt on a separate floating widget:**
  - **Every 3D Hologram** goes into the native **`HOLO`** system (`AssimilisHoloModels` Three.js WebGL SDF specs + `HOLO` sidebar tab + `data/addons/<id>/spec.json`). Never build a separate floating hologram card or overlay button.
  - **Every Canvas Object** goes into `AssimilisWorld` (`OBJECTS` sidebar / `+ Add object`).
  - **Every Delegation / Kanban / ICM Workbench / Git CLI tool** lives inside full-screen `/delegation` Mission Control.
  - **Desktop App Feel with Live Editable Source:** Launch via standalone frameless app window (`Assimilis App.vbs` / `scripts/launch_desktop_app.ps1`) backed by the live source folder and `data/addons/` — zero browser tabs, zero frozen `.exe` rebuilds.
- **Zero-Rebuild Device Export:** Moving or exporting Assimilis to another machine must never force the user to recompile all 6 bundled agents (`botkit`, `openmausbot`, `hermes-web`, `opendesign`, `t3code`, `opencode`). Keep git clean of >100 MB binaries, and ship prebuilt agent outputs via portable export bundles and/or GitHub Release prebuilt packs that `build_components.py` recognizes and skips automatically.
