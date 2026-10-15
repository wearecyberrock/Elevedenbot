# Angel task board

_Snapshot 2026-10-15T17:13:10.462Z. The live board is angel/board.json (local)._

## Agents

| Agent | Role | Device | Working on |
| --- | --- | --- | --- |
| Claude Code | Builder & reviewer | this computer | - |
| Antigravity | Builder | this computer | - |
| Codex (GPT Pro) | Builder & researcher | cloud | - |

## Tasks

| ID | Status | Priority | Owner | Title |
| --- | --- | --- | --- | --- |
| T-001 | done | high | antigravity | Chappa cleanup: remove redundant OSINT tools |
| T-002 | done | high | codex | Eden: move System and Settings into a top-bar menu/icon |
| T-003 | review | high | claude | Write docs/EDEN_HUD_DESIGN.md (Jarvis-style but usable) |
| T-004 | open | normal | codex | Implement the Eden HUD shell from the design spec |
| T-005 | review | normal | claude | Write docs/GODS_RED_EYE_FUSION_PLAN.md |
| T-006 | open | normal | claude | Review all finished work |

## Task details (unfinished work)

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
