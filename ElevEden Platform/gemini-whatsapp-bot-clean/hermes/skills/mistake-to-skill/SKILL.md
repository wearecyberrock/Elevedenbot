---
name: mistake-to-skill
description: >-
  Use weekly, or when the same mistake or lesson appears more than twice. Turns repeated entries in the mistake and lesson logs into a draft skill proposal for owner approval.
owner: hermes
---

# Mistake to skill

## Steps
1. Read the lesson sources: `knowledge/pending_lessons.md`, the Learning and mistakes tab data, and the Angel board notes. Read only; never edit Burmonte's approved baselines.
2. Group entries by cause (for example: bot repeated a price, missed follow-up, wrong tone, tool failure). Count each group.
3. For a group seen 3 or more times, write a draft skill under `skills/<kebab-name>/SKILL.md` with: name, description (when to use), steps, how to verify, and a Never list. Base every claim on the logged entries; quote no customers.
4. Propose it with `angel-propose-and-apply` (files: the new skill folder only). Do not enable it until the owner says Yes.
5. List skills that no longer match the code or have not been checked for 60 days, and propose a review.

## Never
- Invent a lesson that is not in the logs.
- Put customer names, numbers or message text into a skill.
- Add a skill that widens permissions. A skill never grants permission.
