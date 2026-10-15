# Angel task board

_Snapshot 2026-10-15T20:15:17.575Z. The live board is angel/board.json (local)._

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
| T-007 | open | high | antigravity | Chappa layout: tidy the workspace into tabs, dropdowns and menus |
| T-008 | open | normal | codex | Quantgent layout: fit the Eden tool panel |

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

### T-007 — Chappa layout: tidy the workspace into tabs, dropdowns and menus

- Status: open · Priority: high · For: antigravity · Role: Builder
- Files: modules/chappa-bot/public/index.html, modules/chappa-bot/public/app.js, modules/chappa-bot/public/style.css

Chappa now opens inside Eden's tool panel (Eden's core sits in the left column). Inside Chappa: 1) Remove Chappa's own big Eden core/intro when it runs inside Eden (window.top !== window) - Eden already shows one. 2) Put the tool categories (Omni-Scan, Identity, Domain, Email, God's Eye...) in ONE dropdown or a compact tab bar, not rows of buttons. 3) Terminal / Files / History / Ask Eden become a single top menu or tab strip, not four big cards. 4) The command desk should fill the panel; no nested panel inside a panel. 5) Keep God's Eye working. Keep all tests green (test_chappa_*, test_super_osint_and_defense). Small steps: do the layout only, no new features.

### T-008 — Quantgent layout: fit the Eden tool panel

- Status: open · Priority: normal · For: codex · Role: Builder
- Files: modules/quantgent/public/

Quantgent opens inside Eden's tool panel. Sign-in already shows as a glass card over Eden's core (Eden handles that). After sign-in: use a compact left menu or tab strip for Desk / Research / Connections / Settings, no wasted hero space, tables fill the width, works at 1280x720 and on mobile. Do not change trading logic. Record progress in angel/cloud/codex.json and open a PR.
