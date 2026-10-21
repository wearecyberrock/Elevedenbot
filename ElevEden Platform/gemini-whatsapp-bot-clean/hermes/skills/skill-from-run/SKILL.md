---
name: skill-from-run
description: >-
  Use after you finished a task successfully that will happen again. Writes a new skill from the real run, not from imagination.
owner: all
---

# Skill from a successful run

The best skills come from a workflow that already worked once, with the mistakes corrected along the way.

## Steps
1. Do the task with the owner step by step. Let the owner correct you. Do not write the skill yet.
2. Only after one successful run, say "this will repeat" and write `skills/<kebab-name>/SKILL.md` from what actually happened:
   - front matter: `name` (same as the folder), `description` (one or two sentences: what it does and when to use it), `owner`.
   - sections: When to use, Steps (the real commands and files), Verify (how you proved it worked), Never (the limits you hit).
   - a `## Gotchas` section listing every correction the owner made during the run, because those are the failures it must not repeat.
3. Keep it short (under about 150 lines). Move long reference text to a `references/` file next to it.
4. No secrets, customer data or phone numbers inside a skill.
5. Run `node scripts/sync-skills.js` (it also rebuilds `skills/INDEX.md`) and `node tests/test_skills.js`.
6. On the VPS, Hermes proposes it with `angel-propose-and-apply`; elsewhere, commit only the new folder and the index.

## Never
- Write a skill for something that has not succeeded once.
- Let a skill widen permissions. A skill never grants permission.
