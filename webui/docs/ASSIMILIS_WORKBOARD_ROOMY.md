# Workboard: roomy same-tab workspace

## Behaviour

Workboard stays inside the existing authenticated WebUI tab. It is not a new
window, external app, iframe, queue, or authority boundary. While selected on
larger screens, the empty native panel sidebar and file panel are hidden with
scoped CSS; their stored layout state is unchanged. Navigation opens the native
sidebar on desktop and the native drawer on phones. Back to chat restores the
surrounding interface and preserves the unsent chat draft.

Everyday controls remain visible: board selector, search, stage, New work and
Back to chat. New board and All agents are now under Filters & automation.
Opening a task uses the entire content area, hides board-only filters and the
board, wraps long titles/prose/unbroken strings, and provides vertical scrolling.
Change stage and Activity & dependencies are disclosures retaining the existing
native buttons, task IDs, inputs, handlers and server authorization. No control
is cloned. Native task-open success toast was removed because the task heading
already supplies the same information and the toast obscured phone navigation.
Errors still use the native notification path.

## Styling and motion

The restrained surface/border design uses existing theme tokens and Assimilis's
red accent; Wha Gwan's separate green identity is unchanged. Motion 14.7.1 is
reused from the exact Wha Gwan artifact and independently checked against
https://unpkg.com/motion@14.7.1/dist/motion.js. See the adjacent provenance JSON
for bytes/hashes and `static/workboard-motion-LICENSE.md` for upstream MIT notice.
No package installation, framework or CDN dependency was added. Anime is not
loaded alongside a second animation engine. The historical assimilis-ui launcher
currently targets a missing cli.py; this release does not claim that CLI worked
or repair it as an unrelated side effect.

The local Motion UMD supplies a 180ms low-distance entry animation only. Motion
is optional and failure leaves content usable. JS respects reduced motion,
cancels on preference changes and on leaving Workboard. Native queue behaviour
and API paths are not animated or replaced.

## Verification

- RED: new detail/disclosure regression timed out before implementation; native
  task-open notification test failed on the overlapping success toast.
- GREEN: 28 selected browser tests passed across Workboard, navigation/account,
  installation, Memory and composed mobile chrome. Tests cover 320/390/768/1440px
  details, long words, comment reachability, wrapping, native detail loading,
  same-tab return, drawer admission, hidden/disabled controls, draft retention,
  normal Motion entry/completion, reduced motion, and pinned vendor/license hashes.
- 80 selected native Python tests passed; 21 optional checks skipped. Run in a
  private-network systemd fixture with disposable home/state and protected live
  stores, via the repository's scripts/test.sh.
- Real native owner-page read-only check at all four widths opened an existing
  card and returned to chat with no horizontal overflow. All mutating requests
  were blocked; the only attempted POSTs were native /api/updates/check calls.
  No task/board/config changes or dispatcher run was submitted.
- Final independent tool-free signed-in-provider source review passed with no
  blocking concerns. Parent tests are separate execution evidence, not a claim
  that the reviewer ran them.
- Real staged desktop/phone images were read through the existing signed-in
  image route after the default vision provider hit its fixed budget wall.
  The final phone image has no task toast over the header and shows the task
  title and readable description. Content below the viewport remains scrollable.

Evidence: `/root/.hermes/cache/scratch/workboard-roomy-evidence/`, browser detail
stress evidence in `workboard-evidence/`, Python receipt in
`/root/.hermes/cache/scratch/workboard-roomy-tests-40a358a9/`.
No public-login or restricted-client end-to-end authorization claim is made.

## Deployment and rollback

Scoped index/panels references plus new roomy adapter/CSS/vendor files are shared
by owner and contained clients. No runtime restart, active-tab forced reload,
queue migration, private-memory change or Wha Gwan edit is needed. Refresh an
existing browser tab to load the cache-versioned assets. Verify served bytes and
active client mounts after promotion. Revert the scoped commit to restore the
prior UI; queue records and layout settings require no restoration or migration.
