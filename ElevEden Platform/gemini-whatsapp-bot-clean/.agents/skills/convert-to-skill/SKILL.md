---
name: convert-to-skill
description: >-
  Use when turning anything into a reusable skill: a video transcript, article, document, SOP, chat, notes or a finished task. Decides if it should be a skill at all, keeps only what the model doesn't already know, writes a short SKILL.md, then proves it on a real task.
owner: all
last_verified: 2026-10-20
---

# Convert anything into a skill

A skill is worth having only if it carries something the model cannot work out alone: your workflow, your rules, your taste, the gotchas you hit. Everything else is noise that costs context.

## When to use
- Someone says "turn this into a skill", "make a skill from this video / doc / chat", "save this workflow".
- A task you just finished will happen again (for a finished run, `skill-from-run` covers the details).

## Step 1: Should this be a skill at all?
| The material is... | Put it in |
| --- | --- |
| A procedure or workflow that repeats | **A skill** |
| Principles or advice you want applied when relevant | **A skill** (a playbook, organised by category) |
| A rule needed on every single turn (safety, coordination) | `AGENTS.md` or `.agents/rules/`, in one line |
| General knowledge the model already has | **Nowhere**; skip it |
| A one-off task | **Nowhere** |
| A small fix to an existing skill | That skill, via `skill-improve` |

Search `skills/INDEX.md` first. If a skill already covers it, improve that one instead of adding a near-duplicate.

## Step 2: Identify the source type
- **A finished task (run):** follow `skill-from-run`; the corrections made during the run become the Gotchas.
- **A document, SOP or notes:** extract the steps, thresholds and decisions.
- **A video, podcast or article transcript:** extract the claims and advice, then group them by category.
- **A chat:** keep the final working method, not the back-and-forth.

## Step 3: Extract
1. Read the whole source before writing anything.
2. List every concrete point: steps, rules, numbers, thresholds, examples, warnings.
3. Delete what the model already knows. Keep what is specific to this person, business or workflow.
4. Turn advice into instructions: "you should probably check X" becomes "Check X."
5. Group the points into categories (for a playbook) or into ordered steps (for a workflow).
6. Note where it came from (author, file, date) in one line. Paraphrase; never paste long passages from someone else's work.
7. Remove secrets, customer names, phone numbers and private data.

## Step 4: Write it
Folder `skills/<kebab-name>/SKILL.md`. The name says what it does, in 2 to 4 words.

```
---
name: <kebab-name>            # must equal the folder name
description: >-
  Use when <trigger, in words people actually say>. <What it does and the result.>
owner: all | claude | codex | antigravity | hermes
last_verified: YYYY-MM-DD
---
# <Title>
One or two sentences: what this is for.
## When to use
## Steps        (or categorised sections for a playbook)
## Verify       (how to prove it worked)
## Gotchas      (mistakes already made; add more over time)
## Never        (hard limits)
```

- **The description is the trigger.** It is the only part loaded on every turn. Keep it under 420 characters, start with "Use when...", and include the words a person would type.
- **Keep the body under about 150 lines.** Move long reference material into `references/<file>.md` next to it and point to it.
- **Write rules, not stories.** Use short imperative lines, and add an example only where it removes doubt.
- **A skill never grants permission.** It can't widen access, skip approvals or override `.agents/rules/`.

## Step 5: Prove it on a real task
1. Start a fresh session. Ask for the job in plain words, without naming the skill.
2. Check that the agent picks the skill from its description and follows it.
3. If it skips the skill, rewrite the description with the words you used. If a step fails, fix it.
4. A skill copied from a document is still unproven until one real run succeeds. Until then, label it `last_verified: unproven`.

## Step 6: Register and ship
1. Run `node scripts/sync-skills.js` (it copies the skill to `.agents/skills` and `hermes/skills` and rebuilds `skills/INDEX.md`).
2. Run `node tests/test_skills.js`.
3. Commit only the new skill folders and the three `INDEX.md` files. On the VPS, Hermes proposes it with `angel-propose-and-apply`.

## Keep it alive
Every time the skill fails or is corrected: get the exact error, fix it, then update the skill with `skill-improve`. Several rounds are normal; that is how a skill becomes reliable.

## Gotchas
- Generic how-to skills (git, testing, code review) add little; the model already knows them. Prefer skills that encode *your* way.
- A long description is paid for on every turn by every agent. Trim it.
- Two skills with overlapping descriptions confuse the agent; merge them or make the triggers distinct.

## Never
- Write a skill for a workflow that has never succeeded and then call it verified.
- Copy someone else's text wholesale into a skill.
- Put secrets, customer data or phone numbers in a skill.
