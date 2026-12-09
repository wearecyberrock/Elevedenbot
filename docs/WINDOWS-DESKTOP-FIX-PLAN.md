# Assimilis Windows Desktop Fix Plan (`v0.2.303` → `v0.2.304+`, Cloud Session Handoff)

> **Target Repo:** `wearecyberrock/Elevedenbot` (`main`, after commit `4cfad9e`)
> **Tracking Issue:** [wearecyberrock/Elevedenbot#139](https://github.com/wearecyberrock/Elevedenbot/issues/139)
> **Scope:** Fix every critical Windows Desktop boot, auth/password, bundled-agent, UI, and scheduler failure observed live on Windows 11 x64 (`Assimilis v0.2.303`), obeying all rules in `AGENTS.md` (100% local-first, all agents built & bundled in Desktop + VPS, no VPS required).

---

## Executive Summary of Verified Live Failures (Windows 11 x64)

Captured directly from a real Windows install (`%LOCALAPPDATA%\Programs\assimilis-desktop`, `%APPDATA%\Assimilis\assimilis`):

1. **P0 — 8+ Minute Electron Main-Thread Freeze on Boot (`localServer: did not start`):** `desktop/main.js` calls `prepareHermes()` synchronously on the Electron main thread before spawning `server.py`, executing 11 sequential `spawnSync(..., { timeout: 60000 })` Python processes. Because `install-stamp.json` is missing and `config.yaml` has no `plugins.enabled`, 8 calls trigger `pm.client.sync_venv()` which hangs >60s and crashes with `OSError: [Errno 22] Invalid argument` (`update_receipts/pm_*sync*.json`). Six consecutive launches printed `waitress INFO Serving...` and **never reached `server.py`**. Even after manually writing `plugins.enabled`, boot still freezes the main thread for **~75–90 seconds**.
2. **P0 — Missing `app.requestSingleInstanceLock()`:** Clicking the desktop icon while Electron appears blank/frozen stacks **4+ duplicate `Assimilis.exe` + `deployment_app.py` + `plugins enable` trees** fighting over CPU and SQLite/install locks.
3. **P0 — Missing `install-stamp.json` in Packaged Runtime:** `desktop/scripts/build-runtime.sh` copies `hermes-agent/` into `runtime/hermes/` without writing `install-stamp.json`, so `_is_sealed()` returns `False`, printing `⚠ install out of sync (ffmpeg, node, npm, pnpm, ripgrep...) — this unknown-managed install must rebuild the artifact to fix` on every CLI call and attempting broken `pm` dependency-sync on Windows.
4. **P1 — Windows Build Silently Ships Without `opencode` and `t3code` (violates `AGENTS.md` Rules 2 & 5):** In `desktop/scripts/build-runtime.sh`, `build-opencode.sh` and `build-t3code.sh` silently swallow failures (`|| echo "note: ... not built"`), shipping a Windows installer with only `opendesign` and `openmausbot` in `runtime/components/`. Delegation Hub shows `OpenCode not installed`, `Claude Code not installed`, `Codex not installed`, `Antigravity sign in`, Command Office renders empty below the header (`8 agents · 0 active · 0 subagents`), the **Agents** node card renders blank, and `POST /api/world/canvas` returned **32× `HTTP 409`**.
5. **P1 — Password / Login / Gateway Friction:**
   - `server/api/desktop_gateway.py` (`forward()`, line 397) omits `X-Assimilis-Session` from forwarded headers (sent by `server/deployment/login.js` to `/assimilis-api/v1/me`).
   - `controlplane/storage.py:164` (`authenticate()`) matches username strictly case-sensitively (`SHAKIRCREATOR`), while `/assimilis-login` gives no hint of the local owner username.
   - `controlplane/api.py:104` rejects `POST /v1/login` with `403 forbidden` if the user opens `http://localhost:<port>` instead of `http://127.0.0.1:<port>` — even though `server.py` prints `Then open: http://localhost:<port>`.
   - `/world` immediately triggers unauthenticated `GET /assimilis-api/v1/me` and `GET /assimilis-api/v1/business/me` causing `401 Unauthorized` console errors (and `502 Bad Gateway` while `accountsProc` is still booting).
6. **P2 — Fresh-Install Cron Crashes, Stale Gateway Health & SQLite Contention:**
   - `hermes-agent/cron/scheduler.py:1603` crashes repeatedly with `RuntimeError: Cron job 'Assimilis: learn from corrections' / 'Assimilis: AI research scan' has no model configured` when `config.yaml` has no `model.default`.
   - `/api/health/agent` reports `"alive": null, "reason": "gateway_stale_running_state"` after unclean shutdowns.
   - `state.db` logs writer mutex contention (`held for 2.5s` by `hermes-gateway-heartbeat`) and `agent.deadline: 'control-pipe' timed out after 2.0s`.

---

## 4-Phase Cloud Implementation Plan

Work in small, verifiable slices on a feature branch off `main` (e.g. `fix/windows-desktop-boot-and-agents`), running unit tests + Windows CI (`workflow_dispatch` on `.github/workflows/desktop.yml`) to prove the Windows installer builds cleanly with every agent present.

---

### Phase 1 — Instant, Non-Blocking Electron Boot & Single-Instance Lock (`desktop/main.js`, `desktop/lib/localserver.js`)

**Goal:** Boot time on Windows drops from **8+ minutes (broken) / 90s (frozen)** to **<15–20 seconds**, with zero Electron main-thread freezing and zero duplicate instances.

1. **Add single-instance lock at the very top of `desktop/main.js`** (before `app.whenReady()`):
   - Call `if (!app.requestSingleInstanceLock()) { app.quit(); return; }`.
   - On `app.on('second-instance', () => { ... })`, focus/show `worldWin` (or show a "Starting Assimilis…" splash/status window if `hereState === 'starting'`) instead of spawning duplicate servers.
2. **Replace synchronous `prepareHermes()` with a single async, stamp-cached bootstrap:**
   - Remove the 10-iteration synchronous `spawnSync` loop (`plugins enable <plug>`).
   - Remove `slack-check` and `slack-connect` from the plugin enable list (neither has a `plugin.yaml`; they always fail with exit code 1 after ~6s each).
   - Store a lightweight stamp file (`<dataDir>/home/.prepared-version` containing `app.getVersion()`). If the version already matches and `config.yaml` already lists the bundled plugins, skip `prepareHermes` completely on subsequent boots (0ms!).
   - When preparation *does* run (first run or after an update):
     - Run it **asynchronously** (`spawn`, never `spawnSync`) so Electron's UI, splash/status feedback, and tray stay 100% responsive.
     - Run **one** Python script that syncs skills and directly ensures the bundled zero-dependency Assimilis plugins (`hud_display`, `assimilis_canvas`, `assimilis_evolution`, `hes_system`, `agent_delegation`, `texting-style`, `email-drafts`, `remote-cua`) are listed in `config.yaml` without invoking `pm.sync_venv`.
3. **Wait for `accountsProc` (`GET /__health` → `200`) before opening `worldWin`:**
   - Eliminates startup `502 Bad Gateway` race errors on `/assimilis-api/v1/me`.
4. **Show a real loading state instead of an invisible/blank window:**
   - When the user clicks the desktop shortcut or tray icon while `hereState === 'starting'`, show a lightweight local HTML boot/status view ("Starting Assimilis engine…") that auto-redirects to `hereOrigin + '/'` the instant `/api/health/agent` returns `200`, or displays clear actionable diagnostics if startup fails.

**Tests:** Add unit tests in `desktop/test/` verifying single-instance guard, stamp-cached async `prepareHermes`, and zero `spawnSync` calls on the startup path.

---

### Phase 2 — Sealed Runtime Packaging (`install-stamp.json`) & Windows Bundled Agents (`desktop/scripts/build-runtime.sh`, `.github/workflows/desktop.yml`)

**Goal:** Eliminate `⚠ install out of sync`, fix `pm` Windows `EINVAL`, and ensure Windows Desktop ships with all in-repo agents (`AGENTS.md` Rules 2 & 5).

1. **Seal the packaged `runtime/hermes` tree in `desktop/scripts/build-runtime.sh`:**
   - Write a valid `install-stamp.json` into `$OUT/hermes/install-stamp.json` (using `hermes-agent/scripts/write_install_stamp.py --update-mechanism external` or equivalent JSON with a valid `updateMechanism` accepted by `hermes_cli/steward.py:UPDATE_MECHANISMS`).
   - Verify in `build-runtime.sh` step 4 that `hermes_cli.venv_sync._is_sealed(Path("."))` returns `True` and `hermes_cli.venv_sync.check_runtime(Path("."))` does **not** emit `unknown-managed install must rebuild` or trigger `pm.sync_venv` on sealed packaged installs.
2. **Fix Windows `OSError: [Errno 22] Invalid argument` in `hermes-agent/pm/`:**
   - Locate where `dependency-sync` raises `EINVAL` on Windows (typically `os.replace`/symlink/path/timestamp handling in `pm/worker.py` or `pm/workspace.py`) and fix it with a regression test.
3. **Fix & enforce Windows builds of `opencode`, `t3code`, `opendesign`, `openmausbot` in `desktop/scripts/build-runtime.sh` & `.github/workflows/desktop.yml`:**
   - Audit why `deploy/vps/build-opencode.sh` and `deploy/vps/build-t3code.sh` failed on `windows-latest` (Git Bash pathing, `.exe` suffix, bun target flags, etc.) and fix them so `runtime/components/opencode/bin/opencode.exe` and `runtime/components/t3code/apps/server/dist/bin.mjs` are actually produced on Windows.
   - Remove silent failure swallowing (`|| echo "note: ... not built"`) on CI when `ASSIMILIS_SKIP_*` is not explicitly set — add a post-build manifest assertion in `build-runtime.sh` / `desktop.yml` that fails CI if any required agent bundle (`openmausbot`, `opendesign`, `opencode`, `t3code`) is missing.
4. **Fix Delegation Hub & Agents Panel Rendering (`server/static/assimilis-command*.js`, `server/static/assimilis-delegation.js`, `server/api/world*.py`):**
   - Investigate and fix why the **Agents** node card rendered completely blank and Command Office showed `8 agents · 0 active · 0 subagents` with an empty dark body below.
   - Investigate and eliminate the **32× `HTTP 409`** errors on `POST /api/world/canvas` (version/CAS conflict loop on canvas autosave).

---

### Phase 3 — Login, Password & Desktop Gateway Fixes (`server/api/desktop_gateway.py`, `controlplane/api.py`, `controlplane/storage.py`, `server/deployment/login.html`)

**Goal:** Smooth, bug-free local sign-in and password management with zero mystery `403` / `401` errors.

1. **Forward `X-Assimilis-Session` in `server/api/desktop_gateway.py` (`forward()`, line 397):**
   - Add `"X-Assimilis-Session"` to the forwarded request header tuple so creator/account session selection works identically to nginx.
2. **Accept both `http://127.0.0.1:<port>` and `http://localhost:<port>` for Desktop loopback origins (`controlplane/api.py` & `server/server.py`):**
   - In desktop local mode (`ASSIMILIS_DESKTOP=1`), allow both `127.0.0.1:<port>` and `localhost:<port>` as valid `Host` and `Origin` values (or print `http://127.0.0.1:<port>` consistently in `server.py` AND accept `localhost:<port>` on loopback) so opening the printed URL never causes `403 forbidden` on login/password forms.
3. **Improve owner sign-in UX without weakening auth (`server/deployment/login.html`, `login.js`, `controlplane/storage.py`):**
   - On desktop local mode, either pre-fill / hint the local owner username (`SHAKIRCREATOR`) on `/assimilis-login` (or normalize/match case-insensitively on lookup while preserving canonical username) so users never get stuck guessing why `shakircreator` or `Shakir` fails.
   - Stop `/world` from spamming unauthenticated `GET /assimilis-api/v1/me` / `/v1/business/me` `401` console errors when running on local desktop mode (handle unauthenticated state gracefully as `200 { authenticated: false }` or gate client fetches until signed in).
4. **Expand `desktop/scripts/smoke-accounts.py`** to test `/assimilis-login` through `desktop_gateway.py` (including `X-Assimilis-Session`, both `127.0.0.1` and `localhost`, and password change/login round-trip).

---

### Phase 4 — Fresh-Install Cron Guard, Gateway Health Recovery & SQLite Contention (`hermes-agent/`, `server/api/`)

**Goal:** Clean logs with zero crash loops on a fresh install before the user configures an AI model key.

1. **Graceful no-model skip in `hermes-agent/cron/scheduler.py` (`_load_cron_job_config`, line 1603):**
   - When `job.model`, `HERMES_MODEL`, and `config.yaml` `model.default` are all empty on a fresh install, skip the scheduled run cleanly with an informative `INFO`/`WARNING` log instead of raising an unhandled `RuntimeError` crash loop (`ws dispatch crash`) every cycle.
2. **Auto-reconcile stale gateway state (`gateway_stale_running_state`):**
   - On startup, if `gateway_state.json` says `running` but the recorded PID in `gateway.pid` is dead, immediately reconcile state to `stopped` (or restart cleanly) so `/api/health/agent` reports accurate health instead of `"alive": null`.
3. **Reduce `state.db` SQLite lock contention on Windows:**
   - Ensure WAL mode + sensible `busy_timeout` on all `state.db` connections and keep `hermes-gateway-heartbeat` writes brief so `asyncio` workers don't hit 2.5s writer mutex timeouts or 2.0s `control-pipe` deadline timeouts.

---

## Verification Checklist (Before Cutting Next Windows Release)

1. Run existing & new test suites:
   - `cd desktop && node --test test/*.test.js`
   - `python desktop/scripts/smoke-accounts.py desktop/runtime`
   - Server & controlplane pytest suites (`pytest` in `server/` and `controlplane/`).
2. Trigger `.github/workflows/desktop.yml` (`workflow_dispatch`) on the fix branch and verify the **`windows-latest`** job passes with:
   - `runtime/hermes/install-stamp.json` present and `_is_sealed() == True`
   - `runtime/components/{openmausbot,opendesign,opencode,t3code}` all present
   - `smoke-accounts.py` passing on Windows.
3. Verify on a real Windows install (or fresh VM/sandbox) that:
   - Fresh boot reaches `localServer: running` in **<20 seconds** (zero 8-minute freeze, zero duplicate instances on double-click).
   - Sign-in & password forms work on both `127.0.0.1` and `localhost`.
   - `/world` loads with **0 console errors**, **0 `HTTP 409`** canvas loops, populated **Agents** panel, and bundled agents detected.
   - `errors.log` has **0 cron crash tracebacks** when no model is configured yet.
