# Handoff prompt: finish the "original GUI everywhere" work

Give this whole file to the next AI. It stands alone.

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

## When done

Update the README and the plan with what was tested, and report to the owner in plain words: what works, what was
not tested, and what he must run on the server.
