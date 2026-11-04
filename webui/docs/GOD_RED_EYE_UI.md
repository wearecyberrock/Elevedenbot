# God Red Eye: integrated Chappa webapp

God Red Eye is the combined Nose investigation and God's Eye geographic-evidence workspace, not two separately branded tools. Nose supplies case-scoped observations and Red Eye fusion; the geographic view uses those same case records. The original source identifiers and API routes remain unchanged for compatibility.

## Interaction structure

- Persistent Assimilis-branded app navigation: God Red Eye, Sekki, unavailable Malgent. God Red Eye opens as the default workspace, without a three-card dashboard landing page.
- Case rail on desktop, case selector on mobile, current-case context and an explicit New case dialog. Successful case creation clears form fields so permission statements are not accidentally reused.
- Keyboard-accessible Investigate, Evidence, God's Eye and Case access tabs share the selected case. Switching views or cases never starts a lookup.
- Investigation controls retain exact-target scope, case-specific uploads and explicit starts. Evidence supports search and scan-state filtering. Case actions expose the actual JSON export and confirmed revocation; recorded permission details have a separate view.
- The globe is lazy-loaded inside the case workspace, with an evidence-derived location legend. Its GPU resources are destroyed when leaving the view or switching cases. No coordinates, identities, carrier/city locations or provider feeds are fabricated.
- Existing Sekki approval, dismissal, temporary access modes and 12-hour schedule behavior remain. Destructive confirmation no longer steals keyboard focus from the reason field.

## Visual system

The app inherits Assimilis's existing theme tokens, UI font, red accent, dark/light surfaces and focus states. The large glitch-style landing page and equal feature cards are replaced by a compact application header, navigation and internally scrolling case workspace. SVG icons are basic in-house geometric UI shapes, not a new downloaded UI dependency. Source/evidence data remain text-escaped.

## CSP and verification

The official pinned Cesium bundle initializes WebAssembly modules. The existing Content-Security-Policy now adds only `wasm-unsafe-eval` to script-src; it does **not** add JavaScript `unsafe-eval`, extra script origins, remote image permission or network destinations. Adjacent enforced/report-only CSP, remote-image exfiltration and font-policy regressions remain part of the focused checks.

The browser harness uses the real local worker/scanner, actual photo upload/EXIF parsing, JSON export payload and Cesium renderer. It checks desktop and phone-width layout, case switching, dialog Escape, tab keyboard navigation, revocation, draft preservation, renderer cleanup and uncaught application errors. Synthetic fixtures are labelled test material, never production findings. Captured screenshots are reference artifacts; an unavailable image-review provider is not a completed visual review. A fixture is not a signed-in production session or physical-device test.

## Deployment

Publish only the scoped UI/helper/test/document changes from the isolated worktree. Preserve the serving `deploy` branch and unrelated dirty work. Back up exact deployed files, patch only the CSP directive in the independently modified live helper, require idle `/health` before the WebUI restart, and compare served asset hashes and the enforced CSP afterward. The Nose worker and its private store are unchanged. Verify the remote main SHA separately from deployment; retain scoped backups for reversal.
