---
name: hes-mobile-voice
description: Operate HES V2, HES Mobile (Android), Fish Audio JARVIS voice, live over-app popups, telemetry, and device pairing.
version: 1.0.0
author: wearecyberrock (Assimilis), Hermes Agent
license: MIT
metadata:
  hermes:
    tags: [assimilis, hes, mobile, jarvis, voice, popups, telemetry, pairing]
    category: autonomous-ai-agents
    related_skills: [assimilis-evolution]
---

# HES V2, HES Mobile & JARVIS Voice Skill

How Assimilis operates the **Human Efficiency System (HES V2)** across Desktop, VPS, and the paired **HES Mobile** Android app (`com.assimilis.hes`), including Fish Audio JARVIS voice talk-back, live-coded over-app popups, phone/PC telemetry, and device pairing.

## When to Use

- The owner asks to check their phone/PC screen time, late-night usage, journal, self-mirror, or daily quests/trials.
- You need to confront, coach, or interrupt the owner with a live over-app popup on their phone or PC (`soft` or `hard` mode).
- The owner wants to pair HES Mobile, test JARVIS Fish Audio voice, add a reflex rule, or evolve a recurring life domain (`gym`, `study`, `looksmaxing`, `social`, etc.).

## Prerequisites

The bundled `hes_system` plugin tools:
- `hes_read_telemetry` — phone + PC usage, distractions, late-night activity, bank notifications.
- `hes_read_journal` / `hes_write_journal` — Living Journal entries, moods, triggers, lessons.
- `hes_get_mirror` — cross-correlated trigger chains, time reality, blindspots, debrief.
- `hes_set_class` — promote/demote dynamic real-life class (`Unproven`, `Grinder`, `Alpha`, etc.) with a clear reason.
- `hes_manage_rules` — create/update/delete reflex rules (`domain_watch`, `app_limit`, `bedtime`, `keyword_watch`) synced to HES Mobile for `<1s` offline enforcement.
- `hes_create_quest_or_trial` — assign real-world quests or trials.
- `hes_evolve_domain` / `hes_log_domain_record` — create/update `hes-auto/<domain>` skills, trackers, and schedules.
- `hes_push_popup` — push an HMAC-signed live-coded HTML/CSS/JS popup to paired devices.

## Live-Coded Popups & Voice Bridge

When generating custom HTML/CSS/JS popups for `hes_push_popup`, use the native `window.HES` bridge:
- `window.HES.speak(text)` — plays Fish Audio JARVIS (or offline OS TTS fallback).
- `window.HES.sendVoiceReply(text)` — sends spoken/typed reply to `/assimilis-api/v1/hes/voice/reply`, logs to journal/ops, and speaks JARVIS's response.
- `window.HES.sendAction(action, payload)` — `snooze`, `dismiss`, or custom action.
- `window.HES.saveJournal(text)` — saves a Living Journal entry (queues offline on Android if disconnected).
- `window.HES.dismiss()` — closes the overlay.

## Voice & Mobile Latency Rules

1. **Keep spoken replies concise (2–4 short sentences, under ~450 chars):**
   - `/assimilis-api/v1/hes/voice/reply` runs LLM generation + Fish Audio MP3 synthesis synchronously.
   - Replies over ~500 chars can exceed mobile HTTP read timeouts (~10s) and cause HES Mobile to report offline.
   - `organelle/hes/voice.py` trims spoken text at sentence boundaries up to `1000` chars.
2. **Gateway routing:**
   - `/assimilis-api/v1/hes/voice/status`, `/voice/speak`, and `/voice/reply` are handled in `server/api/desktop_gateway.py` (which has `.fish-key`, `.env`, and active OAuth runtime access), while `assimilis-accounts.service` handles auth and HES state.

## Device Pairing & WhatsApp Delivery

- **Pair a phone or PC:** `POST /assimilis-api/v1/hes/devices/pair` with `{"name": "...", "platform": "android"}` returns `{device, token, hmac_secret, connection}`.
- **Pairing JSON bundle format** (paste into HES Mobile → Tab 3 → Sensors & Link):
  ```json
  {
    "server_url": "https://elevedenbot.tech",
    "fallback_url": "https://elevedenbot.tech",
    "device_id": "<device.id>",
    "token": "<hes_token>",
    "hmac_secret": "<hex_secret>"
  }
  ```
- On the VPS, `ASSIMILIS_ORIGIN=https://elevedenbot.tech` must be set in `assimilis-accounts` so `connection.origin` is not `127.0.0.1:8765`.
- To send a pairing bundle or alert to the owner's WhatsApp via WahGwan, use `owner_send` over `/run/assimilis-wahgwan-link/owner.sock` (newline-delimited JSON).

## Pitfalls

- Never log, store in memory, or print `token` or `hmac_secret` in public channels.
- Never disable sensitive-app scrubbing (password managers, bank login/PIN screens).
- Never promise a `hard` lockout without giving the user a valid reason and clear action.

## Verification

- `GET /assimilis-api/v1/hes/voice/status` returns `"fish_configured": true` and `"ai_configured": true`.
- `POST /assimilis-api/v1/hes/devices/session` with `Authorization: Bearer hes_<token>` returns `200` `{"authenticated": true}`.
