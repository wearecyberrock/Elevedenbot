# Assimilis Memory

One Obsidian vault holding two things: the owner's notes, starting with the
class notes in `school/`, and a map of the whole Assimilis system in `system/`.
It is the seed of the Assimilis Memory tool (queue item 4). The plan to make it
live on the server is in `PLAN.md`.

## Open it

Install Obsidian (free, including for commercial use) on your PC or laptop.
Choose "Open folder as vault" and pick this `assimilis-memory` folder. All 9
community plugins come with it, already set up.

- Home note: `Assimilis.md`. Press Ctrl+G for the graph of the whole system.
- Live tables: `dashboards/System Status.md` (uses the Dataview plugin).

## What is in it

| Path | What |
|---|---|
| `Assimilis.md` | Home: the levels, the colours, where to start |
| `system/` | One note per part of Assimilis, from GUI (level 0) down to skills (level 4) |
| `dashboards/` | Dataview tables: failing parts, active parts, everything by level |
| `school/computer-science/` | Class notes (COMP2130, COMP2140, COMP2190, COMP2201, FOUN1014) |
| `attachments/` | Images pasted into notes |
| `.obsidian/` | Vault settings and the plugins |
| `.copilot/`, `.smart-env/`, `copilot/` | Data the Copilot and Smart Connections plugins keep |

## How a system note works

Each note in `system/` has properties at the top:

| Property | Meaning |
|---|---|
| `level` | 0 GUI, 1 service, 2 organelle or tool, 3 engine or module, 4 skill |
| `status` | `live`, `staged`, `queued`, `legacy` (as in `ASSIMILATION_QUEUE.md`) |
| `health` | `ok`, `degraded`, `failing` or `unknown`; written by the System Mirror |
| `active`, `last_seen` | whether an agent or job is working in that part right now |
| `uses`, `parts`, `see` | typed links, the same node format ANANSI uses |
| `tags` | `level/…`, `status/…` and `health/…`; the graph colours come from these |

Graph colours: red = failing, orange = degraded, green = healthy. Otherwise a
note is coloured by level: cyan GUI, blue services, purple organelles,
amber engines, teal skills, grey legacy. Class notes are slate.

## Plugins and their licences

Plugins run inside Obsidian on your own computer. Using them there is fine.
Copying their code into Assimilis depends on the licence:

| Plugin | Licence | Code reusable in Assimilis? |
|---|---|---|
| Dataview, Calendar, Text Generator, Quiz Generator, Claudian, Math Convert | MIT | yes, with credit |
| Copilot (`copilot`) | AGPL-3.0 | no: would force Assimilis to publish its source |
| Advanced Tables (`table-editor-obsidian`) | GPL-3.0 | no |
| Smart Connections | Smart Plugins licence (custom) | no: forbids competing Obsidian-style products |

Obsidian itself is closed source but free for every use. It is not
redistributed here; only the vault (Markdown files and settings) is.
