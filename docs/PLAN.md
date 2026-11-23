# Assimilis V2 build plan

Work top to bottom. Each step is a finished slice: built, tested, opened in a real browser or Electron, committed,
pushed to `v2`, ticked here.

## Decisions (owner, 2026-11-22 / 23)

| Topic | Decision |
|---|---|
| What V2 is | A JARVIS / Iron-Man holographic command centre for agents |
| Main screen | The Assimilis Core, hologram style, with its colour choices. Eye and mascot removed |
| Core view | Agents, memory, skills as nodes, with a filter. Right-click an agent: pick its model (API or local) or open its dashboard. Keeps the live system stats |
| Panels | `jarvis_ai` media panels + Assimilis modular tabs: the AI shows images, video, web pages, charts in panels that move and change shape |
| Canvas | V1's canvas (pen, drawing, objects), improved into an infinite media space: any shape holds any medium, 2D and 3D; the AI can read it; the owner can draw on it. Agents no longer live inside it |
| Engine | V1's Hermes engine, Assimilis TUI, Antigravity model hookup, model routing |
| Memory | Assimilis Memory, Obsidian vault, Graphify, Supermemory, the system map: kept and improved |
| Login | V1's Assimilis login, one login for everything, agents' own logins removed |
| Desktop | Electron (reuse V1 `components/assimilis-desktop`), packaged for Mac. Never depends on the VPS |
| VPS | Same code. Separate install, shares nothing with desktop |
| Voice | Same code both places. VPS uses its current voice; switch to GPU voice later by a setting |
| Repo | Old repo. V2 is `main` (2026-11-23); V1 is branch `assimilis-v1` + tag `v1-final` |

## Stage 1: the command centre

### 1.0 Skeleton
- [x] `AGENTS.md`, `CLAUDE.md`, `README.md`, this plan, `docs/SOURCES.md`.
- [x] Layout: `server/` (engine), `controlplane/` (accounts, memory, HES/Wha Gwan backend), `organelle/` (HES, Wha Gwan),
      `hermes-agent/`, `assimilis-memory/` + `assimilis-vault/`, `roamies/`, `desktop/`, `deploy/vps/`, `runtime/`.
      V1 folder names kept where code looks them up by path.
- [x] One start command: `./start.sh`.

### 1.1 Engine
- [x] V1's Hermes engine (`webui/` → `server/`) without the business-app modules; Antigravity runner included.
- [x] Hermes Agent: V1's own build (`eden-agent` → `hermes-agent/`), including the Assimilis TUI (`hermes-agent/ui-tui`).
- [x] One model list (`/api/models`), and each agent's own model (`/api/agents/models`, right-click on the Core).
- [x] The one login: V1's accounts service; on the VPS the engine checks the owner itself (`ASSIMILIS_REQUIRE_LOGIN=1`).
- [ ] Bring V1's engine tests for the parts that were kept (left out for now; the backend's tests run: 603 pass, the
      same 5 fail as on V1).

### 1.2 The Core
- [x] The Core is the home screen (`/`). Arc reactor instead of the eye. Colour choices kept.
- [x] Agents ring, Skills ring, vault notes as memory nodes, file by file.
- [x] Core filter: Everything / Agents / Memory / Skills / System; a filtered Core names its nodes.
- [x] Right-click an agent: its model (API or local, searchable) or its dashboard. Click: its dashboard as a panel.
- [x] Live stats and the chat (V1's, unchanged).
- [ ] Hologram look across the whole HUD (only the panels and a scanline layer so far).

### 1.3 Hologram panels
- [x] jarvis_ai's panels: video, web page, image, plus chart, text and code. Move, resize, change shape, expand.
- [x] Hermes drives them: the `hud_display` / `hud_dismiss` tools (tested through Hermes's own plugin loader).
- [x] "Show me a video of X": the tool's description tells Hermes to search, then show (needs a model to try for real).
- [ ] jarvis_ai's STOP button and approval cards in the Core (V1's chat has its own stop; not merged yet).

### 1.4 Voice
- [x] V1's voice (Just Talk, JARVIS/Roamie persona, local TTS, OpenWhispr dictation) kept in the Core.
- [ ] jarvis_ai's voice pipeline (live transcript, barge-in, ElevenLabs, GPU worker): not merged yet.

### 1.5 Roamies
- [x] Full `clean-r-2` in `roamies/`, renamed Assimilis Companion, Assimilis icons (`roamies/ASSIMILIS.md`).
- [ ] Point the Companion's agent at Assimilis's models (needs a change in its provider code).

### 1.6 Canvas
- [x] V1's canvas at `/world` (pen, ink, shapes, connectors, objects the AI makes), opened from the Core.
- [ ] Shape tool that holds any medium, 3D (three.js) models, agents moved out of the canvas: not started.

### 1.7 Memory
- [x] Assimilis Memory, the vault, notes recall, Graphify adapter, Hermes memory plugin, Supermemory setting: copied.
- [x] Vault notes on the Core. Desktop keeps the accounts/memory state in its own data folder.

### 1.8 HES and Wha Gwan
- [x] Both on the Core as agents, opening their dashboards; served by the engine on a desktop (gateway).
- [ ] Wha Gwan's phone link (`agent/integrations`) runs only on the VPS (a root service); on a desktop that tab says
      not_found.

### 1.9 Desktop and VPS
- [x] Electron app (`desktop/`): its own runtime, the accounts service, first-run owner password, the Core.
      Tested on Linux under xvfb.
- [x] Mac and Windows installers: `.github/workflows/desktop.yml` (not built here: needs GitHub's Mac runners).
- [x] VPS: `deploy/vps/switch-to-v2.sh` (one-time switch, backups, automatic rollback), `deploy/vps/deploy.sh`.
- [x] The switch in git: V2 is `main`; V1 is `assimilis-v1` / `v1-final` (`docs/SWITCH-TO-V2.md`).
- [ ] Run `switch-to-v2.sh` on the server (owner).

## Stage 2: the agents
- [ ] OpenCode: full code, login removed, model from the Core.
- [ ] Open Design: full code, login removed.
- [ ] Open Higgsfield: full code, login removed.
- [ ] Bot HQ (All Agents in One): full code, login removed.
- [ ] Antigravity available to every agent through Hermes.

## Later (one at a time, each polished first)
Chappa (God's Red Eye, Sekki, Malgent), Quantgent, UWI Academic, Agent Reach, Carmic.

## Waiting on Shakir
- Run the server switch: `docs/SWITCH-TO-V2.md`.
- Model keys / Antigravity sign-in on the desktop (first run of the desktop app).
