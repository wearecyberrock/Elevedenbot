# Assimilis backend identity and tenant-isolation contract

Status: OWNER-REQUIRED TARGET ARCHITECTURE, not a claim of completed implementation.

## Owner requirements

All WebUIs are clients of Assimilis's Hermes-based backend. They must not bypass
its agent loop to call a model provider. The frontend renders streamed messages,
tool events and approvals; it never owns provider credentials or access policy.

A single shared engine supports multiple authenticated users with dedicated
conversation history, personal memory and user-generated skills. Global system
knowledge and installed capabilities remain in the privileged control plane, not
in every user's prompt. The creator/developer, Shakir Russell, is the only
cross-user exceptional authority. An admin is NOT a developer.

## Verified current state

- /opt/assimilis/webui/api/streaming.py constructs Hermes _AIAgent with resolved
  provider, toolsets and reasoning settings; the server-side Hermes adapter calls
  the provider. This is not a browser-to-provider API wrapper.
- The WebUI embeds the engine; it does not currently forward all messages to the
  same long-lived hermes-gateway process or the current terminal conversation.
- Service runs as root with HERMES_HOME=/root/.hermes, protected by an owner gate.
  Do not admit customers/staff into this privileged owner runtime.
- Existing AccessService normalizes creator to role=admin; managed admins have
  tenant assignments. A distinct canonical developer role is NOT implemented.
- Owner gate is a compatibility check (enabled admin, no tenant assignments),
  not the final creator identity model or multi-user isolation architecture.

## Required routing

Browser / WhatsApp / terminal client
  → session authentication
  → trusted principal + tenant membership resolution
  → authorization and isolated context assembly
  → per-session execution ownership / concurrency fence
  → Hermes agent runtime (model, tools, approved skills)
  → backend-owned provider adapter
  → persisted events + streamed results to authorized clients

Use one authoritative session owner and serialize its writes. Share durable
selected facts/handoffs across surfaces only when identity and permissions match.
Never open concurrent writers on a single live conversation to simulate unity.

## Identity model: two scoped axes, not a misleading single role ladder

Platform role: developer | admin | user.
Tenant memberships: tenant ID + client-owner | tenant-admin | staff + explicit
capabilities. Display a human-readable status (Developer/Creator, Administrator,
Client, Staff — Client X) derived from this server-side binding at sign-in.

- Developer/Creator: immutable, verified owner binding; may authorize code,
  lifecycle changes, system knowledge and audited cross-user inspection.
- Admin: only assigned administrative capabilities; no automatic private-memory
  access, server shell, provider secrets, or developer promotion.
- Client: owns its assigned business resources and private personal workspace.
- Staff: only assigned tenant/bot operations; no unrelated clients, colleagues'
  private sessions, platform settings, or shared-memory writes by default.

Resolve status from the server session/database, NEVER from display name,
contact name, message content, browser user_id/role/profile, or a model's claim.
Admin must not be able to create/promote a developer or change creator identity.

## Context/resource scopes

Bind every operation to trusted principal_id, tenant_id, session_id and resource
scope. Storage keys, vector filters, caches, exports, searches, attachments,
background jobs, skill creation/loading and tool execution use the same binding.

Personal resources: creator's own memory, history and generated skills only.
Tenant-shared resources: explicit grants/membership, not implicit shared history.
System capability library: versioned installed code + provenance, separate from
private owner/customer memory. Runtime receives only approved/assigned skills.
New user-generated skills are private quarantined candidates, not executable
server plugins. Promotion to shared code remains developer-approved and tested.

Model context should consist of: assigned persona + allowed baseline skills +
user-owned skills + authorized memory + selected session history. It must NOT
contain every user's data merely because the backend stores it.

## Isolated-session mode

Default: no cross-user personal access, even outside isolated mode.
Strict isolated session: session-only context, session-scoped writes/caches and
jobs, no import/export to personal/tenant memory unless explicitly authorized.
Changing the isolation setting cannot retroactively erase already transmitted
provider input; record the boundary and apply it at the next safe turn.

Developer inspection uses a separate audited operation, not automatic inclusion
of all private data in the developer prompt or other users' model contexts.

## Execution isolation

Prompt instructions and hidden navigation are not security boundaries. Untrusted
customer runs need restricted credentials, filesystem/network/tool permissions,
and separate processes/containers where necessary. Do not share the root owner
runtime or a writable Hermes home between tenants. Keep a privileged coordinator
for policy and resource admission; tenant workers receive only scoped resources.

## User-owned provider credentials (BYOK)

Users may connect their own supported provider API credentials. Treat this as an
owner-required capability, not a deployed/verified feature. Each credential is
bound server-side to its principal (and explicit tenant grants, if any), stored
in an encrypted secret store with a separate protected encryption key, never
plaintext browser storage, shared config.yaml, prompts, transcripts or logs.
The frontend submits through an authenticated protected connection and thereafter
sees only a masked label/status. Model access, quotas and provider charges remain
those of that credential's account; a subscription is not automatically an API
entitlement. Validate model/inference access, not just a successful key save.

Resolve credentials at run admission to the authenticated principal. Never
mutate shared process environment variables to select concurrent users' keys.
Use isolated worker credential injection or request-local provider clients.
Support replacement, revocation, per-user usage limits and sanitized errors.
Never silently fall back from an exhausted user key to another user's key or
the creator's paid account. A platform-funded fallback requires an explicit
policy, budget and truthful attribution. Provider-facing input is transmitted
to the selected external provider; tenant isolation is not a promise of local
inference or provider non-retention.

## Shared engine code, isolated operational state

Do not duplicate the entire Hermes source checkout for each account. Use one
pinned, read-only engine distribution (or shared container image) with separate
user workspaces, Hermes homes/state, memories, skills, sessions and secret scopes.
Start isolated worker processes/containers on demand; one account does not
require an always-running process. A profile directory organizes state but is
NOT an OS security sandbox. Enforce filesystem, network, tool and credential
boundaries independently. System updates change the pinned shared image through
quarantine/testing and safe lifecycle rollout; retain per-user state and rollback.
Different explicit engine versions may coexist when compatibility requires it.

## Migration and acceptance gates

1. Preserve current login/account records and customer data; produce backups and
   a tested legacy-role-to-canonical-identity migration, including rollback.
2. Introduce principal/membership resolver; creator is explicitly separate from
   admin. Verify creator sign-in and admin-to-developer escalation denial.
3. Build scoped session/context/skill/memory adapters; retain ANANSI/Eden Memory
   and harnessDNA evidence, but independently test real host integration.
4. Add isolated tenant workers and capability enforcement at the tool boundary.
5. Route all surfaces through the authenticated runtime admission contract.
6. Test TWO concurrent users with same memory/skill names and overlapping session
   IDs: permitted own operations succeed, cross-user operations fail on read,
   write, search, export, jobs, attachments and caches.
7. Verify isolated-session mode, logout/revocation on active streams, developer
   audited inspection, staff-of-client restrictions and administrator boundaries.
8. Match a CLI/WebUI task with the same model, reasoning, tools, skill set, memory
   and history before claiming equal reasoning quality or shared continuity.

Keep customer access closed until these boundaries are exercised end to end.
