# Automation report: Wha Gwan engine run (2026-10-25)

**Live:** `81906e5c` on `main`, deployed with `controlplane/deploy_live.sh`. Every deploy ran the full test gate, backed up state and passed the health check.
**Waiting for Shakir's "yes":** Phase 5 (broker routes, nginx, the egress service). Nothing in Phase 5 is applied.

## Tests at `81906e5c`
| Suite | Result |
|---|---|
| controlplane (`unittest`) | 144 OK |
| wahgwan hub and engine (`unittest`) | 146 OK |
| runtime (all 10 files, including containment) | OK (deploy gate) |
| UI: hub, setup, owner gate, team (`node --test`) | 68 / 68 |
| Phase 5 branch `feat/wahgwan-connect-prep` at `4ac12f98` | broker 12 OK, nginx webhook and callback 2 OK |

## What changed, by phase

**Phase 1: study of the current WhatsApp setup.** See `docs/WHATSAPP_CURRENT_STATE.md`: the flows, the features to keep, and risks R1 to R9.

**Phase 2: UI redesign (live).**
- WhatsApp look with the original ElevEden doodle wallpaper and chat-bot mark.
- Left menu: Inbox, Handoffs, Customers, Bots (Studio cards), Phones & mailboxes, Channels, Settings (setup wizard), plus Wha Gwan System for developer and admin. Staff see only Inbox and Handoffs.
- **Red `not_found` bar fixed:** routes the server hasn't switched on now hide their panel.
- System page: totals and 14-day charts across clients, with no message text.
- All element IDs and API contracts are unchanged. New tests cover each role, staged-route gating, Channels and System.

**Phase 2b: clean-room LangBot study.**
- `docs/langbot-study/{SPEC,GAP,PROVENANCE}.md` were written by a separate study agent. The builder (this session) never read LangBot source.
- Studied commit: `33653244` (v4.11.3+27). Its licence is **Apache-2.0** since September 2025 (it was AGPL-3.0 before); we still treat the code as off-limits.
- GAP: 11 have, 22 adapt, 22 build, 18 skip.
- `grep -ri langbot` outside the docs finds only the "design studied clean-room" comment.

**Phases 2b-B, 3 and 4: engine (live, but its routes are staged).**
- `engine/adapters.py`:
  - WhatsApp Cloud and Gmail are live adapters that build exact broker operations;
  - seven other channels refuse to act and say "Coming soon";
  - `GET /v1/wahgwan/channels` (staged) feeds the Channels page.
- `engine/pipeline.py`, stages in this order:
  1. echo guard;
  2. commands;
  3. owner "hey Eden" (Creator or developer, on their own line only);
  4. quiet/ignore;
  5. bot, then wake word;
  6. rate limit and strikes;
  7. handoff;
  8. client BYOK runtime.

  A client without a key gets "not configured": the owner is alerted, never the customer, and the owner's keys are never used. The owner reply status line is `Assimilis · <provider>/<model>`, or `Assimilis error: <reason>`.
- `engine/commands.py` implements the tier table. Tests cover:
  - every tier attempting every command (84 cases);
  - a spoofed name, an unmapped number, a forwarded command and the bot's own echo;
  - confirmation codes that are single-use, bound to the identity, the chat and the request, and that expire.
- `hub/engine_state.py`:
  - **verified numbers:** a code is sent to the number and confirmed by the logged-in account, and the account is re-read on every lookup;
  - per-chat quiet/ignore flags;
  - an audit row for every command.

**Operations.**
- `/opt/assimilis` is now a sparse git checkout on branch `deploy`. Deploys use `deploy_live.sh`.
- 4 GB swap was added because the server had about 130 MB free.

## Coming soon (truthfully labelled in the UI)
- Telegram, Discord, Slack, Signal, Matrix, Microsoft Teams and Web chat.
- Gmail inbound (history polling) and voice-note transcription.
- QR-linked WhatsApp, until reviewed.

## Not live yet: needs Phase 5
- Real sends and media.
- The webhook and private setup routes.
- The egress service.
- The worker that runs the pipeline against real traffic.
- The owner "hey Eden" call into Assimilis, which goes through the egress service to Hermes on 127.0.0.1:8642.

## Open risks
- **R1 (old bot):** any `ADMIN_PHONES` number in a 1:1 chat on the Eden line gets the Hermes agent **with tools**. The new tiers refuse admins, but the old service still runs this way.
- **R2 (old bot):** a hard-coded default Creator number is used when an environment variable is missing.
- **R4:** a WhatsApp takeover equals a Creator takeover. The confirmation code arrives in the same chat, so it stops accidents and forwarded or injected commands, **not** a stolen phone. Recommendation: approve system-changing requests in the logged-in web UI instead.
- **Inference providers:** the broker supports only OpenAI and OpenRouter for BYOK, while the UI also offers Anthropic and Gemini. Each needs an exact broker route.
- **Duplicate bot:** pm2 `eleveden-bot` (`/root/Elevedenbot`) still runs as root next to `eleveden.service`.
- **Leftover processes:** five orphaned test browsers. Stopping them was blocked by the permission system.

## Decisions for Shakir
1. **"yes" to Phase 5,** exactly as written in `docs/PHASE5_CONNECT_PROPOSAL.md`.
2. Whether system-changing "hey Eden" requests are approved in the web UI (recommended) or only by `yes <code>` in WhatsApp.
3. Keep or retire pm2 `eleveden-bot`.
4. Whether AI replies to customers go out automatically or wait for approval in the inbox. The outbox supports both; the default is approval.
