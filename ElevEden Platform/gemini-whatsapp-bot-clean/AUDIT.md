# SYSTEM AUDIT: ElevEden Multi-Bot Platform (BURMONTE / CHAPPA / QUANTGENT)

**Date**: October 8, 2026  
**Auditor**: Antigravity (Builder Agent)  
**Target Environment**: Windows 11 Laptop (Solo Developer, Low-Resource / Low-Budget Constraints)  
**Baseline Git Tag**: `v2.5.0`

---

## 1. Folder Map & Component Overview

```
dehGoverment AI/gemini-whatsapp-bot-clean/
├── index.js                     # Master bot runtime, Express & Socket.io server, WhatsApp event loop
├── llm.js                       # Shared LLM wrapper (Gemini + OpenAI fallback, usage instrumentation)
├── usage.js                     # Token counter, cost calculations, billing balance tracking
├── usage_prices.json            # Model pricing per 1K tokens / audio minute
├── guardrails.js                # Input/output redaction, manipulation strikes, rate limiting
├── contextEngine.js             # Persona extraction, dialogue move tagging
├── contextRetriever.js          # Dynamic injection of persona-relevant examples & A/B variants
├── variantSelector.js           # Cohort-based A/B testing selector for price pitches
├── powerSave.js                 # SuperPowerSave mode (throttles polling, can blank screen)
├── ruleSimulator.js             # Adversarial LLM rule simulator studio
├── antigravityOrchestrator.js   # Multi-model AI Council deliberation & delegation engine
├── tradingview_webhook.js       # Live TradingView webhook listener for Quantgent confluence
├── contacts.json                # Cached contact names and numbers
├── devices.json                 # Multi-device phone number mapping (e.g. default, phone_809)
├── error_log.json               # Auto-healer diagnostic error logs
├── evolution.json               # Autonomous prompt self-evolution records
├── ignored_chats.json           # Manual shutdown & muted chat IDs
│
├── modules/
│   ├── chappa-bot/              # Tech & OSINT Bot
│   │   ├── chappaRoutes.js      # Express router mounted at /chappa
│   │   ├── pty_manager.js       # Real Ubuntu WSL PTY terminal bridge
│   │   ├── pty_bridge.py        # Python PTY bridge script
│   │   ├── runner.js            # Tool executor
│   │   ├── loader.js            # Security tool loader
│   │   ├── db.js & chappa.db    # SQLite command history database
│   │   └── tools/               # 18 built-in CLI tool definitions (cat, ls, df, nmap, etc.)
│   └── quantgent/               # Quantitative Financial & Chart Intelligence Bot
│       ├── quantgentEngine.js   # Binance live feed, Deriv synthetic model, Gemini Vision confluence
│       └── public/              # Chart HUD & radar interface
│
├── knowledge/                   # Core business facts, rules, and multi-bot configs
│   ├── business.md              # Packages, prices, Jamaica bank routes, Deriv link, testimonials
│   ├── playbook.md              # 16-step sales SOP, fluid fallbacks, anti-loop rules
│   ├── multi_bot_config.json    # Bot registry, permissions, cross-bot tool sharing settings
│   ├── variants.json            # A/B testing pitch variants
│   └── rule_sim_history.json    # Past rule stress-test audit results
│
├── public/                      # Web Dashboard Frontend (Single Page Application)
│   ├── index.html               # Unified Dashboard (Live Activity, Chats, Playbook, Nexus, Shutdown, Usage)
│   └── logo.png                 # Brand icon
│
├── sessions/                    # Active WhatsApp Web auth sessions (default, phone_809)
├── sessions_backup/             # Persistent disk backups of authenticated sessions
├── media_store/                 # Inbound voice notes (.ogg) and receipt images
└── tests/                       # Red-team guardrail tests and test runners
```

---

## 2. Languages, Frameworks, Libraries & Versions

- **Runtime**: Node.js (CommonJS, `package.json` with `"type": "commonjs"`)
- **Web & Realtime**:
  - `express`: `^5.2.1`
  - `socket.io`: `^4.8.4`
  - `express-basic-auth`: `^1.2.0`
- **WhatsApp Integration**:
  - `whatsapp-web.js`: GitHub git commit `#064a3d5a5a3dce1281a6a12740b5a7051339d154` (runs headless Chromium via Puppeteer).
- **AI & LLM SDKs**:
  - `@google/generative-ai`: `^0.24.1` (Gemini 2.5/3.8 Flash, Gemini Pro)
  - `openai`: `^7.28.0` (Supports standard OpenAI GPT-4o and OpenRouter via `baseURL: 'https://openrouter.ai/api/v1'`)
- **Database & Media**:
  - `sql.js`: `^1.14.2` / `better-sqlite3` (in Chappa)
  - `sharp`: `^0.35.5` (Image resizing, receipt OCR prep)
  - `qrcode` & `qrcode-terminal`: QR code generation for pairing

---

## 3. WhatsApp Library & Session Storage Analysis

- **Library**: `whatsapp-web.js` (unofficial Puppeteer-driven WhatsApp Web client).
- **Session Storage**:
  - Stored in `sessions/<device_id>/` using Puppeteer user-data directories (`LocalAuth`-style).
  - Backups exist in `sessions_backup/default_18764094380/` and `sessions_backup/phone_809/`.
  - Reconnect architecture: Listens to `disconnected` and attempts auto-relaunch with watchdog timers; `message_create` listens to outbound messages to ensure phone-typed messages sync into memory.
- **Current Limitation**: Headless Chromium takes ~400–800 MB RAM per instance. On a slow laptop, running multiple Chromium instances will strain resources.

---

## 4. Dashboard Architecture & Inter-Bot Communication

- **Port**: `3000` (`http://localhost:3000`)
- **Protocols**:
  - **Socket.IO**: Real-time two-way sync for memory, live logs, shutdown status, A/B testing, usage metrics, and terminal PTY streaming.
  - **REST API**:
    - `/api/chats/shutdown-list`, `/api/chats/shutdown`, `/api/chats/resume`, `/api/chats/global-shutdown`
    - `/api/rules/list`, `/api/rules/simulate`, `/api/rules/simulations`
    - `/api/system/powersave`
    - `/chappa` (mounted Express router)
    - `/quantgent` (static radar GUI)
- **Auth**: Currently protected by internal admin checks (`ADMIN_PASSWORD_OVERRIDE=true` in `.env`), with password gate `"123"` for Chappa. No token-based bearer auth is currently enforced on REST endpoints.

---

## 5. Secrets, Keys & Configuration Audit

- **Environment File**: `.env` (Properly excluded in `.gitignore`).
- **Keys Found**:
  - `GEMINI_API_KEY`: Stored in `.env`.
  - `OPENAI_API_KEY`: Stored in `.env` (supports OpenRouter `sk-or-...` keys directly).
  - `OPENAI_PROMPT_ID`: Stored in `.env`.
  - `ADMIN_PASSWORD_OVERRIDE=true`: In `.env`.
- **Hardcoded Findings**:
  - Default prompt ID fallback `pmpt_6ac2d07b857481939144beb96efb91a00cc166c4582972a6` is hardcoded as default in `index.js`.
  - Deriv tracking link is in `business.md` and `index.js`.
  - **Action**: Create clean `.env.example` and ensure all fallbacks check env first.

---

## 6. What Works, What is Broken, What is Half-Built

### ✅ Fully Working:
1. **BURMONTE WhatsApp Sales Agent**:
   - 16-step SOP qualification, objection handling, Jamaica banking instructions, and Deriv broker link dispatch.
   - Live Phone Sync via `message_create` (anti-amnesia).
   - Fluid fallback scripts and anti-loop rules.
2. **Dashboard UI & Killswitch Tab**:
   - Live real-time memory rendering, phone directory, contact profiles, usage/pricing charts.
   - Instant-response Red/Green state toggles for individual chat shutdown and master global freeze.
3. **Chappa Module**:
   - Unified WSL PTY terminal bridge and 18 security tool definitions under `/chappa`.
4. **Antigravity Multi-Model Orchestrator**:
   - Core `antigravityOrchestrator.js` module for multi-model consensus and task deliberation.

### ⚠️ Half-Built / Needs Polish:
1. **Quantbot (Quantgent)**:
   - Live market data fetching (Binance) and chart vision confluence (`analyzeChartConfluence`) work, but backtesting, paper trading execution engine, and hard risk limits (stop-loss, daily max drawdown) are not yet implemented.
2. **Multi-Client Isolation**:
   - Multi-device switching exists via `switch_device` socket event, but concurrent multi-session architecture (running 3 clients simultaneously in separate workers) is not yet active.
3. **Gateway & Central Manager**:
   - Rate limits and guardrails exist in `guardrails.js`, but there is no centralized priority job queue (e.g., in-process queue or Redis) or unified `providers.yaml`/`routing.yaml` registry.

---

## 7. Risks & Quick Wins

### 🚨 Major Risks:
1. **RAM Constraints on Slow Laptop**:
   `whatsapp-web.js` spawns Chromium. Running 3 simultaneous WhatsApp clients in Chromium will consume ~1.5–2.5 GB RAM.
   *Mitigation*: Keep Chromium flags strictly trimmed (`--no-sandbox`, `--disable-gpu`, `--single-process` where possible) and explore Baileys (pure WebSocket, ~50MB RAM) if multi-client scalability becomes urgent.
2. **Unofficial WhatsApp Protocol**:
   Unofficial web sessions carry ban risks if message velocity is too high.
   *Mitigation*: Maintain humanized typing delays (1-3s), anti-spam rate caps, and never send bulk unsolicited messages.

### 💡 Quick Wins:
1. **Config-Driven Providers (`config/providers.yaml`)**:
   Decouple model calls so any bot can switch between OpenRouter, Gemini, and Ollama without code edits.
   *Status*: Ready for Stage 1B.
2. **Centralized Gateway Queue**:
   An in-process lightweight async priority queue with budget caps will protect the laptop and third-party API bills.
