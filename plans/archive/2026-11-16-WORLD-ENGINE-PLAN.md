# World engine plan: one engine, checked types, smaller files, team-ready storage, instant events (2026-11-16)

**Why:** the World's object system is the most original part of Assimilis (see
`docs/ASSIMILIS-WORLD-ARCHITECTURE.md`). Five limits stop it from becoming a platform that customers and other
developers can build on. This plan fixes them in order, each phase shipping with tests.

**Priority:** the owner decides when this starts. Today AGENTS.md section 7 says DAOP comes first.

## Phase 1: one engine (browser and server do the same thing)
**The problem:**
- The browser runs every object type, with typed ports and trigger wires.
- The server runner runs only automations and reports, passes plain text, ignores triggers, and uses the browser's
  last saved result for custom objects.

**The work:**
1. **An object contract per type**, kept in one file the browser and the server both read
   (`webui/static/world/contract.json`). For each type it lists:
   - its ports, each with a name, direction and data type;
   - how it runs: `pure` (computes from its inputs), `ai` (calls a model), `io` (reaches outside), `store`
     (reads or writes records or memory) or `view` (shows only, never runs).
2. **A server engine** (`webui/api/world_engine_run.py`) that runs a canvas like the browser does:
   - order by the wires;
   - typed values;
   - trigger and ERROR wires;
   - the 40-step limit and no object visited twice;
   - nested sub-canvases;
   - approvals turned into proposals.
   The runner calls it in place of its own text-only loop. Automations and reports keep working as today.
3. **Custom objects on the server.** Run their code in the existing server sandbox (`webui/api/asci_sandbox.py`, which ARCI uses through `/api/asci/run`), with the same
   inputs and outputs as the iframe, so a custom object no longer depends on a browser having opened it.
   - No network or file access from inside the sandbox.
   - Time and memory limits.
4. **The browser uses the same contract** for its port types and run kinds, so the two cannot drift.

**Done when:** a set of test canvases (with notes, records, AI, PPU, custom objects, triggers, an ERROR branch and a
sub-canvas) gives the **same outputs** in the browser engine (run in node) and in the server engine. The test fails
if either changes alone.

## Phase 2: types checked everywhere
**The problem:** only the browser refuses a wrong wire. Blueprints, the agent's tunings and server writes are not
checked.

**The work:**
1. **The server checks every wire** it is given against the contract (`put`, blueprint builds, proposals). A wrong
   wire is refused with the same message the World shows.
2. **The agent's summary** includes each port's type, so the agent builds correct wires the first time.
3. **Blueprints** are checked before they are offered, and a failing one comes back with the reason.

**Done when:** tests show that a wrong wire is refused on each path (the World, a blueprint, a proposal, a direct
`put`), and the agent's summary carries the types.

## Phase 3: smaller files (one module per object type)
**The problem:** the World is one 18,300-line script; `webui/api/routes.py` is about 36,000 lines. One change can
break something far away.

**The work:**
1. Split `assimilis-notes.js` into:
   - a **core** (canvas, wires, sync, history);
   - **one module per object type** in `webui/static/world/objects/<type>.js`, holding its defaults, body, output
     and handlers;
   - one **registry** that loads them.
   Plain `<script>` files, no build step, so the server and the desktop app serve them as today.
2. Move **one type at a time**, starting with the newest (report, office, engine, website), with the existing tests
   passing after each move.
3. Split the World routes out of `routes.py` into `webui/api/world_routes.py` the same way.

**Done when:**
- no file in `webui/static/world/` is over about 1,500 lines;
- every existing World test passes;
- the cache version is bumped once at the end.

## Phase 4: storage a team can share
**The problem:** a canvas is one JSON text of up to 8 MB, merged by object after a conflict. Fine for one owner, not
for a team editing at the same time.

**The work:**
1. **Store changes as small operations** ("add object", "set field", "add wire", "remove") in an append-only log per
   canvas, with a snapshot every N operations. The JSON text stays available for old clients and exports.
2. **Merge by field, not by whole object,** so two people changing different fields of one object both keep their
   change.
3. **Who did what:** every operation records the person or agent. This feeds the DAOP audit log.

**Done when:**
- two simulated devices change the same object (different fields) at the same time and both changes survive;
- an old client still loads the canvas;
- the log replays to the same canvas as the snapshot.

## Phase 5: instant events, no polling
**The problem:** webhook events wait for the next minute's run, and the World checks its inbox every 60 seconds.

**The work:**
1. **A small worker in the World server** runs a webhook's automation as soon as the event arrives. The minute
   timer stays for schedules and as a backup.
2. **The World listens** for inbox changes (server-sent events) in place of polling every minute, and falls back to
   polling if the connection drops.

**Done when:**
- a webhook's automation has run within 5 seconds of the event, in a test;
- the World shows a server run's result within 2 seconds, without a reload.

## Order
1, then 2 (they share the contract), then 3, 4 and 5. Phase 3 can start in parallel with 1 because it moves code
without changing behaviour.

## For every phase
- pytest, `node --test` and the World e2e pass.
- The VPS steps are added to `plans/pending/2026-11-15-VPS-AGENT-DO-THIS.md`.
- The World cache version is bumped when static files change.
- No change to what a person sees unless the phase says so.
