# Productivity pass (2026-11-16)

Darnell's task: "solve any productivity pitfalls. We want as much productivity as possible". This pass looked for what
slows a person down (slow loads, prompts that aren't needed, extra clicks, dead ends), fixed what's in our own code,
and lists the rest.

## Measured
The World (`notes.html`) in the desktop app's browser pane, from a local static server:
* **Time:** first paint at 0.36 s, the page ready at 0.29 s. A local server hides network time, so these numbers are
  the floor.
* **Weight on first load and after every update:** 1.5 MB.
  * `assimilis-notes.js`: 1,079 KB;
  * KaTeX: 270 KB;
  * `assimilis-notes.css`: 171 KB;
  * two animated brand SVGs: 112 KB.
* **Not compressed:** nginx doesn't compress the World's files. `nginx-site.conf` has no `gzip` line, and Debian's
  default `nginx.conf` compresses only HTML.
* **Compressed sizes:** the script would be 293 KB, KaTeX 75 KB and the styles 31 KB.
* **Blocking:** KaTeX was the one script in `<head>` that held up the first paint, on every start, even though maths
  is rarely on screen.

## Fixed
1. **Compressing the World's files** (`webui/deployment/nginx-site.conf`, `/assimilis/static/` only).
   * Every first load, and every load after a version bump, drops from about 1.5 MB to about 400 KB. That's the
     difference that matters on a phone.
   * These are static files with no secrets in them, so compressing them is safe.
   * Needs `nginx -t` and a reload on the VPS (step 40). nginx isn't on this Mac, so the config wasn't syntax-checked
     here.
2. **KaTeX no longer holds up the first paint** (`defer` in `notes.html`).
   * The World starts on `DOMContentLoaded`, which waits for deferred scripts, so maths is ready when it's drawn.
   * Checked in the browser: a saved maths object is drawn by KaTeX after a reload, and a new one is too.
3. **One prompt fewer.** "Unlink this device?" is gone: unlinking undoes itself, because the device links again the
   next time it signs in. A short message now says so.
4. **Voice typing** (#42) is the biggest time saver in this batch: dictation into any app, from OpenWhispr.

## Kept, with the reason
The World's other 15 confirmations each guard something hard to undo:
* deleting a chat, a canvas, a scheduled task, a position or a record;
* importing record lists;
* the Quantgent kill switch;
* turning on Full Auto;
* revoking a device token;
* unpairing a phone;
* removing a saved key;
* switching the agent;
* a role that asks before changes;
* running an object with side effects;
* putting a service to sleep, which can stop work in progress.

## Not fixed, listed
* **The World is one 1.08 MB script, parsed on every start.**
  * Loading each object type's code when it's first used would cut start-up work the most.
  * It's a large refactor of `assimilis-notes.js`, so it's Shakir's call.
* **Catalogs fetched at every start.** The business kits (42 KB) and the plugin catalog (12 KB) load whether or not
  their menus are opened. That's small; it could wait for the first open.
* **The desktop wasn't measured.** Electron wasn't run on this Mac, so its start-up time and the steps in its first-run
  guide still need a real run (the final test report, 8.8).
* **Real-network timings are untested.** Measuring the live server from a phone would show what compression buys.

## Tests run
* The World tests that touch these files: 109 passed, 1 failed. `test_bugfix_sweep.py`'s boot-storage check fails
  without these changes too.
* `test_issue477.py` and `test_katex_vendored_assets.py` can't load: they read the retired `static/index.html`, with
  or without these changes.
* **In the browser:** the World boots with KaTeX deferred, and saved and new maths objects render.
