# HES handoff (branch `feat/hes`)

This was built on Shak's PC (Windows + WSL) and pushed so that the Claude on the VPS can finish it. Shak's own words are in `reference/PROMPTS.md`, next to the original workbook and the timetable. The approved design is `PLAN.md` (stat tree, ranks, questionnaire, quests, modules, sensors, adaptive detectors, privacy, verification); `README.md` is the code contract. Nothing is merged or deployed.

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

## Still to do on the VPS
1. **Write `organelle/hes/tests/`.** The core agent stopped at its usage limit before writing them. The deploy gate already runs `python3 -m unittest discover -s organelle/hes/tests -t organelle -p 'test_*.py'`, so the directory must exist and pass. Cover what the plan's Verification section lists:
   - `test_tree_ranks`: ranks, XP curve, AP, Total Power, class
   - `test_onboarding`:
     - stats stay in 0–20 at Level 1
     - declining faith gives Purpose and no faith quests
     - an injury caps difficulty
     - students get the school modules
   - `test_missions`: push-ups ramp from 20 to 100, the wake check, implausible values ask for confirmation
   - `test_modules`: caps, locked fields, disable vs delete, abstain streaks
   - `test_ops`: the soda tracker, `split_reply` always strips (including unterminated blocks)
   - `test_engine`, `test_adaptive`, `test_sleep`, `test_writing` (Patois not penalised), `test_ai_dependency`, `test_parse`
   - `test_store`: isolation, staff and disabled users refused, file mode 0600, export and delete
2. **Review three patches the core agent was about to make when it stopped:**
   - a duplicate check between sensor and explicit events (e.g. inferred vs logged sleep);
   - pending level-up pings;
   - the mission scan filter.
3. **Run the puppeteer suites:** `node --test webui/tests/test_hes_ui.cjs webui/tests/test_assimilis_shell.cjs`. They could not run locally because puppeteer isn't installed.
4. **Check `split_reply`** with an unterminated ```` ```hes ```` block.
5. **Gate check:** `controlplane/deploy_live.sh --check origin/feat/hes`.

## Deploy (only with Shak's go-ahead)
1. Merge `feat/hes` into `main`. No force-push.
2. Check that `/opt/assimilis` is clean, then run `deploy_live.sh`.
3. Run `nginx -t && systemctl reload nginx`. `deploy_live.sh` does not reload nginx.
4. Add `Environment=ASSIMILIS_HES=1` in an `assimilis-accounts.service.d` drop-in, then restart `assimilis-accounts`. Also restart `assimilis-owner-agent`.
5. Install `/usr/local/bin/assimilis-hes`, either by re-running `organelle/channels/wahgwan/link/install.sh` or with the two lines it adds.
6. Open Tools → HES, run the questionnaire, then try these in WhatsApp self-chat: `hes status`, `did 20 pushups`, "I'm going to stop drinking soda".
