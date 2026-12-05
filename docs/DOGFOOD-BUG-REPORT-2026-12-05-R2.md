# Dogfood QA Bug Report — Assimilis V4 (Round 2 Deep Sweep)

**Target:** Assimilis V4 (`http://127.0.0.1:8790` · APIs, CSRF Middleware, Git Update Subsystem, Voice Studio, Command Office, Test Suite)  
**Date:** 2026-12-05  
**Scope:** Round 2 deep exploratory QA following resolution of `BUG-001` – `BUG-007` (commit `5a09daf44`), including full `server/tests/` discovery (`1,366` tests), systemd journal inspection, static JS CSRF & route cross-check (`241` endpoints), and backend state/lock audits.  
**Tester:** Automated Dogfood QA (Round 2)

---

## Executive Summary

| Severity | Count |
|----------|-------|
| 🔴 Critical | 0 |
| 🟠 High | 4 |
| 🟡 Medium | 2 |
| 🔵 Low | 1 |
| **Total** | **7** |

| Issue | Assimilis `/bugs` ID | Severity | Status | Area | Summary |
|-------|----------------------|----------|--------|------|---------|
| #8 | `BUG-008` | 🟠 High | ✅ Fixed | `git-updates` | Missing `GIT_OPTIONAL_LOCKS=0` in `_run_git` leaves stale 0-byte `.git/index.lock` on restart |
| #9 | `BUG-009` | 🟠 High | ✅ Fixed | `webui-csrf` | Missing `X-Hermes-CSRF-Token` on `POST` calls in `assimilis-notes.js`, `assimilis-command.js`, `assimilis-shared-models.js` |
| #10 | `BUG-010` | 🟠 High | ✅ Fixed | `voice-tts` | `AssimilisJarvis.createSpeechEngine()` checks non-existent `window.__HERMES_CSRF__` instead of `window.__HERMES_CONFIG__.csrfToken` |
| #11 | `BUG-011` | 🟠 High | ✅ Fixed | `voice-tts` | `world_voice.py` `fish_key()` prioritizes `~/.hermes/.env` over `.fish-key`, breaking UI key update & `clear: true` |
| #12 | `BUG-012` | 🟡 Medium | ✅ Fixed | `command-office` | `peer_handoff()` & `handle_airlock()` bypass/corrupt Emergency Kill Switch state; `_AIRLOCK` unbounded |
| #13 | `BUG-013` | 🟡 Medium | ✅ Fixed | `webui-xss-hygiene` | 7 inline `onclick` handlers in `assimilis-notes.js:29656-29667` fail `test_world_handler_strings.py` |
| #14 | `BUG-014` | 🔵 Low | ✅ Fixed | `tests` | Test drift in `test_world_voice_orb.py` (`buddy.html` Roamies swap) & `test_hackingtool_launcher.py` |

> **Resolution Update (2026-12-05):** All 7 Round 2 bugs (`BUG-008` – `BUG-014`) have been fixed, verified with `31` tests (`28` passed, `3` optional host binary skipped, `0` failures) across 5 suites plus live restart verification confirming zero `.git/index.lock`, and marked `fixed` in `/root/.assimilis/evolution/bugs.md`.

---

## Issues

### Issue #8 (`BUG-008`): Missing `GIT_OPTIONAL_LOCKS=0` Leaves Stale 0-Byte `.git/index.lock` on Service Restarts

| Field | Value |
|-------|-------|
| **Severity** | 🟠 High |
| **Category** | Reliability / Ops |
| **Files** | `server/api/updates.py` (`_run_git`, `_dirty_suffix`), `server/api/workspace.py` |

**Description:**  
`_dirty_suffix()` runs `git diff-index --quiet HEAD --` with a 1-second timeout (`timeout=1`) during `assimilis-webui` startup and version checks, via `_run_git()`, without setting `GIT_OPTIONAL_LOCKS=0` in the subprocess environment. When `git` is terminated mid-index-refresh on `/opt/assimilis`, it leaves a 0-byte `/opt/assimilis/.git/index.lock` file on disk.

**Evidence (Reproduced Twice Live):**  
Immediately after `systemctl restart assimilis-webui.service` at `00:07 UTC`, `/opt/assimilis/.git/index.lock` (0 bytes, `Dec 5 00:07`) appeared with no running git process, causing `git add` / `git commit` to fail with `fatal: Unable to create '/opt/assimilis/.git/index.lock': File exists`.

**Suggested Fix:**  
Inject `env["GIT_OPTIONAL_LOCKS"] = "0"` in `_run_git()` (for non-mutating commands like `describe`, `diff-index`, `diff`, `status`, `rev-parse`, `log`) in `server/api/updates.py` and `server/api/workspace.py`.

---

### Issue #9 (`BUG-009`): Missing `X-Hermes-CSRF-Token` on `POST` Calls Across `assimilis-notes.js`, `assimilis-command.js`, and `assimilis-shared-models.js`

| Field | Value |
|-------|-------|
| **Severity** | 🟠 High |
| **Category** | Functional / Auth & CSRF |
| **Files** | `server/static/assimilis-notes.js` (L4500, L36909, L36943, L36956), `server/static/assimilis-command.js` (L119–139), `server/static/assimilis-shared-models.js` (L118) |

**Description:**  
Several authenticated `POST` calls bypass the CSRF-aware helper and fail with HTTP `403` on CSRF-enforcing sessions:
1. `assimilis-notes.js:4500`: AI World mutation handler (`messaging_op`, `projects_op`, `office_op`, `poster_op`, `report_op`, `booking_op`) uses raw `fetch('../api/world/' + domainKey, { method: 'POST', ... })` without `X-Hermes-CSRF-Token`.
2. `assimilis-notes.js:36909, 36943, 36956`: UWI Mona quiz `export-world` and `generate` use raw `fetch('/api/assimilis/uwi/...', { method: 'POST' })` without CSRF token, without `credentials: 'same-origin'`, and hardcode root `/api/...` instead of `apiRoot()`.
3. `assimilis-command.js:119-139`: `postJSON()` only reads `(window.__HERMES_CONFIG__ || {}).csrfToken` with no `/api/auth/status` fallback or 403 retry — fails when `notes.html` is loaded directly or from SW cache.
4. `assimilis-shared-models.js:118`: `POST api/models/refresh` after unlocking shared models omits `X-Hermes-CSRF-Token`.

**Suggested Fix:**  
Use `assimilisApi(...)` for `assimilis-notes.js` mutations and UWI quiz calls; add `ensureCsrfToken()` + 403 retry in `assimilis-command.js`; include `X-Hermes-CSRF-Token` in `assimilis-shared-models.js`.

---

### Issue #10 (`BUG-010`): `AssimilisJarvis.createSpeechEngine()` Default CSRF Lookup Checks Non-Existent `window.__HERMES_CSRF__`

| Field | Value |
|-------|-------|
| **Severity** | 🟠 High |
| **Category** | Functional / Voice TTS |
| **Files** | `server/static/assimilis-jarvis.js` (L511–532) |

**Description:**  
`createSpeechEngine()`'s built-in `getCsrfToken()` checks `win.__HERMES_CSRF__`, `hermes_csrf` cookie, or `<meta name="csrf-token">`. However, `server/api/routes.py` injects `window.__HERMES_CONFIG__ = { csrfToken: ... }` — never `window.__HERMES_CSRF__`. Any caller that does not override `getCsrfToken` (or calls speech before another API request caches the token) gets HTTP `403` from `POST /api/world/voice` and silently falls back to robotic browser `speechSynthesis`.

**Suggested Fix:**  
Check `win.__HERMES_CONFIG__.csrfToken` (and `win.parent` / `win.opener`) inside `assimilis-jarvis.js` `getCsrfToken()`, with an async `/api/auth/status` fallback when empty.

---

### Issue #11 (`BUG-011`): `world_voice.py` `fish_key()` Precedence Prevents Updating or Clearing Fish Audio Key From Settings

| Field | Value |
|-------|-------|
| **Severity** | 🟠 High |
| **Category** | Functional / Settings |
| **Files** | `server/api/world_voice.py` (L173–191, L239–258, L1519–1545) |

**Description:**  
`fish_key()` checks `os.getenv("FISH_API_KEY")`, then `~/.hermes/.env`, and only checks `.fish-key` last. When `FISH_API_KEY` is present in `~/.hermes/.env`, saving a new Fish Audio key or clicking **Clear** (`POST /api/world/voice { op: "fish_config", clear: true }`) writes/deletes `.fish-key` while `fish_key()` keeps returning the `.env` key. This also causes `server/tests/test_jarvis_upgrade.py::test_voice_jarvis_preset_and_fish_config` to fail (`AssertionError: True is not false`).

**Suggested Fix:**  
Check UI-managed `.fish-key` (and an explicit `.fish-disabled` sentinel set on `clear: true`, cleared when a new key is saved) before falling back to `~/.hermes/.env`.

---

### Issue #12 (`BUG-012`): `peer_handoff()` & `handle_airlock()` Bypass/Corrupt Emergency Kill Switch State

| Field | Value |
|-------|-------|
| **Severity** | 🟡 Medium |
| **Category** | Functional / State Integrity |
| **Files** | `server/api/agent_delegation.py` (L1719–1734, L1769–1799) |

**Description:**  
1. `peer_handoff(..., dispatch=True)` emits `handoff.peer` before checking `_EMERGENCY_LOCKED`, then when `orchestrate_run()` rejects with HTTP `423`, returns `{"ok": False, "dispatched": True, "run": None}` while dropping `error` and `emergency_stopped`.
2. `handle_airlock({"op": "approve"})` allows re-approving an already `rejected` airlock item and flips a `cancelled` step back to `working` even while `_EMERGENCY_LOCKED` is `True`. `_AIRLOCK` is also never pruned/bounded.

**Suggested Fix:**  
Check `_EMERGENCY_LOCKED` before emitting `handoff.peer` and propagate `error` + `dispatched: False` on failure; reject `approve` if `_EMERGENCY_LOCKED` is `True` or if item status is not `pending`; prune resolved `_AIRLOCK` items beyond 200 entries.

---

### Issue #13 (`BUG-013`): 7 Inline `onclick` Handlers in `assimilis-notes.js` Fail `test_world_handler_strings.py`

| Field | Value |
|-------|-------|
| **Severity** | 🟡 Medium |
| **Category** | Security Hygiene / Regression |
| **Files** | `server/static/assimilis-notes.js` (L29656–29667), `server/tests/test_world_handler_strings.py` |

**Description:**  
`openCanvasObjectContextMenu()` pre-escapes `const idJs = jsStr(obj.id)` and interpolates `'${idJs}'` in 7 `onclick` attributes, violating the repository's inline-handler security invariant enforced by `test_world_handler_strings.py`.

**Suggested Fix:**  
Interpolate `${jsStr(obj.id)}` directly in lines 29656–29667 so `test_world_handler_strings.py` passes cleanly.

---

### Issue #14 (`BUG-014`): Test Drift in `test_world_voice_orb.py` & `test_hackingtool_launcher.py`

| Field | Value |
|-------|-------|
| **Severity** | 🔵 Low |
| **Category** | Tests |
| **Files** | `server/tests/test_world_voice_orb.py` (L149), `server/tests/test_hackingtool_launcher.py` (L15) |

**Description:**  
1. `test_world_voice_orb.py::test_one_eye_file_for_the_world_and_the_desktop` expects `<script src="brand/assimilis-eye.js"></script>` in `desktop/app/buddy.html`, which was intentionally migrated to Roamies (`roamies/core.js`, `roamies/12-sidekick.js`).
2. `test_hackingtool_launcher.py` fails unconditionally when the optional host binary `/usr/local/bin/hackingtool-sandbox` is not installed.

**Suggested Fix:**  
Update `test_world_voice_orb.py` for Buddy's Roamies script wiring and use `unittest.skipUnless(LAUNCHER.is_file(), ...)` in `test_hackingtool_launcher.py`.
