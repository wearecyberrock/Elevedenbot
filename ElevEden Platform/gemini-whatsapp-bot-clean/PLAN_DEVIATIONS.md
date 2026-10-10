# PLAN DEVIATIONS & CODEBASE ADAPTATIONS

**Document Date**: October 8, 2026  
**Auditor & Builder**: Antigravity  
**Reference Plan**: MASTER PLAN: BURMONTE / CHAPPA / QUANTBOT MULTI-BOT PLATFORM  

---

This document tracks all pragmatic adaptations made between the Master Plan assumptions and the live codebase realities discovered during the Stage 0 Audit.

---

### Deviation 1: Retaining `whatsapp-web.js` vs Rewriting to Baileys for Stage 1
* **Plan Assumption**: Plan notes either Baileys or whatsapp-web.js.
* **Codebase Reality**: The production system currently runs `whatsapp-web.js` (Puppeteer + Chromium) with established, working session profiles in `sessions/` and `sessions_backup/` (`default` and `phone_809`).
* **Decision**: We will **NOT** rewrite the WhatsApp socket layer to Baileys in Stage 1. Doing so would invalidate the owner's active phone session and require a fresh QR rescan. Instead, we implement the persistent auth hardening, auto-reconnect backoff, session backup rotators, and watchdog timers on the proven `whatsapp-web.js` architecture. (Baileys remains an option for Stage 2 VPS deployment if RAM demands it).

---

### Deviation 2: Building Upon Existing `quantgent` Engine
* **Plan Assumption**: Evaluate whether to start an engine from scratch or wrap Freqtrade.
* **Codebase Reality**: The repository already possesses an active quantitative engine under `modules/quantgent/quantgentEngine.js` with live Binance klines, Deriv synthetic estimators, Gemini Vision confluence, and `tradingview_webhook.js`.
* **Decision**: Instead of discarding existing code, we enhance `modules/quantgent`:
  1. Add `ccxt` for live multi-exchange OHLCV data.
  2. Implement an in-process backtester (RSI, Moving Average Crossover, SMC breakouts).
  3. Implement an air-gapped Paper Trading execution mode with hardcoded stop-loss and daily drawdown halts.

---

### Deviation 3: In-Process Priority Queue for Stage 1 (No Redis Daemon on Laptop)
* **Plan Assumption**: Redis + BullMQ for task queueing.
* **Codebase Reality**: The host is a single developer Windows 11 laptop without a running Redis server. Installing and maintaining Redis locally adds unnecessary memory overhead to a slow machine.
* **Decision**: Build an in-process TypeScript/JavaScript priority queue with rate-limiting and token budget guards for Stage 1. Design it with an identical interface so it seamlessly swaps to Redis + BullMQ when deployed to Docker in Stage 2.

---

### Deviation 4: Chappa PTY & Web Builder Fusion
* **Plan Assumption**: Chappa as a standalone tech bot with website builder and tool catalog.
* **Codebase Reality**: Chappa is already integrated as an Express router under `modules/chappa-bot`, complete with Ubuntu WSL PTY terminal streaming and 18 security tool specs.
* **Decision**: We will extend the existing `modules/chappa-bot` router to host the Cloudflare Pages one-click deployment pipeline, privacy sanitization scanner, and the `/config/tools_catalog/` browser.

---

### Deviation 5: Secret Sanitization & `.env.example`
* **Plan Requirement**: All secrets in `.env`, provide `.env.example`.
* **Action**: Create `.env.example` with sanitized placeholders (`YOUR_GEMINI_KEY`, `YOUR_OPENAI_KEY`, etc.) and ensure no production secrets are tracked in Git.
