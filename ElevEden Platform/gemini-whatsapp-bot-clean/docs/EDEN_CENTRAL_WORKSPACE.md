# ElevEden 2.6.0: Eden at the centre

Chappa and Quantgent now begin with a large central Eden reactor rather than an inline/sidebar card. The same core reacts to voice and status updates. Selecting a workspace opens a panel beside it and the core moves/resizes; closing it brings Eden back to the centre. This is presentation behavior, not a new autonomous execution path.

## Use it

- **Chappa:** Tool library opens the catalogue; Command desk opens the configured command/form and output; Terminal brings the terminal into view; Files and History open beside Eden. Presets remain available from the library. Ask Eden opens the existing typed assistant console.
- **Quantgent:** Trading desk, Strategy lab, Journal and Connections open beside Eden. Guide retains its walkthrough and glossary. The account strip, session indicator and Stop new entries remain available outside the panels.
- **Expand panel / Restore layout** adjusts the space available for the panel while keeping a live Eden core beside it.
- **Return to Eden**, the panel’s close button, or Escape when no dialog owns the keyboard closes the workspace. Opening, closing and switching panels preserve their fields. Closing a panel does not stop a command or a trading session. Use their actual stop/cancel controls.
- On phones the selected workspace unfolds underneath a compact companion core. Closing it restores the large central core. Reduced-motion preferences disable decorative orbit and morph animations.

## Implementation boundaries

`public/eden/stage.js` and `stage.css` are shared presentation modules. `specialist.js` selects this layout for the two central mounts and retains the existing inline fallback. Existing DOM controls are moved, not duplicated; their IDs/listeners and app state remain attached. Quantgent emits a presentation-only surface event when switching screens. Chappa keeps its own command, filesystem and host-capability handlers. Its terminal waits for measurable dimensions before fitting, then refits when a panel opens or changes size. This prevents a hidden initial terminal from stealing focus or using a zero-sized viewport.

No broker credentials, risk limits, strategies, server execution routes or WhatsApp formatter are changed by this release. No VPS restart/deployment is performed by these tests. The app version is 2.6.0; npm dependency versions are unchanged.

## Validation

- All **33/33 master suites passed** in an isolated application copy with credentials, session directories and customer data excluded.
- Chappa browser checks verify a central desktop core, side tool/file/history panels, tool selection, Ask Eden, panel expand/restore, field preservation, single command execution, the three-command queue, local Windows/VPS controls and mobile layout.
- Quantgent browser checks verify a central entry view, panel/guide navigation, chart rendering/drawings, research, imports, mobile layout and that an active fixture trading session continues when returning to Eden. Its settings remain present when reopened.
- A 1366×768 laptop check keeps a prominent core without horizontal overflow. The existing boot browser suite passed through the new Chappa command panel, including replay/skip and reduced motion.
- Desktop and mobile previews use local fixtures, not live client accounts or funded orders.

## Previews

[Chappa · central Eden](previews/chappa-eden-center.png) · [Chappa · command panel](previews/chappa-eden-command.png) · [Chappa · mobile](previews/chappa-eden-center-mobile.png) · [Quantgent · central Eden](previews/quantgent-eden-center.png) · [Quantgent · mobile](previews/quantgent-eden-center-mobile.png).
