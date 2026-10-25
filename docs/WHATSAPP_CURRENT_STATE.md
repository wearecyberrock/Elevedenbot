# WhatsApp: current state (read-only study, 2026-10-25)

This document describes what runs today, before Wha Gwan becomes the communication engine. It was written from the live code and service configuration on the VPS. No phone numbers or secrets are recorded here.

## 1. What is running

| Process | Code | User | Role |
|---|---|---|---|
| `eleveden.service` (`node index.js`, port 3000) | `/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean` (git `61675f1c`) | `eleveden` | **The live WhatsApp bot.** It owns every WhatsApp Web session: BURMONTE (primary), the Eden Agent line and business instances. |
| pm2 `eleveden-bot` | `/root/Elevedenbot/index.js` | root | An older, separate copy of the bot with its own `sessions/` folder. Running, purpose unclear; see risk R9. |
| `hermes-gateway` | `start_hermes_gateway.js` → `hermes gateway run` | root | Hermes Agent. Its only platform is `api_server`, an OpenAI-compatible API on `127.0.0.1:8642`. **Hermes does not connect to WhatsApp itself.** |
| `assimilis-accounts` | `/opt/assimilis/controlplane` | `assimilis-account` | Wha Gwan hub and accounts. Staged WhatsApp Cloud and Gmail code; no live connector yet. |

WhatsApp transport today is **WhatsApp Web automation**: `whatsapp-web.js` 1.34.7 (Apache-2.0) with `LocalAuth` sessions in `sessions/`, plus a headless Chrome per session. A small Cloud API client exists (`modules/whatsapp/cloudApiClient.js`) but the primary lines use QR or pairing codes.

## 2. Message flows

### 2.1 Primary business line (BURMONTE), `index.js` `handleIncomingMessage`
1. The test-mode gate (`modules/whatsapp/testModeGate.js`) drops traffic to or from numbers outside the test allowlist when test mode is on. It also wraps `sendMessage`.
2. The bot ignores empty messages, status broadcasts and **its own messages (`fromMe`)**, and dedupes by message id (`sessionManager.isDuplicateMessage`).
3. **Owner commands** (`modules/access/ownerCommands.js`) start with `cmd:`: `learn, newtest, test, selfcheck, help, status, provider, guardrails, wipe, clear, relink, transfer, switch, adminpasswordoverride`.
   - Only creator numbers or the business admin numbers may use them.
   - Non-creator admins get only `help, status, test, newtest`.
   - Unknown `cmd:` text gets "Unknown command".
4. Muted chats (`ignoredChats`) stop here.
5. History import (`historyContext.fetchPreviousContext`, up to 1,000 messages) and customer profile updates.
6. The media pipeline (`media.js`):
   - Voice notes are transcribed (OpenAI `gpt-4o-mini-transcribe`, falling back to Whisper, then Gemini).
   - Images and PDFs are classified (payment receipt, bank details, Deriv screen, ID document, other).
   - Receipt checks raise flags for a human and never auto-approve.
7. **Eden wake word** (L3288–3331, `modules/platform/edenWakeRouter.js`):
   - Triggers: "hey/yow/yo/ok/hello/hi/dear/master Eden", "Eden," and "Eden:", plus voice-note transcripts.
   - Messages that start with `[Eden]` are the bot's own output and never re-trigger.
   - **Direct text command:** the owner can write "hey Eden text +<number>: <message>" and Eden sends it to that number.
   - Otherwise Eden replies through `hermesBrain.edenAnswer`: Hermes API when configured **and the sender is the owner**, else the normal model.
   - `wakeWordOnly` (shared personal phone) ignores chats without a wake word. It is currently **off**.
8. Normal business AI reply, handoffs (holding message with an `EV-xxxx` reference, staff alert) and the receipts flow.

### 2.2 Eden Agent line (`modules/platform/edenWhatsAppBridge.js`)
A second, dedicated WhatsApp session (`sessions/eden_agent`) that routes messages to Hermes.

- **Owner** = `fromMe` **or** a sender `@c.us` number in `ADMIN_PHONES`/`ADMIN_PHONE`/`CREATOR_PHONE`. There is a hard-coded default number if those are unset (risk R2).
- `cmdtalk` / `cmdshut` (owner only) switch auto-replies on or off per chat.
- **Private owner channel**: "Message Yourself" on the linked phone (`fromMe` + `isMe`), and only when the phone number equals `CREATOR_PHONE` (`ownerConversation.ownerForWhatsApp`).
  - It goes to the **Assimilis owner session**, which has full server tools. Results carry an approval offer ("Eden yes").
  - Each request has an id; a busy or uncertain owner turn is never replayed.
- **Admin number in a 1:1 chat** (not the self chat): goes to `hermesBrain.askHermes` with `authorizedOwner: true`, i.e. the Hermes API on 8642, **which has tools** (risk R1).
- Other chats with `cmdtalk` on get model-only replies with no server tools.
- Loop protection: `[Eden]` prefix, `processedMessageIds` (2,000 ids), and a token-control window ("Hey Eden" = 10 messages, "Hey Eden talk" = 20).

### 2.3 Business instances (`modules/instances/instanceService.js`)
- One `whatsapp-web.js` client per business (`LocalAuth`, `data/instances/<id>/session`) with a maximum number of active phones.
- Each has its own admin numbers, playbook (`learn` adds owner lessons), handoffs, customer ledger (CSV and Sheets sync), branding and an optional Cloud API connection.
- The HTTP API (`modules/access/businessRoutes.js`) gates every route by actor role. Admin-number edits are administrator only, and `/:id/command` allows non-admins only `help`/`status`.
- `data/instances/` is currently empty on this server.

## 3. Features to bring into Wha Gwan

| Keep | Notes |
|---|---|
| Wake words (list above, voice transcripts included) | Per bot. A client's wake word applies only to their bot. |
| `[Eden]` / bot-echo loop marker and message-id dedupe | Required: Wha Gwan must never re-read its own sends as commands. |
| Owner private channel → Assimilis owner session, with request ids and no replay | Keep the "verified self chat + Creator number" binding, which is the strongest check here. |
| Approval offers ("Eden yes") | Becomes `yes <code>` with expiry for destructive or system commands. |
| `cmd:` help, status, learn | Mapped onto the new command tiers. `learn` becomes a playbook *draft* that still needs approval (R08). |
| `cmdtalk`/`cmdshut` and muted chats | Becomes per-chat quiet/ignore and handoff on/off. |
| Handoffs, holding message and `EV-` reference, staff alert | Already ported in R07/F35. |
| Voice-note transcription, receipt flags (never auto-approve) | Media through the verified media path (R10). Transcription needs a provider, keyed per client. |
| History import, customer profiles | F21; R13 customer directory. |
| Test-mode allowlist gate | Strongly recommended for the first real-number tests. |
| Direct "text +number" command | Creator only, with a confirmation code. It can message anyone as the owner. |

## 4. Risks found

- **R1. An admin number gets Hermes tools.** On the Eden line, any `ADMIN_PHONES` number in a 1:1 chat is treated as owner and sent to the Hermes API with `authorizedOwner: true`. That API runs the full agent (terminal, files). An admin number therefore has terminal access, which contradicts the new tier table (Admin: no code, system or terminal requests).
- **R2. Hard-coded creator number defaults.** `adminNumbers.creatorNumbers()` and the bridge fall back to a fixed number when `CREATOR_PHONES`/`ADMIN_PHONES` are unset. A missing environment variable silently grants owner rights to that number.
- **R3. A phone number is the only identity.** Number checks use `msg.from` (`@c.us`), or `getContact().number` for `@lid` senders. They are not tied to a canonical server account. WhatsApp increasingly uses `@lid` ids, so resolution can fail. It currently fails closed, which is correct, but owners can get locked out.
- **R4. WhatsApp account takeover = owner takeover.** Anyone controlling the owner's WhatsApp (or the linked phone's self chat) controls Eden and the owner session. A confirmation code sent over the same WhatsApp chat **does not** protect against a takeover. It only stops accidental, forwarded or injected commands. The real protection is approval in the logged-in web UI (see the engine design).
- **R5. Unofficial transport.** `whatsapp-web.js` automates WhatsApp Web. WhatsApp can ban numbers that behave like bots, and Web updates break it (`media.js` keeps three download strategies for this reason).
- **R6. Customer text reaches AI providers.** `cmdtalk` chats and business replies send customer messages to the provider. Consent wording is shown for `cmdtalk`, not for the business line.
- **R7. Mixed state files.** Histories, profiles, handoffs and receipts are JSON files under `data/` and the repo root (`receipts_seen.json`), not the hub database. Migration must be explicit and is out of scope (the old service stays the fallback).
- **R8. Memory.** Each WhatsApp session is a headless Chrome (about 200 to 450 MB). The 8 GB server had no swap until 2026-10-25; 4 GB swap was added.
- **R9. Duplicate bot.** pm2 `eleveden-bot` runs an older copy as root with its own sessions. If two processes link the same number, they fight over the session. Shakir should decide whether it is still needed.

## 5. What Wha Gwan has today (for comparison)
- Hub (`organelle/channels/wahgwan/hub`):
  - accounts (`whatsapp` cloud or qr, `gmail` oauth), bots, playbooks and versions;
  - dispatch outbox with last-mile rechecks, staff grants and handoffs;
  - customers, policy (24-hour window, pause, kill switch, retention) and media blobs.
- Staged and not public: the WhatsApp Cloud webhook ingress (`controlplane/wahgwan_ingress.py`), the send coordinator, the media fetcher, Gmail refresh, and the worker (disabled by default).
- The egress broker allows setup probes only. No real sends.
