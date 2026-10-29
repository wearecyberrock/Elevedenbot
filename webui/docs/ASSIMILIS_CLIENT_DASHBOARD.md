# Client dashboard shell alignment

## Shipped scope

The `/assimilis-app` client frontend now reuses the actual owner's `static/style.css`
and `static/assimilis.css` via exact presentation-only nginx aliases
`/assimilis-shell.css` and `/assimilis-brand.css`. It uses the same dashboard shape:
titlebar, labelled navigation rail with fixed Settings footer, workspace sidebar,
bounded central conversation/composer and files panel. On small screens navigation
is a drawer and files are a separate toggle. Existing client API operations remain
in `deployment/app.js`; privileged native owner scripts are deliberately not loaded.

Client navigation covers Chat, Tasks (existing scheduled tasks), Tools and Connect.
Memory and Skills are explicitly disabled with an unavailable explanation: their
staged base-API routes are NOT exposed by the deployed AccountDeployment wrapper.
No backend allowlist was widened to make a decorative panel work. Model, MCP,
payments and account/team destinations remain reachable from Profile & settings.
Quick chat moves the existing composer and preserves drafts. File downloads come
only from filenames in the authenticated client's existing message response.
Client JSON requests and file downloads explicitly select the `account` session;
download buttons use scoped fetch followed by a local Blob download, never a
native API link that can fall back to the creator cookie.

## Authority and deliberately incomplete parity

- `/assimilis/` remains creator-only. Neither its gate nor its API proxy was widened.
- The shared CSS files are public presentation, not a runtime or identity capability.
- The client still uses `/assimilis-api/v1/` and trusted backend identity/scoping.
- No changes to client bot playbooks, personalities, credentials, runtime provisioning,
  provider selection or existing settings stores are part of this change.
- The backend currently exposes one ongoing agent conversation per existing scope.
  This UI does not pretend to create/resume multiple independent threads.
- Personal notes and skill drafts in the staged base API are not the native
  owner's live memory/skill stores, nor are they production-enabled client panels.
  No runtime-memory integration or skill approval is implied.
- Native owner Kanban, root terminal, system map, cross-account settings and file
  browser are not tenant-enabled by this change. No disabled fake controls are
  presented as functioning features. Client bot operations remain in Wha Gwan.
- This is shared presentation over the existing client adapter, not complete
  frontend/backend consolidation or full owner feature parity.

## Verification

Regression commands:

```
node --test tests/test_client_dashboard_shell.cjs tests/test_assimilis_quickchat.cjs tests/test_owner_gate.mjs
python3 -m unittest discover -s /opt/assimilis/controlplane/tests -p 'test_api.py' -v
python3 -m unittest discover -s /opt/assimilis/controlplane/tests -p 'test_two_sessions.py' -v
node /root/workspace/verify_client_dashboard_live.cjs
nginx -t
```

The new shell/layout tests failed before implementation, then passed. The audit
caught staged notes being unavailable at the deployed wrapper; the final tests
require those panels disabled and forbid note API calls. Session-selector and
file-download regressions also failed before their fixes. Browser fixtures
exercise private-file downloads, identity display, draft preservation,
long-history internal scrolling, mobile Settings and quick chat. A separate
regression reproduces mobile search from another panel and asserts the search
field is visible, clickable and remains open for the complete query; the client
adapter explicitly overrides inherited native sidebar transforms/visibility.
Existing gate, private-note, credentials, session coexistence and revocation
tests are unchanged. The final targeted Node run passes 16 tests. The existing
account API suite passes 13, two-session HTTP suite passes 4, and linked-agent
suite passes 77. These are separate fixture/test evidence categories, not a
claim of a real customer login or paid provider inference.

Live checks verify public HTML/CSS/JS matches disk (allowing the existing nginx
Help injection), anonymous owner/client navigation reaches sign-in, and actual
public assets work with explicitly fixture-backed API data across desktop and
narrow screens. Fixture data is not evidence of real client inference or a real
customer login. No customer message, credential update or inference was sent.

Evidence: `/root/.hermes/cache/scratch/client-dashboard/` (browser JSON, screenshots,
public readback JSON). These scratch artifacts are temporary. Before-change
rollback copies, including the pre-existing dirty edits, are at
`/root/.hermes/cache/scratch/client-dashboard-rollback-20261028T133413Z/`.
The independent review outcome and final verification are recorded in the task's
completion response; this document does not substitute for that outcome.

## Deployment and rollback

Deployment only needs static serving plus `nginx -t` and a graceful nginx reload
for the two exact CSS aliases. No owner agent or client bot service restart is
needed. Cache-versioned HTML links and no-store headers keep existing paths valid.

Rollback: restore the three client app files from the above backup, remove only
the two new CSS alias lines/comment from the nginx site (or restore the saved
site file only if no other edits have occurred), run `nginx -t`, then gracefully
reload nginx. Do not use git reset/stash across the unrelated dirty working tree.
