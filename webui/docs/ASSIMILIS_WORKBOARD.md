# Workboard presentation and navigation

Workboard is the English product name for the existing native Kanban queue.
The sidebar, main heading, titlebar, empty/help text and Memory entry use the new
name. Other locales keep their existing translations and use English fallback
for new keys. Internal panel IDs, DOM IDs, translation keys, API routes, CLI
commands, board slugs and stored status codes intentionally remain unchanged.
No board, card, history, assignment or workflow data is migrated or deleted.

## Shared interface changes

- Native search now sits inside the main board. Its ID/handler are preserved.
- A frontend stage filter starts on Stages with work, avoiding a wall of empty
  columns. All stages restores every supplied column and drag/drop destination;
  individual stages can be selected. Reset clears stage/search/native filters.
- A responsive grid uses vertical scrolling on phones instead of requiring a
  wide horizontal board. Cards retain native open, keyboard and drag handlers.
- Native board switching stays in the header, alongside a clear New work action
  and Back to chat. Phone Workboard admission respects the native panel guard
  and then closes the navigation drawer.
- Advanced filters and existing dispatcher actions live under a collapsed
  Filters & automation panel (Filters on phones). Browsing opens no worker.
  Native confirmation, request paths and authorisation remain authoritative.
- Existing native controls are moved, not cloned. Disabled and hidden states
  are preserved; options dismiss by Escape or outside click. Install Assimilis
  stays at the bottom of navigation.

## Verification and limitations

25 selected browser checks passed, including owner/client synthetic paths,
search, populated/specific/all-stage filtering, board-switch routing, native card
navigation, 320/390/1440px geometry, mobile drawer admission, return to chat,
hidden/disabled control state, Escape/focus, draft preservation and existing
account, Memory, installation and mobile-header checks.

80 selected native Python regressions passed; 21 optional checks skipped.
Source-only coverage was deliberately updated from the old English Kanban label
to Workboard while preserving the stable native identifiers. The final code also
passes JavaScript parsing and Git whitespace checks.

Staged assets were exercised against the real native owner page and its own
read APIs at desktop and phone sizes, using the trusted loopback operator route
and blocking every mutating HTTP request. The existing two cards were visible;
no dispatcher, configure, task edit or real board switch was submitted. This is
not a public login test or an end-to-end restricted-client authorisation audit.
A separate fresh-context signed-in source review reported no blocking issue.
Additional tests cover its hidden/disabled-control concern. Evidence is under
`/root/.hermes/cache/scratch/workboard-evidence/`; isolated Python evidence is
`/root/.hermes/cache/scratch/workboard-tests-c8733756/`.

Snapshots were inspected through the existing signed-in image route. An early
fixture screenshot captured a drawer mid-transition; tests now wait for the
real CSS transition and native-page inspection confirmed phone drawer closure.
No provider credentials, spending caps, scheduled jobs or bot playbooks changed.

## Deployment and rollback

The common frontend is used by owner and contained client workers. References
are cache-versioned as workboard-v1; existing browser tabs need a refresh, not a
forced reload. Deployment must read back the exact served files and client
mounts; no WebUI service restart is needed for this static change.

Revert the scoped frontend commit to restore the previous appearance. Preserve
all queue stores and source compatibility IDs; no data migration is needed.
