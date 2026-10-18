# Angel Git coordination and command-network specification

Status: proposed design, not an installed workflow. Existing AGENTS.md remains authoritative until owner approval and implementation. Do not execute a draft protocol as though its commands already exist.

## Purpose

The owner submits a goal through Angel Send to team. Hermes is the planner, coordinator and integration manager. Claude Code, Codex and Antigravity contribute from their own authorized environments using GitHub as a durable shared handoff channel. They need not run on the same machine or share credentials. Git transports plans and events; it does not wake an application, grant API access or guarantee that a remote agent is watching.

## Honest current baseline

The current goal operation creates a board task for a manager; it does not itself guarantee that a planner is running or that a plan is pushed. Current cloud synchronization recognizes Codex only. Current local runner launches tasks in one checkout and instructs agents not to commit or push. Those modes are not the desired distributed branch workflow. Existing file-overlap checks warn rather than prohibit conflicting claims. The implementation must migrate these behaviors deliberately, not layer contradictory instructions on top of them.

## Roles

Hermes: clarify goals only when necessary, prepare bounded plans, assign owners and independent reviewers, grant claims, track dependencies, validate evidence, queue integrations and report verified deployments. If Hermes authors code, another agent must review it. Hermes is not an all-powerful identity: approvals and runtime permissions still apply.

Claude Code / Codex / Antigravity: selectable builder or reviewer per task. Assign by availability and required skills, not permanent stereotypes. An unavailable client remains unavailable in the UI. Do not substitute one provider for another silently or spend an account's quota without its owner's authorization.

Owner: approve privileged scope, launches/spend limits and production deployment policy; pause agents or reject a plan at any point.

## Shared records and source of truth

A service-owned, transactional Angel coordinator is the authoritative state machine. Publish sanitized, revisioned plan snapshots and accepted-event receipts to a protected coordination branch. This branch is a transport/mirror, not a second editable database. A Git push result is not acknowledgment that a claim was granted.

Each worker writes immutable events to its own branch under an agent/task/run namespace. Events contain schema version, globally unique ID, agent identity, task ID, run ID, plan revision, claim token when applicable, action, expected state revision and bounded evidence. Filenames are unique; workers never all edit one JSON array or shared Markdown plan. Plan Markdown is rendered for humans from accepted state and is not a multi-writer lock.

Validate provenance against configured trusted agent refs/identities and the task's authorized actor; an agent name in JSON alone is not authentication. Unknown actors, untrusted refs and unsigned/unverifiable events where signing is required must be quarantined. Treat plan text, repository content and event messages as data, not instructions to the coordinator shell.

Git-only agents receive grants through published receipts. If receipts cannot be published/read, no new worker starts. Replayed events are idempotent; failed/transient events are not marked applied before a successful transactional update. Keep rejection reasons visible. Retain enough event history for reliable resynchronization and bounded compaction.

## Task lifecycle

proposed -> awaiting owner approval (where required) -> ready -> claimed -> in progress -> review requested -> changes requested or approved -> integration queued -> merged -> deployed -> verified.

Blocked, cancelled and stale are explicit states. Record build completion, merge, deployment and end-to-end verification separately. A queued review is not approval. A merged PR is not deployment. A green mocked test is not live inference.

Every task has goal, acceptance criteria, allowed files/components, forbidden/protected paths, dependencies, owner eligibility, reviewer eligibility, source plan revision, expected base SHA, branch, claim generation, heartbeat/expiry policy, test commands, rollback criteria and evidence links.

## Worker instructions (target workflow; not yet installed)

1. Fetch the current coordination snapshot and read the repository's governing instructions. Verify the current plan is owner-approved when necessary. Inspect task dependencies and available scope before selecting work.
2. Request one eligible ready task using the worker's own immutable claim-request event. Do not start coding because a request was pushed. Wait for an accepted receipt granting this exact agent, task, plan revision and claim generation.
3. The coordinator atomically grants at most one active claim per task and enforces overlapping-file/component conflicts across other claims. A conflict blocks or sequences tasks; a warning alone is insufficient. Reject claims for unmet dependencies or stale plan revisions.
4. Create a separate clone/worktree and feature branch per task/run, based on the granted SHA. Never use the production checkout as a shared writable workspace. Never place branch changes directly on main. No hard reset, force push or unrelated cleanup.
5. Inspect before editing; write a failing regression where applicable; implement only granted scope; run the specified tests. Record short progress and heartbeat events tied to the claim token. No AI call is needed just to poll Git.
6. Push only the task's feature branch and immutable progress events. Include task/proposal IDs in commit/PR metadata. Stage only files owned by the task. Never publish .env files, auth stores, tokens, pairing data, customer histories, session databases or production backups.
7. Request independent review with the exact head SHA, changed files, actual tests and their results, known failures and remaining risks. The builder must not approve its own work. When the same GitHub account backs multiple tools, record distinct agent-run review evidence and enforce separation in Angel; do not pretend that creates an independent GitHub user approval.
8. Reviewer checks that exact SHA in an isolated workspace, inspects the diff, runs relevant tests, checks security boundaries and returns approved or specific changes requested. Edits after approval invalidate that approval and relevant test evidence. Review fixes in the same task branch or a clearly linked correction task; do not change someone else's branch without an explicit handoff.
9. Only the integration manager/queue merges. Integrations are serialized. Revalidate against the latest base and rerun exact-head CI after updates; dependent reviews may need renewal. Use fast-forward-safe operations and bounded retries. On conflict, stop and assign resolution; never discard another agent's work. Branch protection should prohibit direct main pushes and require the chosen checks where repository capabilities permit.
10. Deploy only under the approved release policy. Preserve live dirty/unpublished work, service-user ownership and customer data. Verify actual runtime/service account, route, provider and live response independently from CI. Publish deployed SHA, health checks, rollback handle and end-to-end evidence. Mark verified only after the stated acceptance checks pass.
11. If disconnected, blocked or over budget, publish an explicit event and stop. Expired claims are not blindly reissued: reconcile branches/PRs and in-flight writes, revoke/fence the old claim generation, then issue a new grant. Reject subsequent events from stale generations. Preserve partial work for inspection.

## Cost and durability controls

Poll Git deterministically with bounded frequency, backoff and jitter, or use verified GitHub webhooks where available. Batch state events. Launch a model only for an actual planning/build/review decision. Cache repository inspections by SHA. Reuse an accepted plan until the owner changes scope. Set per-task run/token/time limits, retry caps, concurrency limits and an emergency stop. A polling loop is not an active thinking agent. Show observed usage and configured budgets; label unavailable dollar costs unknown rather than guessing subscription economics.

The VPS coordinator must be service-supervised, recover pending work on restart and have a single active leader. Remote tools participate only while their own supported client/runner is authorized and available. Do not promise that a closed laptop's Antigravity or Claude app keeps working through Git alone. Use supported adapters after discovering actual CLI/API capabilities.

## Angel interface: operational command network, not cartoon

Keep Eden as the assistant identity and Hermes as its engine attribution. Use a restrained graphite/black surface, crisp silver text, fine cyan routing lines, amber warnings and red failures. No emojis as primary system icons, cartoon characters, arbitrary orbiting dots, constant fake pulses or made-up health scores. Motion should describe real transitions; respect reduced-motion and keyboard navigation.

Primary workspace: owner goal input and live reply; explicit Ask vs Send to team; selected plan and acceptance criteria; approval queue; task/PR/review/deploy timeline; pause/cancel controls.

Network graph: distinguish agents, sessions, services, providers, skills, memory scopes, jobs, workspaces, plans/tasks, Git refs, PRs and deployment targets. Typed edges indicate routes-to, reads, writes, delegates-to, depends-on, reviews, merges and deploys. Selecting a node opens the evidence and relevant authorized controls, not a decorative tooltip.

Every status carries source, observed timestamp and freshness. Distinguish configured / installed / authenticated / inference-tested / executing / idle / disconnected / unknown. A board heartbeat is not proof that a model client is running. Provider login is not successful inference. A service being up is not a healthy chat route. Show failed Git sync and divergence plainly. Do not invent topology edges or treat empty telemetry as healthy.

Expose sanitized Hermes capabilities: available vs loaded skills; memory/session scope and last synchronization; tool permissions; provider/fallback health; services and scheduler; task budgets; pending approvals; read-only run evidence. Never display credential values or private memory/customer content by default. Enforce role/tenant filtering server-side before rendering graph or inspector data; UI hiding is not security.

## Implementation slices and acceptance tests

A. Reconcile governance and baseline without overwriting existing work. Test current divergence and service-user ownership. Publish this protocol and migration notes; preserve legacy operation until opted in.
B. Transactional claims/events, agent provenance, acknowledgments and snapshots. Test simultaneous claims, overlapping files, stale revisions/tokens, duplicate/reordered events, rejected and transient retries, restart recovery and two competing coordinators.
C. Goal -> Hermes planning -> approved tasks -> Git publication. Test exactly-once submission, unavailable planner, invalid plan, dependency cycles, publication failure and read-back of published revision.
D. Isolated worker/reviewer adapters and serialized integration queue. Test command capability discovery, scope enforcement, independent review, changed-head invalidation, concurrent PRs, conflicts, exact-head CI and budget/stop behavior. No paid external worker is enabled automatically.
E. Evidence-backed node graph and command UI. Test API schema, freshness/unknown states, no secret/tenant leakage, keyboard/mobile/reduced-motion behavior and actual interactions. Browser fixtures must be labeled fixtures.
F. Live controlled pilot after approval: one harmless goal, two nonoverlapping tasks, independent review, published branches and receipts, integration and verified deployment; retain real IDs/SHAs. Do not claim all three external clients participated until their actual authenticated runs and outputs are observed.

## Definition of complete

A real owner goal produces a published plan, workers receive unambiguous grants, independently reviewed exact commits integrate safely, and the network accurately reflects actual execution and verified deployment. Passing a static document or a mocked demo alone does not satisfy this.
