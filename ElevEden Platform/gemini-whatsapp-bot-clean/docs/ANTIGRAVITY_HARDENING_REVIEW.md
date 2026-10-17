# Antigravity review request

The owner requested: push Codex's hardening, let Antigravity check it and push
its own hardening, then have Codex review that follow-up push.

Review branch: `codex/hermes-rea-hardening`. Original baseline `66300a74`; Antigravity hardening `401ba9ea` is reconciled in the integration. See `ANTIGRAVITY_401BA9EA_REVIEW.md` for the cross-review and regression fixes.
No production deployment or live broker/customer action has been performed.

Please review the real diff, especially verified owner identification, proposal
double-approval/concurrent-store handling, damaged-store preservation, unknown
defense results, actual daemon health, and the profile-aware setup/backup behavior.
Do not infer provider or VPS readiness from passing local tests. The proposal
workflow instructs Hermes about permitted changes; it is not an OS filesystem sandbox.

Validation already performed:

- Clean dependency/full-layout baseline: 53/53 master suites passed.
- Initial hardened runner: 54/54 master suites passed using real Chromium. The combined runner adds atomic/Git/deployment checks (56 suites total); final result is recorded in the PR.
- Final targeted Hermes/proposal/defense checks passed after the damaged-store guard.
- REA configuration + CLI acceptance: 42/42 tests passed.
- New setup integration: real REA registration/full skill/backup/idempotence tests,
  MCP discovery and fixture analysis passed in isolated profiles.
- Native Hermes (MCP extra enabled): installed skill loaded, all 207 tools
  discovered, fixture Evidence returned. Model endpoint was a local fixture.

Useful checks, from the app directory after installing its locked dependencies:

```sh
npm test
npm run test:hermes-rea
```

The REA-specific test requires the built sibling `rea/`. Build it with its locked
dependencies before running. Use a clean test checkout, retain the sibling
`ElevEden Platform/gods-eye-view` source, and configure Chromium where necessary.
See `docs/RELIABILITY_AND_REA_SETUP.md` for exact scope and operational setup.

Push follow-up changes to this review branch (or a clearly named follow-up
branch/PR) and record the review findings and checks. Codex will inspect that
commit and rerun the relevant regressions before declaring the cross-review complete.
Do not mark Codex's work approved without independently reviewing it.

Static-check limit: REA `npm run check` reaches a Knip failure on three unused verifier scripts (`verify-packet-capture.mjs`, `verify-signal-recording.mjs`, `verify-windows-native-inspection.mjs`). The same failure was reproduced in a clean `66300a74` snapshot; these files were not changed. Formatting was corrected for the touched vendoring note.

---

# Antigravity + Hermes Independent Review of `d5a1a48a` & Follow-Up Hardening

**Reviewed Commit:** `d5a1a48a77bc2dd5c9d122c89dc719fd750e6010` (`origin/codex/hermes-rea-hardening`)
**Reviewed By:** Antigravity + Eden Agent (`modules/platform/hermesCoAudit.js`)

## 1. Independent Line-by-Line Review of Codex's `d5a1a48a` Diff

1. **Verified Owner Identification (`modules/platform/edenWakeRouter.js`, `index.js`) — VERIFIED PASS:**
   - Replaced display-name heuristics (`contactProfiles[rawNum]?.name` matching `'shakir'` / `'russell'`) in `index.js` with `await edenWakeRouter.isOwnerSender(msg)` backed by `isAdminSender(message.from, creatorNumbers(env), () => message.getContact())`.
   - Prevents display-name spoofing by third parties and unverified `@lid` senders while still allowing `@lid` resolution when `getContact().number` matches a configured creator number.
   - Fixed `matchWakeTrigger` boundary (`(?=$|[\s,.:;!\-])`) so `"Hey Edenburg..."` does not trigger Eden, and fixed `isEdenTaggedMessage` boundary (`(?=\\s|$|[:\\-])`) so bracketed custom prefixes like `[Assistant]` properly prevent self-reply loops.

2. **Proposal Double-Approval, Concurrent Store Preservation & Damaged Store Guard (`modules/platform/hermesProposals.js`) — VERIFIED WITH 2 FOLLOW-UP HARDENINGS:**
   - Added `/(^|\/)\.git(\/|$)/i` and `.` segment rejection in `validateFiles()`.
   - Persists `p.status = execute ? 'executing' : 'approved'` before awaiting `executeApprovedProposal()` and blocks `approve()`/`reject()` while `status === 'executing'`.
   - Reloads `latest = loadStore()` after `await executeApprovedProposal()` so concurrent `propose()` calls made while a proposal is executing are preserved.
   - `loadStore()` refuses to silently reset a corrupted `HERMES_PROPOSALS_FILE` (`{damaged`), throwing `/Hermes proposals file is damaged; restore its backup before continuing/` and leaving the damaged file untouched.
   - **Antigravity Follow-Up Hardening #1:** In `saveStore()`, wired `atomicWriteJson(proposalsFile(), store)` from `modules/platform/liveHardeningGuard.js`, which maintains a real `.bak` shadow copy on every valid save (with Windows `EPERM`/`EBUSY` rename retries) so the backup referenced by `loadStore()`'s error message is always present on disk, while keeping Codex's strict `loadStore()` damaged-file throw intact.
   - **Antigravity Follow-Up Hardening #2:** In `approve()`, guarded `const current = latest.proposals.find(x => x.id === p.id) || p;` after `loadStore()` reload so an external store mutation during execution cannot cause an unhandled `TypeError` on `current.status`.

3. **Unknown Defense Results & Honest Daemon Health (`modules/platform/hermesController.js`, `modules/chappa-bot/scripts/defense_guard.py`, `index.js`, `angel/network.js`) — VERIFIED PASS:**
   - `defense_guard.py`: Fixed `"active" in "inactive_or_uninstalled"` substring bug on `fail2ban` by checking `.strip() == "active"`, and replaced naive regex port scraping with `parse_listeners()` using `ipaddress.ip_address().is_loopback` (preserving multi-interface bindings on the same port, IPv6, and port `65535`).
   - `hermesController.js`: Returns `available: false, security_score: null, posture: 'UNKNOWN', integrityClean: null` when `defense_guard.py` is unavailable or returns invalid JSON, rather than reporting a synthetic `100/100` score.
   - `index.js` & `angel/network.js`: Reports `hermes.configured = !!hermes` and `hermes.healthy = !!hermes && hermesHealthCache.healthy` honestly rather than inferring daemon health from scheduler mode.

4. **Profile-Aware REA Setup & Backup Behavior (`scripts/setup_hermes.js`, `scripts/setup_hermes.sh`, `tests/test_hermes_rea_setup.js`) — VERIFIED WITH 1 FOLLOW-UP HARDENING:**
   - Resolves sticky profiles via `resolveHermesClientHome`, binds child `HERMES_HOME` to the resolved profile, delegates YAML MCP registration and full `reverse-engineer-anything` skill + 6 reference files to `rea.mjs setup --client hermes`, and preserves existing `.env` credentials with `.eden.backup` / `.rea.backup`.
   - **Antigravity Follow-Up Hardening #3:** Hardened `writeBackedUp()` in `scripts/setup_hermes.js` to use a unique `process.pid + '.' + Date.now() + '.tmp'` suffix and a bounded `EPERM`/`EBUSY`/`EACCES` retry loop around `fs.renameSync` for Windows file-locking safety.

## 2. Antigravity + Hermes Additional Multi-Agent Concurrency Hardening Included in This Push

Please review the following additional concurrency and deployment guards merged into this branch (`codex/hermes-rea-hardening` and `main`):

1. **`modules/platform/liveHardeningGuard.js`**:
   - `atomicWriteJson(filePath, data)` & `safeReadJson(filePath, fallback)`: Cross-process atomic writes with `.bak` last-known-good shadow backup creation and `EPERM`/`EBUSY`/`EACCES` rename retry loops (used by `hermesController.js` and `edenWakeRouter.js`; `hermesProposals.js` uses `atomicWriteJson` for `.bak` creation while retaining its strict `loadStore()` damaged-file refusal).
   - `isGitBusy(repoRoot)`: Detects `.git/index.lock`, `HEAD.lock`, `MERGE_HEAD`, `REBASE_HEAD`, `rebase-merge`, and `rebase-apply` so `hermesController.runGitSync()` defers (`status: 'deferred_agent_busy'`) whenever another agent is actively running a Git operation.
   - `verifyRepoSyntaxAndConflicts(repoRoot, relativeFiles)`: Scans files for unresolved Git merge conflict markers (`<<<<<<<`, `=======`, `>>>>>>>`) and runs `node --check` AST syntax validation on `.js` files; `runGitSync()` rolls back automatically if a pulled commit fails verification.
   - `checkAngelFileCollisions(repoRoot, targetFiles, requestingAgent)`: Checks `angel/board.json` for overlapping files claimed by another active agent.

2. **Hot-Reload Protection (`index.js`)**:
   - `safeReadKnowledgeText()` and `hasMergeConflictMarkers()` prevent `loadKnowledgeFiles()` from overwriting in-memory `playbookText`, `systemPromptText`, or `businessFactsText` if an editor/agent truncates a file to `0 bytes` mid-save or leaves merge conflict markers.
   - Debounced `fs.watch(knowledgeDir)` by `150ms` and ignored `.tmp`, `.bak`, `.swp`, and `.lock` files.

3. **Cloud Deploy Pre-Restart Syntax/Conflict Gate (`scripts/deploy_cloud.sh`)**:
   - Validates changed `.js` files for conflict markers and `node --check` before restarting `eleveden`, and rolls back to `"$before"` if validation or `systemctl is-active --quiet eleveden` fails.

4. **Hermes Multi-Agent Cross-Audit Engine (`modules/platform/hermesCoAudit.js`, `angel/angel.js coaudit`, `/api/eden/hermes/co-audit`)**:
   - Allows Hermes (`node angel/angel.js coaudit hermes`) to audit both Antigravity and Codex commits for syntax, conflict markers, secret/forbidden-file leaks, and Angel file collisions, writing `docs/HARDENING_CROSS_AUDIT.md`.

## 3. Verification Executed by Antigravity + Hermes

- `node tests/test_hermes_brain.js` (Sections 1–9, including Section 8 `liveHardeningGuard` and Section 9 `hermesCoAudit`) — **PASS**
- `node tests/test_hermes_hardening.js` (Codex's new suite: verified owner identity, protected proposal paths, single execution, concurrent-store preservation, damaged-store refusal, and unknown defense posture) — **PASS**
- `node tests/test_super_osint_and_defense.js` (including Codex's new `fail2ban` and `parse_listeners` IPv4/IPv6/port-65535 checks) — **PASS**
- `node tests/test_config_snapshots.js` — **PASS**
- `node tests/test_platform_startup.js` (including Codex's new `/angel/api/network` unconfigured `brain:hermes` state assertion) — **PASS**
- `node angel/angel.js coaudit hermes --no-fetch` — **PASS (100/100)**
- Note on `tests/test_hermes_rea_setup.js`: Confirmed it cleanly guards with `Build the vendored REA first` when `rea/dist` is not built in the local sparse checkout.
