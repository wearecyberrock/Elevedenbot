# HES, Human Efficiency System

**Status:** fused (merged into `main`; live deploy waits for the owner's go-ahead)
**Owner:** Shakir
**Added:** 2026-10-26

## What it is
A manhwa-style life "System" in the Assimilis Tools menu. It shows stats from E
to SSS and beyond, plus quests, abilities and a profile card. It fills itself
from WhatsApp, the web UI and agent turns.

## Why we want it
The original Excel workbook (`H.E.S.V2.xlsx`) had to be updated by hand. HES lets
the agent do the logging and the maths. It adapts when classes are skipped, sleep
is bad or writing gets worse.

## Where it would live
`organelle/hes/` (engine and store), `controlplane/hes_api.py` (the `/v1/hes/` API)
and `webui/deployment/hes.*` (the page). The timetable input is in
`../../assimilis-images/school/`.

## Evidence
- `organelle/hes/PLAN.md` (design), `HANDOFF.md` (status and deploy steps),
  `reference/PROMPTS.md` (the owner's own words), `tests/` (unit tests)
- Merged from branch `feat/hes`. The deploy gate check passed (commit 9fefe530).
  A money ledger fed from Gmail bank alerts was added after the merge.
