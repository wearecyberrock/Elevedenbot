# A role's data scopes, enforced on the server (DAOP phase 1)

Phase 1 says each role has "data scopes (memory stores, files, connections)". Slices 1 and 2 stored them on the role
and let the owner edit them in People. Nothing enforced them. Slice 3 enforces **memory stores** on the server, and
slice 4 enforces **files** and **connections** (below).

## The rule
A role lists what it may reach, per kind (`controlplane/role_policy.py`, `scope_allows`):

| Entry | Meaning |
|---|---|
| `*` | Everything |
| `own` | What belongs to the member |
| an id, or `prefix/*` | Only what is named |
| an empty list | Nothing |

* The owner, the creator and a member on a position without a tier have no role policy. They keep today's access.
* The tier templates are unchanged: admin and manager `*`, staff `own`, guest nothing.

## Where it's enforced
Each signed-in account has its own World server, started by the accounts service in a sandbox
(`controlplane/native_workspace.py`). It can't read the business's team file. So:

1. The World server asks the shared-model broker `GET /v1/role` on its own worker socket
   (`webui/api/role_scopes.py`). The broker knows which account a socket belongs to, so a member can't ask for
   another member's role. It answers with the tier and the scopes, and needs no unlocked models
   (`controlplane/shared_models_service.py`, `Ledger.data_scopes`).
2. The memory store checks every store it opens against the scope (`webui/api/world_memory.py`, in `_path`, the one
   place every read and write passes).
   * A store outside the scope: 403, "Your role doesn't allow this memory store".
   * The list of stores and chat recall leave out stores outside the scope.
3. The answer is remembered for 30 seconds, so the owner's change reaches a running World within that time.

**"Own" for memory:** every store on a member's own World server is the member's own. So `own` allows them all
there, an empty list allows none, and ids allow only the stores named. `own` and `*` differ once a business has
memory that members share, which doesn't exist yet.

## What this is, and isn't
* **It is** a limit the server keeps on the World's memory API. A call made by hand, by a changed World or by an
  agent through that API is refused the same way.
* **It isn't** a wall around files on disk. A member's stores are files in the member's own sandbox, and the
  member's agent has shell tools there, so it can read them without the API. Nothing in a member's sandbox belongs
  to anyone else, so no other person's data is exposed.
* **It matters more later:** memory that a business shares has to live outside the members' sandboxes, behind this
  same check. That store doesn't exist yet.
* **Who feels it today, for memory:** guests (no memory) and roles the owner narrowed to named stores. Staff,
  managers and admins keep what they had, because their templates say `own` or `*`. Files and connections differ
  for staff: see below.

## When the answer is missing
| Case | Result |
|---|---|
| A World server nobody manages (the owner's own, a desktop, a test) | Not bound. It never asks |
| The broker says "no role" | Not bound |
| A managed World can't reach the broker, or can't read the answer | Closed: no memory store. Asked again after 3 seconds |
| A managed World has just started and the broker's socket isn't there yet | It waits up to about 4 seconds, then closed |
| The member's team file can't be read | Closed (the ledger's existing rule) |
| A broker from before this slice (403 or 404 for `/v1/role`) | Today's access, until the broker is restarted |

The last row is the one place this fails open. It's there so a `git pull` without a broker restart doesn't lock
every account out of memory. Only the broker can send that answer, on a socket only that worker can reach.

## How it's tested
* `controlplane/tests/test_role_data_scopes.py`: the rule, what the ledger gives each member, and the broker's
  answer over a Unix socket.
* `webui/tests/test_role_data_scopes.py`: the two halves joined. The real business service, ledger and broker
  handler, and the real World memory API. A member reaches only the stores the role names; a guest reaches none;
  the owner's change arrives; a managed World that can't ask is closed; an unmanaged one never asks.

Not run: the real worker socket (its owner check, `SO_PEERCRED`, is Linux-only), the sandbox, and a real member in a
browser. VPS step 89 asks for those.

## Files and connections (slice 4, 2026-11-17)
Slice 3 left two questions about what the scopes mean for files and connections. `FINAL_ANSWERS` (2026-11-17) says
to make the best call and write it down. These are the calls; each is a few lines in `webui/api/role_scopes.py`.

| Kind | What it is on a member's own World server | `*` or `own` | Named entries | Empty |
|---|---|---|---|---|
| Files | The member's workspace, by path from its root | The whole workspace (it is the member's own) | `docs/*` is that folder and all inside it; `notes.md` is that one file | No file route at all |
| Connections | The MCP servers set up on that server, by name | All of them | Only the servers named (names keep their case) | No connection route at all |

**Where it's enforced**
1. **Every route of that kind** (`_role_scope_refused`, the first thing each of the five dispatchers in
   `webui/api/routes.py` does). With an empty scope the answer is 403 for:
   * files: `/api/list`, `/api/file…`, `/api/upload…`, `/api/workspace/…`, `/api/workspaces…`;
   * connections: `/api/mcp/…`. A route that names a server (`/api/mcp/servers/<name>`) is also refused when the
     role doesn't name it.
2. **Paths** (`safe_resolve_ws` in `api/workspace.py` and `safe_resolve` in `api/helpers.py`, which every file route
   resolves its path through): a path outside the role's named folders is refused. The check runs on the resolved
   path, so a link inside an allowed folder can't reach a file outside it.
3. **Connections by name:** the lists of MCP servers, of their tools and of note sources leave out servers the role
   doesn't name, and running a tool on one is refused before anything runs (`_handle_mcp_execute`).

**What a role with named folders can't do:** browse the workspace root, or use file routes that resolve against
another folder (chat attachments), unless the path matches. That is the closed side, on purpose.

**What changes for existing members when this is deployed:** the Staff and Guest templates have no connections, so
staff and guests lose MCP servers in their World. Managers and admins keep them (`own`, `*`). Guests also lose files.
To give staff their connections back, set the role's connections to `own` in People. Like memory, nothing changes
until the broker is restarted (VPS step 89).

**The same limits as memory:** this binds the World server's routes. The member's agent has shell tools in the
same sandbox and loads MCP servers from its own config, so it isn't bound by these routes. Nothing in a member's
sandbox belongs to anyone else.

**Tests:** `webui/tests/test_role_files_connections.py` (the route gate in every dispatcher, both resolvers, the
link case, named connections, the lists, a closed policy, and an unbound server).

## Not in this slice
* **Shared business folders and connections.** A business has none yet. When it does, they live outside the
  members' sandboxes, behind these same checks, and `own` and `*` start to differ.
* **Other things that could count as connections:** the Google and WhatsApp links and keys in the vault are served
  by the accounts service, not by the member's World server, and aren't gated here.
* **The agent's own memory files** (Hermes's `MEMORY.md` and the like) aren't World memory stores and aren't gated.
* **The World** doesn't hide what a role can't reach. It shows the server's refusal.
