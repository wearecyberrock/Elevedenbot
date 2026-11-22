# Owner Order for Darnell's Claude — Complete All Undone Work (Shakir, 2026-11-22)

**Baseline on `origin/main`:** `364fddb70` (`v0.50.27` — PRs #105–#113 are already pulled and restarted live on the VPS).
**Governing rule:** `CLAUDE.md` and `AGENTS.md §7` (**ONE ASSIMILIS RULE**). Every app becomes an Assimilis feature inside ONE Assimilis:
- Copy each app's **actual GUI code** from `components/<app>/` into Assimilis pages (`webui/static/...`), rewired to Assimilis's own API (giving both the polished GUI AND the complete feature checklist).
- Copy/import raw Python backend code (or faithfully port Ruby/Rust/Go/TS backend logic) into `webui/api/...`, with Assimilis filling every missing/paid capability (Hermes models, Vault, Memory, file store, single owner sign-in) and storing data in Assimilis's stores.
- Do **not** build or run apps as separate servers, ports, systemd stacks, Docker containers, or separate logins. Never touch any `LICENSE` or `NOTICE` file.

---

## Priority Order of Remaining Undone Work

### 1. Models, Model Pickers & Routing (Plan §4.4, §5.1, #112 follow-up)
- Ensure **every** agent and app model picker (Open Higgsfield, OpenCode, Open Design, Bot HQ, Canvas AI Brain, Studio cards, and all assimilated apps) displays and runs the full shared Assimilis model list (`/api/models/all`) grouped cleanly by type (`text`, `code`, `image`, `video`, `audio`/TTS — including Antigravity, Codex, Claude, DeepSeek, Higgsfield, Open Generative AI, ComfyUI, and local TTS) through `/api/public/assimilis/v1`.
- Implement **Plan §4 item 4:** automatic task-based model routing (coding / vision / video / audio / fast / reasoning) with owner override.
- Fix **Bot HQ's own page transcript** so studio & ComfyUI image/video results render inline as media (not plain text).

### 2. Actual GUIs + Raw Backends Inside ONE Assimilis (Plan §0, §2B, §2C)
For each app below, follow Section 0's 7-step loop (`feature checklist from its frontend` → `copy actual GUI into webui/static/` → `import/port backend into webui/api/` → `fill gaps with Assimilis` → `store data in Assimilis Vault/Memory/records` → `wire to agents` → `real headless Chromium browser test & push`):
- **Core business apps (§2B):**
  1. `AppFlowy` (in-Assimilis GUI + backend/Vault — no separate `:8447` requirement)
  2. `Apache Superset`
  3. `ERPNext` + `Frappe HRMS`
  4. `OpenProject`
  5. `Chatwoot` (without top-level `enterprise/`)
- **Remaining apps (§2C):**
  `Open SEO`, `Open Notebook`, `OmniRoute`, `Nod`, `Parallax`, `Open Generative AI`, `Cal.com`, `VoiceStudio`, `Blender MCP`, `Astryx`, `book-to-skill` *(keep `OpenWhispr` and `Cap` as PC desktop launchers)*.
- Keep the universal top drop-down navbar (`as-drop-always`) and full-window Expand working on every tab with zero double toolbars or second sign-ins. Once each app is absorbed, retire its `"real app is up?"` switching (`REAL_APP_PORTS`, `/api/world/real-apps`, `connect.real_app`).

### 3. Carmic Studio Bugs & Remaining Features (Plan §6)
- Fix the 2 known bugs logged in #113 first:
  1. `carmicInit` `"Editor lease revoked"` race on a browser's first tab load (check object still exists after `await`).
  2. The 15-second save deadline in `lifecycle.mjs` / `main.ts` so a late save never clears the error while leaving future saves silently blocked.
- Finish **§6.1:** server-side render queue (pointed at World `assimilis-notes.js` instead of retired `assimilis-carmic.js`); H.265, WebM, GIF, PNG sequences, alpha; streaming saves/audio.
- Build **§6.2–§6.4:** multi-track keyframe editor + camera, prompt-to-scene with Assimilis media/voice/music, agent tool, templates, and Assimilis brand kits.

### 4. Remaining Open Items & Quality Cleanups (Plan §4.5 & §5)
- Fix the last 2 failing World tests (`test_hardcoded_colours.py`) by moving the Jarvis Core HUD palette onto design tokens (do **not** raise the ceilings).
- Build and stand-in-test **Plan §4 item 5:** Slack Chief-of-Staff bridge (ready to pair with Shakir's workspace).
- Complete **Plan §5.8** (`assimilis-plugins.json` notes) and any remaining DAOP2 / B5 memory / Wha Gwan checklist items that do not require an owner decision.

### 5. Standalone Desktop Version That Works Completely on Its Own (`components/assimilis-desktop/`)
- Build out **`components/assimilis-desktop/`** (Windows `.exe`, macOS `.dmg`, Linux `.AppImage`) so it runs **100% standalone on the owner's PC with zero VPS required**:
  - **Self-contained local runtime:** bundles the latest Assimilis WebUI (`webui/`), Hermes engine, Vault, Memory, records, Carmic Studio + Clips, and every app absorbed under the ONE ASSIMILIS RULE — all served on localhost inside the desktop app with no external ports (`8443–8458`), no Docker, and no VPS dependency.
  - **Zero VPS-only assumptions:** eliminate hardcoded `/opt/assimilis` or Linux-only paths in runtime/Carmic/tools so standalone desktop works identically on **Windows, macOS, and Linux**.
  - **Local AI, media & PC apps out of the box:** wire local LLMs (Ollama / LM Studio / local OpenAI endpoints) + user API keys into the shared `/api/models/all` picker, support local ComfyUI (`COMFYUI_BASE_URL`), local TTS (`ASSIMILIS_LOCAL_TTS_URL`), local Whisper/ffmpeg, and direct native PC app launching (`OpenWhispr`, `Cap`, `Blender MCP`) via `window.assimilisDesktop`.
  - **Standalone-first with optional VPS sync:** first launch opens the full Assimilis World locally with no server address or login gate required; keep **"My Assimilis server"** / VPS Vault & Memory sync optional when online, with seamless offline fallback.
  - **Packaging & real proof:** verify `.github/workflows/desktop.yml` bundles the up-to-date `webui/` + brand assets (`npm run sync-brand`), passes `npm test`, `npm run smoke`, and a real standalone E2E check **with no VPS connected** (open Canvas, chat, open absorbed apps, save a note to local Vault, reload and verify persistence).

---

## Execution & Proof Rules
- Work in small, finished slices; run unit tests **and** real headless Chromium E2E tests (`0` console errors, `0` unhandled `4xx`/`5xx`) for every slice.
- Bump `?v=` cache-busting query strings across `webui/static/` HTML & service worker files whenever static JS/CSS changes.
- Update the Progress Log in `plans/pending/claude-do-this-updated-plan.md` and VPS steps in `plans/pending/2026-11-15-VPS-AGENT-DO-THIS.md` after each slice.
- Push each completed slice to `origin/main` and report honestly what was verified live vs. what still needs VPS/GPU/owner pairing.
