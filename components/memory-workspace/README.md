# Owner Assimilis Memory adapter

Local callable backend, not a service or an authentication system. Parent dispatch must be owner-only and supply **fixed trusted `/root/workspace`**, never a workspace/board/actor from model arguments. Default-profile registration belongs to the parent at the next lifecycle boundary. Do not expose to customer tools, groups or automatic routes. `owner_intent: true` records an explicit owner instruction; a model-generated boolean is not authorization.

## Python and schema

Python standard library only; coordination additionally requires `/usr/bin/node` and the existing Angel `lib.js`.

```python
import sys
sys.path.insert(0, '/opt/assimilis/components/memory-workspace')
from memory_workspace import operate, api_schema
schema = api_schema()  # JSON Schema, no workspace/board/actor field
result = operate('/root/workspace', 'search', {'query': 'memory'})
```

`operate(workspace, action, params)` returns JSON-serializable results; validation/conflict errors raise `ValueError`, file errors `OSError`. CLI emits a JSON error and exits 1. CLI `schema` prints the schema without reading workspace state.

Actions:
- `map {}`: current workspace `.assimilis-system-map/graph.json`.
- `search {query?}`: dynamically reads current Markdown, case-insensitive literal matching of contents and paths; no stale persistent search cache.
- `read_note {path}`: `{path,content,hash}`. Only `.assimilis-system-map/notes/**/*.md` and explicitly owner-created `.assimilis-memory/notes/**/*.md`. No global Hermes memories, chats or vault imports.
- `write_note {path,content,expected_hash,owner_intent:true}`: only `.assimilis-memory/notes/**/*.md`; SHA-256 current hash required to update, explicit JSON null required to create. Atomic private 0600 replacement, serialized compare-and-replace for adapter writers. No deletes and no editing system-map source notes through this adapter.
- `reindex {owner_intent:true}`: rebuilds derived `.assimilis-memory/index.json` **paths and hashes only**. Does not duplicate note contents. Search is always dynamic; the UI manifest needs reindex when files are added/removed, but existing indexed note edits are loaded directly.
- `coordination {}`: sanitized current canonical board metadata, no write/heartbeat/check call.
- `coordination_mutate {operation,arguments,owner_intent:true}`: exact allowlist `add`, `claim`, `note`, `review`, `done`, `block`, `release`; arguments only title/detail/priority for add, task/text for others. Actor fixed by trusted backend to `assimilis`, never caller selectable. Existing lib performs lock/mutate/save. Readback verifies task status. A task `done` is **not** evidence of an independent approval.
- `snapshot {owner_intent:true}`: derived read-only `.assimilis-memory/coordination.json` for selected workspace UI. No automatic live-board export was performed during implementation.

Bounds: 64 KiB/note, 1000 notes, 8 MiB combined notes/board response, query 256 characters, 8 KiB mutation arguments. Relative traversal, symlinks, nonregular notes and hardlinked notes are rejected. Missing canonical board is an error: the adapter does not invoke Angel's fallback to create a fresh board. Workspace is a trusted private local filesystem: not a sandbox against a hostile local process racing directory replacements. Hash guards serialize adapter writers, not unrelated external editors that ignore this lock. No fenced lease or stale-owner fencing exists in legacy Angel.

## Owner commands (not automatically executed)

Read-only query:
```sh
python3 /opt/assimilis/components/memory-workspace/memory_workspace.py --workspace /root/workspace search --params '{"query":"memory"}'
```
Only after explicit owner approval, publish sanitized metadata to the native UI:
```sh
python3 /opt/assimilis/components/memory-workspace/memory_workspace.py --workspace /root/workspace snapshot --params '{"owner_intent":true}'
python3 /opt/assimilis/components/memory-workspace/memory_workspace.py --workspace /root/workspace reindex --params '{"owner_intent":true}'
```

UI reuses existing session-scoped `api/file` GET only. Notes displays actual Markdown and searchable content; editing is deliberately backend-only until an existing native save API with equivalent conflict protection is verified. Native memory settings stays linked. Coordination shows only task IDs, statuses, priority, owner/handoff metadata and timestamp, never titles/details/logs/shared memory/customer messages. Absent snapshot shows an owner command instruction. Native Kanban, session Todos and scheduler remain distinctly separate.

## Legacy source and preservation

Canonical source: `/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/angel/{lib,angel,server,cloudsync}.js`. Bridge requires **only original lib.js in place**, preserving original notices and licenses; no vendoring, modification or relicensing. Existing default board adjacent to lib remains authority. No remote sync, server/runner, shell, git, proposal runner or model launch is invoked. Tests alone instantiate `Adapter(workspace, board=isolated_fixture)`; those trusted Python constructor options are absent from dispatch schema.

Original lib task approvals and server proposal approvals differ: server may invoke `hermesProposals.approve` after a board action. This adapter deliberately refuses approve/reject rather than accidentally approving a deployment or claiming proposal approval. Original owner workflow is required for proposals and review approval; handoff/assignment, plan, remember, runner, sync and agent editing are not exposed.

## Verification and acceptance limits

```sh
node --test /opt/assimilis/tests/test_assimilis_memory_adapter.cjs /opt/assimilis/components/memory-workspace/test_ui.cjs
node --check /opt/assimilis/webui/static/assimilis-memory.js
node --check /opt/assimilis/components/memory-workspace/angel_bridge.cjs
```

Tests use disposable `$TMPDIR` directories, never `/tmp` and never the real board. Coverage includes live note lookup/edit/search, hash conflicts, owner intent, traversal/symlink rejection, manifests, actual legacy-lib add/claim/review/done lifecycle, canonical readback, sanitized snapshot and denied operations. UI is exercised in a minimal DOM/VM fixture with scoped file responses (including missing snapshot and text search), not a real browser rendering or live authenticated API. No deploy, service reload, actual owner note write, actual board read/mutation/snapshot or tool registration was done. Parent must validate live owner-only policy, native API authorization and UI rendering at activation.
