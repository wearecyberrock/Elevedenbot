# Superskills

Learned from two Greg Isenberg episodes: "How AI agents & Claude skills work" (with Ras Mic) and "Building AI Agents that actually work" (with Remy Gaskell). Source for this note: the written key points and section summaries in each video's description. YouTube blocked the transcripts, so details beyond those summaries are not included.

## What the videos teach, and what Eden does with it

| Lesson | In Eden |
|---|---|
| **Progressive disclosure.** Only a skill's name and description sit in context; the agent opens the full file when it needs it. A skill costs a few dozen tokens per turn, an equivalent always-loaded file costs many hundreds. | `skills/INDEX.md` is generated (one line per skill). Agents read the index and open a `SKILL.md` only when it matches. `tests/test_skills.js` fails if a description passes 420 characters. |
| **Always-loaded files burn context.** agents.md or claude.md loads on every turn, so keep it small and push detail into skills. | `AGENTS.md` (9.5 KB), `hermes/SOUL.md` (8 KB) and `.agents/rules/angel.md` (6.8 KB) load every turn. Task T-010 trims them: keep identity, safety limits and approval rules; move procedures into skills. |
| **Build a skill from a successful run**, not from imagination. | `skill-from-run`: do the task with the owner, let them correct you, then write the skill, including a Gotchas section from the corrections. |
| **Improve skills recursively.** Each failure is fed back and written into the skill. | `skill-improve`, plus `mistake-to-skill` (Hermes) for failures seen 3+ times in the logs. |
| **Start with one agent and reliable workflows before adding agents.** | No new orchestrator (CrewAI skipped). Angel stays the single delegation layer; add agents only when a workflow is already reliable. |
| **Context engineering and self-updating memory.** A memory file the agent updates when corrected. | `hermes/MEMORY.md` already does this. Rule kept: only owner-approved, non-secret facts. |
| **Skills are SOPs; chain them; run them on a schedule.** | Superskills below. Weekly and morning ones are scheduled by Hermes. |
| **Global vs project skills; permissions and security.** | Canonical `skills/` is the project set. Client-specific skills stay marked by owner and never contain customer data. Skills never grant permission. |

## What a superskill is

A normal skill is one procedure. A **superskill** chains several skills into one named workflow with ordered stages and an exit check for each. It is a `SKILL.md` with `type: superskill` and `chain: [skill-a, skill-b]` in the front matter. The test checks that every skill in a chain exists.

| Superskill | Chain | Run by |
|---|---|---|
| `super-ship-a-change` | spec, plan, tests first, review, release check, approved deploy, deploy safety, health check | any agent; Hermes on the VPS |
| `super-weekly-evolution` | health check, reply audit, mistake-to-skill, skill-improve | Hermes, weekly |
| `super-morning-brief` | health check plus Angel board and proposals | Hermes, mornings, to the owner only |
| `super-client-content-report` | social-media-analytics plus tone rules | any agent, for ElevEden Media Marketing clients |

Meta skills that grow the library: `skill-from-run`, `skill-improve`.

## Adding a skill or superskill
1. Create `skills/<name>/SKILL.md` (use `skill-from-run`).
2. `node scripts/sync-skills.js` (rebuilds `skills/INDEX.md` and copies to `.agents/skills` and `hermes/skills`).
3. `node tests/test_skills.js`.

## Next tasks
- T-009 hermes: schedule `super-weekly-evolution` (weekly) and `super-morning-brief` (daily) as read-only jobs; changes stay proposals.
- T-010 claude: trim `AGENTS.md` and `hermes/SOUL.md` by moving procedures into skills without losing any safety rule (propose first for SOUL.md on the VPS).
