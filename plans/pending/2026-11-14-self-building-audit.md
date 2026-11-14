# Is Assimilis a self-building system? Audit for v1.3.0-alpha (2026-11-14)

**Owner's question:** do the agent and the users have all the building blocks, so that people who only ask
("build me a system") get a working system that keeps evolving as it is used?

## Verdict
**Inside the World, yes.** The agent and the users have the same building blocks, and both can make new blocks.
**Not yet on its own:** systems only run while a World tab is open, and the agent outside the World cannot see
canvases yet. Closing that gap is exactly the Roamies phase (extend Assimilis beyond the canvas). After that comes
your HRCC (human review and correction cycle).

## The building blocks, and who can use them
| Block | People | The agent |
| --- | --- | --- |
| Objects (40+ types: notes, records, tables, maths, AI Brains, PPU/TPU/MPU, MCP, web requests, real code, tools, apps) | Add object | `spawn`, `update` and the edit actions |
| Wires, typed ports, flows (triggers, approvals, run history) | Drag a port, or the wire tool | `connect`; runs ask for approval |
| Sub-canvas with inputs and outputs (a system as one object) | Add object, or select then Sub-canvas | `build` with `into: "subcanvas"` |
| New object types (the object-making skill) | Make an object… (describe it, or write the code) | `define_object` |
| Whole systems at once | Ready-made systems | `build` (blueprint, plan card, check, one automatic fix) |
| Data people add to | Records | `create_records`, `add_record` |
| Memory | Assimilis Memory, MPU | `remember` and recall on every message |
| Drawing, selection, duplicate, regrouping | Ink toolbox | Not needed (it builds directly) |
| Canvases on the server | Automatic | Possible next (see gap 2) |

## Gaps, in order of importance
1. **Systems run only while a World tab is open.** Flows, custom objects and AI Brains run in the browser.
   * Next: a server-side runner for canvases, which can now be done because canvases are on the server.
   * This is the core of Roamies.
2. **The agent outside the World cannot read or change canvases yet.** WhatsApp, scheduled tasks and Roamies
   need a canvas tool over `/api/world/canvas`: list, read, apply a blueprint and run.
3. **Steps inside a sub-canvas do not run on their own.** Data flows through a sub-canvas from outside, but the AI,
   code and web-request steps inside it only run when you open it, or when a flow inside it is started.
4. **Custom objects compute while they are drawn.** Their results are saved after that. For example, a recipe's
   output appears once the sub-canvas has been opened once.
5. **The build check tests structure, not meaning.** It checks that everything is wired, that ports exist and
   that every object answers; it does not check that the system does what was asked. That part is HRCC.
6. **Not yet tested with a live model.** Nothing here shows yet how reliably the model follows the builder
   playbook. The rollout below includes this test.
7. **Sharing systems between businesses** (a library or marketplace) is not built.

## Rollout on the server (VPS agent)
1. Pull `main` into `/opt/assimilis` (fast-forward, or merge `origin/main` into `deploy`).
2. Make sure pulled files are world-readable, as last time:
   ```bash
   chmod -R a+rX /opt/assimilis/webui/static /opt/assimilis/webui/deployment
   ```
3. Restart the web UI so it picks up `/api/world/canvas`:
   ```bash
   sudo systemctl restart assimilis-webui.service
   ```
   No nginx change is needed.
4. Run the tests:
   ```bash
   cd /opt/assimilis/webui && ./scripts/test.sh tests/test_world_builder.py tests/test_world_home.py tests/test_brand_and_code.py -q
   ```
5. Live check, with the owner signed in:
   1. In a new canvas, say "build me an inventory system for my shop".
   2. Expect a plan card. Press **Build it**.
   3. Expect a sub-canvas with Stock, Low stock, a How to use note and a reorder output, then a check message in
      the chat.
   4. Turn on *Build systems without asking* in Settings, ask for a "booking system for a barber", and confirm that
      it builds without a card.
   5. Ask "make an object that counts down to a date" and confirm that a custom object appears and works.
   6. Report how the model did.
6. Tag the milestone after the owner agrees (the cloud session cannot push tags):
   ```bash
   cd /opt/assimilis && git tag -a v1.3.0-alpha -m "The self-building World" && git push origin v1.3.0-alpha
   ```
7. Append a short status here and push it (docs only).

### Rollout status (2026-11-14 UTC)
* **Step 1 (Pull):** Passed — fast-forwarded `deploy` to `origin/main` (`d2244107`, `12 files changed`).
* **Step 2 (Permissions):** Passed — ran `chmod -R a+rX /opt/assimilis/webui/static /opt/assimilis/webui/deployment`.
* **Step 3 (Restart web UI):** Passed — restarted `assimilis-webui.service` (`active`); verified `/api/world/canvas` returns `401` unauthenticated.
* **Step 4 (Tests):** Passed — `./scripts/test.sh tests/test_world_builder.py tests/test_world_home.py tests/test_brand_and_code.py -q` ran `47 passed in 7.25s`.
* **Steps 5–6 (Live check & `v1.3.0-alpha` tag):** Awaiting signed-in owner live check and confirmation to tag `v1.3.0-alpha`.
