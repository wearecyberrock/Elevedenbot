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
| OpenCode web proxy & systemd unit | `webui/api/opencode_proxy.py`, `webui/deployment/assimilis-code/` → `server/api/opencode_proxy.py`, `server/deployment/assimilis-code/` (extended in V2 for full `/opencode/` web app proxy + Core model sync) | copied |

## From other repos

| V2 part | Repo | Licence | Status |
|---|---|---|---|
| Hologram media panels, `hud_display` Hermes plugin, STOP/approvals, ElevenLabs, GPU worker | `wearecyberrock/jarvis_ai` | MIT | copied (`server/static/assimilis-holo.*`, `server/hermes-plugins/hud_display`, `server/gpu-worker`) |
| Roamies (full) | `wearecyberrock/clean-r-2` | MIT | copied (`roamies/`) |

## Deliberately left in V1

Business apps (OpenProject, Superset, Chatwoot, Cal.com, AppFlowy, ERPNext, Frappe, HRMS, Open Notebook, OpenSEO,
VoiceStudio, Cap), `ElevEden Platform/`, `rea/`, `hackingtools/`, `Yden Restore/`, `EDEN NODE PROJECT/`,
`webui/deployment/assimilis-real-apps/`, and every `world_*` module for a business app.
