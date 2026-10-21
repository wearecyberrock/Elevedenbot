---
name: context-and-skills-playbook
description: >-
  Use when setting up or tuning an AI agent, deciding what belongs in AGENTS.md versus a skill, or when an agent keeps getting a workflow wrong. Categorised rules on context, skills, fixing failures and scaling, drawn from Ross Mike's talk on using agents well.
owner: all
last_verified: 2026-10-20
---

# Context and skills playbook

The models are already good. What decides whether you get quality or slop is the context you give them. Source: Ross Mike, podcast episode with Greg (transcript saved as `skill improvement script.txt`). Rewritten as rules; check them against your own runs.

## 1. How agents really work (mindset)
- Treat an agent like a capable new employee: it knows a lot in general, but nothing about *your* workflow, taste or business.
- It predicts the most likely next words; it does not think or understand the way people do. Vague asks ("check if this sponsor is worth it") get shallow, yes-to-everything answers.
- So walk it through the job step by step the first time, the way you would train a new hire.

## 2. The context window
- What fills it: the provider's system prompt, `AGENTS.md`/`CLAUDE.md`, the name and description of every skill, the tool list, the code or files it reads, and the conversation.
- Quality drops as it fills. Work between fresh and about 70% full; past roughly 80% the agent gets noticeably worse, and the tool compacts the conversation.
- Less is more: one task per session, start a new session for a new job, ask for summaries instead of pasting huge logs.

## 3. Always-loaded files (AGENTS.md, CLAUDE.md)
- Everything in them is paid for on every single turn (1,000 lines is roughly 7,000 tokens per message).
- Most people don't need one. Keep it only for what is proprietary and needed every turn: your own coordination protocol, safety rules, house conventions the model cannot guess.
- Never state the obvious: the stack it can see in the code, that money uses a dollar sign. Only state what it can't know, such as "prices are in JMD".
- Anything that is a *procedure* belongs in a skill, not here.

## 4. Skills (why they win)
- Progressive disclosure: only the name and description sit in context (often around 50 tokens); the body loads only when the agent decides it needs it.
- The description is the trigger. Write what the skill does and when to use it, in the words a person would actually say.
- Build your own. Downloaded skills don't know what a successful run looks like in your setup, and skill marketplaces are an easy attack route. Read other people's skills for ideas only.

## 5. Building a skill the right way (earn it)
1. Spot a workflow that repeats.
2. Do NOT write the skill yet.
3. Do the workflow with the agent step by step: tell it each step, show it what good and bad look like, correct it.
4. Repeat until you get a fully successful run (ideally more than once).
5. Then say: "Review what you just did and create the skill." Let the AI write it; it now has the context of a real success.
- In this repo: use `skill-from-run` for step 5, or `convert-to-skill` when the source is a document, video or SOP.

## 6. Fixing failures (recursive skill building)
- A failure is the moment the skill gets better, not a reason to quit.
- Ask: "Why did you fail? What exact error did you get?" Agents report it clearly (an error code, insufficient credits, a wrong field).
- Give the failure back: "This failed here, fix it." Confirm the fix works.
- Then: "Update the skill with this fix so it never happens again." (`skill-improve`)
- Expect several rounds. Five rounds turned an 8-source report into a skill that runs flawlessly.

## 7. Expectations and timeline
- Expect an early dip: about two weeks where the agent seems worse than promised while you teach it.
- After the investment, the curve turns: reliable runs, then compounding gains.
- The harness, tools and context now matter as much as which model you pick.

## 8. Scaling: sub-agents and tools
- Scale for productivity, not for what looks cool. Fifteen sub-agents and thirty skills on day one is ten hires with no manager.
- Start with one main agent and build its skills. Add a sub-agent only when a proven workflow area (marketing, business, personal) has its own skills and context.
- Try new tools, but build the version you actually need on top of your own workflows.

## 9. Coding projects
- The code itself is context; the agent reads it. Don't describe your stack in `AGENTS.md`.
- Start from a solid template or foundation; the agent builds on what it sees.
- Use skills for your own conventions, such as how you like code structured for review.

## 10. Security
- Give an agent its own accounts (its own email) instead of access to yours; forward it only what it needs.
- Never install untrusted skills or plugins blindly; review them first.

## 11. Your human edge
- What the models lack is your workflow, your taste and your strategy. Codify those in skills; they are your moat.
- Knowing how to build agents and craft skills makes you more valuable as models improve.
- Ship. Release the thing, learn, move to the next one; overthinking costs more than an imperfect launch.

## Checklists
**Before automating a workflow:** Does it repeat? Have I done it once with the agent, step by step? Did one run fully succeed? Only then make a skill.

**Auditing AGENTS.md:** For each line ask: would the agent get this wrong without it, on every turn? If not, delete it or move it into a skill.

**When the agent fails:** Get the exact error, fix it together, confirm it works, update the skill.

## Never
- Pack procedures or general knowledge into always-loaded files.
- Write or install a skill for a workflow that has never succeeded with you.
- Give an agent your personal inbox or credentials to "make it easier".
