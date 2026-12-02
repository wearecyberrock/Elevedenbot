# HES V2 Plan — Real-Life Self-Maxing System & Android Sensor/Popup App

**Status:** Planned (2026-12-01) — ready for implementation.  
**Owner (Shakir):** Rebuild HES into a real-life **self-mastery, life-automation, and accountability OS** (looksmaxing, personality/social maxing, mind & body mastery, wealth, living journal + self-mirror) backed by a fresh **React Native + Kotlin Android app** (`wearecyberrock/hes-mobile`) that mines real phone data for Assimilis and delivers **dynamic, Assimilis-built over-app System popups**.

---

## Core Design Principles

1. **Real-life self-maxing, zero RPG fluff.** No pretend monster raids or fake item shops. Every quest, trial, stat, and insight ties directly to real-world transformation: **Looks & Body**, **Personality & Social**, **Mind & Focus**, and **Wealth & Life Automation**.
2. **Real data in, real insight out.** Stop relying on manual self-reporting. The Android app continuously mines real behavioral telemetry (screen time, websites/URLs visited, unlocks/bedtime, notifications/bank alerts, steps/sleep/workouts, places/geofences) so Assimilis sees reality and adapts automatically.
3. **Living Journal + Self-Mirror.** Any conversation with Assimilis about personal events, moods, social situations, wins, or slips is captured into a structured HES Journal. Assimilis cross-references journal + phone telemetry + money + sleep to tell you brutal, actionable truths about your own patterns and auto-adjust your quests and routines.
4. **Unignorable, non-hardcoded System Popups.** Alerts run across **all channels** — **Native Android over-app popup (primary)** + **WhatsApp** + **Gmail** (fixed & maintained as reliable fallbacks). The Android overlay is a transparent WebView with a native JS bridge so Assimilis can dynamically generate and render *any* HTML/CSS/JS popup screen on the fly (both **soft confront** and **hard force-exit/lockout** modes).
5. **Works with BOTH VPS and Desktop Assimilis.** `hes-mobile` pairs with any Assimilis V2/V3 instance (VPS `elevedenbot.tech`, Desktop Assimilis over LAN/Tailscale/relay, or switching between them) using an authenticated device token.
6. **Strict personal privacy & safety guardrails.**
   - All data stays 100% on the owner's own Assimilis instance (never third-party analytics).
   - Password managers and banking login/PIN screens are excluded on-device from raw Accessibility capture (while bank *transaction notifications* still feed automatic spending tracking).
   - Raw granular phone telemetry auto-prunes after **60 days**; daily summaries, pattern insights, and journal entries are kept forever.
   - Dynamic overlay HTML/JS is only accepted when authenticated/signed by the user's paired Assimilis instance.

---

## Phase 1 — HES Backend Upgrades (`Elevedenbot`)

### 1A. Living Journal & Auto-Adaptation (`organelle/hes/journal.py`, `store.py`, `agent.py`)
- [ ] Add SQLite table `hes_journal` (`id, user_id, at, source, raw_text, summary, mood, energy, tags_json, triggers_json, people_json, lessons_json, adapted_ops_json`).
- [ ] Add `{"op": "journal", ...}` to [organelle/hes/agent.py](../organelle/hes/agent.py) so talking to Assimilis naturally (in HES or regular Assimilis chat, voice or text) automatically logs personal events and adapts active tracks/habits/quests without manual form entry.
- [ ] Add authenticated API routes in [controlplane/hes_api.py](../controlplane/hes_api.py):
  - `GET /v1/hes/journal` (list/search/filter entries)
  - `POST /v1/hes/journal` (log text/voice entry + optional auto-extract)
  - `GET /v1/hes/mirror` (Self-Mirror analytics, correlations, blindspots, weekly Intel Report)

### 1B. Self-Mirror & Pattern Correlation Engine (`organelle/hes/mirror.py`)
- [ ] Build deterministic + AI-assisted correlation analyzer across **Journal + Phone Telemetry + Sleep + Spending + Training**:
  - Trigger chains (e.g., late-night scrolling → short sleep → skipped training / higher food spending).
  - Real time-use breakdown (productive vs distraction hours, worst distraction windows, top time-sink apps/domains).
  - Social/mood correlations (what days/habits correlate with highest confidence, composure, and output).
- [ ] Automated **2-minute Nightly Debrief** prompt and **Weekly Sunday Intel Report** with concrete 1–2 rule/quest adjustments for the coming week.

### 1C. Real-Life Maxing Tracks & Trials (`organelle/hes/modules/`, `missions.py`)
- [ ] Add modular, opt-in **Self-Maxing Tracks** (any area can be added/adapted dynamically by Assimilis):
  - **Looksmaxing & Body:** sleep consistency, progressive training, hydration & protein, AM/PM skincare routine, grooming/haircut cycle reminders, posture/body-comp logs, optional private weekly progress check-in photos (stored locally on the user's Assimilis only).
  - **Personality & Social Maxing:** daily social reps (initiate a conversation, eye contact, voice call > texting), writing & articulation clarity (existing `writing`/`vocabulary` sensors), emotional composure from journal logs, kept promises.
  - **Mind & Focus Maxing:** verified deep-work blocks (phone locked/untouched or productive apps only), study/coding/reading hours, doomscroll caps, anti-AI-dependency (`teach_mode`).
  - **Wealth & Life Automation:** auto-captured spending from **Android bank notifications** + Gmail + manual, budgets, class/appointment prep, daily briefing.
- [ ] **Dynamic Agent-Owned Class / Archetype System (`organelle/hes/store.py`, `agent.py`, `classes.json`):**
  - **No hardcoded fantasy RPG list** (`Battle Mage`, `Paladin`, `Spellblade`, etc. retired) — and no rigid hardcoded class table either.
  - Day 1 starts plain (`Unproven`), and Assimilis gets a `{"op": "set_class", "name": "...", "reason": "..."}` op + Hermes tool so **Assimilis dynamically assigns, promotes, or demotes your real-life Class/Title** based on your actual behavior, values, discipline, faith/integrity, physique, social reps, and wealth (e.g., `Trash`, `Bum`, `Beta`, `Poor Man`, `Drifter` when slipping; `Grinder`, `Working Man`, `Righteous Man`, `Alpha`, `Rich Man`, `Scholar`, etc. when earned — with a clear explanation of *why* it changed).
- [ ] Replace generic RPG flavor with **Real-Life Trials & Sudden Quests**:
  - **Trials:** multi-day lock-in challenges (e.g., *7-Day Clean / Zero-Porn Lock-In*, *Exam Week Sprint*, *30-Day Skincare + Sleep Stack*, *Social Confidence 14-Day Streak*).
  - **Sudden / Emergency Quests:** triggered in real time by phone reflexes (e.g., adult site opened, binge cap hit, missed bedtime) with live countdowns and real stat/streak consequences.

### 1D. Phone Telemetry, Reflex Rules & Dynamic Popup Dispatch (`organelle/hes/telemetry.py`, `popups.py`, `controlplane/hes_api.py`)
- [ ] **Telemetry ingestion (`POST /v1/hes/telemetry`):**
  - Accepts batched 5–15 min summaries + event records: app usage minutes, visited browser domains/titles, screen unlock/lock & bedtime events, notification metadata & parsed bank transaction alerts, Health Connect steps/sleep/workouts, geofence place durations (Home, Gym, Campus, Work), battery/Wi-Fi context.
  - Feeds existing HES modules automatically (sleep inference from real screen-off + Health Connect, workout/gym verification, automatic spending from bank notifications, focus/distraction scoring).
  - Displayed directly inside the **one `/hes` dashboard** (on VPS, Desktop, and inside the Android app's live WebView tab — zero duplicated dashboard code).
  - Scheduled pruner deletes raw granular telemetry rows older than **60 days** while preserving daily aggregates, stats, and journal forever.
- [ ] **Synced Reflex Rules (`GET /v1/hes/rules`, `POST /v1/hes/rules`):**
  - Rules synced down to the phone for **<1 second offline-capable triggers**: watched/blocked domains (e.g., adult sites), per-app daily/session limits (TikTok, IG, YouTube Shorts, X), bedtime lockouts, place triggers, severity (`soft` vs `hard`), cooldown, and fallback offline popup template.
- [ ] **Real-Time Trigger & Live-Coded Popup Queue (`POST /v1/hes/trigger`, `GET /v1/hes/popups`, `WS /v1/hes/stream`, `POST /v1/hes/popups/<id>/action`):**
  - When a phone reflex fires, the app flashes an immediate local System popup **and** hits `POST /v1/hes/trigger` so Assimilis can immediately live-code and push back a custom HTML/CSS/JS popup or emergency quest.
  - Popup payload carries: `id`, `mode` (`"soft"` | `"hard"`), `force_exit_app` (bool), `lock_seconds` (int), `sound`, `vibrate`, `expires_at`, `html` (live-coded HTML/CSS/JS written by Assimilis or filled from reusable starter templates), `fallback_text`, and HMAC signature verified against the paired device secret.
  - User actions inside the popup (`accept_quest`, `complete`, `log_event`, `journal`, `dismiss`, `snooze`) post back to `POST /v1/hes/popups/<id>/action` and update HES state immediately.

### 1E. All Alert Channels Reliable (Android Primary + WhatsApp & Gmail Fallbacks)
- [ ] **Primary:** Native Android app via persistent WebSocket + Foreground Service + Exact Alarms + Draw-Over-Apps popup.
- [ ] **WhatsApp fallback:** Expose `GET /v1/wahgwan/alert-health` badge on `/wahgwan`, keep QR reconnect visibility clear, and retain retry logic.
- [ ] **Gmail fallback:** Verify `ASSIMILIS_HES_ALERT_EMAIL` + Google Bridge health in `alert-health` and escalate unacknowledged critical alarms cleanly.

### 1F. Hermes / Assimilis Agent Tools (`server/hermes-plugins/hes_system/`)
- [ ] Add native Hermes plugin tools so Assimilis can inspect your life and drive the System directly:
  - `hes_read_telemetry` (screen time, domains, sleep, steps, places, triggers)
  - `hes_read_journal` & `hes_write_journal`
  - `hes_get_mirror` (patterns, blindspots, weekly intel)
  - `hes_set_class` (dynamically assign/promote/demote real-life class & reason)
  - `hes_manage_rules` (add/edit/pause phone reflex rules and limits)
  - `hes_create_quest_or_trial` (issue dailies, side quests, sudden quests, trials)
  - `hes_push_popup` (live-code and push custom HTML/CSS/JS System popup screens to the phone in `soft` or `hard` mode)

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
