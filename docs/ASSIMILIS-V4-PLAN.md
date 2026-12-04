# Assimilis V4 Plan

**Status:** Active (2026-12-04)  
**Owner decision (Shakir):** Fuse all 8 real Assimilis agents directly into one organized codebase (no empty submodule pointers, no separate external VPS installs), add direct native access to both Hermes GUI and Hermes TUI inside Assimilis, and wire `/bug` + `/bugs` directly into the Assimilis Evolution Engine so Assimilis learns and evolves from every bug found.

---

## Core V4 Pillars

### 1. Unified Single-Codebase Agent OS (Zero Empty Submodules, Zero External Installs)
Every real Assimilis agent lives as real tracked source code inside `/opt/assimilis` (open `/opt/assimilis` in VS Code and see 100% of the code, with `LICENSE`/`NOTICE` preserved and `node_modules/`/`dist/` gitignored), and runs live directly from `/opt/assimilis`:
- **Core Engine:** `hermes-agent/` + `components/assimilis-engine/`
- **OS & Canvas:** `server/`, `controlplane/`, `organelle/`, `assimilis-memory/`, `assimilis-vault/`
- **All 8 Agents inside the repo:**
  1. `hermes-agent/` — Hermes Core Engine
  2. `components/openmausbot/` — OpenMausBot (MausBot)
  3. `components/botkit/` + `server/hermes-plugins/` — Hermes Bot Kit
  4. `components/all-agents-in-one/` — Bot HQ (All Agents in One)
  5. `components/opencode/` — OpenCode (real source in repo, built in place)
  6. `components/opendesign/` — Open Design (real source in repo, built in place)
  7. `components/t3code/` — T3 Code (real source in repo, built in place)
  8. `roamies/` — Desktop Companion
- **Non-agent apps stay external:** Carmic Studio, Open Higgsfield, Chappa, Quantgent, Sekki, ERPNext, Chatwoot, etc. are removed from the VPS and built-in UI; connect externally via MCP / External Objects.

### 2. Full UI Self-Control
- Assimilis can open, close, move, resize, maximize, minimize, collapse, arrange, and pan/zoom **any part** of itself (`open_part`, `close_part`, `move_part`, `resize_part`, `arrange`, `pan_zoom`, `switch_canvas`, `enter_subcanvas`, `exit_subcanvas`) via both `<CANVAS_MUTATE>` and the live Hermes `ui_control` tool (`/api/public/hud/summon` → `/api/hud/poll`).

### 3. Direct Hermes GUI + Hermes TUI Access
- **Hermes GUI (`/hermes-ui/`):** Native Hermes dashboard (sessions, skills, plugins, cron jobs, memory) proxied behind the single Assimilis login, accessible via `/hermes-ui` or `open_part: "hermes-ui"`.
- **Hermes TUI (`/hermes-tui`):** Dedicated interactive web PTY page & System Object launching `/root/.local/bin/hermes` inside Assimilis (sharing the exact same `HERMES_HOME` state, skills, plugins, and cron jobs), accessible via `/hermes-tui` or `open_part: "hermes-tui"`.

### 4. `/bug` & `/bugs` → Assimilis Evolution Engine
- Instant `/bug <description>` command in **every** Assimilis chat (Core, World, Companion) and **WhatsApp self-chat** — works directly via `POST /api/evolution/bug` with zero LLM dependency so it always succeeds even during model errors.
- Auto-assigns `BUG-NNN`, stores in `~/.assimilis/evolution/journal.jsonl` (`kind: "bug"`), mirrors to `Assimilation/Bugs.md` in the Assimilis Vault, and surfaces in `/bugs` (Evolution & Bugs modal) with 1-click **Fix with OpenCode**, **Mark Fixed**, and **Turn into Rule/Lesson**.
- Nightly & weekly Evolution Engine jobs (`server/api/assimilation_engine.py`) read all open bugs, cluster root causes, and draft proposals for owner approval.

---

## Implementation Checklist

### Slice A — V4 Branding, `/bug` Evolution Pipeline & Direct Hermes GUI/TUI
- [x] Create `docs/ASSIMILIS-V4-PLAN.md` and bump runtime badge to `V4`
- [x] Add bug tracking store + `/api/evolution/bug`, `/api/evolution/bugs`, `/api/evolution/bug/status` in `assimilation_engine.py` / `assimilis_evolution` / `routes.py`
- [x] Add `/bug` and `/bugs` slash commands + Evolution/Bugs UI modal (with "Fix with OpenCode" & "Mark Fixed") in `assimilis-notes.js`, plus `/bug` support in `owner_agent.py` (WhatsApp self-chat)
- [x] Verify `/hermes-ui/` live proxy and add dedicated `/hermes-tui` interactive web PTY page + System Object + `/hermes-tui` slash command
- [x] Verify Slice A with unit tests and real headless Chrome

### Slice B — Fuse OpenCode, Open Design & T3 Code into Real In-Repo Code
- [x] Convert `components/opencode`, `components/opendesign`, and `components/t3code` from empty `.gitmodules` pointers to real tracked source trees in `/opt/assimilis/components/` (keeping every `LICENSE`/`NOTICE` untouched, `node_modules/` & build output gitignored)
- [x] Build all 3 in place inside `/opt/assimilis/components/`
- [x] Repoint `assimilis-code.service`, `assimilis-opendesign.service`, and `assimilis-t3code.service` to run live directly from `/opt/assimilis/components/`
- [x] Remove old external `/opt/assimilis-opendesign`, `/usr/local/bin/opencode`, and `/usr/bin/t3`
- [x] Verify all 8 agents, V4 `/bug`, Hermes GUI/TUI, and systemd services end-to-end
