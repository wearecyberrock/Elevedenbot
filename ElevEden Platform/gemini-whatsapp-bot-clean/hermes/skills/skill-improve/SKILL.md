---
name: skill-improve
description: >-
  Use whenever an agent failed, was corrected, or hit an edge case while following a skill. Fixes the problem and writes the lesson into the skill so it does not repeat.
owner: all
---

# Improve a skill from a failure

1. Name the failure in one line: which skill, which step, what went wrong, what the right action was.
2. Fix the immediate problem first and confirm it worked.
3. Open the skill's `SKILL.md`. Add the lesson where it prevents the mistake: a changed step, a new check under Verify, or a line under `## Gotchas` (create the section if missing). Edit the rule; do not append a story.
4. If the same gotcha now appears in three or more skills, move it into one shared skill and reference it.
5. Bump `last_verified: YYYY-MM-DD` in the front matter if you proved the new text works.
6. Run `node scripts/sync-skills.js` and `node tests/test_skills.js`. Note the change with `node angel/angel.js note <you> "skill-improve: <skill> - <lesson>"`.
7. Where the skill is shared with Hermes on the VPS, the change goes out through `angel-propose-and-apply`.

## Never
- Delete a gotcha because it is inconvenient. Remove one only when the code that caused it no longer exists.
- Put customer names, messages or numbers in the lesson.
- Make a skill longer than it needs to be; each skill's description is loaded every turn, so keep it tight.
