# Assimilis Memory: integration plan (for Assimilis on the VPS)

## What the owner asked for

Bring the Obsidian vault into Assimilis to boost memory. Use it as the live web
node view of the whole system: every part, what each is doing, agents' activity
along the connections, and failing parts in red. It must be searchable at every
level, from the GUI down to skills, and hold the class notes. It belongs in the
Tools menu as Assimilis Memory (queue item 4) and should use ANANSI if it helps.
It must connect to everything: HES, Wha Gwan, the agents, Vigil, Angel and so on.

## What is already done (this commit)

- `assimilis-memory/` is an Obsidian vault with all 9 plugins and the class notes.
- `system/` has 34 notes, one per part. Each has `level`, `status`, `health`,
  `active`, `last_seen` and typed links (`uses`, `parts`, `see`). `health` is
  `unknown` everywhere until the mirror below runs.
- The graph colours are set in `.obsidian/graph.json`: red failing, orange
  degraded, green ok, then colour by level.
- `dashboards/System Status.md` holds Dataview tables.

## Decisions

1. **Do not install the Obsidian app on the VPS.** It is a desktop app; the
   server only needs the vault files. The owner uses Obsidian on his PC and
   laptop. The live view on the web is Assimilis's own page (step 3).
2. **Do not run the Obsidian plugins on the server.** They only run inside
   Obsidian. Do not copy code from Copilot (AGPL-3.0), Advanced Tables (GPL-3.0)
   or Smart Connections (custom licence): any of these would conflict with the
   Assimilis licence. MIT plugins (Dataview, Text Generator, Quiz Generator,
   Claudian, Math Convert, Calendar) may be studied or reused with credit.
3. **Keep the repo vault and the live vault separate.** `assimilis-memory/` in
   this repo is the reviewed seed: structure, system notes, settings. The live
   vault, whose health and activity change every minute, lives in a writable
   folder on the VPS and in its own private git repository. That keeps the code
   history free of status churn.
4. **The notes stay the source of truth.** The web page and agents read the
   notes. The mirror only writes the `health`, `active`, `last_seen` and
   `health/…` tag fields.
5. **It is owner-only first.** Client workspaces get their own vault later,
   under the tenancy rules (`webui/docs/ASSIMILIS_TENANCY_CONTRACT.md`).
   Contacts' WhatsApp messages are never written into the vault.

## Steps

### 1. Live vault on the VPS
- Create `/var/lib/assimilis-memory/vault`, seeded from `assimilis-memory/`. Make it
  its own git repository with a private remote (for example
  `wearecyberrock/assimilis-memory`) so it can sync with Obsidian.
- On the owner's PC: point the Obsidian Git community plugin at that remote.
  Check the plugin's licence before relying on it.
- On each deploy: copy new or changed `system/` notes from the repo seed into the
  live vault without overwriting the mirror-owned fields.

### 2. System Mirror (`assimilis-mirror.service`, a small separate unit)
The accounts service cannot do this: its sandbox blocks `connect()`, so it cannot
ask systemd. Run a separate unit with read-only probes, about once a minute:

| Part | Probe | Health |
|---|---|---|
| services (nginx, assimilis-webui, -webui-gate, -accounts, eleveden, owner agent, AssimilisParallel, link) | `systemctl is-active`; HTTP `/__health` where it exists | `failing` if inactive or not 200 |
| Wha Gwan Link Engine | `link_state` in `hub.sqlite3` | `degraded` if a line is disconnected |
| Owner Agent Bridge / agents | owner and agents socket connected; jobs in flight | `active: true` while a job runs |
| HES | last `hes_pass` time, enabled users | `degraded` if the tick is older than 5 min |
| Vigil | its own status file or endpoint | as Vigil reports |

It writes:
- each note's front matter (`health`, `active`, `last_seen`, and the `health/…`
  tag), done atomically;
- `status.json` (every part plus recent events), which the web page reads;
- a commit to the live vault repo at most every 10 minutes, only when something
  changed.

### 3. Assimilis Memory page (`/memory`, in the Tools menu)
- **Files:** `webui/deployment/memory.{html,css,js}`, the same pattern as
  `hes.*`. Vanilla JS, strict CSP, no CDN.
- **API:** `controlplane/memory_api.py` under `/v1/memory/`:
  - `graph`: nodes, edges, health, active
  - `search?q=&level=`: full text over notes
  - `note/<path>`: one note as sanitised Markdown
  - `events`: recent activity

  It reads the live vault (read-only) and `status.json`. Add it to the
  deployment allowlist behind `ASSIMILIS_MEMORY=1`, owner-only.
- **Graph:** a force-directed graph in SVG or canvas.
  - Node colour is health, falling back to level.
  - Edges are the typed links.
  - A part with `active: true` pulses, and its edges animate to show agent work
    flowing.
  - Level filter chips (GUI, services, organelles, engines, skills, school),
    search, and click to open the note in a side panel.
  - It polls `graph` every 5 s.
- **Menu:** in `webui/static/assimilis-tools.json`, change the `memory` entry to
  `status: "preview"` and `url: "/memory"` (the generic link code already
  handles it).
- **Angel:** retire Angel's old network map (`/angel/network`). Angel's task-board
  items show here as active edges.

### 4. ANANSI as the memory engine
- Vault notes are ANANSI nodes. The front matter already uses ANANSI's typed
  links (`uses`, `parts`, `see`; add `extends` where needed).
- Map ANANSI's layers onto the vault:

  | ANANSI layer | In the vault |
  |---|---|
  | L0 hot list | `Assimilis.md` and the dashboards |
  | L1 relations | the links |
  | L2 groups | the folders (`system/`, `school/`, …) |
  | L3 harnessDNA | the system notes |

- The ANANSI Hermes plugin (`ElevEden Platform/anansi/hermes-plugin`) recalls
  vault notes in `pre_llm_call`, so the owner's agents answer from the notes,
  including the class notes.
- Agents write a short session note under `agents/` (what they did and which
  parts they touched). The mirror marks those parts `active`.

### 5. Connections to the other systems
- **HES:** a daily summary note (opt-in). Memory-recall quests come from
  `school/` notes ("what I covered vs what I remember"). Class notes link to the
  timetable in `assimilis-images/school/`.
- **Wha Gwan:** owner decisions and handoffs only, never contacts' message text.
- **Vigil:** alerts set the affected part's `health`.
- **The Consumer and the vault:** a pinned item in `assimilis-vault/` gets a note
  under `system/` when it enters digestion, with `status: queued`.

## Verification
- **Mirror:**
  - stop a test service, and its note turns `failing` within 2 minutes;
  - the graph shows it red;
  - start the service again, and it turns green;
  - no commit is made when nothing changed.
- **API:** 401 when signed out, 403 for clients and staff, path traversal
  refused (`note/../../etc/passwd`), search limited to the vault.
- **Page:**
  - renders all 34+ parts;
  - the level filter and search work;
  - clicking a node opens its note;
  - an active agent job makes its node pulse;
  - no CSP violations;
  - usable on a phone.
- **Obsidian on the PC:** pull the live vault; the graph colours match `/memory`.
- **ANANSI:** ask the owner agent "what does the Account Service do?". The answer
  should cite `system/Account Service.md`.

## Not decided yet (ask the owner)
- Whether the live vault's private repo is a new repository or a branch.
- Which agent session details are worth keeping in `agents/` notes.
- Whether to publish a read-only notes site (Quartz, MIT) for school notes later.
