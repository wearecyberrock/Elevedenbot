---
name: super-ship-a-change
description: >-
  Superskill for any code change from idea to a verified, deployed result: spec, plan, tests first, review, release check, approved deploy, health check.
type: superskill
owner: all
chain: [spec-driven-development, planning-and-task-breakdown, test-driven-development, code-review-and-quality, release-review, angel-propose-and-apply, safe-production-deployment, vps-health-check]
---

# Superskill: ship a change

Run the chain in order. Do not skip a gate. A stage ends only when its exit check is true.

| # | Skill | Exit check |
|---|---|---|
| 1 | `spec-driven-development` | A short written spec with acceptance criteria exists. For small fixes, one sentence plus a test name. |
| 2 | `planning-and-task-breakdown` | Tasks are on the Angel board (`angel/angel.js plan`), with files listed so overlaps show. |
| 3 | `test-driven-development` | A failing test exists, then passes with the change. |
| 4 | `code-review-and-quality` | A second agent (not the author) has reviewed; blocking comments are resolved. |
| 5 | `release-review` | Secrets scan clean, only intended paths staged, tests pass. |
| 6 | `angel-propose-and-apply` | On the VPS: owner said Yes before server code changed. Locally: skip to 7. |
| 7 | `safe-production-deployment` | Fetched, rebased, pushed, remote SHA read back. |
| 8 | `vps-health-check` | Service active, no crash in the log, a real reply works. |

## Rules
- Stop and report at the first gate that fails; do not continue to later stages.
- Author and reviewer are different agents where possible (Angel `review` queue).
- At the end, run `skill-improve` if any stage had a correction.

## Gotchas
- Do not regenerate `angel/TASKS.md` from a board that lacks the other agents' tasks.
- The Desktop is the git root: stage explicit paths, never `git add -A`.
