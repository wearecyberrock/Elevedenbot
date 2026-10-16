# Evolve: the self-improvement loop (design and current state)

Owner's ask (2026-10-16): "press a button and evolve", with regression learning and, later, reverse-engineering of other tools. This note says what the button does today, what guards it, and how it grows without letting an AI rewrite the client's live script on its own.

## Principle

Self-improvement here means **versioned proposals → isolated checks → human review → applied with a snapshot → regression test → keep or roll back**. An AI never edits the live playbook directly. Every step leaves evidence the owner can read.

## What one click does today (`Evolve now`, Burmonte console → Learning)

1. **Record** — the recent WhatsApp transcripts are stored in `evolution.json` (existing analyzer).
2. **Analyze** — flagged bad examples and the last chats are reviewed against the playbook by the analyzer model; each finding becomes a *proposed lesson* in `knowledge/pending_lessons.md` with the conflict it addresses (existing `evolutionAnalyzer.js`).
3. **Simulate** — two adversarial live-simulation scenarios run against the current bot (skeptic, haggler, frustration, prompt injection, …; `modules/simulation/liveSimulator.js`), rotating through the list on each click. Their learnings are recorded and surfaced as proposals, never applied.
4. **Regression gate** — the Burmonte sales regression (`tests/test_burmonte_sales.js`: link on the first reply, funnel steps, follow-ups that respect "going to sleep", zero-token paths) runs in a child process and the result is shown next to the proposals.
5. **Report** — the dashboard shows what was found, how many proposals exist, the regression result and the three newest configuration versions.

Approving a proposal (existing `Approve & Add`) now records a configuration version first (see `modules/business/configSnapshots.js`), writes the lesson, reloads the bot and **runs the regression gate again**; if it fails, the console names the version to restore and the "Configuration versions" row restores it in one click. Rejecting removes the proposal.

Costs: steps 2 and 3 call the configured AI provider (a handful of short requests per click); steps 1, 4 and 5 cost nothing. The button is a System action (administrators).

## Why not fully automatic yet

- Burmonte's script is a client's approved asset; the brief that governs this prototype says to preserve it and put improvements in drafts. The loop above does that.
- Agreement between models, or a simulation "winning", is not evidence that real conversions improve. The next stage adds measurement.

## Next stages (not built)

1. **Version scorecards.** For each configuration version: share of first replies that carried the setup link, median turns to the link, tokens per conversation, handoff rate, follow-ups answered. All of it is already in the conversation ledger; the scorecard binds it to the version id so "better" becomes a number, not a feeling. A/B variants (`knowledge/variants.json`) get the same treatment.
2. **Evidence cards per proposal.** Each pending lesson shows the exact chat lines or simulation turn that produced it, the playbook rule it conflicts with, and the test that would catch a regression.
3. **Scheduled dry runs.** Nightly: record, analyze, simulate, regression — proposals only, with a morning summary. No approvals without a person.
4. **Reverse engineering (REA) as a *tool-ingestion* path, not a chat-learning path.** REA (`morluto/rea`) analyzes software, so its place is Eden's Angel / Chappa: pick a candidate repository or tool → inspect it in an isolated workspace without running its install scripts → produce a capability report and a proposed adapter manifest → implement and test the adapter → an administrator approves it → it appears in the Angel graph as executable (candidates stay non-executable until then). REA is **not in this repository yet**; verifying its package, runtime and licence is the first task of that stage. No REA output is faked anywhere.
5. **Sandboxed code proposals.** When a proposal needs code (a new regex in `salesPlaybook.js`, a new follow-up rule), Angel opens it as a task with a branch, tests and review, like a pull request. Autonomous production rewrites stay out of scope.
