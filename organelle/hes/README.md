# HES: Human Efficiency System

HES is a manhwa-style life "System" for Assimilis users: stats graded E to SSS and beyond, quests, abilities and a profile card. It fills itself from WhatsApp, the web UI and agent turns. It grows through **modules**, which are data, not code, so the agent can add trackers ("stop eating X") at runtime.

Design plan: `PLAN.md` (approved; start there). Build status and what is left: `HANDOFF.md`. The rest of this file is the **contract** shared by the store (`organelle/hes`), the accounts-service wiring (`controlplane/hes_api.py`, `wahgwan_link.py`) and the page (`webui/deployment/hes.*`).

## Rules
- **Dependencies:** standard-library Python 3.12 only. The accounts service is sandboxed: no network, `connect()` blocked, `TasksMax=32`, `MemoryMax=256M`.
- **Store safety:** `HesStore` copies HubStore's storage safety exactly:
  - `_safe_paths`, a 0700 directory and a 0600 `hes.sqlite3` opened with `O_NOFOLLOW`;
  - `_tx()` with `BEGIN IMMEDIATE`;
  - `CREATE TABLE IF NOT EXISTS`.
- **Identity:** `_identity(actor)` uses `resolve_user(actor['id'])`.
  - The user must be enabled.
  - Role must be developer, admin or client. Staff, and anything else, raise `PermissionError`.
  - Data is keyed by **user id**, not tenant.
- **Errors**, which the API maps to status codes:
  - `PermissionError` → 403
  - `ValueError` → 400; set `.status = 409` or `429` for conflict or capacity
  - `LookupError` → 404
- **Time:** stored as UTC epoch floats. Local dates come from the subject's `timezone` setting (default `America/Jamaica`, via `zoneinfo`, falling back to UTC−5).
- **Determinism:** stats are always `engine.replay(...)` over the events, so undo or a rule change just recomputes. Snapshots are a cache only.

## `HesStore(root, resolve_user, *, secret=None, clock=time.time)`
`actor` is the session dict from `Store.resolve_session` (`{'id','role','tenant_id',...}`). Every method checks identity.

| Method | Returns |
|---|---|
| `subject(actor)` | `{'enabled','onboarded','consent','settings','created_at'}`; not-yet-enrolled users get `enabled: False, onboarded: False` |
| `questionnaire()` | the questionnaire JSON (see Onboarding) |
| `onboard(actor, answers)` | Profile. Enables HES for the actor and sets starting stats (0–20), class, modules, quests and settings. |
| `reassess(actor, answers)` | Profile |
| `profile(actor)` | Profile JSON (below) |
| `history(actor, days=30)` | `[{'date','level','power','rank','stats':{stat_id: value}}]` |
| `events(actor, after=0, limit=100)` | `[Event]` |
| `calendar(actor, start=None, days=7)` | `{start, days, timezone, now, items:[CalendarItem]}`: logs, quests, plans, classes, work blocks, reminders and money in a local date range (midnight to midnight, `days` 1–42) |
| `undo_event(actor, event_id)` / `confirm_event(actor, event_id)` | `Event` |
| `apply_ops(actor, ops, source)` | `{'applied':[...], 'rejected':[{'op','error'}], 'announcements':[str]}` |
| `quick_log(actor, text, source, at=None)` | `{'parsed':bool, 'applied':[...], 'ack':str}`. `parsed=False` means the text needs an agent. `at` (a tapped calendar slot, within the last month) is the time for anything the text does not date itself. |
| `command(actor, text)` | A `[HES]`-ready reply string for `hes …` commands (status, quests, sleep …, undo, redeem …, disable …, help), or `None` if the text isn't a command |
| `modules(actor)` | `[Module]` |
| `set_module_status(actor, module_id, status)` | `status` is `active` or `disabled` |
| `delete_module(actor, module_id)` | |
| `missions(actor)` | `{'daily':[Mission], 'weekly':[...], 'side':[...], 'hidden':[...], 'goals':[...], 'plans':[...]}` |
| `complete_mission(actor, mission_id)` | Manual check-off |
| `abilities(actor)` | `[Ability]` |
| `unlock_ability(actor, ability_id)` | Spends AP |
| `redeem(actor, item)` | Spends coins |
| `backlog(actor)` | `[BacklogItem]` |
| `approve_backlog(actor, item_id)` | Marks it approved. The caller turns it into an owner request. |
| `settings(actor)` / `save_settings(actor, patch)` | Patch keys are whitelisted |
| `export(actor)` | Everything as JSON |
| `delete_all(actor)` | |
| `prompt_context(actor)` | Agent context string, at most 1.5 KB |
| `status_text(actor)` | WhatsApp Status Window text |

**Sensors and ticks:**
- `observe(user_id, signal)` records passive signals. It never raises (it logs instead). `signal` is a dict:
  - `kind`: `own_message`, `contact_message`, `agent_request` or `coverage`
  - `at`: epoch
  - `ref`: raw provider id; it is HMAC-hashed before it's stored
  - `text`: own text only, used for writing metrics, then discarded
  - `conversation`: also hashed
- `enabled_users()` returns the user ids with HES enabled.
- `tick(user_id, now)` runs coverage, rollup, sleep, adaptive, missions and check-ins. It returns pings `[{'kind','key','text'}]`, already de-duplicated and budgeted (at most 4 a day, and none during quiet hours). Every `text` starts with `[HES] `.

## `organelle/hes/agent.py`
- `HES_MARK = '[HES] '`
- `HES_INSTRUCTIONS`: the contract text appended to agent prompts.
- `split_reply(text)` returns `(clean_text, ops_or_None, error_or_None)`. It **always** strips every ```` ```hes … ``` ```` block, even an invalid one.

## JSON shapes
```jsonc
// Profile
{"onboarded":true,
 "user":{"name":"Shak","title":"Novice","class":"Scholar-Warrior","pronouns":""},
 "level":1,"xp":40,"xp_next":100,"ap":0,"coins":10,
 "rank":"E","power":142.5,
 "branches":[{"id":"flesh","name":"Flesh","rank":"D","stats":[
   {"id":"flesh.strength","name":"Strength","value":12.3,"cap":100,"rank":"D","assessed":true,"delta7":0.4}]}],
   // branch ids: flesh, mind (Mind/Soul), spirit (Spirit core), skills, materials
 "abilities":[{"id":"early-riser","name":"Early Riser","desc":"…","unlocked":false,"available":false,"cost_ap":1,"requires":"Wake on target 7 days"}],
 "titles":["Novice"],"streaks":[{"id":"pushups","name":"Push-ups","days":3}],
 "today":{"done":1,"total":4},"recent":[{"at":1761500000,"text":"New module unlocked: No Soda"}]}

// Mission
{"id":"d-2026-10-27-pushups","type":"daily","title":"Do 20 push-ups","desc":"→ 100 (Hunter)",
 "progress":10,"target":20,"unit":"reps","status":"open",       // open|done|failed|hidden
 "reward":{"xp":20,"coins":10},"due":1761600000}

// Module
{"id":"abstain-soda","name":"No Soda","domain":"health.food","kind":"abstain_streak","unit":"day",
 "status":"active","created_by":"agent","reason":"You said you're stopping soda","widget":"streak",
 "summary":{"today":1,"streak":3,"best":3,"goal":30,"series":[["2026-10-25",1],["2026-10-26",1]]}}
 // widget by kind: count|duration|amount → "bar", boolean → "heatmap", abstain_streak → "streak",
 // score → "gauge", ratio → "split", quiz → "quiz", checkin → "checkin"

// Event
{"id":"…","kind":"pushups","module":"pushups","quantity":20,"unit":"reps","at":1761500000,
 "source":"whatsapp_self","status":"applied","confidence":0.95,"summary":"20 push-ups"}

// CalendarItem (kind: log|quest|plan|class|work|reminder|money; status: done|failed|confirm|open|planned|past|pending)
{"id":"e-…","kind":"log","title":"20 Push-ups","start":1761500000,"end":null,"status":"done","source":"web","passive":false,"xp":5}
// passive: guessed or imported, so it pays no XP. Quests carry mission_id, quest_type and reason (why it failed or asks "Did you?").

// Ability, BacklogItem
{"id":"…","name":"…","desc":"…","unlocked":false,"available":true,"cost_ap":1,"requires":"…"}
{"id":"…","title":"Track laptop time (ActivityWatch)","kind":"sensor","rationale":"…","status":"proposed"} // proposed|approved|done|rejected
```

## Onboarding questionnaire (`questionnaire.json`)
```jsonc
{"version":1,"groups":[{"id":"identity","title":"Who are you?","questions":[
  {"id":"name","type":"text","label":"What should the System call you?","required":true,"max":40},
  {"id":"timezone","type":"select","label":"Timezone","options":["America/Jamaica","America/New_York","Europe/London","UTC"],"default":"America/Jamaica"},
  {"id":"why","type":"text","label":"Why are you here (one line)?","max":140}]}, …]}
```
- **Question types:** `text`, `number` (with `min`/`max`/`unit`), `select`, `multi`, `scale` (1–5 with labels), `time` (`HH:MM`), `bool`, `schedule` (`[{"title","day":"mon","start":"10:00","end":"11:00"}]`).
- **Answers** are a flat object keyed by question id.

## Web API (`/assimilis-api/v1/hes/…`, cookie session, POST/DELETE need same-origin JSON)
| Method + path | Body | Response |
|---|---|---|
| GET `status` | | `{subject}` |
| GET `profile` | | `{profile}` (409 if not onboarded) |
| GET `onboarding` | | `{questionnaire, subject}` |
| POST `onboarding` | `{answers, reassess?:bool}` | `{profile}` |
| GET `stats?days=30` | | `{history}` |
| GET `events?after=0` | | `{events}` |
| GET `calendar?start=YYYY-MM-DD&days=7` | | `{calendar}` |
| POST `events/<id>/undo`, `events/<id>/confirm` | | `{event}` |
| POST `log` | `{text, at?}` | 201 `{result}` if parsed; 202 `{pending:"<id>"}` if sent to an agent (with `at`, the agent is told when it happened) |
| GET `log/<id>` | | `{pending:{id,status:"running"\|"done"\|"failed", result?}}` |
| POST `ops` | `{ops}` | `{result}` |
| GET `modules` | | `{modules}` |
| POST `modules/<id>` | `{status}` | `{module}` |
| DELETE `modules/<id>` | | `{deleted:true}` |
| GET `missions` | | `{missions}` |
| POST `missions/<id>/done` | | `{mission}` |
| GET `abilities` | | `{abilities}` |
| POST `abilities/<id>/unlock` | | `{ability}` |
| POST `redeem` | `{item}` | `{result}` |
| GET `backlog` | | `{backlog}` |
| POST `backlog/<id>/approve` | | `{item}` |
| GET `money?month=YYYY-MM&q=&category=` | | `{money:{summary, report, goals, insights, advice, entries, budgets, usd_rate, categories}}` |
| POST `money` | `{amount, direction?, currency?, category?, merchant?, items?, method?, note?, at?}` | 201 `{result:{entry, ack}}` |
| POST `money/<id>` | patch of the same fields, or `{status:"applied"}` to confirm | `{entry}` |
| DELETE `money/<id>` | | `{deleted:true}` |
| POST `money-goals` | `{title, target, saved, currency, due}` | 201 `{goal}` with its monthly plan |
| DELETE `money-goals/<id>` | | `{deleted:true}` |
| POST `money/advice` | `{question?}` | 202 `{pending}`: the person's own agent answers as accountant and adviser (poll `log/<id>`; the answer is kept in `money.advice`) |
| GET `settings` | | `{settings}` |
| POST `settings` | patch | `{settings}` |
| GET `export` | | `{export}` |
| POST `delete` | `{confirm:"DELETE"}` | `{deleted:true}` |
