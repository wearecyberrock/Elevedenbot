# Assimilis V2

A JARVIS-style holographic command centre for your AI agents. Runs on your desktop (and Mac), and the same code
runs on a VPS.

> Status: stage 1 built (see `docs/PLAN.md`). V2 is `main`; V1 is frozen on branch `assimilis-v1` (tag `v1-final`).

**Run it on this computer:** `./start.sh`, then open http://127.0.0.1:8787/ . **Desktop app:** `desktop/`. **Server:** `docs/SWITCH-TO-V2.md`.

## What you get

* **The Core**: the main screen. Your agents, memory files and skills as glowing nodes around one core.
  Filter it down to just agents, just memory, or everything. Right-click an agent to pick its model
  (API or local) or open its dashboard. Live system stats around it.
* **Hologram panels**: the AI pops up images, videos, web pages, charts and anything else in panels that fly in,
  move and change shape. "Show me a video of how arc reactors work" just works.
* **The Canvas**: an infinite media space. Draw a shape or zone, put anything in it (text, image, video, audio,
  code, a chart, a database, a 3D model) or ask the AI to build it there. The AI can read everything on it,
  and you can draw on it.
* **Memory**: Assimilis Memory, your Obsidian vault, Graphify and Supermemory, all visible in the Core.
* **Voice**: talk to it like JARVIS. Local voice or a cloud voice, a setting away.
* **Agents**: HES and Wha Gwan first; then OpenCode, Open Design, Open Higgsfield and Bot HQ; more later.

## Where it comes from

| Part | Source |
|---|---|
| Engine (Hermes, Antigravity, models, login, TUI) | Assimilis V1 |
| Core, Canvas, memory system, HES, Wha Gwan | Assimilis V1 |
| Hologram HUD, media panels, voice pipeline | [`wearecyberrock/jarvis_ai`](https://github.com/wearecyberrock/jarvis_ai) (MIT) |
| Companion, glass, voice, agent cards | Roamies, [`wearecyberrock/clean-r-2`](https://github.com/wearecyberrock/clean-r-2) (MIT) |

See [`docs/PLAN.md`](docs/PLAN.md) for the build plan and [`docs/SOURCES.md`](docs/SOURCES.md) for exactly what
is taken from where.
