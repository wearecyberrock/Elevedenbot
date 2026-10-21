---
name: eden-whatsapp-bridge
description: Multi-channel WhatsApp QR bridge, context-aware wake-word router ("Hey Eden", "Yow Eden"), and "[Eden]" / "Mr. Russell" tagged outbound messaging for Eden Agent (Hermes).
triggers:
  - hey eden
  - yow eden
  - yo eden
  - ok eden
  - whatsapp bridge
  - link phone
  - text contact
---

# Eden Agent — WhatsApp Bridge & Context-Aware Wake-Word Routing Skill

This skill fuses the ElevEden WhatsApp Web / QR bridge directly into **Eden Agent** (powered by Hermes Agent + `hermes/SOUL.md`) so the owner (**Mr. Russell**) can link his personal or business phone via QR code or 8-digit pairing code and use shared chat windows seamlessly.

## 1. Phone & QR / Pairing Code Authentication
- **QR & Pairing Portal:** `GET /qr` (interactive web portal), `GET /qr.png` (raw QR image), `POST /api/pair/code` (`{ "phone": "1876..." }` for 8-digit phone pairing without a camera), and `GET /api/pair/status`.
- **Bridge Status & Config:** `GET /api/eden/whatsapp/status` returns the live WhatsApp link state (`ready`, `paired`, `hasQr`), active wake-word triggers, `wakeWordOnly` (Personal Shared-Phone Mode), `tagPrefix` (`[Eden]`), and `ownerTitle` (`Mr. Russell`).

## 2. Context-Aware Routing & Trigger Prefixes (`Hey Eden`, `Yow Eden`)
- **Shared Chat Filtering:**
  - Outgoing messages typed from Mr. Russell's own phone (`msg.fromMe`) or incoming messages in shared chats are checked by `modules/platform/edenWakeRouter.js`.
  - Messages prefixed with **`Hey Eden`**, **`Yow Eden`**, **`Yo Eden`**, **`Ok Eden`**, **`Hello Eden`**, or voice notes whose transcription begins with those wake phrases route directly to **Eden Agent**.
  - When **Personal Shared-Phone Mode (`wakeWordOnly: true`)** is enabled (`POST /api/eden/whatsapp/config`), any message that does *not* start with a wake trigger is completely ignored by the AI so normal personal WhatsApp chats flow uninterrupted.
- **Self-Loop Guard:**
  - Any message prefixed with `[Eden]` is recognized as originating from Eden Agent itself and is never re-processed as a trigger.

## 3. Sender Identification & Tagging (`[Eden]` & `Mr. Russell`)
- Every message sent by the Eden Agent over WhatsApp is automatically prefixed with **`[Eden]`** via `formatEdenOutbound()`.
- When addressing the owner, Eden addresses him as **Mr. Russell** (or **Master Russell**).
- When texting or replying to a third-party contact on the bridged phone, Eden clearly identifies itself with `[Eden]` and refers to the owner professionally as **Mr. Russell** (e.g., `"[Eden] Good day — I am Eden, Mr. Russell's AI assistant..."`).

## 4. Sending Outbound Messages on Behalf of Mr. Russell
- **From WhatsApp (Natural Language):**
  Mr. Russell can type in any chat:
  - `Hey Eden text +18765551234: Let him know Mr. Russell will join the call at 4 PM`
  - `Yow Eden message 18765551234 that Mr. Russell approved the proposal`
- **From API / Hermes Tool Call (`POST /api/eden/whatsapp/send`):**
  ```bash
  curl -X POST http://127.0.0.1:3000/api/eden/whatsapp/send \
    -H "Content-Type: application/json" \
    -d '{"phone":"18765551234","message":"tell him Mr. Russell will call at 5 PM"}'
  ```
