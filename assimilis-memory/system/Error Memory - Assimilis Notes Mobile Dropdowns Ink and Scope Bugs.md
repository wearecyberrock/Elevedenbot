---
title: Error Memory - Assimilis Notes Mobile Dropdowns Ink and Scope Bugs
level: 1
kind: incident
status: resolved
health: healthy
active: false
last_seen: 2026-11-07T15:05:00Z
path: "webui/static/notes.html, webui/static/assimilis-notes.css, webui/static/assimilis-notes.js, webui/static/service_worker.js"
uses: ["[[Assimilis WebUI service]]", "[[Assimilis Memory]]", "[[Assimilis Workspace]]"]
parts: []
see: ["[[Assimilis Memory]]", "[[Assimilis Workspace]]", "[[Error Memory]]", "[[Error Memory - 504 Timeout and GIL Deadlock]]"]
tags: [assimilis/memory, assimilis/incident, assimilis/notes, incident/mobile-ui, incident/vector-ink, level/1/service, status/resolved, health/healthy]
---

# Error Memory: Assimilis Notes Mobile Layout, Clipped Dropdowns, 2mm Ink Ticks & IIFE Scope Bugs (`v2.6.0`)

- **Incident Date:** 2026-11-07
- **Status:** Resolved & Verified (`commit 5f7f6907` on `origin/main`)
- **Severity:** High (Mobile dropdowns hidden, stylus/touch ink aborted after 2mm, `prompt(...)` scope crash, missing per-page paper setup, direct SSH deploy drift)
- **Resolved By:** Antigravity Engineering & Repair Session

---

## 1. Incident Summary

On mobile portrait ($390\times 844$) and landscape ($844\times 390$) viewports—as well as desktop multi-page workflows—users experienced five compounding failures in **Assimilis Notes** (`/assimilis/notes/`):
1. **Dropdowns Did Not Open / Were Invisible on Mobile:** Tapping `File`, `Edit`, `View`, `Insert`, `Format`, `Tools`, or `+ Insert Block ▾` showed no visible dropdown menu on mobile.
2. **Vector Ink Tool Only Drew Tiny 2mm Red Ticks (`/`) on Infinite Canvas:** Touching and dragging on the Infinite Canvas in Ink Mode produced only a tiny 2mm red slash and immediately stopped drawing; strokes also vanished on reload.
3. **`prompt(...)` Bar & Several Action Buttons Failed Silently:** Running commands from the bottom `assimilis:prompt` bar or clicking certain toolbar actions threw `ReferenceError: state is not defined` or `TypeError: AssimilisNotes.showToast is not a function`.
4. **Cramped & Overlapping Mobile Layout:** Sidebars (`Vault` and `Pages`) were hidden with `display: none` with no toggle button to reopen them; floating toolbars (Flowchart bar, Ink bar, Prompt bar, Chat pill) overlapped in landscape mode; spatial nodes spawned off-screen on phone viewports.
5. **Lack of Independent Per-Page Paper Setup:** Pages were locked to a single hardcoded width instead of allowing each page to independently configure paper sizes from **1 Letter** ($8.5\text{"}\times 11\text{"}$) up to **Cartridge Paper** ($22\text{"}\times 30\text{"}$ / $2112\times 2880\text{px}$).
6. **Direct Server Deployment Drift:** Deploying directly to `/opt/assimilis` via SSH/SCP/tar caused working-tree dirtiness (which previously triggered the `git diff --binary` GIL timeout in [[Error Memory - 504 Timeout and GIL Deadlock]]) and conflicted with automated pulls from `origin/main`.

---

## 2. Root Cause Analysis (Why Each Problem Existed in the First Place)

### A. Why Dropdowns Were Invisible on Mobile (The CSS `overflow-x: auto` Spec Trap)
1. **Horizontal Scroll Container Added for Mobile:** Because `.docs-menu-row` and `.docs-action-ribbon` contained many horizontal controls, `@media (max-width: 768px)` set `overflow-x: auto` on both containers so users could swipe horizontally.
2. **W3C CSS Overflow Coercion:** Per the CSS Overflow Module Level 3 specification, setting `overflow-x: auto` or `overflow-x: scroll` on an element **automatically computes `overflow-y: auto` (clipping)**—even if `overflow-y: visible` is explicitly declared.
3. **Vertical Clipping Inside a 34px Bar:** Because `.menu-dropdown` and `.ribbon-dropdown-menu` used `position: absolute; top: 100%;` inside those $34\text{px}$-tall scroll containers, the browser clipped 100% of the dropdown menu below the bottom border of the $34\text{px}$ toolbar.
4. **Hover-Only Submenus & Far-Right Button Placement:** Nested submenus (`.menu-has-sub:hover > .menu-sub-dropdown`) relied on `:hover`, which does not work on mobile touchscreens, and `+ Insert Block ▾` was placed at the far right end of `.docs-action-ribbon` (scrolled $400\text{px}$ off-screen on a $390\text{px}$ phone).

### B. Why Vector Ink Only Drew Tiny 2mm Ticks (`/`) on Mobile Touch
1. **Browser Scroll/Pan Gesture Hijacking:** On mobile Chrome and Android WebView, when a finger or stylus touches the screen and moves more than ~2mm, the browser compositor assumes the user is performing a native page scroll or pan gesture. It immediately dispatches `pointercancel` to the DOM and aborts the active pointer stream—cutting off every ink stroke after a 2mm tick (`/`).
2. **Missing `touch-action: none` & `setPointerCapture`:** `.infinite-canvas-viewport.ink-active` and `.page-viewport.ink-active` did not set `touch-action: none !important;`, and the `pointerdown`/`pointermove` handlers in `setupVectorInkSystem()` did not call `e.preventDefault()`, `e.stopPropagation()`, or `svg.setPointerCapture(e.pointerId)`.
3. **Missing `showToast` Method:** `toggleInk()` invoked `AssimilisNotes.showToast(...)`, which was missing from the returned public API object of `AssimilisNotes`, throwing an uncaught `TypeError`.
4. **No Stroke Persistence:** Drawn `<path>` elements were appended to the DOM `<svg>` but never saved into `state.infiniteInkStrokes` or `pageData.inkStrokes` during `saveVaultToStorage()`.

### C. Why `prompt(...)` & Interactive Tools Crashed (IIFE Lexical Scope Bug + Mouse-Only Events)
1. **Lexical Scope Escape (`ReferenceError: state is not defined`):** `assimilis-notes.js` encapsulates `let state = { ... }` inside an Immediately Invoked Function Expression (`const AssimilisNotes = (() => { ... })();`). `window.AssimilisPrompt` was placed **after** the closing `})();` at the bottom of the file, outside the IIFE closure. Every call to `AssimilisPrompt.execute()` or `executeBarInput()` referenced `state.mode` and `state.spatialNodes` and threw `ReferenceError: state is not defined`.
2. **Desktop Mouse-Only Listeners:** Infinite Canvas panning, node card dragging, and connector port dragging used `mousedown`, `mousemove`, and `mouseup` listeners instead of unified Pointer Events (`pointerdown`, `pointermove`, `pointerup`), leaving mobile touch gestures unresponsive.

### D. Why Mobile Portrait & Landscape Layouts Collided
1. **Hidden Sidebars Without Drawer Toggles:** `@media (max-width: 768px)` hid `.notes-sidebar` and `.pages-list-pane` with `display: none` without providing top-bar drawer buttons (`📚 Vault`, `📑 Pages`) or a backdrop overlay to open them on mobile.
2. **Unbounded `<select class="library-select">` Flex Minimum Width:** Inside `.sidebar-library-box`, the `<select>` element's intrinsic minimum width pushed the adjacent `📑 Pages` button outside the $280\text{px}$ drawer width until constrained with `max-width: calc(100% - 76px) !important; min-width: 0 !important;`.
3. **Stacked Floating Toolbars in Landscape:** On $844\times 390$ landscape screens, `#inkToolbar` (`bottom: 24px`), `.prompt-language-bar` (`bottom: 0`), and `.infinite-flow-toolbar` (`top: 12px`) overlapped vertically.

### E. Why `AssimilisMemory.open` Failed When Clicking Assimilis Memory in Tools
1. **`session_id: null` String Coercion:** When `/api/memory/session` returned `{"alive": true, "session_id": null}`, `String(r.session_id || '')` evaluated cleanly, but unguarded string coercions on `null` in older paths produced `"null"` instead of `""`, causing `AssimilisMemory.open` to treat a dead/null session ID as a valid string. Fixed in commit `d1e883be`.

---

## 3. Engineering Remediations & Prevention Rules (`v2.6.0`)

1. **Fixed-Viewport Dropdown Positioning (`positionFixedDropdown`):**
   - Open dropdowns (`.menu-item.open > .menu-dropdown` and `.ribbon-dropdown-menu.open`) now use `position: fixed !important; z-index: 99999 !important;` with coordinates calculated dynamically via `getBoundingClientRect()` and clamped within `window.innerWidth` / `window.innerHeight`.
   - Moved `+ Insert Block ▾` and `📐 Page Setup` to the front (leftmost position) of `.docs-action-ribbon`.
   - Added `toggleSubMenu(event, el)` for touch-friendly accordion submenus on mobile.
2. **Uninterruptible Vector Ink & Persistence (`setupVectorInkSystem`):**
   - Enforced `touch-action: none !important;` on `.infinite-canvas-viewport.ink-active` and `.page-viewport.ink-active`.
   - Added `e.preventDefault()`, `e.stopPropagation()`, and `svg.setPointerCapture(e.pointerId)` with quadratic Bezier midpoint smoothing (`Q`), Pen/Highlighter/Eraser tools, and persistence to `state.infiniteInkStrokes` and `pageData.inkStrokes`.
3. **IIFE Closure Integrity & Unified Pointer Events:**
   - Moved `window.AssimilisPrompt` inside the `AssimilisNotes` IIFE closure and exposed `showToast` and `handleCanvasMouseDown`.
   - Upgraded Infinite Canvas panning, pinch-to-zoom, node dragging, and port connector wiring to unified `pointerdown`/`pointermove`/`pointerup` events, plus `🎯 Fit` (`fitInfiniteCanvasToScreen`).
4. **Per-Page Draughting & Paper Studio (`PAPER_SIZES`):**
   - Each page (`state.pagesData[pageId].pageSetup`) stores independent `size` (`letter` $8.5\text{"}\times 11\text{"}$ through `cartridge` $22\text{"}\times 30\text{"}$ / $2112\times 2880\text{px}$ and `poster` $24\text{"}\times 36\text{"}$), `orientation`, `surface` (`plain`, `ruled`, `grid`, `dots`, `blueprint`, `cartridge-ivory`), `margins`, and `zoom`.
5. **Dual-Layer Offline Storage & Git-First Deployment:**
   - Added `IndexedDB` (`AssimilisNotesVaultDB`) persistence alongside `localStorage` and bumped `service_worker.js` / `sw.js` to `v2.6.0`.
   - Enforced strict **Git-First Deployment** (`git push origin HEAD:main`) in `AGENTS.md`—never pushing untracked/tar files directly to `/opt/assimilis` over SSH.

---

## 4. Verification Summary

- **Headless Chrome CDP Verification (`verify_notes_v2_6_0.cjs`):**
  - Desktop ($1440\times 900$), Mobile Portrait ($390\times 844$), and Mobile Landscape ($844\times 390$) tested end-to-end with **0 runtime errors**.
  - Verified fixed dropdown bounds (`position: 'fixed', fullyInViewport: true`), continuous multi-point Bezier ink paths (`firstPathLength: 862px, persistedStrokesCount: 2`), and independent per-page Cartridge Paper ($2112\text{px}$) vs A4 ($794\text{px}$) dimensions.


---

## 5. Incident #8: Appearance Settings (Theme, Skin & Font Size) Had Zero Visual Effect

* **Symptom:** Changing **Theme** (`Light` / `Dark` / `System`), **Skin** (`Poseidon`, `Catppuccin`, `Graphite`, `Codex`, `Terracotta`, `Neon`, etc.), or **Font Size** in **Assimilis WebUI Settings -> Appearance** (or switching Paper Surface / Appearance in **Assimilis Notes**) left the UI looking identical.
* **Why It Happened (3 Compounding Root Causes):**
  1. **Global `:root !important` Lock in `assimilis-redeye.css`:**
     - `index.html` loads `static/assimilis-redeye.css` globally. Line 5 declared `:root, .as-chappa, ...` with `!important` on all 25 core CSS variables (`--bg: #07040a !important`, `--sidebar: #0c0609 !important`, `--surface: #12070b !important`, `--text: #ece4e6 !important`, `--accent: #ff1f3d !important`, etc.), plus `:root { font-size: 13px; }` on line 65.
     - Because `:root` had `!important`, every theme class (`.dark` / `:not(.dark)`), `[data-skin="..."]` selector, and `[data-font-size="..."]` rule in `style.css` was completely overridden.
  2. **Unscoped `:root.dark` / `:root:not(.dark)` in `assimilis.css`:**
     - `assimilis.css` loads after `style.css` and defined `:root, :root.dark` and `:root:not(.dark)` without `:not([data-skin])`, overriding light-mode skins and keeping `--as-red` and dark surfaces locked on accent skins (`poseidon`, `sisyphus`, `charizard`, `slate`, `mono`, `ares`).
  3. **Lack of `hermes-theme` / `hermes-skin` Sync & Hardcoded `#0d060a` Grid Background in `assimilis-notes.css`:**
     - `notes.html` did not read `hermes-theme`, `hermes-skin`, or `hermes-font-size` from `localStorage`, `.page-document.surface-grid` had a hardcoded dark `background-color: #0d060a`, and `#infiniteCanvasViewport` did not receive `.surface-${setup.surface}` classes.
* **Permanent Fix (`v2.6.1`):**
  - Scoped `assimilis-redeye.css` strictly to `.as-chappa` containers (zero `:root` rules).
  - Scoped default Assimilis palettes in `assimilis.css` to `:not([data-skin])`, `[data-skin="default"]`, and `[data-skin="assimilis"]`, mapped `--as-red: var(--accent)`, and added full surface palettes for `poseidon`, `sisyphus`, `charizard`, `slate`, `mono`, and `ares`.
  - Synced `notes.html`, `assimilis-notes.css`, and `assimilis-notes.js` (`v2.6.1`) with `hermes-theme`, `hermes-skin`, and `hermes-font-size`, added interactive Theme & Skin selectors inside `📐 Page Setup`, and applied `.surface-*` classes to both `.page-document` and `#infiniteCanvasViewport`.
