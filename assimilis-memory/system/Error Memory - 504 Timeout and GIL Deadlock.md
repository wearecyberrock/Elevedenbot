---
title: Error Memory - 504 Timeout and GIL Deadlock
level: 1
kind: incident
status: resolved
health: healthy
active: false
last_seen: 2026-11-06T17:45:00Z
path: "webui/api/subprocess_utils.py, webui/api/updates.py, webui/static/"
uses: ["[[Assimilis WebUI service]]", "[[nginx]]"]
parts: []
see: ["[[Assimilis Memory]]", "[[Assimilis Workspace]]", "[[Error Memory]]"]
tags: [assimilis/memory, assimilis/incident, incident/504-timeout, level/1/service, status/resolved, health/healthy]
---

# Error Memory: 504 Gateway Time-out & "Message Hermes" Branding Reversion

- **Incident Date:** 2026-11-06
- **Status:** Resolved & Verified
- **Severity:** High (Total WebUI unreachable + Branding regression)
- **Resolved By:** Antigravity Engineering & Repair Session

---

## 1. Incident Summary

After desktop Antigravity pushed screenshots, memory files, and Obsidian vault notes to `/opt/assimilis/assimilis-memory` and `/opt/assimilis/webui/static`, the live Assimilis server stopped loading in the browser, returning **HTTP 504 Gateway Time-out** on `https://elevedenbot.tech/assimilis/`. Concurrently, users observed that the composer input placeholder changed from **"Message Assimilis…"** to **"Message Hermes…"**.

---

## 2. Root Cause Analysis

### A. 504 Gateway Time-out (Python GIL Deadlock)
1. **Working Tree Dirty Trigger:** Newly modified and untracked files in the checkout caused git to flag the working tree as dirty.
2. **Version Badge Probing:** Every client poll (`/api/dashboard/status`, `/api/session/status`, `/api/settings`) invoked `channel_version_badge()`, which executed `_dirty_suffix(REPO_ROOT)` in `webui/api/updates.py`.
3. **Subprocess Timeout:** `_dirty_suffix()` ran `git diff --binary HEAD --` with a tight 1-second timeout. When disk I/O was saturated by large note files, the command raised `subprocess.TimeoutExpired`.
4. **Unbounded Diagnostic Sanitization:** The exception handler in `_run_git()` grabbed raw stdout/stderr bytes and forwarded them to `_sanitize_git_diagnostic(raw, limit=sys.maxsize)` without bounding input size.
5. **Catastrophic Regex in GIL:** In `webui/api/subprocess_utils.py`, `sanitize_git_diagnostic()` ran unanchored regular expressions (`_CREDENTIAL_IN_URL_RE`, `_GITHUB_TOKEN_RE`, `_QUERY_SECRET_RE`) across megabytes of binary diff text.
6. **GIL Starvation:** Under Python 3.14, regex matching on megabytes of binary data consumed 100% CPU on worker thread `TID 3620135` while holding the Python Global Interpreter Lock (GIL).
7. **Thread Spawn Hang:** `ThreadingHTTPServer` incoming requests blocked in `threading.Thread.start()` waiting on `self._started.wait()`, completely unable to acquire the GIL or spawn worker threads.
8. **Nginx Upstream Timeout:** Nginx connections to `127.0.0.1:8790` queued up and reached the 120s timeout limit, returning HTTP 504 to client browsers.

### B. "Message Hermes" Branding Regression
1. **Settings Fetch Failure:** During the 504 timeout or unauthenticated boots, `api('/api/settings')` failed in `webui/static/boot.js`.
2. **Hardcoded Hermes Fallback:** The catch block in `boot.js` executed:
   ```javascript
   window._botName = 'Hermes';
   applyBotName();
   ```
3. **Dynamic Placeholder Clobber:** `applyBotName()` called `assistantDisplayName()`, saw `'Hermes'`, and overwrote `#msg.placeholder` to `'Message Hermes…'`, while also overwriting window titles and sidebar branding.
4. **Composer Loop Reapplication:** `_applyBusyComposerPlaceholder()` repeatedly reapplied `assistantDisplayName()`, locking the UI into "Hermes".

---

## 3. Remediations & Engineering Fixes

### 1. Regex ReDoS & GIL Starvation Guard
* In `webui/api/subprocess_utils.py`: Bounded diagnostic scanned text to at most 16,384 characters (`max_scan = max(limit * 2, 8192) if limit < sys.maxsize else 16384`) to prevent unbounded regex scanning.
* In `webui/api/updates.py`: Capped raw diagnostic strings from `subprocess.TimeoutExpired` to 4,096 characters before sanitization.

### 2. Locked Assimilis Identity
* In `webui/static/index.html`: Early-injected `window._botName = 'Assimilis';` in `<head>` before any scripts run.
* In `webui/static/boot.js` and `webui/static/panels.js`: Changed all fallback assignments from `'Hermes'` to `window._botName || 'Assimilis'`.
* In `webui/static/assimilis.js`: Added explicit brand assertions in `applyBrandIdentity()` and attached a `MutationObserver` to `#msg` attribute changes to permanently enforce `Message Assimilis…`.

---

## 4. Verification & Status

1. **Process Liveness:** Restarted `assimilis-webui.service` cleanly with zero hang.
2. **Response Latency:**
   - `/api/dashboard/status`: Responds in **0.002s** (instantaneous).
   - `https://elevedenbot.tech/assimilis/`: Responds in **0.007s** (instantaneous).
3. **Automated Test Suite:**
   - `pytest tests/test_issue1116_composer_placeholder.py tests/test_version_badge.py tests/test_update_git_security.py` -> **92 passed in 20.76s**.
4. **Branding Guarantee:** Verified composer placeholder and topbar consistently display **Assimilis**.
