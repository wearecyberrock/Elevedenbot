# Assimilis V2

A JARVIS-style holographic command centre for your AI agents. Runs on your desktop (and Mac), and the same code
runs on a VPS.

> Status: stage 1 done and live on the VPS (see `docs/PLAN.md`). V2 is `main`; V1 is frozen on branch `assimilis-v1`.

**Run it on this computer:** `./start.sh`, then open http://127.0.0.1:8787/ . **Desktop app:** `desktop/`. **Server:** `docs/SWITCH-TO-V2.md`.

## What you get

* **The Core**: the main screen. Your agents, memory files and skills as glowing nodes around one core.
  Filter it down to just agents, just memory, or everything. Right-click an agent to pick its model
  (API or local) or open its dashboard. Live system stats around it.
* **Hologram panels**: the AI pops up images, videos, web pages, charts and anything else in panels that fly in,
  move and change shape. "Show me a video of how arc reactors work" just works.
* **The Canvas**: V1's canvas of objects (notes, code, graphs, charts, records, AI brains, media and more), kept as
  objects so the canvas code copies over easily. The AI can read and build on it; you can draw on it. The Core and the
  canvas are one place: zoom out of the canvas to the Core, or open any node on the canvas, with a zoom transition.
* **Memory**: Assimilis Memory, your Obsidian vault, Graphify and Supermemory, all visible in the Core.
* **Voice**: talk to it like JARVIS. Local voice or a cloud voice, a setting away.
* **Agents**: HES, Wha Gwan and the Companion (Roamies) now; OpenCode, Open Design, Open Higgsfield and Bot HQ in full
  in stage 2; more later.

## Where it comes from

| Part | Source |
|---|---|
| Engine (Hermes, Antigravity, models, login, TUI) | Assimilis V1 |
| Core, Canvas, memory system, HES, Wha Gwan | Assimilis V1 |
| Hologram HUD, media panels, voice pipeline | [`wearecyberrock/jarvis_ai`](https://github.com/wearecyberrock/jarvis_ai) (MIT) |
| Companion, glass, voice, agent cards | Roamies, [`wearecyberrock/clean-r-2`](https://github.com/wearecyberrock/clean-r-2) (MIT) |

See [`docs/PLAN.md`](docs/PLAN.md) for the build plan and [`docs/SOURCES.md`](docs/SOURCES.md) for exactly what
is taken from where.
