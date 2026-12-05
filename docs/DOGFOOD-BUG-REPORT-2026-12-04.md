# Dogfood QA Bug Report — Assimilis V4 Milestone

**Target:** Assimilis V4 (`http://127.0.0.1:8790` · Command Office, Delegation Hub, Memory Navigation, Voice TTS, Agent Proxies)  
**Date:** 2026-12-04  
**Scope:** Post-milestone exploratory QA & code/runtime audit using the Assimilis `dogfood` QA skill + `assimilis_evolution` `/bugs` logger  
**Tester:** Automated Dogfood QA (headless Chromium + live API/service probes + static audit)

---

## Executive Summary

| Severity | Count |
|----------|-------|
| 🔴 Critical | 0 |
| 🟠 High | 3 |
| 🟡 Medium | 3 |
| 🔵 Low | 1 |
| **Total** | **7** |

**Overall Assessment:** Core Holographic Command Office rendering, Hermes/Companion delegation, Fish Audio (`s2.1-pro-free`) TTS, and all 13 interactive HUD click flows pass with zero console errors in headless Chromium, but **3 High-severity integration bugs** (Cloud Drive `gdrive_memory` contract mismatch, unenforced Emergency Kill Switch lock, and stale `assimilis-delegation.js` cache-buster tags in HTML) plus **4 Medium/Low issues** were identified and logged into Assimilis `/bugs` (`/root/.assimilis/evolution/bugs.md`).

| Issue | Assimilis `/bugs` ID | Severity | Status | Area | Summary |
|-------|----------------------|----------|--------|------|---------|
| #1 | `BUG-001` | 🟠 High | ✅ Fixed | `memory-cloud` | `gdrive_memory` missing `configured`/`folder_path` & `op: "read"` |
| #2 | `BUG-002` | 🟠 High | ✅ Fixed | `command-office` | `_EMERGENCY_LOCKED` not enforced in `orchestrate_run()` / `delegate()` |
| #3 | `BUG-003` | 🟠 High | ✅ Fixed | `webui-cache` | Stale `?v=` tags on `assimilis-delegation.js` in HTML vs. service workers (+ malformed `</script></script></script>`) |
| #4 | `BUG-004` | 🟡 Medium | ✅ Fixed | `memory-notes` | `memNoteHtml` regex corrupts `assimilis://memory/...` inside `<code>`/`<pre>`/attrs |
| #5 | `BUG-005` | 🟡 Medium | ✅ Fixed | `command-office` | Full multi-KB replies duplicated in `data-hco-copy-text` & `data-hco-speak-text` |
| #6 | `BUG-006` | 🟡 Medium | ✅ Fixed | `command-office-ui` | Active Manager (`Hermes ★`) rendered twice with contradictory `IDLE` state |
| #7 | `BUG-007` | 🔵 Low | ✅ Fixed | `deployment` | Legacy `/opt/assimilis/webui/...` alias paths in `nginx-site.conf` & `assimilis-nginx-site.conf` |

> **Resolution Update (2026-12-05):** All 7 bugs (`BUG-001` – `BUG-007`) have been fixed, covered by 11/11 passing tests in `server/tests/test_holographic_command_office.py` plus Node linkifier verification, deployed via restarted `assimilis-webui.service`, and marked `fixed` in `/root/.assimilis/evolution/bugs.md`.

---

## Issues

### Issue #1: Cloud Memory Spire & Cloud Drive Tab API Contract Mismatch (`configured` / `folder_path` / `op: "read"` missing)

| Field | Value |
|-------|-------|
| **Severity** | 🟠 High |
| **Category** | Functional |
| **URL / Files** | `/api/memory/gdrive`, `server/api/gdrive_memory.py`, `server/api/world_vault.py`, `server/static/assimilis-command-office.js`, `server/static/assimilis-notes.js` |

**Description:**  
`gdrive_memory.status()` returns `connected`, `enabled`, and `local_mount_path`—it does **not** return `configured` or `folder_path`. Furthermore, `gdrive_memory.handle()` only supports `status`, `configure`, `list`, `write`, and `search`—it has **no `op: "read"`**. However, `world_vault.health()`, `assimilis-command-office.js`, and `assimilis-notes.js` all read `configured` / `folder_path` and call `POST /api/memory/gdrive` with `{ op: "read" }`.

**Steps to Reproduce:**
1. Connect Google Drive shared memory (`gdrive_memory.status()` returns `{"connected": true, "enabled": true, "local_mount_path": "..."}`).
2. Open the Holographic Command Office and inspect the **Cloud Spire** monolith or **Memory Dock**, or open **Assimilis Memory → Cloud Drive** and click a file.
3. Drag a Cloud file chip onto an Agent Pod.

**Expected Behavior:**  
Cloud Spire lights up active/cyan with connected backend & folder path; clicking a Cloud file displays its contents; dragging a Cloud chip attaches the file content to the delegated run.

**Actual Behavior:**  
Cloud Spire always renders as `Standby` / `Drive not connected` because `gdrive.configured` is `undefined`; clicking or dragging a Cloud file triggers `POST /api/memory/gdrive { op: "read" }` which fails with `400` (`Unknown op`).

**Suggested Fix:**  
Add `configured` (alias for `connected`) and `folder_path` (alias for `local_mount_path`) + `op: "read"` to `server/api/gdrive_memory.py` (and read `gdrive.connected || gdrive.configured` on the frontend).

---

### Issue #2: Emergency Kill Switch (`_EMERGENCY_LOCKED`) Is Not Enforced by `orchestrate_run()` / `delegate()` and Desyncs Across Reload

| Field | Value |
|-------|-------|
| **Severity** | 🟠 High |
| **Category** | Functional |
| **URL / Files** | `/api/agents/delegation/emergency-stop`, `server/api/agent_delegation.py`, `server/static/assimilis-command-office.js` |

**Description:**  
Triggering the Emergency Kill Switch (`POST /api/agents/delegation/emergency-stop`) sets `_EMERGENCY_LOCKED = True` in `agent_delegation.py`, cancels active runs, and writes `EMERGENCY_DUMP.md`. However, neither `orchestrate_run()` nor `delegate()` checks `_EMERGENCY_LOCKED`, allowing new dispatches to run while frozen. Worse, `assimilis-command-office.js` sets `live.emergencyStopped = false` on `run.started`, leaving the backend stuck at `_EMERGENCY_LOCKED = True` so refreshing the page resurrects the red Emergency Freeze banner.

**Steps to Reproduce:**
1. Click **KILL SWITCH** in the Command Office (`_EMERGENCY_LOCKED` becomes `True`).
2. Without clicking **Resume Operations**, submit a new directive in the composer.
3. Reload the browser page.

**Expected Behavior:**  
While Emergency Freeze is active, `orchestrate_run()` and `delegate()` refuse new dispatches with HTTP `423 Locked` (prompting the owner to click **Resume Operations**), keeping frontend and backend state synchronized.

**Actual Behavior:**  
New runs execute immediately despite the active Emergency Freeze; UI hides the banner locally while backend remains locked until restart or explicit clear.

**Suggested Fix:**  
Check `_EMERGENCY_LOCKED` at the start of `orchestrate_run()` and `delegate()` (return `423` with clear message `"Emergency Freeze is active — click Resume Operations to unlock"`), and disable the composer while `live.emergencyStopped` is `true`.

---

### Issue #3: Stale Cache-Buster Query Tags on `assimilis-delegation.js` in `notes.html` & `assimilis-shell.html`

| Field | Value |
|-------|-------|
| **Severity** | 🟠 High |
| **Category** | Functional / Console |
| **URL / Files** | `server/static/notes.html:309`, `server/static/assimilis-shell.html:78`, `server/static/sw.js:96`, `server/static/service_worker.js:50` |

**Description:**  
`sw.js` and `service_worker.js` precache `assimilis-delegation.js?v=0.50.79` (which includes the `X-Hermes-CSRF-Token` fix), but `notes.html:309` still references `assimilis-delegation.js?v=0.50.76` and `assimilis-shell.html:78` still references `assimilis-delegation.js?v=0.50.63`.

**Steps to Reproduce:**
1. Inspect `<script src="assimilis-delegation.js?v=...">` in `notes.html` and `assimilis-shell.html`.
2. Open Assimilis World in a browser with an existing cached `v=0.50.76` / `v=0.50.63` copy of `assimilis-delegation.js` and dispatch from the Delegation Hub `Feed` view.

**Expected Behavior:**  
Both HTML entrypoints and both service workers reference the exact same `?v=0.50.80` version for `assimilis-delegation.js`.

**Actual Behavior:**  
Browsers can continue loading the stale pre-CSRF-fix `assimilis-delegation.js`, causing Delegation Hub POSTs to fail with HTTP `403` until a manual hard cache clear.

**Suggested Fix:**  
Align `assimilis-delegation.js` query tags to `?v=0.50.80` across `notes.html`, `assimilis-shell.html`, `sw.js`, and `service_worker.js`.

---

### Issue #4: `memNoteHtml` Regex Corrupts `assimilis://memory/...` URIs Inside Markdown Code Blocks & Attributes

| Field | Value |
|-------|-------|
| **Severity** | 🟡 Medium |
| **Category** | Functional / Content |
| **URL / Files** | `server/static/assimilis-notes.js` (`memNoteHtml`) |

**Description:**  
In `memNoteHtml`, `html.replace(/assimilis:\/\/memory\/(?:local|cloud)\/[^\s<)"']+/g, ...)` runs *after* `renderChatMarkdown(...)` on the raw HTML output. Any `assimilis://memory/...` URI inside a fenced code block, inline `<code>` tag, or Markdown `[label](assimilis://...)` link gets rewritten into broken/nested `<a>` tags.

**Steps to Reproduce:**
1. Create a vault note containing `` `assimilis://memory/local/Assimilis.md` `` or `[Core](assimilis://memory/local/system/Core.md)`.
2. Open the note in the **Assimilis Memory** Canvas object.

**Expected Behavior:**  
Plain-text `assimilis://memory/...` URIs become clickable memory links, while code blocks and existing HTML attributes remain untouched.

**Actual Behavior:**  
URIs inside code blocks and attributes are replaced with `<a href="#" class="mem-link" ...>` HTML tags, corrupting rendered code/links.

**Suggested Fix:**  
Run URI linkification only on text segments outside HTML tags/`<code>`/`<pre>` (or before Markdown rendering using a dedicated stash token).

---

### Issue #5: Large Reply Payloads Embedded Directly in `data-hco-copy-text` and `data-hco-speak-text` Attributes

| Field | Value |
|-------|-------|
| **Severity** | 🟡 Medium |
| **Category** | UX / Performance |
| **URL / Files** | `server/static/assimilis-command-office.js` (`syncChatPane`) |

**Description:**  
For every reply bubble in the Command Office chat drawer, the full `reply` / `finalReply` text (up to tens of KB) is HTML-escaped and duplicated into both `data-hco-speak-text="..."` and `data-hco-copy-text="..."` button attributes on every SSE render tick.

**Steps to Reproduce:**
1. Run a coding task returning a long 15 KB Markdown response.
2. Inspect the Copy / Speak button DOM elements inside `.hco-chat-thread`.

**Expected Behavior:**  
Buttons store lightweight identifiers (`data-hco-run-id`, `data-hco-step-id`) and look up the text from `live.runs` on click.

**Actual Behavior:**  
DOM size triples per message and causes unnecessary string allocation/attribute parsing during live `agent.delta` streaming.

---

### Issue #6: Active Manager (`Hermes ★`) Appears Twice on the 3D Floorplan With Contradictory Status

| Field | Value |
|-------|-------|
| **Severity** | 🟡 Medium |
| **Category** | Visual / UX |
| **URL / Files** | `server/static/assimilis-command-office.js` (`drawScene`, `computeSceneState`) |

**Description:**  
When `Hermes` is the active Manager, it is rendered at the Central Command Core (`MGR · HERMES · ORCHESTRATING`) **and** simultaneously in the outer workstation ring (`Hermes ★ · IDLE · 15%`). During multi-agent runs delegated to other pods, the center shows `ORCHESTRATING` while the outer `Hermes ★` pod shows `IDLE`.

**Steps to Reproduce:**
1. Open the Holographic Command Office with `Hermes` as Manager.
2. Dispatch a task delegated to `OpenCode`.

**Expected Behavior:**  
Either mirror the Manager's active `orchestrating` state onto its outer pod (or display a tethered uplink ring), or reserve the outer ring for the 7 non-Manager workstations so no agent appears in two contradictory states at once.

**Actual Behavior:**  
`MGR · HERMES` pulses green (`ORCHESTRATING`) at center while `Hermes ★` displays `IDLE` in the upper-right ring.

---

### Issue #7: Legacy `/opt/assimilis/webui/...` Alias Paths in `server/deployment/nginx-site.conf`

| Field | Value |
|-------|-------|
| **Severity** | 🔵 Low |
| **Category** | Functional / Deployment |
| **URL / Files** | `server/deployment/nginx-site.conf:17-18,33,41` |

**Description:**  
`server/deployment/nginx-site.conf` still contains `alias /opt/assimilis/webui/deployment/...` and `alias /opt/assimilis/webui/static/brand/...`, while `/opt/assimilis/webui` no longer exists (renamed to `/opt/assimilis/server` in V2/V4).

**Steps to Reproduce:**
1. Check `ls -ld /opt/assimilis/webui` (returns `No such file or directory`).
2. Compare against `alias` directives in `server/deployment/nginx-site.conf` lines 17, 18, 33, and 41.

**Expected Behavior:**  
Deployment nginx template aliases point to `/opt/assimilis/server/...`.

**Actual Behavior:**  
Fresh VPS deployments copying `server/deployment/nginx-site.conf` verbatim will return 404 for `/assimilis-help.js`, `/assimilis-help.css`, `/assimilis-login`, and `/assimilis-brand/*`.

---

## Issues Summary Table

| # | Title | Severity | Category | File / URL |
|---|-------|----------|----------|------------|
| 1 | Cloud Memory Spire & Cloud Drive API contract mismatch (`configured`/`folder_path`/`read`) | 🟠 High | Functional | `gdrive_memory.py`, `world_vault.py`, `assimilis-command-office.js`, `assimilis-notes.js` |
| 2 | Emergency Kill Switch (`_EMERGENCY_LOCKED`) not enforced in `orchestrate_run`/`delegate` | 🟠 High | Functional | `agent_delegation.py`, `assimilis-command-office.js` |
| 3 | Stale `?v=` cache-buster tags on `assimilis-delegation.js` in `notes.html` & `assimilis-shell.html` | 🟠 High | Functional | `notes.html`, `assimilis-shell.html`, `sw.js`, `service_worker.js` |
| 4 | `memNoteHtml` regex corrupts `assimilis://memory/...` inside code blocks & HTML attributes | 🟡 Medium | Functional | `assimilis-notes.js` |
| 5 | Multi-KB reply payloads duplicated in `data-hco-copy-text` / `data-hco-speak-text` attributes | 🟡 Medium | UX / Perf | `assimilis-command-office.js` |
| 6 | Active Manager (`Hermes ★`) rendered twice on 3D floorplan with contradictory status | 🟡 Medium | Visual / UX | `assimilis-command-office.js` |
| 7 | Legacy `/opt/assimilis/webui/...` alias paths in `server/deployment/nginx-site.conf` | 🔵 Low | Deployment | `server/deployment/nginx-site.conf` |

---

## Testing Coverage

### Pages & Surfaces Tested
- Holographic Command Office (Violet, Cyan, Graphite themes; Stream & Live GUI side panel; Standup, Airlock, Peer Handoff, Memory Dock, Replay Scrubber, Kill Switch) in headless Chromium (**0 uncaught JS errors**, **0 console errors** across all 13 click flows).
- Live HTTP probes on `127.0.0.1:8790` across all 9 Agent GUI routes (`/hermes-ui/`, `/hermes-tui`, `/opencode/`, `/t3code/`, `/bothq`, `/mausbot/`, `/botkit`, `/design/`, `/companion/`) — verified auth gate (`Assimilis · Sign in`) and `frame-ancestors 'self'`.
- Live backend subsystems: `agent_delegation.orchestrate_run("say hi")` (`200 OK`, 7.9s), `agent_delegation.delegate("companion")` (`200 OK`, 6.5s), `world_voice.handle` Fish Audio (`200 OK`, `s2.1-pro-free`, 39 KB MP3), `world_vault.health()` (159 notes, Vault MCP active), `gdrive_memory.status()`, `cli_installer.list_clis()`, and systemd services/ports (`8790`, `8799`, `7460`, `7456`, `7459`).

### Not Tested / Out of Scope
- Authenticated browser login flow on public domain (`elevedenbot.tech`) — avoided credential probing per safety discipline; tested via isolated local harness + direct Python API calls.
- Live Google Drive OAuth write/sync (Drive is currently unconfigured on this VPS).
