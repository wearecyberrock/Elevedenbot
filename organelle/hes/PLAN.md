# HES: Human Efficiency System, an Assimilis tool

## Context
Shak's manual Excel workbook (`Documents/H.E.S.V2.xlsx`) was the prototype. It had stats graded E to G, plus sleep, money, exercise, achievement, memory and conduct sheets. Updating it by hand doesn't stick. **HES is a new build, starting from zero.** The workbook is only inspiration: its ideas are kept, its flaws are fixed (see below), and no old values are imported.

What HES should be:
- **A manhwa-style "System" inside Assimilis.**
  - The agent logs life events from WhatsApp and the web UI ("I exercised at 6pm").
  - It infers sleep from messaging activity and scores grammar and vocabulary from how the person texts.
- **Game mechanics.** Stats grow from E to SSS and beyond, with quests, abilities, unlocks, rewards and a profile card.
- **Self-evolving.**
  - It adds trackers when the person says "I'm going to stop eating X".
  - It adapts when classes are skipped, sleep is bad or writing gets worse.
  - It adapts to each person through an onboarding questionnaire.
- **Easy to reach.** It opens from the Tools menu like Wha Gwan and installs as an app on PC and laptop.

**User decisions:**
- Read both sides of WhatsApp.
- A few `[HES]` pings a day.
- Gmail money tracking in phase 2.
- For every Assimilis user, opt-in, creator first.
- Start from 0 with a new metric system; improve on the workbook, don't copy it.

## What changes from the workbook
| Workbook | HES |
|---|---|
| Height and weight are hard-coded to grade "C" and added into the totals | They are profile body metrics. They are never graded and never added to anything. |
| Body max is 60 but the others are 50; two different grade scales, one with no "S" | Every stat is on the same 0–100+ scale and uses one rank ladder. |
| Stats are self-rated numbers you type in | Stats come from evidence: events, quests and sensors. The questionnaire only sets a modest start. |
| "Total class" adds up mismatched units | A Level and XP curve. Total Power is the sum of stats. Overall rank comes from Total Power. |
| "Looks" is subjective | Becomes **Presence**, which grows from grooming, posture, fitness and sleep habits. |
| Law tally is a shame counter ("other 300 / 1000") | Becomes an **Integrity** stat. Honest self-reports give a small reward, and redemption quests (make amends, reflect) recover points. |
| Soul and spirit overlap | A clear tree: **Flesh + Spirit**, with Mind/Soul inside Spirit. |

## Where the code lives (verified)
- **Current Assimilis code is only on `origin/main`** (12541c2c). Desktop `main` is 73 commits behind and about 1.6 GB of disk is free, so don't run `git pull`.
  - Use a new sparse worktree on branch `feat/hes` from `origin/main`.
  - Check out only `controlplane/`, `organelle/`, `webui/deployment/`, `webui/static/` and 2 `webui/tests` files (about 12 MB).
- **Accounts service:** `controlplane/api.py` plus `deployment_app.py`, served by waitress on 127.0.0.1:8793.
  - It owns `hub.sqlite3` and runs `LinkService` (`controlplane/wahgwan_link.py`).
  - Its `connect()` is sandbox-blocked, so it can't call an LLM. The LLM runs in:
    - `owner_agent.py` (root: hermes → agy → claude) over `owner.sock`;
    - client `agent_turn` (AssimilisParallel).
- **WhatsApp choke point:** `LinkService.handle_inbound` (around L770).
  - The owner's self-chat goes `self_chat` → `owner_agent('owner_turn')`, which returns plain text.
  - **Bug:** `record_phone_message` isn't passed `at=`, so phone-typed messages get processing time instead of WhatsApp time.
- **Tools menu:** `webui/static/assimilis-tools.json` plus `assimilis.js` `toggleTools()`.
  - L124/126 hardcode Wha Gwan, so they must be generalised.
  - Tool pages are standalone `webui/deployment/*.{html,css,js}` files behind nginx with a strict CSP. No CDNs, so charts are inline SVG.
- **Template for the HES command:** `controlplane/assimilis_send.py` (root command → spool → owner_agent → `owner.sock`).
- **Scheduler:** `LinkService._send_loop` (ticks every 60 s) and `agent_schedules`.

## Stat system (new)
**Tree: Human = Flesh + Spirit, with Mind/Soul part of Spirit.**

- **Flesh**
  - Strength
  - Endurance (stamina)
  - Agility (speed and coordination)
  - Flexibility
  - Combat (fighting fitness)
  - Vitality (sleep, nutrition, health)
  - Presence (grooming, posture)
- **Spirit**
  - **Mind / Soul**
    - Intellect
    - Memory
    - Focus (study time vs doom-scroll; deep work)
    - Communication (writing, vocabulary, conversations)
    - Emotional Balance
    - Social Bond
  - **Spirit core**
    - Willpower (streaks, abstaining, discipline)
    - Integrity
    - Faith / Purpose (shown as **Purpose** if the questionnaire says faith isn't relevant)
    - Growth
- **Skills** (open-ended)
  - Seeded with Math, Coding, Art, School and Combat Technique.
  - The agent or user adds more as modules: hobbies, instruments, languages and so on.
- **Materials**
  - Wealth (savings rate and expense discipline). Comes in phase 2 with Gmail.

**Scale and ranks:**
- **Scale:** 0–100 per stat. "Limit Break" quests raise the cap past 100.
- **Ranks:** E 0–9 · D 10–24 · C 25–39 · B 40–54 · A 55–69 · S 70–84 · SS 85–94 · SSS 95–100 · then EX, National and Monarch above the cap.
- **Starting point:** everyone starts at **Level 1**.
  - The questionnaire sets each stat's starting value between 0 and 20, so a fit beginner starts at D at most. Everything after that must be earned.
  - Stats the questionnaire can't judge (Combat, Memory, Coding) start at 0 and **unassessed** until their assessment quest is done.

**Growth:**
- Evidence events feed stats through module rules.
- Gains shrink as a stat nears its cap: `gain × clamp((cap−v)/60, 0.05, 1)`.
- A stat moves at most ±0.8 a day.
- Flesh stats slowly decay after 7 days without training.

**Level and XP:**
- XP comes from quests and events, on a curve: `xp_to_next = 100 × L^1.5`.
- Each level-up gives **Ability Points (AP)**. AP unlock nodes on ability trees. They never buy raw stats, so stats stay honest.
- **Total Power** = sum of assessed stats. **Overall Rank** = rank of the average stat.
- **Class / archetype** comes from the questionnaire and then evolves with the top stats, for example "Scholar-Warrior" or "Iron Monk". A class change is announced.

## Onboarding questionnaire (adapts HES to each person)
**When it runs:** first open of `/hes`, as a wizard on the web, or as a conversation with the agent on WhatsApp. It takes about 20 questions in 6 groups.

1. **Identity:** display name, pronouns (optional), timezone, one-line "why I'm here" goal.
2. **Schedule:** usual wake and sleep times, commute; classes or work blocks. Shak's timetable is entered here: COMP2130 Mon 10–11 and Wed lab 9–11; COMP2140 Tue and Wed 1–3; FOUN1014 Mon 5pm and Tue 5–6 online.
3. **Body:** exercise frequency; max push-ups, plank and run (all optional); sleep quality; any injury or limits. Limits cap the difficulty of physical quests.
4. **Mind and skills:** study or work hours; hobbies; skills to grow; self-rated focus and doom-scroll habit; reading.
5. **Spirit and values:** whether faith matters (switches Faith ↔ Purpose); habits to quit; habits to start.
6. **System settings:** difficulty (Casual / Hunter / Monarch); pings yes/no and quiet hours; Penalty Zone opt-in; privacy consents (contacts metadata, contacts content, writing analysis).

**What it produces:**
- starting stats (0–20) and the starting class;
- the enabled modules (only relevant ones: no Faith quests if declined, no school modules if not a student);
- the daily quest set with starting difficulty;
- target sleep times derived from the schedule;
- the first goals and abilities trees.

**Re-assessment:** every 30 days or on request. The agent can also suggest changes from data.

## Profile card ("Status Window")
The hero view of `/hes`, in dark "System" UI style with a glow:
- Name, title and class.
- Level with an XP bar, Overall Rank badge, Total Power.
- A radar per branch (Flesh, Mind/Soul, Spirit core, Skills), with rank letters on each stat.
- Equipped titles; unlocked abilities (icons with tooltips); active streaks; AP to spend.
- Today's quest progress; recent unlocks ("New Ability: Early Riser").
- Shareable as a PNG made by canvas, generated locally with no upload. This is a P2 extra.
- WhatsApp `hes status` sends a text version of the same window.

## Missions and quests
**Daily Quest ("Preparation to Become Strong")** is generated each morning from the questionnaire and difficulty:
- Example: *"Wake up by 5:30 and do 100 push-ups."*
- **Progressive overload:** the quest starts at the user's level (for example 20 push-ups) and adds 5–10% weekly when completed, until it reaches 100.
- 100 is the "Hunter" target and an unlockable title. "Monarch" difficulty starts higher.
- **Wake** is checked by first activity at or before the target, or by the morning check-in.
- **Reps** are self-reported. Values outside plausible bounds need a confirmation.

**Other quest types:**
- **weekly:** e.g. 5 of 7 workout days, average sleep ≥ 7 h, all classes attended, 6 h of study.
- **side:** suggestions aimed at the 2 weakest stats.
- **hidden:** shown as "???" until cleared.
- **penalty:** opt-in Penalty Zone; a failed daily doubles the next day.
- **main goals:** long-term, from the questionnaire.
- **plans:** dated study or work slots fitted around the timetable.
- **assessment:** unlocks a stat. Combat: shadowbox, push-ups and plank test, and a self-defence quiz.
- **limit break:** raises a cap.
- **redemption:** recovers Integrity.

**Combat / self-defence quest line** is a core feature from day one: shadowboxing, footwork, defence drills, conditioning and a knowledge quiz. HES recommends a real coach for sparring.

**Rewards:**
- XP, stat gains, AP, titles and abilities.
- **Coins:** daily 10, weekly 50, side 15, hidden 40, ×1.5 on a streak.
- A **reward shop** the user defines (`hes redeem gaming`).

**Abilities** are data: `{requires: {stat ≥, streak ≥, quests}, cost_ap, grants: {title, passive ≤5%, questline, ui_feature}}`. Examples:

| Ability | Earned by |
|---|---|
| Early Riser | 7 days woken on target |
| Iron Body | 100 push-ups quest done 7 times |
| First Stance | Combat ≥ 10 |
| Guard Up | Defence drills done |
| Wordsmith | Communication streak |
| Scholar | A week of full attendance |
| Self-Reliant | AI delegate share below 30% for 4 weeks |
| Steward | Phase 2 (wealth) |

## Architecture: everything is a module, and modules are data
```
sensors (code) ─► events ─┐
user/agent logs ─► events ─┼─► engine.replay(tree, modules, abilities, events) ─► stats · rank · level · quests · unlocks · profile
agent ops (data) ─► modules┘            ▲
adaptive detectors ─────────────────────┘  (missions / check-ins / modules via the same validator)
```
- **Append-only events with deterministic replay.** Undo, corrections and rule changes all just recompute.
- **Module definition (JSON, validated with caps).**
  - Fields: `id, name, domain, kind (count|duration|amount|boolean|abstain_streak|score|ratio|quiz|checkin), unit, aliases, feeds[{stat, per, gain}], relapse, goal, missions, checkins, milestones, ui.widget, created_by, reason, locked_fields, status`.
  - Built-in trackers ship in the same format.
  - **Caps:**
    - at most 4 feeds, each at most 0.3 per unit;
    - at most 0.6 a day per module;
    - agents can't feed Wealth or unassessed stats;
    - at most 3 modules created by the agent per day, and at most 40 active;
    - fields the user has edited are locked;
    - every change is audited.
  - The UI draws each kind generically, so new modules need no new code.
- **Agent "hes" operations**, all going through `HesStore.apply_ops()`: `log_event`, `define_tracker`, `propose_mission`, `plan`, `checkin`, `quiz_result`, `add_backlog`, `query_stats`.
  - **A. Reply block:** the agent ends its answer with ```` ```hes {"ops":[…]} ``` ````. It is always stripped, then validated and applied, and a `[HES]` footer such as "New module unlocked: No Soda" is added.
  - **B. `assimilis-hes` root command:** for owner turns that use tools, and for schedules.
  - **C. Client skill with an HES-scoped token:** phase 2.
- **Evolution backlog:** anything needing new code (a new sensor or integration) becomes an item. When the user approves it, the existing owner-request approval flow runs the agent on a `hes/backlog-<id>` branch: tests, push, no force-push, no deploy.

## Sensors (code; each is honest about what it can see)
| Sensor | Phase | What it does |
|---|---|---|
| wa_activity | MVP | Timestamps of the person's own messages. Agent sends are excluded. |
| sleep_inference | MVP | Finds the longest overnight gap of 3 h or more. A coverage table stops link outages from looking like sleep. Gives confidence scores. `hes sleep 11:40pm-6:30am` corrects it. Target bedtime is set from the first commitment. Sends a late-night warning. |
| writing_quality | MVP | Spelling, mechanics, shorthand and clarity. Patois and names are allowlisted. The 7-day vs 28-day trend moves Communication. Only scores the person's own text. |
| vocab_richness | MVP | MTLD and share of rare words. |
| social_meta | MVP | Two-way chats and reply times, by reference to hub rows. No contact text is copied. |
| ai_dependency | MVP | Share of "do it for me" vs "teach me / I tried" requests. |
| timetable | MVP | Class check-ins. |
| math quiz, memory spaced repetition, Gmail money, screen-time screenshot OCR | P2 | |
| ActivityWatch push from PC/laptop (study, work, play, doom-scroll), GitHub coding | P3 | |

Phone screen time is self-reported until then.

## Adaptive detectors
These are deterministic. They run daily with a 7-day cooldown, and their effect is measured in an `adaptations` table.

| Detector | Response |
|---|---|
| skipping_classes | Pre-class check-in and a Scholar quest |
| sleep_debt | Sleep Recovery plan |
| comms_decline | Spelling quiz built from the person's own misspellings |
| exercise_lapse | Comeback mission |
| ai_dependency_high | "Try first" missions; the agent switches to teach mode |
| abstain_relapse | Evening check-in |
| quest_too_hard / too_easy | Auto-adjust difficulty |

**Phase 2:** a weekly LLM review through `agent_schedules` proposes new modules and plans.

## Pings, privacy
**Pings:**
- `[HES]` self-chat messages, at most 4 a day: morning quest, level-up or rank-up, late-night warning, nightly report.
- Quiet hours apply, sending is idempotent, and the agent filters these out so HES never reads its own messages.

**Privacy:**
- **Per-account opt-in** with consent toggles from the questionnaire.
- **Your data:** export and delete-all.
- **Who can see what:** staff and disabled accounts are refused. No user can read another user's HES.
- **Stored references:** message ids are HMAC-hashed, because they embed phone numbers.
- **Contacts' content:** handled only by a Claude instance with no tools, and anything derived from it must be confirmed.

## Files
**New: `organelle/hes/`**

| File | Contents |
|---|---|
| `store.py` | `HesStore`, SQLite at `<state>/hes/hes.sqlite3`. Copies HubStore's `_safe_paths`, 0600 permissions, `BEGIN IMMEDIATE` and scope patterns. |
| `schema.py` | Validation for modules, ops and events. |
| `engine.py` | Replay, ranks, level/XP/AP, Total Power, class, gain curves. |
| `tree.json` | The stat tree. |
| `abilities.json` | Ability definitions. |
| `classes.json` | Class definitions. |
| `questionnaire.json` | Questions, plus the mapping from answers to starting stats, modules, quests and difficulty. |
| `onboarding.py` | Applies questionnaire answers and re-assessment. |
| `modules/*.json` | Built-in library: wake, push-ups, sit-ups/squats, run, plank, stretch, combat training, sleep, devotion/purpose, class, study, assignment, reading, writing, vocabulary, mood, conduct/integrity, art, coding, hobby, screen-time self-report, AI dependency, expense, abstain template. |
| `missions.py` | Quests, including progressive overload, rewards and the shop. |
| `adaptive.py` | The adaptive detectors. |
| `sensors/` | `wa_activity`, `sleep`, `writing`, `social`, `ai_dependency`, `timetable`. |
| `parse.py` | Quick parser plus the `hes …` commands. |
| `agent.py` | Instructions, prompt context, `split_reply`. |
| `data/` | Word list (prefer the VPS's `/usr/share/dict`), Patois allowlist, word-frequency list. |
| `tests/` | Unit tests. |

**New in `controlplane/`:**
- `hes_api.py`, under `/v1/hes/`. Routes:
  - profile and stats: `status`, `profile`, `stats`
  - logging: `events` (with undo and confirm), `ops`, `log` (201 if parsed, 202 then poll), `checkins`
  - game: `modules`, `missions`, `abilities` (with unlock using AP), `redeem`, `backlog`
  - account: `onboarding` (questions, answers, reassess), `settings`, `export`, `delete`
- `assimilis_hes.py`: a clone of `assimilis_send.py`.

**New web files:**
- `webui/deployment/hes.{html,css,js}`
  - Views: onboarding wizard, Status Window / profile card, Quests, Modules, Abilities (trees and AP), Log, Sleep, Schedule, Evolution, Settings and consent.
- `hes.webmanifest` and icons, so it installs as an app.

**Modified:**
- **`controlplane/wahgwan_link.py`:**
  - the constructor takes `hes`;
  - `_hes_observe` is called at the top of `handle_inbound`, wrapped in try/except;
  - `record_phone_message(at=ts)` fix;
  - a `HES_MARK` ignore filter;
  - `hes` commands and quick-parse acknowledgements;
  - the owner `hes=` context, then strip and apply the reply block;
  - `agent_turn(hes=)` and `_agent_finished` apply the block;
  - `_owner_message` handles `hes_call`;
  - questionnaire over WhatsApp, both as a state machine and as an agent conversation;
  - `_hes_tick` in `_send_loop`: coverage, rollup, sleep, adaptive, check-ins, pings.
- **`controlplane/owner_agent.py`:** an HES prompt section when `request['hes']` is set, and `hes_call` spool handling.
- **`controlplane/api.py`, `controlplane/deployment_app.py`:** wire up `hes`, the `ASSIMILIS_HES=1` flag and the allowlist.
- **`controlplane/deploy_live.sh`:** add the HES tests to `run_tests`.
- **`webui/static/assimilis-tools.json`:** add the `hes` entry.
- **`webui/static/assimilis.js`:** make the link generic for preview/live tools whose url is same-origin `^/[a-z0-9-]+$`, and update the note.
- **`webui/deployment/assimilis-nginx-site.conf`:** add `/hes` and its assets, using the Wha Gwan CSP plus `manifest-src 'self'`.
- **`webui/deployment/app.html` / `app.js`:** HES link for clients.

## Build order (phase 1, owner first)
1. Create the sparse worktree `feat/hes` from `origin/main`.
2. Build the `organelle/hes` core: schema, tree, engine, store, modules library, abilities and classes, questionnaire and onboarding, missions with overload, parse, plus tests.
3. Add the sensors and adaptive detectors, plus tests.
4. Wire up the controlplane: `hes_api`, `api`, `deployment_app`, the `wahgwan_link` hooks, the `owner_agent` HES section, `assimilis_hes`, `deploy_live`.
5. Build the web side: onboarding wizard, profile/Status Window, the other views, PWA, tools registry, menu generalisation, nginx.

**Parallel work:** steps 2–3 and step 5 can run in parallel with agents (step 5 against a mocked API fixture). Step 4 needs step 2's store API.

**If scope has to shrink:** defer hidden quests, the ratio renderer, the PNG share card and the backlog approve button. Keep the module schema, the ops, the questionnaire and the profile.

**Phase 2:**
- client onboarding polish and the scoped-token skill;
- the quiz kind (math, memory spaced repetition);
- the study-slot planner and the weekly LLM review;
- Gmail money and the Wealth stat;
- screen-time OCR, the contacts digest, Limit Break and the share card.

**Phase 3:** ActivityWatch, GitHub, a Hermes plugin for Prime web chat, the National and Monarch tiers.

## Verification
- **Unit tests** (WSL with `TMPDIR=/tmp`).
  - In `organelle/hes/tests`:
    - `test_tree_ranks`: rank boundaries, Level/XP curve, AP grants, Total Power, class assignment.
    - `test_onboarding`:
      - a fixture questionnaire gives stats in 0–20 and Level 1;
      - declining faith swaps in Purpose and removes faith quests;
      - an injury caps the physical difficulty;
      - a student gets the school modules.
    - `test_missions`: the 100 push-up quest ramps from 20 with progressive overload; the wake check; implausible values go to confirmation.
    - `test_modules`: caps, locked fields, disable vs delete, abstain streaks.
    - `test_ops`: "stop drinking soda" creates a module and an announcement; the reply block is always stripped.
    - Also: `test_engine`, `test_adaptive`, `test_sleep`, `test_writing` (Patois), `test_ai_dependency`, `test_parse`, and `test_store` (isolation, staff refused, file mode).
  - In `controlplane/tests`:
    - `test_hes_api`: 401, cross-origin 403, staff 403, the onboarding flow.
    - `test_wahgwan_link` additions:
      - an `[HES]` echo is ignored;
      - WhatsApp time is used;
      - the reply block is stripped;
      - contacts' text is never scored;
      - the ping budget holds.
    - `test_owner_agent` and `test_assimilis_hes`.
    - `test_deployment`: `/v1/hes/` returns 404 unless the flag is set.
  - Web:
    - `test_assimilis_shell.cjs`: the generic link works, and a cross-origin url is rejected.
    - New `test_hes_ui.cjs`: the wizard, the profile card and the module renderers.
  - The existing Wha Gwan suites must stay green.
- **End-to-end on the VPS** (after checking the live tree is clean):
  1. Run `deploy_live.sh --check origin/feat/hes`, then deploy.
  2. Run `nginx -t` and reload, then add the `ASSIMILIS_HES=1` drop-in.
  3. Open Tools → HES. The questionnaire runs, and the profile then shows Level 1, starting ranks and a class. Install it as an app on PC and laptop.
  4. In the WhatsApp self-chat:
     - `hes status` → the Status Window appears as text.
     - The morning `[HES]` daily quest arrives, e.g. "Wake by 5:30 · 20 push-ups (→100)".
     - `did 20 pushups` → an acknowledgement, plus XP and Strength.
     - "I'm going to stop drinking soda" → `[HES] New module unlocked: No Soda`.
     - "can you just write my COMP2140 report" → the AI-dependency share moves.
     - "track my laptop time" → an ActivityWatch backlog item.
  5. Over the next day:
     - the sleep ping;
     - a check-in 10 minutes before COMP2130;
     - one nightly report;
     - no duplicate pings after a restart.
  6. A client account gets the questionnaire; a staff account gets 403.
- **Not covered by this approval.** Pushing, merging and deploying to the VPS each get their own go-ahead.
