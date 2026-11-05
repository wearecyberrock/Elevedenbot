# Chappa workspace

God’s Red Eye uses Assimilis’ existing dashboard palette, typography, surfaces,
navigation and composer treatment. Its old HTML imitation of a terminal and the
tool/inspector drawers have been replaced. Sekki and Malgent keep their existing
entry points.

On desktop the tools, terminal and Assimilis conversation are visible together.
The dividers support dragging and keyboard arrows. Below 800px, Tools,
Workspace and Assimilis switch between full-width panes without discarding the
other panes. The view picker changes the center between Terminal,
Relationships, Evidence, Charts, God’s Eye, History and Case details.

## Terminal and tools

Connect creates or resumes a dedicated WebUI session for the selected case (or
the scratch workspace). The xterm surface uses the existing authenticated PTY
start/input/output/resize routes. Input is serialized per session. Switching
center views keeps the PTY and output subscription; switching cases detaches
the viewer and reconnects that case’s session on demand. Closing Chappa
disposes the renderer, observers and subscriptions. Unwatched shells follow the
existing server idle reaper; the frontend does not kill a running shell merely
because another view was selected.

HackingTool TUI sends `hackingtool` to that shell after an explicit click. The
command must be installed in the server’s shell PATH. This UI change does not
install HackingTool, declare all 219 catalog entries installed, or map unrelated
tools to Nose. Catalog selection shows documentation and the entry’s command;
Paste command inserts the command without Enter. An unavailable executable is
reported by the real shell. A real installed TUI controls its own screen and
keyboard input; it is not rebuilt as HTML.

Managed Nose, Sherlock and Subfinder lookups retain their existing worker
availability checks, case authorization, module/type selection, single/batch
contracts and CSV target-column parsing. New-case requests use the worker’s
`targets: [{target, type}]` schema. No lookup or shell command runs on opening
the workspace, selecting a case/tool or changing views. Case details contains
photo uploads, report export and explicit revocation. Source evidence,
cancellation, geographic limitations and map attribution remain available.

## Assimilis conversation and views

The chat uses `/api/chat/start` and its live SSE stream. It uses normal Assimilis
sessions, without a local synthesis fallback. Errors stay visible, Stop calls
the existing cancellation endpoint, and the expand action opens that same
session in the main dashboard. Approval/clarification events offer a handoff to
the main dashboard’s existing input controls.

Case IDs own their sessions and chat state. The storage namespace includes
the current profile and app path. Browser-tab storage retains session references
and drafts; saved messages come from the server session. Active chat streams
reattach on reopening. Context is captured before the async request, so changing
cases cannot replace an outgoing request’s targets or evidence. Ordinary chat
does not attach terminal output by default. Analyze output, Send selection and
the Terminal context checkbox are explicit attachment paths.

Relationships show targets and discovered entities from completed saved runs,
with observations linked to run IDs in the JSON export. Charts currently show
run-status counts. A chat request mentioning these views opens the corresponding
center view and includes an Open action in the reply. These views use saved case
records; they do not execute model-generated HTML or silently turn hypotheses
into evidence. God’s Eye continues to use the existing offline Cesium adapter.

## Verification

Browser regressions use disposable case fixtures and the production PTY module
with a temporary HOME/workspace and no provider credentials. Chat SSE fixtures
verify routing, rendering, context and failure handling, not a live model call.
The Nose integration browser tests use the real local case worker and fixed
scanner, including photo metadata through the offline 3D globe.

Run the Playwright workspace suite:

```sh
node --test tests/test_chappa_workspace.cjs tests/test_chappa_module_picker.cjs tests/test_chappa_terminal_transport.cjs
```

The harness accepts `CHAPPA_CHROMIUM`, `CHAPPA_TEST_PYTHON` and
`CHAPPA_XTERM_VENDOR` (a directory with xterm.js, xterm.css and addon-fit.js).
`CHAPPA_SCREENSHOTS` writes desktop, narrow, light-mode and phone evidence.
Install browser-test tools outside the application’s runtime dependencies.
Legacy Chappa/Sekki integration tests accept `CHAPPA_PUPPETEER` or a resolvable
`puppeteer-core` package, plus `CHAPPA_CHROMIUM`.

Run bridge and neighboring terminal checks through `./scripts/test.sh` with
isolated Hermes state as documented in AGENTS.md. A live-server rollout must
separately verify its signed-in session, model response and installed
`hackingtool` executable. No live service is restarted by these tests.
