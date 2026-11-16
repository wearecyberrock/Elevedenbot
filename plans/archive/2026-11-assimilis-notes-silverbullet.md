# Assimilis Notes on SilverBullet, the note language, school import, live system map
Asked by Shakir 2026-11-03: "1 and 3 ... delete the none usefull code and migrate to silver bullet. we do silver bullet first."

## Goal
One vault of plain Markdown (/root/workspace/assimilis-memory) that:
- the human writes in **Assimilis Notes** (SilverBullet, MIT, rebranded) on phone and laptop, offline too;
- Obsidian can still open through Syncthing when a plugin is wanted;
- Assimilis memory reads, with instructions written right in the text (the note language);
- fills itself from the UWI Mona VLE;
- and a live system map (Angel Network style) replaces the static grid.

## Facts checked 2026-11-03
- SilverBullet: MIT, release 2.12.1 (2026-10-12), Rust server binary + TypeScript/CodeMirror 6 client, Space Lua scripting, plugs, offline PWA, plain .md files, `[[links]]`.
- Rejected bases: Logseq and Trilium (AGPL: client-facing changes would have to be published), Joplin and AFFiNE (custom licences), Obsidian (proprietary; no rebrand, no embedding).
- Math/code/visual libraries (all permissive):
  - MathLive (MIT): type equations easily.
  - Cortex Compute Engine (MIT): simplify, expand, factor and solve on the device.
  - KaTeX (MIT): show formulas.
  - function-plot or Mafs (MIT): graphs.
  - google/mathsteps (Apache-2.0, archived 2023): step-by-step algebra with rule names.
  - Pyodide (MPL-2.0) with SymPy (BSD): Python and maths offline.
  - Mermaid (MIT): diagrams.
  - Not used: JSXGraph, because it is LGPL.
- UWI Mona VLE: vle.mona.uwi.edu is Moodle. Its public config says web services are on, the Moodle mobile service is on, and login type 1 (direct). So the official Moodle app API (token from /login/token.php?service=moodle_mobile_app) can list courses, contents, files, assignments and deadlines.
- No earlier record of the note-language idea exists in the repo or memory. Shakir's description on 2026-11-03 is the spec.

## Phases
### Phase 0: Spike on a copy (Size: S). Highest risk first
Verified when: a copy of the vault opens in SilverBullet 2.12.1 on a test port. School notes render (links, pasted images, PDF links, LaTeX). Dot folders (.obsidian, .smart-env, .copilot) stay hidden. Offline editing works in headless Chrome, and Syncthing edits show up live.
- Pinned binary, checksum recorded; scratch copy only; nothing live touched.
- Verification: screenshots plus a puppeteer script (offline edit, then reconnect, then the file changes on disk).
- Blocked by: none.

### Phase 0 result (2026-11-03): passed
- Binary: silverbullet-server-linux-x86_64.zip 2.12.1, sha256 0ea5c057…dbb1d3, matching GitHub's published digest.
- Copy of the vault (207 files) served with SB_URL_PREFIX=/assimilis/notes. SB_SPACE_IGNORE hides .obsidian, .smart-env, .copilot, copilot/ and Syncthing files: 182 files listed, none hidden ones.
- SilverBullet writes nothing into the space (its index lives in the browser), so Syncthing sees no noise.
- An external edit (like Syncthing) showed up in the open page within seconds.
- Real offline test: with the server process stopped, edit, then reload. The note and the edit stayed. After restart, the edit reached disk.
- Obsidian name-only links and embeds resolve: [[COMP2190]] opens school/…/COMP2190, and ![[Pasted image ….png]] renders. The vault has 316 such links and 21 such embeds.
- Gaps for Phase 1:
  - inline $…$ maths is not drawn (939 in the vault);
  - Obsidian callouts `> [!NOTE]` show raw (19);
  - ![[x.pdf]] embeds still to check;
  - the start page is an empty "index" (set SB_INDEX_PAGE=Assimilis).
- Puppeteer's setOfflineMode does not stop SilverBullet's writes. Offline tests must stop the server instead (the same lesson as the old Notes tests).

### Phase 1: Assimilis Notes live (Size: M)
Verified when: Shakir opens /assimilis/notes on phone and laptop and sees Assimilis Notes with his vault. Signed-out visitors get the owner gate. Airplane-mode edits upload on reconnect. Syncthing and Obsidian edits appear without a clash.
- 1.1 Service assimilis-notes.service: sandboxed like notes-sync, bound to 127.0.0.1, space = vault. Reached through nginx behind the existing owner gate, at the same address the Notes icon uses now.
- 1.2 Branding: name, icon, colours, and the Assimilis dark theme through SilverBullet's own config and styles (Space Lua, STYLE). Fork only if config cannot do it, so upgrades stay easy.
- 1.2b Obsidian compatibility in our layer: draw $…$/$$…$$ with KaTeX (moved here from 2.1, because the notes depend on it), show callouts as boxes, open PDF embeds, start page Assimilis.
- 1.3 Tests: a gate test (no owner means no notes) and a browser test (load, edit, offline, reconnect).
- Blocked by: 0.

### Phase 2: Maths and code (Size: M, sliced)
- 2.1 Easy equations: a `math` block and inline `$…$` with MathLive input and KaTeX display.
- 2.2 Maths lens beside each equation:
  - shows the expression as written, simplified, expanded and factored, plus its roots and its graph, all at once;
  - "show steps" lists each rule applied (mathsteps), with SymPy for anything it can't handle.
- 2.3 Code blocks you can run: Python through Pyodide (offline after the first load) and JS in a sandboxed frame, with output and plots under the block. Mermaid diagrams.
- Verified by: browser tests on known answers, e.g. (x+1)^2 expands to x^2+2x+1 and x^2-1 factors to (x-1)(x+1).
- Blocked by: 1.

### Phase 3: The note language v1 (Size: M)
- One parser shared by notes and chat messages. Directives are highlighted in Assimilis Notes, and Obsidian shows them as plain text.
- v1 verbs:
  - remember(…): becomes a kept fact.
  - private(…): never goes into memory.
  - compact(when, how): the section is summarised in the AI's context after `when`; the original stays in the note.
  - plan(…): the AI plans before answering.
  - reason(…): more thinking for that part.
  - quiz(…): makes practice questions.
  - due(…): goes to the HES calendar.
- Verified by: unit tests for the parser and for each verb's effect on the prompt and memory; a chat test where compact() shrinks the context after time passes.
- Blocked by: 1 (it can run alongside 2).

### Phase 4: UWI VLE import (Size: M). Needs Shakir's approval of the login method
- Read-only Moodle app API: courses, course pages and files, assignments and deadlines, announcements.
- Results go into school/VLE/<course>/ as notes plus files. Deadlines go to the HES calendar.
- Refreshes on a schedule. It never submits, posts or changes anything on the VLE.
- The password is exchanged once for a token. Only the token is stored, encrypted, and never shown.
- Verified by: tests against a fake Moodle server, then one real read with Shakir present.
- Blocked by: 1.

### Phase 5: Remove the old notes code (Size: S)
- Done only after Phase 1 has been live for a week with no rollback, and each item has been proved unused.
- Candidates:
  - notes.html, assimilis-notes.js/.css/-sync.js, and the IndexedDB sync and notes caching in sw.js;
  - the notes save/attach API, if nothing else calls it;
  - assimilis-system-map.js/.css, components/system-map and the seed .assimilis-system-map (removed when Phase 6 replaces them).
- Kept: Syncthing, device pairing, notes_recall (it reads files directly).
- Blocked by: 1, 6.

### Phase 6: Live system map (Size: M)
- Angel Network style inside Assimilis Memory: the Assimilis core in the centre and rings of parts; colours by health; moving lines for work happening now; gauges; a "doing right now" panel; drill-down layers.
- Data comes only from live state: systemd units, health URLs, owner-agent sessions streaming, Syncthing devices, Wha Gwan link, HES ticks, memory recalls. Anything not reported is grey and labelled "not reported".
- Code reused from Shakir's own angel/network.html and network.js.
- Blocked by: none (can follow Phase 1).

## Decision log
| Decision | Chosen | Why |
| --- | --- | --- |
| Notes base | SilverBullet (MIT) | full control and rebrand allowed; offline PWA; plain .md, so Obsidian still works on the same files |
| Obsidian | kept optional via Syncthing | plugins when wanted, no lock-in |
| Map style | Angel Network (option 3) | Shakir chose 1 and 3 |
| Customise vs fork | configure first, fork only if forced | keeps upgrades cheap |
| Deleting old code | after Phase 1 proves itself (expand, then contract) | rollback stays possible |
| Single-space env config | kept (legacy in SB 2.x but supported in the pinned 2.12.1) | settings live in run.sh under git, not in a dashboard |
| SilverBullet /.proxy, /.shell, /.runtime | closed at nginx; shell and runtime also off by env; service has no internet | a note's Space Lua must not reach loopback services with a forged owner header |
| Note language syntax | call style with end() | Shakir's own pattern (gate) |
| Offline maths/code | Pyodide cached once | gate: works in airplane mode |
| VLE | parked | gate: skip for now |
| Maths engines | Algebrite (forms), mathsteps (named rules), Compute Engine (reads LaTeX), function-plot (graphs) | known answers proven in node tests; SymPy stays in Python blocks instead of a lens fallback, so the lens never waits on a 30 MB download |
| Where the lab lives | built by install.sh from lab/package-lock.json into the vault, not committed | 12 MB of generated chunks would bloat git; lockfile integrity + pyodide.sha256 keep it reproducible |
| Offline add-ons | CONFIG.md `sync.documents` (PDFs and slides excluded) | SilverBullet syncs only .md by default; proven by the server-down test |
| Add-ons on devices | `/_assimilis` and `/CONFIG.md` in the vault's .stignore | they only run in Assimilis Notes; keeps 40 MB off phones and out of Obsidian |
| compact() in chat | steers Hermes's summariser (on_pre_compress); the time-based shrink happens in notes recall | Hermes compresses on token count only, and its runtime is not patched; recall is where Assimilis controls the text |
| due() target | HES check-in on the calendar via the owner agent spool | the same path as `assimilis-hes ops`; a deadline is a reminder, not a time block |
| Notes calls applied | timer every 5 min, each call once by key | edits from a phone arrive any time, not only when Shakir chats |
| Live map "working now" | CPU time each unit used since the last poll (≥3% of a core), chats being answered, devices syncing, files changed in the last 2 min | real signals only; anything not checkable is "not reported" |
| Live map placement | its own page (/assimilis/live-map) plus a card in Memory; the old System map card stays | the WebUI's CSP forbids framing; expand-then-contract (Phase 5) |
| Phase 5 timing | brought forward to 2026-11-03 | Shakir asked; logs showed the old page was never used to save, so nothing could be stranded |
| Device pairing | its own page /assimilis/devices, linked from Memory, the live map and a Notes top-bar button | it lived inside the old Notes page |
| Running code | only on Run; JS in an opaque-origin iframe; Python in a worker | notes arrive from other devices and from Assimilis; nothing runs by itself |

## Gate answers 2026-11-03
- The note language uses call style. `verb(...)` on one line covers that line. A verb alone on its own line covers everything under it until the next heading or `end()`.
- VLE: skipped for now. Phase 4 is parked until Shakir asks; the login method is still open.
- Offline: yes. Pyodide and the maths libraries are cached once per device.
- Order after Phase 1: maths/code (2), then the note language (3). VLE (4) is parked.

## Not yet specified
- Name of the note language (working name: Assimilis directives). Not blocking.
- Phase 4 VLE login method, asked again when it is unparked.

## Always / Never
- Always: pinned versions with licence notices; owner gate in front; tests per phase; rollback through deploy_live.
- Never: copy Obsidian code; store the UWI password; write to the VLE; delete old code before its replacement is proven; print keys or tokens.

## Progress
| Phase | Status |
| --- | --- |
| 0 Spike | passed 2026-11-03 |
| 1 Notes live | live 2026-11-03 10:28 UTC (deploy 094e3c3d); live gate checks pass; Phase 5 may start 2026-11-10 |
| 2 Maths/code | built 2026-11-03: 10/10 maths answer tests, 4/4 browser tests (lens, Run, /equation, everything offline) |
| 3 Note language | built 2026-11-03: parser + chat + notes recall + 5-min notes timer + chips; 17 parser, 3 recall, 4 timer, 3 chat unit tests and 1 browser test |
| 4 VLE | parked (gate) |
| 5 Remove old code | done 2026-11-03 at Shakir's request (a week early): old Notes page, offline copy, vault editor, notes API, static System map removed; pairing moved to /assimilis/devices; no saves through the old page in 14 days of nginx logs |
| 6 Live map | built 2026-11-03: /assimilis/live-map from systemd, health URLs, Syncthing, chat streams and file times; 5 unit + 2 browser tests; old static map kept until Phase 5 |
