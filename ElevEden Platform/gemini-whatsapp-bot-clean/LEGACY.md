# Legacy backend: the original ElevEden WhatsApp bot

This folder is the original ElevEden platform. It still runs on the server as
`eleveden.service` (`node index.js`, port 3000, from `/opt/Elevedenbot`) and is
kept for one job: **the WhatsApp Web connection for business bots** (many phones,
sessions, BURMONTE, broadcast, handoff). Assimilis's own Wha Gwan hub does not yet
send messages, so this bot remains the live WhatsApp line.

Do not move or rename this folder without updating the server: the paths below
point at it.

## What was removed (2026-11)

Chappa, Quantgent, Vigil and God's Red Eye now run inside Assimilis
(`organelle/chappa`, `organelle/quantgent`, Sekki). Their old copies here were
removed: `modules/chappa-bot` (including its copy of the God's Eye build),
`modules/quantgent`, `modules/vigil`, `modules/redeye`, the `vigil/` submodule,
`config/tools_catalog`, the Quantgent scripts and webhook, their tests, and 15
`*.bak` backup files. The `/chappa`, `/quantgent`, `/api/chappa/*`,
`/api/quantgent/*`, `/api/vigil/*` and `/webhook/tv` routes are gone; the old
public `/quantgent` exception in the access rules is closed.

Eden's defense scan (`scripts/defense_guard.py`, used by the Hermes controller's
monitoring pulse) moved here from the old Chappa folder.

## What still runs here

| Part | Folder |
| --- | --- |
| WhatsApp Web sessions, client registry, test-mode gate | `modules/whatsapp/` |
| Business bots, playbooks, customer journey | `modules/business/`, `modules/instances/` |
| Human handoff, broadcast, follow-ups | `modules/handoff/`, `modules/broadcast/` |
| Accounts, roles and the admin login | `modules/access/` |
| Platform runtime, providers, budgets, Eden (Hermes) bridge | `modules/platform/`, `modules/gateway/`, `modules/manager/` |

## What outside this folder depends on it

| Dependant | Uses |
| --- | --- |
| `webui/deployment/assimilis-webui.service` | `HERMES_WEBUI_AGENT_DIR` points at `../eden-agent` beside this folder |
| `components/carmic/render_job.cjs` | Puppeteer from this folder's `node_modules` |
| `components/angel` (moved out of this folder) | the live Angel board file still sits in this folder's `angel/board.json` on the server; Angel finds it there |
| `integration/terminal` (`assimilated vigil`) | the saved Vigil state in `data/vigil/state.json`; it no longer updates, and the terminal labels it as saved evidence with its date |

## Tests

`npm test`, or one file: `node tests/<name>.js`. Browser tests need
`PUPPETEER_EXECUTABLE_PATH`. After this cleanup, 56 of 69 test files pass; the 13
that fail also failed before it (most need the server's files or credentials).
