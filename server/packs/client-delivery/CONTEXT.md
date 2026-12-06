# The client pipeline

Every client folder has the same six stages. Each stage's `output/` is the next stage's input, and each ends at one check.

| Stage | Job | Leaves | Check |
|---|---|---|---|
| `01_intake` | understand the client's problem in their words | `brief.md` | the client confirms the brief is right |
| `02_requirements` | turn the brief into an SRS | `srs.md` | `_tools/trace.py` passes (every feature traced to tests) |
| `03_proposal` | scope, plan, price, risks | `proposal.md` | the client signs the proposal and the SRS version it names |
| `04_build` | build in increments, test against the SRS | `build-log.md`, `test-report.md` | `_tools/trace.py --report` passes (every test scenario passed) |
| `05_handover` | acceptance, guides, training, keys | `handover.md`, `user-guide.md` | the client signs acceptance |
| `06_support` | changes and care after launch | `change-requests/`, `lessons.md` | the client approves each change before work starts |

## Status

A client's status is one line in its `CONTEXT.md` front matter: `lead → intake → requirements → proposal → build → handover → support → closed` (or `dropped`). Update it when a stage's check passes. `clients/_index.md` is generated from those lines; never edit it by hand.

## Why these stages

They follow the software process from the UWI COMP2140 notes (specification, design and build, validation, evolution) with project steps around them (initiating with the proposal, closing with handover). The boundaries sit where we stop and check with the client, because a wrong requirement caught at the brief costs minutes and caught after the build costs weeks.

## Where client data goes

`clients/` is not committed to git. Client interviews, contacts and data stay on this machine (or a private Drive folder). Never write passwords, API keys or client logins into any file here: see `_shared/house-rules.md`.
