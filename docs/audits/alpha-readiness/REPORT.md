# Assimilis local release scan — BLOCKED

## Decision

Do not create an alpha/beta release or a version tag from this scan. No product
source was edited, no new release was pushed and no tag was created. The existing
uncommitted HES edits were preserved byte-for-byte. Suggested first product version
after fixes and re-verification: `0.1.0-alpha.1`, tag `assimilis-v0.1.0-alpha.1`.
This is a recommendation, not a created version or an approval to call it beta.

## Pinned scope and cost control

- Main commit: `504e3934ce73c20233d386c498df14eef35d505a`.
- Snapshot: 2,686 files in active controlplane, webui, organelle, components,
  integration, runtime/deployment and documentation roots.
- Full repository has 23,400 tracked paths; archived/legacy project roots were not
  included in this application scan. Dependency/vendor/build paths were excluded.
- No provider/model/subscription calls, paid reviewers, package installs or live
  inference probes. Unit/browser checks ran in a systemd sandbox with networking
  disabled, fake profile directories and no access to the owner's home.
- Audit copies of tests had absolute controlplane imports redirected to the
  snapshot. These audit-only path adaptations did not change production files.

## Results

- Python syntax: 2,080 files checked, zero syntax errors. Some upstream test strings
  emitted invalid-escape SyntaxWarnings; these were not counted as syntax errors.
- JavaScript syntax: 109 files checked, zero syntax errors.
- Installed Ruff runtime checks F821/F822/F823/E9: zero findings in selected active
  Python source roots. Syntax/static checks did not catch the functional UI bug.
- Offline unit checks: 73 test cases passed across 13 suites. One further selected
  suite, test_subscriptions.py, failed to import in the clean environment.
- Three token-signature hits were synthetic GitHub-token/redaction fixtures in
  tests. No live credential leak was confirmed by this limited signature scan.
- No dependency/CVE database audit, complete legacy/upstream audit or full WebUI
  regression suite was performed. This is not a security certification.

## Findings

### 1. HIGH — Creator cannot save shared-model configuration

File: `webui/static/assimilis-shared-models.js`, creator form around line 10.

The form creates `const api = data.available_models || []` in the same lexical
scope as its submit closure, shadowing the outer `api()` HTTP helper. Submission
then calls that array as a function. A real Chromium fixture reproduced:

```
configure_requests_sent: 0
error: api is not a function
```

This blocks saving the shared password/model allowlist through the published UI.
The existing browser test checked rendering but did not submit the creator form.
Minimum fix scope: remove the shadowing name and add a real submit regression.

### 2. HIGH — Subscription probe can falsely report success

File: `controlplane/tests/probe_subscription_agent.py`, lines 37–41.

It searches for `SUBSCRIPTION_AGENT_OK` in the serialized entire transcript. The
same marker is present in the user's input, so a transcript with only that user
message passes the predicate. The failure branch also does not raise or set a
nonzero exit status. Reproduced with a fixture-only transcript; no provider call.

The earlier claimed contained subscription success is therefore not reliable
end-to-end evidence. The earlier direct provider response is a different check.
Minimum fix scope: assert an actual assistant completion and exit nonzero on a
failed/absent answer; distinguish title/background calls from the tested turn.

### 3. MEDIUM — OAuth refresh persistence conflicts with service sandbox

File: `webui/deployment/assimilis-shared-models.service` and installed unit.

`ProtectHome=read-only` leaves the native owner auth store read-only, and
`ReadWritePaths` allows only /run and the separate shared-model ledger directory.
Native OAuth refresh needs to persist credentials in the owner's auth store.
A fixture using the real native `_save_auth_store` under a matching read-only
mount failed with OSError errno 30 (read-only filesystem). No real token was read
or written in this check.

This confirms a persistence/configuration incompatibility, not an expired-token
provider test. The deployed service's refresh path needs a deliberately scoped,
verified solution; do not simply make all owner state writable.

### 4. MEDIUM — Subscription unit suite depends on ambient import paths

File: `controlplane/tests/test_subscriptions.py`, imports near lines 4–6.

In a clean snapshot environment the suite fails with:
`ModuleNotFoundError: No module named 'shared_ledger'`.
The test inserts its tests directory rather than the parent controlplane directory.
Previous passes can depend on a staging working directory or already-populated
Python import paths. Fix the test entrypoint and rerun it without ambient paths.

## Evidence files

- `scope.json` — pinned commit, paths and preserved dirty-file hashes.
- `static-results.json` — syntax, Ruff and signature/pattern details.
- `unit-results.json` and per-suite `.log` files — offline test outcomes.
- `ui-submit-result.json` — actual browser submit reproduction.
- `false-positive-probe-result.json` — marker-only false positive demonstration.
- `auth-write-result.json` — read-only auth persistence fixture.
- `summary.json` — machine-readable totals and blocked release decision.

## Recommended next step

Freeze new features. Fix only these release blockers, run the same offline checks,
and obtain trustworthy assistant-result/refresh evidence before marking those
capabilities verified. Any real provider re-test should wait for explicit budget
approval. Do not spend more on model-driven reviews just to attach an alpha label.
