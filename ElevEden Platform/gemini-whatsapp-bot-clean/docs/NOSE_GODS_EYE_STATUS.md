# Nose + God's Eye

Nose is the visible investigation skill; `super_osint` command IDs remain compatible. The experience and acceptance criteria are in [CHAPPA_NOSE_PLAN.md](CHAPPA_NOSE_PLAN.md), with the staged checklist in [CHAPPA_TASK_PLAN.json](CHAPPA_TASK_PLAN.json).

## Implemented in the review branch

Nose uses one actor-scoped stored scan/result contract for evidence cards, source status, findings tables, supported relationships, exports and location evidence. Jobs have IDs, real source progress, cancellation, time/output bounds and explicit interrupted states after restart. The old scan endpoint now returns HTTP 202 with a scan ID instead of waiting for an independent Python process; use `/api/chappa/nose/scans/:id` to read its result.

The built-in **Evidence map** plots actual normalized coordinates over local Natural Earth country outlines. Pins open linked evidence, `(0,0)` remains valid, and findings without coordinates stay visible. It makes no external tile requests. IP locations are labeled approximate network locations, not a person's position.

The optional **God's Eye 3D viewer** now uses an authenticated `/chappa/viewer/` transport, never a guessed public HTTP port or a browser `localhost` link. Status checks the configured upstream's identity rather than any TCP listener. The iframe keeps a stable URL without requiring `4173`. Configuration, service reachability, renderer readiness and entity-bridge readiness remain distinct.

Chappa no longer downloads/runs Vite as a fallback. By default a production viewer is managed outside Chappa; an explicit installed production launcher can be configured for owned start/stop. No unrelated process is stopped.

## Production viewer configuration

| Variable | Purpose |
| --- | --- |
| `CHAPPA_GODEYE_URL` | Installed production service base URL. Literal-loopback HTTP is accepted behind the authenticated transport; remote services require HTTPS. No embedded credentials. |
| `CHAPPA_GODEYE_HEALTH_MARKER` | Distinctive expected text from that service's small health page. A listener alone is insufficient. |
| `CHAPPA_GODEYE_HEALTH_PATH` | Optional relative health path beneath the base URL. |
| `CHAPPA_GODEYE_DIR` | Optional existing absolute installation directory; by itself it does not mean a running map. |
| `CHAPPA_GODEYE_START_FILE` | Optional absolute installed production executable for managed local startup. No shell-string command. |
| `CHAPPA_GODEYE_START_ARGS` | Optional JSON argv array passed to that executable. |

Build/configure upstream assets for `/chappa/viewer/`. The transport forwards bounded read-only HTTP assets and preserves embedding restrictions; it does not invent or silently proxy an upstream write API/websocket contract. Dashboard cookies and authorization headers are not forwarded. Viewer credentials remain server-side in the production service configuration.

## Remaining 3D fusion dependency

The actual external viewer checkout/build is absent from this repository. The old plan's `POST /api/entities` was speculative and must not be implemented without inspecting the real upstream. HTTP service reachability cannot prove that renderer, tiles or WebGL work.

1. Inspect the installed viewer's production base/assets, renderer, API and websocket requirements.
2. Implement a versioned adapter over the real API or a documented origin/source-checked message bridge.
3. Adapt normalized stable entity IDs and source links; synchronize evidence and feature selection, deduplicate pins, and preserve camera state.
4. Verify real HTTPS asset loading, rendering and entity display in a browser. Include tile/WebGL failure and missing-source cases.

CH-08 and the external portion of CH-11 remain dependent on that installation. Nose's local evidence map and findings do not depend on it. No real external viewer, live investigation or phone session was launched during the automated verification.
