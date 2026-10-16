# Chappa / Nose product and implementation plan

Status: implemented in the review branch, based on the user's GUI review and the audit below. Browser/runtime verification and remaining external-viewer dependencies are recorded in section 11. This has not been deployed.

Build on the page-scroll shell in PR #3 (`codex/t-004-gui-refinement`). That PR is still open at this audit. This branch builds on that baseline and its pull request is stacked on PR #3; do not rebuild against the older fixed-panel main branch. This plan supersedes the earlier narrow T-007 layout brief and the speculative fusion details in T-005.

## Product decision

**Chappa is Eden's red operations persona. Nose is its investigation skill.**

Chappa opens like a modern AI workspace: a striking central reactor, small **EDEN** identity above a large **CHAPPA** wordmark, a readable conversation, and one composer beneath the output. Its accent is crimson with restrained green telemetry. Investigation results use evidence cards, tables, timelines, relationship graphs and maps. Ordinary findings do not require reading terminal text.

Use **Nose** as the visible product name. The personality can take inspiration from Jamaican “fass” / curiosity, without obscuring what the skill does. Keep `super_osint` and its command IDs as compatibility identifiers so saved jobs, history and integrations continue to resolve.

The primary navigation is **Conversation · Skills · Help · Settings**. Recent investigations use a case selector in Nose; saved jobs and execution history open from Settings. Remove `ls`, `cd`, `cat`, `ps`, `clear`, filesystem tools and setup controls from the primary skill menu. Keep their backend definitions where the runtime or history still needs them.

## 1. Chappa's main experience

```text
EDEN / CHAPPA                           Skills   Help   Settings

                  [red living reactor]
                         EDEN
                       CHAPPA

  You       Inspect this domain's public footprint.
  Chappa    Findings summary and current investigation status
            [observations] [sources] [related hosts] [map]
            [evidence table / graph / progress / next action]

  [Chat | Command]    [Linux · cloud-host]    [working folder]
  [ Write a message, or draft a command...                  ]
  [ + Attach / Skill ]                              [Send/Run]
```

- Empty conversation: large centered Chappa presence and a short invitation to work.
- After the first response: standalone Chappa reduces the central reactor; embedded Chappa morphs the shared reactor back to the top-right while keeping a compact Chappa heading. The conversation gets the space. Questions and results remain above the composer and use the page scroll.
- Opening Nose/Map: the shared reactor compacts to the corner; findings get the full width. Returning to Conversation restores the same history and drafts.
- Keep one parent-owned reactor canvas. Add a shared presentation/identity API for the parent shell to place it in a central hero slot above Chappa's app document, then morph it back to the corner. Do not adopt the canvas into a disposable iframe or add a second animated assistant. Standalone Chappa follows the same presentation contract with one local core.
- Add configurable reactor identity text; the current renderer hardcodes `E.D.E.N.`. Use small Eden attribution and a prominent Chappa label, not a stretched logo.
- Pause heavy effects while typing/hidden; keep transitions within 400 ms, short fades for reduced motion, and a useful static low-power state. No flashing alerts for decoration.
- Use safe rich rendering for prose, diagrams and tables. Diagram nodes and evidence links must come from actual structured results, not from parsing decorative terminal text or inventing findings.

## 2. Two composer modes with separate drafts

| Mode | Send action | Output | Execution behavior |
| --- | --- | --- | --- |
| **Chat** (default) | Send message to Eden in Chappa context | Explanation, answer, proposed investigation or proposed command | A chat response or suggestion does not execute shell commands |
| **Command** | Run the explicit command on the selected available host/shell | A command result card, exit status, duration and formatted output; raw evidence in Details | Uses the existing authenticated runner/PTY path and existing permission checks |

The mode switch preserves each draft. Display the actual host, shell and working directory beside the composer. Detect execution capabilities from the server, not the browser's OS. Selecting a reference environment never creates a remote connection or changes the real execution host.

The active Node implementation executes native Linux/Bash or WSL/Bash. Its custom chains and PTY also use Bash. **Native PowerShell and CMD are reference-only until explicit executor adapters and tests exist.** An unavailable shell cannot be selected as a runnable destination. Switching modes, choosing a skill, inserting an example, or restoring a saved job must create no run, process or PTY input.

Fix this before reusing old staging helpers: `syncCommandToUbuntuTerminal()` can write to `pty_input`, and selecting a saved custom chain currently executes it. Introduce pure `draftCommand(...)` and explicit `runCommand(...)` actions. Keep `cd`/cwd per session or job; never change the Node server's global working directory. “Clear screen” clears the current view, with execution history retained.

For longer work, **Save as job** opens a compact job editor: command steps, environment, cwd, name, run/cancel and prior results. Jobs live in activity/history, not as a wall of command cards. Preserve existing execution checks and require an explicit Run action.

## 3. Nose: a real investigation dashboard

Open **Skills → Nose** to choose a target, scope/type and modules. Opening the dashboard runs nothing. A started investigation appears both in the conversation and as a resumable investigation workspace.

```text
NOSE   [target / case]                         [Run / Cancel]
Overview   Findings   Relationships   Map   Sources

[Observed facts] [Candidate matches] [Sources completed] [Warnings]

Evidence / entities                 Selected finding
- Domain → resolved IP              What was observed
- Host / certificate names          Source and timestamp
- Candidate profile links           Confidence / limitations
- Approximate network location      Related entities / show on map

[progress by module]                [table / relationship graph / map]
```

Use the same stored result for all views:

- **Overview:** short plain-language summary, completed/failed/unavailable modules, actionable observations.
- **Findings:** type/severity/source filters, sortable evidence table, expand a row for its proof and limitations. Separate observed facts, candidate matches and search references.
- **Relationships:** domain → IP → hosting/location and other relationships actually supported by the evidence. Unknown or inferred links are labeled.
- **Map:** geolocated entities from this investigation, synchronized with finding selection. Coordinates such as `(0, 0)` are valid. Missing coordinates stay unlocated; never fabricate pins.
- **Sources:** source URL, collection time, module status, errors and technical artifacts. Raw output belongs in a Technical details disclosure.

Counts and charts must be derived from the case. No fake “threat level,” breach score, live counters, attribution or verified-person labels. On phones, prioritize findings and selected evidence; the map and graph open as full-width views. Long results use the browser page, not another scrolling card.

## 4. Scanner capability audit and required truth

The baseline audit found the following gaps. The implementation now fixes or labels them; enrichment beyond these capabilities remains future work:

| Area | Current implementation | Required presentation/fix |
| --- | --- | --- |
| Username | HTTP-200 responses across 22 sites | Candidate profile links; not verified identity. Do not advertise 30+ verified sources. |
| Domain | One A address, certificate names, headers, seven TCP probes | Separate observations, failed requests and explicitly enabled probes. |
| Email | Gravatar and domain address lookup | Correct the mislabeled `mx_host`; implement genuine MX resolution before displaying MX results. |
| IP | PTR and approximate IP geolocation | Label as approximate network location; empty threat-intelligence field means unavailable, not clean. |
| Crypto | Network guess and explorer links | Reference links only; no balances or transaction tracing claims. |
| File | File size/extension, ASCII signatures and EXIF GPS/device metadata | Implemented via pure JS EXIF parser; GPS coordinates attached to file entity and plotted. |
| Phone | E.164 normalization, country/carrier numbering plan, WhatsApp link and search dorks | Implemented and verified; approximate telecom region plotted without claiming live GPS. |
| Dark web | Search references and onion strings | References/candidates, not verified incidents or breach matches. |

The old OSINT document's standalone Sherlock/Maigret/etc. inventory is stale after T-001 and must not drive the new menu. Breach providers and deeper source verification are future modules with explicit availability, not launch claims.

## 5. One result contract and job lifecycle

Reuse `CommandRunner` run IDs, cancellation, timeout and persisted artifacts. The baseline `/api/osint/scan` separately spawned Python. It is now an adapter over the same job service, rather than a second execution system.

Proposed versioned model:

```text
case:    id, owner/scope, title, targets, createdAt, updatedAt
scan:    id, caseId, actor, target/type, modules, runtime, status,
         startedAt, completedAt, sourceProgress, warnings, errors
finding: id, kind, classification(observed/candidate/reference), severity?,
         summary, evidenceIds, entityIds, confidence, limitations
entity:  id, type, value, canonicalValue, evidenceIds, geo?
edge:    id, fromEntityId, toEntityId, relation, evidenceIds, inferred
source:  id, module, name, url?, observedAt, status, error?
geo:     lat, lon, accuracy/radius?, method, sourceId, approximate
artifact:id, scanId, kind, owner, retainedUntil?, raw-output reference
```

Use explicit `queued/running/partial/completed/failed/cancelled` states and per-module status. Start returns a scan ID promptly; progress, refresh/reconnect and cancel refer to that ID. Bound process time/output and preserve partial findings on source failure. Use resolved script paths independent of the selected terminal cwd. Nonzero exits and parse failures cannot become `success:true` merely because some stdout was JSON.

Cases and findings need actor-scoped reads, writes, exports and event delivery. The current global history lookup is not a suitable multiuser case store. Keep existing permission checks and source/scan scope records; never put secrets or provider keys in conversation/history or Angel notes.

Correct the AI summary contract as well: `/api/ai/review` currently returns `analysis`, while its client expects `review` and `suggestedCommands`. Prefer one typed response and the existing configured provider abstraction. Dashboard findings must remain useful if the optional AI summary fails.

## 6. God's Eye: repair transport, then fuse data

The baseline audit found the following concrete defects, without connecting to the deployed viewer. The branch repairs configuration, health, lifecycle and same-origin transport; it does not claim a verified external renderer or bridge:

1. `chappaRoutes.js` builds `http://<dashboard-host>:4173`, but boot binds the viewer to `127.0.0.1:4173`. This is not a browser-reachable cloud route; HTTPS also encounters mixed-content restrictions. No viewer proxy is supplied here.
2. Status treats any TCP listener on local 4173 as ready, even for URL-only configuration. A mocked probe returned `running:true` alongside `configured:false`. Directory existence and actual renderer readiness are not validated.
3. `app.js` considers the iframe correct only when its URL contains `4173`; configured HTTPS URLs without the port are repeatedly assigned and reloaded.
4. IP results hardcode `http://localhost:4173/...`, pointing at the browser user's machine.
5. Windows boot ignores the configured viewer directory; Linux may fall back to downloading/running `npx vite`; startup is not serialized and stop can claim success for an unmanaged process.
6. Viewer source/build, asset paths and credentials are not present in this repository or provisioned by the app deployment script. The old plan's `POST /api/entities` is a proposal, not a verified viewer API.

**Chosen direction:** use a stable authenticated same-origin HTTPS path such as `/chappa/viewer/`, backed by a validated installed viewer build/service. Confirm upstream base-path, asset/API/websocket and renderer requirements before choosing the exact proxy implementation. Keep upstream loopback binding; do not open an unauthenticated extra port to make the iframe appear to work. Support an explicitly configured external HTTPS viewer only through a verified bridge/origin.

Expose truthful states: not configured, installed, starting, reachable service, renderer ready, error. Verify the configured upstream and a viewer-ready handshake; include actionable dependency/configuration errors. Validate Windows/WSL paths, serialize boot, enforce the port, and stop only owned processes. Do not install dependencies or launch an unrelated development server as a fallback.

The built-in evidence map uses local Natural Earth country outlines and actual normalized coordinates. It needs no external viewer, tile server or credentials. Pins open their evidence; missing locations stay unlocated. Its label states that network locations are approximate. The optional external 3D viewer remains separate and clearly reports renderer/bridge readiness.

For external 3D fusion, implement a versioned adapter from normalized entities to the viewer's real API or a documented origin-checked `postMessage` bridge. Pin/select each entity once; selecting evidence highlights its feature and selecting a feature opens the evidence. Preserve camera state and the same map instance across view switches. Viewer-down and unavailable-WebGL states retain the complete findings dashboard with a clear map status. The 3D bridge is a dependency gate until the actual viewer checkout/API has been inspected.

## 7. Searchable command reference in Help

Search by intent as well as command name: “clear screen,” “go into a folder,” “background processes.” Offer **Linux/Bash · WSL/Bash · PowerShell · Windows CMD** filters, with the detected execution environment selected first. Keep syntax appropriate to the shell.

| Intent | Linux / WSL Bash | PowerShell reference | Windows CMD reference |
| --- | --- | --- | --- |
| Clear screen | `clear` | `Clear-Host` | `cls` |
| Change folder | `cd /path/to/folder` | `Set-Location 'C:\path\to\folder'` | `cd /d C:\path\to\folder` |
| List files | `ls -la` | `Get-ChildItem` | `dir` |
| List processes | `ps aux` | `Get-Process` | `tasklist` |
| Current folder | `pwd` | `Get-Location` | `cd` |

Each result includes purpose, syntax, flags, placeholder example, shell, real destination host/cwd when executable, availability, effects and privilege requirements. A curated intent/synonym index handles these examples locally; optional AI search may suggest catalog entries but cannot emit an executable action.

Actions are **Copy**, **Insert into command draft**, **Explain**. None executes. Use curated reference data with official documentation links; tool metadata and `/api/chappa/runtime` supply installed availability, not the full help corpus. PowerShell/CMD remain clearly reference-only on a Bash-only server. Native execution is a separate adapter task, not a label change.

## 8. What moves to Settings

- Workspace root, shell/runtime availability and actual host information.
- Viewer URL/service diagnostics and map/provider configuration; credentials remain server-side.
- Tool installation/availability, advanced job-chain editor, integrations, file-browser/editor/desktop actions.
- History/audit and artifact retention controls, scoped by role.
- Appearance, low power and optional motion settings through the shared shell.

Frequently used jobs can be pinned in Recent activity. Connection/installation controls do not appear beside every message. The main screen keeps the composer, findings and current task in focus.

## 9. Pairing-card clipping: first small implementation fix

The supplied screenshot maps to `public/index.html`'s Settings QR/pairing card (`#pairPhoneInput`, `#getPairCodeBtn`). Read-only browser measurements found the phone input retaining its intrinsic width while the Get Code button shrinks to 50px at a 980px app width and 34px at 320px. This is a local flex/intrinsic-size problem, not evidence that the page-scroll bridge needs to be undone.

Give the pairing block full available width and `min-width:0`; use a wrapping row, a shrinkable phone field and a nonshrinking single-line button. Center only the responsive square QR. Let explanation and direct links wrap. Test code/error appearance with mocks, including inner-frame widths around Settings' three-column breakpoint. Rendering/navigation must never emit a real pairing request. Pairing errors currently use the existing alert; code-box appearance drives the inline height-change check. The fix also restores the missing connection-status text node that made actual QR events throw.

## 10. Delivery and acceptance

`CHAPPA_TASK_PLAN.json` records the staged work and proposed cross-agent review roles; `after` values are positions in that list. It was validated using an isolated Angel board, not imported into the user's live board. Reconcile completed work against T-004/T-007 before creating any remaining tasks; do not duplicate completed stages or overwrite T-007's live assignment. Cloud progress is in `angel/cloud/codex.json`.

| Stage | Work | Can proceed without the external viewer? |
| --- | --- | --- |
| A | Pairing clipping, structured schema/capability truth, viewer reachability audit | Yes; viewer behavior tested with fixtures |
| B | Shared scan jobs, two-mode Chappa conversation, pure command drafts | Yes |
| C | Help/Settings cleanup and Nose findings/graph/dashboard | Yes |
| D | External 3D viewer adapter and selection bridge; built-in evidence map works independently | Requires the installed viewer source/build and documented API/bridge |
| E | Cross-agent review, full keyboard/mobile/role and failure-path verification | Viewer end-to-end sign-off requires D |

Do not present the new investigation experience as complete until the structured dashboard works and the real map path is verified. The useful findings view can ship independently with an honest unavailable-map state.

Minimum acceptance checks:

- Chat submission, environment filtering, example insertion and mode switches produce zero `/api/run`/chain calls and zero PTY writes. Explicit Run executes once on the displayed shell/host.
- Responses and structured findings appear above the composer; standard content uses the page scroll at 1280×720, 800×600, 390px and 320px, with no clipped field/action or nested vertical work scrollbar.
- Each scan is resumable/cancellable; partial/malformed output, missing dependencies and source timeouts have distinct states. Native shell references are not advertised as installed executors.
- Actor A cannot read, export, cancel or subscribe to actor B's private case. Use the server's existing role/scope rules.
- Fixtures cover every supported target and explicitly unsupported phone/MX/EXIF/threat fields. HTML-like source data is rendered as text; graph/map labels use safe DOM rendering.
- A configured HTTPS viewer URL without `4173` remains stable. A wrong service on the port, missing build, unavailable tiles/WebGL and failed startup are not reported as a working map.
- One IP fixture plots once; domain → IP evidence remains linked; zero coordinates are retained; unlocated findings remain visible; card/pin selection and camera state survive switching views.
- Replace scanner tests that catch assertions and still print success. Automated checks use offline/source fixtures and a fake viewer; an explicit deployed-viewer browser smoke verifies real assets/renderer separately. No live scan or phone pairing is needed for UI tests.

## 11. Implementation and verification record

- Implemented: the red conversation-first Chappa surface; one shared center/corner reactor with configurable identity; Chat/Command drafts; explicit execution and visible result cards; Help intent/environment search; Settings and advanced jobs; pairing-card sizing and connection status.
- Implemented: versioned Nose results and provenance, scanner capability labels/fixes, private durable scan jobs, source progress, cancel/timeout/output bounds, restart/reconnect states, normalized findings, relationships, source/technical views and JSON export. The legacy scan endpoint now returns an asynchronous scan ID (HTTP 202); consumers poll the Nose scan route.
- Implemented: the built-in local evidence map and evidence selection; optional authenticated external-viewer transport with distinct configuration/service/renderer/bridge states.
- Verified with offline fixtures: browser widths 1280/800/390/320, pairing widths around the three-column breakpoint, safe source/AI rendering, zero execution on navigation/draft insertion, role and case isolation, cancellation/failure handling, stable iframe and shared canvas. The checked-in browser/runtime suites provide the executable acceptance checks.
- Remaining dependency: real external God's Eye checkout/build and its actual renderer/entity API are absent. CH-08/CH-11 external 3D sign-off requires that installation; it is not marked complete. PowerShell/CMD remain reference-only on the active Bash/WSL executors.
- Advanced retention/archival administration and further source providers are future work, not controls advertised in this release.

## Reference sources and audit anchors

- Existing code: `tools/super_osint.json`, `scripts/super_osint.py`, `runner.js`, `chappaRoutes.js`, `runtime.js`, `public/app.js`, `operationsRoutes.js`, `db.js` and `historyJsonDB.js` under `modules/chappa-bot/`.
- Existing shared shell: `public/eden/{core,workspace,console,frame,render}.js`; existing conversation endpoint wiring in `index.js`.
- [GNU Bash builtins](https://www.gnu.org/software/bash/manual/html_node/Bourne-Shell-Builtins.html), [PowerShell Get-Process](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.management/get-process), [Windows tasklist](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/tasklist), [WSL command reference](https://learn.microsoft.com/en-us/windows/wsl/basic-commands).
- [Progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure/): put infrequent setup and advanced controls behind Help/Settings while keeping current work visible.

The design is an original red Jarvis-inspired operations interface: functional evidence displays, measured motion and a readable conversation. It does not depend on copying a fictional HUD or filling the page with decorative telemetry.
