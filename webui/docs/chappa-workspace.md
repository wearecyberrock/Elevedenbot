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

The shared top navigation contains the app dropdown, workspace view, case and
New case controls in one 44px row. There is no duplicate workspace title bar.
Each tool row has an expand icon opening a details dialog; details reserve no
sidebar height. Escape closes the dialog and restores focus to its expand icon.

The normal manual terminal now enters the dedicated, network-enabled toolbox.
Sidebar selection opens the exact native tool/menu in a real PTY; the expand icon
opens information only. Manual use does not require a reviewed dashboard adapter.
`hackingtools` opens its persistent bash shell, `hackingtool` opens the native TUI,
and `hackingtools --tool TOOL_ID` opens a specific native menu. Named tmux sessions
survive browser disconnects. Type normally; `/quit` leaves the main Textual TUI.

The owner-only host wrapper is `/opt/assimilis/integration/hackingtool/toolbox_cli.py`.
It checks the expected container/mount/network configuration and never silently
falls back to an owner-host shell. Public internet is enabled; private/metadata
networks, host services/files, Docker socket and host devices remain blocked.
Manual installations survive stopping/starting the same container. Recreating it
needs a tested backup/migration of both installation layer and named volumes.

The original network-disabled, non-root launcher remains `hackingtool-sandbox`.
It preserves its pinned source/hash checks and original MIT notice. Five upstream
high-severity shell-execution findings are not a safety certificate or approval
for unrestricted host execution. The normal manual interface is isolated in the
dedicated toolbox, not imported into the privileged agent process.

See [HackingTools instructions](../../hackingtools/README.md) for source-collection
exclusions, hardware requirements, persistence and manual batch usage. Browser
checks exercise production PTY code with disposable HTTP session/case fixtures;
they are not a signed-in public-account or all-tools compatibility test.

Managed Nose, Sherlock and Subfinder lookups retain their existing worker
availability checks, case authorization, module/type selection, single/batch
contracts and CSV target-column parsing. New-case requests use the worker’s
`targets: [{target, type}]` schema. No automatic lookup runs on opening
the workspace, selecting a case or changing views. Selecting a native tool opens
its menu, not an unattended scan. Case details contains
photo uploads, report export and explicit revocation. Source evidence,
cancellation, geographic limitations and map attribution remain available.

## Toolbox inventory and manual batches

All 219 catalogue entries have purpose/risk/requirements metadata. The toolbox's
read-only inventory refreshes installation state periodically. Executable
presence, source presence, manual menu availability, reviewed automatic readiness
and last-run success are separate fields. Device/desktop/lab warnings describe
requirements, not a claim that every mode has been tested.

`toolbox-batch` fans out literal argv commands into one process per target, capped
at four. Recognised heavy/device executable names are limited to one; scripts
and custom wrappers need the recommended `--parallel 1` set explicitly. It keeps
per-job JSON/stdout/stderr, exit status, deadlines and individual cancellation in
`/workspace/.toolbox-batches/`. Use noninteractive CLI arguments with `{target}`;
it cannot answer arbitrary interactive menus. Manual logs are not automatically
inserted into dashboard case records. Dashboard-managed runs remain separate.

## Runtime status and per-target batches

The sidebar and expand popup use the worker's runtime inventory, not the old
static catalogue flags. All 219 entries have a checked status: Ready,
Installed · not enabled, Executable missing, or Not verified. A binary found in
PATH does not establish its provenance, version or a working adapter. Script,
group and documentation entries without a reliable executable probe remain
unknown rather than being called installed. The popup includes purpose,
installation state, readiness reason, verified version/licence when available,
check time, batch mode, and the latest run's state/errors for the selected case.

The existing verified Nose, Sherlock and passive Subfinder adapters retain
network access through the non-root Chappa worker. Only the exact Subfinder
catalogue entry maps to the Subfinder adapter; selecting an unrelated catalogue
tool must never silently run Nose or Sherlock instead. Selecting prepares a run;
Run is explicit. Missing/unreviewed adapters cannot execute arbitrary catalogue
shell recipes or automatic installers.

Job consoles is a workspace view. A batch deduplicates and validates up to 20
targets and creates one bounded child-process job per target, even for an
adapter with a single-target CLI. Worker concurrency defaults to four. Each job has
its own ID, target, status, bounded stdout/stderr tail, exit code and cancel
control, with a shared batch ID and Cancel this batch. These are background
process-output consoles, not cloned interactive shells. The existing interactive
PTY remains separate and connected when changing views. Scope, revocation,
queue limits and timeout controls remain enforced. Process output is rendered
as text, never executable HTML.

The worker's current release is `/opt/assimilis/components/chappa/releases/0.3.0`;
`0.2.1` is preserved as fallback. Case state was backed up under
`/opt/assimilis/rollbacks/chappa-toolbox-20261105T175927Z` before the worker-only cutover.
No owner WebUI restart was required. API paths and existing state fields remain
compatible; new job metadata is additive.

Live evidence: `/opt/assimilis/reports/chappa-job-console-live.json` records a
real two-target phone-format batch, duplicate removal, separate outputs and exit
code 0 for both jobs. Those fictional-number diagnostics did not send messages.
`/opt/assimilis/reports/chappa-subfinder-live.json` records the actual passive
Subfinder invocation: the process launched, but crt.sh timed out and the result
was correctly failed, not a clean zero-finding success. Both diagnostic case
authorizations were revoked and read back afterward. Catalogue presence and
runtime readiness are not claims that every upstream provider works.

Verification additions: `tests/test_chappa_tool_status.cjs`,
`tests/test_chappa_job_consoles.cjs`, and worker `tests/tool-jobs.test.cjs` cover
runtime status, actual adapter selection, batch IDs, per-target output,
cancellation and concurrency. Offline service-account holdouts exercise the
real Sherlock binary and HTTP worker with networking disabled, asserting truthful
failure rather than claiming real external findings.

## Assimilis conversation and views

The chat uses `/api/chat/start` and its live SSE stream. It uses normal Assimilis
sessions, without a local synthesis fallback. Errors stay visible, Stop calls
the existing cancellation endpoint, and the expand action opens that same
session in the main dashboard. Approval/clarification events offer a handoff to
the main dashboard’s existing input controls.

Session creation and recovery both consume the native `{session: {...}}`
response envelope. Browser fixtures must preserve that envelope rather than
inventing a top-level `session_id`; otherwise fixture chat can pass while the
production client rejects every successfully created session.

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
