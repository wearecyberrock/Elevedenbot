---
title: Error Memory
level: 0
kind: index
status: live
health: healthy
active: true
last_seen: 2026-11-07T15:05:00Z
path: "assimilis-memory/Error Memory.md"
uses: ["[[Assimilis Memory]]"]
parts: ["[[Error Memory - 504 Timeout and GIL Deadlock]]", "[[Error Memory - Assimilis Notes Mobile Dropdowns Ink and Scope Bugs]]"]
see: ["[[Assimilis]]", "[[dashboards/System Status]]"]
tags: [assimilis/memory, assimilis/error-memory, level/0/home]
---

# Assimilis Error Memory

This directory stores post-mortems, incident analyses, root-cause investigations, and engineering repairs across the Assimilis platform.

---

## Incidents Log

| Date | Incident | Status | Impact | Documentation |
|---|---|---|---|---|
| 2026-11-06 | 504 Gateway Time-out & "Message Hermes" Branding Reversion | Resolved | Total WebUI freeze due to Python GIL deadlock on binary git diff regex | [[Error Memory - 504 Timeout and GIL Deadlock]] |
| 2026-11-07 | Assimilis Notes Mobile Dropdowns, 2mm Ink Ticks, IIFE Scope Crash & Per-Page Setup (`v2.6.0`) | Resolved | Mobile dropdowns clipped by `overflow-x: auto`, touch ink cancelled after 2mm without `touch-action: none` + `setPointerCapture`, `AssimilisPrompt` outside IIFE scope, and direct SSH deploy drift | [[Error Memory - Assimilis Notes Mobile Dropdowns Ink and Scope Bugs]] |

---

## Linked Systems
- [[Assimilis WebUI service]]
- [[nginx]]
- [[Assimilis Workspace]]
- [[Assimilis Memory]]
