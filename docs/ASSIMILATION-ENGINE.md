# The Assimilation Engine

Assimilis's way of growing. It has three jobs, and it never changes Assimilis by itself: it proposes, the owner
decides.

1. **Assimilate anything.** A repo, folder, package, app or website goes in; a report comes out:
   - pinned source, licence verdict, security and prompt-injection scan;
   - the Assimilis socket it fits, and an adapter and quarantine plan;
   - for a website, an owned rebuild of its look;
   - for an app or binary, REA's reverse-engineering evidence.
2. **Research and report weekly.**
   - Every day it scans what is new in AI and logs what Assimilis could use.
   - Every Sunday it writes a report for the owner: what it learned, bugs, new technology, ranked assimilation
     proposals, and the decisions it needs.
3. **Learn from corrections.**
   - Corrections, bugs and lessons go into a journal as they happen.
   - Every night they are turned into memory or skill fixes.
   - The newest are added to the start of every new chat, so each answer is better than the last.

## The parts

| Part | Where |
|---|---|
| Engine (triage, deconstruct, site copy) | `components/assimilis-engine/` (`node engine.mjs assimilate <target>`) |
| Agent tools `assimilate`, `evolution_log`, `evolution_recent`, `evolution_report` and the standing-corrections hook | `server/hermes-plugins/assimilis_evolution/` |
| Skills | `hermes-agent/skills/software-development/assimilation-engine`, `.../reverse-engineer-anything` (REA, MIT), `hermes-agent/skills/autonomous-ai-agents/assimilis-evolution` |
| Scheduler, curator, the evolution jobs, REA registration | `server/api/assimilation_engine.py` (started by `server/server.py`) |
| Data | `$ASSIMILIS_HOME` (default `~/.assimilis`): `evolution/journal.jsonl`, `evolution/reports/`, `assimilation/reports/`, `assimilation/quarantine/` |
| Weekly report for review | Notes vault, `Assimilation/Weekly/<year>-W<week>.md` |

## The scheduled jobs

These are ordinary Hermes jobs. To see them, say "show my tasks" in the Core (the Scheduled Tasks panel). The owner
can run, pause or delete them there; a deleted job is not added again.

| Job | When (server time) |
|---|---|
| Assimilis: AI research scan | every day 09:17 |
| Assimilis: learn from corrections | every day 22:41 |
| Assimilis: weekly evolution report | Sundays 18:23 |

## Is Hermes's own learning working? (checked 2026-11-30)

- **In-chat learning: working.** The memory tool, `skill_manage` and Hermes's background review run in Assimilis's
  chat:
  - the chat gets the `memory` and `skills` toolsets by default;
  - Hermes reviews its memory every 10 turns;
  - the server keeps each chat's agent between turns (`SESSION_AGENT_CACHE`), so the counters that trigger the
    review do not reset.
- **Scheduled learning: was broken, now fixed.** Hermes runs cron jobs and its weekly skill curator from the Hermes
  gateway. Assimilis V2 runs Hermes inside its own server and never starts the gateway, so no scheduled job ever
  fired and the curator never ran. `server/api/assimilation_engine.py` now runs Hermes's own in-process ticker and
  the curator. Hermes's tick lock means a gateway started by hand never fires a job twice.
- **The external model endpoint** (`/api/public/assimilis/v1/...`, used by OpenCode, Open Design and Bot HQ) runs
  Hermes with no tools on purpose. It is a model proxy, not a chat, so it does not learn.

## Settings

| Setting | Effect |
|---|---|
| `ASSIMILIS_CRON=0` | No scheduler and no curator (use when a Hermes gateway runs the jobs instead) |
| `ASSIMILIS_EVOLUTION_JOBS=0` | Do not add the three jobs |
| `ASSIMILIS_REA=0` | Do not register REA |
| `ASSIMILIS_ENGINE` | Path to `engine.mjs`. Found by default from `HERMES_WEBUI_AGENT_DIR` |

REA needs Node.js 22.19 or later; its analysis engines (Ghidra, Hopper, JADX) are optional and installed separately.
