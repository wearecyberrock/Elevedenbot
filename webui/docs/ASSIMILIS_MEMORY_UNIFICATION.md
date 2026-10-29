# Assimilis Memory: one product, existing capability owners

## Owner decision
Use **Assimilis Memory** as the single owner-facing name for notes/recall, the Obsidian-derived system map and Coordination. Retire the separate Angel Tools listing. Do not create duplicate memory stores, maps, task boards or schedulers merely to rename components. Preserve unique existing coordination safeguards and all private state.

## Implemented

- `static/assimilis-memory.{js,css}` supplies one bounded native dialog with System map, Notes & recall and Coordination sections.
- The existing Tools registry `memory` ID and compatibility `system-map` action now open this hub. No arbitrary callback names are accepted. If the hub is absent the fixed dispatcher falls back to the existing system map.
- System map calls the existing read-only map adapter and has a Back to Memory button. The pinned graph remains 36 notes/141 edges; it is not another network map.
- Notes & recall calls the native `switchPanel('memory')` and its existing authenticated session-scoped memory API. No saved-memory contents are fetched into another store or copied to a new vault.
- Coordination reuses native Kanban, current-session Todos and existing schedules via a fixed panel allowlist. Opening schedules does not execute a job.
- The standalone queued `angel` entry is removed from `assimilis-tools.json`. Source files, existing `/angel` compatibility routes, shared task data and approvals are not deleted or rewritten.
- The owner queue marks Angel's standalone product listing retired and its unique backend functions retained pending migration.

## Capability ownership and unfinished backend work

| Capability | Authoritative existing owner | Change |
|---|---|---|
| Owner persistent memory | Native Hermes memory / configured provider | Reused, no migration |
| Obsidian-compatible system documentation | Pinned system-map notes in current workspace | Existing map reused |
| Search of pinned system notes | Existing System Map index | Reused; no live note reindexer |
| Task-board view | Native Hermes Kanban | Reused, no duplicate board |
| Current-turn checklist | Native Todos | Reused; not merged into persistent tasks |
| Schedules | Existing Hermes scheduler | Reused; no second timer or new jobs |
| Proposal approvals, fenced claims, reviews and handoffs | Existing Angel coordination backend | Retained; not newly connected/migrated by this UI change |
| Legacy Angel shared `remember` | Existing legacy backend | Not selected as a new personal-memory authority; data preserved pending scoped migration |
| Automatic ANANSI recall and arbitrary Obsidian vault sync | Separate integration gates | Not activated |

This is a verified unified owner entry and reuse of native workflows, not a completed merger of all backend data models. Do not describe Kanban navigation as migration of Angel's transactional approval/claim semantics. Those require source pinning, scoped adapters, conflict/replay/privacy tests and a backed-up migration/rollback before retirement. Do not stop working transports or remove legacy source merely because its navigation entry was removed. Client stores and approved bot personalities remain separate.

## Verification

Parent ran:

- `node --test --test-concurrency=1 tests/test_assimilis_memory_hub.cjs tests/test_assimilis_native_tools.cjs tests/test_assimilis_shell.cjs tests/test_assimilis_account.cjs tests/test_assimilis_library.cjs tests/test_design_context.cjs`: 10 passed.
- `node tests/test_assimilis_system_map.cjs`: graph, filtering, note/path/XSS, session/draft, mobile and unknown-health fixtures passed.
- `node /root/workspace/verify_memory_hub_live.cjs`: live owner menu, absent standalone Angel, actual native memory read, task-board navigation, 36-node map, return path, mobile bounds and draft preservation passed.
- `node /root/workspace/verify_system_map_live.cjs`: actual native 36-node/141-edge graph/note reads, search/filter and anonymous 401 passed.

Evidence: `/root/.hermes/cache/scratch/memory-hub-live-result.json`, `system-map-live-result.json`, screenshots `memory-hub-live-{desktop,mobile}.png`. Live verification uses an existing private loopback owner verification mechanism; it does not establish new public/client authorization. No memory writes, task dispatch, provider calls, database changes or service restarts were required.

## Reversal

A static-only hub rollback can remove the hub JS/CSS includes; the fixed dispatcher falls back to `AssimilisSystemMap.open()` as covered by the native dispatcher regression. Existing native memory/task panels and legacy paths remain intact because no data or backend was migrated. Do not reset the dirty production worktree to roll back these presentation files.
