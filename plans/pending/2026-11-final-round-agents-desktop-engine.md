# Final round: agent objects, the desktop companion, the engine, approvals and stress tests

**Owner request (2026-11-13).**
* OpenCode and Open Design become agent objects in Assimilis.
* Roamies' desktop powers become Assimilis' face mode and floating chat.
* Finish the Assimilis engine:
  * REA;
  * a website copy tool;
  * Assimilation Skill+.
* Make WhatsApp approvals ask only when needed.
* Push to main, then stress-test real scenarios.
* If Assimilis is more than a basic agent OS, retire the old main web UI and bring login and account pages into
  the design language.

Sources (read access, licences checked):

| Repo | Licence | What it is |
|---|---|---|
| wearecyberrock/Roamies | MIT (wearecyberrock) | Tauri 2 desktop companion. It has:<br>• a click-through overlay, an ask bar, a chat panel and a 3D/ink character;<br>• voice in and out;<br>• "hands" helpers that click and type in other apps, behind `sidecar/safety.mjs`;<br>• macOS, Windows and Linux builds. |
| wearecyberrock/opencode | MIT (opencode) | A terminal and desktop coding agent: TUI, server and SDK. |
| wearecyberrock/open-design | Apache-2.0 | The design workspace behind Assimilis Design. It has:<br>• web, desktop and daemon apps;<br>• design systems and templates;<br>• a Figma plugin;<br>• `clipper`, a browser extension that captures a site's brand and structure. |

## Order of work

1. **WhatsApp approvals: ask only when it matters.** (Started first: small, clear, daily pain.)
   * Today any message containing "create", "write", "send", "make", "change", "fix", "update", "run"… becomes a
     saved Request needing "approve". Everything else gets an advice-only turn that may not act.
   * New policy for the owner's own verified chat:
     * **Work** needs no approval: documents, images, research, memory, drafting, plans. It runs at once with
       Hermes' `safe` toolsets (web, vision, image generation, memory, skills, todo, session search, speech).
       It has no terminal, no file writes and no code execution.
     * **Commands** still need one approval: shell, code, server, deploy, install, delete, payments, messaging
       other people. One "approve" runs the whole task end to end, with no prompt per step.
     * **Standing approval:** after an approve, further command requests in the same trusted chat run without
       asking for 30 minutes. "stop" (or "no") ends the window at once.
   * Everything that protects the line stays: fresh and unforwarded messages, the verified number, the creator only.
2. **OpenCode and Open Design as agent objects.**
   * **Assimilis Design** (the `opendesign` app) gets the Open Design daemon as its engine: design systems,
     templates, the craft and charts packs, and exports.
   * **Assimilis Code** (new) wraps the OpenCode server and SDK as an Object World agent. A coding session on the
     canvas shows files, diffs and runs, under the same approval rules as WhatsApp commands.
   * Both run as services on the VPS: they are installed and tracked as components, and their versions are pinned.
3. **Desktop companion (from Roamies).**
   * Fork Roamies into `components/assimilis-desktop`.
   * Point its sidecar at Assimilis (the owner's Hermes/Prime) instead of its own model login.
   * Keep the overlay, ask bar, panel, voice and character, and add:
     * **Face mode:** the character floats on the desktop and shows live info (Quantgent P&L, Wha Gwan messages,
       HES).
     * **Floating chat:** an always-on-top chat box anywhere.
     * **Hands** (clicking and typing in other apps): only with an approval, the same as commands.
   * Builds come from GitHub Actions (signed macOS, Windows installer, Linux beta). They cannot be produced or
     tried inside this cloud session, so the first install is on the owner's computer.
4. **Assimilis engine.**
   * The REA plus Consumer intake engine is already staged (`/opt/assimilis-engine`).
   * Add the **website copy tool**: URL in, then:
     * the brand (colours, type, spacing) via dembrandt plus Open Design's `brand-capture`;
     * the page structure;
     * a rebuilt, owned copy in Assimilis Design, never a verbatim clone of someone else's site.
   * Add **Assimilation Skill+**: one skill that takes any repo or app and runs the digestion pipeline
     (triage → deconstruct → adapter → quarantine → shadow → fused). It keeps licence pinning and evidence.
5. **Push to main, then stress tests.**
   * Scenarios, each with pass criteria and recorded evidence:
     * image generation;
     * marketing campaigns;
     * a sales conversation that sounds human and stays honest;
     * follow-up and sales bots;
     * POS;
     * charts;
     * maths;
     * document and presentation creation;
     * WhatsApp memory (recall across days);
     * hooking in a client (onboarding to a bot);
     * "understand everything" (mixed files, images and links).
   * A scenario runner drives the owner agent on the VPS and writes a scorecard.
6. **Retire the old main web UI** only after the stress tests pass.
   * Login and account pages move to the Assimilis design language.
   * The old UI stays as a rollback until the owner confirms.

## Not changed by this plan
* Client bots keep their own approval rules.
* Only the owner's private, verified WhatsApp line gets the new policy.
* Real-money trading keeps its own gates (`organelle/quantgent`).

## Status (2026-11-13)

1. **WhatsApp approvals: done** (commit 1d75f0b3, on main).
   * Work runs without approval and with no terminal.
   * Commands ask once, then a 30-minute standing window; "stop" ends it.
   * Live after the accounts/link service restarts on the VPS.
2. **Agent objects: in progress.**
   * **Assimilis Code (OpenCode 2.3.0)** is an Object World app, set up with
     `webui/deployment/assimilis-code/`: socket-activated, owner gate, at `code.elevedenbot.tech`.
     * Edits and shell commands ask first.
     * Owner steps on the server: DNS, the certificate, `install.sh`, then connecting a model in OpenCode.
   * **Assimilis Design** is already live at `/design` on the pinned upstream OpenDesign 0.25.1.
     * The owner's fork is 0.27.2 and still has the ACP `resource_link` bug that `patch-acp-resources.py` fixes.
     * Upgrading needs a 0.27.2 build on the server, so the patch's two SHA-256 pins can be re-recorded after review.
       Do not loosen the hash check.
3. **Desktop companion, 4. engine tools, 5. stress tests, 6. web UI retirement:** next, in that order.
   * The stress tests need the live VPS: real models, WhatsApp and the owner's accounts.

## Handoff: next agent's work (owner asked to continue on the server)

### A. Assimilis Desktop (the Assimilis version of Roamies)
* **Source:** github.com/wearecyberrock/Roamies (MIT, the owner's).
* **Fork into `components/assimilis-desktop/`**, keeping every Roamies function:
  * the click-through overlay, ask bar, chat panel and character (ink/3D);
  * voice in and out;
  * screenshots;
  * hands (click and type in other apps);
  * onboarding;
  * updates;
  * macOS, Windows and Linux builds.
* **Rebrand** to Assimilis (name, icons, colours from the Assimilis design language). Keep the MIT notice.
* **Point the sidecar's agent at Assimilis** (the owner's Hermes or Prime agent over the authenticated Assimilis API)
  instead of Roamies' own model login. Keep `sidecar/safety.mjs` and its tests, and the `HANDS_OFF` lists.
* **Face mode:** the character floats on the desktop and shows live info: Quantgent P&L and position, new Wha Gwan
  messages, HES. It reads them from `/api/assimilis/quantgent/status` and the Wha Gwan and HES APIs.
* **Floating chat:** an always-on-top chat box, usable anywhere.
* **Hands:** clicking and typing in other apps needs the same approval as WhatsApp commands. Approve once, then a
  30-minute standing window; "stop" ends it.
* **CI:** GitHub Actions builds the signed macOS DMG, the Windows installer and the Linux AppImage. Run the sidecar
  tests and keep `cargo test` green. The app cannot be tried on the VPS; the owner installs it on their computer.

### B. Website copy tool (Assimilis engine)
* **Input:** a URL. It runs only after a safety check: http(s) only, no private or internal hosts.
* **Capture:**
  * **Brand:** colours, type and spacing, using `components/dembrandt` plus the logic of open-design
    `clipper/brand-capture.js` (Apache-2.0, keep the notice).
  * **Page structure:** sections, components and copy outline, with a full-page screenshot through Playwright.
* **Output:** an owned rebuild in Assimilis Design (a design system plus a template). It is never a verbatim clone of
  someone else's site or assets: text and images are replaced or marked as placeholders.
* **Where it is exposed:**
  * an Object World tool;
  * a Hermes skill;
  * a WhatsApp work-mode capability ("copy the style of <url>").

### C. Assimilation Skill+
* One skill that takes any repo, app or URL and runs the digestion pipeline: queued → triage → deconstruct → adapter
  → quarantine → shadow → fused.
* It works through the REA engine at `/opt/assimilis-engine`.
* Every run:
  * pins the source and licence;
  * blocks unknown licences;
  * writes evidence;
  * updates `ASSIMILATION_QUEUE.md`.

### D. Then the stress tests (see "Order of work" step 5), then the web UI retirement (step 6), after the owner confirms.

### Rules for the next agent
* Read the root `AGENTS.md` and `webui/AGENTS.md` first.
* Commit to a branch, run the tests, and push to `main` only when they are green. Never force-push.
* Never print or commit secrets.
* Ask the owner on WhatsApp only for commands that change the live server.

## Status update: the engine (2026-11-13)

`components/assimilis-engine` is built (see its `PLAN.md`): `engine.mjs assimilate <anything>`.
* **Code:**
  * classify, pin, licence verdict and security scan, reusing the Consumer;
  * deconstruct into sockets;
  * adapter, quarantine, shadow and fusion plans;
  * evidence in `digestion/reports`.
* **Websites:** the copy tool (brand, structure, an owned rebuild with placeholder copy; private addresses refused).
* **Apps:** handed to REA.
* **Assimilation Skill+:** `skill/assimilation-plus/SKILL.md`.
* **Tests:** 6, in CI.
* **First real run:** Roamies (MIT, ok). It plans as a desktop component with its own CI builds. Its scan risk is
  high because its safety layer and tests name dangerous patterns on purpose, so read the findings before the
  quarantine run.

**Server step:** link `components/assimilis-engine/skill/assimilation-plus` into the owner's Hermes skills.

## Owner decisions on Assimilis World vs the old web UI (2026-11-13)

**Answers:**
* **Retire:** the old web UI goes only after the World passes a written checklist, and stays as rollback.
* **System views:** compare both, then keep one fully working view.
* **Appearance:** full settings with multiple appearances and themes, the owner's charcoal screenshot style, a quick
  theme switcher and an object search bar.
* **Chat:** a special World chat that shows what makes this agent different. Reuse the web UI's renderers where that
  integrates best.

**Done in this round:**
* object search in Add object;
* an Appearance button in the World top bar (Dark/Light/System and 8 themes in one click);
* the new **Charcoal** theme (dark and light).

**Next, in order:**
1. **World chat ("special chat"):** reuse the main web UI's message renderer for:
   * thinking blocks;
   * clarify questions with buttons;
   * approvals;
   * Mermaid diagrams;
   * code;
   * tool cards.

   Add rich outputs: images, video, audio players, charts and files as inline cards, each with "drop on canvas" to
   become an object. Agent-specific parts:
   * which memories it used;
   * which objects it read or changed (click to jump);
   * a live tool timeline;
   * the WhatsApp approval state.

   Make the floating chat the World's main chat, using the main web UI's session API (one session list for both).
2. **System views:** compare the web UI's system view with the World's Assimilis Memory (sysmap). Keep the better
   one as the only one, merge in what the other has, and link the old entry to it.
3. **Settings:** one settings panel in the World, equal to the web UI's:
   * models and providers;
   * appearance (every skin, font size, density);
   * memory;
   * connections;
   * account.

   Register Charcoal in the main web UI skin list too.
4. **Retirement checklist** (each item proven with a test or screenshot):
   * chat parity (stream, stop, steer, thinking, clarify, approvals, attachments, diagrams, rich media);
   * sessions (list, search, rename, delete, auto-name);
   * settings parity;
   * tools and skills;
   * files;
   * login and account pages in the design language;
   * mobile layout.

## Owner rule: one backend, one front end (2026-11-13)

* **No embedding of the old web UI.** No iframe and no `?embed=` mode. That would keep the old screens alive forever.
* **One backend:** the Assimilis server (`webui/api`, `webui/server.py`) is the single backend. The World already uses
  it (chat start/stream/cancel, sessions, models, memory, approvals). It stays.
* **The World chat gets its own renderers,** ported from the old front end into `assimilis-notes.js`, reading the
  same stream events:
  * thinking/reasoning blocks;
  * clarify questions with answer buttons;
  * approval cards (once, session, deny);
  * Mermaid diagrams;
  * code blocks;
  * tool step timeline;
  * inline images, video, audio and files.

  Each output gets "drop on canvas" to become an object.
* **When the World passes the retirement checklist above,** delete the old front-end files: `index.html` and the old
  chat, sessions, panels, settings and boot scripts. Their tests move to World equivalents. Point `/assimilis/` at the
  World. Keep the deleted files only in git history as the rollback.

## Status update: World chat port, part 1 (2026-11-13)

The World chat now has its own renderers in `assimilis-notes.js` ("7Z. World chat renderers"). They read the same
`/api/chat/stream` events as the old front end. Nothing is embedded.
* **Markdown:**
  * headings, lists and task lists, quotes, links (http(s)/mailto only) and tables;
  * KaTeX maths;
  * fenced code with Copy, diff colouring, `csv` as a table;
  * a code block still being streamed shows as code.
* **Mermaid** uses the same pinned CDN build and SRI hash as the old UI, with `securityLevel: 'strict'`.
  * The SVG is cached by source, so streaming does not redraw it on every token.
* **Media:**
  * `MEDIA:` tokens and markdown images go through `/api/media` with the session id, so the server allow-list
    decides;
  * images, audio and video play inline;
  * other files get Download;
  * remote images are never fetched on render (CSP and anti-beacon), only "Open image".
* **On canvas:** every output becomes an object:
  * image → Image;
  * audio or video → Audio or Video, which now play a real file;
  * code → ASCI (language mapped);
  * table or csv → Table;
  * diagram → Note with the SVG;
  * file → Note with a link.
* **Agent parts of a reply:**
  * a live tool timeline: friendly names, the argument, duration, failures, and the result snippet on click;
  * memories used (World recall plus the server's `memory` event);
  * objects read (wired context) and changed (mutation targets and new objects), each a chip that jumps to it;
  * the owner's decisions (what was allowed, what was answered).
* **Questions and approvals:**
  * clarify questions (`clarify` event) show numbered buttons and an "other" answer, posted to
    `/api/clarify/respond`;
  * typing in the prompt bar answers a pending question;
  * approval cards show the reason and how many more are waiting: Allow once, Allow for this chat, Deny.
* **Tests:** `webui/tests/test_object_world_chat_renderers.py` runs the renderer in node with real inputs (XSS,
  tables, code, media, remote images, streaming).
* **Browser check:** with Playwright, Mermaid drew, KaTeX rendered and a table dropped onto the canvas, with no
  page errors, at desktop and phone widths.

**Done in part 2 (2026-11-13):** tool steps now sit between the text they came between, and diagrams redraw in the
new colours on a light/dark switch.

**Next:**
1. **The WhatsApp approval and auto-mode state in the World chat.** It needs a small authenticated read endpoint
   from the link service.
2. **Then:** system views, settings, and the retirement checklist (see above).

## Owner WhatsApp fixes, auto mode and bot identities (2026-11-13)

The owner reported repetition, wrong times and HES misbehaving on the two numbers: the bot line (…8090451) and the
owner's own number. The live chat history is on the VPS and could not be read from the cloud session. These fixes
come from the code paths, and must be checked against the real chats after deploy.
* **Wrong time:**
  * no agent prompt carried the current time, so the model guessed;
  * HES asks the agent for exact "at" and "date" values but never told it the date.
  * **Fix:**
    * every owner turn now starts with "It is now <weekday date, time> (America/Jamaica)", taken from the HES
      timezone, else Jamaica;
    * HES context starts with the local time;
    * customer bots get the date too;
    * the standing-window end and "which agent?" replies use local time, not server time or UTC.
* **Repetition:**
  * owner prompts now say to answer only the new message;
  * history drops our markers, [HES] alerts and errors, and collapses repeats;
  * the same reply (40 characters or more) to the same chat within 10 minutes is not sent twice.
* **Auto mode** (owner line, creator only, fresh unforwarded message from the verified chat):
  * **"auto mode" / "auto mode on":** the agent acts with full tools and no approval prompts, like the web chat. It
    runs in the background so the chat stays free.
  * **"auto mode off":** back to work mode, where commands ask first.
  * **"auto mode?":** shows the state.
  * The setting is kept in `owner-auto-mode.json` in the hub folder, so it survives restarts.
* **Bot identities** (`organelle/channels/wahgwan/engine/identities.py`):
  * Each line's bot picks one: normal assistant, marketer, sales, customer service, receptionist, natural
    (human-sounding) or a custom soul.
  * Each can have an optional persona name and the owner's own words, set in Wha Gwan bot settings → Identity.
  * Every identity is honest when sincerely asked whether it is a person or an AI, and never invents prices or uses
    fake urgency.
* **To check after deploy:**
  * whether the retired legacy bot (`controlplane/retire_legacy_bot.sh`) is really stopped on the server, since two
    engines on one line would also double replies;
  * the real chat history, for any repeat these fixes do not explain.

## Web UI retirement, step one: the World is home (2026-11-13)

The owner asked to "do the web UI". Done in this step:
* **Home page:** `/assimilis/` now opens Assimilis World on the Assimilis deployment, recognised by the owner gate
  (`HERMES_WEBUI_TRUSTED_AUTH_HEADER=X-Assimilis-Owner`). Other installs and the test suite keep the classic home.
* **Rollback:** the classic chat stays at `/assimilis/classic`.
  * Its own links still work: `/sessions`, `/session/<id>`, `/?session=...`.
  * Setting `ASSIMILIS_HOME=classic` on the web UI service puts the classic chat back at `/` without a redeploy;
    `ASSIMILIS_HOME=world` forces the World.
  * The World's logo opens the classic chat.
* **Settings:** one panel in the World, from the top-bar Settings button:
  * appearance: mode, 8 themes, text size;
  * default model, from the same `/api/default-model` the classic chat uses;
  * memory: opens Assimilis Memory;
  * connections: Wha Gwan, HES, Notes;
  * account: the account page and sign out.
  * Providers, keys, voice and password are linked to `/classic?panel=settings`, which opens the classic Settings
    directly.
* **Login and account pages** now use the Assimilis design language:
  * the World's colours, the logo and the mascot;
  * light, dark and Charcoal, following the person's saved choice;
  * every form, ID and script unchanged.
* **Live browser tests** that open the classic shell on port 8790 now open `/classic`.

**Retirement checklist (old files are deleted only after every item is proven and the owner confirms):**
1. **Chat parity:**
   * stream, stop, steer, thinking, clarify, approvals, diagrams and rich media are done;
   * attachments work through the prompt bar;
   * still to prove on the live server with real models.
2. **Sessions:** list and past chats are in the World. Search, rename and delete inside the World are still to do;
   the classic chat has them.
3. **Settings parity:** everyday settings are done. Providers, keys, voice and password are still in classic.
4. **Tools and skills / files:** reachable as World objects; to prove in the stress tests.
5. **Login and account pages in the design language:** done.
6. **Mobile layout:** World, settings, login and account were checked at phone width.
7. **System view:** one view to keep (classic system view vs Assimilis Memory sysmap) is still to decide.

### Owner decisions and step two (2026-11-14)

* **One system view: Assimilis Memory (the World's sysmap)**, the owner's choice.
  * It now also shows the live map's mood, devices synced, chats now and the recent-changes feed.
  * `/live-map` redirects to `static/notes.html?open=memory`, which opens it full-screen.
  * The classic Memory hub's "Open live map" goes there too.
  * The live-map page file stays only as git history after retirement; `/devices` keeps its page.
* **Sessions in the World:**
  * search over titles and message content, rename, archive/unarchive and delete;
  * this uses the classic chat's own APIs, so there is one list;
  * deleting a chat also removes its conversation from the canvas.
* **Settings in the World:**
  * providers and keys: write-only, and keys set on the server cannot be edited here;
  * voice: replies read aloud, with speed, through the browser's speech;
  * a prompt-bar microphone using `/api/transcribe`, else browser dictation;
  * password: changeable on installs that use one; Assimilis account sign-in points to the account page.
* **Retirement:** the owner approved deleting the old front-end files automatically once every checklist item is
  proven. Their git history is the rollback. What remains:
  1. chat parity and tools/files proven on the live server with real models (the stress tests);
  2. the remaining classic-only settings (bot name, max tokens, workspace defaults, notifications and similar
     toggles) moved in or dropped.

  When both are done, delete:
  * `static/index.html`;
  * the classic chat, sessions, panels, settings and boot scripts;
  * `static/live-map.html`.

  Then move their tests to World equivalents and remove the `/classic` route.

### Step three: settings complete, one settings button, animations that rest (2026-11-14)

* **One Settings button:** the top bar had two identical slider icons (Settings and the old World menu).
  * The World menu's items are now the "This canvas" section: fresh start, run history, mascot, exports and clear.
  * `openWorldMenu` opens Settings.
* **Remaining classic settings** (retirement item 2) are done:
  * **Agent:** name, longest reply, working folder, "send with" key and show thinking. The World follows the send
    key and the thinking setting.
  * **Notifications:** an alert when a reply finishes in a background tab, and a short sound.
  * **Privacy and updates:** hide secrets in tool output, check for updates.
  * **Account password:** changed in the World through `/assimilis-api/v1/password/change`.
  * The other classic toggles only shaped classic screens and are dropped with them: sidebar density, composer
    chips, transcript virtualisation, kanban and dashboard panels, UI language.
* **Greeting:** the welcome greets the person by their account name ("Good morning, Shakir"), not "Assimilis".
* **The owner's icon and mascot animation** (commit 20a81634):
  * The welcome logo and prompt-bar mascot now stop scheduling frames when hidden or under reduced motion, and wake
    when shown. Before: 120 frames a second always; now 0 when there is nothing to draw.
  * One cached reduced-motion query instead of one per frame.
* **Brand reference** saved as `webui/static/brand/assimilis-brand-reference.jpg`, with the rule in the root
  `AGENTS.md` section 6.

**Retirement checklist now:** only the stress tests on the live server remain (the owner said not yet). When they
pass, the old front end is deleted automatically, as approved.

### Brand animation and Assimilis Code fixes (2026-11-14)

* **Logo:** seven arms, as in the brand reference (the owner's original count).
  * Each arm morphs between the reference's round, curling tentacle and the owner's spike. The change ripples
    around the ring on a 9-second breath; arms go spiky while thinking and bristle on hover.
  * The body sways instead of spinning; the eye and its pixel dispersion are kept.
  * The static fallback and thinking icons are generated from the same model by
    `webui/scripts/gen_brand_logo_svg.mjs`.
* **Mascot:** the head tentacle, feelers and sprouts are now pixel art (`buildPixelRibbonPath`). The head hooks over
  the top like the reference, with the same motion.
* **Assimilis Code** had three faults:
  * `opencode-ai@2.3.0` does not exist on npm;
  * `opencode serve` is headless, with no interface;
  * the `__Host-` login cookies never reach `code.elevedenbot.tech`.

  The owner's commit d9c05217 fixed the version and added a one-time sign-in hand-off for `code.`. On top of it:
  * the service runs `opencode web` (the bundled app; browser opening is a no-op);
  * the main site now routes `/assimilis-code-handoff` (it was a 404, so the hand-off could not start);
  * `install.sh` finds the binary through `npm prefix -g`, checks the version, and restarts a running service.

  **Owner steps:** DNS and certbot for `code.`, `install.sh`, add `nginx-code.conf`, reload nginx.

> **Superseded (same day):** the owner asked why Assimilis Code needs DNS at all. It no longer does: see below.

### Milestone v1.1.0-world (2026-11-14)

* **Assimilis Code without DNS:** the World object draws its own panel and talks to OpenCode's API through the
  Assimilis server (`webui/api/opencode_proxy.py`: `POST /api/opencode/call`, `GET /api/opencode/events`, an
  allow-list). The `code.` subdomain, its nginx file and the sign-in hand-off are removed. `opencode serve` runs on
  loopback only. **Owner step:** `sudo bash /opt/assimilis/webui/deployment/assimilis-code/install.sh`, then open
  Assimilis Code in the World and connect a model.
* **Brand:** the lights at the tentacle tips are gone; the mascot's eating is a Kirby inhale (long-range suction
  streaks, a spiral pull, squash and stretch, a puffed-up swallow).
* **Fixes after the World became home:** `?tool=` pages open in the classic shell again, and the World carries its
  own CSRF token (posts were refused with 403).
* **Stress tests:** `webui/scripts/stress/assimilis_stress.py`, 11 scenarios from this plan, scored on the reply and
  the tools used, with a scorecard and transcripts in `stress-results/<run>/`. CI runs the dry run.
* **Auto-delete of the classic web UI:** `webui/scripts/retire_classic_ui.py` (also `--retire-on-pass` on the
  stress runner). It refuses unless the scorecard is real and all-passing, and nothing in the World still needs the
  classic shell. It works out the files to delete from `index.html` and keeps anything another page loads.

**Run on the server (owner):**

    python3 webui/scripts/stress/assimilis_stress.py --base http://127.0.0.1:8790 --owner <creator id> --retire-on-pass

**Blocking the deletion today** (reported by the retire script):
* the World opens four tool pages that live in the classic shell: `?tool=agent-reach`, `?tool=carmic`,
  `?tool=quantgent-hud`, `?tool=system-map`;
* it links to `../classic` (the rollback) and to the classic settings (`panel=settings`).

**Next:** move those four tool pages into World objects, drop the two links, then run the stress tests; on a pass
the classic UI deletes itself, and `/classic` then points at the World.

### Eye indicators (2026-11-14, after agy's review branch)

The owner kept the current logo and mascot over agy's review branch, and asked for small indicators from the eye:
* **Thinking:** the eye with eight crisp pixels that drift out and are pulled back (readable at 16-22 px). Shown
  in the reasoning summary and on the running tool step.
* **Loading:** pixels fly in and assemble into the eye, hold, scatter, repeat. Shown at start-up (`#awBoot`), in
  objects while they load, on busy buttons and on the flow-running bar. In chat it runs alongside thinking from the
  moment you send until the first words arrive (no switch).
* **Assimilating:** on `assimilate(...)` turns the chat says "Assimilating…" with pixels spiralling into the eye,
  and the mascot keeps inhaling (Kirby) instead of the thinking pose.
* `webui/static/brand-review.html` (agy's review page) is removed; agy's draft PR is closed.

### Sign-in, password reset by email, help AI, privacy (2026-11-14)

Owner decisions: sign-in centred on a flat background with the welcome's animated logo on top (no mascot, no
card), the same words; "Forgot password?" by emailed code (Gmail first, AgentMail if Gmail is unavailable); the
help button a real AI for sign-in questions only; footer "Assimilis by Agentsar"; a full privacy, terms and
licences page accepted at sign-up; low-detail indicators (one centre pixel, seven particles) in buttons, chat and
object loading.

* **Indicators:** `brand/assimilis-eye-lite-{thinking,loading,assimilating}.svg`; the World uses them everywhere,
  the full eye stays on the boot screen.
* **Sign-in page** (`webui/deployment/login.*`): one centred column, the animated logo from the new public path
  `/assimilis-brand/` (signed-out visitors cannot load `/assimilis/static/`), Forgot password (username or email
  → 6-digit code → new password), email and privacy acceptance at sign-up.
* **Accounts service** (`controlplane/email_reset.py`, routes in `api.py`, allow-list in `deployment_app.py`):
  * `POST /v1/password/forgot {login}`: the same answer whether or not an account matches; emails a code in the
    background. 15 minutes, 5 tries, newest code only, 1 a minute and 5 an hour per account, hashed at rest.
  * `POST /v1/password/reset {login, code, password}`: signs every session out.
  * `GET/POST /v1/email`: own account; changing it needs the current password.
  * `/v1/register` now requires `accept_privacy: true` (recorded with version 2026-11-14) and takes `email`.
  * The creator is never reset by email.
  * Sending: `LinkService.send_system_email` (the creator's Google Bridge Gmail, else the creator's AgentMail
    inbox), carried out by AssimilisParallel because the accounts service cannot open connections.
* **Help AI:** `webui/api/public_help.py` at `POST /api/public/help-chat`, public through nginx at
  `/assimilis-help-chat` (no owner header, no cookies, `limit_req`). No tools; the auxiliary model (else the main
  model with no toolsets); 8 messages per visitor per 10 minutes, 240 an hour; secrets refused before the model.
  `help.js` falls back to the local guide when it is unavailable.
* **Privacy, terms and licences:** `webui/deployment/privacy.html` (version 2026-11-14); KaTeX added to NOTICE.md.
* **Fixed:** `/assimilis-brand.css` (client workspace styles) pointed at `static/assimilis.css`, deleted by the
  classic retirement; it is now `webui/deployment/assimilis-brand.css`.

**Owner steps on the server:**
1. Install the updated nginx site (`webui/deployment/nginx-site.conf`, or `assimilis-nginx-site.conf` if that is the
   one in use), then `nginx -t` and reload. It adds `/assimilis-brand/`, `/assimilis-help-chat` and the reset rate limit.
2. Restart the accounts service and the web UI so the new routes load.
3. Make sure the creator's Google Bridge (Gmail) or an AgentMail inbox is connected, or reset codes cannot be sent
   (the server logs "No system email route").
