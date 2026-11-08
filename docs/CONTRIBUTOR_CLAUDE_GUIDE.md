# Contributor & Claude Collaboration Guide: Assimilis Modernization

> **For:** External Developers & Contributors using Anthropic Claude (Claude Code / Claude Desktop / Claude Web)  
> **Repository:** [https://github.com/wearecyberrock/Elevedenbot](https://github.com/wearecyberrock/Elevedenbot)  
> **Milestone Base:** `v1.0.0-foundation`

---

## 📋 Overview

You have been invited to help modernize, polish, and harden **Assimilis Agentic OS**.
You will likely be working with **Anthropic Claude**. Because your Claude does not have direct SSH or server access to the production VPS, this guide gives you and Claude exact instructions to develop, test locally, and safely contribute improvements.

---

## 🚀 Part 1: Human Contributor Setup (5 Minutes)

### 1. Get the Codebase
If you have Git access:
```bash
git clone https://github.com/wearecyberrock/Elevedenbot.git assimilis
cd assimilis
```
*(If you received a `.zip` or `.tar.gz` archive, unpack it and open a terminal in the folder).*

### 2. Run the Local Development Workstation
No cloud keys or server daemons are required to develop locally. Assimilis has a **0-token standalone mode**:
- **On Linux / macOS:**
  ```bash
  ./start-pc.sh
  ```
- **On Windows:**
  ```cmd
  start-pc.bat
  ```
  *(or `.\start-pc.ps1` in PowerShell)*

Once started, open your browser:
- **Object World & Media Studio:** [http://localhost:8790/static/notes.html](http://localhost:8790/static/notes.html)
- **Main Chat & Dashboard:** [http://localhost:8790/](http://localhost:8790/)

---

## 🤖 Part 2: Claude System Prompt & Instructions

When starting a session with Claude (e.g. `claude` in terminal, Claude Code, or Claude Project), **paste the exact block below as Claude's system prompt / briefing**:

```markdown
You are an expert full-stack engineer and cybersecurity specialist reviewing and refining **Assimilis Agentic OS** (repository: Elevedenbot).

### System Context
Assimilis is an autonomous agentic operating system with:
1. WebUI (localhost:8790): An infinite 2D canvas, Prompt Processing Unit (PPU) with 4 registers, Media Studio, and chat interface.
2. Controlplane (/opt/assimilis/controlplane): Python services managing WhatsApp Web links, Eden Memory, and multi-engine routing (Hermes, AGY, Claude).
3. Memory: Hybrid fact registry, meaning cosine model, and Graphify AST Knowledge Graph integration.

### Your Objectives
You are tasked with improving the system across 5 specific pillars:
1. **AI-LOOKING GUI MAKEOVER:** Transform the WebUI into a sleek, futuristic, high-performance cyberpunk/minimalist HUD. Dark theme (#0d0d11 base), glowing red accents (#dc2626 / #ef4444), subtle glassmorphism, responsive sidebar, clean monospace code view, and live status animations.
2. **CODE DEPTH & MODULARITY:** Add Python type annotations (mypy compatible), clean error boundaries, modular frontend structure, and structured logging.
3. **SECURITY HARDENING:** Add CSRF verification on POST/PUT endpoints, input sanitization against XSS in canvas notes, strict regex validation for incoming message payloads, and secure header configurations.
4. **CONNECTION RESILIENCE:** Implement automatic exponential backoff with jitter on WebSocket reconnections, graceful offline queueing for messages, and ping/pong keepalive probes.
5. **PERFORMANCE & LATENCY:** Minimize DOM redraws on the canvas compositor, virtualize long chat histories, compress static assets, and ensure instantaneous UI responsiveness.

### Strict Non-Negotiables & Invariants
- DO NOT alter Unix domain socket filenames (`accounts.sock`, `owner.sock`, `memory.sock`).
- DO NOT break SQLite database schemas in `hub.sqlite3` or `accounts.sqlite` without providing backward-compatible column checks.
- DO NOT break the 0-token local standalone launcher (`start-pc.sh` / `start-pc.bat`).
- Preserve upstream licenses and attribution (Hermes by Nous Research, Graphify by Graphify Labs, Dembrandt, Agent-Reach).
- Always explain what you modified, what files changed, and how to verify it locally.
```

---

## 🎯 Part 3: The 5 Detailed Engineering Tracks

### Track 1: AI-Looking GUI Makeover
- **Target Files:**
  - `webui/static/css/`
  - `webui/static/notes.html`
  - `webui/static/index.html` (or dashboard templates)
  - `webui/static/js/`
- **Design Specifications:**
  - Base Background: Deep charcoal / void black (`#09090b` / `#0f172a`).
  - Brand Accent: Shakir's signature red (`#dc2626` primary, `#ef4444` hover, `#7f1d1d` borders).
  - Typography: Clean sans-serif (`Inter`, `Plus Jakarta Sans`) paired with crisp monospace (`JetBrains Mono`, `Fira Code`) for logs and registers.
  - HUD Indicators: Real-time pulse dots for engine state (Hermes active: green pulse; memory assimilating: purple/cyan; idle: subtle gray).
  - Canvas Nodes: Polished translucent cards with subtle 1px border glows and accessible wire ports.

### Track 2: Code Depth & Architecture
- **Target Files:**
  - `controlplane/`
  - `webui/server.py`
- **Actions:**
  - Run `mypy` or add Python 3.12+ type hints across controlplane modules.
  - Implement centralized custom exception hierarchies (`AssimilisError`, `TransportError`, `MemoryError`).
  - Decouple inline business logic into dedicated helper classes.

### Track 3: Security Hardening
- **Target Files:**
  - `webui/server.py`
  - `controlplane/api.py`
  - `controlplane/egress_policy.py`
- **Actions:**
  - Enforce Content-Security-Policy (CSP) headers without breaking inline canvas scripts.
  - Sanitize markdown parsing in notes and memory summaries using DOMPurify or equivalent.
  - Ensure all database queries strictly use parameterized SQL statements (`?` placeholders).

### Track 4: Connection & Network Resilience
- **Target Files:**
  - `webui/static/js/connection.js` (or WebSocket handlers)
  - `controlplane/wahgwan_connectors.py`
- **Actions:**
  - Introduce an offline message queue: when internet or server drops, messages are cached in `localStorage` or memory and automatically flushed when the connection is restored.
  - Add visual "Connection Lost - Retrying in X seconds..." HUD banners.

### Track 5: UI & Server Performance
- **Actions:**
  - Virtualize chat history (render only visible turns instead of 2,000 DOM elements).
  - Use `requestAnimationFrame` coalescing for rapid canvas updates.
  - Enable gzip/brotli compression on static assets in `server.py`.

---

## 🛠️ Part 4: How to Test Your Changes Locally

Run the test suite:
```bash
# Test controlplane logic
python3 -m unittest discover -s controlplane/tests

# Test memory and Graphify adapter
python3 -c "
import sys; sys.path.insert(0, 'controlplane')
from assimilis_memory import WorkspaceMemory
from graphify_memory_adapter import GraphifyMemoryAdapter
print('Memory stack loads cleanly')
"
```

Verify the WebUI in your browser at `http://localhost:8790/` and verify that the canvas, media studio, and settings panel function without console errors.

---

## 🔀 Part 5: Forking, Committing & Delivering Back

Once your improvements are tested and verified:

1. **Create a Feature Branch:**
   ```bash
   git checkout -b feature/claude-gui-depth-improvements
   ```

2. **Commit with Clear Messages:**
   ```bash
   git add .
   git commit -m "feat(ui): modern cyberpunk HUD makeover and red accent design system"
   git commit -m "refactor(security): CSRF verification and parameterized SQL queries"
   git commit -m "perf(canvas): virtualized chat and requestAnimationFrame compositor"
   ```

3. **Publish to Your GitHub Fork:**
   ```bash
   git remote add myfork https://github.com/<your-username>/Elevedenbot.git
   git push -u myfork feature/claude-gui-depth-improvements
   ```

4. **Submit a Pull Request:**
   Open a PR against `wearecyberrock/Elevedenbot` targeting the `main` branch. Shakir and the Assimilis team can then review, test with `assimilis-update`, and merge your improvements!
