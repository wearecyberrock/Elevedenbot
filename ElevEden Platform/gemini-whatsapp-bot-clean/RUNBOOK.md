# ELEVEDEN PLATFORM OPERATIONAL RUNBOOK (RUNBOOK.md)

**Platform Version**: v2.5+ (Stages 1A–1D Complete)  
**Host Architecture**: Windows 11 Laptop / Low-Resource Cloud VPS  

---

## 1. Quick Start & Stop

### Starting the Platform
```bash
# In project root:
node index.js
```
* **Dashboard URL**: `http://localhost:3000`
* **Chappa Terminal / OSINT HUD**: `http://localhost:3000/chappa`
* **Quantbot Radar**: `http://localhost:3000/quantgent`

### Stopping the Platform Cleanly
* Press `Ctrl + C` in the terminal.
* The clean shutdown hook will cleanly close headless Chromium, save memory, and **keep you logged in without losing WhatsApp auth**.

---

## 2. WhatsApp Session Management & Disaster Recovery

### Session Locations
* **Active Session Folders**: `sessions/default/` (Main BURMONTE sales line) and `sessions/phone_809/` (Chappa secondary line).
* **Automatic Rolling Backups**: `sessions_backup/` (automatically saved every 4 hours, keeping last 5).

### Restoring a Session after Crash or Corrupted Browser
If WhatsApp ever fails to load:
1. Stop the bot (`Ctrl + C`).
2. Run the restore command in PowerShell:
   ```powershell
   Copy-Item -Recurse -Force "sessions_backup/default_18764094380/*" "sessions/default/"
   ```
3. Restart: `node index.js`. Your login will be restored with **no QR code scan required**.

---

## 3. Multi-Bot Configuration & Routing

All systems are driven by YAML configurations under `config/`:
* `config/clients.yaml`: Manage active WhatsApp client phone numbers and RAM caps.
* `config/providers.yaml`: AI models list (OpenRouter free models prioritized for 0 cost).
* `config/routing.yaml`: Task classifier mappings (Sales -> BURMONTE, Tech -> Chappa, Math/Quant -> Quantbot).
* `config/limits.yaml`: Overload queue, concurrency limits (2 for laptop), and budget guards.
* `config/strategies/`: Quant trading strategies (e.g. `nzdcad_smc_swing.yaml`).
* `config/tools_catalog/`: Open-source tools catalog (e.g. `gods_eye_view.yaml`, `nmap.yaml`, `sublist3r.yaml`).

---

## 4. Quantbot Trading Safeguards & Micro-Account Rules

Quantbot runs on strict institutional risk parameters:
* **Starting Paper Balance**: `$20.00 USD`
* **Mandatory Stop-Loss**: Every order must have an explicit stop-loss, or the risk engine auto-rejects it.
* **Risk Limit**: Maximum 2% risk of account per trade ($0.40 on a $20 balance).
* **Daily Drawdown Halt**: If daily losses reach 5% ($1.00), trading halts for the day automatically.
* **Max Drawdown Halt**: If total drawdown reaches 15% ($3.00), trading halts until manual owner review.
* **Emergency Killswitch**: Available via dashboard button or calling `engine.setKillSwitch(true)`.
* **Trade Journal**: All filled and closed trades are recorded to `data/trade_journal.json`.

---

## 5. Chappa One-Click Website Launch & Privacy

* To publish a site without revealing identity:
  Chappa runs an automated privacy audit that strips local Windows file paths, personal phone numbers, and emails before publishing to Cloudflare Pages or local preview staging at `http://localhost:3000/sites/<site_id>/`.

---

## 6. Running Smoke Tests
Verify all subsystems in one command:
```bash
node tests/test_session_manager.js
node tests/test_client_registry.js
node tests/test_gateway_and_manager.js
node tests/test_chappa_deploy_and_catalog.js
node tests/test_quant_engine.js
```
All tests should output `ALL ACCEPTANCE TESTS PASSED!`.
