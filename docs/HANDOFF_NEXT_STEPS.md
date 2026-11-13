# Assimilis World: handoff for the next agent

Read this first, then `AGENTS.md` (repo root) and `webui/AGENTS.md`. Their rules override this file.

## Where things stand (all on `main`, CI green at 86b86153)

Assimilis is a self-hosted business "agent OS". The goal is **Assimilis World**: an
infinite canvas of working objects, where the canvas is the chat.

| Step | What | Status |
| --- | --- | --- |
| 1 | Zoom levels, camera, search, layers | done |
| A | Processing units: MPU memory, TPU tokens, PPU decide/route, ARCI real code, ASCI learning | done |
| B1 | Prompt bar at the bottom = chat (local commands first, then the agent) | done |
| B2 | Fresh start (new canvas; old chats hidden, indexed, not deleted) | done |
| B3 | Dashboard sections as objects (tasks, board, skills, agents, logs) | done |
| B4 | Tools as objects; Assimilis Memory = live "System view" galaxy | done |
| B5 | Memory restructure (docs/OBJECT_WORLD_MEMORY.md) | done |
| B6 | Business records, kits for any business or job, role brains (done); people half designed in docs/B6_ORGANISATIONS_DESIGN.md | part 1 done |
| B6 part 2 | People: business records, positions, People object, Business HQ, export/import, business directory | done (kit marketplace and Prime overview next) |
| later | Business objects (Accounts, POS, Customers, Invoices, Inventory, Bookings); app objects (browser, web apps, Blender) | |

The live server only updates when the owner runs `sudo /opt/assimilis/controlplane/deploy_live.sh`.
Never deploy by SSH/SCP/tar; push to git only.

## Code map

- `webui/static/assimilis-notes.js`: the whole World (one IIFE, `window.AssimilisWorld`).
  Key parts: `TYPE_META`, `TYPE_GLYPH`, `ICON_PATHS`, `DEFAULT_GROUPS`, `createObjectData()`,
  `getObjectPorts()`, `getObjectOutputData()`, `summarizeObjectForAi()`, `buildObjectBodyHtml()`,
  `afterObjectMount()`, `runObject()` and `RUNNERS` (flows and approvals), `SPAWN_WORDS` and
  `runLocalCommand()` (prompt bar), `DASH_SPECS` (B3), `APP_SPECS`, `APP_WORDS` and `sysmap*` (B4),
  `mpu*` (memory objects), `tpu*`, `executePpu`, `runArci`, and the spawn menu in `openSpawnMenu`.
- `webui/static/assimilis-notes.css`: design tokens at the top. Reuse `.o-btn`, `.o-toolbar`,
  `.o-chip`, `.o-foot`, `.mpu-empty`, `.app-state`.
- `webui/static/notes.html`: the page. It sets `<base>`, so URLs are relative to `static/` and the
  app root is `../`.
- Server code lives in `webui/api/`:
  - `world_memory.py` holds the MPU stores: ops add/search/forget/pin/stats; credentials are refused.
  - `world_runs.py` holds the approval gate and the run journal.
  - `routes.py` holds the routes.
  - `live_map.py` holds the server's live map.
- Docs: `docs/OBJECT_WORLD_*.md` (flows, navigation, units, tools).

## Rules you must keep

- **Asset versions:** after any change to `assimilis-notes.js` or `assimilis-notes.css`, bump the
  `?v=` version in `notes.html`, `service_worker.js` and `sw.js`. It is now `0.26.0-b6b`.
- **Branches:** work on a `claude/...` branch. Push to `main` only when the owner asks, and never
  force-push. If main moved, merge it in; do not rebase.
- **Security:**
  - Fail closed.
  - Never put secrets in memory; `world_memory` refuses them.
  - No `new Function` or `eval` on AI or user text; the math guard is `unsafeExpression`.
  - Canvas-started runs that do something outside the page need approval through `worldRunFields` and the server gate.
- **Graph physics** (AGENTS.md §4): Coulomb repulsion `k/(d²+100)` with k between 22k and 60k, polar seeding, capsule labels.
- **Never touch:**
  - `.env`, `data/`, `sessions*/`, `chat_memory.json`, `contacts.json`.
  - Never commit `angel/board.json`.
- **Commits:** do not put model names in commits.
- **Owner preferences:**
  - Be efficient with tokens and honest about limits.
  - A new view must never be worse than the classic one.
  - Objects are the unit of reuse; do not lean on the "loop store" idea.

## Testing

```bash
cd webui && ./scripts/test.sh tests/test_object_world_security.py tests/test_canvas_tool_policy.py tests/test_uwi_escaping.py tests/test_world_runs.py tests/test_world_memory.py tests/test_object_world_zoom_layers.py tests/test_object_world_units.py tests/test_object_world_prompt.py tests/test_object_world_dashboard.py tests/test_object_world_tools.py -q
```

That is the CI list in `.github/workflows/tests.yml`; add new test files there.

Known pre-existing failures, which are not in CI and were not caused by recent work:
- six `test_object_world_*` tests that read `/opt/assimilis/...`;
- a few PWA and service-worker tests.

To check in a browser:
- Serve `webui/` and open `/static/notes.html`.
- Playwright is preinstalled: `require('playwright')`, with `chromium.launch()`.
- A mock API server is useful. The previous one answered `/api/crons`, `/api/skills`, `/api/assimilis/live-map` and so on with fixtures.
- Check desktop (1440×900) and a phone (Pixel 7).
- Check that there are no page errors.

## Next step: B5, memory restructure

Today memory is scattered:

1. **MPU stores:** per canvas object, on the server in `world_memory/`, with kinds working, project, how-to and history.
2. **Kept facts:** the owner's facts, read through the accounts service's memory socket (`_handle_assimilis_memory_facts` in routes.py), and changed only on the Memory page.
3. **Notes recall:** the notes vault.
4. **Hermes' own memory panel** in the classic WebUI.
5. **The "Chat history" index** from B2 (the `history-chats` MPU store).

The owner wants one clear memory. **Confirm the scope with the owner in one short question
before building.** Proposed plan:

1. **Server list of stores.** Add `op: "list"` to `world_memory.handle`, returning every store with
   its count, kinds and last update. Store metadata (`name`, `scope`: personal or business,
   `owner`) goes in a small sidecar file per store. Write the tests first, in
   `tests/test_world_memory.py`.
2. **Memory as a place, not only objects.** In the System view's Memory branch, show every server
   store, including ones not on this canvas and the Chat history store, plus Kept facts (read-only)
   and Notes recall. Clicking a store puts an MPU object for it on the canvas (`storeId` set), so
   the same store can be used on many canvases.
3. **One recall path for the agent.** When a conversation in the prompt bar sends a message:
   - Search the stores marked "auto-recall", plus kept facts.
   - Pass the hits through the TPU logic (`tpuPrepare`) within a small budget.
   - Show "used N memories" under the answer, with a way to see them.
   - Never send credentials.
4. **Writing memory from chat.** Let the agent's canvas actions include `{"action":"remember","store":"…","text":"…","kind":"…"}`.
   Show it in the conversation and let the user undo it. The server already refuses secrets.
5. **Naming.** Users see "Memory", plain kind names ("Short-term", "Facts", "How-to", "History")
   and plain store names. Keep "MPU" only in developer docs and the object's type label.
6. Then:
   - write `docs/OBJECT_WORLD_MEMORY.md`;
   - add the tests to CI;
   - bump the asset version;
   - check it in a browser, commit to the branch, and ask the owner before pushing to main.

## After B5: B6 (design doc only, no code until the owner approves)

Write `docs/B6_ORGANISATIONS_DESIGN.md`. It must cover:
- **Products and install:** one codebase for server and local installs, with accounts in both.
  Customers pay once or by subscription, and choose local or server.
- **People:** the business, its staff and its clients. Roles: client, staff, admin, Prime/dev/creator.
- **Joining:** invites.
- **What users see:** Assimilis Prime / the account at the centre of the canvas.
- **Marketplace:** objects, tools and workflows that can be shared or sold, and how a purchase
  becomes an object on the canvas.
- **Existing code:** reuse the accounts service (`assimilis-accounts`), the shared sign-in and the
  per-client worker sandbox (see `webui/deployment/nginx-site.conf`, `/assimilis-client/`).
