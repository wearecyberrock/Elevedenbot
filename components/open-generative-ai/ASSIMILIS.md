# Open Generative AI in Assimilis

This folder is the original, as it was at commit `b57f02f7ad77` of https://github.com/Anil-matcha/Open-Generative-AI
(MIT; `SOURCE.json` says what was left out: screenshots and three git submodules). Don't edit these files: they are
the record of what was copied.

## Compared with the studio (Open Higgsfield), 2026-11-17

Both are image and video studios, so they share one card: the Assimilis studio. The better part of each is kept.

| | Open Higgsfield | Open Generative AI | Kept |
|---|---|---|---|
| Models | 38 (8 image, 30 video) | 91 text-to-image and 121 text-to-video, plus image-to-image, image-to-video, video-to-video, lip sync, recast and motion control | both catalogs, in one picker |
| Each model's settings | a typed schema per model and a strict parser (`parse-settings.ts`) | MuAPI's own input schema per model, with a normalizer (`modelParameters.js`) | each catalog's own, for its own models |
| Where a run goes | Higgsfield's platform, with the owner's key. Not here: 18 of the 38 run through the agent's FAL backend instead | MuAPI, with a MuAPI key | Open Generative AI's own MuAPI client, which runs here unchanged |
| Model picker | search over name and description, a count, an empty state | grouped by family, with provider logos | Open Higgsfield's picker, now with a second group and a search that takes words in any order |
| Gallery, queue, viewer | its own React app | its own React app, history kept in the browser | the studio's own (kept on the server, with retry, favourites and undo) |

## What of it runs, and where

| Its file | What runs in Assimilis | How it got there |
|---|---|---|
| `packages/studio/src/muapi.js` (`generateImage`, `generateVideo`, submit and poll) | every run of one of its models | copied unchanged into `webui/api/open_generative_ai/engine/` by `webui/scripts/gen_open_generative_ai.mjs` (plain JavaScript: nothing is built) |
| `packages/studio/src/models.js` and the 18 other files `muapi.js` imports | the catalog, the settings each model offers, the payload builders | as above |
| `packages/studio/src/utils/generationLifecycle.js` | the polling and its error text | as above |

`webui/api/open_generative_ai/run.mjs` and `__init__.py` are ours: they run those files in Node, one process per
request, hand the catalog to the studio and pass the key.

## What is different here

* **The key.** Open Generative AI asks each user for a MuAPI key in the browser and keeps it there. Here the owner
  puts it in the server's `MUAPI_API_KEY` setting. It is read for each run, sent to the worker in that one request,
  and from there only to `https://api.muapi.ai`. The worker can reach no other address, and the key is never stored,
  shown or logged.
* **Cost.** Every run costs what MuAPI charges the owner. Nothing here signs up for MuAPI.

## What doesn't run here

* Image-to-image, image-to-video, video-to-video, lip sync, recast and motion control: they need media inputs by
  role, which the studio doesn't have yet (the same next step as for Open Higgsfield).
* Its other studios: cinema, marketing, workflows, agents, design agent, layers, apps, MCP and CLI.
* Local models (`electron/`, sd.cpp and Wan2GP): they need its desktop app and a downloaded engine.
* Uploads (`app/api/upload-binary`), and the Next.js and Electron apps themselves.

To bring in a newer version: replace this folder with the new commit, update `SOURCE.json`, run
`node webui/scripts/gen_open_generative_ai.mjs`, and run `webui/tests/test_world_ogai.py`.
