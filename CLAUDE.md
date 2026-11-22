# Read this first (Claude Code loads this file automatically)

@AGENTS.md

> **Latest Owner Order (Shakir, 2026-11-22):** Continue from `364fddb70` (`v0.50.27`, live on VPS) and complete all remaining undone work — unified models/pickers/routing, actual GUIs + raw backends inside ONE Assimilis (§2B & §2C), Carmic Studio fixes & §6, `test_hardcoded_colours.py`, Slack bridge, §5 cleanups, **and a fully standalone Assimilis Desktop (`components/assimilis-desktop/`) that works completely on its own with no VPS required**. See **`plans/pending/2026-11-22-OWNER-ORDER-FOR-CLAUDE.md`** for the exact ordered checklist.

## What Shakir (the owner) actually wants, in plain words (2026-11-21)

> "Why are we trapped in this app thing? We want Assimilis to be able to do what they do, but in Assimilis's way.
> Copying the frontend is just a way for us to get a nice GUI and to see the functions we must not miss. The backend
> should copy the raw code; any caps that are missing are filled by Assimilis's backend. So it's not multiple apps
> smashed into one: it's just Assimilis, which can do all these apps' functions."

That is the **ONE ASSIMILIS RULE** in `AGENTS.md` section 7, and it overrides every older instruction:

* **There is only Assimilis.** No app runs as its own program, server, systemd service, port, database stack or login.
* **Frontend:** copy each app's GUI code into Assimilis pages (`webui/static/`), rewired to Assimilis's API. It gives
  a polished GUI and the checklist of every function to cover.
* **Backend:** copy each app's raw backend code into Assimilis's backend (`webui/api/`).
  * Python apps (Frappe/ERPNext/HRMS, Superset, Open Notebook, VoiceStudio and others): import or vendor directly.
  * Ruby, Rust, Go or TypeScript apps (OpenProject, Chatwoot, AppFlowy, Cal.com and others): port faithfully.
  * Assimilis fills every missing or paid capability: models through Hermes, the vault, memory, the file store,
    sign-in.
* **Data** lives in Assimilis's own stores, so every agent can use every function through wiring.
* **Done** means the function works inside Assimilis, through its GUI and API, with the app's feature checklist
  covered and tested in a real browser.
* **Licences:** the Integration Licence Rule was removed. Shakir handles licences himself. Never edit or delete any
  `LICENSE` or `NOTICE` file. Roamies stays a plugin in its own fork.

## Corrections to make to work already on `main`

Earlier work, by Claude and by Shakir's own AI under `wearecyberrock`, followed the older "run every real app as its
own service" rule. Correct it to the rule above:

1. **Stop extending the separate-app path** and don't ask Shakir to install it:
   * `webui/deployment/assimilis-real-apps/` (the per-app `install.sh` scripts and `install-all.sh`, the systemd
     units, the nginx sites on ports 8443–8458);
   * the socket-activated bundles from v0.50.22;
   * `real_app_bridge.py` used as a bridge to separately running apps;
   * the AppFlowy pilot stack (AppFlowy-Cloud, GoTrue, `assimilis_s3.py`, `appflowy_gaps.py`).
   Keep them only as reference and test beds for reading how each app behaves and which calls its GUI makes.
2. **Turn each app into an Assimilis feature** in the order in `plans/pending/claude-do-this-updated-plan.md`
   (Section 0, then the app lists in sections 2B and 2C):
   1. list its functions from its own frontend;
   2. copy the GUI into Assimilis pages;
   3. copy or port its backend into `webui/api`;
   4. fill the gaps;
   5. move its data into Assimilis's stores;
   6. wire it to agents;
   7. test it in a browser, commit and push.
   The Assimilis built-in pages that already exist (`erp.html`, `hrms.html`, `projects.html`, `chatwoot.html`,
   `superset.html`, `openseo.html`, `book-to-skill.html` and the canvas cards) are hand-written. Replace or upgrade
   them with the copied original GUI and backend, so nothing the original does is missing.
3. **Navbar tabs and canvas objects** open these Assimilis features, never another app's server. Remove
   "real app is up?" switching (`REAL_APP_PORTS`, `/api/world/real-apps`, `connect.real_app` in
   `assimilis-plugins.json`) once each app is absorbed.
4. **Model lists:** every agent's model picker shows every Assimilis model, grouped by type and selectable (Shakir
   reported Higgsfield's picker still showing only its own models). As the agents are absorbed, the pickers become
   Assimilis pickers on the shared list (`/api/models/all`).
5. Everything else still open (the decisions waiting on Shakir, DAOP2 left-overs, B5 memory, Wha Gwan R03–R18 and
   F01–F64, queue items, known test failures) and Carmic Studio are in sections 5 and 6 of the same plan.

## How to work

* Small finished slices. After each:
  * run the World suite from `webui/` and the browser tests in `tests/browser_*_e2e.mjs`;
  * commit with a clear message;
  * push to `origin/main`;
  * continue to the next slice.
* Stop only for what truly needs Shakir: the decisions in plan section 5.2, his accounts or passwords, real sends or
  pairing, and paid services. Write each into the plan under "Waiting on Shakir" and keep going with everything else.
* Bump the `?v=` cache version across `webui/static` whenever static files change.
* Deploy through git only: never SSH, SCP or tar to the server. Never commit secrets or build output.
* Report honestly: what was tested in a browser, what wasn't, and what Shakir must do.
