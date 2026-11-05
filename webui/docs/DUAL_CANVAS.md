# Dual-mode Chappa canvas integration

The production Chappa workbench uses `static/assimilis-chappa-osint.js` and
`static/assimilis-redeye.css` through the existing authenticated WebUI.
The `frontend/` React tree added in release `1efe025d` is separate source;
it is not mounted as an additional production app and requires no production
npm install for this deployment.

## Controls

- Tools opens the searchable catalog drawer. Close it with its close button
  or Escape while focus is inside the workbench.
- Tab in the empty terminal input, or the mode badge, switches CMD / AI.
- CMD retains authorized tool execution and legacy natural-language target
  extraction. It does not grant unrestricted shell execution.
- Explicit AI mode submits through the existing Chappa chat path, independently
  of whether an executable lookup tool is selected. Actual scans still need
  a valid authorization case and an available tool.
- Visual Inspector / Ctrl+B opens the inspector; its close button dismisses it.
- Ctrl+Space or Cmd/Ctrl+K focuses the main input while in the workbench.
- Desktop inspector uses 45% of the workspace; on narrow screens it overlays
  the terminal at a usable width. The single-row toolbar scrolls horizontally
  on narrow screens. The workbench consumes host height rather than adding a
  second viewport below the outer app navigation.

## Regression checks

Run `node --test` with these explicit files:

- `webui/tests/test_dual_mode_terminal_canvas.cjs` (source checks only)
- `webui/tests/test_dual_mode_behavior.cjs` (isolated browser/API fixture)
- `webui/tests/test_dual_canvas_layout.cjs` (desktop/phone pointer and geometry)
- `webui/tests/test_chappa_module_picker.cjs`
- `webui/tests/test_chappa_osint.cjs`

The isolated AI fixture verifies request routing and structured table/graph
rendering; it does not prove a live model inference. Deploy through
`controlplane/deploy_live.sh` with exported TMPDIR. Preserve unrelated launcher
changes and retain the script's state backup and previous commit for rollback.
