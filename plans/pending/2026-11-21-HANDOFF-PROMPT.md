# Handoff prompt: finish the "original GUI everywhere" work, and everything else still open

> **Superseded approach (owner, 2026-11-21, ONE ASSIMILIS RULE in `AGENTS.md`):** apps are no longer run as their own
> programs. Every app's GUI code and backend code is copied into Assimilis itself, and Assimilis fills the gaps. What is
> here is kept only as reference and test beds for reading how each app behaves. Don't extend it, and don't ask the
> owner to install it. The plan to follow is `plans/pending/claude-do-this-updated-plan.md`, section 0.


> **Superseded.** The canonical, up-to-date instruction is `plans/pending/claude-do-this-updated-plan.md` (the
> owner's plan). Its section 5 lists everything else still open in the repo. Read that file first. This one is
> kept for the details of the AppFlowy pilot and the testing notes.

Give this whole file to the next AI (Darnell's Claude or any other).

---

You are continuing work on **Assimilis**, repository `wearecyberrock/Elevedenbot`, branch `main`. The owner is
Shakir (`wearecyberrock`). His instructions win over anything else.

## Before you start

1. Read `AGENTS.md`, all of it. Section 7 holds the rules for this work:
   * **Actual GUI rule:** every object, tab and Expand opens the real app's own GUI.
   * No Docker.
   * Full source goes in `components/<app>/`.
   * Never change any `LICENSE` or `NOTICE` file. The owner handles licences himself.
   * Never copy Roamies (AGPL) code.
2. Read `plans/pending/2026-11-21-REAL-GUI-ASSIMILIS-BACKEND-PLAN.md`. It holds the pattern, the AppFlowy pilot and
   its status.
3. Read `webui/deployment/assimilis-real-apps/README.md`. It lists every real app: its port, install script and what
   was tested.

## The owner's words

* "For all objects, if they have an already existing GUI, use it. That is law."
* "Use the original GUI, keep their backend, and fit Assimilis's backend where it can go, to make things more
  efficient."
* Data goes in Assimilis's own stores, so agents can use it.
* "Add Assimilis as a provider, and do it for all other agents, Higgsfield and more. If I am in any agent I can see
  all models from all agents."
* Every model shows in every agent's own model picker, grouped by type, and can be selected. A model the agent can't
  run itself goes through Assimilis (the Hermes gateway). A text model picked in a picture studio answers in text.
* Higgsfield's picker: grouped, with the other agents' models selectable, not greyed out.

## What is done (don't redo it)

* **AppFlowy pilot**, working and tested in a browser:
  * built from `components/appflowy-web`, `appflowy-cloud` and `appflowy-auth`;
  * served on :8447 by `webui/deployment/assimilis-real-apps/appflowy/` (`install.sh`, systemd units,
    `nginx-appflowy-8447.conf`);
  * Assimilis's parts: `assimilis_s3.py` is the file store (MinIO's open-source server is archived) and
    `appflowy_gaps.py` answers what the 2026-11 GUI asks and the 2026-09 public backend lacks (page permissions,
    workspace profile, comments);
  * an nginx rewrite maps `/view/{id}` to the backend's `/folder` endpoint;
  * the AppFlowy navbar tab and the expanded canvas object open it.
* Full source of OpenProject, Frappe/ERPNext/HRMS, Chatwoot (without `enterprise/`) and Superset is in
  `components/`, with install scripts. Superset and ERPNext+HRMS were tested from source; OpenProject and Chatwoot
  only partly.
* Any plugin whose catalog entry (`webui/static/assimilis-plugins.json`) has `connect.real_app` opens that app's GUI
  when it runs. The status comes from `GET /api/world/real-apps` (`REAL_APP_PORTS` and `REAL_APP_LOCAL` in
  `webui/api/routes.py`).
* While OpenCode runs, it is given Assimilis's provider keys automatically (`_share_keys_with_opencode_soon` in
  `routes.py`).
* Assimilis Memory (the `memory` object and navbar tab), the System Map, full-window Expand with the navbar as a
  drop-down menu, and media in notes are all finished.

## What to do, in this order

1. **Finish AppFlowy:**
   * its AI and chat calls (`/api/ai/...`, `/api/chat/...`) go through Assimilis (Hermes), so every Assimilis model
     works in AppFlowy;
   * its pages are copied into the vault as Markdown (`webui/api/world_vault.py`; the vault is the folder
     `ASSIMILIS_NOTES_VAULT`), so agents and Obsidian see them;
   * one sign-in: the Assimilis owner gate signs you into AppFlowy too, for example by Assimilis minting AppFlowy's
     GoTrue JWT for the owner.
2. **Every model in every agent:**
   * OpenCode: add Assimilis as a custom provider in OpenCode's config (OpenAI-compatible, through the Hermes gateway,
     `webui/api/gateway_chat.py`), listing the whole shared list from `GET /api/models/all`
     (`webui/api/model_catalog.py`), grouped by type;
   * Open Higgsfield (`components/open-higgsfield`, built by `webui/deployment/assimilis-open-higgsfield/install.sh`):
     patch its picker at install time (as the install already sets `basePath`) to group by type and list every model,
     selectable;
   * Open Design and the rest: the same, wherever each reads its model list.
   * Find out on the server whether the Hermes gateway accepts a model per request. Don't assume it.
3. **The other 13 apps.** Do one at a time, the AppFlowy way:
   * Cal.com, Open SEO, Open Notebook, OmniRoute, Cap, OpenWhispr, VoiceStudio, Nod, Astryx, Parallax, Blender MCP,
     Open Generative AI, book-to-skill;
   * copy the full source into `components/<app>/`;
   * build its GUI and backend natively;
   * answer the gaps from Assimilis;
   * add `connect.real_app`/`real_path` to the catalog and a port to `REAL_APP_PORTS`/`REAL_APP_LOCAL`;
   * write an install script, units and an nginx site with the owner gate and
     `frame-ancestors 'self' https://elevedenbot.tech`;
   * desktop-only apps (OpenWhispr, Cap) open their real app on the owner's PC.
4. **The not-yet-run installers:** OpenProject and Chatwoot from source. OpenProject's Angular build once stalled and
   passed on a rerun; Chatwoot's corepack step was fixed but never finished end to end.

## How to work

* Test for real before saying something works:
  * build it, run it behind its nginx site with the owner gate, and use the GUI in a browser (Playwright is
    installed);
  * the pattern is in `tests/browser_appflowy_e2e.mjs`;
  * say plainly what was and wasn't tested.
* Run the World suite from `webui/`:
  `pytest $(ls tests/test_*.py | grep -iE "world|notes|bothq|aaio|jarvis|plugin|home|navbar|instances|model|autosend|erp|projects|superset|chatwoot|real|vault|brain|handler|appflowy")`,
  plus the browser tests in `tests/browser_*_e2e.mjs`.
* Known failures that existed before this work, not caused by it:
  * `test_index_shell_template_cache.py`, 5 tests;
  * `controlplane/tests/test_webchat_chatwoot.py`, the SDK-tests check.
* Whenever `webui/static` changes, bump the cache version everywhere it appears: `grep -rl "0.50.19" webui/static/`,
  then the next number, including `CACHE_NAME` in `service_worker.js`.
* Commit to `main` and push. Deploy only through git: never SSH, SCP or tar to the server. No secrets in commits:
  installers make passwords on the server.
* Build in a scratch folder. Never put `target/`, `node_modules/` or build output in the repo. Set
  `CARGO_TARGET_DIR` outside it.
* Ask before downloading and running third-party prebuilt binaries. Building from source in `components/` is the
  agreed way.
* Lessons from this work:
  * Run services as their own user with a working directory they can read. Bench and Superset failed when started from
    root's folder.
  * The server has 8 GB of RAM. Measure memory and put it in the README.
  * AppFlowy-Web is newer than the public AppFlowy-Cloud. Expect API gaps and fill them in `appflowy_gaps.py`.

## Everything else still open in the repo (scan of 2026-11-21)

The owner asked for every unfinished item in the repo to be listed here, so this one file is the whole to-do list.
It was found by reading every file in `plans/pending/`, `CLAUDE_HANDOFF.md`, `docs/HANDOFF_NEXT_STEPS.md`,
`ASSIMILATION_QUEUE.md` and the Wha Gwan checklist, and by searching the code for TODO, FIXME, "not built yet" and
skipped tests.

Work the sections in order. Each item names where it comes from: read that file before starting it.

### A. This work (the owner's latest instructions): the "What to do" list above, items 1–4

### B. Model lists, which the owner reported as missing

* **Higgsfield's own picker** (the owner's screenshot): it still lists only its own picture and video models,
  ungrouped. It must show every Assimilis model, grouped by type, all selectable (owner: "the others not greyed out:
  we can still select them to see what happens").
* **OpenCode's own picker:** it only lists providers Assimilis has API keys for. Subscription models (Antigravity,
  Codex) need Assimilis as a provider there.
* **Open Design** and every other agent's own picker: the same rule.
* The shared list behind all of them is `GET /api/models/all` (`webui/api/model_catalog.py`). The canvas pickers
  already use it.

### C. Waiting on the owner's decision: ask him, don't guess

* **Away mode:** agents answering while every page is closed need a hub grant that the owner creates.
  `plans/pending/2026-11-21-AUTO-AWAY-DECISION.md` has three questions for him.
* **Splitting the 37,000-line World file:** `plans/pending/2026-11-21-SPLIT-WORLD-FILE.md` has two questions.
* **B6, organisations, products and marketplace:** a design document only, and no code until the owner approves.
  `docs/HANDOFF_NEXT_STEPS.md`, "After B5".

### D. Left over from DAOP2 (`plans/pending/2026-11-20-DAOP2-PLAN.md`, "Not done")

* **Phone shell:** it still opens the World without the navbar; its tabs need the server's pages.
* **WhatsApp login per Wha Gwan:** each Wha Gwan having its own WhatsApp login needs a change in the hub.
* **Model cost and speed hints:** there is no reliable price data yet. Find a real source, or leave them out and say
  so.

### E. Memory, B5 (`docs/HANDOFF_NEXT_STEPS.md`, "Next step: B5")

Partly done by the Assimilis Memory object (v0.50.14). That object already has:
* the Notes, Agent memory, Memory stores and Coordination tabs;
* `op: "list"` for stores.

Still open:
* one recall path for the prompt bar that shows "used N memories";
* `remember` canvas actions with undo;
* plain names for memory kinds;
* `docs/OBJECT_WORLD_MEMORY.md`.

Confirm the scope with the owner in one short question first, as that file says.

### F. Real apps on the server (`webui/deployment/assimilis-real-apps/README.md`)

None of these installers has been run on the VPS yet:
* `superset`;
* `frappe` (ERPNext + HRMS);
* `openproject`;
* `chatwoot`;
* `appflowy`.

Of their steps:
* **Tested in the build session:** Superset, ERPNext + HRMS and AppFlowy.
* **Not finished:** Chatwoot (stopped after the corepack fix) and OpenProject (backend and frontend built, never seen
  running).

The owner deploys through git and then runs each `install.sh` as root, as `plans/pending/2026-11-15-VPS-AGENT-DO-THIS.md`
describes. Write him the exact commands and their order.

`plans/archive/2026-11-18-BUSINESS-SUITE-DEPLOY.md` is out of date (it is the Docker plan). Mark it superseded by
`assimilis-real-apps`.

### G. Wha Gwan, the communications product (`organelle/channels/wahgwan/IMPLEMENTATION_CHECKLIST.md`, `CLAUDE_HANDOFF.md`)

Open work packages R03 and R06–R18:
* licence and provenance closure;
* inbox and mobile layout;
* staff grants and human handoff (branch `claude/r07-staff-handoff`);
* bot configuration;
* verified WhatsApp and Gmail inbound;
* text and media in one scoped turn;
* the live send coordinator and delivery ledger;
* phone lifecycle;
* the customer directory;
* consent, budgets and retention;
* an independent security review;
* backup and restore;
* production deployment;
* real-account acceptance.

There are also 64 original features (F01–F64) to accept. Follow `CLAUDE_HANDOFF.md`'s rules: finite slices, no real
sends or pairing without the owner's private flow, and no forwarding customers to the owner runtime.

### H. The assimilation queue (`ASSIMILATION_QUEUE.md`)

Still queued:
* #1 WebUI shell: owner sign-in acceptance, streaming and terminal lifecycle, full root cutover;
* #3 access and login: required before multi-user release;
* #4 Assimilis Memory: backend migration partial;
* #9 owner continuity across WhatsApp, WebUI and terminal;
* #10 catalog, health, tasks and budgets into WebUI settings;
* #11 skills library;
* #14 retire the old ElevEden website, only after 1–10 are done.

Malgent (Chappa's red team) is deliberately not built: leave it.

### I. Known test failures that existed before this work: fix them, don't hide them

* `webui/tests/test_index_shell_template_cache.py`, 5 tests. They fail on the owner's own v0.50.15 commit too.
* `controlplane/tests/test_webchat_chatwoot.py::test_chatwoots_own_tests_for_the_sdk_pass`: `node --test` is given a
  folder, which Node 22 rejects.
* `node webui/scripts/gen_chatwoot.mjs --check` reports `controlplane/webchat_sdk/GENERATED.json` out of date. It
  already did before the full Chatwoot copy.
* Many tests skip when Node or Playwright is missing. Run them where both are installed, which is true on the build
  machine.

### J. Small cleanups

* `plans/pending/` holds finished plans: the DAOP plan (replaced by DAOP2) and the VPS checklist items already
  rolled out. Move finished ones to `plans/archive/`, with a one-line note of what superseded each.
* `webui/static/assimilis-plugins.json` still has licence notes on some entries that say a GPL app's code is not in
  Assimilis. Since 2026-11-21 its full source is in `components/`. Make the notes match, but don't change licence
  files.

## When done

Update the README and the plan with what was tested, and report to the owner in plain words: what works, what was
not tested, and what he must run on the server.
