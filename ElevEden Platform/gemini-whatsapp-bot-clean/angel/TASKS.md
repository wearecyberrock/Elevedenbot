# Angel task board

_Snapshot 2026-10-16T01:32:28.608Z. The live board is angel/board.json (local)._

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
| T-009 | open | high | codex | Wire God's Red Eye fusion into Nose and the viewer bridge |
| T-010 | open | high | codex | Build and serve the vendored God's Eye viewer behind /chappa/viewer/ |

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

### T-009 — Wire God's Red Eye fusion into Nose and the viewer bridge

- Status: open · Priority: high · For: codex · Role: Builder
- Files: modules/chappa-bot/nose/service.js, modules/chappa-bot/viewer/, modules/chappa-bot/scripts/super_osint.py, index.js

The fusion engine is built and tested in modules/redeye (do not edit it; ask Claude for changes). Read docs/GODS_RED_EYE_FUSION_PLAN.md section 6 and modules/redeye/README.md. Steps: 1) After a Nose scan completes call redeye.fuse(result), store it with the case, show fusion.findings in Findings, fusion.entities[id].region in entity detail, and fusion.attribution (credits, required by the OSM licence) in the Map footer. 2) Mount modules/redeye/router.js with loadResult wired to the existing actor-scoped case lookup. 3) In the viewer bridge post redeye.godseye.embedMessage(view,id) as the gev:view message and use redeye.godseye.viewUrl() for links; replace the hardcoded localhost:4173 ...zoom=14 link in super_osint.py (zoom is not a God's Eye parameter). 4) Add a photo upload or file path option so Nose file scans use redeye.parseExif / exifToFragment (fills the 'no EXIF/GPS' gap). Add tests; keep test_redeye.js green.

### T-010 — Build and serve the vendored God's Eye viewer behind /chappa/viewer/

- Status: open · Priority: high · For: codex · Role: Builder
- Wait for: T-009
- Files: scripts/, modules/chappa-bot/viewer/, docs/

God's Eye View is vendored at 'ElevEden Platform/gods-eye-view' (MIT, by Bilawal Sidhu; see its VENDORED.md; keep the credit visible in the product). Needs Node >=24.14 <25 or >=26 <27: check the VPS first. Build with 'vite build --base=/chappa/viewer/' (verify assets and workers load under that base), run it on 127.0.0.1:4173 as a service, set GEV_EMBED_FRAME_ANCESTORS to the Eden origin (its pages send X-Frame-Options DENY otherwise, which the Nose health probe rejects) and GEV_ALLOWED_HOSTS to the public host name, pick a distinctive string from its page as CHAPPA_GODEYE_HEALTH_MARKER. No API keys are needed to start. Add a deploy script step (do not commit node_modules or dist). Verify in a real browser: ?embed=1 loads in the Chappa panel, gev:ready arrives, and a gev:view message from redeye shows pins.
