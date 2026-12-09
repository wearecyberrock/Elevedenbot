# Assimilis Desktop Plan: Bot + Folder Architecture & Model Selection Fix (Cloud Session Handoff)

> **Target Repo:** `wearecyberrock/Elevedenbot` (`main`)
> **Tracking Issue:** [wearecyberrock/Elevedenbot#139](https://github.com/wearecyberrock/Elevedenbot/issues/139)
> **Agentsar Alignment:** Follows `wearecyberrock/agentsar/business/FOUNDATION.md` (**"Folders beat agents"**, **"Software is packaged opinion"**, **"Sell the tool, not the agent"**) and the proven local-folder pattern used by `wearecyberrock/carmic-v2` and `wearecyberrock/jahtaria-visa-suite`.

---

## Owner Direction (2026-12-08)

1. **Desktop becomes a Bot + Source-Folder Workspace — NOT a Windows `.exe`:**
   - Stop fighting the fragile 317 MB Electron installer (`Assimilis-Setup.exe`, `app.asar`, `build-runtime.sh`, 60-minute CI builds, 8-minute `prepareHermes` freezes, missing `install-stamp.json`, `pm` Windows `EINVAL`).
   - Run Assimilis Desktop **directly from source files & folders** (just like `carmic-v2` and `jahtaria-visa-suite`):
     - One-command launcher (`start.bat` / `start.ps1` on Windows, `start.sh` on Mac/Linux) using a local `.venv` + local Node.
     - Exposes Assimilis **as a Bot + MCP Server** (`server/mcp_server.py` + CLI + clean folder workspace) so any AI harness (Antigravity, Claude Code, Codex, OpenMausBot, Hermes) can read its folders, call its tools, and edit its source code directly in seconds.
     - Local Web UI opens cleanly in the normal browser (`http://127.0.0.1:<port>/world`) — no Electron wrapper required for Desktop.
     - Keep `desktop/` Electron code frozen/deprecated (do not break VPS `deploy/vps/deploy.sh`), and update `AGENTS.md` to document this **Source-Folder + Bot/MCP Desktop** rule clearly.
2. **P0 Bug Fix — The Model Selection System Was Not Working:**
   - Fix the entire model selection pipeline end-to-end so choosing a model (default chat model, per-agent model, Delegation Hub manager model, shared models, OAuth/Antigravity/API providers) **actually lists available models cleanly, persists reliably, and routes live requests to the selected model**.

---

## Verified Failures to Fix (From Live Windows 11 Audit)

1. **[P0] Model Selection System Broken End-to-End:**
   - Selecting/changing models in the UI did not work properly; `config.yaml` stayed without `model.default`, `/api/health/agent` reported `api_key_configured: false`, Antigravity stayed stuck on `sign in`, and cron jobs crashed because no default model was resolved (`job.model=None, HERMES_MODEL='', config.yaml model.default missing or empty`).
   - Multiple disconnected model layers (`server/api/model_catalog.py`, `server/api/agent_models.py`, `server/api/model_routing.py`, `server/api/model_router.py`, `server/api/providers.py`, `server/api/oauth.py`, `server/api/oauth_pool.py`, `server/api/antigravity_stream.py`, `server/static/assimilis-shared-models.js`, `server/static/assimilis-core.js`, `server/static/ui.js`, `server/static/assimilis-delegation.js`) need to converge on **one working source of truth**.
2. **[P0] Packaged `.exe` Boot Freeze & `pm` Windows `EINVAL`:**
   - Running from source + `.venv` bypasses the 8+ minute `desktop/main.js` `prepareHermes()` `spawnSync` freeze and duplicate-instance pileup, AND we still need to ensure `server/server.py` + `hermes-agent` boot in **<15 seconds** from source on Windows without triggering `pm.sync_venv` `OSError: [Errno 22] Invalid argument` or `⚠ install out of sync`.
3. **[P1] Missing Agents & Blank UI Panels on Windows:**
   - Delegation Hub showed `OpenCode not installed`, `Claude Code not installed`, `Codex not installed`, `Antigravity sign in`.
   - Command Office showed `8 agents · 0 active · 0 subagents` with an empty dark area below, and the **Agents** node panel rendered blank.
   - `server.log` recorded **32× `HTTP 409`** errors on `POST /api/world/canvas`.
4. **[P1] Login / Password & Gateway Issues:**
   - `server/api/desktop_gateway.py` (`forward()`, line 397) omits `X-Assimilis-Session`.
   - `controlplane/api.py:104` rejects `http://localhost:<port>` with `403 forbidden` even though `server.py` prints `Then open: http://localhost:<port>`.
   - `controlplane/storage.py:164` checks owner username (`SHAKIRCREATOR`) case-sensitively with no hint on `/assimilis-login`.
   - `/world` fires unauthenticated `GET /assimilis-api/v1/me` and `GET /assimilis-api/v1/business/me` causing `401 Unauthorized` console spam on local desktop.
5. **[P2] Fresh-Install Cron Crashes, Stale Gateway Health & SQLite Lock Contention:**
   - `hermes-agent/cron/scheduler.py:1603` crashes repeatedly (`ws dispatch crash`) when no default model is configured.
   - `/api/health/agent` reports `"alive": null, "reason": "gateway_stale_running_state"` after unclean exits.
   - `state.db` logs SQLite write mutex timeouts (`held for 2.5s` by `hermes-gateway-heartbeat`) and `agent.deadline: 'control-pipe' timed out after 2.0s`.

---

## 4-Phase Cloud Implementation Plan

Work on a clean branch off `main` (e.g. `feat/assimilis-bot-folder-and-model-fix`) in small tested slices. Follow Agentsar house rules (`wearecyberrock/agentsar/business/FOUNDATION.md`): **never commit secrets or client/personal data**; keep all runtime state in gitignored local folders (`data/`, `.env`, `.venv/`).

---

### Phase 1 — Source-Folder + Bot / MCP Desktop Launcher (Carmic & Agentsar Pattern)

**Goal:** Anyone (or any AI bot) clones `Elevedenbot`, runs `start.bat` / `start.ps1` (Windows) or `start.sh` (Mac/Linux), and Assimilis boots cleanly from source in **<15 seconds** — with a clean MCP/Bot interface and structured Agentsar folders.

1. **Standardize the local folder layout (gitignored user data, tracked opinion/rules/skills):**
   - `AGENTS.md` — update Desktop section: Desktop runs from source files & folders + MCP/Bot interface (Electron `.exe` is deprecated for local desktop development/use; VPS `deploy/vps/deploy.sh` unchanged).
   - `OPINION.md` / `skills/` / `packs/` / `docs/` — readable markdown context any AI harness (Antigravity, Claude Code, Codex, OpenMausBot, Hermes) can follow directly ("Folders beat agents").
   - `data/` (gitignored) — single clean local data directory holding `accounts/`, `home/`, `memory/`, `sessions/`, `logs/`, `config.yaml` (no buried `%APPDATA%\Assimilis\assimilis\home\...` maze).
   - `.env.example` — clear local env template (port, host, `ASSIMILIS_DATA_DIR=./data`, optional provider keys, `HERMES_DISABLE_LAZY_INSTALLS=1`).
2. **Create rock-solid Windows & cross-platform source launchers (`start.bat`, `start.ps1`, `start.sh`):**
   - Auto-create/reuse local `.venv` (via `uv` or Python 3.12+/3.14) and install `server/requirements.txt` + `hermes-agent` deps cleanly once (hash-stamped so subsequent launches skip pip/uv in 0ms!).
   - Set `HERMES_DISABLE_LAZY_INSTALLS=1` / sealed-venv flag so Hermes **never** triggers `pm.sync_venv` `OSError: [Errno 22]` on Windows.
   - Sync bundled zero-dependency plugins (`hud_display`, `assimilis_canvas`, `assimilis_evolution`, `hes_system`, `agent_delegation`, `texting-style`, `email-drafts`, `remote-cua`) in **one fast pass** (removing nonexistent `slack-check`/`slack-connect`).
   - Start `controlplane/deployment_app.py` (waiting for `/__health` → `200`) + `server/server.py` on a **stable configurable port** (default `127.0.0.1:8780`, not a random port that breaks bookmarks/cookies every boot!).
   - Support `--mcp` / stdio MCP mode (`server/mcp_server.py`) + document exact MCP config snippets for **Antigravity, Claude Code, Codex, and OpenMausBot** in `README.md` so Assimilis works directly as a bot/tool inside any harness.
3. **Single-instance / clean-shutdown guard in launcher:**
   - If the configured port is already healthy, print the live URL instead of spawning duplicate overlapping server trees.

---

### Phase 2 — Fix the Model Selection System End-to-End (P0)

**Goal:** One reliable model catalog, one clean persistence path, working provider/OAuth/Antigravity detection, and verified model switching in both the UI and Bot/MCP layer.

1. **Audit & unify the backend model selection APIs:**
   - Inspect and fix `server/api/model_catalog.py` (`GET /api/models/all`), `server/api/providers.py`, `server/api/oauth.py`, `server/api/oauth_pool.py`, `server/api/antigravity_stream.py`, `server/api/agent_models.py` (`GET/POST /api/agents/models`), `server/api/model_routing.py`, `server/api/model_router.py`, and `server/api/config.py`.
   - Ensure `GET /api/models/all` ALWAYS returns a structured, non-empty, grouped catalog (`text`, `code`, `image`, `video`, `audio`, `embedding`) showing:
     - Which providers are currently **ready** (API key in `.env`/vault, active OAuth token, Antigravity connection, or local Ollama/LM Studio) vs **needs setup** (with clear reason, never silent empty lists).
   - Ensure selecting a **default model** (chat/Hermes) writes atomically to `config.yaml` (`model.default` + `model.provider`), reloads in-process config immediately (no restart required), and is immediately respected by `/api/chat/start`, `/api/session/new`, `world`, and `cron`.
   - Ensure selecting a **per-agent model** (`POST /api/agents/models`) validates & persists to `<STATE_DIR>/agent_models.json` AND is actually read by `agent_delegation.py`, `world_manager.py`, and every agent runner when dispatching tasks.
   - Fix **Antigravity / OAuth model hookup** (`antigravity_stream.py`, `oauth.py`, `oauth_pool.py`) so signed-in status, token refresh, and model listing/routing work reliably without sticking on `Antigravity sign in`.
2. **Audit & fix the frontend model pickers:**
   - Check every model picker in `server/static/` (`assimilis-core.js`, `assimilis-shared-models.js`, `ui.js`, `assimilis-delegation.js`, `assimilis-command.js`, `assimilis-command-office.js`, `onboarding.js`).
   - Verify clicking/selecting a model sends the exact expected payload (`provider`, `model`, optional `oauth_account`), shows an explicit error banner if the save fails (never silently reverting or doing nothing), and persists across full page refresh.
3. **Expose Model Selection in the Bot / MCP & CLI Layer:**
   - Add MCP tools / CLI commands (`assimilis_list_models`, `assimilis_set_model`, `assimilis_get_model_status`) so external AI bots (Antigravity/Claude/Codex) can inspect and switch Assimilis's active/per-agent models directly.
4. **Add comprehensive automated tests (`server/tests/test_model_selection.py`):**
   - Test `GET /api/models/all` grouping & provider readiness flags.
   - Test `POST` default model → persists to `config.yaml` → `get_effective_default_model()` returns exact new model without restart.
   - Test `POST /api/agents/models` → persists to `agent_models.json` → `model_for(agent)` returns exact selection → delegation dispatch uses it.
   - Test invalid/unconfigured provider returns clear `400`/`422` error instead of silent no-op.

---

### Phase 3 — Fix Blank Agents Panel, Delegation Hub, Canvas 409s & Auth/Gateway Friction

**Goal:** Clean, error-free local Web UI (`0` console errors, `0` canvas `409` loops, populated Agents & Delegation Hub, smooth local auth).

1. **Fix Agents node card & Delegation Hub rendering (`server/static/assimilis-command*.js`, `assimilis-delegation.js`, `server/api/agent_registry.py`, `server/api/live_map.py`):**
   - Diagnose why the **Agents** card rendered blank and **Command Office** showed `8 agents · 0 active · 0 subagents` with an empty dark area below; render all registered agents with clear status (installed/local/MCP/external) and one-click local detection for `opencode`, `claude`, `codex`, `antigravity`, `openmausbot`, `opendesign`, `t3code`.
   - Fix the **32× `HTTP 409`** conflict loop on `POST /api/world/canvas` (serialize/debounce canvas autosaves and reconcile stale revision tokens).
2. **Fix Desktop Gateway & Local Auth (`server/api/desktop_gateway.py`, `controlplane/api.py`, `controlplane/storage.py`, `server/deployment/login.html`):**
   - Forward `X-Assimilis-Session` in `desktop_gateway.py` (`forward()`, line 397).
   - Allow both `http://127.0.0.1:<port>` and `http://localhost:<port>` as valid loopback `Host`/`Origin` when `ASSIMILIS_DESKTOP=1` (fixing `403 forbidden` on login/password POSTs).
   - Hint/support case-insensitive lookup for the local owner username (`SHAKIRCREATOR`) on `/assimilis-login`.
   - Eliminate unauthenticated `401 Unauthorized` console spam on `/world` (`GET /assimilis-api/v1/me` and `/v1/business/me`) when running in local single-user desktop mode.

---

### Phase 4 — Fresh-Install Cron Guard, Gateway Recovery & SQLite Reliability

**Goal:** Zero background crash loops or lock timeouts on Windows/Linux.

1. **Fix `hermes-agent/cron/scheduler.py:1603` (`_load_cron_job_config`):**
   - When no model is configured yet (`job.model=None`, `HERMES_MODEL=''`, `config.yaml model.default` empty), skip the cron run cleanly with a single warning instead of throwing unhandled `RuntimeError` (`ws dispatch crash`) every cycle.
2. **Auto-reconcile stale gateway state (`gateway_stale_running_state`):**
   - If `gateway_state.json` says `running` but the PID in `gateway.pid` is dead, reconcile state cleanly on startup so `/api/health/agent` accurately reports live health.
3. **Fix `state.db` SQLite write-mutex timeouts on Windows:**
   - Ensure WAL mode + adequate `busy_timeout` across connections and keep `hermes-gateway-heartbeat` transactions brief so `asyncio` workers don't hit 2.5s lock timeouts or 2.0s `control-pipe` deadline timeouts.
4. **Fix Windows `OSError: [Errno 22] Invalid argument` in `hermes-agent/pm/`** so any CLI or plugin command on Windows works cleanly if invoked directly.

---

## Verification Checklist (For the Cloud Session)

1. Fresh checkout → run `start.ps1` / `start.sh` → boots to healthy `/api/health/agent` in **<15 seconds** on a stable port (`127.0.0.1:8780`), with **zero** `pm` `EINVAL` errors and **zero** duplicate processes.
2. Run `pytest` across `server/tests/` (including new `test_model_selection.py`) and `controlplane/tests/` — all passing.
3. Verify **Model Selection** live in headless Chrome / Playwright:
   - Open `/world`, open model picker, switch default model AND an agent model, reload page → both selections persist and route correctly.
   - Verify MCP tool call (`server/mcp_server.py`) lists models, sets a model, and queries Assimilis memory/tools cleanly.
4. Verify `/world` in Playwright Chrome has **0 console errors**, **0 `HTTP 409`** canvas loops, populated **Agents** panel + **Command Office**, and working sign-in on both `127.0.0.1` and `localhost`.
5. Confirm `errors.log` has **0 cron crash tracebacks** when no model is configured.
