# Local Agy Handoff — Prompt & Bug List

## Prompt for Local Agy (Copy Everything Below)

You are working on Assimilis V2 in `/opt/assimilis` (branch `main`, latest commit `4f14d0eaf`). Read `/opt/assimilis/AGENTS.md` and `/opt/assimilis/docs/PLAN.md` first and follow every rule strictly (keep the repo small, no secrets in git, same code for Desktop & VPS, never re-add retired V1 enterprise apps).

Architecture locked by owner (Shakir):
- 4-Pillar Object Taxonomy:
  1. Agent Objects (ONLY 8 real agents: Hermes, OpenCode, T3 Code, Bot HQ, OpenMausBot, Bot Kit, Open Design, Companion)
  2. Tool Objects (Carmic, Open Higgsfield, VoiceStudio, OpenWhispr, Cap, Agent Reach, Holo Studio, Holo Output + canvas compute/data tools)
  3. System Objects (Wha Gwan Communication Center, Assimilis Memory, Chappa security mode, HES, UWI Academic, Hermes WebUI + OS substrate)
  4. External Objects (standalone apps connected from outside via `/api/world/external`: Quantgent, Vigil AI SOC, external CRMs/ERPs)
- Voice: Fish Audio is configured locally as default TTS (voice `06cfdb3653a4496983d6ad77f98cc184`, model `s2.1-pro-free`). Never commit API keys.

Your task: Audit and fix the bugs and rough edges listed below, verify every fix in a real browser (1280x800 and 1440x900) and with pytest (`PYTHONPATH=/opt/assimilis/server /opt/assimilis/webui/.venv/bin/pytest -q ...`), restart `assimilis-webui.service`, commit cleanly, and push to `origin/main` and `origin/v2`.

---

## Bugs, Errors & Rough Edges to Fix

### 1. GUI Overlaps & Visual Verification
- **Bottom-right overlap in Assimilis World & Core:** `.aw-command`, `.aw-hud` (Zoom/Depth rail), `.aw-roamie-dock`, `.rec-dock`, and Core bottom-right cards (`#awCoreSay`, `.core-card`) overlapped on 1280px–1560px screens. An initial CSS fix was pushed in `4f14d0eaf` (`server/static/assimilis-notes.css`), but it has NOT been visually verified in a live signed-in browser yet. Open Assimilis Core and Canvas at 1280px, 1440px, and 1920px (Dark + Graphite themes, sidebar open & closed) and fix any remaining overlapping UI elements.
- **Stale browser/SW cache after deploys:** Service worker / static query versioning (`?v=0.50.63`) required manual hard-refresh (`Ctrl+Shift+R`) for updated CSS, `assimilis-plugins.json`, and sidebar group migrations to show up. Ensure SW updates activate cleanly and cache-bust reliably.

### 2. OpenCode Agent Bugs & UX
- **Wrong default workspace directory:** OpenCode (`assimilis-code.service`, port `7458/7459`) opened sessions in `/var/lib/assimilis-code/.local` instead of `/opt/assimilis`, so asking OpenCode to edit Assimilis code couldn't see the repo. Configure OpenCode's default project/working directory cleanly.
- **Live thoughts / reasoning timing in OpenCode:** `server/api/assimilis_provider.py` now streams live text tokens and emits `reasoning_content` to OpenCode (`reasoning: true` in `opencode_proxy.py`), verified with real `reasoning` parts. However, because `agy --output-format stream-json` flushes `thinking` to `transcript.jsonl` at step completion rather than mid-step stdout deltas, OpenCode shows the Thinking block once the step finishes rather than streaming thoughts word-by-word while thinking. Check if `agy` ACP mode or another provider path can stream thoughts mid-step, or show a clear thinking status indicator during long turns.
- **Legacy broken OpenCode sessions:** Older OpenCode sessions saved before `assimilis-embedding` was removed still point at `google/gemini-embedding-2` (returns empty text) or `@gemini:gemini-4-hydrogen` (Google AI Studio 503/429 rate-limited).

### 3. Model Routing & Provider Errors
- **Invalid Anthropic key breaking `auto` routing:** `ANTHROPIC_API_KEY` in `/root/.hermes/.env` currently returns `HTTP 401: invalid x-api-key`. Because `server/api/model_router.py` picks `@anthropic:claude-haiku-5-5` for `auto:fast`, calling `assimilis-text/auto` fails with Anthropic 401 instead of routing to working Google Antigravity (OAuth) (configured in `/root/.hermes/config.yaml` as default). Fix `model_router.py` to respect the working default provider (`Google Antigravity (OAuth)`) and fall back cleanly when a provider returns 401/429/503 instead of returning an error string as HTTP 200.
- **Google AI Studio `gemini-4-hydrogen` 503 / 429:** Upstream Google AI Studio is rate-limiting/overloading `gemini-4-hydrogen` (~18h cooldown). `assimilis_provider.py` now fails fast (`_auto_recovery_cycles = 0`, `_api_max_retries = 1`), but when an upstream returns 401/429/503 inside `AIAgent.run_conversation()`, Hermes still returns the error text as HTTP 200 `final_response` instead of an OpenAI HTTP 503/429 error payload (or automatic fallback to Antigravity).
- **`hermes_cli` catalog warning:** Verify live catalog refresh inside `assimilis-webui.service` loads all providers cleanly without hitting the 4.0s fallback timeout.

### 4. Pre-existing Failing Unit Tests to Reconcile
- `server/tests/test_model_pickers.py::test_the_owners_local_engine_is_listed_and_named` (expects `runs` without `openmausbot` key).
- `server/tests/test_model_pickers.py::test_a_speech_model_runs_from_every_chat_picker` (checks old regex in `assimilis-notes.js`).
- `server/tests/test_model_router.py::test_the_automatic_pick_for_every_task` (expects Anthropic fallback when `speech:edge` is now available for audio).

### 5. Environment & Remaining Polish
- Do NOT commit or delete untracked local folders: `webui/` (contains `webui/.venv/bin/pytest`), `state/`, `components/local-stt/`, `controlplane/canvas_router.py`.
- Occasional 0-byte `.git/index.lock` in `/opt/assimilis/.git/` — check no git process is running before removing.
- Carmic server render (`components/carmic/render_job.cjs`) still needs V1 launcher files or refactor to World's launcher (browser export works).
- Desktop installers (`desktop/`) need GitHub Actions billing or a local Mac build.
