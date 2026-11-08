# Assimilis Local Workstation Quickstart (PC Setup)

Run **Assimilis Object World** directly on your personal computer (Windows, macOS, or Linux).

---

## ⚡ 60-Second Setup

### 1. Clone the Repository
```bash
git clone https://github.com/wearecyberrock/Elevedenbot.git assimilis
cd assimilis
```

### 2. Install Dependencies
Ensure you have **Python 3.10+** installed:
```bash
cd webui
pip install -r requirements.txt
cd ..
```

### 3. Launch Assimilis

* **On Windows (PowerShell):**
  ```powershell
  .\start-pc.ps1
  ```
  *Or double-click `start-pc.bat`.*

* **On macOS / Linux / WSL:**
  ```bash
  ./start-pc.sh
  ```

Once started, open your browser:
* **Object World & Media Studio:** [http://localhost:8790/static/notes.html](http://localhost:8790/static/notes.html)
* **Main Chat Workspace:** [http://localhost:8790/](http://localhost:8790/)

---

## 🧩 What Works Locally Out-of-the-Box (0-Token Standalone Mode)

Without configuring any external servers, API keys, or background services:

1. **Assimilis Object World:**
   - Interactive infinite 2D canvas with wire-based multi-port audio/video/data propagation.
   - 60fps hybrid RAF compositor, viewport culling, and state history (undo/redo).
2. **PPU (Prompt Processing Unit):**
   - 4 hardware registers ($R_0, R_1, R_2, R_3$) with deterministic 0-token ALU gate mode (regex, math, boolean branch).
3. **Dedicated Tool Runners:**
   - **`mcp`:** Direct MCP tool invocation without burning tokens.
   - **`api`:** Cross-origin CORS HTTP proxy for arbitrary REST API calls.
4. **Polymorphic Media Studio:**
   - Procedural Spider-Verse comic halftone rasterizer, Web Audio API tone synthesizer, 60fps canvas video stage, and DeckCraft markdown document compiler.
5. **Notes & Mindmap Vault:**
   - Local markdown note creation, bidirectional linking, and visual graph explorer.

---

## 🧠 Connecting the AI Brain (LLM Reasoning)

When you want the **`ai` Brain Node** to reason, generate code, or execute autonomous function calls:

### Option A: Cloud API Key (OpenAI, Gemini, Anthropic, OpenRouter)
1. Open the WebUI in your browser: `http://localhost:8790/`.
2. Click **Settings (⚙️)** in the sidebar or edit `webui/.env`.
3. Enter your API key (e.g., `OPENAI_API_KEY`, `GEMINI_API_KEY`, or `ANTHROPIC_API_KEY`).

### Option B: 100% Local & Offline via Ollama
1. Install [Ollama](https://ollama.ai/) on your PC.
2. Run your preferred model:
   ```bash
   ollama run llama3
   ```
3. In WebUI Settings, set the API Base URL to:
   ```
   http://localhost:11434/v1
   ```
   Now Assimilis runs completely offline on your PC hardware with zero cloud dependencies.

---

## 🚀 Running on a Linux Server / VPS (Production)

If you are deploying to a cloud Linux server (Ubuntu/Debian) rather than a personal PC:
1. Systemd unit files are located in `webui/deployment/`:
   - `assimilis-webui.service`
   - `assimilis-webui-gate.service`
   - `assimilis-webui.service.d/uploads.conf`
2. Install them into `/etc/systemd/system/`:
   ```bash
   sudo cp webui/deployment/assimilis-webui*.service /etc/systemd/system/
   sudo cp -r webui/deployment/assimilis-webui.service.d /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now assimilis-webui assimilis-webui-gate
   ```
