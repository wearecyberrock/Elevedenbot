# Angel task board

_Snapshot 2026-10-15T16:57:34.653Z. The live board is angel/board.json (local)._

## Agents

| Agent | Role | Device | Working on |
| --- | --- | --- | --- |
| Claude Code | Builder & reviewer | this computer | - |
| Antigravity | Builder | this computer | - |
| Codex (GPT Pro) | Builder & researcher | cloud | T-002 |

## Tasks

| ID | Status | Priority | Owner | Title |
| --- | --- | --- | --- | --- |
| T-001 | review | high | antigravity | Chappa cleanup: remove redundant OSINT tools |
| T-002 | claimed | high | codex | Eden: move System and Settings into a top-bar menu/icon |
| T-003 | review | high | claude | Write docs/EDEN_HUD_DESIGN.md (Jarvis-style but usable) |
| T-004 | open | normal | codex | Implement the Eden HUD shell from the design spec |
| T-005 | review | normal | claude | Write docs/GODS_RED_EYE_FUSION_PLAN.md |
| T-006 | open | normal | claude | Review all finished work |

## Task details (unfinished work)

### T-001 — Chappa cleanup: remove redundant OSINT tools

- Status: review · Priority: high · For: antigravity · Role: Builder
- Files: modules/chappa-bot/tools/, tests/test_super_osint_and_defense.js

Super OSINT (scan_auto/person/domain/email/ip/darkweb) replaces the standalone sherlock, maigret, holehe, theharvester, hackingtool and httpx tool commands. Remove those tool JSONs and any menu/catalog entries and docs that reference them. Keep defense_guard, nmap, exiftool and God's Eye. Update tests and any tool-count assertions. Make it clean.

### T-002 — Eden: move System and Settings into a top-bar menu/icon

- Status: claimed · Priority: high · For: codex · Role: Builder
- Files: public/eden/shell.js, public/eden/app.css, modules/access/public/

Remove System and Settings from the main nav. Add a gear/menu icon in the top bar (admin only) that opens System, Settings, Users & access, Angel. Keep tests green (tests/test_dashboard_entry.js).

### T-003 — Write docs/EDEN_HUD_DESIGN.md (Jarvis-style but usable)

- Status: review · Priority: high · For: claude · Role: Manager

Decide: Eden face dims into a persistent core while glass panels carry the work; how the core moves (center for home, side/corner when an app is open); sign-in pages such as Quantgent as glass panels; usability rules; motion budget.

### T-004 — Implement the Eden HUD shell from the design spec

- Status: open · Priority: normal · For: codex · Role: Builder
- Wait for: T-002, T-003
- Files: public/eden/core.js, public/eden/workspace.js, public/eden/app.css

Follow docs/EDEN_HUD_DESIGN.md. Persistent dimmed core, glass panels, improved morph between apps.

### T-005 — Write docs/GODS_RED_EYE_FUSION_PLAN.md

- Status: review · Priority: normal · For: claude · Role: Manager

Fuse God's Red Eye (Super OSINT) with God's Eye: an IP/domain/location finding auto-plots on the 3D map; list improvements to Super OSINT; data flow and phases.

### T-006 — Review all finished work

- Status: open · Priority: normal · For: claude · Role: Reviewer
- Wait for: T-001, T-002, T-004

(no details)
