# Assimilis map (2026-11-15)

One page: each part, what it does, and how the parts talk. Read from source on `main` @ `d066de7a`. It's written
for the Phase J pilot (`docs/PILOT-ONE-EPISODE.md`), so the parts that pilot touches get the most detail.

## The parts

| Part | Path | What it does |
|---|---|---|
| **World server** | `webui/server.py`, `webui/api/routes.py` | The Hermes WebUI fork, with Assimilis on top. It's a stdlib HTTP server on `127.0.0.1:8790` (8787 in Docker). `routes.py` dispatches every `/api/*` path, about 36k lines in one file. |
| **The World** | `webui/static/assimilis-notes.js`, `notes.html`, `assimilis-core.js` | The "Simulacrum Canvas": objects with ports, sub-canvases, the TPU (token pruning), MPU memory stores and the AI Brain chat. It's one 18k-line IIFE. Its brain depth is the Core (`assimilis-core.js`): every node and memory as light inside one full-screen core, where you talk to it (`docs/BRAIN-VIEW.md`, slice 5). |
| **World APIs** | `webui/api/` | `usage_ledger.py` writes one JSONL row per turn and holds the daily/monthly limits (80% warn, 100% over). `full_auto.py` is one switch: approvals off, and devices run without asking. `device_link.py` is the agent link: device registry, a message queue, device tokens. `world_memory.py` holds the MPU stores (word-overlap search, credentials refused). `world_promises.py` keeps what the owner said they'd do and when, for the Core's reminders. `world_manager.py` shows machine and service status and puts non-critical units to sleep or wakes them. |
| **Hermes agent** | `ElevEden Platform/eden-agent/` | Nous Research's Hermes Agent (MIT), the engine: tools, skills (`skills/`, `optional-skills/`, with frontmatter and authoring rules in `skills/AGENTS.md`), approvals, the gateway and the curator. The WebUI runs its turns from `HERMES_WEBUI_AGENT_DIR`. |
| **Account service** | `controlplane/` | Port 8793: logins, invitations, roles, `/assimilis-api`, the Wha Gwan link engine, the HES API and the owner-agent bridge. It also holds the agent-side CLIs (`device_link_cli.py`, `world_canvas_cli.py`). |
| **Owner gate** | `webui/deployment/owner-gate.mjs` | Port 8792. nginx `auth_request` checks the sign-in and passes `X-Assimilis-Owner` to the World server, which trusts that header only from a trusted proxy peer. |
| **Desktop ("Jarvis")** | `components/assimilis-desktop/` | An Electron app. `main.js` holds the windows, shortcuts and the key hook (uiohook). In `lib/`: `brain.js` and `localserver.js` (the bundled Python, World and Hermes on 127.0.0.1), `link.js` (device-link rules), `memsync.js` (5-minute memory sync), `usage.js`, `voice.js`, `talk.js`, `hands.js`/`uia.js` (screen control), `update.js`. |
| **Wha Gwan** | `organelle/channels/wahgwan/`, `controlplane/wahgwan_connectors.py`, `webui/deployment/wahgwan.*` | The communications hub: a SQLite metadata and queue core (`hub/`), transports, link and staged dispatch. Its README says plainly that it's a **disconnected preview**: no provider is connected and nothing has been sent. The legacy ElevEden bot (`gemini-whatsapp-bot-clean`, port 3000) still carries real WhatsApp. |
| **Runtime safety** | `runtime/` | The tenant worker, authority IPC, egress broker and licence inventory. Staged and not yet promoted. |
| **Docker image** | `deploy/docker/Dockerfile`, `docker-compose.assimilis.yml` | Builds on `webui/Dockerfile` (`/apptoo`) and adds Hermes at `/opt/hermes`, plus `controlplane` and the engine. It runs one container on `127.0.0.1:8787` with a password and two volumes. CI checks that it boots. The VPS doesn't run this image yet: it uses systemd units under `/opt/assimilis`, which pull `main`. |

## How they talk

```
Browser / phone ─HTTPS─► nginx ─auth_request─► owner-gate (8792) ──X-Assimilis-Owner──► World server (8790)
                                   └──────────► accounts / controlplane (8793)                │
Hermes agent turns ◄── in-process / subprocess from routes.py ─────────────────────────────────┤
Agent CLIs (device_link_cli, world_canvas_cli) ──127.0.0.1:8790 + owner header──────────────────┤
Desktop (Electron) ──HTTPS + Bearer device token, POST /api/device-link every 5 s ─────────────┘
       └─ its own bundled World on 127.0.0.1 (localserver.js); memory sync every 5 min; usage rows through the World window
Legacy ElevEden (3000) ── real WhatsApp today;  Wha Gwan hub ── metadata/queue preview, not connected
```

**The device link is the only channel built for a machine that isn't the server.**
- A device registers once, then polls every 5 seconds.
- Messages wait in `<STATE_DIR>/device_link/messages.json` until the target fetches them.
- The target runs the command and posts a `result`.
- Message kinds: `ask`, `chat`, `open_url`, `open_path`, `notify`, `shell`, `status`.
- A device token may only use `register`, `poll`, `send`, `result` and `get`.
- The Phase J pilot adds one more kind (`pipeline`) and one Mac-side executor that runs only named jobs (see the pilot doc).

## Weaknesses (each with a file:line)
These are suggestions for Shakir. He has full control of Assimilis and decides what to fix, when, and how
(Darnell, 2026-11-15).


**Security**
1. **A device token isn't bound to a device.** Any token can register or poll under any device id, so it can take another device's commands (`webui/api/device_link.py:179`, `:245`). The `from` field is never checked either, so a token can pose as `server` or `world` (`device_link.py:214`).
2. **New devices default to Auto, not Ask.** The plan said Ask (`device_link.py:195`). Only `shell` still asks on the device (`components/assimilis-desktop/lib/link.js:4`).
3. **In Full Auto, a `shell` command from the server runs on the desktop without a dialog** (`components/assimilis-desktop/main.js:1722`, `:1747`). Combined with item 1, whoever holds any device token can run commands on the owner's PC once Full Auto is on.
4. **Any local process on the VPS is the owner.** The World server trusts `X-Assimilis-Owner` from loopback (`webui/api/auth.py:1017`), and the CLIs hard-code the owner name (`controlplane/device_link_cli.py:22`). A tenant worker or a compromised tool on the same host gets owner rights.
5. **Full Auto rewrites the active profile's `config.yaml` approvals to `off`** (`webui/api/full_auto.py:59`). A crash between the save and the state file (`:64` to `:70`) loses the earlier mode, so the next "off" restores `manual`.

**Multi-user gaps** (Phase 1 territory)
6. **The device link has one store for the whole server**, with no account or tenant key (`device_link.py:41`).
7. **The usage ledger and its limits are per server, not per account** (`webui/api/usage_ledger.py:22`, `:55`), so a token budget for each role can't be enforced yet.
8. **MPU memory stores are keyed by object id only** (`webui/api/world_memory.py:29`). There's no account scope on recall.

**Performance**
9. **Every poll rewrites both JSON files**, even when nothing is waiting (`device_link.py:264`, `:270`). Each linked device costs two full-file writes every 5 seconds.
10. **One 36k-line `routes.py` and one 18k-line `assimilis-notes.js`** (the `/api/device-link` branch is at `webui/api/routes.py:18369`). Every route change touches the same file, reviews are slow, and the World ships as one large script.
11. **Usage recording swallows every error** (`usage_ledger.py:51`). A full disk or a bad path silently stops the spend numbers that the limits depend on.

**UX and learning curve**
12. **Wha Gwan looks live but isn't connected** (`organelle/channels/wahgwan/README.md:1`). Anyone planning a "message me on WhatsApp" step has to use the legacy bot or nothing.
13. **The VPS doesn't run the Docker image the docs describe** (`docker-compose.assimilis.yml:27` vs the systemd steps in `plans/pending/2026-11-15-VPS-AGENT-DO-THIS.md:49`). That leaves two deploy paths to keep in step.
14. **In the repo's nginx config, a device token can't reach the device link from outside.**
    - Every `/assimilis/` request must pass the owner check (`webui/deployment/nginx-site.conf:268`), and its
      `Authorization` header is removed (`:278`). So a desktop's bearer token never gets to `/api/device-link`
      unless the live config differs.
    - This branch adds a narrow `/assimilis-link/api/(device-link|episode-pilot)` location (`:55`). It accepts only
      `POST` with an `adlk_` bearer token, is rate-limited, and clears the owner header and cookies.
