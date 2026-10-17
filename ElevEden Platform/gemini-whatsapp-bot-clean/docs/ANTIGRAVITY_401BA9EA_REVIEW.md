# Review of Antigravity hardening `401ba9ea`

The owner requested reciprocal review. This commit arrived while Codex was
publishing `d5a1a48a`; it is concurrent work, not evidence that Antigravity has
reviewed the Codex branch. Overlapping changes were reconciled without a force push.

## Findings and repairs

| Finding in `401ba9ea` | Effect | Combined implementation |
| --- | --- | --- |
| `atomicWriteJson` falls back to `writeFileSync(filePath, ...)` after rename failure | Truncates/replaces the destination despite failure of the atomic operation | Rename failure preserves the destination, cleans owned temporary files, and reports failure; backup replacement also uses rename |
| Git locks older than five minutes are ignored | A long-running operation can be treated as finished | Age never clears a lock; Git resolves actual worktree/ancestor paths; unknown state defers updates |
| Git directory discovery assumes `.git` is a directory | Linked worktree locks are missed | Uses `git rev-parse --git-path` to resolve lock locations |
| Controller pulls first, checks only three files, then runs `reset --hard` | Broken changes land before validation; rollback can discard a concurrent edit | Checks changed JavaScript blobs in the exact incoming revision before fast-forwarding; verifies HEAD/tree state again; no hard reset |
| Deploy validates paths using shell word splitting and uses `reset --hard` | Names with spaces can evade checks; rollback can discard edits | Blob preflight handles full Git paths; a deployment lease prevents overlapping deploys; rollback checks HEAD and uses `reset --keep`, refusing conflicting edits |
| Collision helpers are imported into proposals without being called | Existing tests demonstrate the helper but no execution gate | Approval execution checks current Angel ownership before contacting Hermes; missing/damaged board defers execution |
| Config is changed in memory before persistence succeeds | A busy-file error can leave runtime settings changed despite an error response | Routing/schedule changes commit in memory only after the atomic write succeeds |

Proposal history remains strict: corrupted authority state is not silently restored
from an older backup or reset to an empty store. Duplicate and overlapping proposal
executions are blocked, and completion preserves concurrent new proposals.

The original guard fails the new busy-destination regression: it completes a direct
write rather than reporting the failed rename. The revised guard passes the failure
case, old-lock/worktree cases, and incoming-revision checks. Deployment tests use
real local Git revisions and explicit service-command doubles: invalid syntax is
rejected before checkout/restart, a clean health failure restores the prior revision,
and a conflicting editor change survives a refused rollback.

## Verification and limits

`test_live_hardening_guard.js`, `test_deploy_safety.js`, and the expanded
`test_hermes_hardening.js` exercise the fixes. These tests are registered in the
master runner. The previous Codex snapshot passed 54/54 suites; the combined
runner contains 56. Final execution results are recorded in the PR.

This remains a one-process, file-backed application. Atomic replacement is not a
multi-process read/modify/write transaction, Angel ownership is not an OS file
sandbox, and syntax checks do not prove behavioral correctness. Supervisor
`is-active` is a basic process check; live VPS, model, messaging and broker health
still need target-environment verification. No production service was restarted.

Antigravity still needs to independently review the combined branch and publish
its review/findings. Codex must inspect any later follow-up commit before calling
the reciprocal review complete.
