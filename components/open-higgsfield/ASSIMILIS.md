# Open Higgsfield in Assimilis

This folder is the original, as it was at commit `b16a0efe4d7e` of https://github.com/wide-trace/open-higgsfield
(`SOURCE.json`). It has no licence file. It came in whole under Darnell's copy-first order of 2026-11-17, and is
recorded in `NOTICE.md`. Don't edit these files: they are the record of what was copied.

## What of it runs, and where

| Its file | What runs in Assimilis | How it got there |
|---|---|---|
| `src/generation/catalog/*.ts` (38 models: 8 image, 30 video) | The studio's model catalog, in the browser and on the server | `webui/scripts/gen_open_higgsfield.mjs` erases the TypeScript types and nothing else, writing `webui/static/vendor/open-higgsfield/open-higgsfield.js` and `webui/api/open_higgsfield/catalog.json` |
| `src/generation/catalog/parse-settings.ts` | The check on every run's settings: in the browser as it is, on the server as a line-for-line Python port (`webui/api/open_higgsfield/__init__.py`). A test runs both on the same cases | as above, and ported |
| `src/openhiggsfield/data.ts` | The labels, the prompt placeholders, each model's one-line description, and the count keys | as above |
| `src/openhiggsfield/model-picker.tsx`, `settings.tsx` | The studio's model picker (search over name and description, the count while searching, the empty state) and the settings that follow the chosen model | ported into the studio card (`studioPickerRows`, `studioSettingsHtml` in `webui/static/assimilis-notes.js`), with its strings kept |

## Its own app (added 2026-11-17)
Darnell asked for the same as Open Design: press Open on the card and see the original's real screen, working.

* **The app itself runs, unchanged,** as its own program on the server: `webui/deployment/assimilis-open-higgsfield/`
  (a Next.js server on loopback that starts on first use, behind the owner gate at `/higgsfield/`). `install.sh`
  builds a copy of this folder; its one change to the copy is `basePath: "/higgsfield"` in `next.config.ts`. This
  folder stays as it came.
* **Its runs are made here.** The app sends each run to "the platform" named by `HF_API_BASE_URL`. That is set to
  this server (`/api/public/higgsfield`), where `webui/api/open_higgsfield/platform.py` answers the platform's two
  calls from the Assimilis studio. So no Higgsfield key is needed: the 18 models FAL has run through the agent's
  FAL backend. The other 20 are taken and reported as failed runs with the reason, which the app shows on the
  run's tile ("Soul 2 didn't deliver: Soul 2 isn't on this server…").
* **Its key** is this server's own. nginx sets it as the app's `api_key` cookie, so the owner is never asked.
* **Which model a platform path means** comes from the original's own `src/generation/to-platform.ts`, run by
  `webui/scripts/gen_open_higgsfield.mjs` (`webui/api/open_higgsfield/platform_paths.json`, 61 paths, 38 models).
* **The card:** when the app answers on this server, the card has an **Open** button and its full view is the app's
  own screen, with **Assimilis studio** to go back and **Own window** for a tab of its own.

Not working yet, and why:
* **Starting from a picture, video or sound.** The app uploads media to Vercel Blob (`src/app/api/blob/route.ts`),
  which needs a Vercel token (`OPEN_HIGGSFIELD_READ_WRITE_TOKEN`), and the Assimilis studio takes words only so far.
* **The 20 models FAL doesn't have** need Higgsfield's own platform and a Higgsfield key.

What ran, on a Mac on 2026-11-17 (Darnell allowed the app's packages to be installed in a scratch copy):
* The app was built from a copy with `basePath: "/higgsfield"` (next 16.4.6, react 19.3.1) and started with
  `HF_API_BASE_URL` pointing at the stand-in, behind a small proxy that set its key cookie as nginx will.
* In the World, the card's **Open** showed the app's real screen in the full view.
* Soul 2 (not on this server): the run's tile said "Soul 2 didn't deliver" with the reason.
* Flux 2: the app showed "Rendering", then the finished picture. The stand-in platform answered queued, in
  progress, then completed. **No model was called:** this Mac has no FAL key, so the studio behind the stand-in was
  a stand-in too, and the picture was a labelled sample.
* Found by running it, and fixed: the app's address has no trailing slash (Next redirects `/higgsfield/` away, and
  the first nginx rule redirected back: a loop); a refused request's reason never reaches the screen in a
  production build, so a run this server can't make is now taken and failed with the reason.

Still not run: the systemd units, the nginx rules and `install.sh` as a script; a real picture through FAL.

## On the desktop app (Mac and Windows), with no server elsewhere (added 2026-11-17)
Shakir: "the desktop app and phone and mac they all should be independent". So the desktop app carries this app.

* **Built into the runtime:** `components/assimilis-desktop/scripts/build-runtime.sh` (step 3b) builds a copy as a
  self-contained Next.js server (`output: "standalone"`, about 41 MB) into `runtime/open-higgsfield/`.
* **Started by the desktop app:** `main.js` starts it beside the World's server, on a free port on 127.0.0.1, with
  the app's own Node (`ELECTRON_RUN_AS_NODE`), so the computer needs no Node. It stops with the World's server.
* **Served by the World's server:** there is no nginx on a desktop, so `webui/api/open_higgsfield/proxy.py` passes
  `/higgsfield` to the app and gives it its key cookie. It is on only when the desktop app says so.
* **Run on a Mac (2026-11-17):** the runtime was built with the app in it and started the way `main.js` starts it
  (the bundled Python and World server, and Electron's binary as Node). From the World at `http://127.0.0.1`, the
  card's Open showed the app's real screen. A Flux 2 run reached the bundled studio, which answered that image
  generation needs a FAL key, and the app showed that on the run's tile.
* **Not run:** the packaged app itself with this runtime (the installed Assimilis.app was built before this), and
  Windows. A real picture needs a FAL key set for the agent on that computer.

## What doesn't run here

* **Higgsfield's platform.** Open Higgsfield sends every run to Higgsfield's own platform with the owner's key
  (`src/generation/platform.ts`, `to-platform.ts`, `poll.ts`). Assimilis runs a catalog model through the agent's own
  FAL backend instead, and only where FAL has the same model and version: 18 of the 38
  (`webui/api/open_higgsfield/__init__.py`, `HERE`). The other 20 stay in the picker, marked "Not on this server".
  Porting the platform calls would need a Higgsfield key to test, and this Mac signs up for nothing.
* **The React app inside the World's own card**: the card's composer, gallery and viewer are the studio's
  (`docs/SWAPS-TABLE.md`, Open Higgsfield). The React app itself runs as its own program: see "Its own app" above.
  Next from here: media inputs by role (`media-tray.tsx`, `asset-picker.tsx`, `uploads.ts`).

To bring in a newer version: replace this folder with the new commit, update `SOURCE.json`, run
`node webui/scripts/gen_open_higgsfield.mjs`, and run `webui/tests/test_world_studio.py`.
