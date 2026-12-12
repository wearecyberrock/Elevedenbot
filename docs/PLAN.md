# Assimilis V2 build plan

Work top to bottom. Each step is a finished slice: built, tested, opened in a real browser or Electron, committed,
pushed to `v2`, ticked here.

## Decisions (owner, 2026-11-22 / 23)

| Topic | Decision |
|---|---|
| What V2 is | A JARVIS / Iron-Man holographic command centre for agents |
| Main screen | The Assimilis Core, hologram style, with its colour choices. Eye and mascot removed |
| Core view | Agents, memory, skills as nodes, with a filter. Right-click an agent: pick its model (API or local) or open its dashboard. Keeps the live system stats |
| Panels | `jarvis_ai` media panels + Assimilis modular tabs: the AI shows images, video, web pages, charts in panels that move and change shape |
| Canvas | V1's canvas (pen, drawing, objects), improved into an infinite media space: any shape holds any medium, 2D and 3D; the AI can read it; the owner can draw on it. Agents no longer live inside it |
| Engine | V1's Hermes engine, Assimilis TUI, Antigravity model hookup, model routing |
| Memory | Assimilis Memory, Obsidian vault, Graphify, Supermemory, the system map: kept and improved |
| Login | V1's Assimilis login, one login for everything, agents' own logins removed |
| Desktop | Electron (reuse V1 `components/assimilis-desktop`), packaged for Mac. Never depends on the VPS |
| VPS | Same code. Separate install, shares nothing with desktop |
| Voice | Same code both places. VPS uses its current voice; switch to GPU voice later by a setting |
| Repo | Old repo. V2 is `main` (2026-11-23); V1 is branch `assimilis-v1` |
| Carmic (2026-11-23) | The owner moved Carmic up from "Later": pull it out of V1 and fuse it into V2 now, with a professional graphite look. The order was relayed by Darnell and was cut off after its last "and"; nothing was guessed for the missing part |
| Graphite (2026-11-23) | A quiet professional look built as design tokens. It is a fourth colour choice on the Core that switches the whole app, and Carmic's screens wear it always. The hologram look stays, and stays the default, until the owner says otherwise (Waiting on Shakir) |

## Stage 1: the command centre

### 1.0 Skeleton
- [x] `AGENTS.md`, `CLAUDE.md`, `README.md`, this plan, `docs/SOURCES.md`.
- [x] Layout: `server/` (engine), `controlplane/` (accounts, memory, HES/Wha Gwan backend), `organelle/` (HES, Wha Gwan),
      `hermes-agent/`, `assimilis-memory/` + `assimilis-vault/`, `roamies/`, `desktop/`, `deploy/vps/`, `runtime/`.
      V1 folder names kept where code looks them up by path.
- [x] One start command: `./start.sh`.

### 1.1 Engine
- [x] V1's Hermes engine (`webui/` → `server/`) without the business-app modules; Antigravity runner included.
- [x] Hermes Agent: V1's own build (`eden-agent` → `hermes-agent/`), including the Assimilis TUI (`hermes-agent/ui-tui`).
- [x] One model list (`/api/models`), and each agent's own model (`/api/agents/models`, right-click on the Core).
- [x] The one login: V1's accounts service; on the VPS the engine checks the owner itself (`ASSIMILIS_REQUIRE_LOGIN=1`).
- [x] V1's engine tests for the parts that were kept (`server/tests`; tests for dropped parts removed). Full serial run
      (2026-11-23): 21,708 pass, 336 fail; 330 of those fail on V1 too; the other 6 pass when run again (5) or need
      the agent's Python 3.14 packages (1). Tests for what V2 changed on purpose are listed with reasons in
      `server/tests/conftest.py` (`_V2_SKIPS`). Backend (`controlplane/tests`): 603 pass, the same 5 fail as on V1.

### 1.2 The Core
- [x] The Core is the home screen (`/` → the main World at the brain depth). Arc reactor instead of the eye; no mascot;
      the eye indicators are reactors. Colour choices kept.
- [x] Core and canvas are one place: the Canvas button, Alt+Up / Alt+Down, zooming out past the canvas, and a node's
      "Open on Canvas" all move with the depth zoom transition.
- [x] Agents ring, Skills ring, vault notes as memory nodes, file by file.
- [x] Core filter: Everything / Agents / Memory / Skills / System; a filtered Core names its nodes.
- [x] Right-click an agent: its model (API or local, searchable) or its dashboard. Click: its dashboard as a panel.
- [x] Live stats and the chat (V1's, unchanged).
- [x] Hologram look: panels, scanline layer, reactor.

### 1.3 Hologram panels
- [x] jarvis_ai's panels: video, web page, image, plus chart, text and code. Move, resize, change shape, expand.
- [x] Hermes drives them: the `hud_display` / `hud_dismiss` tools (tested through Hermes's own plugin loader).
- [x] "Show me a video of X": the tool's description tells Hermes to search, then show (needs a model to try for real).
- [x] jarvis_ai's STOP (red pill while working, Esc) and approval / question cards drawn at once in the Core chat.

### 1.4 Voice
- [x] V1's voice (Just Talk, JARVIS/Roamie persona, local TTS, OpenWhispr dictation) kept in the Core.
- [x] From jarvis_ai: ElevenLabs as a voice engine; its GPU speech-to-text worker (`server/gpu-worker/`), used when
      `ASSIMILIS_STT_WORKER_URL` is set, with fallback. GPU speech out: `ASSIMILIS_LOCAL_TTS_URL`.

### 1.5 Roamies
- [x] Full `clean-r-2` in `roamies/`, renamed Assimilis Companion, Assimilis icons (`roamies/ASSIMILIS.md`).
- [x] The Companion uses Assimilis's models: `connect-assimilis.mjs` + the Companion door (tools pass through for
      key-based providers; text-only otherwise). Its model is chosen on the Core.

### 1.6 Canvas
- [x] V1's canvas at `/world` (pen, ink, shapes, connectors, objects the AI makes), opened from the Core.
- [x] Objects stay (owner, 2026-11-23: "keep objects so it's easier to copy the canvas code"): V1's canvas objects
      are the canvas, unchanged.

### 1.7 Memory
- [x] Assimilis Memory, the vault, notes recall, Graphify adapter, Hermes memory plugin, Supermemory setting: copied.
- [x] Vault notes on the Core. Desktop keeps the accounts/memory state in its own data folder.

### 1.8 HES and Wha Gwan
- [x] Both on the Core as agents, opening their dashboards; served by the engine on a desktop (gateway).
- [x] Wha Gwan's linked phones on the desktop too (start.sh and the desktop app run the link as the computer's user;
      macOS peer check). Windows: linked phones off (no Unix sockets).

### 1.9 Desktop and VPS
- [x] Electron app (`desktop/`): its own runtime, the accounts service, first-run owner password, the Core.
      Tested on Linux under xvfb.
- [x] Mac and Windows installers: `.github/workflows/desktop.yml` (not built here: needs GitHub's Mac runners).
- [x] VPS: `deploy/vps/switch-to-v2.sh` (one-time switch, backups, automatic rollback), `deploy/vps/deploy.sh`.
- [x] The switch in git: V2 is `main`; V1 is `assimilis-v1` (`docs/SWITCH-TO-V2.md`).
- [x] Run `switch-to-v2.sh` on the server (owner). Done 2026-11-23, after the owner's nginx fix (regex locations with
      `{m,n}` must be quoted). Checked from outside: the reactor brand files, `/` and `/assimilis/` to the one sign-in,
      HES and Wha Gwan pages, the login API (401 on a wrong password), www/http redirects, the HUD door blocked.

## Stage 2: the agents
- [x] OpenCode: full code, login removed, model from the Core. Done 2026-11-23: full OpenCode web app proxied at
      `/opencode/` behind the one Assimilis login + CSRF (`server/api/opencode_proxy.py`, desktop auto-spawn + VPS
      `assimilis-code.socket`), Core agent click opens `/opencode/`, right-click model choice (including Antigravity)
      writes runtime `opencode.json` (`0600`) and live-patches OpenCode (`PATCH /config`). Verified: 13/13 OpenCode
      pytest tests pass, real headless Chromium on `/opencode/` rendered with 16/16 `200 OK` requests (0 failed, 0
      console errors), `/opencode/provider` exposes all 6 Assimilis provider groups + Antigravity models.
- [x] Open Design: full code, login removed. Done 2026-11-26: full OpenDesign workspace proxied at `/design/`
      behind Assimilis's one login + CSRF (`server/api/opendesign_proxy.py`, VPS `assimilis-opendesign.socket` +
      Desktop auto-spawn, WebSocket & SSE streaming, cloud sign-in tip hidden, Assimilis cookies stripped, JS bridge
      routing OpenDesign's `/api/*` through `/design/api/*` with zero collision with Assimilis `/api/*`, Core model
      sync via `PATCH /api/app-config`). Updated `server/deployment/assimilis-opendesign/assimilis-opendesign.service`
      to V2 `server/deployment/` paths. Verified: 3/3 pytest tests pass (`server/tests/test_v2_opendesign.py`), real
      headless Chromium on `/design/` rendered full OpenDesign workspace (54 buttons, 3 inputs, 52 `200 OK` requests,
      17 `/design/api/*` calls, 0 console errors).
- [x] Open Higgsfield: full code, login removed. Done 2026-11-26: full Next.js app source imported from V1 into
      `components/open-higgsfield/` (with `ASSIMILIS.md`, `README.md`, `SOURCE.json`), fixed VPS systemd unit
      `server/deployment/assimilis-open-higgsfield/assimilis-open-higgsfield.service` (`server/deployment/run.sh`,
      active on `127.0.0.1:7466`), upgraded `server/api/open_higgsfield/proxy.py` (auto-enabled on VPS & Desktop,
      Desktop auto-spawn, `GET /api/higgsfield/status`, `GET/HEAD/POST/PUT/PATCH/DELETE` in `routes.py`, `/assimilis/higgsfield`
      path support, platform `api_key` cookie injection with Assimilis cookies & `Set-Cookie` stripped, CSRF bridge
      shim). Verified: 2/2 pytest tests pass (`server/tests/test_v2_higgsfield.py`), real headless Chromium on
      `/higgsfield` rendered full studio (`22` buttons, `2` inputs, `14/14` `200 OK`, `0` failed, `0` console errors,
      no key/login prompt).
- [x] Bot HQ (All Agents in One): full code, login removed. Done 2026-11-26: full source imported from V1 into
      `components/all-agents-in-one/` (MIT `LICENSE`, `THIRD_PARTY_NOTICES.md`, `ASSIMILIS.md`, `SOURCE.json`
      preserved untouched), served at `/bothq` and `/bothq/` behind Assimilis's one login (server-side `<base>`
      injection in `server/api/routes.py`, unified `/api/models/all` catalog incl. Antigravity, optimistic-locked
      team persistence at `POST /api/world/bothq`, added to `server/static/assimilis-tools.json`). Verified: 3/3
      pytest tests pass (`server/tests/test_v2_bothq.py`, 13/13 across all `test_v2_*.py`), real headless Chromium on
      both `/bothq` and `/bothq/` rendered full Bot HQ workspace (`32` buttons, `10` inputs, `13/13` `200 OK`, `0`
      failed, `0` console errors).
- [x] Antigravity available to every agent through Hermes. Done 2026-11-25: `server/api/assimilis_provider.py` routes
      `@antigravity:*` directly via Antigravity CLI (`agy`) with Hermes fallback; fixed `server/api/auth.py` allowlist
      for loopback `/api/public/assimilis/v1/` (blocked externally in `deploy/vps/nginx-site.conf`); Core right-click
      picker (`assimilis-command.js`) upgraded to the unified `/api/models/all` catalog grouped by model type (`Text`,
      `Code`, `Image`, `Video`, `Audio`, `Embedding`) sharing Assimilis, Antigravity, OpenMausBot, OpenCode & Studio
      models across every agent.
- [x] OpenMausBot (`wearecyberrock/OpenMausBot`, Apache-2.0): full open-source code imported into
      `components/openmausbot/` (all `LICENSE`/`NOTICE` files untouched; non-OSS `enterprise/` and marketing media
      excluded; built from source via `components/openmausbot/build.sh` & `deploy/vps/build-openmausbot.sh`), proxied at
      `/mausbot/*` behind Assimilis's one login (`server/api/openmausbot_proxy.py`, state in `<STATE_DIR>/openmausbot`),
      preserving all 32 built-in engines plus Assimilis's live unified provider (Hermes + Antigravity + OpenCode +
      Studio), with bidirectional model sharing and live Core model sync.
- [x] Orderly Agent Separation by Type & Universal Multi-Agent Delegation: canonical registry
      (`server/api/agent_registry.py`, `GET /api/agents/registry`) separates all 18 agents into 4 clean types
      (`Personal & Bots`, `Coding & Engine`, `Image, Video & Design`, `Messaging, Research & Ops`) across Core
      sub-orbits, type sub-filter pills, Agents Directory drawer, and `assimilis-tools.json`. Universal delegation hub
      (`server/api/agent_delegation.py`, `POST /api/agents/delegate`, native Hermes plugin
      `server/hermes-plugins/agent_delegation/`, and Canvas `delegate` action) lets Assimilis delegate to every agent
      (including multi-bot targets inside OpenMausBot & Bot HQ, OpenCode, T3 Code, Open Design, Bot Kit, Higgsfield, and `auto`).
- [x] T3 Code (`wearecyberrock/t3code`, MIT, `t3 v0.1.12`) & forked skill/CLI pack: T3 Code installed as a
      socket-activated loopback service (`127.0.0.1:7460` → `7461`, `server/deployment/assimilis-t3code/`, MIT `LICENSE`
      preserved), reverse-proxied at `/t3code/*` behind Assimilis's one login (`server/api/t3code_proxy.py` with
      server-side bearer auth via `t3 auth session issue`, Vite asset + manifest + TanStack Router `basepath` rewriting,
      and non-blocking WebSocket tunnel), and registered on Core, Shell, Agent Registry, Delegation, and Tools. Verified:
      20/20 pytest tests pass (`test_v2_t3code.py` + `test_v2_opencode.py` + Stage 2 & Delegation suites), real headless
      Chromium on `/t3code/` rendered full workspace at `/t3code/welcome` (`340/340` `200 OK`, `0` failed, WebSocket
      `101` with `23` live state frames, `0` console errors, no pairing prompt). Also installed the 9 forked skill/CLI
      repos (`agent-browser`, `hyperframes`, `claude-seo`, `Claude-BugHunter`, `ffmpeg-skill`, `instagram-agent-skill`,
      `claude-animated-shorts`, `claude-animation-skills`, `line-art-animation`) on-machine into Hermes & Antigravity.

## Carmic and the Graphite look (owner's order, 2026-11-23)
- [x] Carmic from V1 (`docs/SOURCES.md` has every path): the tool in `components/carmic/`, the engine side in
      `server/api/` (`world_carmic_export.py`, `world_clips.py`, `world_clips_worker.py`), V1's last behaviour kept
      (ten-minute scenes, the editor lease and save deadline, the Clips tab, clips to Vault and canvas).
- [x] The editor is built from its source, not committed: `components/carmic/build.sh` (run by `./start.sh`, the
      desktop runtime build and, on the server, `deploy/vps/build-carmic.sh`). The build on 2026-11-23 was byte for
      byte V1's shipped editor before the Graphite change.
- [x] On the Core: **Carmic** in the Agents ring (marked Tool) opens its screen as a panel, behind the one login.
- [x] Graphite: tokens in `server/static/brand/assimilis-graphite.css`, the fourth dot on the Core, applied to the
      Core, canvas, panels and chat; Carmic's editor and wrapper wear it always. Text meets WCAG AA on every Graphite
      surface (`server/tests/test_graphite_look.py`).
- [x] Checked in a real browser on a Mac (2026-11-23): Carmic opens from the Core; a scene was opened, edited, saved
      and reopened; Graphite applies and survives a reload. Not checked: Electron, the VPS.
- [x] Carmic's interface redesigned (owner, relayed 2026-11-23: "replace carmic so it looks professional"; the recolour
      alone was not enough). The engine and behaviour are unchanged (scene format, rendering, tools, lease and save,
      clips pipeline, routes). New: one header (name, Editor / Clips tabs, Library) and one toolbar with grouped
      actions and menus; drawn line icons (Lucide, ISC) in place of emoji; a stage with room, a clear frame, zoom
      and fit; a grouped inspector with aligned labels and units; a timeline with a ruler, track headers, a playhead
      and zoom; a Clips screen with a drop zone, one options row, a quiet list of what the machine can do, a
      checklist of steps and a real empty state. One type scale and one 4 px spacing step, from the Graphite tokens.
      Checked in a real browser at 1440, 1280 and 800 wide and in the Core's panel: open, edit, save, reopen, the
      lease, a proof sheet, an MP4 export (decoded: H.264, 24 frames, with sound), and a clip cut from a real video.
      Not checked: Electron, the VPS, a phone, a screen reader, a clip with speech (no speech-to-text on this Mac).
- [ ] The sandboxed server render (`components/carmic/render_job.cjs`, started by `tool_backend.py`): waits on the old
      launcher files (Waiting on Shakir).

## Hermes v0.23.3 & Bot Kit Milestone (owner's order, 2026-11-23)
- [x] Upgraded `hermes-agent/` from `v0.22.2` (`d923a5eb`) to stable **`v0.23.3`** (`caafe538`), preserving all
      Assimilis additions (`tools/assimilis_world_tool.py`, `ui-tui` Assimilis workspace chrome, OpenRouter key setup,
      TUI completer setting, subscription-included usage reporting; recorded in `hermes-agent/VENDORED.md`).
- [x] Bundled `thomasbek3/hermes-bot-kit` (MIT) Hermes plugins in `server/hermes-plugins/`:
      `texting-style`, `email-drafts`, `remote-cua`, and `slack-http` (each with MIT `LICENSE` preserved).
      `start.sh`, `desktop/main.js`, `deploy/vps/switch-to-v2.sh`, and `deploy/vps/deploy.sh` install and enable them.
- [x] Added **Bot Kit** as a clickable object on the Assimilis V2 Core ring (`assimilis-command.js`), tool list
      (`assimilis-tools.json`), and Canvas (`APP_SPECS['botkit']`), running the **real unmodified Grokbot Override GUI**
      from `thomasbek3/hermes-bot-kit` (`components/botkit/` built into `server/static/botkit-real/` via
      `components/botkit/build.sh` & `deploy/vps/build-botkit.sh`) bridged to Hermes via `POST /api/world/botkit/rpc`.
- [x] Added **Hermes WebUI** as a clickable object on Core (`assimilis-command.js`) and Canvas (`APP_SPECS['hermes-ui']`),
      reverse-proxied at `/hermes-ui/*` behind Assimilis's one login (`server/api/hermes_webui_proxy.py` forwarding
      `X-Forwarded-Prefix: /hermes-ui`, `window.__HERMES_BASE_PATH__="/hermes-ui"`, and case-insensitive session tokens),
      with `deploy/vps/build-hermes-web.sh` (pnpm workspace Vite build) and bundled Bot Kit dashboard plugins
      (`remote-cua/dashboard`, `slack-check`, `slack-connect`). Verified live in headless Chromium on `/hermes-ui/sessions`
      and `/hermes-ui/plugins`.
- [x] Added **Holo Output** (`type: 'output'`, `server/static/assimilis-holo-output.js` + `.css`) as a manipulable
      Iron Man / JARVIS hologram object on Canvas & Core (`../world?solo=output`), supporting live 3D Exploded-View
      Car Parts & Arc Reactor animations, sandboxed HTML/JS/SVG/3D code (`sandbox="allow-scripts"`), holographic charts,
      video, audio + circular spectrum visualizer, images, multi-slot storage, wire IN/OUT, and `hud_display` `3d`/`html`/`audio`.
- [x] Upgraded the **Core center** & added **Holo Studio** (`type: 'holo_morph'`, `server/static/assimilis-holo-engine.js`,
      `server/static/assimilis-holo-webgl.js`, `server/static/assimilis-holo-studio.js` + `.css`) on Canvas & Core
      (`../world?solo=holo_morph`, topbar quick launch): shared starling-murmuration engine with WebGL2 GPU mode up to
      25,000 particles (1,200 lightweight particles in Core center), crisp hybrid CAD wireframe pass, 17 rotating 3D models,
      zero-dependency `.obj` / `.stl` / `.glb` 3D CAD model import, live Line & 3D Bar charts, compact AI custom 3D
      wireframes, adaptive 340px Image-to-3D-Hologram (Sobel edges + smoothed 3D relief + auto BG cutout + True Color/Holo
      Tint + Ghost Blueprint), 3D-pinned Text/Number/Line/Shape callouts, embedded Assimilis Shape Chat, one-click
      `→ Core` projection, multi-slot Vault, Hermes `core_react` tool, and `assimilis-holo-lab` skill. Verified in headless
      Chromium (WebGL2 GPU + 2D fallback + violet/cyan/amber/Graphite flat) and `pytest`.
- [x] **V2 Polish, Failover, OpenCode Workspace & GUI Verification Audit (2026-11-26)**:
      Fixed bottom-right HUD/command/dock overlaps, `.core-read` header button clipping, animated `.core-card.wide`
      right-edge placement, Core toast placement, and Canvas topbar readability across `1280×800`, `1440×900`, and
      `1920×1080` (Violet + Graphite, sidebar open & closed — 24/24 real Chromium views verified with 0 overlaps & 0
      clipping, plus live Core HUD card & Canvas object dragging and HUD zoom). Fixed stale Service Worker / static
      asset caching via live `WEBUI_VERSION` stamping (`routes.py`, `sw.js`, `notes.html`, `assimilis-shell.html`,
      `pwa-startup.js`). Optimized frontend loops (hidden-tab & `prefers-reduced-motion` pause across Holo Output, Holo
      Studio, Sysmap, Mascot, polling timers; WebGL2 `bufferSubData` VBO reuse; `assimilis-eye.js` `destroy()` cleanup;
      retired-object wire pruning). Fixed OpenCode default workspace (`WorkingDirectory=/opt/assimilis` + Desktop repo
      fallback, directory sanitization, base64url redirect, legacy session & broken model repair), live streaming
      reasoning/thinking heartbeats (`assimilis_provider.py`), provider health cooldowns (`provider_health.py`),
      upstream 401/429/503 classification & automatic Antigravity/healthy failover (`model_router.py`,
      `assimilis_provider.py`), Antigravity/local model sharing (`config.py`, `antigravity_stream.py`,
      `opendesign_proxy.py`, `companion_door.py`, `agent_delegation.py`), and reconciled pre-existing unit tests +
      added `server/tests/test_v2_audit_fixes.py` (135 passed, 5 skipped across 15 V2 suites).
- [x] **JARVIS × Agentsar / Spider-Verse 3D Spatial Canvas, Parametric CAD Kernel & Unified Holo Studio (2026-11-26)**:
      Built zero-dependency parametric CAD & 2D/3D Graph kernel (`server/static/assimilis-cad.js`: `box`, `bevelBox`,
      `cylinder`, `cone`, `sphere`, `torus`, `ring`, `gear`, `lathe`, `extrude`, `loft`, `tube`, `surface`, `bars3d`,
      `datumPlane`, crease-angle edge extractor, 7 parametric presets — BLDC Motor, Axial Jet Turbine, Planetary
      Gearbox, Exploded Sports Car, Controller PCB, 3D Surface `z=f(x,y)`, 3D Bar Matrix — declarative JSON CAD recipe
      compiler, real `.STL`/`.OBJ` export, reusable Part Library, CSV/Markdown/JSON parser & 6 crisp 2D SVG chart
      types). Added WebGL2 Fresnel Glass + GPU Laser Cross-Section CAD renderer (`createCadRenderer` in
      `server/static/assimilis-holo-webgl.js`) with automatic 2D Canvas painter's-algorithm fallback. Upgraded **Holo
      Studio** (`server/static/assimilis-holo-studio.js` + `.css`) into a unified 6-tab workbench (`CAD 3D`, `3D Graph`,
      `2D Chart`, `Code` sandbox, `Media` Video/Audio+Spectrum/Image, `Swarm` 25K GPU + `.OBJ/.STL/.GLB` + 3D Labels)
      with live parameter sliders, Explode 0–100%, Laser Cross-Section X/Y/Z slicer, Part Tree isolation, numbered
      breakdown leader-line callouts, `⬇ Wire` pull, and `◈ Float` Frameless 3D mode, while preserving `Holo Output`
      100% intact. Built **JARVIS × Agentsar / Spider-Verse 3D Spatial Canvas** (`server/static/assimilis-spatial-stage.js`,
      `assimilis-notes.js`, `assimilis-notes.css`, `assimilis-holo.css`, `assimilis-core.js`, `notes.html`, `sw.js`,
      `service_worker.js`, `hud_panels.py` `media="cad"`): infinite receding 3D perspective floor grid, velocity-reactive
      Agentsar CMYK dashed 3D orbital rings (`#08B6E8` cyan + `#E81C2E` crimson), floating 3D parallax wireframe panels,
      Kirby-crackle dots, subtle Ben-Day halftone, `3D`/`2D` Spatial Orbit toggle (`Shift+Drag` orbit), per-object
      `Z-Depth` layering (`-240z..+240z`), `12fps` ("On Twos") / `60fps` cadence toggle, and universal JARVIS × Agentsar
      Holo Popup Approach entrance (`.holo-spawn-in` + scanline + CMYK chromatic edge flicker) for EVERY Canvas object
      type (Media, Video, Audio, Image, Web/Tab, Note, Table, Code, CAD, Graphs, Agents), while keeping **Graphite**
      100% quiet flat zero-glow. Verified via `server/tests/test_jarvis_canvas_and_cad.py` + 12 V2 pytest suites and
      live Chromium visual audit across `1280×800`, `1440×900`, and `1920×1080` (0 page errors, 0 overlaps, 0 clipping).

## Holo canvas and voices (owner's order, 2026-11-29)

Shakir: "a more JARVIS hologram futuristic canvas of showing data, generating audio, video streaming browser,
objects, multitasking"; the AI is Assimilis, and JARVIS, Ultron and Roamie are only voice choices.

- [x] **Labels and voices:** the assistant is Assimilis everywhere. JARVIS, Ultron and Roamie are voices only.
  Ultron is the Fish voice used so far (`06cfdb36…`); JARVIS has its own (`e13fa398…`). Old saved settings keep the
  voice the owner hears.
- [x] **Live Browser** (`browser`): a real Chromium tab streamed into the canvas (`server/api/holo_browser.py`).
  - You can click, type, scroll and read it.
  - Agents drive the shared "Agent tab" with the `canvas_browser` tool (`server/hermes-plugins/assimilis_canvas`).
- [x] **Live Data Feed** (`datafeed`):
  - sources: server health, runs, the agents registry, any URL or `/api` path (read by `server/api/holo_data.py`),
    or a wire;
  - shown as: gauge, sparkline, bars, table, globe or graph.
- [x] **Holo 3D Viewer** (`holo3d`): three.js with a hologram shader, built-in scenes, `.glb`/`.gltf`/`.stl`/`.obj`
  models and an explode slider.
- [x] **Sound Lab** (`soundlab`):
  - speech in JARVIS, Ultron or Roamie;
  - built-in effects;
  - described effects (ElevenLabs key);
  - built-in ambient music.
- [x] **Live Stream** (`stream`):
  - screen share, camera, a video or `.m3u8` (hls.js) URL, or YouTube;
  - picture-in-picture and recording.
- [x] **Mission Control** (`mission`): running jobs and every object; tile, cascade, overview, and text arrange
  ("browser left, data feed right").
- [x] **Spatial sound:** the new objects' audio sits where the object is on the canvas.
- [x] **Level of detail:** zoomed far out, or off-screen, the new objects stop drawing.
- [x] **Voice and text arrange:** "arrange browser left, data feed right", "tile everything", "overview" in the
  command bar, the Core, voice and the companion, handled on the device with no AI call.
- [ ] An ElevenLabs key for described sound effects (Waiting on Shakir).

### Realistic holograms (owner's order, 2026-11-29)

Shakir: "I wanted a high quality 3d human body coded up and interactive ... iron man suit, batman bat signal and a bmw
m4", and the hologram skill should work "from a real reference".

- [x] **Hologram engine** (`server/static/assimilis-holo-models.js`): specs an agent can write, in metres.
  - Blended smooth solids are meshed in a web worker.
  - `body` parts are vehicles lofted from side and plan profiles.
  - Beams, emblems and outlines.
  - Built-ins: human body, Iron-style armour, bat signal, M4-class coupé.
- [x] **Coupé from real G82 M4 numbers** (4.794 × 1.887 × 1.393 m, wheelbase 2.857, overhangs 0.86 / 1.077).
  - Details: kidney grille (no badge), headlights, L tail lights, window graphic, darker glass, carbon roof, wheels.
- [x] **Holo 3D viewer:**
  - bloom, hologram material v2, projector floor, callouts, click a part to name it;
  - true-colour mode;
  - view buttons (front / side / rear / top / 3/4);
  - a reference check (`REF ✓` when length, width and height are within 3% of the spec's reference).
- [x] **Agent tool `holo_model`** (hud_display plugin) opens or updates a hologram on the canvas.
  `core_react` no longer advertises its crude model morphs, and `hud_display` points objects to `holo_model`.
- [x] **Skill `assimilis-holo-lab` v2:** the reference-first method, step by step:
  - references and dimensions;
  - photos to numbers;
  - the spec and its `REF ✓` check;
  - compare the views and fix.
  It comes with `server/scripts/holo_preview.mjs`, which renders any spec from four views.
- [ ] Rebuild the Iron-style armour from references, the same way as the coupé (deferred by owner, 2026-11-29).
- [x] Retire the old Holo Output and Holo Forge objects from the Add menu, topbar quick-add, Core, `SOLO_SPECS`,
      `assimilis-tools.json`, `agent_registry.py`, and AI prompts, delete all duplicate legacy hologram files
      (`assimilis-holo-studio.*`, `assimilis-holo-output.*`, `assimilis-cad.js`), and unify the Left Sidebar `Holo`
      tab + smoked-glass open-air mode + Saved Creations vault directly onto the single `Holo 3D` (`holo3d`) engine
      (2026-11-29).

## Agents that are real and hand work to each other (owner's order, 2026-11-29)

Shakir: "All agents should be real. Agents hand work to each other on their own." Part 1 of 3 (part 2: one memory and
one key vault; part 3: sharing models, memory and keys with the phone).

- [x] **Every agent runs for real** (`server/api/agent_runtimes.py`). No more role-play; an agent that cannot run says why
  and what fixes it.
  - **Hermes:** a real Hermes agent with its tools, as an unattended session (approvals are refused, never left waiting).
  - **T3 Code:** Claude Code (`claude -p`, the owner's Claude plan) or Codex (`codex exec`, the ChatGPT plan), headless.
    When one hits its usage limit, the other takes over.
  - **Open Design:** a run on its own daemon (create a project, start a run, wait for it).
  - **Bot HQ:** a team of real Hermes agents working on a shared board, then a Lead agent writes the answer.
  - **OpenCode, Bot Kit, OpenMausBot and Chappa V2:** their own servers, with no role-play fallback.
  - **Companion:** runs on a computer the server cannot reach, so it says so (part 3 connects it).
- [x] **Agent hub** (`server/api/agent_hub.py`): any agent hands work to any other.
  - Runs are saved to disk; a restart marks in-flight runs "interrupted", and they can be retried.
  - Each job has a shared board (notes plus every result) that all its agents read.
  - Limits: 4 levels deep, one agent at most twice in a chain, no ping-pong, 20 runs and 60 minutes per job, 4 jobs at
    once. No approval per handoff (owner's decision).
  - Every run shows live in the Delegation object.
- [x] **One way in for every agent:**
  - Hermes uses its plugin tools `delegate_to_agent`, `check_agent_run`, `post_run_note` and `read_run_notes`. These
    submit once, so the old run-twice bug is gone.
  - Other agents use the `assimilis-hub` MCP server (`server/mcp/assimilis_hub_mcp.py`), which is wired into OpenCode's
    settings and into every Claude Code and Codex run.
- [x] **OpenCode fixed:** delegated jobs run as the `assimilis-hub` agent.
  - That agent may edit files and run commands in its job folder (nothing outside it), so it never stalls on an
    "ask" nobody can answer. Your own OpenCode sessions stay ask-first.
  - Turns are followed until OpenCode is idle, so there is no 120 s cut-off.
- [x] **OpenMausBot fixed:**
  - Its replies are role `bot`, so delegation never saw one before. It now waits for the bot's new reply, never an
    older one.
  - Every bot gets the hub MCP.
- [x] **One memory (part 2, `server/api/memory_hub.py`):**
  - Facts come from the accounts service on the VPS, or from this server where that service is not running. Notes
    come from the vault. Canvas memory comes from the main store.
  - All three are recalled into every agent's task, and what each agent did is recorded.
  - Agents use `recall` / `remember`. Hermes's main-chat memory provider works without the VPS socket.
- [x] **One encrypted key vault (part 2, `server/api/key_vault.py`):**
  - Fernet-encrypted and kept in step with Hermes's `.env`; existing keys are imported.
  - Every agent may read every key, and each read is logged. Only the owner changes keys.
  - MCP servers are added once and reach Hermes, OpenCode, OpenMausBot, Claude Code and Codex.
  - Managed in Settings → Key vault and MCP servers.
- [x] **One model choice for every agent:** Settings → Models for every agent.
  - It uses the one list (`/api/models/all`), grouped by type, with local models marked.
  - What is saved is the model's universal id, which every runtime understands.
- [x] **Ollama usable everywhere:**
  - Live-tested against a stand-in Ollama server: its models are discovered, appear in the one list with a route for
    every agent, a real Hermes call answered from it, and a real hub job ran a Hermes agent on it.
  - T3 Code runs local models through Codex's local mode (Ollama 0.13.4 or newer).
- [x] **Ollama as an option, for the desktop:** the VPS never installs it (owner: "I won't use Ollama on the VPS, I
  just want it to be an option").
  - On a PC, install Ollama from ollama.com. On a Linux machine, `deploy/vps/setup-ollama.sh` sets it up by hand
    (private, light, models sized to the machine).
  - Assimilis connects a running Ollama by itself (`server/api/ollama_local.py`) without changing the default chat
    model.
- [x] **Phone & Desktop sharing + Companion Hub (part 3, `server/api/device_share.py`, `/api/device-share`, 2026-11-29):**
  - OpenMausBot-style QR pairing (`assimilis://pair?...`): 10-minute one-time token (`ashr_pair_*`), 6-digit SAS check
    code, pinned server X25519 + P-256 keys, and prioritized `hosted` / `tailnet` / `lan` / `relay` routes with E2E
    descriptor `{v: 1, k, h, r?}`.
  - Syncs the unified model list (`sync_models`), bidirectional canvas memory via `world_memory.changes` / `merge`
    (`sync_memory`), and key vault + MCP servers in a P-256 ephemeral ECDH + HKDF-SHA256 + AES-256-GCM HPKE-style
    sealed envelope (`sync_keys`, audited in both `key_vault` and `device_share`), plus one-shot `sync_bundle`.
  - **Companion hub jobs:** paired online desktop Companions poll `companion_poll` and return E2EE-sealed results via
    `companion_result`; `agent_runtimes.run_companion` dispatches real hub jobs to them (and raises `AgentUnavailable`
    when offline).
  - Managed in **Settings → Phone & Desktop sharing** (`server/static/assimilis-notes.js`). Verified with
    `server/tests/test_device_share.py` (3/3 pass, 31/31 with `test_agent_hub.py` + `test_phone_link.py`).
- [x] **Live VPS verification (2026-11-29):** verified `memory_hub` on the live `accounts-service` socket (2,770 chars of
  facts + vault + canvas), `key_vault` auto-imported `/root/.hermes/.env` keys, live `agent_hub` delegation to
  OpenCode (`status: done`), OpenDesign socket activation (`HTTP 200`), and OpenMausBot built & ready; installed
  `@openai/codex` (`0.172.0`) alongside existing `claude` (`2.1.323`).
- [x] **Finish-up pass (2026-11-29, branch `fix/finish-up`):**
  - Ran the real app (`start.sh`, throwaway folders) and opened every page in Chromium: World, Core, Bot HQ, Bot Kit,
    Devices, Share, Live map, Login, Hermes UI, Settings, Delegation, Add object, a hologram. No JavaScript errors.
    Open Design, OpenCode and Higgsfield say "not running" when they are not installed (by design).
  - Fixed: Hermes loaded a dependency tree built for another Python into the server (`/api/phone-link` answered 500);
    leftover `/chappa` and `/api/assimilis/chappa/*` routes (503/500) removed; `state_sync` ported to Hermes's storage
    interface (World chats' title, folder and usage reach `state.db` again, with no double counting).
  - Desktop: the runtime build applies the agent's uv overrides (it failed on Pillow); packaging found `NOTICE.md`.
    Built `Assimilis-linux-x86_64.AppImage` here; the desktop e2e passes 33/33, including the full bundled Assimilis
    running on the computer with no server. Windows and Mac installers still need the CI (Waiting on Shakir).
  - Tests: the suite runs serially only (its conftest shares one port and state folder, so `-n` workers collide).
    What still fails on `main` is mostly upstream Hermes WebUI tests for the classic `index.html` page V2 replaced, and
    tests for retired V1 plugins and business kits; none is a regression from this pass.

## The Assimilation Engine (owner's order, 2026-11-30)

The engine assimilates anything, researches AI weekly, and learns from corrections. See
`docs/ASSIMILATION-ENGINE.md`.

- [x] V1's engine brought over (`components/assimilis-engine/`). Its evidence now goes to the data folder, and
      binaries go to REA.
- [x] Agent tools: `assimilate`, `evolution_log`, `evolution_recent`, `evolution_report`. The owner's standing
      corrections start every new chat (plugin `assimilis_evolution`).
- [x] Skills: `assimilation-engine`, `assimilis-evolution`, and REA's `reverse-engineer-anything` (MIT).
- [x] Bug: no Hermes cron job or curator ever ran in V2, because no gateway was started. The server now runs
      Hermes's ticker and curator.
- [x] The evolution jobs: a daily research scan, a nightly corrections review and a weekly report in Notes
      (`Assimilation/Weekly/`).
- [x] REA registered as an MCP server in Hermes (`npx -y rea-agents@7.0.0 mcp`).
- [ ] First real weekly report reviewed by the owner (after the deploy).
- [ ] A Weekly tab in Notes or the Core that shows the latest report (small UI slice).

## Assimilis Link (owner's order, 2026-12-05)

One standard way for every Assimilis to connect: HES (phone), Assimilis Desktop and the Assimilis VPS. Desktop and
VPS stay separate installs (rule 8); the link only lets them message each other and share what each one has.

- [x] **One pairing code for every pair**: the HES pairing JSON from HES > Connect (device token, home network
      first, internet as fallback) links phone ↔ Desktop, phone ↔ VPS and Desktop ↔ VPS. Revoking the device ends the
      link at once. A lending phone shows a code of the same shape. How it works: `docs/ASSIMILIS-LINK.md`.
- [ ] One signed message format over that link, and the Agent Bus peers (`server/api/agent_messenger.py`) moved onto
      it (today the bus still uses its own `asm_bus_` tokens).
- [x] **Shared AI models.** Every install answers an OpenAI-compatible API to linked devices only
      (`/assimilis-api/v1/link/v1`, `server/api/assimilis_link.py`). HES's brain ("My Assimilis") thinks on the paired
      Desktop or VPS; an install pastes another's code in Settings > Assimilis Link and its lent models appear in every
      model picker; a phone lends its on-phone Core with a lend code. The owner picks what each install lends (the
      default model always, plus chosen models; or nothing).
      Limits today: a borrowed model answers text (no tool calls, no images through the link).
- [x] Tests: the link API, lending rules, borrowing and unlinking (`server/tests/test_assimilis_link.py`); HES's
      Link client and the phone's lend path (hes-mobile `test/hes/assimilis_link_test.dart`,
      `test/openai_server_service_test.dart`). Live: HES → Assimilis, Desktop → VPS, phone → Assimilis → device, and a
      revoked link refused.
- [x] A desktop with HES LAN access on no longer opens its whole app to the network: other machines reach only the
      Link, HES and sign-in paths, unless the owner sets an app password.
- [ ] Waiting on Shakir: pair HES build with the new code path on a real phone; link the real Desktop and VPS.

## Packs: Agentsar client delivery (owner's order, 2026-12-06)

A pack is a folder of skills and process notes (an ICM workspace) that ships with Assimilis and any agent can follow.
The first is Agentsar's client-delivery workspace (intake, SRS, proposal, build, handover, support). See
`server/packs/README.md`.

- [x] The pack ships in `server/packs/client-delivery/` (so Desktop and VPS both have it), with `pack.json`.
- [x] Installed on first use into this machine's state folder; updates add new files, never overwrite the owner's.
- [x] Delegation Hub > Board > **New client**: makes the client's folder with the pack's own tool and a card that works
      in it, one stage per run ("Again" runs the next stage once its check passed). `api/packs.py`, `/api/packs`.
- [x] Tests: `server/tests/test_packs.py`.
- [ ] The Library: a screen listing packs, their records (clients) and settings, with install and update.
- [ ] More packs, and packs from the Agentsar store (signed, with the same `pack.json`).

## Assimilis v4.5: V3 refined — Option 2 Lean Core OS (owner's order, 2026-12-12)

V4 was a regression; V3 (this repo) is refined into a lean Core OS instead. Remove bloated bundled Node apps and what
the ICM paper calls useless (redundant orchestration layers, duplicate code); keep Core + World/Canvas + Hermes
(+ WebUI/TUI) + Memory + Coder + Bot HQ (native UI) + Companion/Roamies + HES / Wha Gwan + ICM stage runs. External
studios (Carmic V3, Open Higgsfield, etc.) connect via MCP / External Objects.

- [x] Remove OpenCode and T3 Code. One `coder` agent runs the coding CLI already on the machine (Claude Code, Codex,
      else the Antigravity CLI); `opencode` / `t3code` stay as aliases so saved work still runs. `deploy.sh` disables
      the old `assimilis-code` / `assimilis-t3code` units on the next deploy.
- [x] Remove Open Design the same way. Design work goes to Hermes: `opendesign`, `design` and `designer` resolve to
      `hermes`, the canvas sends design tasks to a "Designer" AI Brain (spawned when none exists), and saved Open
      Design cards load as one. `/design` now opens the World. `deploy.sh` disables the old `assimilis-opendesign`
      units on the next deploy. The Coder card now sends what is wired into it with each task, as OpenCode did.
- [x] **Option 2 strip (2026-12-12):** Remove `components/openmausbot`, `components/botkit`, and the vendored
      `components/all-agents-in-one` source tree (keeping Bot HQ's native UI in `server/static/` and its MIT license in
      `server/static/third_party/ALL-AGENTS-IN-ONE-LICENSE`). Remove `openmausbot` and `botkit` from
      `scripts/build_components.py`, `scripts/bootstrap_local.py` (which now runs any missing `hermes-web` build in the
      background so `start.bat`/`start.ps1` boots in seconds), `agent_registry.py`, UI tabs / `+ Add object` menu, and
      `deploy/vps/deploy.sh` (which disables any old `assimilis-openmausbot` / `assimilis-botkit` units). Keep fallback
      aliases (`openmausbot`/`mausbot`/`botkit` → `hermes`, `openmausbot:*` models → Hermes, `/mausbot*` & `/botkit*` →
      `/world?depth=brain`, saved cards → AI Brain).
- [x] ICM improvements from the paper (Van Clief & McDermott, arXiv:2603.16021), in `server/api/icm_runner.py`. A Board
      card whose folder has numbered stage folders (pack records, ICM workbenches) now runs **one stage per run** with
      **only the files that stage's `## Inputs` declares** (each input's size and estimated tokens logged in
      `.icm/runs.jsonl`; client-delivery stage 01 is ~2.6k tokens instead of the whole folder). Stages that passed with
      unchanged inputs are **skipped**; a stage whose inputs changed after it passed runs again, and only from there. A
      **script check** runs after the stage; a failure sends **only that stage** back once with the reason, a check by a
      person moves the card to Review. Stage runs go **straight to one agent** (`Agent:` in the stage contract, else
      the agent the owner edits least there, else Hermes): the Manager no longer plans or re-summarises them. **Owner
      edits** to an agent's output are diffed, kept in `.icm/edits.jsonl`, remembered in Assimilis memory and counted
      per stage and agent (`GET /api/workbenches/<id>/stages`). The `/delegation` stage nodes show each stage's check.
- [ ] Code cleanup: dead code and duplicate orchestration.
- [ ] Set up on the owner's Windows desktop.

## Later (one at a time, each polished first)
Carmic as optional/agent-driven studio, UWI Academic, Agent Reach. (Quantgent, Vigil AI SOC, and Chappa moved out as separate external products in the Assimilis ecosystem, connectible via External Object / MCP / API, 2026-11-26 / 2026-11-29.)

## Waiting on Shakir
- **Remove the old Open Design include from the VPS nginx site (one time, after the next deploy):** if
  `/etc/nginx/sites-enabled/` still includes `nginx-opendesign.conf` (or `nginx-opencode-8443.conf`), delete those
  `include` lines, then run `nginx -t && systemctl reload nginx`. The files they pointed to are gone from the repo.
- **Coding CLIs for the Coder on the VPS (your Claude and ChatGPT plans):** as root on the VPS, run each of these once:
  - `npm i -g @anthropic-ai/claude-code @openai/codex`
  - `claude` (sign in with your Claude account)
  - `codex login` (sign in with ChatGPT)

  Until then, the Coder answers "no coding CLI could run here" instead of pretending.
- **Deploy 2026-11-26 audit fixes on the VPS:** Run `bash /opt/assimilis/deploy/vps/deploy.sh` as root on the VPS (which pulls `main`, syncs the updated `assimilis-code.service` `WorkingDirectory=/opt/assimilis`, and restarts `assimilis-webui.service` & `assimilis-code.service`), and remove or replace the invalid `ANTHROPIC_API_KEY` in `/root/.hermes/.env` if Anthropic models are desired (auto-routing now fails over cleanly to Google Antigravity OAuth either way).
- Model keys / Antigravity sign-in on the desktop (first run of the desktop app).
- GitHub Actions billing (Settings > Billing & plans), so the Windows and Mac installers can build.
- Sign in on https://elevedenbot.tech and use it: the checks so far are from outside (signed out).
- **Graphite as the default look?** Today the hologram (violet) is what a new browser starts with, as `AGENTS.md`
  says; Graphite is the fourth dot on the Core. To make Graphite the default for everyone who has not chosen, change
  one value: `data-default-look="violet"` to `"graphite"` on `<html>` in `server/static/notes.html`. `AGENTS.md`
  ("The look") would then need the same change in words. Your call.
- **The rest of the Carmic order.** The relayed message ended "...graphite colour and." What came after "and"?
- **Carmic on the server, first time.** The deployment that brings Carmic in runs the old `deploy.sh`, which does not
  build the editor. Run once as root, or tell the agent on the server to: `bash /opt/assimilis/deploy/vps/build-carmic.sh`
  (needs Node.js 20.19+ and the npm registry; it builds as "nobody" in a systemd sandbox). Later deployments do it
  themselves. Not tested on the server from here (no SSH by rule). Until it runs, Carmic's Editor tab says the editor
  is not built; Clips works.
- **Carmic's sandboxed server render.** `render_job.cjs` needs `assimilis-carmic.js` and `assimilis-carmic.css`, the old
  launcher, which were only ever in `/opt/assimilis/webui/static/` on the V1 server and are in no branch. Either copy
  those two files out of the V1 backup into `server/static/` (through git), or say the runner should be changed to use
  the World's own launcher. Editing, saving and exporting in the browser do not need them.
- **Clips extras on a machine.** Face following needs MediaPipe and its face model; word-exact captions need
  faster-whisper and a model on disk (`components/carmic/README.md`, "Clips"). Without them clips still cut, with the
  crop in the centre and approximate word times.
