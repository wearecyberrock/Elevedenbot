---
name: "{Client name}"
description: "{one line: what we're building for them}"
status: lead
started: "{YYYY-MM-DD}"
---
# {Client name}

One client, six stages. Status is the `status:` line above: `lead → intake → requirements → proposal → build → handover → support → closed` (or `dropped`). Set it when a stage's check passes.

| Stage | Contract | Leaves |
|---|---|---|
| 01 | [intake](01_intake/CONTEXT.md) | `01_intake/output/brief.md` |
| 02 | [requirements](02_requirements/CONTEXT.md) | `02_requirements/output/srs.md` |
| 03 | [proposal](03_proposal/CONTEXT.md) | `03_proposal/output/proposal.md` |
| 04 | [build](04_build/CONTEXT.md) | `04_build/output/build-log.md`, `test-report.md` |
| 05 | [handover](05_handover/CONTEXT.md) | `05_handover/output/handover.md`, `user-guide.md` |
| 06 | [support](06_support/CONTEXT.md) | `06_support/output/change-requests/`, `lessons.md` |

Raw material from the client (call transcripts, their documents, photos) goes in `01_intake/input/`.
