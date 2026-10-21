---
name: safe-production-deployment
description: >-
  When preparing to publish or deploy changes, when Git refuses a fast-forward, or when reporting a deployment or asynchronous test result. Prevents production divergence and ambiguous deployment claims.
---

# Prevent production divergence and ambiguous deployment results

## When to use

Use before an Angel agent publishes changes, when deploying a shared VPS checkout, when Git refuses a fast-forward, or when reporting an asynchronous test failure. This is a procedural skill, not an installed Git hook, branch protection rule or automatic enforcement service.

## Prevent the split

1. Treat GitHub main as the integration source and the VPS main checkout as the deployed revision. Make routine source and proposal-document commits in task branches/worktrees, not directly on live main. Emergency approved live fixes must be published/reconciled promptly before the next deployment; never leave them as unexplained server-only commits.
2. Use `terminal` to run Angel check and claim the approved task. Respect other agents' file ownership and owner approval. Record the starting SHA, scoped files, reviewer and acceptance tests. A skill never bypasses the proposal/approval boundary.
3. Fetch before creating the task worktree. Start new development from the current remote main. Use a nonhidden worktree for real fixed-file download tests: Express defaults can reject hidden path ancestors. Do not copy secrets/customer stores into a test checkout.
4. Commit only explicit task paths. Keep credentials, sessions, customer data, QR images, local board state and dependency symlinks out of Git. Ordinary stash does not capture untracked files or unpublished commits; do not treat 'No local changes to save' as publication evidence.
5. Serialize main integration and live deployment. After review, fetch again. Rebase ordinary unpublished task commits onto the latest main as required by project policy; stop for other agents' conflicts. For an explicit preservation merge, preserve merge ancestry instead: ensure current remote main is already an ancestor or merge its new changes and retest. Never force-push or reset production to resolve divergence.
6. Push only with owner authorization and read back the exact remote branch SHA. A rejected push means publication failed even if local commit creation succeeded. Do not claim it was deployed.

## Pre-deployment topology gate

Use `terminal` from the repository root:

    git status --short
    git branch --show-current
    git fetch origin
    git rev-list --left-right --count HEAD...origin/main
    git log --left-right --oneline HEAD...origin/main

Interpret the two counts programmatically, left = server-only, right = remote-only:

- 0 / 0: same revision. No source deployment is needed. Restart only for an approved reason.
- 0 / N: eligible for guarded fast-forward after incoming revision checks and untracked-collision review.
- N / 0: server has unpublished work. Publish or reconcile it before deploying; do not throw it away.
- N / M: divergent histories. Stop live rollout. Preserve both heads with backup refs, inspect unique commits and reconcile in isolation under explicit approval.

Keep `--ff-only` in deployment. Its refusal is a safety boundary, not an error to silence with hard reset or automatic merge policy. Do not modify the deploy script merely to hide divergence.

## Test an immutable candidate

1. Finish the candidate merge/rebase before starting tests. Record candidate SHA and a clean tracked working tree.
2. While tests run, do not checkout, merge, rebase, move the worktree or change source in that tree. A harness reads files over time; mutation invalidates its result. Stop and rerun the entire affected test scope on the settled candidate if this happens.
3. Run targeted tests for both feature sets, deployment guard/recovery, permission boundaries and application startup; then run the full suite when feasible. Preserve exit status and an actual log. Do not mask failures with `|| true`.
4. Parse pass/fail totals and failure names from completed output; verify enumerated counts agree. A background PID or 'started' response is not test completion. Do not finalize a green claim before reading the completed result.
5. For an apparent existing failure, reproduce it on the preserved baseline using isolated test state. Distinguish baseline failures, flaky/environmental failures and new regressions. A source comparison alone is not proof of a pre-existing failure. Do not alter approved business copy, remove assertions or relax security boundaries just to make a suite green.
6. Require all reconciliation-critical tests to pass. Stop rollout for new failures or material unverified safety regressions. Report existing failures explicitly and follow the project's waiver/approval policy; if authorization to proceed is unclear, ask. Never represent a partially passing full suite as all tests passed.
7. For background jobs, keep job/session ID, candidate SHA, exit code, log path and parsed summary together. Consume the final result before the completion report. A later duplicate completion notice should be matched to that job, not presented as a fresh deployment crash. Do not suppress the nonzero exit or invent successful output.

## Safe rollout and verification

1. Confirm the tested candidate contains the latest remote and the current live HEAD as appropriate. If remote/live tracked source changes during testing, reintegrate and retest before rollout. Documentation-only updates must be explicitly distinguished from source changes.
2. Inventory incoming tracked paths that collide with existing untracked files. Only for approved source/docs/config artifacts: compare bytes, make a private backup with a manifest and restore path, and remove collisions immediately before guarded checkout. If any differ, reconcile them explicitly; never blanket-clean untracked files. Never move or edit protected credentials, customer/session stores or QR artifacts.
3. Account for tracked proposal/approval markdown generated in the live checkout before deployment; the clean-tree guard correctly rejects it even when application code is untouched. Publish that metadata from the isolated task branch, not by adding another commit to live main. If the incoming revision contains the exact same approved markdown, verify byte equality and a private backup before restoring only that tracked path to its old HEAD version immediately before deployment; the fast-forward then reinstalls the published copy. Stop if the file changed or differs from the incoming blob. Never broadly stash, restore or reset the checkout to clear this guard.
4. Run the repository's guarded deploy script. Use a deployment lock and HEAD/working-tree checks; fast-forward the live checkout without rewriting history. If rollout fails, restore displaced untracked source where appropriate and follow the documented guarded recovery procedure.
5. Restart only the authorized service. Wait the project's required initial interval, then check active state, restart count and sanitized fatal-error indicators. Preserve/restore the working revision immediately on crash as project policy requires.
6. Check `/health`, `/ready` and anonymous API boundaries separately. Service uptime is not readiness. WhatsApp channels may reconnect after startup: allow a bounded readiness window; a persistently degraded result is not success. Do not read or print customer message bodies or credentials while checking logs.
7. Read back remote main and live HEAD. Verify zero divergence and preservation of both backup heads for a reconciliation. Re-running the deploy script should safely report no update when already aligned, without another restart unless explicitly forced.
8. Report code publication, deployment, readiness, inference and message delivery separately. Ready WhatsApp clients are not proof of a real outbound message or model response. Browser fixtures validate behavior, not authenticated live UI access; downloading Windows binaries on Linux does not execute them.
9. Leave the Angel task ready for independent review, not self-approved, with SHA, test totals/limitations, backup refs, deployment result and remaining work. Run Angel check after finishing.

## Completion checklist

- No unpublished live-main commits or unexplained divergence remain.
- Both starting histories retained when reconciliation was requested.
- Exact candidate tested without concurrent source mutation.
- Critical tests pass; full-suite failures enumerated honestly.
- Exact pushed SHA verified remotely and matched to live HEAD.
- Guarded deploy, service health and readiness verified independently.
- Secrets/customer data untouched; source collision backups verified.
- No claim of inference, rendered output or channel delivery beyond actual evidence.

## Scope of this skill

These rules guide Hermes in its active profile. They do not automatically configure Antigravity, Claude, Codex, GitHub branch protection or server hooks. Sharing/enforcing them across agents requires a separately authorized repository policy or automation change. Do not modify other Hermes profiles or production services merely to install this procedural memory.
