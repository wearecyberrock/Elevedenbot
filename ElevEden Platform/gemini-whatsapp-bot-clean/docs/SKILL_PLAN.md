# Skill system plan (for Hermes on the VPS, then the other agents)

Status: plan only. No code or server change is made by this document. Hermes proposes each change through Angel and waits for Master Russell's Yes before touching server code (see `hermes/SOUL.md`).

## 1. What was analysed

Source folder `Desktop/skill list` was handed over as the skill list. On inspection it holds nothing usable:
- `skill_database.txt` is empty (0 bytes).
- `SKILL.md` is a one-line pointer to `marketing-skill/skills/social-media-analyzer/SKILL.md`, a path that does not exist on this machine.

So the real skills that exist today were analysed instead:

| Skill / procedure | Where | Type | Notes |
|---|---|---|---|
| `burmonte-customer-communication` | `.agents/skills/` | Sales playbook (client asset) | Good SOP; only visible to agents that read `.agents/skills`. Not visible to Hermes. |
| `eden-whatsapp-bridge` | `hermes/skills/` | Hermes skill (how the bridge and wake words work) | The only skill Hermes actually loads. |
| `safe-production-deployment` | `docs/skills/*.md` | Procedure | Strong, but a plain doc with no front matter, so no agent loads it automatically. |
| `eden-whatsapp-reliability` | `docs/skills/*.md` | Procedure | Same problem. |

## 2. Problems found

1. **Skills live in three places** (`.agents/skills`, `hermes/skills`, `docs/skills`) with no single index, so each agent sees a different set.
2. **Two good procedures are not skills.** They lack the `name`/`description`/`triggers` front matter, so Hermes never selects them.
3. **No quality bar or owner.** Nothing says who maintains a skill, when it was last verified, or what happens when it goes stale.
4. **Hermes has only one skill**, while it is the agent that watches the server day and night.
5. **No link between mistakes and skills.** The platform already logs mistakes and lessons (learning loop); lessons that repeat should become skills, but nothing does that.
6. **Missing pointer target.** The social-media-analyzer skill referenced in the folder was never added.

## 3. Standard (one format everywhere)

Every skill is a folder `skills/<name>/SKILL.md` with:

```
---
name: kebab-case-name
description: one sentence: what it does and when to use it
triggers: [short phrases]
owner: hermes | claude | antigravity | codex | human
audience: hermes | all-agents | client-bot
last_verified: YYYY-MM-DD
---
```
Body: When to use, Steps, Commands (exact), Verify (how to prove it worked), Never (hard limits). Keep under ~150 lines; move long reference to `references/`.

Rules:
- One canonical location: `skills/` at the repo root. `.agents/skills` and `hermes/skills` get generated copies (a small sync script), so Antigravity and Hermes read the same text.
- Client sales skills (Burmonte) stay marked `audience: client-bot` and are never shown to other tenants.
- No secrets, phone numbers or customer data inside a skill.
- A skill never grants permission. Approval rules in `hermes/SOUL.md` and `AGENTS.md` always win.

## 4. Skills to create (priority order)

| # | Skill | Owner | Why |
|---|---|---|---|
| 1 | `angel-propose-and-apply` | hermes | The exact propose, approval, apply, test, commit, restart, revert loop Hermes must follow. |
| 2 | `vps-health-check` | hermes | Read `journalctl -u eleveden`, service state, disk, WhatsApp readiness, test marker; report only what evidence shows. |
| 3 | `safe-production-deployment` | hermes | Promote the existing doc (add front matter). |
| 4 | `eden-whatsapp-reliability` | hermes | Promote the existing doc. |
| 5 | `mistake-to-skill` | hermes | Turns repeated entries in the mistakes/lessons log into a draft skill for approval. |
| 6 | `bot-reply-audit` | claude | Replay stress-test customers and score replies; flag regressions after prompt or code changes. |
| 7 | `release-review` | claude | Review checklist before push: tests, secrets scan, file overlap. |
| 8 | `chappa-defensive-triage` | antigravity | Standard flow for Super OSINT / defense scans with scope note and audit log. |
| 9 | `social-media-analyzer` | codex | TikTok/Instagram content analysis for ElevEden Media Marketing (the skill the empty folder pointed to). Needs a source decision first, see section 7. |
| 10 | `quantgent-paper-review` | claude | Review paper-trading results honestly before any real-money request. Real money always needs Master Russell's approval. |

## 5. How Hermes uses this (VPS)

1. Shakir pushes this plan; Hermes does `git fetch`, reads `docs/SKILL_PLAN.md`.
2. Hermes proposes phase 1 (below) with `node angel/angel.js propose hermes "Skill system phase 1" --files skills/,scripts/sync-skills.js --plan "..." --tests "node tests/test_skills.js" --git`.
3. After Master Russell approves, Hermes applies it, runs the tests, commits only the approved files, pushes, restarts Eden if code changed, and records a note on the board.
4. Hermes never edits `.env`, `sessions/`, or customer data, and reverts at once if Eden is unhealthy after a restart.

## 6. Phases and delegation

**Phase 1: structure (Hermes proposes, Claude reviews)**
- Create `skills/` with the standard, move the two `docs/skills` files into it with front matter, copy the existing two skills.
- `scripts/sync-skills.js` copies `skills/` into `.agents/skills` and `hermes/skills`; `tests/test_skills.js` checks front matter, no secrets, no duplicate names, every `audience: client-bot` skill is excluded from the shared set.

**Phase 2: new skills 1, 2, 5 (Hermes)** then 6, 7 (Claude), 8 (Antigravity), 10 (Claude), 9 (Codex, after the source decision).

**Phase 3: feedback loop**
- Weekly (Hermes schedule): list lessons that repeated 3+ times, propose a skill for each; mark skills not verified in 60 days as stale.

Angel tasks (exported to `angel/TASKS.md`): T-001 phase 1 (hermes); T-002 review (claude); T-003 chappa-defensive-triage (antigravity); T-004 bot-reply-audit, release-review, quantgent-paper-review (claude); T-005 angel-propose-and-apply, vps-health-check, mistake-to-skill (hermes); T-006 social-media-analyzer (codex, blocked on the decision below). If the VPS board already has other tasks the ids may differ, so match by title.

## 7. Open decisions for Master Russell

1. The `skill list` folder was empty. Do you want to add the real skill files (or the `marketing-skill` repo) to it? Until then skill #9 waits.
2. Do you want the Burmonte sales skill visible to Hermes, or kept only for the client bot?
3. Approve phase 1 so Hermes can propose it on the VPS.
