# Assimilis V4 — Holographic AI Command Office Plan

**Status:** Completed (2026-12-04)  
**Aligned with:** `AGENTS.md` (Rules 1–11) & `docs/ASSIMILIS-V4-PLAN.md`

Transforms the **Assimilis Main Object** (`type: 'main'`) and **Delegation Hub** (`type: 'delegation'` + Floating HUD) in Assimilis World into a live, J.A.R.V.I.S.-style **Holographic AI Command Office** backed by Assimilis's real 8-agent stack (`agent_registry.py`, `agent_delegation.py`), dual-tier memory (`world_vault.py`, `memory_hub.py`, `gdrive_memory.py`), direct filesystem Obsidian Vault MCP (`assimilis_hub_mcp.py`), and unified `assimilis://memory/...` Canvas navigation.

---

## Architecture Decisions (Aligned with `AGENTS.md`)

1. **Zero external frontend frameworks:** Built in pure vanilla JS + high-DPI 2.5D/3D isometric holographic canvas (`server/static/assimilis-command-office.js` + `server/static/assimilis-command-office.css`) that natively integrates with `AssimilisWorld`, `AssimilisDelegation`, all 4 Core color themes (`violet`, `cyan`, `amber`, `graphite` flat mode), `prefers-reduced-motion`, and `document.hidden`.
2. **Real 8-agent roster + Hermes Manager Core:** Pods dynamically map to `agent_registry.py` (`hermes`, `opencode`, `t3code`, `bothq`, `openmausbot`, `botkit`, `opendesign`, `companion`) + live telemetry from `agent_delegation.py` SSE (`/api/agents/delegation/stream`).
3. **Dual-Tier Memory without duplicate sync daemons:**
   - **Local Memory Tower:** `world_vault.py` (Obsidian Markdown Vault) + `memory_hub.py` + `world_memory.py`
   - **Cloud Memory Spire:** `gdrive_memory.py` (Google Drive shared memory folder / `gws` / Drive API)
   - **Direct Vault MCP (Desktop & headless VPS):** Vault read/write/search/URI tools exposed directly through `server/mcp/assimilis_hub_mcp.py` + `agent_hub.py` so agents work identically on Desktop and headless VPS without requiring Obsidian Electron GUI to run.
   - **Optional Obsidian Desktop app:** Detected/installed via existing `server/api/cli_installer.py` and `bin/install-agent-clis.sh`, with `obsidian://open?vault=...&file=...` deep-links.

---

## Implementation Checklist

### Slice 1 — Unified `assimilis://memory/...` Router, Memory Navigation Fix & Obsidian + Vault MCP Provisioning
- [x] Add `resolve_uri`, `health`, `init_obsidian`, and `emergency_dump` ops to `server/api/world_vault.py`
- [x] Expose direct Vault MCP tools (`vault_list`, `vault_read`, `vault_write`, `vault_search`, `vault_resolve_uri`) in `server/mcp/assimilis_hub_mcp.py` & `server/api/agent_hub.py`
- [x] Extend `server/api/cli_installer.py` and `bin/install-agent-clis.sh` with `obsidian` (optional Desktop viewer + `.obsidian/` init) and `obsidian-mcp` (registers Assimilis direct Vault MCP in Claude/Codex/Assimilis configs)
- [x] Fix Canvas Assimilis Memory navigation in `server/static/assimilis-notes.js` + `assimilis-notes.css`:
  - Unified `AssimilisWorld.openMemoryUri(uri)` router (`assimilis://memory/local/...`, `assimilis://memory/cloud/...`, `obsidian://open?...`)
  - Spatial breadcrumb trail + Back/Forward history + Canvas camera back-stack (`Return to previous view`)
  - Auto-expand parent folders on open + restore saved `obj.memNote` on reload + relative path resolution (`./`, `../`)
  - New **Cloud Drive** tab wired to `/api/memory/gdrive`
  - Always-available `obsidian://` deep-link + draggable memory chips (`application/x-assimilis-memory`)

### Slice 2 — Holographic AI Command Office (`assimilis-command-office.js` + `assimilis-command-office.css`)
- [x] Interactive 2.5D/3D isometric holographic floorplan with parallax/orbit drag, zoom, radar rings, depth particles, and all 4 Core themes (including flat Graphite)
- [x] Central Command Core (Manager Desk) with concentric telemetry rings + click-to-brief Standup
- [x] 8 surrounding isometric Agent Workstations with live status rings (`idle`, `thinking`/amber + memory particle flow, `working`/emerald + Manager tether beam, `awaiting_approval`/gold shield, `error`/crimson beacon) and Context Window Saturation Rings
- [x] Dual-Tier Memory Monoliths (Local Memory Tower + Cloud Memory Spire + bi-directional sync bridge)
- [x] Mount as **Command Office** default view on Main Object (`type: 'main'`) AND as the live Office stage in `Delegation Hub` (`type: 'delegation'` + Floating HUD)

### Slice 3 — All 10 Operational J.A.R.V.I.S. Controls & Live Backend Endpoints
- [x] **Manager Standup** (`POST /api/agents/delegation/standup` + button + `Alt+B` hotkey)
- [x] **Drag-and-Drop Task Routing** (Memory Dock + Memory Object chips → drop onto any Agent Pod)
- [x] **Live Thought Stream Hover Holograms** (floating mini-terminal pinned over hovered pod)
- [x] **Token Burn & Cost Radar** (live radial gauge from `/api/world/main` usage + active stream velocity)
- [x] **HITL Approval Airlock** (`POST /api/agents/delegation/airlock` + SSE `airlock.*` + golden shield beam freeze + Approve/Reject)
- [x] **Time-Travel Replay Scrubber** (timeline event buffer + LIVE/REPLAY scrubber re-animating floorplan state)
- [x] **Spatial Audio Cues** (toggleable stereo-panned Web Audio telemetry pings)
- [x] **Context Saturation Rings + 1-Click Compact → Obsidian Vault** (`POST /api/agents/delegation/compact`)
- [x] **Agent-to-Agent Peer Handoff Beams** (`POST /api/agents/delegation/handoff` + `relay_run` + cyan peer arcs)
- [x] **Emergency Freeze All / Kill Switch** (`POST /api/agents/delegation/emergency-stop` + `SIGINT` + `EMERGENCY_DUMP.md` in vault)

### Slice 4 — Verification & Assimilis 4 Milestone Sign-off
- [x] Python unit/API tests covering Vault URI router, Obsidian/MCP installer, Airlock, Standup, Handoff, Compact, Emergency Kill Switch, fast-path greetings, and streaming delta events (`8/8` passing in `server/tests/test_holographic_command_office.py`)
- [x] Live Agent GUI Side Panel (`Stream | Live GUI | + Canvas | Wide`) embedding all 8 real agent GUIs + 1-click Canvas Object spawning
- [x] Assimilis Fish Audio / Advanced Voice (`s2.1-pro-free` JARVIS / Ultron / Roamie via `/api/world/voice` + `X-Hermes-CSRF-Token`) verified live
- [x] CSRF 403 fix on delegation & Command Office POSTs + fast-path conversational routing verified with live `orchestrate_run("say hi")`
- [x] Real headless Chromium visual verification across Violet, Cyan, Graphite, Chat/Reasoning Drawer, and Live Agent GUI Side Panel
- [x] Tagged and pushed as **Assimilis 4 Milestone** (`v4.0.0-milestone`)
