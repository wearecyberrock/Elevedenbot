# HES handoff (branch `feat/hes`)

This was built on Shak's PC (Windows + WSL) and pushed so that the Claude on the VPS can finish it. Shak's own words are in `reference/PROMPTS.md`, next to the original workbook and the timetable. The approved design is `PLAN.md` (stat tree, ranks, questionnaire, quests, modules, sensors, adaptive detectors, privacy, verification); `README.md` is the code contract. Nothing is merged or deployed yet.

## Done and verified locally (WSL, Python 3.12, node 18)
- **`organelle/hes/` core** (store, engine, schema, missions, onboarding, parse, adaptive, sensors, agent, built-in modules, abilities, classes, questionnaire). Every module compiles and imports.
  - Smoke test against the real `HesStore`:
    - onboarding gives Level 1, Rank E and a class (e.g. "Battle Mage");
    - daily quests appear ("Wake up by 5:30am", push-ups);
    - `did 20 pushups` is parsed and applied, and normal chat is not parsed;
    - `hes status` renders the text Status Window;
    - an agent `define_tracker` for "No Soda" (abstain_streak) is accepted;
    - `observe`, `tick` and `enabled_users` run.
- **Controlplane wiring:**
  - `hes_api.py` (the `/v1/hes/` routes)
  - `api.py` and `deployment_app.py` (`ASSIMILIS_HES=1` flag and allowlist)
  - `wahgwan_link.py`:
    - passive signals using WhatsApp time, plus the `record_phone_message(at=)` fix
    - `[HES]` loop guard and instant `hes …` commands
    - quick logs, agent context, and stripping and applying the `hes` block (owner and client)
    - web free-text jobs
    - backlog → owner request
    - the 60 s `hes_pass` pings
    - life statements ("I'm going to stop…") no longer get stuck in the system-request approval queue
  - `owner_agent.py` (HES prompt section, `hes_call` spool)
  - `assimilis_hes.py` and the `install.sh` wrapper
  - `deploy_live.sh` (HES tests added to the gate)
- **Tests:** `controlplane/tests/test_hes_link.py` passes 11/11.
- **Baseline check:** the full `controlplane/tests` suite shows the *same* failures as a clean `origin/main` checkout on this PC. Those failures are environmental: no Hermes runtime, no `/run/assimilis-wahgwan-link`, no `runtime/`.
- **Web:**
  - `webui/deployment/hes.{html,css,js}`, the manifest and icons;
  - the Tools menu made generic (`assimilis.js`) plus the `hes` entry in `assimilis-tools.json`;
  - nginx `/hes` blocks and the `app.html` rail link.
  - `webui/tests/test_hes_static.cjs` passes 10/10.

## Finished on the VPS (2026-10-26)
1. **`organelle/hes/tests/`** has 205 tests in 12 files covering the plan's Verification list. `helpers.py` holds the fixed clock (Tuesday 27 Oct 2026, Jamaica), fake users and Shak's timetable.
2. **Bugs the tests found, now fixed:**
   - Sensor writes counted as agent writes (`_authority('sensor')` was `'agent'`):
     - inferred sleep and wake events superseded themselves the moment they were written;
     - the writing, vocabulary and social rollups were refused as "measured by a sensor". That error rolled back the whole hourly tick (no pings, no adaptation) for anyone who consented to writing analysis.
   - Penalty Zone never fired: yesterday's dailies failed after today's set already existed.
   - A doubled yes/no daily (devotion) could never be completed. Penalties now apply to countable trackers only.
   - A relapse logged today still showed yesterday's streak.
   - `query_stats` with a `stats` filter was always refused.
   - `profile()`, `missions()`, undo, confirm, delete and `hes sleep` dropped their announcements (quest upgraded, quest complete, titles) instead of adding them to the Recent feed.
3. **The three patches the core agent left, reviewed and made:**
   - *Sensor and explicit duplicates:* a logged night replaces the inferred one (now that sensor writes work), and a second bed-to-wake log for the same night replaces the first. A nap without times stays separate.
   - *Pending level-up pings:* a pending ping is re-checked every tick and dropped if an undo took the level back. Before, it was sent anyway, as "Lv 2" to someone at Lv 1.
   - *Mission scan filter:* the difficulty detectors read only the last 7 days, and the tick settles yesterday's quests before they run. Before, a failing week from a month earlier could still ease a quest. `_mission_groups` also pre-filters in SQL; on 40 days of history it returns exactly what it did before.
4. **Puppeteer:**
   - `test_hes_ui.cjs` passes 20/20.
   - `test_assimilis_shell.cjs`: the hostile-registry test passes. The first test reads the live web UI on :8790, so it expects `/hes` only after deploy.
5. **`split_reply`** strips unterminated blocks and returns `Unterminated hes block` (see `test_ops`).
6. `test_hes_static.cjs` now expects main's wording for the Tools note ("Live tools open in a new tab…").
7. **Gate check:** `controlplane/deploy_live.sh --check origin/feat/hes` passed on 9fefe530. `test_deploy_live.py` now knows the HES stage.

## Deploy (only with Shak's go-ahead)
1. Merge `feat/hes` into `main`. No force-push.
2. Check that `/opt/assimilis` is clean, then run `deploy_live.sh`.
3. Run `nginx -t && systemctl reload nginx`. `deploy_live.sh` does not reload nginx.
4. Add `Environment=ASSIMILIS_HES=1` in an `assimilis-accounts.service.d` drop-in, then restart `assimilis-accounts`. Also restart `assimilis-owner-agent`.
5. Install `/usr/local/bin/assimilis-hes`, either by re-running `organelle/channels/wahgwan/link/install.sh` or with the two lines it adds.
6. Install a system word list with `apt-get install wamerican`. The VPS has no `/usr/share/dict`, so the writing sensor falls back to the bundled list of about 3,000 words, and everyday words like "met" and "told" count as misspellings.
7. Open Tools → HES, run the questionnaire, then try these in WhatsApp self-chat: `hes status`, `did 20 pushups`, "I'm going to stop drinking soda".
8. Re-run `node --test webui/tests/test_assimilis_shell.cjs`. It should now list `/hes`.
