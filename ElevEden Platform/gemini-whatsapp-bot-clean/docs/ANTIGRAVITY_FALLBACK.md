# Antigravity backup for Eden — P-012

This is an explicit agent-level backup for private owner/admin Eden requests. It is not a Hermes inference-provider plugin and does not replace the model inside an already-running Hermes CLI session.

## Routing

Normal Hermes inference remains first. Private owner/admin requests to the installed loopback gateway use its supported SSE transport. A complete stream with a recognized provider failure, zero aggregate prompt/completion/total tokens, and no tool, approval or reasoning activity supplies the no-execution evidence needed for fallback. Incomplete streams, missing/positive usage and prior tool activity fail closed. Other JSON endpoints must explicitly certify `executionStarted: false`; an HTTP status or error string alone is insufficient. Only classified provider authentication/quota/unavailability failures known to occur before execution may invoke the backup. An uncertain timeout, cancellation, malformed post-execution result or partial action is not automatically replayed. This deliberately trades availability for avoiding duplicate privileged actions.

The backup executable is `/home/eleveden/.local/bin/agy`, authenticated by the eleveden account. It explicitly selects the verified `gemini-3.8-flash-low` model rather than the quota-blocked default. It starts on demand; no idle model polling or always-running secondary agent is introduced.

Private verified owner WhatsApp requests and server-verified dashboard administrator requests are eligible. Group/public/customer/staff requests and generic internal calls without trusted fallback context are denied. Request-body fields cannot grant fallback authorization. Replies identify `Antigravity backup`; web responses return `backend_route: antigravity` rather than falsely attributing the result to Hermes.

## Capabilities and limits

The fallback receives bounded, filtered conversation history, the current message and a short persona. It does not inherit root's environment, provider credentials, Hermes memory files, tool definitions or live session database. Credential-like strings are filtered before forwarding and from the result; this is a defensive filter, not a guarantee that arbitrary prose never contains sensitive facts.

It runs in Antigravity plan mode with ordinary CLI permissions, not the interactive turbo alias. Instructions forbid mutations and credential-store access. Plan mode is an agent policy, not an OS sandbox: do not describe it as a security-enforced filesystem jail. The authenticated owner should not ask this fallback to execute production changes. Existing proposal/approval controls remain the proper path for code/deploy operations; no turbo flags are supplied by this integration.

One backup request is allowed at a time per Eden process; concurrent requests fail clearly rather than launching unbounded workers. The subprocess has a 20-second outer deadline, an 18-second CLI deadline and a 256-KiB output bound. These deadlines terminate the immediate CLI process; they are not a cgroup/process-tree containment guarantee for arbitrary descendant tools. Plan mode and ordinary permissions are retained, and this route must not be used for unattended mutating jobs. Requests use an argument array with `shell: false`; prompt punctuation is not evaluated by a shell. Root-run probes drop UID/GID to the service identity directly. A private per-request scratch directory is removed after completion. Ordinary cached account authentication remains in the service account's native Antigravity profile.

The integration does not enable purchased-credit overages or copy account tokens. It consumes the account's available plan quota when invoked. If Antigravity is signed out, quota-limited, busy or unavailable, return a controlled failure instead of inventing a response or retrying another paid engine.

## Verification

Run:

    node tests/test_antigravity_fallback.js
    node tests/test_hermes_cli_bridge.js
    node tests/test_eden_dashboard_clearance.js

Tests exercise unauthorized/group rejection, non-replayable failures, primary retention, injected provider failure, shell-safe prompt handling, environment/secret filtering, concurrency, cancellation and invalid output. Isolated fixture tests do not establish live model access.

A live verification must use the production service account and the installed CLI. First verify the helper with a harmless marker. Then inject a safe primary quota failure into the actual adapter/handler in a separate probe process and require a real labelled Antigravity reply. Do not add a public failover-testing endpoint or modify live credentials to force the failure. Verify service health after deployment and test real channel delivery separately.

## Rollback and publication

Rollback only the P-012 code delta; preserve credentials, customer data, pending work and unrelated source changes. A source branch publication is distinct from a main-branch merge. If the production checkout is already divergent, preserve it and publish the scoped change on a named branch rather than hard-resetting or force-pushing main.
