# Assimilis v4.5

**Assimilis v4.5** is Assimilis V3 refined into a lean Core OS (2026-12-12, Option 2): OpenCode, T3 Code, Open Design, OpenMausBot, Bot Kit, and the vendored `components/all-agents-in-one` tree are removed so local startup finishes in seconds with zero heavy Node app builds blocking boot. External studios (Carmic V3, Open Higgsfield, etc.) connect via MCP / External Objects.

A JARVIS-style holographic command centre and **Bot + Folder Workspace** for your AI agents. Runs directly from source on Windows, macOS, and Linux — and the same code runs on a VPS.

> **Desktop Architecture (2026-12-08):** Assimilis Desktop runs directly from source files & folders via `start.bat` / `start.ps1` / `start.sh` with a local `.venv`, a clean gitignored `data/` folder, a stable local URL (`http://127.0.0.1:8780/world`), and a built-in stdio MCP server (`server/mcp_server.py`). The legacy Electron `.exe` wrapper in `desktop/` is deprecated for local use.

## Quickstart (Desktop — Source-Folder Mode)

1. Copy `.env.example` to `.env` (optional: add API keys or configure them inside Settings / OAuth).
2. Run the launcher for your OS:
   - **Windows (CMD / double-click):** `start.bat`
   - **Windows (PowerShell):** `.\start.ps1`
   - **macOS / Linux:** `./start.sh`
3. Open **http://127.0.0.1:8780/world** (or **http://localhost:8780/world**).

First run creates `.venv/` once (hash-stamped so subsequent launches skip dependency checks in 0ms), syncs bundled plugins & skills in a single pass, and stores all private state inside `./data/` (`accounts/`, `home/`, `memory/`, `sessions/`, `logs/`, `config.yaml`).

## Connect Assimilis as an MCP Bot

Every AI harness can connect directly to Assimilis via stdio MCP (`assimilis_list_models`, `assimilis_get_model_status`, `assimilis_set_model`, projects, sessions, memory, and agent controls):

### Antigravity (`mcp_config.json`)
```json
{
  "mcpServers": {
    "assimilis": {
      "command": "/path/to/Elevedenbot/start.sh",
      "args": ["--mcp"]
    }
  }
}
```
*(On Windows, use `"command": "C:\\path\\to\\Elevedenbot\\start.bat"`, `"args": ["--mcp"]`.)*

### Claude Code
```bash
claude mcp add assimilis -- /path/to/Elevedenbot/start.sh --mcp
```

### Codex (`~/.codex/config.toml`)
```toml
[mcp_servers.assimilis]
command = "/path/to/Elevedenbot/start.sh"
args = ["--mcp"]
```

## What You Get

* **The Core & Canvas (`/world`)**: Your agents, memory files, skills, and Delegation Hub / Command Office in one zoomable holographic workspace (Violet, Cyan, Amber, and flat Graphite themes).
* **Unified Model Selection**: One grouped catalog (`GET /api/models/all`) across text, code, image, video, audio, and embedding providers — instant atomic persistence to `config.yaml` and per-agent `agent_models.json` without restarts.
* **Memory**: Assimilis Memory, Obsidian vault, Graphify, and Supermemory inside `./data/`.
* **Lean Core Agents & Centers**: Hermes (+ WebUI/TUI), Coder (runs local Claude Code, Codex or Antigravity CLI), Bot HQ, Companion (Roamies), HES, Wha Gwan, and ICM stage runs (`icm_runner.py`). External studios connect via MCP / External Objects.

## VPS Deployment

On a VPS, updates continue to go through `deploy/vps/deploy.sh` (see [`docs/SWITCH-TO-V2.md`](docs/SWITCH-TO-V2.md)).

## Docs & Direction

* [`AGENTS.md`](AGENTS.md) — rules for every AI agent working here
* [`OPINION.md`](OPINION.md) — owner creative & engineering taste ("Folders beat agents")
* [`docs/PLAN.md`](docs/PLAN.md) & [`docs/SOURCES.md`](docs/SOURCES.md) — V2/V3 architecture and provenance
