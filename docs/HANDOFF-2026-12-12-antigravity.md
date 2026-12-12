# Handoff to Antigravity: Assimilis v4.5 (2026-12-12)

From: Claude Code (cloud session). To: Antigravity, working on the owner's Windows PC.
Repo: `wearecyberrock/Elevedenbot`, branch `main` at `ec017eea7` or later. Read `AGENTS.md` first: its rules apply.

## 1. Where things stand

The owner judged the separate V4 rebuild (`wearecyberrock/assimilis-v4`) a regression and chose to refine Assimilis
V3 instead. That refined V3 is now `main` and is called **Assimilis v4.5**. Do not work in `assimilis-v4`.

What v4.5 changed (all on `main`, PR wearecyberrock/Elevedenbot#142, merged):

| Change | Where | Notes |
|---|---|---|
| OpenCode and T3 Code removed | `server/api/agent_runtimes.py` (`run_coding_cli`), `agent_registry.py` | One `coder` agent runs the coding CLI on the machine: Claude Code, else Codex, else the Antigravity CLI. `opencode` / `t3code` are aliases of `coder`. `/coder`, `/opencode`, `/t3code` redirect to `/world?solo=coder`. |
| Open Design removed | `agent_registry.py` (aliases), `agent_delegation.py`, `static/assimilis-notes.js` | Design work goes to Hermes. `opendesign`, `design`, `designer` resolve to `hermes`. On the canvas a design task goes to a "Designer" AI Brain (`spawnDesignerBrain`); saved Open Design cards load as one. `/design` redirects to `/world?depth=brain`. |
| Option 2 strip: OpenMausBot, Bot Kit, and vendored `components/all-agents-in-one` removed | `scripts/build_components.py`, `scripts/bootstrap_local.py`, `agent_registry.py`, `agent_runtimes.py`, `routes.py`, `static/assimilis-shell.js`, `static/assimilis-notes.js`, `deploy/vps/deploy.sh` | Removed `components/openmausbot`, `components/botkit`, `components/all-agents-in-one`, their proxies, and startup Node builds (`bootstrap_local.py` also defaults `hermes-web` builds to background so Windows boots in seconds). Fallback aliases (`openmausbot`/`mausbot`/`botkit` → `hermes`, `openmausbot:*` models → Hermes, `/mausbot*` & `/botkit*` → `/world?depth=brain`, saved cards → AI Brain) keep old boards/canvases working cleanly. Bot HQ's native UI (`server/static/bothq*`, `vendor/all-agents-in-one/`, `ALL-AGENTS-IN-ONE-LICENSE`) stays intact. |
| Agent cards send wired context | `static/assimilis-notes.js` (delegate branch for `type === 'app'`) | Objects wired into the Coder card go with the task as `context`. |
| ICM stage runs | new `server/api/icm_runner.py`, `delegation_board.py` | From the ICM paper (Van Clief & McDermott, arXiv:2603.16021). Board cards whose folder has `NN_stage/` folders run one stage per run with only the files the stage's `## Inputs` names; passed stages with unchanged inputs are skipped; a failed script check re-runs only that stage once; a person's check moves the card to Review; owner edits to agent output are diffed into `.icm/edits.jsonl`, saved to memory, and counted per stage/agent to pick who runs a stage. `GET /api/workbenches/<id>/stages`. Tests: `server/tests/test_icm_runner.py`. |
| Name and version | `server/api/routes.py` (`_assimilis_runtime_info`), README, `AGENTS.md`, `docs/PLAN.md` | Badge reads `V4.5 · …`. |

Kept on purpose (owner, Option 2 Lean Core OS): Core + World/Canvas + Hermes (+ WebUI/TUI), Memory (Obsidian vault /
Graphify / Supermemory), Coder (Claude Code / Codex / Antigravity CLI), Bot HQ (native UI), Roamies/Companion, HES,
Wha Gwan, ICM stage runs, and the small free tools (UWI Academic, Cap, OpenWhispr, Agent Reach, VoiceStudio). External
studios (Carmic V3, Open Higgsfield, etc.) connect via MCP / External Objects only.

## 2. Your tasks, in order

### Task A: set v4.5 up on the owner's Windows desktop (the owner asked for this)

1. Pull: `git fetch origin && git checkout main && git reset --hard origin/main` (save unfinished local work on a branch
   first). An older clone may still have `components/opencode`, `components/t3code`, `components/opendesign`,
   `components/openmausbot`, `components/botkit`, `components/all-agents-in-one` as untracked leftovers (build outputs,
   `node_modules`): delete those folders.
2. Run `start.bat` (or `start.ps1`) from the repo root. It reuses `.venv`, syncs plugins/skills, launches
   `controlplane` + `server/server.py` immediately without blocking on Node builds (any missing `hermes-web` build runs
   in the background), keeps state in `data/`, and serves `http://127.0.0.1:8780/world`.
3. Check in the browser: the World loads; the badge says `V4.5`; the tab bar is Assimilis, Canvas, Memory, Bot HQ, Coder,
   Higgsfield, Hermes UI, Carmic (no Open Design, OpenMausBot, or Bot Kit); `+ Add object` → Coder makes a card named
   "Coder"; a task sent from it runs Claude Code / Codex / Antigravity CLI (whichever is installed and signed in) or
   says plainly that none could run.
4. Wire the MCP server into Antigravity (`server/mcp_server.py`, stdio) as `AGENTS.md` describes.
5. Report what worked and what did not, with the exact error text. Known Windows history: `docs/WINDOWS-DESKTOP-FIX-PLAN.md`
   (model selection P0, boot time, `pm.sync_venv` `EINVAL`). Check those again on v4.5 rather than assuming them fixed.

### Task B: release tag

`v4.5.0` was created and pushed pointing at `75870c636`. After this Option 2 strip merges to `main`, cut `v4.5.1` (or move `v4.5.0`) on `origin/main` so the build badge reflects the lean Option 2 release.

### Task C: VPS (owner runs it, or tells the agent on the server to)

Agents never SSH/SCP to the server (`AGENTS.md` rule 10). On the VPS: `bash /opt/assimilis/deploy/vps/deploy.sh`. It
disables the old `assimilis-code`, `assimilis-t3code`, `assimilis-opendesign`, `assimilis-openmausbot`, and
`assimilis-botkit` units by itself. After it, if the nginx site still has `include` lines for `nginx-opendesign.conf`
or `nginx-opencode-8443.conf`, delete them and run `nginx -t && systemctl reload nginx` (also under "Waiting on Shakir"
in `docs/PLAN.md`).

### Task D: code cleanup (the last unticked item of the v4.5 section in `docs/PLAN.md`)

Work on a branch, open a PR, keep each step small. Compare every test run with `docs/TEST-BASELINE-v4.5.txt`: a change
is clean when it adds no line to that list.

1. **Stale tests for files that are gone** (collection errors): `test_business_kits.py`, `test_object_world_business.py`,
   `test_world_business_agents.py` (they read `static/assimilis-business-kits.json` / `assimilis-business-agents.json`,
   purged in `6afd12525`), `test_carmic_editor_shell.py`, `test_graphite_look.py`, `test_world_team_jobs.py`,
   `test_world_third_party_skills.py`. For each: if the feature was removed on purpose, delete the test; if a file it
   needs was lost by mistake, restore it from git history.
2. **Largest failing groups** (count of failing tests): `test_issue5720_reasoning_owner` 24, `test_compressed_idle_resume`
   20, `test_issue7237_round8_review_findings` 14, `test_gateway_yolo_webui_compat` 13, `test_sprint20` 12,
   `test_update_stash_recovery` 10, `test_issue4771_local_approval_regression` 10, `test_update_banner_fixes` 9,
   `test_pwa_manifest_sw` 9, `test_world_plugins` 8, `test_sprint20b` 8, `test_assimilation_engine` 7 (+7 setup errors).
   Most come from the upstream hermes-webui fork drifting against Assimilis changes. Decide per group: real bug (fix
   the code) or obsolete assertion (fix or delete the test, and say why in the commit).
3. **Known drifted assertions** seen in this work: `test_world_agent_delegation::test_spawn_menu_groups_all_agents…`
   (spawn menu wording), `test_openmausbot_and_unified_models::test_agent_registry_separates_all_agents_by_type`
   (expects `carmic`/`higgsfield` in the tool pillar; the registry has `voicestudio, openwhispr, cap, agent-reach`),
   `test_object_world_tools` (4), `test_desktop_buddy` (2), `test_world_instances::test_the_add_menu_always_makes_a_new_instance`.
4. **Duplicate orchestration** (what the ICM paper calls a useless layer): the model layers listed in
   `docs/WINDOWS-DESKTOP-FIX-PLAN.md` (`model_catalog.py`, `agent_models.py`, `model_routing.py`, `model_router.py`,
   `providers.py` …) should converge on one source of truth. Plan it in `docs/PLAN.md` before editing; it touches
   every model picker.

## 3. How to test

From `server/` with its venv (`.venv\Scripts\python.exe` on Windows):

- CI's own steps (`.github/workflows/assimilis-tests.yml`):
  `python -m pytest -q -p no:cacheprovider --timeout=120 -o addopts="" tests/test_office_scale_and_subagents.py tests/test_ppu_model_call.py tests/test_hes_gateway_voice.py tests/test_agent_hub.py tests/test_agent_navbar.py tests/test_agent_runtime_revision_guard.py --deselect tests/test_agent_hub.py::test_no_role_play_when_an_agent_cannot_run`,
  then `tests/test_static_js_scope_undef.py`, then `node --test tests/test_hes_static.cjs`.
- ICM and packs: `tests/test_icm_runner.py tests/test_packs.py tests/test_delegation_board.py`.
- Full suite: serial only (about 27 minutes). Do **not** use `pytest -n` (xdist): the suite's shared test server and
  state folder break across workers and you get thousands of false errors.
- Desktop (`desktop/`): `node --test test/*.test.js`. One test (`the Claude path works through the official SDK`) fails
  without `node_modules`; it did before v4.5 too.

## 4. Things to know

- The donor folders, `assimilis-v4` and `assimilis-v1` are read-only references. Copy from them on purpose only, and
  record it in `docs/SOURCES.md`.
- The LICENSE files of OpenCode, T3 Code and Open Design left with their code. Never edit or delete the LICENSE/NOTICE of
  code that is still here.
- Not merged and still waiting on the owner: carmic-v2 branch `feat/agentsar-reel-pack`. Do not merge it unasked.
- Report honestly: what you ran, what passed, what you did not check, and what the owner must do.
