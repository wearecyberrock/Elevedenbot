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

## What doesn't run here

* **Higgsfield's platform.** Open Higgsfield sends every run to Higgsfield's own platform with the owner's key
  (`src/generation/platform.ts`, `to-platform.ts`, `poll.ts`). Assimilis runs a catalog model through the agent's own
  FAL backend instead, and only where FAL has the same model and version: 18 of the 38
  (`webui/api/open_higgsfield/__init__.py`, `HERE`). The other 20 stay in the picker, marked "Not on this server".
  Porting the platform calls would need a Higgsfield key to test, and this Mac signs up for nothing.
* **The React app itself**: the composer, gallery, viewer, uploads and key dialog. The studio's own card does those
  jobs (`docs/SWAPS-TABLE.md`, Open Higgsfield). Next from here: media inputs by role (`media-tray.tsx`,
  `asset-picker.tsx`, `uploads.ts`).

To bring in a newer version: replace this folder with the new commit, update `SOURCE.json`, run
`node webui/scripts/gen_open_higgsfield.mjs`, and run `webui/tests/test_world_studio.py`.
