# Plan: split assimilis-notes.js into modules (not started)

Owner: Shakir. Written 2026-11-21 while the owner was on the road. **Nothing here is done.** Splitting a
37,000-line file unattended, with live users on it, was judged too risky; this is the plan for when you want it.

## Why

`webui/static/assimilis-notes.js` is the whole World in one closure: about 37,000 lines and 66 sections.

* Every change risks the whole file. One missing comma stops the World loading: it happened once on 2026-11-21,
  and `node --check` caught it before the push.
* The headless test harnesses read the whole file. They broke whenever the World gained a browser feature, and needed
  repair on 2026-11-21.
* Two people (and their agents) editing the same file collide often.

## How (no build step, no new dependencies)

The project's rule is plain JavaScript with no bundler. So the split keeps one shared closure, using ordered classic
scripts:

1. `assimilis-world-core.js` opens the namespace. It holds `state`, storage, the API helpers, `getObject`, wiring
   and the object factories (sections 1–6).
   * It exposes one internal object, `window.__AW`, with the shared functions.
2. Feature files each add to `__AW`, in a fixed order in `notes.html`. Each is one section group:
   * math and circuits;
   * chat inside AI Brains, slash commands, tool results;
   * ASCI;
   * the renderers;
   * the communication inbox and Auto mode;
   * the business objects (records, kits, quiz);
   * Chatwoot, Superset and the plugins;
   * Bot HQ;
   * ink;
   * automations;
   * custom objects and the builder;
   * sub-canvases;
   * the flow engine;
   * pointer input.
3. `assimilis-notes.js` keeps `boot()` and builds `window.AssimilisWorld` from `__AW`, so the public API, the
   desktop app and the tests see no change.

## Order of work, one section group per commit

1. Move the pure parts first: math (`evalMathExpr`, `unsafeExpression`), circuits, the renderers. They touch no
   `state`.
2. Then the object families, one by one. After each move:
   * run the full World suite from `webui/` (green since v0.50.8);
   * run the three browser tests (`tests/browser_*_e2e.mjs`);
   * bump the cache version.
3. Last, the core and boot.

## Questions for you

1. Do you want this now, or after the next features?
2. Should Darnell's Claude be told to pause edits to `assimilis-notes.js` while it moves?
