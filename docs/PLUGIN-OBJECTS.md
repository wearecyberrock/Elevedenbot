# Plugin objects

DAOP phase 5. A plugin object is software Assimilis runs as a World object. Each one is named after the software plus
"assimilated", like `AppFlowy · assimilated`, and works like every other object: ports, wires and the canvas card.
**Full view** opens the plugin's own GUI.

## The rules (AGENTS.md section 7)

- **AGPL or GPL software comes in only as a plugin.** It runs as its own program, and Assimilis talks to it only over a
  connection: HTTP, MCP, the command line or IPC. Its code is never imported, linked or loaded inside Assimilis. Our
  changed version is published in its own public repo under its own licence.
- **Base Assimilis works without any plugin.** Removing one breaks nothing.
- **MIT and Apache software may be coded in directly**, keeping its copyright notice and licence file. Until it is, it
  runs as a plugin.
- Licences come from each repo's LICENSE file, not from a summary. The catalog records the date they were read.

## Where things are

| Part | File |
|---|---|
| The catalog: every plugin, its licence, how it connects | `webui/static/assimilis-plugins.json` |
| Health checks and protocol runs (the World's own server) | `webui/api/plugin_objects.py`, `POST /api/world/plugins` |
| Who may use each plugin (decided on the server) | `controlplane/business.py`, `GET` and `POST business/plugins` |
| The object in the World | `webui/static/assimilis-notes.js`, section "Plugin objects (DAOP phase 5)" |

The health checks run on the World's own server because it sits next to the plugins: on the desktop, or on the VPS for
hosted ones. The accounts service has no network of its own.

## Health checks

- The owner says where each plugin runs, on the plugin's card. The address is saved in
  `<STATE_DIR>/assimilis-plugins.json`.
- A check asks that address, and only that address, for the plugin's health page.
  - Any answer below 500 means up. A redirect counts as an answer, and it is never followed.
  - Assimilis reads at most 2 KB of the answer, and never passes it on.
- Results are kept for 15 seconds. Check now asks again.
- A plugin with no address to check (a desktop app, a command-line tool, an MCP server) shows why.

## Who may use each plugin

- The owner ticks the tiers on each plugin's card. Until then, only admins may use it.
- A member is told only the plugins their tier may use. The World refuses to add the others, and the + menu leaves
  them out.
- A member with no position, or with a role that can't be read, gets none.
- **Strix** is the owner's alone, and only against systems the owner runs.
- Every change is in the business audit log (`plugin.allow`).
- Not yet: a plugin's own GUI is reached at its own address, so it still needs its own sign-in. Sending plugin traffic
  through Assimilis's gate is a later slice.

## The Assimilis plugin protocol

A plugin we change to fit Assimilis (Roamies first) speaks this small protocol on its own address, loopback by default:

| Request | Answer |
|---|---|
| `GET /assimilis/health` | `200` with `{"ok": true, "name": "...", "version": "..."}` |
| `POST /assimilis/run` with `{"port": "in", "input": "<text>"}` | `200` with `{"output": "<text>"}` |
| `GET /assimilis/panel` | The plugin's full GUI, for Full view |

- When the object runs, the text on its IN port goes to `/assimilis/run`, and the answer goes out of OUT.
- Answers are at most 64 KB, and a run waits up to 30 seconds.
- Plugins that don't speak the protocol are checked by asking for their own page. Running one only checks it again.

Roamies' default address is `http://127.0.0.1:47811`. The fork (`wearecyberrock/Roamies`) needs this protocol added
to its sidecar before its object can do more than show that it isn't running.

## Adding a plugin

1. Read the repo's LICENSE file. AGPL or GPL means `"comes_in": "plugin"`; MIT or Apache means `"comes_in": "code"`.
2. Add an entry to the catalog. Give it an `id`, a `software` name and the matching `name` "<software> · assimilated".
   Fill in `repo`, `licence`, `connect` (`protocol`, `url`, `health`, `gui`, `hint`) and `does`.
3. Run `tests/test_plugin_objects.py`. It checks the licence rules and the names.
