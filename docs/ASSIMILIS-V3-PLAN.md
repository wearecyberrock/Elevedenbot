# Assimilis V3 Plan

**Status:** Planned (2026-12-01) — ready for upcoming implementation.  
**Owner decision (Shakir):** Strip all remaining non-agent bloat out to external MCPs/plugins, and bring **every real Assimilis agent's full source code** into this repo so Desktop and VPS are equally complete, standalone, and independent.

---

## Core Architecture (The V3 Boundary)

Assimilis is a **pure Agent OS + Holographic Canvas**. Nothing else lives inside this repo.

### 1. Inside Assimilis Code (built & bundled into BOTH Desktop and VPS)
Every real agent + the OS core + canvas objects live in code here (no build outputs like `node_modules/`, `dist/`, `.next/`, or installer archives committed to git; CI and deploy scripts build them from source into both `deploy/vps/deploy.sh` and `desktop/scripts/build-runtime.sh`):

| Component | Role | Current state | V3 target |
|---|---|---|---|
| **OS Core & Canvas** | Holographic command deck, 3D Core, Canvas objects, Unified Memory (facts + Obsidian vault), Key Vault, Accounts/Login, HES, Wha Gwan | In repo (`server/`, `controlplane/`, `organelle/`, `assimilis-memory/`, `assimilis-vault/`) | Keep lean, fix Desktop local-first & UI bugs |
| **Hermes** | Core orchestrator engine, tools, skills, plugins, Hermes WebUI | In repo (`hermes-agent/`, `server/hermes-plugins/`); WebUI frontend missing from Desktop bundle | Bundle Hermes WebUI frontend in Desktop too |
| **Bot HQ** | Multi-agent specialist squad | In repo (`components/all-agents-in-one/`, `server/api/world_bothq.py`); works on Desktop & VPS | Keep bundled in both |
| **Bot Kit** | Bot Mode, Email Drafts, Remote CUA, Slack | In repo (`components/botkit/`, `server/hermes-plugins/`); GUI build missing from Desktop bundle | Bundle Bot Kit GUI in Desktop too |
| **OpenMausBot** | Multi-bot personal & team workspace | In repo (`components/openmausbot/`); built on VPS only | Build & bundle into Desktop (run via Electron's Node) |
| **Companion / Roamies** | Floating desktop character, voice, screen/mouse/keyboard hands | In repo (`roamies/`, `desktop/`) | Keep bundled, fix tray/settings UX |
| **OpenCode** | Coding, debugging & refactoring agent | External CLI proxy only (`server/api/opencode_proxy.py`) | Import `wearecyberrock/opencode` into `components/opencode/`, build into Desktop & VPS |
| **Open Design** | Collaborative AI UI/UX design agent | External daemon proxy only (`server/api/opendesign_proxy.py`) | Import `wearecyberrock/open-design` into `components/open-design/`, build into Desktop & VPS |
| **T3 Code** | Multi-CLI coding control plane | External CLI proxy only (`server/api/t3code_proxy.py`) | Import `wearecyberrock/t3code` into `components/t3code/`, build into Desktop & VPS *(note: proprietary `claude` and `codex` CLIs stay optional external sign-ins for users on Claude/ChatGPT plans)* |

### 2. External Only (MCP / Plugins / External Objects — NEVER copied into Assimilis)
Standalone products, creative studios, and business apps live in their own repositories and connect to Assimilis from outside via MCP, plugins, or External Objects:

- **Already external:** Chappa, Quantgent, Vigil AI SOC, ERPNext, Chatwoot, OpenProject, Superset, Cal.com, AppFlowy.
- **To externalize in V3:**
  - **Carmic** (`components/carmic/` → move to its own standalone repo, connect via MCP / External Object).
  - **Open Higgsfield** (`components/open-higgsfield/` → move to its own standalone repo, connect via MCP / External Object).

### 3. Desktop = VPS Independence Guarantee
- Shutting down the VPS must **never** stop Assimilis Desktop or any of its 8 bundled agents.
- Desktop always defaults to running its own bundled local server on `127.0.0.1` (`brain: 'here'`), with its own local memory, vault, key vault, and accounts DB in `<userData>/assimilis`.
- Connecting to a VPS is strictly optional (e.g. for `To VPS` / `from VPS` messaging or remote server access), never forced by a leftover V1 config.

---

## Implementation Plan (Ordered Slices)

### Slice 1 — Desktop Local-First & UI Bug Fixes
*Fixes the bugs diagnosed on Desktop build `0.2.257` (2026-12-01).*

- [x] **Fix Desktop Settings layout (`desktop/app/setup.html`):** override `quick.css`'s `form { display: flex; align-items: flex-end; }` with `form { display: block; }` so `#brainForm`, `#tokenForm`, and `#jarvisForm` stack cleanly vertically instead of overflowing sideways off-screen. Verified visually in headless Chromium.
- [x] **Fix clipped Tray Menu (`desktop/main.js`):** group the ~37 flat tray menu items into clean submenus (**Character & screen**, **Hands & safety**, **Voice & hearing**, **Focus & help**, **VPS & devices**, **Diagnostics**) so `Open Assimilis World`, `Assimilis here: running/off`, `Settings (brain, voice, shortcuts)…`, `Updates`, and `Quit` always fit comfortably on standard laptop/1080p screens (14 top-level items).
- [x] **True local-first default (`desktop/main.js`, `desktop/app/setup.html`):**
  - Default V3 Desktop to `brain: 'here'` even if a legacy V1 `settings.origin` is present in `settings.json` (only use `'server'` when explicitly chosen).
  - Put **Brain (Assimilis on this computer)** at the top of `setup.html`, and move the optional VPS address + link token below it.
- [x] **Local desktop awareness for the agent (`server/api/streaming.py`, `server/api/antigravity_stream.py`):** read `ASSIMILIS_DESKTOP_LOCAL=1` + `ASSIMILIS_DESKTOP_VERSION` (set by `desktop/lib/localserver.js`) and inject accurate standalone desktop runtime context so the local agent knows it runs independently on this computer, not as a VPS web session.
- [x] **Fix hardcoded version pill (`server/api/routes.py`, `server/static/notes.html`, `server/static/assimilis-notes.js`):** replace the hardcoded `● v0.14.0-alpha` badge with live `window.__ASSIMILIS_RUNTIME__` (`● V3 · Desktop <ver>` on Desktop, `● V3 · <ver>` on Server).
- [x] **Verify:** 113/113 desktop unit tests pass (`desktop/test/v3-desktop.test.js` added), 40/40 server surface-context/prefix-cache pytest tests pass, `setup.html` visually verified in real headless Chromium.

### Slice 2 — Bundle All Existing In-Repo Agents into Desktop
*Brings `desktop/scripts/build-runtime.sh` to full parity with `deploy/vps/deploy.sh` for agents already in this repo.*

- [x] **OpenMausBot:** build `components/openmausbot` (`dist/` + `dist-server/`) in `desktop/scripts/build-runtime.sh`, copy self-contained bundle + licences into `$OUT/components/openmausbot/`, pass `ASSIMILIS_MAUSBOT_DIR` + `ASSIMILIS_NODE_BIN` + `ASSIMILIS_NODE_IS_ELECTRON=1` from `desktop/lib/localserver.js`, and launch via Electron's own Node (`ELECTRON_RUN_AS_NODE=1`) with Windows-safe subprocess flags in `server/api/openmausbot_proxy.py`.
- [x] **Bot Kit GUI:** run `components/botkit/build.sh` in `desktop/scripts/build-runtime.sh` before copying `server/` so `server/static/botkit-real` ships inside Desktop just like on VPS.
- [x] **Hermes WebUI frontend:** run `deploy/vps/build-hermes-web.sh` in `desktop/scripts/build-runtime.sh` before copying `hermes-agent/` and make `server/api/hermes_webui_proxy.py` Windows-safe (`CREATE_NO_WINDOW`).
- [ ] **Verify on Windows & Mac CI installers:** GitHub Actions `desktop.yml` run verifying all 3 bundles build cleanly across Windows, macOS arm64, and macOS Intel runners.

### Slice 3 — Bring OpenCode, Open Design & T3 Code into Code (`components/`)
*Implements the V3 rule: all 8 real agents live in code, login removed, built into BOTH Desktop and VPS.*

- [x] **OpenCode (`components/opencode/`):**
  - Pinned shallow git submodule (`wearecyberrock/opencode`, `dev`, commit `77b26fdebd1a`, MIT `LICENSE` untouched) recorded in `docs/SOURCES.md`.
  - Added `deploy/vps/build-opencode.sh`, wired into `deploy/vps/deploy.sh`, `desktop/scripts/build-runtime.sh`, and `.github/workflows/desktop.yml` (`submodules: true` + Bun 1.4.4).
  - Updated `server/api/opencode_proxy.py` + `desktop/lib/localserver.js` to prefer bundled `components/opencode/bin/opencode[.exe]` and use Windows-safe subprocess flags.
- [x] **Open Design (`components/opendesign/`):**
  - Pinned shallow git submodule (`wearecyberrock/open-design`, `main`, commit `59e4f2ae85de`, Apache-2.0 `LICENSE` untouched) recorded in `docs/SOURCES.md`.
  - Added `deploy/vps/build-opendesign.sh`, wired into `deploy/vps/deploy.sh` and `desktop/scripts/build-runtime.sh`.
  - Updated `server/api/opendesign_proxy.py` + `desktop/lib/localserver.js` to launch bundled `apps/daemon/dist/cli.js` via Electron's bundled Node (`ELECTRON_RUN_AS_NODE=1`) with Windows-safe subprocess flags.
- [x] **T3 Code (`components/t3code/`):**
  - Pinned shallow git submodule (`wearecyberrock/t3code`, `main`, commit `23057ddd0d6e`, MIT `LICENSE` untouched) recorded in `docs/SOURCES.md`.
  - Added `deploy/vps/build-t3code.sh`, wired into `deploy/vps/deploy.sh` and `desktop/scripts/build-runtime.sh`.
  - Updated `server/api/t3code_proxy.py` + `desktop/lib/localserver.js` to run bundled `apps/server/dist/bin.mjs` via Electron's bundled Node (`ELECTRON_RUN_AS_NODE=1`) for both `serve` and `auth session issue` with Windows-safe subprocess flags.
- [ ] **Verify on Windows & Mac CI installers + VPS deploy:** confirm all 8 real agents build and complete end-to-end delegated runs on both Desktop CI installers and VPS.

### Slice 4 — Externalize Non-Agent Studios (`Carmic` & `Open Higgsfield`)
*Removes the last non-agent apps from `Elevedenbot` once safely moved to their own repos.*

- [ ] **Extract Carmic:** create/populate standalone `wearecyberrock/carmic` repo from `components/carmic/` (preserving full history/licences), add an Assimilis MCP / External Object connector, then remove `components/carmic/` and `deploy/vps/build-carmic.sh` (plus the Carmic build step in `desktop/scripts/build-runtime.sh`).
- [ ] **Extract Open Higgsfield:** create/populate standalone `wearecyberrock/open-higgsfield` repo from `components/open-higgsfield/` (preserving full history/licences), expose it as an Assimilis MCP / External Object connector, then remove `components/open-higgsfield/` and the Next.js build block in `desktop/scripts/build-runtime.sh` / `desktop.yml`.
- [ ] **Update Registry & Core (`server/api/agent_registry.py`):** move Carmic and Open Higgsfield cleanly into External Objects / MCP plugins (Pillar 4) so the Core stays focused on the 8 real Agents, core OS systems, and Canvas objects.
- [ ] **Verify:** Assimilis builds, boots, and passes tests with zero broken references; Carmic and Open Higgsfield connect cleanly when configured as External Objects / MCPs.

### Slice 5 — V3 Packaging, CI & Release Polish
- [ ] Update `.github/workflows/desktop.yml` to build Windows (`Assimilis-Setup.exe`), macOS Apple Silicon (`Assimilis-mac-arm64.dmg`), and macOS Intel (`Assimilis-mac-x64.dmg`) with all 8 agents bundled, and publish to `desktop-latest` + `wearecyberrock/assimilis-releases`.
- [ ] Benchmark installer size, first-boot time, and memory usage on Windows and macOS; run full Desktop e2e + headless Chromium verification across all 8 agents and canvas objects.
- [ ] Update `wearecyberrock/agentsar` website product card and release status for Assimilis V3.

---

## Companion Track — HES V2 Self-Maxing & Android App

See [`docs/HES-V2-PLAN.md`](HES-V2-PLAN.md) for the full HES upgrade plan:
- Real-life self-maxing tracks (Looks/Body, Personality/Social, Mind/Focus, Wealth), Living Journal + Self-Mirror pattern correlation, and multi-channel alerts (Android primary + WhatsApp & Gmail fallbacks).
- Fresh **React Native + Kotlin Android app** (`wearecyberrock/hes-mobile`) mining full Android telemetry for Assimilis (VPS & Desktop) and rendering dynamic, Assimilis-built HTML/CSS/JS over-app System popups in both soft and hard-intervene modes.

---

## Waiting on Shakir (Decisions Needed Before Slice 4)

1. **Standalone repo names:** confirm `wearecyberrock/carmic` and `wearecyberrock/open-higgsfield` before extracting them out of `components/`.
2. **Lightweight `world_studio.py`:** should the small built-in image/video canvas card (`server/api/world_studio.py`, FAL/MuAPI/ComfyUI) stay as a lightweight built-in canvas tool, or move out completely into the external Open Higgsfield repo/plugin too?
3. **Public release mirroring:** confirm whether to add `RELEASES_TOKEN` in `Elevedenbot` Actions secrets so CI also publishes to `wearecyberrock/assimilis-releases` for automatic self-updates without a VPS mirror.
