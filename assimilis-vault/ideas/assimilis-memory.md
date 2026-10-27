# Assimilis Memory, the live system map

**Status:** queued (queue item 4)
**Owner:** Shakir
**Added:** 2026-10-27

## What it is
An Obsidian vault plus a `/memory` page in the Tools menu. Together they show
the whole system as a web of parts, from the GUI down to skills. Failing parts
show in red, and active agents pulse along their connections. It also holds
the owner's notes, starting with the class notes.

## Why we want it
One place to see what every part is doing, to search everything, and to give
the agents a memory they share with the owner (through ANANSI).

## Where it would live
`assimilis-memory/` (the vault seed), a System Mirror service on the VPS,
`controlplane/memory_api.py`, `webui/deployment/memory.*` and the ANANSI Hermes
plugin.

## Evidence
- `assimilis-memory/PLAN.md`: the integration plan for the VPS
- `assimilis-memory/system/`: 34 notes, one per part
