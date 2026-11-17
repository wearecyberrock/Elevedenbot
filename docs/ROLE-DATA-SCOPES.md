# A role's data scopes, enforced on the server (DAOP phase 1)

Phase 1 says each role has "data scopes (memory stores, files, connections)". Slices 1 and 2 stored them on the role
and let the owner edit them in People. Nothing enforced them. This slice enforces the first one, **memory stores**,
on the server.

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
* **Who feels it today:** guests (no memory) and roles the owner narrowed to named stores. Staff, managers and
  admins keep what they had, because their templates say `own` or `*`.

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

## Not in this slice
* **Files.** The role's `files` scope is stored and sent, not enforced. A member's files are the workspace of their
  own World server, so `own` is already what the sandbox gives. **Question for Shakir:** what should `*` and ids
  mean for files: shared business folders that don't exist yet?
* **Connections.** Stored and sent, not enforced. **Question for Shakir:** which things count as a connection (MCP
  servers, the Google and WhatsApp links, API keys in the vault), and is `own` the ones the member added?
* **The agent's own memory files** (Hermes's `MEMORY.md` and the like) aren't World memory stores and aren't gated.
* **The World** doesn't hide what a role can't reach. It shows the server's refusal.
