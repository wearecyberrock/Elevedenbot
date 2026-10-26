# Wha Gwan linked phones: runbook

Live since 2026-10-26. A WhatsApp number is linked by scanning a QR code, like WhatsApp Web.

## How it fits together

- `assimilis-wahgwan-link` (user `assimilis-link`, Node, `organelle/channels/wahgwan/link/link.cjs`)
  runs one WhatsApp Web session per linked account. Sessions live in `/var/lib/assimilis-wahgwan-link/sessions/`.
  It holds no keys and stores no messages.
- `assimilis-accounts` runs the engine (`controlplane/wahgwan_link.py`) when `ASSIMILIS_WAHGWAN_LINK=1`.
  It listens on `/run/assimilis-wahgwan-link/accounts.sock` and answers only uid `ASSIMILIS_WAHGWAN_LINK_UID`.
- For each customer message, the engine stores it, runs the pipeline, asks the client's own model (their saved key,
  read for that one call) and sends the reply through the outbox. Replies go out automatically unless the bot's
  "Send AI replies automatically" switch is off.
- A reply typed on the phone, or sent from the Wha Gwan chat, pauses AI in that chat until someone turns it back on.

## Who answers what

| Message | Answered by |
|---|---|
| A customer writes to a client's line | That client's bot through **Hermes** (agent core, no tools), using their own key. If the main provider fails, it tries up to two fallbacks the client chose, each with their own key. |
| A client writes in their own "message yourself" chat | Their private assistant (Hermes, their keys). It knows their chats, but cannot send to customers or change settings. Replies start with `Wha Gwan ·`. |
| The creator or an admin writes in their self chat | `assimilis-owner-agent` (root): **Hermes, then agy, then Claude Code**. Replies start with `Assimilis · <engine>`. Requests that would change systems wait in Wha Gwan System → Requests, and run with tools only after approval. |
| Someone writes to a creator or admin line | That line's bot (its own keys), then Claude Code with every tool and MCP server off. The bot setting "reply only to these numbers" limits it during testing. |

Incoming messages: the link service puts its own listener in the WhatsApp Web page. The library's `message` event no longer fires on current WhatsApp Web, because the `isNewMsg` flag is gone. The listener resolves `@lid` senders to phone numbers. Each hand-off is logged as `forwarded` with its kind (inbound, self or phone) and the id type, never the text.

While the old ElevEden bot shares a number, the engine ignores `[Eden]` replies and `cmd…` commands. Send `cmdshut` in the self chat so the old bot stops answering on that number.

## Voice, images, follow-ups and agent sends

- **Voice notes and images** are read before replying, with the line owner's own keys in fallback order. Voice uses
  OpenAI Whisper or Gemini; images use OpenAI, OpenRouter, Anthropic or Gemini. They are stored as `[Voice note] …` or
  `[Image] …`. Without a usable key they say they were not read.
- **Follow-ups** are per bot and off by default (Bots → "Follow up quiet leads after N minutes"). There is one follow-up
  after N quiet minutes. In hunt mode there are two: the first at N/2, the second 3N later. Never after bye, no thanks or
  stop, never after sleep, busy or later, never in quiet or ignored chats or during a handoff, and only within 12 hours.
- **Agent sends:** `assimilis-send --to +number --text "…" [--image file]` (root) sends from the creator's or an admin's
  own connected line. Scheduling is left to the agents' own cron.
- **Identity:** owner replies say `Assimilis · …`. Ask "which agent/model answered?" to see the engine and what failed.

## Link a phone

1. Sign in to https://elevedenbot.tech/wahgwan as the owner of that line (a client, or the creator for their own line).
2. Phones & mailboxes → Add account → WhatsApp → **Linked phone** (skip this for an existing line such as BURMONTE).
3. **Link this phone**, then on the phone: WhatsApp → Settings → Linked devices → Link a device → scan the code.
4. Bots → open the bot → choose provider and model, paste the API key, then Save key and Save settings.
   Until then the line receives and shows messages but does not answer.

## Before turning AI on for a line the old bot also serves

The old `eleveden` bot keeps its own link. If both answer the same number, customers get two replies.
Turn off the old bot's auto-replies for that number first (for Shakir's own number: send `cmdshut` in his self chat).

## Operations

- Status: `systemctl status assimilis-wahgwan-link assimilis-accounts assimilis-owner-agent`.
- Hermes for client turns: `/opt/assimilis-wahgwan-hermes` (built by install.sh from `runtime/core-requirements.txt`
  with hashes, plus `anthropic==0.87.0`), running the pinned `runtime/hermes-release/hermes-agent`. Logs show event names only:
  `journalctl -u assimilis-wahgwan-link`.
- Install or update dependencies and units: `organelle/channels/wahgwan/link/install.sh` (idempotent).
  `deploy_live.sh` restarts the link service when its code changes.
- Turn the engine off: remove `/etc/systemd/system/assimilis-accounts.service.d/wahgwan-link.conf`,
  `systemctl daemon-reload`, then restart `assimilis-accounts` and stop `assimilis-wahgwan-link`.
  Chats stay in the hub.
- Never resolve the link uid by name inside `assimilis-accounts`. Its syscall filter forbids `connect`, and
  nss-systemd connects to systemd-userdb, so the service is killed with SIGSYS (seen on 2026-10-26).

## Known limits

- Images, voice notes and documents are stored as "media message" and not read. AI does not answer media
  without a caption.
- "hey Eden" and system requests from WhatsApp only point to the web workspace; nothing runs from WhatsApp.
- A send with no answer becomes "Not sure it arrived" and is never retried. Confirm it in the chat.
- `npm audit` flags puppeteer's browser-download and proxy dependencies and a zod issue in WebDriver BiDi.
  The service uses the system Chrome over CDP, so neither path runs.

## Capacity (measured 2026-10-26 on the 8 GB, 2-CPU server)

- A Hermes worker uses about 185 MB and handles one reply at a time (2–8 s). The default is 3 (`HERMES_WORKERS`), about 25–40 replies a minute.
- One linked phone (WhatsApp Web) uses about 600–700 MB, counted as PSS. This is the limit: about 4–5 more phones fit on this server.
- 20 clients with 15 customers each: chats are cheap. 20 phones need about 13–14 GB, plus about 1 GB for 6 workers, so use a 16 GB server or split the link service across two hosts.

## Old bot status (2026-10-26)

The `eleveden` service runs only the BURMONTE line (876-809-0451). Its Eden agent is off (drop-in
`/etc/systemd/system/eleveden.service.d/no-eden-agent.conf`). The duplicate pm2 `eleveden-bot` was removed; its files
remain in `/root/Elevedenbot`. To retire it: link BURMONTE in Wha Gwan, save their key, then
`systemctl disable --now eleveden`.
