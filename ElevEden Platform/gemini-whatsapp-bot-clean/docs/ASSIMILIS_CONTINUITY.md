# Assimilis Continuity Architecture (P-024)

## 1. Overview and Problem Statement

ElevEden previously maintained disconnected conversational histories across access surfaces:
- **WhatsApp Web Bridge (`edenWhatsAppBridge.js`)**: Kept process-local in-memory chat history (`this.chatHistories`) keyed by WhatsApp chat ID. History was lost upon application restart, was fragmented by rolling windows, and ran independently from WebUI sessions.
- **Web Dashboard Chat (`/api/eden/chat`, `edenDashboardChat.js`)**: Depended entirely on untrusted client-side browser history (`req.body.history`) sent from `hermes-ui.html` or `/hub`, allowing browser session fragmentation and spoofing.
- **Hermes Gateway (`127.0.0.1:8642`)**: When requests lacked canonical continuity headers, the native gateway fingerprinted the system prompt plus the first user message as `api-<SHA256>`. Rolling context windows truncated earlier turns, causing the gateway to fork new session IDs and discard conversation lineage.
- **Terminal CLI (`hermes chat`)**: Operates as independent process instances with separate process-local state.

P-024 establishes **server-derived canonical owner continuity** across admitted private WhatsApp and authenticated WebUI surfaces, backed by durable execution fencing, deduplication, atomic receipts, and native session lineage.

---

## 2. Server-Derived Owner Identity & Capability Model

Private conversation continuity is strictly isolated to the platform owner. Generic administrator roles, customer tenants, and staff members are denied access.

### Identity Binding Rules (`modules/platform/ownerConversation.js`)
1. **Web Dashboard Identity (`ownerForDashboard`)**:
   - Requires configured built-in dashboard user (`process.env.DASHBOARD_USER` or `ADMIN_USER`).
   - Requires `actor.role === 'admin'`.
   - Requires `actor.enabled !== false`.
   - Requires `instances: []` (empty tenant instance list; tenant-scoped operators `instances: ['*']` or specific tenants are denied).
2. **WhatsApp Identity (`ownerForWhatsApp`)**:
   - Requires `verifiedSelf === true` (device self-chat or verified LID alias).
   - Requires `fromMe === true`.
   - Requires sender phone to strictly match configured `CREATOR_PHONE` or `ADMIN_PHONE`.
   - Target must be a private chat (`c.us` or `lid`). All group chats (`g.us`) are strictly denied.
3. **Branded WeakSet Capability**:
   - Identity objects are frozen singletons (`{ sessionId: 'assimilis-owner-<sha256>' }`) registered in a private module `WeakSet`.
   - Plain JSON objects or forged payloads (`{ sessionId: '...' }`) received over HTTP or IPC cannot pass the `isOwnerBinding` check and are rejected with `OWNER_DENIED`.

---

## 3. Durable Execution Fencing & Request Receipts

To prevent duplicate execution, concurrent dual-surface mutations, and replaying uncertain tool executions after socket drops or timeouts:

### Storage Layout
- Directory: `$HOME/.local/state/assimilis/owner/` (mode `0700`, owner-owned only).
- Lock File: `<sessionId>.lock` (mode `0600`, created with `O_CREAT | O_EXCL`).
- Receipt Files: `<sha256(sessionId:requestId)>.json` (mode `0600`, atomic write via temp file and directory fsync).

### State Lifecycle
1. **Deduplication Check**: Before acquiring the lock, existing receipt is checked.
   - If receipt exists with matching request hash and status `completed`, saved result is returned immediately without calling inference or replaying tools.
   - If receipt exists with differing content hash, request fails with `OWNER_REQUEST_CONFLICT`.
   - If receipt exists with status `executing` or `uncertain`, request fails with `OWNER_BUSY`.
2. **Atomic Lock Reservation**: Lock file is created with `wx` flag. If lock exists, fails immediately with `OWNER_BUSY`. Lock contains unique execution token, PID, and request ID.
3. **Receipt Reservation**: Status `executing` is written and fsynced prior to network admission.
4. **Execution & Fence Verification**:
   - Gateway call passes `ownerSession` capability.
   - If gateway call succeeds, token in lock file is verified to ensure no lock theft occurred.
   - Receipt is updated to `completed` with saved result. Lock is released.
5. **Fail-Closed Uncertainty**:
   - If execution fails after network admission (e.g., timeout, socket disconnect), receipt status is marked `uncertain`. Lock remains in place across restarts.
   - Pre-admission aborts (`executionStarted: false`) safely remove the lock and mark receipt `not_started`.

---

## 4. Native Gateway Lineage & Transcript Resolution

### Native Headers & History Exclusion
- When an owner turn is executed through `askHermes`, the native header `X-Hermes-Session-Id: <sessionId>` is sent to `http://127.0.0.1:8642/v1/chat/completions`.
- Client-supplied browser history is discarded (`history: []`); history continuation is resolved exclusively by the native Hermes session database (`state.db`).
- The response header `x-hermes-session-id` must echo the requested session ID. A mismatch aborts execution.
- Silent fallback to local CLI or secondary models is strictly disabled for canonical owner turns.

### Transcript Retrieval (`createOwnerConversation.transcript`)
- Authenticated `GET /api/sessions/{sessionId}/messages?order=latest&limit={limit}&offset={offset}`.
- Resolves compression lineage via gateway response (`session_id`).
- Content Filtering: Filters raw stream messages to user and assistant roles only with string content. Tool execution outputs, system prompts, reasoning steps, and approval requests are stripped from the user transcript.
- Safe Rendering: WebUI renders text using DOM `document.createTextNode` to prevent HTML/XSS injection from tool or message output.

---

## 5. Multi-Surface Synchronization

### WhatsApp Bridge (`modules/platform/edenWhatsAppBridge.js`)
- Authenticated owner commands trigger `ownerForWhatsApp`.
- When bound, commands execute via `ownerConversation.turn(owner, { message, requestId: 'wa-' + msgId })`.
- Stable Request ID derived from sanitized WhatsApp message serialized ID prevents double-execution on delivery retries.
- Loop Guard: All messages prefixed with `[Eden]` or `[Eden · Antigravity backup]` are discarded before ingestion.
- Dangerous legacy `git reset --hard` command branch is permanently disabled; returns safe advisory notice.
- Non-owner messages fall back to isolated non-owner paths and never access canonical owner state.

### WebUI (`public/hermes-ui.html`)
- Communicates with `/api/eden/chat`.
- On focus and before/after send, fetches `owner-transcript` to sync turns made via WhatsApp or other surfaces.
- Reading Position Preservation: If the user has scrolled up to read history, transcript refresh preserves scroll offset; if scrolled to bottom, follows latest turn.
- Single Writer Feedback: Displays explicit `OWNER_BUSY` notice ("Owner execution is active or uncertain..."), disables composer during execution, and prevents automatic replay.

---

## 6. Truthful Terminal Access (Recipe)

Standalone root terminal CLI (`hermes chat` or tmux) runs in an independent process and does not automatically share in-memory web/WhatsApp sessions.

### Safe Serialized Gateway Client Recipe
To interact with the canonical owner session from a shell script or terminal safely without bypassing the durable fence, use the authenticated HTTP gateway endpoint:

```bash
#!/usr/bin/env bash
set -euo pipefail

GATEWAY_URL="http://127.0.0.1:8642/v1"
SESSION_ID="assimilis-owner-$(echo -n "${DASHBOARD_USER:-eleveden}" | sha256sum | awk '{print substr($1,1,32)}')"
API_KEY="${HERMES_API_KEY:-hermes-local}"

# 1. Inspect transcript (read-only)
curl -s -H "Authorization: Bearer ${API_KEY}" \
  "http://127.0.0.1:8642/api/sessions/${SESSION_ID}/messages?order=latest&limit=10" | jq .

# 2. Submit serialized turn (must respect fence via Express endpoint)
curl -s -X POST "http://127.0.0.1:3000/api/eden/chat" \
  -H "Content-Type: application/json" \
  -H "X-Eleveden-Request: 1" \
  -d "{\"message\": \"$*\"}" | jq .
```

---

## 7. Operational Recovery & Administrative Fence Reconciliation

If a server crash occurs mid-execution:
1. Inspect directory: `ls -la ~/.local/state/assimilis/owner/`
2. Check lock content: `cat ~/.local/state/assimilis/owner/<sessionId>.lock`
3. Check corresponding receipt: `cat ~/.local/state/assimilis/owner/<receiptHash>.json`
4. If process is dead and execution did not complete:
   - Review gateway logs (`journalctl -u eleveden`) or native gateway logs to verify whether tools were executed.
   - Once verified, manually remove the `.lock` file to clear the fence:
     `rm ~/.local/state/assimilis/owner/<sessionId>.lock`
   - Future turns will succeed without replaying the uncertain turn.

---

## 8. Known Limitations & Audit Findings

1. **No Upstream Per-Session Native Execution Lock**: Hermes Agent HTTP gateway does not natively serialize concurrent requests to the same `X-Hermes-Session-Id` at the gateway level. ElevEden's durable fence (`ownerConversation.js`) serializes admitted WhatsApp, WebUI, and API turns at the application layer. Direct unauthenticated curl calls to the gateway port bypassing ElevEden would bypass this fence.
2. **Terminal Disconnect**: Standalone terminal sessions (`hermes chat` CLI) maintain local memory unless invoked through the serialized recipe above. Full automatic terminal multiplexing requires gateway IPC attachment which is scheduled for future work.
