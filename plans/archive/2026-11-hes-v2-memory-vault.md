# HES v2, money adviser, Library skills, Memory vault
Requested by Shak, 2026-11-02 (WhatsApp/terminal). Builds on organelle/hes (PLAN.md is the v1 design).

## What the research found
- **Phantom EXP is real.** Shak: Level 2, 380 XP total since 2026-10-27, about two things actually done.
  - Every module event pays XP (engine.py: `xp_mod += m.xp` for any event; 5 each, 25/day/module),
    including sensor guesses (wake/sleep from message times), Gmail spending (wealth) and
    `ai_dependency` events the agent logs about itself: about 130 XP.
  - Quests complete from those same passive events: "2 no-spend days" +100 (no receipts arrived),
    "Log 3 trackers in one day" +80 (agent and sensor logs), "Wake before 05:30" +80 and two
    "Wake by 7am" +40 (guessed wake times): about 260 XP.
- **Alerts:** `notify()` sends a popup only for alarms and email only for an unacknowledged alarm.
  Ordinary reminders and daily pings go to WhatsApp only.
- **Modules page** shows widget + domain + kind; no day/time, no done or missed per day.
- **Quests page** shows today's status; failed quests are not listed as a history.
- **No calendar or sheet view** exists. Events carry `at`; missions carry `due`; the schedule
  (classes, work blocks) is in settings.
- **Money** (money.py): ledger, budgets, monthly summary, Gmail receipt import. No analysis,
  goals or advice. The accounts service cannot call an LLM; advice text must come from the
  person's own agent (owner agent over owner.sock, client agents via AssimilisParallel).
- **Design Library**: a folder with SKILL.md (scrollcraft) shows as documents; Skills tab is
  empty. Only zip/.skill/SKILL.md single uploads become skills.
- **Obsidian**: the vault is `assimilis-memory/` (class notes, plugins, 34-note system map;
  Library notes land in `assimilis-memory/library/`). The app only has a read-only System map.
- **Clients**: every client workspace mounts the same `/opt/assimilis/webui` code, so UI work
  reaches clients too; HES and memory are per person already.

## Phases (execution order; deploy and check after each)

### Phase 1: HES tells the truth (XP, quests, fails)
Verified when: Shak's replayed profile counts only things he did; a test proves sensor,
spending and agent-self events pay no XP; failed quests are listed with dates.
Files: organelle/hes/engine.py, missions.py, store.py, tests; webui/deployment/hes.js/css.
- 1.1 (S) XP only from evidence of effort: explicit logs by the person (web, WhatsApp, agent
  relaying the person's words) and confirmed quests. Sensor, money and agent-self kinds pay 0.
- 1.2 (M) Quests completed by a sensor guess or by absence ("no-spend") wait as "Did you?"
  until confirmed; no XP until then. Hidden "log N trackers" counts only person logs.
- 1.3 (S) Replay recomputes everyone from history (engine is deterministic).
- 1.4 (S) Quests page: Today, Failed (date, why), Done history; "Why did I get this XP?" list
  on Status (each XP line with its source).
Blocked by: none

### Phase 2: Every alert on all three channels
Verified when: a daily ping and a reminder each reach popup, WhatsApp and Gmail in a test;
per-channel switches on HES > Alerts work.
Files: controlplane/wahgwan_link.py (notify), organelle/hes/store.py (settings keys),
webui/deployment/hes.js, tests.
- 2.1 (S) notify(): popup + WhatsApp + email for every ping, reminder and alarm; alarm
  escalation email stays as the 5-minute backup.
- 2.2 (S) Alerts page: switches per channel (default all on); email subject says what it is.
Blocked by: none

### Phase 3: HES Calendar and Sheet
Verified when: a week grid shows classes, quests (done/failed), events and money by time;
tapping a slot and typing logs at that time; a WhatsApp log appears in the right slot.
Files: organelle/hes/store.py (calendar(actor, start, days)), controlplane/hes_api.py,
webui/deployment/hes.html/js/css, tests.
- 3.1 (M) `calendar` API: items in a date range from events, missions, schedule, reminders,
  money; each with time, kind, status (done/failed/open/planned).
- 3.2 (M) Calendar tab (first tab): Week view (days x hours), Day view on phone; tap a slot
  to type ("gym 45 min") logged at that time (`log` accepts `at`).
- 3.3 (S) Sheet view: every activity as rows (date, time, what, module, status, XP), filters,
  CSV download.
Blocked by: 1.1 (statuses and XP must be honest first)

### Phase 4: Modules that read like a schedule
Verified when: each module card shows when it is due (days, time), this week as done/missed
per day, streak and today's state in words.
Files: organelle/hes/store.py (module summary), webui/deployment/hes.js/css, tests.
- 4.1 (S) Module summary gains schedule (days, time window) and a 7-day done/missed strip.
- 4.2 (S) Cards: "Today: done at 6:10am" / "Missed yesterday" / "Due by 7:00am"; plain names.
Blocked by: 1.1

### Phase 5: Money: accountant and financial adviser
Verified when: Money shows a monthly report (income, spending by category, subscriptions,
savings rate, budget overruns); a goal ("buy a laptop J$150,000 by March") gets a savings plan
and the agent's written recommendations, including cheaper options.
Files: organelle/hes/money.py (analysis, goals), store.py, controlplane/hes_api.py,
wahgwan_link.py (adviser job to the person's agent), webui/deployment/hes.js, tests.
- 5.1 (M) Accountant: deterministic report from the ledger (recurring charges, category trend,
  unusual spends, savings rate) with a short summary line.
- 5.2 (M) Goals: text a goal in chat/WhatsApp/web; plan = monthly amount, date, what to cut.
- 5.3 (M) Adviser: the person's agent writes recommendations from the report + goals (web
  search for cheaper options); weekly report sent through alerts; "Ask the adviser" box.
Blocked by: none

### Phase 6: Design Library skills
Verified when: scrollcraft appears under Skills; installing it (if chosen) shows it in the
main chat's Skills panel.
Files: webui/static/assimilis-library.js, tests (+ install route if chosen).
Blocked by: none

### Phase 7: Memory vault (Obsidian in Assimilis)
Verified when: in Memory, the vault opens as notes with a folder tree; a note can be written
with live preview, [[links]] open notes, backlinks list, new note and search work; files stay
plain Markdown so desktop Obsidian still opens them.
Files: webui/static/assimilis-vault.js/css (new), assimilis-memory.js, index.html, tests.
Blocked by: none

## Decision log
| Decision | Chosen option | Why |
| --- | --- | --- |
| Alerts on every ping | all three channels, switches per channel | Shak asked for Gmail and popup all the time |
| Calendar placement | new first tab in HES | the most-wanted view |
| Advice source | the person's own agent | the accounts service cannot call an LLM |
| XP history | recount everyone from history; guessed quests ask "Did you?" and pay nothing until confirmed | Shak, gate 2026-11-02 |
| Library skills | list skill folders under Skills, plus an Install button the person presses | installed skills can run scripts; never automatic |
| Vault scope | in-app vault editor + every kept memory fact also shows as a linkable note; plain Markdown | Shak, gate 2026-11-02 |
| Google Calendar | HES calendar first; Google sync is a follow-up | Shak, gate 2026-11-02 |

## Not yet specified
- Phase 5: which cheaper-option sources the agent may search (any web vs named shops) is fog;
  decided at pickup with the agent's existing web tools.

## Always / Never
- Always: tests for each behaviour; deploy through deploy_live.sh; same code for every user.
- Never: XP for passive data; LLM calls from the accounts service; sending a person's money
  data anywhere but their own agent; breaking plain-Markdown vault files.

## Progress
| Phase | Status |
| --- | --- |
| 1 HES truth | done, live 63c4f714 / fbc08b2f |
| 2 Alerts | done, live 9ed9d854 (Assimilis WebUI agent) |
| 3 Calendar/Sheet | done, live 667cb84c |
| 4 Modules | done, live 667cb84c |
| 5 Money adviser | done, live 667cb84c |
| 6 Library skills | done, live aa817f3d |
| 7 Memory vault | done, live aa817f3d |

## Execution record (2026-11-02)
- Shipped in order above; main merged at c484fc45.
- The Assimilis WebUI agent took over after Phase 1, shipped Phase 2, and left partial money, vault
  and library work when its AI provider ran out (Codex usage limit, every fallback exhausted). Claude
  Code integrated that work unchanged (197cbf24), then finished Phases 4-7.
- Deviations: Calendar is the first tab but Status stays the landing view; the vault edits notes
  (agent's editor) and shows memory facts read-only (edits stay on the Memory page); zipped skills are
  not unpacked (install a folder); money advice runs through the person's own agent, never the
  accounts service.
- Evidence: deploy gate passed for each deploy; HES unit, link, money, calendar suites; 81 browser tests
  on the merged tree; WebUI pytest for the installer and facts route.
