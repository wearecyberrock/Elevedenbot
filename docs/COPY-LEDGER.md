# The copy ledger: what each original brought into Assimilis

Started 2026-11-17, for Darnell's copy-first order and Shakir's licence correction
(`plans/pending/2026-11-17-DARNELL-LICENCE-CORRECTION.md`). For every tool and object the rule is the same: bring the
original's own source in and adapt it, rather than writing a thin version from its feature list.

* **MIT, Apache, BSD and other permissive licences:** the original files come into Assimilis itself (not as a
  dependency), with every notice kept.
* **No licence file:** the files come in and are recorded in `NOTICE.md`.
* **Copyleft (AGPL, GPL):** the original's source goes into a plugin object with its own licence, its own folder and its
  own process, which Assimilis talks to over HTTP, MCP, a command line or IPC. A clean rewrite only where a plugin can't
  give the same result; a block copied into the base is the last resort, and is listed in `docs/THIRD-PARTY-DEBT.md`.
* **A different stack:** either the original runs as its own component that Assimilis wraps, or it is ported file by
  file with every string kept and a test that runs the original against the port. Each row says which, and why.
* **Never** remove or edit a licence header. `NOTICE.md` has the full record for each row here.

The swaps table (`docs/SWAPS-TABLE.md`) still counts what runs, not what was copied. This ledger is the other half: how
much of the original is really in.

## The ten swaps

| Tool | Licence | How it comes in | Copied so far (commit · files → where) | Still our own code | Next |
|---|---|---|---|---|---|
| OpenWhispr | MIT | Ported file by file to Python for the server, and one file run as it is in the desktop (the server polishes dictation; the desktop is Node) | `1611a290440c` · `helpers/toneAppCategories.js`, `stripThinking.js`, `selectionEditing.js`, `translationChain.js`, `utils/correctionLearner.js`, `cleanupOutput.ts`, `config/toneStyle.ts`, `config/prompts/toneStyle.ts`, `config/prompts/index.ts`, `locales/en/prompts.json`, the `toneStyle` strings of `translation.json` → originals in `webui/api/openwhispr/upstream/`, ports in `webui/api/openwhispr/*.py`, `toneAppCategories.js` also in `components/assimilis-desktop/lib/openwhispr/`. Earlier: `clipboard.js` paste approach (`e6834b20d429`) → `components/assimilis-desktop/lib/voicetype.js` | storage, the dictionary's "sounds like" swaps, rule-based cleanup without a model, named-app styles, history, insights | the dictation agent ("Hey Assimilis, …" inside a dictation, `fullPrompt` and `dictationAgentInference.js`); auto-learn from edits in the field (`textEditMonitor.js`); smart spacing (`smartSpacing.js`) |
| Open Higgsfield | none | Files in, recorded in `NOTICE.md`; TypeScript, so its plain files run in the browser with the types erased, and the settings parser is ported to Python for the server | `b16a0efe4d7e` · the whole repository → `components/open-higgsfield/` (2026-11-17). Running: `src/generation/catalog/*.ts` (38 models), `parse-settings.ts`, `src/openhiggsfield/data.ts` → `webui/static/vendor/open-higgsfield/open-higgsfield.js` and `webui/api/open_higgsfield/`; `model-picker.tsx` and `settings.tsx` ported into the studio card | the studio's server, gallery, viewer and composer | media inputs by role (`media-tray.tsx`, `asset-picker.tsx`, `uploads.ts`); the Higgsfield platform calls (`platform.ts`, `to-platform.ts`, `poll.ts`) need an owner's key to test |
| openseo | MIT | Files in; TypeScript, so its crawler runs as it is in Node (types erased), and its Lighthouse rule is ported to Python next to the original | `12b525400539` · the whole repository → `components/openseo/` (2026-11-17). Running: `packages/crawler/src/*.ts` (crawl, fetch, the SSRF guard, robots.txt and sitemaps, extraction, the 117-check catalog, the link graph, the health and AI search scores) → `webui/api/openseo/crawler/`, with robots-parser 3.0.1 unchanged in `webui/api/openseo/vendor/`; `packages/shared/src/lighthouse.ts` → `webui/api/openseo/shared/` and its Python port. Its own 115 tests pass against the copy | the card's server (`world_seo.py`: the public-address guard, the one-page fetch, the words count, Lighthouse through PageSpeed, AI answers), the card, and stand-ins for cheerio and fast-xml-parser (`webui/api/openseo/shims/`, over `dom.py`) | keyword, rank, backlink and local data (`packages/yepapi`, `apps/api/src/routes`) need a paid YepAPI key; its seven skills and MCP config (`plugins/openseo`) need an OpenSEO server |
| Cal.com (= cal.diy) | MIT, except non-MIT folders | Files in from the MIT folders; TypeScript, so its slot code runs as it is in Node (types erased), with dayjs 1.11.2 (MIT, the version it pins) under it, and the bookings part of `getBusyTimes.ts` ported to Python | `ae027bb70e69` · `packages/features/schedules`, `availability`, `busyTimes`, `packages/dayjs`, `packages/lib/dayjs`, `packages/lib/sentryWrapper.ts` → `components/calcom/`; dayjs `v1.11.2` (`12ab114d8a6a`) whole → `components/dayjs/` (2026-11-17). Running: `date-ranges.ts` (`buildDateRanges`, `subtract`) and `slots.ts` (`getSlots`) → `webui/api/calcom/cal/`, with the dayjs files they reach → `webui/api/calcom/dayjs/`; `getBusyTimes.ts`'s buffers and seats → `webui/api/calcom/__init__.py`. Its own 93 tests for those two files pass against the copy, in UTC as Cal.com runs them | event types and their limits per day, week and minutes, links, cancel and move, repeats, video rooms, embedding, the card, and the World's own slot code for a server without Node; stand-ins for `zod` and Sentry's wrapper (`webui/api/calcom/shims/`) | its booker (`packages/features/bookings/Booker`, React); the rest of `getUserAvailability.ts` (calendar busy times, which need a calendar connected) |
| Chatwoot | MIT, except `enterprise/` (stays out) | Files in from the MIT parts; its website SDK is plain JavaScript, so it runs as it is in the visitor's browser, served as modules with js-cookie 3.0.5 and color2k 2.0.3 (MIT, the versions it pins) under it. Its widget (the Vue app inside the SDK's window) can't be built without npm, so our own page takes its place and speaks the SDK's messages | `d4433cfe1bee` · `app/javascript/entrypoints/sdk.js`, `app/javascript/sdk/*`, `shared/constants/sharedFrameEvents.js`, `shared/helpers/{AudioNotificationHelper,CustomEventHelper,colorHelper}.js`, `widget/constants/{errorTypes,sdkEvents}.js`, `widget/helpers/{popoutHelper,urlParamsHelper}.js`, `widget/i18n/locale/en.json`, `public/audio/widget/ding.mp3`, `app/models/channel/web_widget.rb`, their specs → `components/chatwoot/`; js-cookie `v3.0.5` (`ab3f67fc4fad`) and color2k `v2.0.3` (`85fc150957ed`) whole → `components/js-cookie/`, `components/color2k/` (2026-11-17). Running: the SDK and what it imports → `controlplane/webchat_sdk/` (`webui/scripts/gen_chatwoot.mjs`), served to any website; the World's "Website code" is `web_widget.rb`'s embed code. Its own 67 tests for those files pass against the copy | the page inside the SDK's window (`controlplane/webchat_frame.js`), the visitor routes and the whole help desk | Chatwoot's widget itself (Vue, needs a build); the help desk's other MIT parts (canned-response search, automation operators, business-hours words) |
| VoiceStudio | AGPL-3.0 | A plugin object with its own licence, folder and process | nothing (clean rewrite so far) | the voice studio | the source as an isolated plugin; cloning and local engines need models this Mac can't install |
| AppFlowy | AGPL-3.0 | A plugin object, or the clean rewrite where a plugin can't give the same result (it is a Flutter and Rust app) | nothing (clean rewrite) | the workspace | decide plugin or rewrite per feature |
| OpenProject | GPL-3.0 | A plugin object (its own server) | nothing (clean rewrite) | the projects card | the source as an isolated plugin (needs Docker or Ruby; untested here) |
| Cap | AGPL-3.0, except the MIT `scap-*` and `cap-camera*` crates | MIT crates in directly; they are Rust, so they are kept as files until a Rust toolchain builds them for Assimilis Desktop (the browser recorder doesn't need them); the AGPL rest as a plugin | `6af4ec965675` · the twelve `cap-camera*` and `scap-*` crate folders, `LICENSE`, `licenses/LICENSE-MIT` → `components/cap/` (2026-11-17), all but one unused 25 MB model. Running: nothing (no Rust toolchain on this Mac; installing one isn't approved) | the recorder | build the crates into Assimilis Desktop (needs Rust, and stand-ins for Cap's AGPL `workspace-hack`, `cap-mediafoundation-utils` and `cap-d3d-adapter`); the AGPL rest as a plugin |
| Roamies (fork `wearecyberrock/Roamies`) | AGPL-3.0 | An isolated plugin or a clean rewrite, never copied into the base | nothing (the desktop is a clean rewrite; the Core's abilities are our own code, written from the UI reference's description, not from Roamies' source) | Assimilis Desktop; in the World, the Core's promises (`webui/api/world_promises.py`), reminders and pointing (`webui/static/assimilis-core.js`, 2026-11-17) | the abilities still missing from the desktop count (`docs/SWAPS-TABLE.md`, rows 4, 8, 12, 14, 15, 18, 19, 23) |

## Every tool and object against its original (counted 2026-11-17)

This is the full pass. It lists every object type in the World (`TYPE_META` in `webui/static/assimilis-notes.js`), every
app on the Tools shelf (`APP_SPECS`), every plugin card (`webui/static/assimilis-plugins.json`) and every component
folder, and says for each one which original it does the job of and how much of that original's own code is in.
"Original" means a named project whose code could come in; where none has been named, the row says so rather than
guessing one.

**Totals:**

| Group | Rows | Original's code in, whole | Original runs beside it (wrapped) | Written fresh from an original's features | No named original |
|---|---|---|---|---|---|
| Swaps (above) | 10 | 5: Open Higgsfield and openseo (whole), Cal.com's slot code, Chatwoot's website SDK, and OpenWhispr (ported file by file) | 0 | 5: VoiceStudio, AppFlowy, OpenProject, Cap (its MIT crates are in as files but don't run) and Roamies | 0 |
| Apps on the Tools shelf | 9 | 2 | 2 | 0 | 5 |
| Other plugin cards | 9 | 8: Open Notebook, OmniRoute, Open Generative AI, astryx, parallax and nod (running), Strix and PrivateAgent (files only) | 0 | 0 | 0 (card only: 1) |
| World object types | 50 | 9 (Hermes and libraries), plus Open Higgsfield's catalog in the studio's three | 1 (`office`: installed packages) | 7 | 33 |
| Components and libraries | 17 | 13 | 0 | 0 | 4 (our own) |

### Apps on the Tools shelf

| App | Original | Licence | Its code in Assimilis | Next |
|---|---|---|---|---|
| Wha Gwan | none: Assimilis's own | ours | our own (`organelle/channels/wahgwan/`) | the help desk part takes Chatwoot's MIT code (row above) |
| HES | none: Assimilis's own | ours | our own (`organelle/hes/`) | nothing to copy |
| UWI Academic | none: Assimilis's own | ours | our own (`components/uwi-academic/`) | nothing to copy |
| Carmic Studio | none: Assimilis's own | proprietary (`webui/static/carmic/PROPRIETARY-NOTICE.txt`) | our own (`components/carmic/`) | nothing to copy |
| Chappa | God's Eye View (Bilawal Sidhu), Cesium | MIT; Cesium Apache-2.0 | whole: `components/chappa/current/` (`GODS_EYE_LICENSE.md`), `webui/static/chappa-vendor/cesium/` | nothing missing |
| Quantgent | none named for the desk; Vibe-Trading for the strategy code | ours; Vibe-Trading MIT | Vibe-Trading whole in `ElevEden Platform/gemini-whatsapp-bot-clean/third_party/vibe-trading/` | nothing missing |
| Agent Reach | Agent Reach | MIT | whole: `components/agent-reach/` | nothing missing |
| Open Design | nexu-io/open-design | Apache-2.0 | runs as its own server on the VPS, wrapped (`webui/deployment/assimilis-opendesign/`); its source isn't in the repo | bring the source in as a component, since Apache-2.0 allows it (needs Shakir: it changes the VPS build) |
| OpenCode | OpenCode (Shakir's fork `wearecyberrock/opencode`) | MIT | runs as its own server, wrapped (`webui/deployment/assimilis-code/`, `webui/api/opencode_proxy.py`); its source isn't in the repo | as for Open Design |

### Other plugin cards

Each card opens the original's own GUI at an address the owner gives (`webui/static/assimilis-plugins.json`). Under
copy-first, each one's source comes in, and the card is made to do something with nothing else running, or says here
that it is files only and why. In the ledger's order:

| Card | Original | Licence | How it comes in | Copied (commit · files → where) | Running with nothing else | Still our own code | Next |
|---|---|---|---|---|---|---|---|
| Open Notebook | lfnovo/open-notebook | MIT | Files in; Python, so its own files run on the server as they are, with Jinja2, MarkupSafe and LangChain's text splitters copied in under them | `0a50a34e2250` · the whole repository → `components/open-notebook/` (2026-11-17). Running: `prompts/` (chat, ask ×3, transformation, podcast ×2), `utils/chunking.py`, `token_utils.py`, `text_utils.py`, and the defaults in migrations `5.surrealql` and `7.surrealql` → `webui/api/open_notebook/upstream/`; Jinja2 3.1.6, MarkupSafe 3.0.2 and langchain-text-splitters (`4a188759dd52`) and typing_extensions 4.16.0 (`f29cd28d8ed7`, PSF-2.0) → `webui/api/open_notebook/vendor/`, so they load with only Python's standard library. Its own 34 chunking tests pass against the copy | The notebook card (`native: notebook`): notebooks, sources from a web page or pasted text, notes, its six transformations, chat with the context chosen per source and note, Ask across the notebook, keyword search and podcast transcripts | storage, reading a web page, the keyword search (it searches by vectors and SurrealDB's full-text index), the podcast's background run, the card; stand-ins for loguru and four names of langchain_core; a token estimate where tiktoken isn't installed | vector search (needs an embedding model); file uploads through content-core (PDF, audio, video); podcast audio (a text-to-speech provider); its own web UI (`frontend/`, Next.js) |
| OmniRoute | diegosouzapw/OmniRoute | MIT | Files in; TypeScript, so `webui/scripts/gen_omniroute.mjs` erases the types (Node's own `stripTypeScriptTypes`, nothing else changed) and a Node worker runs the result on the server | `16c9247c236d` (3.8.55) · its self-hosted gateway, provider adapters and routing engine (`open-sse/services/selfHostedEntry.ts`, `providerAdapters.ts`, `routingStrategies.ts`), Caveman compression (`open-sse/services/compression/`, whole), the price table (`src/shared/constants/pricing.ts`, 40 providers, 1,021 models), the error table and the helpers they import, and their tests → `components/omniroute/` (2026-11-17); built into `webui/api/omniroute/engine/`. js-yaml 5.4.2 (`494400bd45ca`, MIT) → `components/js-yaml/`, built into `webui/api/omniroute/vendor/js-yaml/`. Its own 175 tests for these files pass against the build | The routing card (`native: omniroute`): providers in order (OpenAI-compatible, Anthropic, local), each priced from OmniRoute's table or by hand, with a monthly cap; send a message and OmniRoute's gateway picks the provider, falls back when one fails, rests a failing one (its breaker) and explains each decision; blacklist, whitelist, cheapest first and fastest first; spend per provider per month and an overall cap; Caveman compression on its own or before sending. With nothing set up it routes to the server's own model | the worker (`run.mjs`), the card and its storage, spend and caps, the address and key checks (a provider's key is read from a server setting per request and never stored or shown); stand-ins for its error helpers and for omniglyph's image-token count (the providers' published formulas); from `contextManager.ts` only the seven names its compression uses are built, unchanged | its dashboard, combos, analytics, MCP and A2A servers and database (`src/app`, `src/lib`); the parts that sign in to other companies' apps as if they were those apps (client fingerprints, TLS impersonation, a Turnstile solver, web-cookie sessions, a MITM proxy) are not copied and won't be, as the copy-first rules say |
| Strix | usestrix/strix | Apache-2.0 | Files in, **files only**. Strix is an AI penetration tester: it attacks the apps it is pointed at, with tools it runs in a Docker sandbox. The standing rule is never to run it from this Mac, Docker builds stay untested until a cloud environment is running, and only the owner may run it, only against systems the owner runs. So the card can't do anything with nothing else running without running Strix itself | `1152d53579d5` (1.7.1) · the whole repository except `.git` (551 files, 11 MB) → `components/strix/` (2026-11-17) | nothing: the card stays owner-only and says where the files are | none | the owner decides whether and where it runs (a sandboxed VPS job against the owner's own apps, never this Mac) |
| Open Generative AI | Anil-matcha/Open-Generative-AI | MIT | Files in; plain JavaScript, so its own files run on the server unchanged, in Node. Compared with the studio first (`components/open-generative-ai/ASSIMILIS.md`): kept from Open Higgsfield are the picker, its catalog and its strict settings parser; kept from Open Generative AI are its much larger catalog, each model's own inputs and a client that runs here as it is; the gallery, queue and viewer stay the studio's own | `b57f02f7ad77` (2.0.0) · the repository except `.git`, 17 MB of screenshots and three submodules (other repositories) → `components/open-generative-ai/` (2026-11-17). Running: `packages/studio/src/muapi.js` and the 20 files it imports (`models.js`, the payload builders, `utils/generationLifecycle.js`) → `webui/api/open_generative_ai/engine/`, byte for byte | The card is the studio (`native: studio`, shared with Open Higgsfield): 91 image and 121 video models in the picker, each with the settings its own studio shows, and runs through its own MuAPI client into the studio's gallery. **A run needs the owner's MuAPI key** in the server's `MUAPI_API_KEY` setting (MuAPI is a paid service; nothing here signs up). Without one the catalog and settings show, and Make says what is missing | the worker (`run.mjs`), the key handling (read per run, sent only to MuAPI, never stored or shown), the studio's server, gallery and card | image-to-image, image-to-video, video-to-video, lip sync, recast and motion control (need media inputs by role); cinema, workflows, agents; local models (its desktop app); **a real MuAPI run is untested** (only against a stand-in on this machine) |
| astryx | wearecyberrock/astryx (Meta's Astryx) | MIT | Files in, copied selectively (the repository is 679 MB). Astryx is React 19 and StyleX and the World is neither, so its components can't run in a card; what the card runs on is its docs and palettes, read from its files by `webui/scripts/gen_astryx.mjs` | `d542f3925f3d` · the top-level files and `packages/` (core, lab, themes, charts, richtext, vega, native, build: 4,881 files, 70 MB) → `components/astryx/` (2026-11-17). Read into `webui/static/vendor/astryx/`: 342 component, hook and block docs and seven themes' palettes | The design-system card (`native: astryx`): search the 342 docs; each one's guidance (do and don't), props and example; "Copy for an agent" and the card's output give the short form Astryx writes for agents; each theme's colour families in light and dark, a colour copied on a click, a palette copied as CSS variables | the card and the generator | `packages/cli/` (34 MB: its command-line tool, templates and preview app; needs its npm packages, and this Mac installs none); `apps/` (250 MB: docs site, Storybook, sandbox), `docs/`, `internal/`, `scripts/`. Using its components in the World would mean a React build step: Shakir's call |
| parallax | wearecyberrock/parallax (Nick Vasilescu's Parallax) | MIT | Files in; a Next.js app, so only its plain TypeScript runs here: `webui/scripts/gen_parallax.mjs` erases the types of its registry files for the browser, as Parallax itself imports them there | `f1bad631c83b` · the whole repository except `.env.example` and two route files this repo's `.gitignore` keeps out (897 files, 19 MB) → `components/parallax/` (2026-11-17). Running: `src/registry/*.ts` with `treg-catalog.json`, and `src/config/economy.ts` → `webui/static/vendor/parallax/parallax.js`. Its own registry check passes against the build: 39 models, 10,029 combinations of their options, each with an exact price | The price card (`native: parallax`): pick one of its 39 image, video, voice, music and avatar models, set its controls (only the ones that apply show), and see the provider's price before anything is spent, in dollars and in Parallax credits; the request Parallax would send; the card's output carries the price and the request to a wired agent. **Nothing is sent**: a run goes through the Treg gateway with a paid token, which this server doesn't hold | the card and the generator | running a model (needs the owner's Treg token; its `src/server/treg.ts` and worker would come in then); its studios, community feed, credits and wallet; Supercomputer, its agent chat that can run on a Hermes agent over MCP, which fits Assimilis and is the part worth bringing in next (it needs the app running, so Node packages on the VPS: Shakir's call). Prices are as captured on 2026-11-13 and go stale |
| nod | wearecyberrock/nod (n8n's Nod) | Apache-2.0, with a NOTICE; one file is GPL-3.0-or-later | Files in. Nod is an agent with its own computer and browser (a desktop app with Docker and Node packages), so it doesn't run here; its errand skills are Markdown, and those are what the card uses, unchanged | `3aa448e72f64` · the repository except `.env.example`, 43 MB of docs media and its one GPL file, `src/providers/local-speech/phonemizer-worker.ts` (copyleft: not copied; the rest of that folder is Apache-2.0 and is here) → `components/nod/` (1,386 files, 19 MB, 2026-11-17). Used: `src/runtime/skills/` (39 files) → `webui/api/nod/skills/`, byte for byte, with its `LICENSE` and `NOTICE` | The errands card (`native: nod`): choose one of its 25 errand skills (bills and subscriptions, travel, inbox, calendar, finance and more), read Nod's own guide for it, describe the errand, and the server's own model drafts a plan from that guide: what to check first, the steps, each step that needs your yes, and any message as a draft. The card's output carries the plan. **Nothing is acted on** | `webui/api/world_nod.py` (the frame around the guide, the checks) and the card | Nod itself: its agent loop, workspace and browser, approvals, schedules and watches, memory, channels (Telegram, WhatsApp) and app connections. Acting on a plan is Assimilis's own agent's job, with its own approvals |
| PrivateAgent | wearecyberrock/private-agent (its README points at orailnoor/private-agent, which it looks to be forked from) | none | Files in, **files only**, recorded in `NOTICE.md`. It is a Flutter app for Android that works the phone through the accessibility service: it needs Flutter and the Android SDK to build, Android builds stay untested until a cloud environment is running, and Assimilis's rules for a phone (it always shows that the agent has access; pairing on the phone, the audit log and the kill switch stay) have to be met before any of it is wired in | `ce84a4710ffe` · the whole repository except `.git` (160 files, 1.9 MB) → `components/private-agent/` (2026-11-17) | nothing: the card says where the files are | none | the owner settles the licence (no licence file; ask the upstream author); then whether its accessibility service comes into the Assimilis phone app, under the phone rules. The Android build is untested |
| Blender MCP | ahujasid/blender-mcp | MIT | files in (it is an MCP server; it would run as its own process) | not yet | not yet | | |

### World object types

| Object (`type`) | Original | Licence | Its code in Assimilis |
|---|---|---|---|
| `ai` AI Brain, `mcp` MCP tool runner, `tasks` scheduled tasks, `board` Workboard, `skills`, `agents`, `logs` | Hermes Agent and Hermes WebUI (their chat, MCP, cron, kanban, skills, sessions and logs) | MIT | whole: `ElevEden Platform/eden-agent/` and `webui/`; the objects are our front ends on their APIs |
| `note` Note document, `math` formula | KaTeX; streaming-markdown (`smd.min.js`); js-yaml | MIT | whole: `webui/static/vendor/katex/`, `vendor/smd.min.js`, `vendor/js-yaml/` |
| `office` Microsoft (Excel, Word, Access) | openpyxl, python-docx | MIT | used as installed Python packages, not copied |
| `image`, `video`, `audio` (the studio) | Open Higgsfield | none | the catalog, settings parser and labels are its own code; the rest is ours; see the swaps row |
| `comms` Communication | Wha Gwan (ours) with Chatwoot's help desk features; Chatwoot's website SDK for the chat bubble on a business's website | MIT | the bubble is Chatwoot's own SDK, run as it is (`controlplane/webchat_sdk/`); the help desk is written fresh; see the swaps row |
| `main` Main Object (its Agents view) | all-agents-in-one (Bot HQ) | MIT | written fresh from its layout and wording (`NOTICE.md`) |
| `tpu` Token Processing Unit | TokenEconomizer (its pruning and nudges) | Apache-2.0 | written fresh from the paper; the paper's code, if published, could come in |
| `sysmap` System view and the Core | Roamies' description (the Core) | AGPL-3.0 | written fresh from the description; never Roamies' code |
| `api` REST client, `ppu`, `mpu`, `fanout`, `doc`, `eden_graph`, `process_bus`, `vault`, `graph`, `circuit`, `code`/`asci`, `arci`, `table`, `frame`, `subcanvas`, `port_in`, `port_out`, `custom`, `app`, `records`, `people`, `hq`, `setup`, `crew`, `plugin`, `quiz`, `automation`, `report`, `bizhub`, `manager`, `website`, `engine` | none named | ours | our own code. The graph plotter, logic circuit, quiz and code runner each do a job that well-known open projects also do, but no one has named one to copy, so none is counted as missing |

### Components and libraries already in whole

These came in as their own source before this order, each with its licence kept (see `NOTICE.md`):

* Hermes Agent and Hermes WebUI (MIT)
* REA (`rea/`, MIT)
* God's Eye View (MIT)
* Vibe-Trading (MIT)
* the D3 Nose map (ISC)
* Waitress (ZPL 2.1)
* the Obsidian plugins (MIT, one AGPL, one GPL, one custom; kept for the vault only)
* Agent Reach (MIT)
* Dembrandt (MIT)
* KaTeX (MIT)
* Mermaid (MIT)
* the Aaron marketing skills (Apache-2.0)
* the UI toolkit's Motion 14.7.1, Anime.js 4.5.0 and three Kokonut UI components (all MIT,
  `components/ui-toolkit/releases/1.0.0/`, each licence beside it)

**Found while counting:**

* **Missing from `NOTICE.md`:** the UI toolkit's three libraries. Added now.
* **A stale licence file:** `webui/static/workboard-motion-LICENSE.md` is Motion's licence, left behind when
  `workboard-motion.js` was removed. It is kept, because a licence file is never removed here; Shakir can drop it if
  he wants.

**Our own, no original:**

* `components/angel/`
* `components/assimilis-engine/`
* `components/episode-bridge/`
* `components/memory-workspace/`

`components/local-stt/` records its own model provenance.

### The order the remaining imports go in

1. Open Higgsfield (first part in, 2026-11-17)
2. openseo (in, 2026-11-17)
3. Cal.com (the slot code in, 2026-11-17)
4. Chatwoot (the website SDK in, 2026-11-17)
5. Cap (its MIT crates in as files, 2026-11-17; nothing runs without Rust)

These come first, as Darnell's main session set them. After them, in order:

1. the nine plugin cards above
2. the rest of OpenWhispr
3. Open Design and OpenCode as components (both need Shakir, because they change the VPS build)
