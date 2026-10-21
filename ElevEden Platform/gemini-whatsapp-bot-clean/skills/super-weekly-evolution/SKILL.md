---
name: super-weekly-evolution
description: >-
  Superskill for the weekly self-improvement loop: check the server, audit bot replies, turn repeated mistakes into skills, repair weak skills, and report to the owner. Run on a schedule by Hermes.
type: superskill
owner: hermes
chain: [vps-health-check, bot-reply-audit, mistake-to-skill, skill-improve]
---

# Superskill: weekly evolution

Scheduled weekly (and runnable on demand). Read-only until the final step; any change goes through `angel-propose-and-apply`.

1. `vps-health-check`: record service state, errors, disk, git drift.
2. `bot-reply-audit`: run the customer simulations; record score and failure categories.
3. `mistake-to-skill`: group repeated mistakes and lessons; draft a skill for any cause seen 3+ times.
4. `skill-improve`: for each skill involved in a failure this week, add the lesson; list skills not verified in 60 days.
5. Report to the owner in under 10 lines: health, score change, new or changed skills proposed, decisions needed. Everything that changes files or the server is a proposal waiting for Yes.

## Exit check
A report exists on the Angel board (`node angel/angel.js note hermes ...`) and every proposed change has a proposal ID.

## Never
- Apply a change without approval.
- Include customer text or numbers in the report or in a skill.
