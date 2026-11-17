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
| Open Higgsfield | none | Files in, recorded in `NOTICE.md` | nothing yet (the studio is ours, written from its features) | the whole studio | its model catalog (`src/generation/catalog/*.ts`) as the studio's data |
| openseo | MIT | Files in; TypeScript, so ported or run as a Node helper | nothing yet | the SEO checks and AI answers | its audit and rank-tracking code; its data provider needs a paid DataForSEO key |
| Cal.com (= cal.diy) | MIT, except non-MIT folders | Files in from the MIT folders; TypeScript, so ported or a Node helper | nothing yet (the booking pages are ours) | the booking pages | its slot and availability logic and its booker |
| Chatwoot | MIT, except `enterprise/` (stays out) | Files in from the MIT parts; Ruby, so the data and the widget's JavaScript | nothing yet (the help desk is ours) | the help desk | the website chat widget and the canned data |
| VoiceStudio | AGPL-3.0 | A plugin object with its own licence, folder and process | nothing (clean rewrite so far) | the voice studio | the source as an isolated plugin; cloning and local engines need models this Mac can't install |
| AppFlowy | AGPL-3.0 | A plugin object, or the clean rewrite where a plugin can't give the same result (it is a Flutter and Rust app) | nothing (clean rewrite) | the workspace | decide plugin or rewrite per feature |
| OpenProject | GPL-3.0 | A plugin object (its own server) | nothing (clean rewrite) | the projects card | the source as an isolated plugin (needs Docker or Ruby; untested here) |
| Cap | AGPL-3.0, except the MIT `scap-*` and `cap-camera*` crates | MIT crates in directly; the AGPL rest as a plugin | nothing yet (the recorder is ours) | the recorder | the MIT crates (need a Rust toolchain: untested on this Mac) |
| Roamies (fork `wearecyberrock/Roamies`) | AGPL-3.0 | An isolated plugin or a clean rewrite, never copied into the base | nothing (the desktop is a clean rewrite; the Core's abilities are our own code, written from the UI reference's description, not from Roamies' source) | Assimilis Desktop; in the World, the Core's promises (`webui/api/world_promises.py`), reminders and pointing (`webui/static/assimilis-core.js`, 2026-11-17) | the abilities still missing from the desktop count (`docs/SWAPS-TABLE.md`, rows 4, 8, 12, 14, 15, 18, 19, 23) |

## Other tools already in as their own source

These were brought in whole before this order, each with its licence (see `NOTICE.md`): Hermes Agent and Hermes WebUI
(MIT), REA (`rea/`, MIT), God's Eye View (MIT), Vibe-Trading (MIT), the D3 Nose map (ISC), Waitress (ZPL 2.1), the
Obsidian plugins (MIT, one AGPL, one GPL, one custom), Agent Reach (MIT), Dembrandt (MIT), KaTeX (MIT), Mermaid (MIT)
and the Aaron marketing skills (Apache-2.0). The full inventory of every tool and object against its original is the
next pass of this ledger.
