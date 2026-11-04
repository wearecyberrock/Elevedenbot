# Dashboard Send regression

Send previously referenced `_isAssimilationTurn`, `_assimilatingTurn` and
`_waitWordTurn` declared inside `attachLiveStream`. A normal nonempty message
raised `ReferenceError: _isAssimilationTurn is not defined` before chat admission
and before `POST /api/chat/start`.

The helpers now live at script scope. Each attached stream snapshots its waiting
label, so another session's send cannot change an existing stream's label. The
HTML script URL includes `as=send-scope-v1` to invalidate the old asset URL.
No provider, account, authorization or outbound automation settings change.

## Verification

- `node --test tests/test_send_waiting_scope.cjs`: reproduced the original
  ReferenceError before the fix; both regression cases pass after the fix.
- `node --test tests/test_assimilis_thinking.cjs`: existing browser contract passes.
- Supported Python test runner: 47 passes across `test_inflight_send_start_race.py`,
  `test_issue8004_send_first_message.py`,
  `test_issue5472_preserve_draft_on_failed_send.py` and
  `test_7860_model_provider_send_precedence.py`, with isolated HOME and test state.
- Real Chromium against a separate credential-free WebUI server: desktop Send
  click at 1280px and Enter at 390px each POST the exact message once, receive
  HTTP 200 from chat/start and produce no uncaught page errors. The fixture has
  no configured inference provider; its stream fails with ProviderNotConfiguredError.
  This verifies browser-to-server submission, not generation.
- Running owner WebUI static messages.js matches the corrected source bytes.
- Signed-in public inference remains unverified: the browser redirects to sign-in
  and no matching saved dashboard login is available. Authentication was not
  bypassed. No personal message was replayed.

Rollback: revert this focused fix and its script cache tag. This restores the
previous frontend, including the known Send regression; no data migration is
involved.
