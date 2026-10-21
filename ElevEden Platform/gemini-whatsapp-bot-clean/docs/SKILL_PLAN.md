# Skill system plan (for Hermes on the VPS, then the other agents)

Status: plan only. No code or server change is made by this document. Hermes proposes each change through Angel and waits for Master Russell's Yes before touching server code (see `hermes/SOUL.md`).

## 1. What was analysed

Source: `Desktop/skill list/skill_database.txt`. It lists these sources:

| Source | What it is | Verdict |
|---|---|---|
| `addyosmani/agent-skills` | MIT, original, very popular. 24 engineering skills (spec-driven development, TDD, code review, security and hardening, debugging, CI/CD, git workflow, shipping and launch, planning, context engineering, observability and more) plus hooks, evals and plugin files for Claude, Codex, Gemini and OpenCode. | **Adopt selectively.** Best fit for Hermes and the other agents. Copy only chosen skills, pinned to a commit, and review each (see section 3). |
| `mcpmarket` via `hermes mcp add ... --auth oauth` | A hosted MCP marketplace that needs an OAuth login. | **Hold.** Logging in is yours to do (`hermes mcp login mcpmarket`). It adds third-party tools to the server, so Hermes may use it only after a proposal and your Yes, with the tools it exposes listed first. |
| `wearecyberrock/servers` | Your fork of the official MCP reference servers. | **Reference only.** Pick individual servers (filesystem, git, fetch, memory) as needed; do not deploy the whole fork. |
| `wearecyberrock/mermaid` | Your fork of Mermaid (diagrams from text). | **Use as a library** for architecture and Angel flow diagrams in docs; no skill needed beyond a short how-to. |
| `wearecyberrock/crewAI` | Your fork of CrewAI (multi-agent framework). | **Do not adopt now.** Angel already does delegation; a second orchestrator would duplicate it and add cost. Revisit if Angel hits limits. |
| `social-media-analytics` (text in the file) | A complete skill: evidence-based analysis of post-performance exports, never invents metrics. | **Adopted.** Saved as `skills/social-media-analytics/SKILL.md` unchanged. |

The old pointer file `Desktop/skill list/SKILL.md` (to a missing `marketing-skill` path) is superseded by this.

The skills that already exist in the repo today:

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
6. **Third-party skills are untrusted input.** A skill is instructions an agent follows, so each imported skill needs a review for hidden commands, outbound calls and permission overreach before it is used.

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
| 9 | `social-media-analytics` | codex | Already supplied. Review it and add ElevEden-specific inputs (TikTok exports, the Media Marketing client list). |
| 11 | Selected `addyosmani/agent-skills` | all | Start with: `spec-driven-development`, `planning-and-task-breakdown`, `test-driven-development`, `code-review-and-quality`, `debugging-and-error-recovery`, `security-and-hardening`, `git-workflow-and-versioning`, `shipping-and-launch`. Pin the commit, keep the MIT licence file, review before use. |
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

Angel tasks (exported to `angel/TASKS.md`): T-001 phase 1 (hermes); T-002 review (claude); T-003 chappa-defensive-triage (antigravity); T-004 bot-reply-audit, release-review, quantgent-paper-review (claude); T-005 angel-propose-and-apply, vps-health-check, mistake-to-skill (hermes); T-006 review and adapt social-media-analytics (codex), T-007 import selected addyosmani skills (claude). If the VPS board already has other tasks the ids may differ, so match by title.

## 7. Open decisions for Master Russell
1. Approve phase 1 so Hermes can propose it on the VPS.
2. mcpmarket: do you want it connected on the VPS? If yes, run `hermes mcp login mcpmarket` yourself (OAuth sign-in is not something an agent does for you), then Hermes lists the tools it exposes and proposes which to allow.
3. Should Hermes see the Burmonte sales skill, or should it stay only with the client bot?

## 8. Status (2026-10-20)
Done and pushed: phase 1 (canonical `skills/`, `scripts/sync-skills.js`, `tests/test_skills.js`); skills 1-8 and 10 written; 8 addyosmani skills imported (pinned, reviewed, MIT licence kept in `skills/third-party/`); `social-media-analytics` adopted; Burmonte sales skill is visible to Hermes and all agents (decision: both). MCP plan in `docs/MCP_PLAN.md`.
Still open: mcpmarket login (owner), MCP phase 1 proposal (Hermes, T-008), Codex review of social-media-analytics for ElevEden inputs (T-006), `last_verified` dates and a weekly stale-skill check (phase 3).
To change a skill: edit `skills/<name>/SKILL.md`, run `node scripts/sync-skills.js`, run `node tests/test_skills.js`.
