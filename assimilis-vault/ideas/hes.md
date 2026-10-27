# HES, Human Efficiency System

**Status:** in digestion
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
- Branch `feat/hes`: `organelle/hes/PLAN.md` (design), `HANDOFF.md` (what's left),
  `reference/PROMPTS.md` (the owner's own words)
- Not merged or deployed yet. The core unit tests still need to be written.
