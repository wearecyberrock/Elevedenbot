# Assimilis Notes & Agent OS Engineering Rules (Antigravity Persistent Memory)

These rules are permanently stored in agent memory and apply to all development on Assimilis Notes, Assimilis WebUI, and Agent OS workspaces.

---

## 1. UI Architecture & Invariants

* **OneNote Hierarchy & Deterministic IDs**:
  - Always preserve the 4-tier hierarchy: `Library (Vault)` > `Book (Notebook)` > `Section` > `Pages`.
  - Every entity (Library, Notebook, Section, Page, Block, Spatial Note, Connector Arrow) MUST possess a unique, persistent ID prefix (`lib-`, `book-`, `sec-`, `page-`, `blk-`, `node-`, `conn-`).
  - IDs are used for agent recall, bidirectional cross-linking (`@ref`), and Obsidian graph linking. Never discard IDs during state serializations or mutations.

* **Dual-Engine Workspace & Per-Page Setup**:
  - **Page Mode**: Google Docs / Microsoft Word-style structured typography. Formatting ribbon controls text style (H1–H4), font family, font size, inline formats (bold, italic, underline), alignments, checklists, and bulleted/numbered lists. Content is editable with click-anywhere capability.
  - **Per-Page Draughting & Paper Studio**: Each page (`state.pagesData[pageId]`) stores its own independent `pageSetup` (`size`, `orientation`, `margins`, `surface`, `zoom`) ranging from **US Letter** ($8.5\text{"}\times 11\text{"}$) through **A4/Legal/Tabloid/A3/A2/A1** up to **Cartridge Paper** ($22\text{"}\times 30\text{"}$ / $2112\times 2880\text{px}$) and **Arch D Poster** ($24\text{"}\times 36\text{"}$), with surface presets (`plain`, `ruled`, `grid`, `dots`, `blueprint`, `cartridge-ivory`).
  - **Infinite Canvas Mode**: Free-plane panning and zooming ($0.2\times - 3.0\times$), spatial note cards, decision diamonds, input/output registers, and logic gates with truth tables and connector routing.

* **Prompt Language (`prompt(...)`)**:
  - The in-note command language uses functional syntax `prompt(action, args)` (e.g. `prompt(graph)`, `prompt(math)`, `prompt(plot3d)`, `prompt(code)`, `prompt(table)`, `prompt(gate, "AND")`, `prompt(decision)`, `prompt(eval)`).
  - Do not revert back to `/` slash commands for note blocks; maintain `prompt(...)` as the canonical execution protocol.
  - `window.AssimilisPrompt` MUST remain inside the `AssimilisNotes` IIFE closure so it has direct lexical access to `state`.

---

## 2. Critical UI, Mobile & CSS Layout Rules (Learned from Incidents)

* **Stacking Context & Fixed-Viewport Dropdown Visibility**:
  - `.docs-header-bar` MUST have `position: relative; z-index: 1000; overflow: visible;`.
  - Because `.docs-menu-row` and `.docs-action-ribbon` scroll horizontally on mobile (`@media (max-width: 768px)`), open dropdown menus (`.menu-item.open > .menu-dropdown` and `.ribbon-dropdown-menu.open`) MUST use `position: fixed !important; z-index: 99999 !important; display: flex !important;` positioned dynamically via `getBoundingClientRect()` (`positionFixedDropdown()`).
  - On mobile/touch viewports, nested submenus (`.menu-sub-dropdown`) expand inline as touch-friendly accordions (`toggleSubMenu(event, el)`).

* **Compact Action Ribbon & Mobile Ergonomics**:
  - Insert tools must never be rendered as a sprawling row of 8+ wide buttons.
  - Keep `+ Insert Block ▾` and `📐 Page Setup` at the front (leftmost position) of `.docs-action-ribbon` so they are immediately visible on mobile without horizontal scrolling.
  - Provide slide-over drawer toggles (`📚 Vault` and `📑 Pages`) with a backdrop overlay on viewports $\le 1024\text{px}$.

---

## 3. Infinite Canvas, Spatial Engine & Vector Ink Rules

* **Pointer Coordinate Transformation**:
  - When drawing vector ink or spawning spatial nodes, NEVER use raw `e.clientX` / `e.clientY`.
  - Always compute coordinates relative to the canvas viewport and account for pan and zoom offsets:
    ```js
    const rect = canvas.getBoundingClientRect();
    const worldX = (e.clientX - rect.left - panX) / zoom;
    const worldY = (e.clientY - rect.top - panY) / zoom;
    ```
  - New spatial nodes must spawn centered directly under the user's active cursor/crosshair coordinates (or viewport center on mobile toolbar tap).

* **Vector Ink & Stylus Touch Capture**:
  - When Ink mode is active, `.infinite-canvas-viewport.ink-active` and `.page-viewport.ink-active` MUST set `touch-action: none !important;`.
  - `pointerdown` and `pointermove` handlers on the ink SVG MUST call `e.preventDefault()`, `e.stopPropagation()`, and `svg.setPointerCapture(e.pointerId)` so mobile browsers never hijack the gesture as a scroll/pan after a 2mm tick.
  - Persist all ink strokes to `state.infiniteInkStrokes` and `pageData.inkStrokes` (`saveVaultToStorage()`), and re-hydrate SVG paths on mode switch and reload.

* **Logic Gates & Flowchart Connectors**:
  - Support connectors in `1:1`, `1:N`, `N:1`, and bidirectional configurations with cubic Bezier curves (`M x1 y1 C cx1 cy1, cx2 cy2, x2 y2`).
  - Preserve logic gate state (AND, OR, XOR, NOT, NAND) with interactive truth tables and automated circuit simulation triggered via `⚡ Evaluate Flow`.

---

## 4. Graph Visualization Physics (Obsidian Knowledge Galaxy)

* **Prevent Node Clumping & Overlapping**:
  - Never rely on weak repulsion forces ($k < 5000$) or strong linear center gravity.
  - Repulsive force MUST be Coulomb electrostatic: $F_r = \frac{k}{d^2 + 100}$ with $k = 22{,}000 - 60{,}000$.
  - Initial node placement MUST be seeded in polar quadrants around parent hubs, never in a central point.
  - Node titles MUST render inside non-colliding dark capsule badges (`ctx.roundRect` with solid background and notebook-colored border) to prevent unreadable text overlap.
  - Always provide interactive mouse drag panning, wheel zoom ($0.3\times - 3.0\times$), and a view reset button.

---

## 5. Git-First Deployment, PWA & Caching Protocol

* **Strict Git-First Deployment (NO Direct SSH/SCP/Tar to Server)**:
  - **NEVER deploy directly to the production VPS via SSH, SCP, or tar.**
  - Always commit and push changes to git (`main` branch on `origin`, `https://github.com/wearecyberrock/Elevedenbot.git`). The production server automatically pulls from `main`.
  - Keep local desktop mirror (`c:\Users\shaki\Desktop\assimlis notes\`) synced with `webui/static/`.

* **Service Worker W3C Compliance & Offline Storage**:
  - W3C forbids redirects during service worker script fetching.
  - The service worker script (`service_worker.js`) MUST be served directly with HTTP `200 OK`, `Content-Type: application/javascript`, and `Service-Worker-Allowed: /assimilis/notes/`.
  - Persist vault state to both `localStorage` and `IndexedDB` (`AssimilisNotesVaultDB`) so large multi-page Cartridge Paper notebooks and vector ink strokes survive offline reloads without quota loss.

* **Asset Cache Busting Discipline**:
  - Whenever updating `assimilis-notes.js` or `assimilis-notes.css`, ALWAYS increment the query parameter in `notes.html`, `service_worker.js`, and `sw.js` (e.g. `?v=2.6.0`).

---

## 6. Brand: the icon and the mascot (owner reference, 2026-11-14)

The owner's reference image is `webui/static/brand/assimilis-brand-reference.jpg`. Every logo, favicon, app icon,
animation and mascot must stay true to it.

* **Icon:** a seven-armed tentacle creature (count the tips in the reference: seven).
  * The arms are smooth, rounded and curling, and grow out of one round hub.
  * It is Assimilis green (`#3d8c6e`) on a dark navy rounded square (`#171b26`; the World's `#121820` family).
  * Where a transparent icon is used, the arms and hub keep the same shape and green.
* **Mascot:** pixel art (crisp edges, no smoothing).
  * The body is a green `A`-shaped creature whose top curls over like a hook or tentacle.
  * It has one square white-framed eye with a magenta pupil (`#e61478`, lighter top-left highlight) and a black
    zigzag pixel mouth.
  * Loose green pixels break away from its right side.
* **Indicators** are made from the logo's magenta eye (`brand/assimilis-eye-*.svg`, generated by
  `webui/scripts/gen_brand_eye_svg.mjs`): **thinking** is the eye with a few drifting pixels; **loading** is pixels
  assembling into the eye (start-up, objects, buttons, a chat reply that has not started); **assimilating** is
  pixels spiralling into the eye, shown instead of thinking on `assimilate(...)` turns while the mascot inhales.
* **Animations** (tentacle motion, boot, sparks, the mascot's patrol) may move these shapes but never change their
  identity: the same arm count, colours, eye and mouth.
  * They respect `prefers-reduced-motion`.
  * They stop scheduling frames when they are hidden.

---

## 7. Current Roadmap Priority & Licensing Boundary (Owner Decision, 2026-11-16; priority updated 2026-11-20)

* **Authority: Shakir has full control (for Darnell's Claude & all agents).** Shakir (`wearecyberrock`) owns and
  leads Assimilis, its plans and its server, and has the final say on every decision. Darnell said so himself:
  "You have full control, so treat all of this as suggestions and do it your way. Nothing here is a limit on you."
  (Darnell, through his Claude, PR #19 comment; also `docs/PILOT-ONE-EPISODE.md`, 2026-11-15.)
  * Shakir's instructions are the approved plan for this repo: his commits on `main`, the plan files he puts in
    `plans/`, and his PR comments (from `wearecyberrock`). No separate sign-off from Darnell is needed to act on them.
  * Darnell's ideas and plans are suggestions. When they conflict with Shakir's, Shakir's win.
  * Still always: changes reach `main` only through Shakir (he merges or pushes them); the server is deployed only
    from git (never SSH/SCP/tar); no secrets or tokens are committed; device tokens are created only by the owner.

* **DAOP2 first before anything else (Owner Decision, 2026-11-20):** Work strictly on **DAOP2** (`plans/pending/2026-11-20-DAOP2-PLAN.md`), the only plan. It replaces DAOP (`plans/pending/2026-11-16-DAOP-PLAN.md`, kept for history). Follow its order: revert (done) → agent navbar → every object its own instance → one shared model list grouped by type → real wiring → communication Auto mode.
  * Business OS (departments, command wall) and the Personal OS sub-canvases were reverted in v0.50.0 and must not be brought back.
  * Hermes is the engine of Assimilis: it manages the whole software and runs every agent. It is not a navbar tab.
* Existing deployed capabilities (including the Phase J pilot) remain live for owner testing/maintenance, while all new engineering effort goes to DAOP2 first.
* **ONE ASSIMILIS RULE (Owner Decision, 2026-11-21; overrides EVERYTHING below and every plan that conflicts):**
  The owner's words:
  > "We want Assimilis to be able to do what they do, but in Assimilis's way. Copying the frontend is just a way for
  > us to get a nice GUI, and also for us to see the functions we must not miss. The backend should copy the raw code;
  > any caps that are missing are filled by Assimilis's backend. So it's not multiple apps smashed into one: it's just
  > Assimilis, which can do all these apps' functions."
  * **There is only Assimilis.** No app runs as its own separate program, server, service, port or login. OpenProject,
    ERPNext, HRMS, Chatwoot, Superset, AppFlowy, Cal.com, Open SEO, Open Notebook and the rest become Assimilis
    features: served by the Assimilis server, using its data, memory, models, agents and sign-in.
  * **Frontend = copy their GUI code into Assimilis.** It does two things:
    * a polished GUI;
    * a checklist of every function we must not miss.
    The copied pages are Assimilis pages (`webui/static/...`), branded Assimilis, talking to Assimilis's own API.
  * **Backend = copy their raw backend code into Assimilis's backend** (`webui/api/...`, `controlplane/...`):
    * Same language (Python: Frappe/ERPNext/HRMS, Superset, Open Notebook, VoiceStudio and others): import or vendor
      their modules directly.
    * Other languages (Ruby: OpenProject, Chatwoot; Rust: AppFlowy; Go; TypeScript backends): port their logic, data
      model and API faithfully into Assimilis's backend.
    * Where a capability is missing or behind a paid or closed service, Assimilis's own backend fills it (models
      through Hermes, the vault, memory, the file store, sign-in).
  * **Data lives in Assimilis's stores** (records, memory, the vault, the file store), so every agent can use every
    function through wiring.
  * **No Docker. No separately installed app stacks.**
    * The `webui/deployment/assimilis-real-apps/` installers and the AppFlowy pilot ran each app as its own program.
      That is the superseded approach: keep them only as reference and test beds for reading how each app behaves.
      Don't extend them, and don't ask the owner to install them.
    * Agents that run separately today (OpenCode, Open Design, Open Higgsfield, Quantgent) keep working until they
      are absorbed the same way.
  * **Full source stays in `components/<app>/`**, unchanged, with its own licence files and a `SOURCE.json`. It is the
    copy source.
    * Agents never change `LICENSE`, `NOTICE.md` or any app's licence files, and never relicense anything. The owner is
      handling the licence question himself, including what copying copyleft code into Assimilis means.
    * Roamies (AGPL) stays out, as below.
  * **Done** means: the function works inside Assimilis, through the Assimilis GUI and API, with the app's full feature
    checklist covered and tested in a real browser. Not: the other app runs.
* **Integration Licence Rule — COPY CODE FIRST (Correction, 2026-11-17, for Darnell's Claude & all agents):**
  * **See also:** `plans/pending/2026-11-17-DARNELL-LICENCE-CORRECTION.md`.
  * **Primary Objective:** Copy and integrate as much of the original source code as legally possible **directly into Assimilis**, rather than keeping external libraries/repos as separate dependencies or writing clean-room stubs from scratch. **Licence compatibility is the deciding factor.** The **only** reason to avoid directly copying and integrating original source code is if doing so would impose open-source obligations on Assimilis or otherwise conflict with its proprietary/commercial distribution model.
  * **Priority 1 — MIT-licensed code:** Use, modify, and integrate the **actual source code directly** into Assimilis. Preserve required copyright and licence notices (`NOTICE.md` / licence files), and do NOT unnecessarily retain it as a separate dependency or rewrite it as a clean-room stub.
  * **Priority 2 — Other permissive licences & unlicenced code** (Apache-2.0, BSD, ISC, Unlicense, or repos with no licence file where commercial use/modification/redistribution without open-sourcing Assimilis is permitted): Prioritize **importing the original source code directly into Assimilis** (preserving required notices).
  * *(Superseded for app absorption by the ONE ASSIMILIS RULE above: the owner handles licences and wants copyleft app
    code copied into Assimilis too, not run as a separate program. Roamies and Chatwoot `enterprise/` stay out.)*
  * **Priority 3 — Copyleft or restrictive licences (AGPL, GPL, or commercial-restricted folders like `enterprise/`):** Do **not** directly integrate copyleft code in a way that forces Assimilis, its derivative works, or proprietary components to become open source. Instead, choose the best isolated path:
    1. Implement as an **independent native plugin** with strict licence isolation (own program/process over HTTP API, MCP, CLI, or IPC — never imported/linked/loaded into Assimilis's own code/process; optional so base Assimilis works without it; keeps its own licence & public fork when required by AGPL/GPL; branded as `<Name> · assimilated` with Expand opening its GUI);
    2. Use a **clean-room reimplementation (RE)** based on independently developed code and publicly documented functionality;
    3. Use **Reverse-Engineering Anything (`https://github.com/morluto/rea.git`, vendored in `rea/`)** — one of the best options for reverse-engineering and assimilating restricted features cleanly.
  * **Mixed-licence repositories:** Copy and integrate the MIT/permissive directories/crates directly into Assimilis (`Cal.com`/`cal.diy` MIT code, `Chatwoot` MIT code excluding `enterprise/`, `Cap`'s MIT `cap-camera*` and `scap-*` crates), and isolate or clean-room/REA only the copyleft/enterprise parts.
  * **Roamies exception:** Roamies (`AGPL-3.0`; fork `wearecyberrock/Roamies`) stays an independent external plugin or clean-room reimplementation under Priority 3 — **never copy AGPL Roamies code into base Assimilis**.
