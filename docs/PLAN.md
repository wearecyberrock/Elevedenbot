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
| Repo | Old repo, branch `v2`. At the switch V1 `main` becomes `assimilis-v1` + tag `v1-final`, and `v2` becomes `main` |

## Stage 1: the command centre

### 1.0 Skeleton
- [x] Branch `v2`, `AGENTS.md`, `CLAUDE.md`, `README.md`, this plan, `docs/SOURCES.md`.
- [ ] Repo layout: `server/` (Python engine), `ui/` (web UI), `desktop/` (Electron), `memory/` (vault seed),
      `agents/` (HES, Wha Gwan, later others), `docs/`, `tests/`.
- [ ] One start command for local (`./start.sh` / `start.bat`) and a dev loop.

### 1.1 Engine
- [ ] Bring V1's Hermes engine core from `webui/api` (server, routes, sessions, streaming, models, providers,
      model routing, Antigravity runner, config, auth). Leave out every business-app module (`world_erp`,
      `world_chatwoot`, `world_superset`, `calcom/`, `openseo/`, ...).
- [ ] Find and bring the Assimilis TUI.
- [ ] One model list (`/api/models/all`) grouped by type; Antigravity in it.
- [ ] Login: V1's Assimilis login, on by default for VPS, optional on desktop.
- [ ] Data folder setting (`ASSIMILIS_HOME`), so desktop and VPS use the same code with different folders.
- [ ] Tests from V1 for the parts brought over; drop tests for parts left behind.

### 1.2 The Core
- [ ] Bring `assimilis-core.js` (V1 core renderer) as the main screen. Remove the eye at the centre.
- [ ] Hologram background and glass look (Roamies `glass.js`, `jarvis-look.js`; `jarvis_ai` HUD styles).
- [ ] Keep the colour choices; default magenta/purple.
- [ ] Nodes: agents, memory stores, memory files, skills, each its own node.
- [ ] Core filter: agents only / memory / skills / everything, file by file.
- [ ] Right-click an agent node: choose its model (API or local) · open its dashboard.
- [ ] Live stats around the core: system load, agents at work, promises, memories, spend.
- [ ] Chat panel ("Coordinate comms") talking to Hermes.

### 1.3 Hologram panels
- [ ] Port the `jarvis_ai` media panels (fly in from depth, frame trace, scanline) into the UI.
- [ ] Merge with V1's modular tabs: panels can be moved, resized and change shape.
- [ ] Panel types: image, video, web page (browser popup), chart, text, code.
- [ ] Hermes tool to open / move / close panels (from `jarvis_ai` `hermes-plugin/hud_display`), so the AI drives them.
- [ ] Video search: "show me a video of X" finds and plays one in a panel.
- [ ] Agent activity, STOP button, approval cards (from `jarvis_ai`).

### 1.4 Voice
- [ ] Voice pipeline from `jarvis_ai` (live transcript, streaming reply, barge-in) joined to V1's voice
      (`world_voice.py`, local TTS, Roamies `voice-out.js`).
- [ ] Engine is a setting: local (Whisper / local TTS) or cloud (current VPS voice, ElevenLabs).
- [ ] Optional GPU worker (from `jarvis_ai` `worker/`) for when there is a GPU.

### 1.5 Roamies
- [ ] Bring full `clean-r-2`. Change only names, icons and colours to Assimilis.
- [ ] Hook its companion, agent cards and voice into the Core and Hermes.

### 1.6 Canvas
- [ ] Bring V1's canvas (infinite plane, pen, ink, shapes, lines, connectors) out of `assimilis-notes.js` into
      its own module.
- [ ] Shape tool: any shape, holds any medium (text, image, video, audio, code, chart, database, 3D).
- [ ] Line tool: connect anything.
- [ ] "Put a graph in this zone": the AI codes content into a shape.
- [ ] 3D content (three.js): models you can rotate, like a hologram table.
- [ ] The AI can read the canvas: every object has an id, a type and readable content.
- [ ] Open the Canvas from the Core.

### 1.7 Memory
- [ ] Bring Assimilis Memory (`controlplane/memory_*.py`, `assimilis_memory.py`), the vault, `notes_recall.py`,
      `world_vault.py`, Graphify adapter, the Hermes memory plugin, Supermemory setting.
- [ ] Store under `ASSIMILIS_HOME`, not `/var/lib/...`.
- [ ] Vault stays a real Obsidian folder.
- [ ] Show it all in the Core as nodes; dropping a note on the Canvas makes it searchable.

### 1.8 HES and Wha Gwan
- [ ] HES: `organelle/hes` + `controlplane/hes_api.py`, `assimilis_hes.py` + its page. A node on the Core with
      its own dashboard.
- [ ] Wha Gwan: `organelle/channels/wahgwan` + `controlplane/wahgwan_*.py` + its page. A node on the Core with
      its own dashboard. Real sends and phone pairing wait for the owner.

### 1.9 Desktop and VPS
- [ ] Electron app from V1 `components/assimilis-desktop`, starting the local server. Mac build.
- [ ] VPS install: check how the server runs V1 today, write V2's install and service, test on a staging port
      before the switch.
- [ ] The switch: `main` → `assimilis-v1` + tag `v1-final`; `v2` → `main`.

## Stage 2: the agents
- [ ] OpenCode: full code, login removed, model from the Core.
- [ ] Open Design: full code, login removed.
- [ ] Open Higgsfield: full code, login removed.
- [ ] Bot HQ (All Agents in One): full code, login removed.
- [ ] Antigravity available to every agent through Hermes.

## Later (one at a time, each polished first)
Chappa (God's Red Eye, Sekki, Malgent), Quantgent, UWI Academic, Agent Reach, Carmic.

## Waiting on Shakir
- Nothing yet.
