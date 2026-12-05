# HES HELPER PLAN — Assimilis V4 Communication & HES Manhwa Mobile System Blueprint

**Audience:** External / companion coding agents building the **HES (Human Efficiency System) Mobile App — Manhwa "System" Edition** and integrating it with Assimilis V4.  
**Live Server Origin:** `https://elevedenbot.tech` (VPS) · Local Desktop zero-VPS LAN/Tailscale mode supported out of the box (`GET /assimilis-api/v1/hes/connection-info`).  
**Date:** 2026-12-05

---

## 1. Executive Architecture Overview

**HES (Human Efficiency System)** is Assimilis's manhwa-style real-life "System" (inspired by Solo Leveling / progression-system manhwa): Ranks `E → SSS`, Level/XP/AP/Coins, 5 stat branches (`flesh`, `mind`, `spirit`, `skills`, `materials`), Daily/Weekly/Side/Hidden Quests, Penalty Zones, dynamic agent-created tracker Modules, HMAC-signed System Popups, Voice Talk-Back (Fish Audio JARVIS), and Money/Calendar/Journal/Evolution engines.

What makes HES truly alive on mobile is **Assimilis's 5-channel Communication Fabric**:

```mermaid
flowchart TB
    Mobile["HES Mobile App (Manhwa System UI + Sensors + Overlay Popups)"]
    PhoneLink["Phone Direct Link (DAOP 6.4 E2EE)<br/>/assimilis-link/api/phone-link<br/>Bearer aphn_... (X25519 + AES-256-GCM)"]
    HesApi["HES V2 Mobile & Web API<br/>/assimilis-api/v1/hes/*<br/>Bearer hes_... or Session Cookie"]
    AgentBus["External Agent Communication Bus<br/>/api/public/agent-bus/inbound<br/>Bearer asm_bus_..."]
    GDrive["Google Drive Shared Memory<br/>/api/memory/gdrive<br/>assimilis://memory/cloud/*"]
    WhaGwan["Wha Gwan (WhatsApp Linked Line + AI Calls)<br/>assimilis-wahgwan-link + assimilis-send spool"]
    Gmail["Gmail / Google Bridge (Apps Script)<br/>assimilis-hes-gmail.timer (30m) + Bridge Actions"]
    Core["Assimilis V4 Core (Hermes Manager + 8 Agent Pods + Obsidian Vault)"]

    Mobile <-->|"Stats, Quests, Telemetry, Popups, Voice, Push"| HesApi
    Mobile <-->|"E2EE Device Actions, Kill Switch, Caps"| PhoneLink
    Mobile <-->|"Cross-Agent Text/Command/Media + Peer Relay"| AgentBus
    Mobile <-->|"Shared Notes, Media, Offline Sync"| GDrive
    HesApi <--> Core
    PhoneLink <--> Core
    AgentBus <--> Core
    GDrive <--> Core
    WhaGwan <-->|"Self-Chat [HES] Commands, Pings, Passive Sensors"| HesApi
    WhaGwan <-->|"WhatsApp Outbound/Inbound"| Core
    Gmail <-->|"Bank Alerts, Receipts, Calendar, Drive, Mail"| HesApi
```

**Core Principle:** The HES mobile app does **not** reinvent backend logic, parsers, WhatsApp bridges, or Gmail scrapers. Every single communication rail below is **already implemented and running in Assimilis V4**. The mobile app plugs straight into these contracts.

---

## 2. External Agent Communication System (How Agents Talk Across Nodes & Apps)

**Source:** `server/api/agent_messenger.py`, `server/api/agent_delegation.py`, `server/api/world_external.py`, `server/api/routes.py`

### 2.1 Peer-to-Peer Agent Bus (`agent_messenger.py`)
Connects internal Assimilis agents (`hermes`, `opencode`, `t3code`, `opendesign`, `openmausbot`, `botkit`, `bothq`, `companion`) AND external Assimilis installs or external agent services (Desktop ↔ VPS ↔ Mobile/HES Helper Agent) via text, commands, and media attachments.

- **Addressing:**
  - Internal agent: `"hermes"`, `"opencode"`, `"agent:companion"`, etc.
  - External peer: `"peer:<peer_id>"` or `"peer:<peer_id>/<agent_id>"`
- **Authentication (Inbound from External Agent → Assimilis):**
  - Endpoint: `POST https://elevedenbot.tech/api/public/agent-bus/inbound`
  - Header: `Authorization: Bearer asm_bus_<40-hex-chars>` (or `X-Assimilis-Bus-Token: asm_bus_...`)
  - Owner retrieves/rotates the node's inbound token via:
    - `GET /api/agent-bus/token` (owner-authenticated)
    - `POST /api/agent-bus/peers` with `{"op": "rotate_token"}`
- **Owner Management Endpoints (authenticated + `X-Hermes-CSRF-Token`):**
  - `GET /api/agent-bus/messages?thread_id=&agent=&limit=80` — Node ID, paired peers (masked tokens), recent 300 messages, delegatable agents.
  - `POST /api/agent-bus/peers` — `op`: `"add"` | `"update"` | `"remove"` | `"ping"` | `"rotate_token"` | `"set_node_id"`.
  - `POST /api/agent-bus/send` — Send text/command/media to any internal agent or paired `peer:<id>/<agent>`.
- **Inbound Wire Payload (`POST /api/public/agent-bus/inbound`):**
  ```json
  {
    "from_node": "hes-mobile-agent",
    "from_agent": "hes-helper",
    "to_agent": "hermes",
    "kind": "text",
    "text": "User completed emergency reset quest; log 20 pushups and send congrats on Wha Gwan.",
    "media": [
      {
        "name": "quest-proof.jpg",
        "mime": "image/jpeg",
        "url": "https://...",
        "drive_file_id": "optional-gdrive-id",
        "size": 124500
      }
    ],
    "thread_id": "thr-hes-daily-20261205",
    "auto_reply": true,
    "context": "Platform: Android · Rank: D · Level: 7"
  }
  ```
  - **Ping health check:** Send `{"kind": "ping", "from_node": "hes-mobile-agent"}` → returns `{"ok": true, "pong": true, "node_id": "...", "ts": "..."}`.
  - **Response (`200 OK`):**
    ```json
    {
      "ok": true,
      "message_id": "msg-a1b2c3d4e5",
      "reply": "Logged 20 push-ups (+20 XP) and notified via Wha Gwan.",
      "reply_meta": {
        "delegation_id": "del_...",
        "model_used": "...",
        "duration_ms": 2150
      },
      "error": ""
    }
    ```
  - **Cross-Node Google Drive Handoff Mirror:** Setting `"save_to_gdrive": true` on `POST /api/agent-bus/send` automatically archives the handoff message into the shared Google Drive folder under `handoffs/` so offline or disconnected agents can pick it up asynchronously.
  - **Payload Limit:** Up to `20 MB` on `/api/public/agent-bus/inbound`; up to `8` media attachments per message.

### 2.2 Multi-Agent Orchestration & Live SSE Bus (`agent_delegation.py`)
For real-time streaming of agent reasoning, tool status, and delegation beams:
- `GET /api/agents/delegation/state` — Snapshot of active Manager, 8 agent pods, recent runs, timeline, HITL airlock items, and Emergency Kill Switch state.
- `GET /api/agents/delegation/stream` — Live Server-Sent Events (`snapshot`, `run.started`, `manager.plan`, `agent.status`, `agent.thought`, `agent.delta`, `handoff.peer`, `memory.access`, `airlock.requested`, `system.emergency_stop`).
- `POST /api/agents/delegation/run` — Start a manager-led multi-agent run (`{"prompt": "...", "manager": "hermes", "agents": ["..."], "wait": false}`). Returns `423 Locked` if Emergency Kill Switch is active.
- `POST /api/agents/delegation/handoff` — Direct peer-to-peer agent handoff (`{"from_agent": "...", "to_agent": "...", "task": "...", "dispatch": true}`).

### 2.3 External Object Registration (`world_external.py`)
If the HES Helper runs its own companion backend/service, register it in Assimilis World as an External Object:
- `GET /api/world/external` / `POST /api/world/external` (`op: "save" | "delete" | "health"`).
- Stores `url`, `health_path` (default `/health`), `api_url`, `mcp_url`, `tag` (`app`, `api`, `mcp`, etc.) in `<STATE_DIR>/assimilis-external.json` with strict non-redirecting health checks.

---

## 3. Google Drive Shared Memory & Unified Memory URIs

**Source:** `server/api/gdrive_memory.py`, `server/api/world_vault.py`, `server/mcp/assimilis_hub_mcp.py`

Every Assimilis node (VPS, Desktop, Laptop, HES Mobile / External Helper Agent) can share memory through **one single Google Drive folder** with zero custom sync daemon.

### 3.1 Supported Backends (Automatic Priority Order)
1. **`local_folder`** — Mounted/synced Drive directory on disk (Google Drive for Desktop on Mac/Windows, or `rclone` mount on VPS) — instant offline-capable read/write/search.
2. **`gws_cli`** — Authenticated Google Workspace CLI (`gws`).
3. **`drive_api`** — Direct Google Drive REST API v3 using `~/.hermes/gdrive_token.json`.

### 3.2 API Contract (`/api/memory/gdrive`)
- **`GET /api/memory/gdrive`** (or `POST {"op": "status"}`):
  ```json
  {
    "ok": true,
    "enabled": true,
    "connected": true,
    "configured": true,
    "backend": "local_folder",
    "folder_id": "...",
    "folder_url": "https://drive.google.com/drive/folders/...",
    "folder_name": "Assimilis Shared Memory",
    "local_mount_path": "/path/to/drive",
    "folder_path": "/path/to/drive",
    "file_count": 12,
    "files": [{"id": "briefs/cloud-brief.md", "name": "cloud-brief.md", "path": "briefs/cloud-brief.md", "size": 412, "modified_at": "..."}]
  }
  ```
- **`POST /api/memory/gdrive` Ops:**
  - `{"op": "configure", "folder_url": "...", "local_mount_path": "...", "node_name": "hes-mobile", "enabled": true}`
  - `{"op": "list"}` — Up to 120 recent files.
  - `{"op": "read", "id": "<file-id-or-rel-path>", "name": "<optional>"}` — Reads file text up to 256 KB (returns `{"ok": true, "content": "...", "text": "...", "size": ...}`; traversal-protected).
  - `{"op": "write", "title": "HES Daily Snapshot", "content": "...", "category": "hes", "tags": ["hes","mobile"], "author": "hes-mobile"}` — Writes YAML-frontmattered Markdown into `<category>/<slug>.md`.
  - `{"op": "search", "query": "pushups"}` — Full-text search on `local_folder`, filename search on remote backends.

### 3.3 Unified Memory URI Scheme (`world_vault.py`)
- Local Obsidian Vault: `assimilis://memory/local/<vault-path>` (resolves to `obsidian://open?vault=<Vault>&file=<Path>`)
- Cloud Google Drive: `assimilis://memory/cloud/<drive-id-or-rel-path>`
- Resolve via `POST /api/world/vault` with `{"op": "resolve_uri", "uri": "..."}` or via Direct Vault MCP tools (`vault_list`, `vault_read`, `vault_write`, `vault_search`, `vault_resolve_uri`).

**Recommended Google Drive Folder Structure for HES Helper:**
```text
Assimilis Shared Memory/
├── hes/          # Daily Status Window snapshots, evolution summaries, manhwa quest arcs
├── handoffs/     # Agent Bus messages mirrored via save_to_gdrive=true
├── media/        # Quest proof photos, voice notes, manhwa avatar assets
└── sync/         # Offline mobile queue / conflict-free journal backups
```

---

## 4. Direct Phone Communication (Dual-Rail Architecture)

HES Mobile has **two complementary phone communication rails** — use **both**:

### 4.1 Rail A: HES Mobile Device Token (`Bearer hes_<token>`) — Fast System API
**Source:** `controlplane/api.py` (L58–88), `controlplane/hes_api.py`

Built specifically so the **HES Android/iOS app** works identically on **local Desktop Assimilis (LAN/Tailscale, zero VPS)** AND on **VPS (`https://elevedenbot.tech`)** with no browser Origin/CSRF friction:

1. **Pair Device (from signed-in Web UI or QR code):**
   - `POST /assimilis-api/v1/hes/devices/pair` with `{"name": "Shak Pixel", "platform": "android", "meta": {"app_version": "1.0.0"}}`
   - Returns `201` with the device record, **one-time `hes_<token>`**, and `connection` info (`origin`, `lan_urls`, `api_prefix: "/assimilis-api/v1/hes"`, `local_first: true`).
2. **Authenticate Every Mobile API Call:**
   - Send `Authorization: Bearer hes_<token>` + `Content-Type: application/json` to any `/assimilis-api/v1/hes/*` route (body limit: `512 KB`).
3. **Optional WebView Cookie Bootstrap:**
   - `POST /assimilis-api/v1/hes/devices/session` with `Authorization: Bearer hes_<token>` mints an `HttpOnly; SameSite=Lax` session cookie (`Max-Age=28800`) and returns `{"authenticated": true, "device": "<id>", "dashboard": "/hes"}` so an embedded WebView can open `/hes` seamlessly.
4. **Revoke Device:**
   - `DELETE /assimilis-api/v1/hes/devices/<device_id>`

### 4.2 Rail B: Phone Direct Link (DAOP 6.4 E2EE Control Plane) — Agent-to-Phone Actions
**Source:** `server/api/phone_link.py`, `/assimilis-link/api/phone-link` (nginx) / `/api/phone-link` (V2 engine)

Lets Assimilis's AI agents securely trigger actions **directly on the owner's phone** with end-to-end encryption and strict owner-first guardrails:

- **Cryptographic Handshake:**
  1. Owner generates 10-minute one-time QR offer in World: `POST /api/phone-link {"op": "offer", "label": "My Phone"}` → returns `{offer: "of-...", secret: "...", core_key: "<base64 X25519 pub>"}`.
  2. Phone scans QR, owner explicitly approves on phone, and phone calls `POST /assimilis-link/api/phone-link` with:
     - Header: `Authorization: Bearer aphp_<offer>.<secret>`
     - Body: `{"op": "pair", "approved_on_phone": true, "phone_key": "<base64 X25519 pub>", "platform": "android"}`
  3. Core responds with `{phone: "ph-...", token: "aphn_...", check_code: "6-digit"}`. Both sides derive the exact same AES-256-GCM key via `X25519 → HKDF-SHA256(salt=offer_id, info="assimilis-phone-link v1")`.
  4. All commands (`waiting`) and outputs (`result`) are stored and relayed **only as AES-256-GCM ciphertext** (`AAD = "<phone_id>|<msg_id>"`).
- **Phone Runtime Loop (`Authorization: Bearer aphn_...`):**
  - `POST {"op": "poll"}` — Fetch sealed queued commands `{id, box}` and decrypt locally with pair key.
  - `POST {"op": "result", "id": "pm-...", "state": "done"|"denied"|"error", "box": "<sealed output>"}` — Return encrypted result.
  - `POST {"op": "caps", "caps": {"notifications": true, "apps": true, ...}}` — Phone declares which of the **10 capabilities** (`notifications`, `sms`, `calls`, `calendar`, `contacts`, `apps`, `tap_type`, `location`, `files`, `photos`) the owner switched ON. **All 10 default OFF; server can switch a cap OFF, never ON.**
  - `POST {"op": "kill"}` / `{"op": "resume"}` — Instant Kill Switch (World, Desktop, or Phone can kill; **only the Phone can resume**).
  - `POST {"op": "full_auto", "enabled": true|false}` — High-risk verbs (`send`, `call`, `dial`, `reply`, `forward`, `share`, `post`, `publish`, `pay`, `purchase`, `buy`, `order`, `transfer`, `delete`, `remove`, `erase`, `wipe`, `uninstall`) always require on-phone confirmation (`confirm: true`) unless the owner turns on Full Auto **on the phone itself**.

---

## 5. Wha Gwan (WhatsApp Linked Line + AI Calls) Integration

**Source:** `assimilis-wahgwan-link.service`, `controlplane/wahgwan_link.py`, `controlplane/assimilis_send.py`, `organelle/channels/wahgwan/link/link.cjs`

Wha Gwan is Assimilis's live WhatsApp Web + Voice AI communication bridge (running under isolated user `assimilis-link` with `/run/assimilis-wahgwan-link/accounts.sock`). It is already deeply wired into HES:

1. **Instant Self-Chat `[HES]` Commands (Zero Latency, No LLM Needed):**
   - Messaging yourself on WhatsApp with `hes status`, `hes quests`, `hes sleep ...`, `hes undo`, `hes redeem <item>`, `hes disable <module>`, `hes help`, or quick logs like `did 20 pushups` parses instantly via `HesStore.command()` / `HesStore.quick_log()` and replies prefixed with `[HES] ` (with loop guard so bot messages never re-trigger).
2. **Natural-Language Agent Logging (`organelle/hes/agent.py`):**
   - Unparsed free text (e.g., *"I'm quitting soda starting today"* or *"Had a rough study session, need a new focus quest"*) routes to the owner's Hermes agent with live `HesStore.prompt_context()` (≤1.5 KB).
   - The agent emits a structured ```` ```hes {"ops":[...]} ``` ```` block, which `split_reply()` strips cleanly from the visible chat reply and applies atomically via `HesStore.apply_ops()`.
3. **Proactive System Pings (60-second `hes_pass` tick):**
   - Checks coverage, sleep inference, adaptive difficulty, missed quests (Penalty Zone), level-ups, and check-ins.
   - Deduplicated and budgeted (max 4 pings/day, suppressed during quiet hours), delivered to WhatsApp & Web Push!
4. **Passive Behavioral Sensors (`HesStore.observe()`):**
   - Records `own_message`, `contact_message`, `agent_request`, and `coverage` signals (with HMAC-hashed provider refs & conversations; text is analyzed for writing/vocabulary metrics and immediately discarded).
5. **Agent Outbound WhatsApp Sending (`controlplane/assimilis_send.py`):**
   - Root/owner-bridge agents send WhatsApp text or media (up to 16 MB) from the owner's linked line via `/var/lib/assimilis-owner-agent/outbox` spool:
     ```bash
     assimilis-send --to me --text "[HES] DAILY QUEST COMPLETE: +50 XP"
     assimilis-send --to +18765550000 --text "Running 10 mins late"
     assimilis-send --to "group:Study Squad" --text "Notes uploaded" --image summary.pdf
     ```
6. **Agent Outbound HES Updates (`controlplane/assimilis_hes.py`):**
   - Owner agents read/mutate HES via `/var/lib/assimilis-owner-agent/outbox`:
     ```bash
     assimilis-hes status
     assimilis-hes ops '{"ops":[{"op":"log_event","module":"pushups","quantity":20}]}'
     ```

---

## 6. Gmail & Google Workspace Bridge Integration

**Source:** `server/deployment/assimilis-google-bridge.gs`, `controlplane/hes_gmail.py`, `assimilis-hes-gmail.timer`

Assimilis uses a zero-OAuth-approval **owner-deployed Google Apps Script Bridge** (`assimilis-google-bridge.gs`) authenticated by a per-owner `SECRET` token stored encrypted (`AES-256-GCM`) in `/var/lib/assimilis-controlplane/accounts.sqlite` (`tool:GOOGLE_BRIDGE_URL` + `tool:GOOGLE_BRIDGE_TOKEN`):

### 6.1 Automated HES Money Import from Gmail (`assimilis-hes-gmail.timer`)
- Runs every **30 minutes** via `controlplane/hes_gmail.py`.
- Queries Gmail read-only via Bridge action `gmail.messages` (falling back to `gmail.search` + `gmail.get`) for Jamaican/international bank alerts (`jncb.com`, `ncb.com`, `lynk`) and receipts (`receipt`, `order confirmation`, `invoice`, `payment confirmation`).
- Parses alerts via `organelle/hes/money.py::parse_alert()`, deduplicates by `ref="gmail:<message_id>"` (and suppresses duplicate store receipts when a card bank alert already matched within 24h), and applies them to HES Money via `assimilis-hes ops`:
  - High-confidence bank alerts (`confidence >= 0.95`) apply automatically.
  - Receipts / uncertain alerts land as `status: "confirm"` for 1-tap approval in the HES Mobile app!

### 6.2 Full Google Bridge Actions Available to Agents
| Domain | Actions |
|---|---|
| **Gmail** | `gmail.search`, `gmail.messages`, `gmail.get`, `gmail.send` (up to 3 base64 attachments), `gmail.reply`, `gmail.draft` |
| **Drive** | `drive.search` |
| **Calendar** | `calendar.list` |
| **Sheets** | `sheets.create`, `sheets.read`, `sheets.append`, `sheets.write` |
| **Docs** | `docs.create`, `docs.read`, `docs.append` |
| **Slides** | `slides.create` |
| **Health** | `ping` |

---

## 7. Complete HES V2 API Contract for the Mobile App

**Base Prefix:** `/assimilis-api/v1/hes/`  
**Auth:** `Authorization: Bearer hes_<token>` (paired mobile device) OR signed-in Assimilis session cookie.

### 7.1 Manhwa "System" Core Endpoints
| Method & Path | Purpose |
|---|---|
| `GET status` | Subject enrollment, onboarding flag, consent, settings |
| `GET onboarding` / `POST onboarding` | Questionnaire (`questionnaire.json`) & initial stat/class assessment (`{answers, reassess?}`) |
| `GET profile` | Full Manhwa **Status Window**: `user` (name, title, class), `level`, `xp`, `xp_next`, `ap`, `coins`, `rank` (`E`–`SSS`), `power`, `branches` (`flesh`, `mind`, `spirit`, `skills`, `materials`), `abilities`, `titles`, `streaks`, `today`, `recent` |
| `POST class` | Change player class (`{name, reason?}`) |
| `GET stats?days=30` | Historical level/power/rank/stat time series |
| `GET events?after=0` | Event feed (deterministic replay source of truth) |
| `POST events/<id>/undo` · `POST events/<id>/confirm` | Undo an event or confirm a pending bank/receipt/inferred event |
| `POST log` · `GET log/<pending_id>` | Quick-log (`201` if locally parsed, `202 {pending}` if routed to owner's Hermes agent → poll `GET log/<id>`) |
| `POST ops` | Apply structured HES ops (`{ops: [...]}`) |
| `GET modules` · `POST modules/<id>` · `DELETE modules/<id>` | Dynamic tracker widgets (`bar`, `heatmap`, `streak`, `gauge`, `split`, `quiz`, `checkin`) |
| `GET missions` · `POST missions/<id>/done` · `POST missions/<id>/confirm\|deny` | Daily, Weekly, Side, Hidden, Goals, Plans & Penalty Zone quests |
| `GET abilities` · `POST abilities/<id>/unlock` | Spend AP to unlock abilities |
| `POST redeem` | Spend Coins on owner-defined rewards (`{item}`) |
| `GET calendar?start=YYYY-MM-DD&days=7` | Unified schedule: logs, quests, plans, classes, work blocks, reminders, money |
| `GET journal` · `POST journal` | Manhwa "System Log" journal entries with mood, energy, domains, triggers, lessons & `auto_evolve` |
| `GET mirror?days=14` | Brutally honest System Mirror self-reflection report |
| `GET evolution` · `GET evolution/<domain>` · `POST evolution/run` · `POST evolution/<domain>/record` | Self-evolving life domains & custom trackers |
| `GET money` · `POST money` · `POST money/<id>` · `DELETE money/<id>` · `POST money-goals` · `POST money/advice` | Full Money ledger (fed by Gmail + Mobile Bank Notifications + Manual) & AI Accountant advice (`202` async) |
| `GET backlog` · `POST backlog/<id>/approve` | Approve agent-proposed upgrades/sensors |
| `GET settings` · `POST settings` · `POST layout` · `GET export` | Preferences, timezone, quiet hours, pinned domains, full JSON export |

### 7.2 Mobile-First Manhwa System Endpoints (Already Built on Backend!)
| Method & Path | Purpose |
|---|---|
| `GET connection-info` · `GET devices` · `POST devices/pair` · `POST devices/session` · `DELETE devices/<id>` | Local-first LAN/Tailscale discovery + VPS fallback + `Bearer hes_` pairing |
| `POST telemetry` | Batch phone sensor ingestion (`{items: [...], device_id, platform}`, max 250/batch). Kinds: `app_usage`, `browser_url`, `window_focus`, bank notification events. Auto-scrubs password managers (`bitwarden`, `1password`, `authenticator`, etc.) & OTP/PIN titles; auto-parses bank SMS/notifications (`NCB`, `Scotia`, `Lynk`, `PayPal`, `Visa`, etc.) into Money ledger! |
| `GET rules` · `POST rules` · `DELETE rules/<id>` | Reflex guard rules: `domain_watch`, `app_limit`, `bedtime`, `place_trigger`, `keyword_watch` with `mode: "soft" \| "hard"`, `force_exit_app`, `lock_seconds` (up to 300s), `cooldown_sec`, `quest_title` |
| `POST trigger` | Phone reports a matched reflex rule / distraction / place trigger → backend evaluates cooldown & returns an **HMAC-signed System Popup**! |
| `GET popups?status=pending` · `POST popups` · `POST popups/<id>/action` | Fetch pending System Popups (soft floating hologram OR hard full-screen manhwa alert box with countdown/emergency quest) and submit user action (`accept_quest`, `snooze`, `dismiss`, `complete`) |
| `GET voice/status` · `POST voice/speak` · `POST voice/reply` | **System Voice / JARVIS Talk-Back**: Fish Audio JARVIS (`e13fa398a7f445a685316a3de6089ce7`, `s2.1-pro-free`) → Edge (`en-GB-RyanNeural`) → `device_tts` offline fallback! `voice/reply` accepts user's spoken excuse/response during a popup and speaks back an AI-generated System directive! |
| `GET push/key` · `POST push/subscribe` · `POST alarms/ack` · `GET alerts` · `POST alerts/test` | VAPID Web Push & urgent alarm popup acknowledgements |

---

## 8. Blueprint for the External Agent Building the HES Manhwa Mobile App

### 8.1 Recommended Mobile Architecture
- **Platform:** Android-first (**Kotlin / Jetpack Compose** or **Capacitor + React/TypeScript with native Android Kotlin plugins**) — Android allows true Manhwa System superpowers:
  1. `SYSTEM_ALERT_WINDOW` floating **Holographic System Window Popups** (blue/cyan Solo-Leveling-style glowing frame with typewriter sound effects & countdown timer).
  2. `UsageStatsManager` + `AccessibilityService` (optional, user-consented) feeding `POST /v1/hes/telemetry` and triggering `POST /v1/hes/trigger` for `domain_watch` / `app_limit` / `bedtime`.
  3. `NotificationListenerService` capturing **bank transaction notifications** (NCB, Scotia, Lynk, Visa/Mastercard) and feeding them straight into `POST /v1/hes/telemetry` (strictly respecting `SENSITIVE_PACKAGES` and OTP scrubbing!) so spending shows up instantly alongside Gmail imports.
  4. **Local-First Dual-Endpoint Transport:** Store both `lan_urls[]` (from `connection-info`) and `vps_url` (`https://elevedenbot.tech`). Race/prefer LAN when on home Wi-Fi/Tailscale, seamlessly fall back to VPS on cellular, and queue offline logs/telemetry in local SQLite until reconnected.
  5. **Integrated Phone Link (DAOP 6.4) Worker:** Pair once via QR (`aphp_` → `aphn_`), hold the X25519 key in Android Keystore, poll `/assimilis-link/api/phone-link` via WorkManager/foreground service, and expose an in-app **Capabilities & Kill Switch** screen (all 10 caps default OFF, hardware-feeling red Kill Switch always 1 tap away).

### 8.2 Manhwa "System" UX Screens to Build
1. **`[ STATUS WINDOW ]` (Home):** Rank crest (`E` → `SSS`), Level/XP bar, Power rating, 5-branch radar/stat bars (`Flesh`, `Mind`, `Spirit`, `Skills`, `Materials`), Active Streaks, AP & Coin wallet, Voice Orb button (`POST /v1/hes/voice/reply`).
2. **`[ QUEST LOG ]` (Missions):** Daily/Weekly/Side/Hidden tabs, live progress bars, 1-tap complete (`POST /v1/hes/missions/<id>/done`), red **PENALTY ZONE** alert banner when dailies are at risk, and quick-log command bar (`POST /v1/hes/log` with `202` agent polling).
3. **`[ SYSTEM OVERLAY POPUP ]` (Reflex Guard):** Full-screen or floating manhwa notification card triggered by `GET/POST /v1/hes/popups` & `POST /v1/hes/trigger` — plays JARVIS Fish Audio voice warning (`POST /v1/hes/voice/speak`), lets the user **talk back by mic** (`POST /v1/hes/voice/reply`), and offers `ACCEPT EMERGENCY QUEST` or countdown lock.
4. **`[ TREASURY & CALENDAR ]` (Money + Schedule):** Combined Gmail (`assimilis-hes-gmail`) + Mobile Bank Notification feed with 1-tap `Confirm` / `Undo`, monthly budget gauges, savings goals, AI Accountant button (`POST /v1/hes/money/advice`), and 7-day Manhwa Schedule grid (`GET /v1/hes/calendar`).
5. **`[ COMMS & MEMORY HUB ]` (Agent Bridge):**
   - Direct chat/dispatch to Hermes or any Assimilis agent via **Agent Bus** (`/api/public/agent-bus/inbound` with `Bearer asm_bus_...`) or HES `POST /v1/hes/log`.
   - Quick toggle to mirror status snapshots / quest proof photos to **Google Drive Shared Memory** (`/api/memory/gdrive`).
   - Quick status indicators for **Wha Gwan (WhatsApp)**, **Gmail Bridge**, **Phone Link E2EE**, and **UWI Academic VLE Scanner**.
6. **`[ EVOLUTION & SKILL TREE ]`:** Unlockable Abilities (`POST /v1/hes/abilities/<id>/unlock`), custom agent-created Modules (`GET /v1/hes/modules`), System Mirror (`GET /v1/hes/mirror`), and Journal (`POST /v1/hes/journal`).

### 8.3 Phased Implementation Checklist for the External Agent
- **Phase 1 — Pairing, Auth & Dual-Mode Transport:**
  - Implement QR scanner supporting both HES pairing (`POST /v1/hes/devices/pair` → `Bearer hes_...`) and Phone Link E2EE (`aphp_` → `aphn_` + X25519/HKDF/AES-GCM).
  - Implement LAN-first + VPS fallback HTTP client with offline queue.
- **Phase 2 — Core Manhwa System UI:**
  - Build `[STATUS WINDOW]`, `[QUEST LOG]`, `[TREASURY & CALENDAR]`, `[JOURNAL & MIRROR]`, and `[ABILITIES & MODULES]` wired 100% to `/assimilis-api/v1/hes/*`.
- **Phase 3 — Voice Talk-Back & Holographic Reflex Popups:**
  - Wire `POST /v1/hes/voice/speak` & `POST /v1/hes/voice/reply` (play returned base64 MP3 with OS TTS fallback).
  - Build Android floating System Popup overlay + `UsageStatsManager` / `NotificationListenerService` telemetry & trigger loop (`POST /v1/hes/telemetry`, `POST /v1/hes/trigger`, `GET /v1/hes/popups`).
- **Phase 4 — Cross-Agent Comms & Cloud Sync:**
  - Wire External Agent Bus (`POST /api/public/agent-bus/inbound`, `Bearer asm_bus_...`) for direct HES Helper ↔ Hermes / OpenCode / Wha Gwan workflows.
  - Wire Google Drive Shared Memory (`POST /api/memory/gdrive` `list`/`read`/`write`/`search`) for media/quest proof and cross-device memory sync.
  - Implement Phone Link DAOP 6.4 worker (`poll`/`result`/`caps`/`kill`/`resume`) with explicit owner consent UI.

### 8.4 Non-Negotiable Security & Privacy Guardrails
1. **Never hardcode secrets or tokens** (`hes_`, `aphn_`, `asm_bus_`, Google Bridge `SECRET`, Fish API key) in source code or APKs — store exclusively in Android Keystore / iOS Keychain.
2. **Never capture password managers, 2FA/OTP apps, or bank login screens** in telemetry (mirror `SENSITIVE_PACKAGES` and `SENSITIVE_TITLE_RE` from `organelle/hes/telemetry.py` client-side BEFORE upload!).
3. **Never allow remote enabling of Phone Link capabilities or Full Auto** — only local on-phone user toggles can switch them ON; Kill Switch must cut access immediately and drop queued actions.
4. **Always respect `[HES] ` loop guards** when relaying messages through Wha Gwan so bot replies never trigger infinite loops.

---

## 9. Quick Reference — Live Server File Map

| Subsystem | Key Files in `/opt/assimilis` |
|---|---|
| **HES Core Engine** | `organelle/hes/{store,engine,missions,modules,popups,telemetry,voice,money,evolution,journal,mirror,agent}.py` |
| **HES HTTP API & Mobile Auth** | `controlplane/hes_api.py`, `controlplane/api.py`, `controlplane/hes_push.py` |
| **HES Gmail Auto-Importer** | `controlplane/hes_gmail.py`, `server/deployment/assimilis-google-bridge.gs`, `assimilis-hes-gmail.timer` |
| **Wha Gwan (WhatsApp + AI Calls)** | `controlplane/wahgwan_link.py`, `controlplane/assimilis_send.py`, `controlplane/assimilis_hes.py`, `organelle/channels/wahgwan/link/link.cjs` |
| **External Agent Bus** | `server/api/agent_messenger.py`, `server/api/agent_delegation.py`, `server/api/world_external.py` |
| **Phone Direct Link (E2EE)** | `server/api/phone_link.py`, `server/api/device_link.py` |
| **Google Drive Shared Memory** | `server/api/gdrive_memory.py`, `server/api/world_vault.py`, `server/mcp/assimilis_hub_mcp.py` |
| **UWI Mona VLE Scanner** | `components/uwi-academic/bin/uwi-academic`, `server/api/uwi_academic_api.py`, `uwi-academic-scan.timer` |
