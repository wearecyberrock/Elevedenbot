# Assimilis World: the architecture (2026-11-16)

This page explains how the World is built: what an object is, how objects connect, where they run, and how the agent
changes them. It was written from `main` at `3da4ee77`. For details on single parts, see `OBJECT_WORLD_FLOWS.md`
(port types, triggers, approvals), `OBJECT_WORLD_UNITS.md` (MPU, TPU, PPU, ARCI, ASCI) and `ASSIMILIS-MAP.md` (every
service).

## The idea in one paragraph
A canvas is a program you can see. Every part of a business system is an **object** on the canvas: a note, records,
an AI brain, a WhatsApp inbox, an automation, a PDF report, a website. Objects have **typed ports**, and **wires**
carry one object's output into another's input. Objects nest: a **sub-canvas** is a whole canvas inside one object.
New kinds of object can be made on the spot. The canvas keeps running on the server when no browser is open, and the
**agent can read and change the canvas it lives in**, with the owner approving the big changes.

```
┌────────────────────────── a canvas ──────────────────────────┐
│  [Records]──table──►[AI brain]──text──►[PDF report]──► email  │
│  [Note]─────text───►[Automation]        [Sub-canvas]          │
│                                          ├ port_in ► … ► port_out
└──────────────────────────────────────────────────────────────┘
       saved as JSON ─► server copy ─► server runner (every minute) ─► inbox ─► the World shows results
                                   ▲
       agent (Hermes) ─ summary ───┘── build (blueprints) · tune (patch) · propose (owner approves)
```

## 1. Objects
- **45 types** today, in `TYPE_META` at the top of `webui/static/assimilis-notes.js`. They fall into groups:
  - **AI and processing:** `ai`, `tpu`, `mpu`, `ppu`, `arci`, `asci`, `code`, `math`, `circuit`;
  - **data:** `note`, `table`, `records`, `doc`, `graph`, `vault`, `custom`;
  - **connections:** `mcp`, `api`, `comms` (Wha Gwan), `website`, `office`, `engine`;
  - **running on its own:** `automation`, `report`;
  - **structure:** `subcanvas`, `port_in`, `port_out`, `frame`;
  - **business and OS:** `people`, `hq`, `bizhub`, `manager`, `sysmap`, `agents`, `tasks`, `logs` and more.
- **An object is plain JSON:** `id`, `type`, position and size, `title`, plus its own fields (for example `prompt`
  and `schedule` on an automation, `emails` and `sections` on a report).
  - The fields are the changeable parts.
  - The look and the behaviour live in code, once per type: a body builder (`build…BodyHtml`), an output
    (`objectOutput`) and API handlers on `AssimilisWorld`.
- **Custom objects** (`custom`) are object types made by the AI or by people.
  - A type is a definition: name, ports and code. Definitions are kept in the object-type library
    (`types_get` / `types_put`).
  - The code runs in a sandboxed iframe (`sandbox="allow-scripts"`, no same-origin), so it cannot touch the World or
    the account.
  - This is where outside code plugs in as an object (AGENTS.md section 7, plugin rules).

## 2. Ports and wires
- **Ports have types:** `text`, `json`, `url`, `media`, `table` and `signal`/trigger.
  - Each input type accepts a set of output types (`PORT_ACCEPTS`).
  - A wire that does not fit is refused, with the reason shown.
- **Data wires** carry a value. **Trigger wires** (dotted) mean "run this when that one finishes"; a wire from an
  ERROR output fires only on failure.
- **The flow engine in the browser** (`propagateDownstreamFrom`, the flow runner):
  - it runs downstream objects;
  - it stops after 40 steps (`FLOW_MAX_STEPS`);
  - it never visits an object twice in one flow;
  - it asks for approval before actions that need it.

## 3. Nesting
- A **sub-canvas** holds its own `inner.objects` and `inner.wires`.
- Its `port_in` objects are its inputs and its `port_out` objects are its outputs, so a whole system becomes one box
  that can be wired into a bigger one.
- Nesting goes up to 6 levels deep in the server runner.
- A sub-canvas can be run from outside ("Run inside").

## 4. Where it runs
| Place | What runs there | How |
|---|---|---|
| **Browser** (the World page) | Every object type, flows, triggers, approvals, custom objects | The flow engine, live while you watch |
| **Server runner** (`webui/api/world_runner.py`) | `automation` and `report` objects, on a schedule, a webhook or "Run now" | The `assimilis-world-runner.timer` knocks every minute. The runner reads the server copy of each canvas, feeds each due object what is wired into it, and writes the result to the canvas **inbox**. |
| **Desktop app** | The same World, from the bundled runtime on `127.0.0.1` | The same code as the VPS |

- **What the server can read** (`output_of`): notes, records, tables, math, AI brains (their last answer),
  automations, reports, sub-canvas outputs, and custom objects (their **last output saved by the browser**).
- **Schedules:** `every 15m`, `hourly`, `daily 08:00`, `weekly mon 09:00`, `monthly 1 08:00`, `monthly last 17:00`.
- **Webhooks:** an automation with a hook token gets events from a website; they wait in the inbox until the next
  minute's run.

## 5. Saving and sync
- A canvas is saved as **one JSON text** (up to 8 MB) per canvas id, in the World canvas folder on the server.
- **Sync between devices:**
  - each device says which server copy its change was made on (`base_saved_at`);
  - if another device saved since then, the server refuses, and the World merges **by object** (three-way, per item
    list) and saves again;
  - wires to objects that no longer exist are dropped.
- **The inbox** sits next to each canvas and holds:
  - the runs (results of server runs);
  - the events (webhooks);
  - the proposals;
  - the tunings.
  The World polls it every 60 seconds while the page is visible.

## 6. The agent and the canvas
- **summary:** the agent reads a compact view of a canvas (objects, ports, wires).
- **build:** blueprints and recipes add whole systems (objects plus wires), laid out and then checked.
- **patch (tune):** the agent may change fields on objects that exist. It cannot add, remove or retype them this way.
  The World applies the tunings when it next polls.
- **propose:** anything bigger becomes a proposal that the owner applies or dismisses; the weekly self-review uses
  this.
- **In chat:** the AI brain answers with `<canvas_mutate>` blocks that the World applies, and Ctrl+Z undoes them.

## 7. The services around the World
| Service | Job | Why it is separate |
|---|---|---|
| **World server** (`assimilis-webui`) | Pages, canvas storage, the runner, the World APIs | It holds the canvases and the AI |
| **Accounts** (`assimilis-accounts`, `wahgwan_link.py`) | Accounts, roles, HES, the Wha Gwan hub, email routing | It is sandboxed and **cannot open network connections** |
| **Parallel** (`assimilis_parallel.py`) | Sends email, Web Push and Google calls for the accounts service | The only part with outbound network for those jobs |
| **Owner agent bridge** (`owner_agent.py`) | Owner agent turns; a private spool for sends (`assimilis-send`, World reports) | Root-only drop folder, so only trusted local code can send |
| **WhatsApp worker** (`link.cjs`) | The WhatsApp Web sessions | Isolated from the rest |
| **Device link** (`device_link.py`) | The desktop and other devices talk to the server | Bound tokens per device |

## 8. Why it is different
Other tools have parts of this:
- Node-RED and n8n have wired nodes;
- ComfyUI has an AI node graph;
- Notion and Obsidian have canvases;
- agent frameworks have graphs written in code.

The World puts them together. Documents, data, AI agents and automations are all wired objects on one live canvas.
That canvas nests, grows new object types, runs on a server by itself, and can be redesigned by its own agent, with
the owner approving.

## 9. Known limits (the plan to fix them: `plans/pending/2026-11-16-WORLD-ENGINE-PLAN.md`)
1. **Two engines.** The browser runs every type with typed ports and triggers. The server runs only automations and
   reports, passes plain text, ignores trigger wires, and uses the browser's last result for custom objects. A
   system can work on screen and behave differently at 3 a.m.
2. **Types are checked only in the browser.** The server, the agent's blueprints and tunings do not check port types.
3. **One very large file.** The World is one 18,300-line script, and `webui/api/routes.py` is about 36,000 lines.
4. **One JSON text per canvas.** Up to 8 MB, merged by object after a conflict. Fine for one owner; not for a team
   editing at the same time.
5. **Minute ticks and polling.** Webhook events wait for the next minute, and the World checks the inbox every 60
   seconds.
