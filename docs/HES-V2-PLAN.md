# HES V2 Plan — Real-Life Self-Maxing System & Android Sensor/Popup App

**Status:** Implemented & Verified (2026-12-02) — Phase 1 (`Elevedenbot`), Phase 1G (Fish Audio JARVIS Voice & Popup Talk-Back), and Phase 2 (`wearecyberrock/hes-mobile`) complete; real-device checklist ready for Shakir.  
**Owner (Shakir):** Rebuild HES into a real-life **self-mastery, life-automation, and accountability OS** (looksmaxing, personality/social maxing, mind & body mastery, wealth, living journal + self-mirror, Auto-Evolution, Fish Audio JARVIS voice + Popup Talk-Back) backed by a fresh native **Kotlin Android app** (`wearecyberrock/hes-mobile`) that mines real phone data for Assimilis (100% local-first Desktop or optional VPS) and delivers **dynamic, Assimilis-built over-app System popups**.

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

### 1G. Fish Audio JARVIS Voice & Popup Talk-Back (`organelle/hes/voice.py`, `popups.py`, `controlplane/hes_api.py`, `hes.js`, `desktop/main.js`)
- [x] Add Fish Audio **JARVIS-first** TTS (`e13fa398a7f445a685316a3de6089ce7`), Edge `en-GB-RyanNeural` fallback, and offline device TTS fallback (`GET /v1/hes/voice/status`, `POST /v1/hes/voice/speak`).
- [x] Add **Popup Talk-Back** (`POST /v1/hes/voice/reply`) routing spoken or typed replies directly to the connected local Desktop or VPS Assimilis AI model with live HES context, automatically snoozing/resolving popups or logging to Living Journal, and speaking JARVIS's reply aloud.
- [x] Sync Desktop Fish Audio key into the local server vault (`syncDesktopFishKeyToLocalVault`), wire `window.HES.speak` + `window.HES.sendVoiceReply` in Electron popups, and add the lightweight **Talk to JARVIS (Fish Audio)** bar in `/hes`.

---

## Phase 2 — Native Kotlin Android App (`wearecyberrock/hes-mobile`) — DONE

**Architecture decision:** Do **not** duplicate the full HES dashboard UI in the Android shell. The Android app is a **lean native Kotlin sensor, alarm, voice, and live-popup engine** (`com.assimilis.hes`) that displays your live Desktop or VPS `/hes` dashboard inside an authenticated WebView whenever online (with an offline journal + JARVIS voice/rules tab when offline).

### 2A. Clean Slate & Project Setup
- [x] Remove legacy Flutter code (`lib/`, `pubspec.yaml`, old `android/`, old workflows) from `wearecyberrock/hes-mobile`.
- [x] Initialize a clean native Kotlin Android project (`com.assimilis.hes`) with bold **`HES`** launcher icons, built into a signed sideloadable **ARM64 APK** via GitHub Actions (auto-served through `wearecyberrock/agentsar`).
- [x] Implement **Connection & Pairing Layer** supporting **both** local Desktop Assimilis (LAN / Tailscale) and optional VPS (`https://elevedenbot.tech`) with 1-paste Pairing Bundle JSON, primary->fallback failover, HMAC-SHA256 payload verification, and offline queue retry.

### 2B. Native Kotlin Sensor & Daemon Modules (`android/app/src/main/java/com/assimilis/hes/`)
- [x] **`HesForegroundService.kt`:** persistent low-power foreground daemon syncing UsageStats, Accessibility URLs, bank notifications, offline journals, polling signed live-coded popups, and auto-restarting on boot (`HesBootReceiver.kt`).
- [x] **`HesAccessibilityService.kt`:** watches active foreground app package & browser URL bar across major browsers, enforces built-in **sensitive-app exclusion** (password managers, bank logins), evaluates synced reflex rules locally in **<1 second** offline, and executes `GLOBAL_ACTION_HOME` hard exit in hard mode.
- [x] **`HesUsageCollector.kt`:** `UsageStatsManager` collector for per-app screen time and late-night usage.
- [x] **`HesNotificationListener.kt`:** `NotificationListenerService` capturing bank/spending alerts directly into HES Money while skipping OTP/2FA codes.
- [x] **`HesVoicePlayer.kt`:** Fish Audio JARVIS MP3 playback (`MediaPlayer`) with automatic Android `Locale.UK` offline `TextToSpeech` fallback.

### 2C. Dynamic Assimilis WebView Overlay (`HesOverlayService.kt`)
- [x] Draws a frameless, transparent Android `SYSTEM_ALERT_WINDOW` overlay above all apps hosting a sandboxed WebView rendering HMAC-verified live-coded Assimilis HTML/CSS/JS (plus instant `<1s` offline reflex fallback).
- [x] Exposes native `window.HES` bridge: `speak`, `sendVoiceReply`, `startVoiceReply`, `sendAction`, `saveJournal`, `dismiss`.
- [x] Supports both **soft** (confront + talk back) and **hard** (force-exit + cooldown timer + 5-tap emergency escape) modes.

### 2D. 3 Minimal Tabs (Zero Duplicated Dashboard Code)
- [x] **Tab 1 — HES Live (Server-Driven WebView):** authenticated `/hes` dashboard from paired Desktop or VPS.
- [x] **Tab 2 — Journal & Rules (Offline-Capable):** **Talk to JARVIS (Fish Audio)** mic/text card + offline quick journal queue + synced local reflex rules + Soft/Hard Test Popup triggers.
- [x] **Tab 3 — Sensors & Link:** guided Android permissions wizard (Draw Over Apps, Accessibility, Usage Access, Notification Access, Unrestricted Battery, Microphone/Notifications/Steps/Location) + 1-paste Pairing JSON.

---

## Phase 3 — Verification & Rollout

- [x] **Backend & Desktop tests (`organelle/hes/tests/`, `controlplane/tests/`, `desktop/test/`):**
  - Journal extraction, Mirror correlation, Auto-Evolution (Hermes skill + trackers + gym workout + layout), telemetry ingestion & 60-day raw pruner, bank parser, signed popup dispatch/action loop, Fish Audio JARVIS voice & Popup Talk-Back, WhatsApp/Gmail alert health.
- [x] **Android CI & Release (`wearecyberrock/hes-mobile` + `wearecyberrock/agentsar`):**
  - Green GitHub Actions unit tests + signed ARM64 APK published to GitHub Releases and listed in Agentsar.
- [ ] **Real-device checklist (Waiting on Shakir — requires physical Android phone & optional Fish Audio key):**
  1. Paste Fish Audio API key in Assimilis Desktop Settings (or Voice Studio) to enable live JARVIS Fish Audio voice (Edge/offline TTS works out of the box without a key).
  2. Install latest `hes-mobile` ARM64 APK from Agentsar/GitHub Releases, complete Tab 3 permissions wizard, and paste Pairing JSON from Desktop `/hes#connect` (or VPS).
  3. Confirm watched URL/app triggers live-coded System overlay in `<1s`, JARVIS speaks aloud, and Talk to JARVIS replies & updates HES.
  4. Confirm bank notification logs spending automatically and Desktop PC sensor logs active window locally.
  5. If also using VPS, run `deploy/vps/deploy.sh` on the server to pull `main`.

