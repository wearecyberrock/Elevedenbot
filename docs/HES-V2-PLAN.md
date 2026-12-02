# HES V2 Plan — Real-Life Self-Maxing System & Android Sensor/Popup App

**Status:** Planned (2026-12-01) — ready for implementation.  
**Owner (Shakir):** Rebuild HES into a real-life **self-mastery, life-automation, and accountability OS** (looksmaxing, personality/social maxing, mind & body mastery, wealth, living journal + self-mirror) backed by a fresh **React Native + Kotlin Android app** (`wearecyberrock/hes-mobile`) that mines real phone data for Assimilis and delivers **dynamic, Assimilis-built over-app System popups**.

---

## Core Design Principles

1. **Real-life self-maxing, zero RPG fluff.** No pretend monster raids or fake item shops. Every quest, trial, stat, and insight ties directly to real-world transformation: **Looks & Body**, **Personality & Social**, **Mind & Focus**, and **Wealth & Life Automation**. Branding uses a clean bold **`HES`** monogram icon (no eye, no mascot).
2. **Real data in, real insight out (4 data sources).** Stop relying on manual self-reporting. Assimilis collects real behavioral data from **(a) HES Mobile** (Android app: screen time, websites/URLs, unlocks/bedtime, bank transaction notifications, Health Connect steps/sleep/workouts, GPS places), **(b) Assimilis Desktop PC sensor** (active window/browser tabs, idle/focus, late-night PC use), **(c) Gmail**, and **(d) WhatsApp**.
3. **Living Journal + Self-Mirror.** Any conversation with Assimilis about personal events, moods, social situations, wins, or slips is captured into a structured HES Journal (plus a full journal editor inside the `/hes` dashboard). Assimilis cross-references journal + phone/PC telemetry + money + sleep to surface brutal, actionable truths and auto-adjust your routines.
4. **Auto-Evolution & Self-Structuring Engine.** HES builds and rearranges itself around your evolving life. When Assimilis discovers a recurring real-life domain or habit (e.g., going to the gym, studying a course, skincare, social practice), it autonomously creates/updates a dedicated **Hermes skill** (`$HERMES_HOME/skills/hes-auto/<domain>/SKILL.md`), creates structured **HES trackers & domain data tables** (e.g., gym sets/reps/weights/PRs), schedules **calendar blocks & progressive recommendations** (e.g., next workout split), and **rearranges HES dashboard priorities & layout** to maximize your efficiency.
5. **Unignorable, live-coded System Popups (Phone + PC).** Alerts run across **all channels** — **Native Android over-app popup** + **Desktop PC Electron overlay** + **WhatsApp** + **Gmail** fallbacks. Overlays host a transparent WebView with a native JS bridge (`window.HES`) so Assimilis can dynamically generate and render *any* HTML/CSS/JS popup screen on the fly (both **soft confront** and **hard force-exit/lockout** modes), plus `<1s` offline reflex templates.
6. **100% Local-First — works with OR without a VPS.** Everything in Assimilis and HES runs locally on Desktop (`127.0.0.1` + optional LAN/Tailscale listener for `hes-mobile`) with zero VPS dependency, AND runs identically on a VPS when configured. Dedicated **HES Connection** sections in both Assimilis Desktop Settings and `/hes` make pairing phones/PCs a one-click flow.
7. **Strict personal privacy & safety guardrails.**
   - All data stays 100% on the owner's own Assimilis instance (never third-party analytics).
   - Password managers and banking login/PIN screens are excluded on-device and server-side from raw Accessibility/window capture (while bank *transaction notifications* still feed automatic spending tracking).
   - Raw granular phone/PC telemetry auto-prunes after **60 days**; daily summaries, pattern insights, evolved skills, and journal entries are kept forever.
   - Dynamic overlay HTML/JS is only accepted when authenticated/signed via paired device HMAC-SHA256.

---

## Phase 1 — HES Backend, Auto-Evolution, Unified Dashboard & Desktop Sensor (`Elevedenbot`) — DONE

### 1A. Dynamic Agent-Owned Class System (`organelle/hes/classes.json`, `engine.py`, `store.py`, `schema.py`, `agent.py`)
- [x] Retire hardcoded fantasy RPG classes (`Battle Mage`, `Paladin`, `Spellblade`, etc.); Day 1 starts plain (`Unproven`).
- [x] Add `{"op": "set_class", "name": "...", "reason": "..."}` op + class history so Assimilis dynamically assigns, promotes, or demotes real-life classes (`Trash`, `Bum`, `Beta`, `Poor Man`, `Grinder`, `Righteous Man`, `Alpha`, `Rich Man`, `Apex Man`, etc.) with transparent reasons.

### 1B. Living Journal & Self-Mirror (`organelle/hes/journal.py`, `mirror.py`, `store.py`, `controlplane/hes_api.py`)
- [x] Add SQLite table `hes_journal` + `{"op": "journal", ...}` + `GET/POST /v1/hes/journal` with automatic structured extraction (mood, energy, tags, triggers, people, lessons, life domains).
- [x] Build `organelle/hes/mirror.py` + `GET /v1/hes/mirror` cross-correlating Journal + Phone/PC Telemetry + Sleep + Spending + Training into trigger chains, time reality, blindspots, 2-minute Nightly Debrief, and Weekly Intel Report.

### 1C. Auto-Evolution & Self-Structuring Engine (`organelle/hes/evolution.py`, `store.py`, `schema.py`, `controlplane/hes_api.py`)
- [x] Add SQLite tables `hes_evolutions` & `hes_domain_records` + dynamic dashboard layout (`hes_layout`).
- [x] Build `organelle/hes/evolution.py`: detects recurring real-life activities/domains (e.g., `gym`, `looksmaxing`, `study`, `social`, or any custom domain) from journal/chat/telemetry and autonomously:
  1. Synthesizes/updates a real **Hermes skill** (`$HERMES_HOME/skills/hes-auto/<domain>/SKILL.md`).
  2. Creates/links structured **HES trackers & domain data storage** (e.g., gym workouts, sets/reps/weights/PRs).
  3. Generates **progressive recommendations & calendar workout/routine blocks**.
  4. **Rearranges HES dashboard priorities & track layout** for efficiency.
- [x] Expose `GET /v1/hes/evolution`, `POST /v1/hes/evolution/run`, `GET /v1/hes/evolution/<domain>`, `POST /v1/hes/evolution/<domain>/record`, `POST /v1/hes/layout`, plus `evolve_domain` & `domain_record` ops.

### 1D. Phone + Desktop PC Telemetry, Device Pairing, Reflex Rules & Live-Coded Popups (`organelle/hes/telemetry.py`, `popups.py`, `controlplane/hes_api.py`, `controlplane/api.py`, `server/api/desktop_gateway.py`)
- [x] Add device pairing (`hes_devices`, `GET /v1/hes/devices`, `POST /v1/hes/devices/pair`, `DELETE /v1/hes/devices/<id>`, `POST /v1/hes/devices/session`) with Bearer token auth & per-device HMAC-SHA256 popup signing — works identically on **local Desktop Assimilis (zero VPS)** and VPS.
- [x] Add `POST/GET /v1/hes/telemetry` (Phone + PC batches, sensitive-app scrubbing, automatic bank transaction notification parser -> `money.py`, auto-evolution signals, 60-day raw telemetry pruner with forever daily rollups).
- [x] Add synced reflex rules (`GET/POST /v1/hes/rules`, `DELETE /v1/hes/rules/<id>`) and real-time trigger + HMAC-signed live-coded popup queue (`POST /v1/hes/trigger`, `GET/POST /v1/hes/popups`, `POST /v1/hes/popups/<id>/action`).
- [x] Add `GET /v1/hes/alert-health` covering Android App, Desktop Overlay, WhatsApp, and Gmail channels.

### 1E. Hermes / Assimilis Agent Plugin (`server/hermes-plugins/hes_system/`)
- [x] Add bundled `hes_system` Hermes plugin with tools: `hes_read_telemetry`, `hes_read_journal`, `hes_write_journal`, `hes_get_mirror`, `hes_set_class`, `hes_manage_rules`, `hes_create_quest_or_trial`, `hes_evolve_domain`, `hes_log_domain_record`, `hes_push_popup`.
- [x] Enable `hes_system` everywhere (`desktop/main.js`, `start.sh`, `deploy/vps/deploy.sh`) and pass `ASSIMILIS_HES_DIR` in `desktop/lib/localserver.js`.

### 1F. Bold `HES` Icon, Unified `/hes` Dashboard & Desktop PC Sensor + HES Connection Settings
- [x] Replace `hes-icon.svg` (and `hes-192.png` / `hes-512.png`) with clean bold **`HES`** monogram icon (zero eye).
- [x] Upgrade `/hes` (`server/deployment/hes.html`, `hes.js`, `hes.css`) with dynamic class + reason, **Journal & Mirror**, **Telemetry & Reality**, **Auto-Evolution** (skills, gym/domain logger, recommendations, layout ordering), **Rules & Live Popups**, and **Connect HES** (1-click local LAN/Tailscale + VPS pairing, device management, alert-health).
- [x] Add **Desktop PC Telemetry Sensor & Local Electron Popup Overlay** (`desktop/lib/hes_sensor.js`, `desktop/main.js`) + **HES Connection** section in Desktop Settings (`desktop/app/setup.html`, `setup.js`, `preload.js`) so everything works 100% locally with no VPS.

---

## Phase 2 — Thin Native React Native + Kotlin Android App (`wearecyberrock/hes-mobile`)

**Architecture decision:** Do **not** duplicate the full HES dashboard UI in React Native. The Android app is a **lean native sensor, alarm, and live-popup engine** that displays your live VPS/Desktop `/hes` dashboard inside an authenticated WebView whenever online (with a tiny offline summary + journal queue when offline).

### 2A. Clean Slate & Project Setup
- [ ] Remove legacy Flutter code (`lib/`, `pubspec.yaml`, old `android/`, old workflows) from `wearecyberrock/hes-mobile`.
- [ ] Initialize a clean **React Native (bare / Expo Prebuild) + TypeScript + Kotlin** Android project (`com.assimilis.hes`), built into a sideloadable **ARM64 APK** via GitHub Actions (auto-served through `wearecyberrock/agentsar`).
- [ ] Implement **Connection & Pairing Layer** supporting **both** VPS (`https://elevedenbot.tech`) and Desktop Assimilis (LAN / Tailscale / relay) with device token / QR pairing, HMAC payload verification, and offline queue retry.

### 2B. Native Kotlin Sensor & Daemon Modules (`android/app/src/main/java/com/assimilis/hes/`)
- [ ] **`HesForegroundService.kt`:** persistent low-power foreground daemon maintaining WebSocket connection to Assimilis, 5–15 min telemetry batch sync, exact alarm scheduling (`SCHEDULE_EXACT_ALARM`), and boot auto-restart (`RECEIVE_BOOT_COMPLETED`).
- [ ] **`HesAccessibilityService.kt`:**
  - Watches active foreground app package & browser URL bar across Chrome, Brave, Edge, Firefox, Samsung Internet, and Opera.
  - Enforces a built-in **sensitive-app exclusion list** (password managers, banking login/PIN screens) so credentials are never read or transmitted.
  - Evaluates synced reflex rules locally in **<1 second** (even offline).
  - In **hard mode**, executes `GLOBAL_ACTION_HOME` / `GLOBAL_ACTION_BACK` to immediately exit the offending app or tab and launches `HesOverlayService`.
- [ ] **`HesUsageStatsModule.kt`:** `UsageStatsManager` collector for per-app screen time, launch frequency, screen unlock/lock timestamps, and late-night phone usage.
- [ ] **`HesNotificationListener.kt`:** `NotificationListenerService` capturing notification metadata and routing bank/spending alert text directly to HES money tracking (works even when Gmail/WhatsApp fail).
- [ ] **`HesHealthLocationModule.kt`:** Health Connect (steps, sleep sessions, workouts), hardware step counter, geofences for saved places (Home, Gym, Campus, Work), and Wi-Fi/battery context.

### 2C. Dynamic Assimilis WebView Overlay (`HesOverlayService.kt`)
- [ ] Draws a frameless, transparent Android `SYSTEM_ALERT_WINDOW` overlay above all apps and over the lock screen (`FLAG_SHOW_WHEN_LOCKED` / full-screen alarm intent when critical).
- [ ] Hosts a sandboxed Android `WebView` rendering **live-coded Assimilis HTML/CSS/JS** (verified via paired HMAC signature; zero hardcoded popup UI required, plus a fast built-in offline reflex fallback for instant <1s catches).
- [ ] Exposes a clean native JS bridge (`window.HES`):
  - `acceptQuest(id)`, `completeQuest(id)`, `logEvent(module, qty, note)`, `saveJournal(text, mood)`
  - `closeTargetApp()`, `snooze(minutes)`, `dismiss()`, `playAlarm(kind)`, `vibrate(pattern)`, `getContext()`
- [ ] Supports both modes per popup:
  - **Soft mode:** interrupts over the current app with alarm/chime + custom Assimilis screen; user taps Acknowledge / Accept / Dismiss.
  - **Hard mode:** force-exits the offending app/tab and holds a System cooldown/quest screen for `lock_seconds` (with a deliberate emergency escape hatch so the phone is never bricked).

### 2D. 3 Minimal React Native Tabs (Zero Duplicated Dashboard Code)
- [ ] **Tab 1 — HES Live (Server-Driven WebView):** opens your paired VPS or Desktop `/hes` dashboard directly (showing all stats, dynamic class, mined phone telemetry, journal, Self-Mirror, money, and quests in one always-up-to-date UI), with a lightweight cached offline card when there is no connection.
- [ ] **Tab 2 — Quick Journal & Rules (Offline-Capable):** 1-tap voice or text journal (queues offline and syncs automatically) + view/toggle synced local reflex rules + **Test Popup** button.
- [ ] **Tab 3 — Sensors & Link:** guided Android permissions wizard (Draw Over Apps, Accessibility, Usage Access, Notification Access, Unrestricted Battery, Health Connect, Location), live sensor heartbeat, and VPS / Desktop Assimilis pairing switcher.

---

## Phase 3 — Verification & Rollout

- [ ] **Backend tests (`organelle/hes/tests/` & `controlplane/tests/`):**
  - Journal extraction & auto-adaptation ops, Mirror correlation outputs, telemetry ingestion, 60-day raw telemetry pruner, signed dynamic popup dispatch/action loop, WhatsApp & Gmail fallback health checks.
- [ ] **Android CI & Device Verification (`wearecyberrock/hes-mobile`):**
  - Green GitHub Actions ARM64 APK build published to releases and downloadable from Agentsar.
  - Real-device checklist:
    1. Permissions wizard grants all Android capabilities cleanly.
    2. Opening a watched domain in Chrome triggers the System overlay in **<1s** (soft mode confronts; hard mode force-exits Chrome and holds cooldown).
    3. Assimilis sends a custom HTML/CSS/JS popup via `hes_push_popup` and button taps inside the WebView update HES state.
    4. Bank notification on phone logs spending in HES automatically with Gmail off.
    5. Works cleanly paired to **VPS (`elevedenbot.tech`)** AND paired to **Desktop Assimilis**.
    6. WhatsApp and Gmail fallbacks fire when Android app is offline/unreachable.
