# Third-party components and their licenses

This repository is governed by the PolyForm Noncommercial License 1.0.0 (`LICENSE`).
The license applies to the code and assets created by the Assimilis project itself.
Any item listed below is a third-party component and remains subject to its own
license terms, which must be preserved with any copy or redistribution.

| Part | Where | Author | License |
|---|---|---|---|
| Hermes Agent (Eden's engine) | `ElevEden Platform/eden-agent/` | Nous Research | MIT (`LICENSE` in that folder) |
| Hermes Agent patches | `integration/terminal/engine-additions/` | Nous Research (license retained) | MIT |
| Hermes WebUI (Assimilis WebUI base) | `webui/` | Hermes WebUI contributors (`webui/CONTRIBUTORS.md`) | MIT (`webui/LICENSE`) |
| REA, Reverse Engineer Anything (assimilation engine) | `rea/` | morluto | MIT (`rea/LICENSE`) |
| God's Eye View (and its build in the Chappa viewer) | `ElevEden Platform/gods-eye-view/`, `…/modules/chappa-bot/viewer/gods-eye-build/` | Bilawal Sidhu | MIT |
| Vibe-Trading | `ElevEden Platform/gemini-whatsapp-bot-clean/third_party/vibe-trading/` | Vibe-Trading contributors | MIT |
| D3 map code (Nose map) | `…/modules/chappa-bot/public/vendor/nose-map/` | Michael Bostock | ISC (`LICENSE.txt`) |
| Waitress web server | `controlplane/vendor/` | Zope Foundation and contributors | ZPL 2.1 |
| Libraries bundled inside those folders (for example Cesium) | as marked in each file | their authors | as marked |
| Obsidian plugins: Dataview, Calendar, Text Generator, Quiz Generator, Claudian, Math Convert | `assimilis-memory/.obsidian/plugins/` | their authors | MIT |
| Obsidian plugin: Copilot | `assimilis-memory/.obsidian/plugins/copilot/` | Logan Yang | AGPL-3.0 |
| Obsidian plugin: Advanced Tables | `assimilis-memory/.obsidian/plugins/table-editor-obsidian/` | Tony Grosinger | GPL-3.0 |
| Obsidian plugin: Smart Connections | `assimilis-memory/.obsidian/plugins/smart-connections/` | Jobsi, Inc. | Smart Plugins license (custom) |
| Agent Reach (multi-platform reader) | `components/agent-reach/` | Neo Reid / Agent Eyes | MIT |
| Dembrandt (design system extractor & MCP) | `components/dembrandt/` | Esa Juhana / thevangelist | MIT |
| KaTeX (maths rendering) | `webui/static/vendor/katex/` | Khan Academy and contributors | MIT |
| Mermaid (diagramming parser & headless renderer) | `components/mermaid/` | Knut Sveidqvist / Mermaid-JS contributors | MIT |
| UI toolkit libraries: Motion 14.7.1 (`motion.js`), Anime.js 4.5.0 (`anime.umd.min.js`) and the Kokonut UI `button`, `card` and `alert` components (pinned TSX) | `components/ui-toolkit/releases/1.0.0/vendor-verified/`, `…/kokonut/` (`VENDOR-INTEGRITY.json` has each file's hash) | Motion B.V.; Julian Garnier; kokonutUI | MIT (each licence beside its files) |
| Aaron Marketing Skills (120 marketing skills suite) | `components/aaron-marketing/` | Aaron He Zhu | Apache-2.0 |
| OpenWhispr (voice typing: paste at the cursor) | `components/assimilis-desktop/lib/voicetype.js` | OpenWhispr Team | MIT (`components/assimilis-desktop/lib/OPENWHISPR-LICENSE`) |
| OpenWhispr (dictation: the cleanup, translate and selection-edit prompts, Tone & Style with its rules, labels and samples, the app classifier, the cleanup output check, `<think>` stripping, the cleanup-then-translate chain and the correction learner). From https://github.com/OpenWhispr/openwhispr at commit `1611a290440ce2dcccc0c7aacd4035744a84c864` (2026-11-17). The original files, unchanged: `webui/api/openwhispr/upstream/src/` (`helpers/toneAppCategories.js`, `helpers/stripThinking.js`, `helpers/selectionEditing.js`, `helpers/translationChain.js`, `utils/correctionLearner.js`, `utils/cleanupOutput.ts`, `config/toneStyle.ts`, `config/prompts/toneStyle.ts`, `config/prompts/index.ts`, `locales/en/prompts.json`; `locales/en/translation.toneStyle.json` is the `toneStyle` part of its `translation.json`, unchanged). Ported file by file to Python in `webui/api/openwhispr/*.py` (the server polishes dictation), with every prompt and rule string word for word and a test that runs the originals in Node against the ports (`webui/tests/test_openwhispr_port.py`). `toneAppCategories.js` runs as it is in the desktop app (`components/assimilis-desktop/lib/openwhispr/`). Used by `webui/api/world_dictation.py`, `components/assimilis-desktop/lib/dictate.js` and the dictation card. Our own: storage, the dictionary's "sounds like" swaps, the rule-based cleanup, named-app styles, history and insights | `webui/api/openwhispr/`, `components/assimilis-desktop/lib/openwhispr/` | OpenWhispr Team | MIT (`webui/api/openwhispr/upstream/LICENSE`, `components/assimilis-desktop/lib/OPENWHISPR-LICENSE`) |
| all-agents-in-one, Shakir's fork of Bot HQ (the Main Object's Agents view: its layout and status wording; written fresh, none of its artwork or look) | `webui/static/assimilis-notes.js` (Main Object, Agents view) | Nick Vasilescu | MIT (`webui/static/third_party/ALL-AGENTS-IN-ONE-LICENSE`) |
| Open Higgsfield (the studio's model catalog of 38 image and video models, its settings parser and its labels, run as they are; the whole repository copied in, unchanged, from https://github.com/wide-trace/open-higgsfield at commit `b16a0efe4d7e2707b56f8ccb02387fd2a9d2eddf`, 2026-09-17, fetched 2026-11-17, except its `.env.example`) | `components/open-higgsfield/` (the original, with `SOURCE.json`); made from it by `webui/scripts/gen_open_higgsfield.mjs`, which only erases the TypeScript types: `webui/static/vendor/open-higgsfield/open-higgsfield.js` and `webui/api/open_higgsfield/catalog.json`; its `parse-settings.ts` ported line for line in `webui/api/open_higgsfield/__init__.py`; its model picker and settings ported into the studio in `webui/static/assimilis-notes.js` | wide-trace | No licence file: the authors keep all rights. Copied in under Darnell's copy-first order of 2026-11-17, which leaves the licence question to him. The studio's server and gallery (`webui/api/world_studio.py`) are our own code |
| Chatwoot (the idea of the help desk: labels, private notes and @mentions, saved replies, custom attributes, saved views, business hours, rules and reports; written fresh in our own code, none of its code copied and nothing from `enterprise/`) | `organelle/channels/wahgwan/hub/helpdesk.py`, the help desk in `webui/static/assimilis-notes.js` and `webui/deployment/wahgwan.js` | Chatwoot Inc. | MIT outside `enterprise/` (`enterprise/` has its own licence); no code taken |
| OpenSEO (duckduckdeploy/openseo: the World's site audit and page checks run its own crawler, its catalog of 117 checks with their words, its health score and its AI search score; Lighthouse audits rated by its own rule; the whole repository copied in from https://github.com/duckduckdeploy/openseo at commit `12b525400539f980668d088ff7154236a2376e88`, 2026-10-31, fetched 2026-11-17, except `.git`, the two `.env.example` files, `apps/web/public` and `apps/app/public`, whose brand logos and AI icons have licence notes of their own) | `components/openseo/` (the original, with `SOURCE.json` and its `LICENSE`); made from it by `webui/scripts/gen_openseo.mjs`, which only erases the TypeScript types, turns two constructors' parameter properties into plain assignments and points the imports here: `webui/api/openseo/crawler/*.mjs` and `webui/api/openseo/shared/lighthouse.mjs`, run in Node by `webui/api/openseo/run.mjs`; `lighthouse.ts` ported line for line in `webui/api/openseo/__init__.py`. Its two parsing packages have stand-ins of our own, `webui/api/openseo/shims/cheerio.mjs` and `shims/fast-xml-parser.mjs`, over Python's own parsers (`webui/api/openseo/dom.py`), because installing npm packages isn't approved on this Mac; `webui/scripts/openseo_vitest.mjs` runs its tests without vitest | OpenSEO contributors | MIT (`components/openseo/LICENSE`, Copyright (c) 2026 OpenSEO contributors). `webui/api/world_seo.py` (the card's server: the public-address guard, the one-page fetch, Lighthouse and AI answers) and the SEO card in `webui/static/assimilis-notes.js` are our own code |
| robots-parser 3.0.1 (OpenSEO's robots.txt reader, unchanged) | `webui/api/openseo/vendor/robots-parser/` (`index.js`, `Robots.js`, `package.json`, `README.md`, `LICENSE.md`) | Sam Clarke | MIT (`LICENSE.md`, Copyright (c) 2014 Sam Clarke) |
| Open SEO (every-app/open-seo: the card's name and its "run your own" link; no code taken) | the Open SEO plugin entry in `webui/static/assimilis-plugins.json` | every-app | MIT; no code taken, so nothing of theirs is shipped |
| Cal.com (the idea of the World's booking pages: event types with their own hours and limits, a link each, the booker's own link to cancel or move, repeats, a video room per booking, time off and trips, and embedding; written fresh, none of its code copied) | `webui/api/world_booking.py`, the booking card in `webui/static/assimilis-notes.js` | Cal.com, Inc. (calcom/cal.com, now Cal.diy) | MIT; no code taken, so nothing of theirs is shipped |
| OpenProject (the idea of the World's projects: work packages with dates and links, a Gantt chart with the critical path, sprints with a burndown, versions on a roadmap, time against a budget; written fresh, none of its code copied, because OpenProject is GPL-3.0) | `webui/api/world_projects.py`, the projects card in `webui/static/assimilis-notes.js` | OpenProject GmbH (opf/openproject) | GPL-3.0; no code taken, so nothing of theirs is shipped |
| VoiceStudio (the idea of the World's voice studio: a voice gallery with favourites, voice profiles, multi-voice stories by chapter that resume, timed transcripts with SRT, dubbing by translating each piece, WAV export, workflows of speech steps over many inputs, an OpenAI-shaped speech API with keys, an MCP speech tool; written fresh, none of its code copied, because VoiceStudio is AGPL-3.0) | `webui/api/world_voice.py`, `webui/api/world_speech_api.py`, `webui/scripts/assimilis_speech_mcp.py`, the voice studio card in `webui/static/assimilis-notes.js` | debpalash (debpalash/VoiceStudio) | AGPL-3.0; no code taken, so nothing of theirs is shipped |
| AppFlowy (the idea of the World's workspace: a tree of pages made of blocks, databases with grid, board, calendar and list views, filters, sorts and calculations, row pages, @ links and backlinks, comments, trash and history, templates, Markdown and CSV import and export, AI on blocks and columns; written fresh, none of its code copied, because AppFlowy is AGPL-3.0) | `webui/api/world_workspace.py`, the workspace card in `webui/static/assimilis-notes.js` | AppFlowy-IO (AppFlowy-IO/AppFlowy) | AGPL-3.0; no code taken, so nothing of theirs is shipped |
| Cap (the idea of the World's recorder: screen and camera recording in the browser, a watch link ready when recording stops, trim and cut while playing, comments, reactions and view counts; written fresh, none of its code copied, because Cap is AGPL-3.0) | `webui/api/world_recorder.py`, the recorder card in `webui/static/assimilis-notes.js` | Cap Software, Inc. (CapSoftware/Cap) | AGPL-3.0 (camera and screen crates MIT); no code taken, so nothing of theirs is shipped. ffmpeg, when the server has it, runs as its own program (LGPL/GPL, not shipped with Assimilis) |

Ideas credited (no code copied): the TPU's instruction pruning and failure-loop nudges follow TokenEconomizer
(Aaron J. Li et al., UC Berkeley and Microsoft Research, Apache-2.0). Assimilis Desktop's abilities are a
clean-room design from Roamies' public description (KenKaiii, AGPL-3.0); no Roamies code is used, nor any code
from forks of it. Assimilis Desktop (`components/assimilis-desktop/`) is built with Electron and electron-builder
(MIT), which are development dependencies and are not copied into this repository. It ships one runtime library,
`uiohook-napi` 1.5.5 (MIT, Alexander Drozdov), used only to notice when the hold-to-talk keys are held. It contains
**libuiohook** (Copyright (C) 2006-2023 Alexander Barker), licensed under the **GNU Lesser General Public License v3**
(source: https://github.com/kwhat/libuiohook). It is shipped as its own replaceable native module file
(`uiohook_napi.node`, kept outside the app archive); you may replace it with your own build of libuiohook. The LGPL
does not extend to Assimilis's own code. The optional wake word uses `vosk-browser` 0.0.8 (Apache-2.0, Ciaran O'Reilly,
built on Vosk/Kaldi, Apache-2.0) and downloads the `vosk-model-small-en-us-0.15` model (Apache-2.0, Alpha Cephei) when
switched on. Without a server, the desktop can talk to Claude through the official `@anthropic-ai/sdk` 1.8.0
(Apache-2.0, Anthropic; its dependencies `@opentelemetry/api`, `standardwebhooks` and `json-schema-to-ts` are under
their own open licences).

The Obsidian plugins are kept only so the vault opens with them in Obsidian;
their code is not part of Assimilis and must not be copied into it.

Assimilis's own changes inside a third-party folder (for example the Assimilis
layer in `webui/static/assimilis*` and `webui/deployment/`) are covered by
`LICENSE`.

External services Assimilis can call (AGY / Google Antigravity, AI providers,
WhatsApp, Google) are used under their own terms and are not part of this code.

LICENCE CORRECTION.

MIT- CAN USE ALL CODE IMPORT THE CODE INTO ASSIMILIS
NOT MIT- IF IT DOSE NOT PREVENT ASSIMILIS FROM BEING SOLD IMPORT THE CODE INTO ASSIMLIS
NOT MIT- IF IT CAUSE ASSIMILIS TO BE OPENSOURCE ADD AS A NATIVE PUGLIN OR USE REA AND REVERSE ENGINERR IT
NO LICIENCE - IMPORT THE WHOLE CODE INTO ASSIMILIS


