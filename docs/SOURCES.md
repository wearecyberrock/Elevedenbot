# What V2 takes, and from where

V1 = this repo's old `main` (branch `assimilis-v1` after the switch). Update this file whenever something is copied.
"Status" is `planned` until the copy is committed.

## From Assimilis V1

| V2 part | V1 path | Status |
|---|---|---|
| Hermes engine core | `webui/` → `server/` (minus business-app modules, tests, docs, Docker/Nix) | copied |
| Antigravity runner | `webui/api/antigravity_stream.py` | copied |
| Login, accounts, multi-client layer (`/account`), model sharing | `controlplane/` (all of it except the Sekki/Chappa services, episode pilot, `deploy_live.sh` and generated `graphify-out/`), `runtime/` | copied |
| Assimilis TUI | `ElevEden Platform/eden-agent/ui-tui` → `hermes-agent/ui-tui` (with the whole agent) | copied |
| The Core | `webui/static/assimilis-core.js` | copied |
| Jarvis engine (voice, arc reactor, charts) | `webui/static/assimilis-jarvis.js` | copied |
| Shell / modular tabs | `webui/static/assimilis-shell.js`, `assimilis-shell.css` | copied |
| Canvas | `webui/static/assimilis-notes.js` (canvas parts only), `assimilis-notes.css`, `webui/api/world_canvas.py` | copied |
| Voice | `webui/api/world_voice.py`, `local_tts.py`, `world_speech_api.py` | copied |
| Memory | `controlplane/assimilis_memory.py`, `memory_*.py`, `notes_recall.py`, `notes_directives.py`, `webui/api/world_memory.py`, `world_vault.py` | copied |
| Graphify | `controlplane/graphify_memory_adapter.py` (not `graphify-out/`, which is generated) | copied |
| Hermes memory plugin | `controlplane/hermes_plugins/assimilis/` | copied |
| Vault seed | `assimilis-memory/`, `assimilis-vault/` (same names, so V1 paths still work) | copied |
| HES | `organelle/hes/`, `controlplane/hes_api.py`, `assimilis_hes.py`, `hes_gmail.py`, `hes_push.py` | copied (page not yet) |
| Wha Gwan | `organelle/channels/wahgwan/`, `controlplane/wahgwan_*.py` | copied (page not yet) |
| Desktop shell | `components/assimilis-desktop/` → `desktop/` | copied |
| Brand | `webui/static/brand/` (logo only, no eye or mascot) | copied |
| OpenCode web proxy & systemd unit **(removed 2026-12-12, owner decision; code and its LICENSE left the repo together)** | `webui/api/opencode_proxy.py`, `webui/deployment/assimilis-code/` → `server/api/opencode_proxy.py`, `server/deployment/assimilis-code/` (extended in V2 for full `/opencode/` web app proxy + Core model sync) | copied |
| Open Design deployment & proxy **(removed 2026-12-12, owner decision)** | `webui/deployment/assimilis-opendesign/` → `server/deployment/assimilis-opendesign/` (paths updated to `server/deployment/`), plus V2 `server/api/opendesign_proxy.py` (full `/design/` reverse proxy behind Assimilis's one login, VPS socket + Desktop auto-spawn, zero `/api/*` collision) | copied |
| Open Higgsfield (full source, deployment & proxy) | `components/open-higgsfield/` → `components/open-higgsfield/` (source only, no `node_modules`/`.next`), `webui/deployment/assimilis-open-higgsfield/` → `server/deployment/assimilis-open-higgsfield/` (paths updated to `server/deployment/`), `webui/api/open_higgsfield/` → `server/api/open_higgsfield/` (extended in V2 for auto-enable, Desktop auto-spawn, `/assimilis/higgsfield` & CSRF bridge) | copied |
| Bot HQ / All Agents in One (full source, UI & server state) | `components/all-agents-in-one/` → `components/all-agents-in-one/` (MIT `LICENSE` & `THIRD_PARTY_NOTICES.md` untouched, no `node_modules`), plus `server/static/bothq.html`, `bothq-app.js`, `vendor/all-agents-in-one/`, and `server/api/world_bothq.py` (behind Assimilis's one login, unified `/api/models/all`) | copied |
| Carmic: the tool (owner's order, 2026-11-23) | `components/carmic/adapter.mjs`, `carmic.py`, `tool_backend.py`, `render_job.cjs`, `README.md`, `README-render.md`, `SOURCE.md`, `SHA256.json` → `components/carmic/` (same folder name: tests look it up by path). V2 changes: two paths (`render_job.cjs` `STATIC`, `tool_backend.py` `production.py`) and a V2 section at the top of `README.md` | copied |
| Carmic: notice and licences, untouched | `components/carmic/PROPRIETARY-NOTICE.txt`, `components/carmic/THIRD_PARTY_NOTICES/` (33 files) → `components/carmic/` | copied |
| Carmic: the editor's source | `components/carmic/build/` (`index.html`, `package.json`, `package-lock.json`, `vite.config.ts`, `src/`, `public/fonts/` with their OFL texts) → `components/carmic/build/`. V2 change: Graphite tokens in `src/style.css` | copied |
| Carmic: its tests | `components/carmic/tests/adapter-regressions.cjs`, `boundaries.cjs`, `lifecycle.cjs`, `limits.cjs`, `native.cjs`, `test_cli.py`, `test_render_job.cjs`, `test_tool_backend.py` → `components/carmic/tests/` | copied |
| Carmic: engine side (long export, clips) | `webui/api/world_carmic_export.py`, `world_clips.py`, `world_clips_worker.py` → `server/api/` (their routes were already in `server/api/routes.py`). V2 change: `world_clips.py` also finds the caption font in the editor's source, for a machine that has not built the editor yet | copied |
| Carmic: engine tests | `webui/tests/test_carmic_limits.py`, `test_world_carmic_export.py`, `test_world_clips.py` → `server/tests/` (unchanged). `test_assimilis_carmic.cjs` and `test_world_carmic_lease.py` came with stage 1; the first is rewritten for V2 (it read a server-only file) | copied |
| Carmic: the screen (Editor and Clips tabs, the editor lease, clips to Vault and canvas) | already in `webui/static/assimilis-notes.js` → `server/static/assimilis-notes.js` (came with the canvas in stage 1; the Carmic lines are V1's) | copied |
| Assimilation engine (owner's order, 2026-11-30) | `components/assimilis-engine/` (`engine.mjs`, `lib/digest.mjs`, `lib/sitecopy.mjs`, tests, fixtures, `README.md`, `PLAN.md`) → `components/assimilis-engine/`. V2 changes: evidence goes to `$ASSIMILIS_HOME/assimilation/` instead of the repo, binaries go to the REA MCP, `--json` output. Its V1 `skill/assimilation-plus` is replaced by the Hermes skill `assimilation-engine` | copied |
| Engine licence and scan checks | `ElevEden Platform/anansi/lib/license.mjs`, `scan.mjs` (unchanged) and the licence policy from `util.mjs` → `components/assimilis-engine/lib/` | copied |
| REA skill (MIT, morluto/rea) | `rea/.agents/skills/reverse-engineer-anything/` (`SKILL.md`, `references/`) and `rea/LICENSE` → `hermes-agent/skills/software-development/reverse-engineer-anything/`. V2 change: short description and credits in the frontmatter (Hermes's skill rules). REA itself is not copied: Hermes runs `npx -y rea-agents@7.0.0 mcp` | copied |
| ICM Architect skill (MIT, wearecyberrock/icm-architect @ 8bc2f56) | `SKILL.md`, `LICENSE`, `references/`, `assets/templates/`, `scripts/` → `hermes-agent/skills/autonomous-ai-agents/icm-architect/`. V2 changes: short description, credits and Hermes metadata in the frontmatter, a "When to Use" section, `README.md` left out (Hermes's skill rules). Every Delegation Hub Board card's folder is built as an ICM workspace (`server/api/delegation_board.py`) | copied |
| Agentsar client-delivery pack (owner's order, 2026-12-06; agentsar @ ccd1413) | `wearecyberrock/agentsar` `business/client-delivery/` (all of it but client folders) → `server/packs/client-delivery/`, plus `pack.json`. Its `_tools/index.py` and `links.py` are icm-architect's (MIT, licence kept as `_tools/LICENSE-icm-architect`). Edit it in agentsar first, then copy here | copied |

## From other repos

| V2 part | Repo | Licence | Status |
|---|---|---|---|
| Hologram media panels, `hud_display` Hermes plugin, STOP/approvals, ElevenLabs, GPU worker | `wearecyberrock/jarvis_ai` | MIT | copied (`server/static/assimilis-holo.*`, `server/hermes-plugins/hud_display`, `server/gpu-worker`) |
| Roamies (full) | `wearecyberrock/clean-r-2` | MIT | copied (`roamies/`) |
| three.js `0.187.0` (+ OrbitControls, GLTF/STL/OBJ loaders) for the Holo 3D Viewer | npm `three` (`mrdoob/three.js`) | MIT | bundled into one ES module `server/static/vendor/three-0.187.0/holo3d.bundle.min.js` (licence and rebuild steps beside it) |
| hls.js `1.7.4` for Live Stream objects | npm `hls.js` (`video-dev/hls.js`) | Apache-2.0 | `server/static/vendor/hls-1.7.4/hls.light.min.js`, unchanged (licence beside it) |
| Carmic standalone studio (extracted in V3 Slice 4) | `wearecyberrock/carmic` | Proprietary + third-party notices in `wearecyberrock/carmic` | extracted out of `components/carmic/` to standalone private repo `wearecyberrock/carmic` (commit `8ec97ed`); connects to Assimilis externally |
| Open Higgsfield standalone studio (extracted in V3 Slice 4) | `wearecyberrock/open-higgsfield` | Upstream notices in `wearecyberrock/open-higgsfield` | removed vendored `components/open-higgsfield/`; connects to Assimilis externally via `/higgsfield` proxy / External Object |
| Hermes Agent `v0.23.3` (`caafe538`) | `NousResearch/hermes-agent` | MIT | upgraded in `hermes-agent/` (2026-11-23) with Assimilis TUI, OpenRouter key setup, and `tools/assimilis_world_tool.py` preserved (`hermes-agent/VENDORED.md`) |
| Hermes Bot Kit (`grokbot-override`, `computer-viewer/vendor/novnc-rfb.mjs`, `texting-style`, `email-drafts`, `remote-cua` + `dashboard/`, `slack-http`, `slack-check`, `slack-connect`) | `thomasbek3/hermes-bot-kit` | MIT & Apache-2.0 | real `grokbot-override` React GUI + noVNC viewer imported into `components/botkit/` (all `LICENSE-*` and `NOTICE*.md` files preserved untouched, built into `server/static/botkit-real/` by `components/botkit/build.sh` / `deploy/vps/build-botkit.sh`); Hermes plugins + dashboard plugins in `server/hermes-plugins/` |
| OpenMausBot (`v0.1.180`, commit `4a229160cb72`) | `wearecyberrock/OpenMausBot` (fork of `milind-soni/OpenMausBot`) | Apache-2.0 (plus `third_party/*/LICENSE` & `NOTICE` preserved untouched) | pure open-source edition imported into `components/openmausbot/` (`enterprise/`, `docs/` media, tests, and build outputs excluded; built from source via `components/openmausbot/build.sh` & `deploy/vps/build-openmausbot.sh`; proxied at `/mausbot/*` behind Assimilis's one login via `server/api/openmausbot_proxy.py`) |
| OpenCode (`v2.3.0`, commit `77b26fdebd1a`) **(removed 2026-12-12, owner decision; code and its LICENSE left the repo together)** | `wearecyberrock/opencode` (`dev`) | MIT (`components/opencode/LICENSE` preserved untouched) | pinned shallow git submodule at `components/opencode/`, built from source via `deploy/vps/build-opencode.sh` into both VPS & Desktop runtime (`server/api/opencode_proxy.py` prefers bundled binary) |
| Open Design (`v0.27.2`, commit `59e4f2ae85de`) **(removed 2026-12-12, owner decision; code and its LICENSE left the repo together)** | `wearecyberrock/open-design` (`main`) | Apache-2.0 (`components/opendesign/LICENSE` preserved untouched) | pinned shallow git submodule at `components/opendesign/`, built from source via `deploy/vps/build-opendesign.sh` into both VPS & Desktop runtime (`server/api/opendesign_proxy.py` launches daemon via Electron Node on Desktop) |
| T3 Code (`v0.1.12`, commit `23057ddd0d6e`) **(removed 2026-12-12, owner decision; code and its LICENSE left the repo together)** | `wearecyberrock/t3code` (fork of `pingdotgg/t3code`, `main`) | MIT (`components/t3code/LICENSE` & `server/deployment/assimilis-t3code/LICENSE` preserved untouched) | pinned shallow git submodule at `components/t3code/`, built from source via `deploy/vps/build-t3code.sh` into both VPS & Desktop runtime (`server/api/t3code_proxy.py` launches bundled `apps/server/dist/bin.mjs` via Electron Node on Desktop with server-side bearer auth) |
| Agent skills & CLIs (`agent-browser`, `hyperframes`, `claude-seo`, `Claude-BugHunter`, `ffmpeg-skill`, `instagram-agent-skill`, `claude-animated-shorts`, `claude-animation-skills`, `line-art-animation`) | `wearecyberrock/*` forks (9 repos) | MIT / Apache-2.0 / upstream licences | installed on-machine into Hermes (`/root/.hermes/skills`) & Antigravity (`/root/.gemini/config/skills`), plus global CLIs `agent-browser` and `hyperframes` (not vendored into git) |

## Deliberately left in V1

Business apps (OpenProject, Superset, Chatwoot, Cal.com, AppFlowy, ERPNext, Frappe, HRMS, Open Notebook, OpenSEO,
VoiceStudio, Cap), `ElevEden Platform/`, `rea/`, `hackingtools/`, `Yden Restore/`, `EDEN NODE PROJECT/`,
`webui/deployment/assimilis-real-apps/`, and every `world_*` module for a business app.

Carmic, left in V1 on purpose: the built editor (`webui/static/carmic/`, built by `components/carmic/build.sh` instead)
and its hash list `components/carmic/BUILD-SHA256.json`; the server-only checks `components/carmic/tests/render.cjs`,
`runtime_regressions.cjs`, `lease_browser.cjs`, `native_handlers.py`, `build-render.sh`, `verify_render.py`; and the
browser end-to-end scripts `tests/browser_carmic_editor_e2e.mjs` and `tests/browser_carmic_clips_e2e.mjs` (they drive
V1's navbar). The old launcher `assimilis-carmic.js` / `.css` was never in git (see `docs/PLAN.md`, Waiting on Shakir).
