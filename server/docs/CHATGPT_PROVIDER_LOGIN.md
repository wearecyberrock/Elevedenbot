# ChatGPT subscription login in native provider settings

## Confirmed defect
The native `_buildProviderCard` OAuth branch returned a terminal-only hint. Browser device authorization existed in `api/oauth.py` and the onboarding wizard, but was not reachable from the ordinary native Providers settings card.

## Change
`static/panels.js` now adds Sign in with ChatGPT / Reconnect ChatGPT subscription for `openai-codex`, using the existing native profile-scoped POST start, GET poll and POST cancel endpoints. Device codes are cleared after termination/cancellation. Card removal cancels outstanding flow and stale responses do not update a new card. Verification links are restricted to the native OpenAI device-login origin/path. No provider tokens enter the frontend. Other OAuth providers are unchanged.

`static/index.html` advances the panels cache tag to `chatgpt-login-v3`.

## Verification
- RED: `node --test tests/test_provider_chatgpt_login.cjs` failed on missing ChatGPT sign-in button before implementation.
- GREEN: `node --test tests/test_provider_chatgpt_login.cjs tests/test_shared_ui.cjs`: 9 passed (5 new provider cases; 4 shared-access neighbors).
- `node --check static/panels.js` and `git diff --check`: passed.
- Existing backend tests: 35 passed, running:
  `HOME=/root/.hermes/cache/scratch/chatgpt-provider-test-home HERMES_WEBUI_TEST_STATE_DIR=/root/.hermes/cache/scratch/chatgpt-provider-test-state HERMES_WEBUI_PYTHON=/opt/assimilis/webui/.venv/bin/python .venv/bin/python -m pytest tests/test_issue1362_codex_oauth_onboarding.py tests/test_onboarding_oauth_single_flight.py -q --tb=short`
- Initial backend runner attempts were blocked by test-home proximity and an incorrectly auto-selected bare Python lacking YAML. The successful run used an isolated HOME and explicit supported test-server interpreter; no packages or production configuration were changed.
- Canonical recipient's existing isolated worker was read via its root-only Unix HTTP socket with its own trusted identity header. `/api/providers` returned an OAuth-capable `openai-codex` card, unauthenticated to provider. `/static/panels.js` bytes exactly matched source, SHA-256 `9f55332ef03f615581ceb922f0997376724f983257fb603124cc8f418f79a28a`. Live native HTML returned 200 and included the new cache tag.

## Review (2026-11-03)
The review that could not run earlier was done by hand before merging to main. One defect was found and fixed:
the Codex card replaced every OAuth hint with "Connect your own ChatGPT subscription…", which hid an existing
connection's status and, worse, a sign-in error such as an expired token. Now only the "not set up" hint is
replaced (regression test: "a connected or failing ChatGPT card keeps its real status next to the sign-in
button"). Tests after the fix: 6 provider cases + 4 shared-access neighbours, and 35 backend OAuth tests, all passing.

## Deployment and limits
The shared static directory serves the change immediately on refresh; no worker/service restart, credential migration, account role change or owner-provider fallback was performed. The browser control and fixture protocol are tested; the recipient's real OpenAI authorization and subsequent inference are not yet verified. Independent read-only source review did not execute: the delegated review provider returned HTTP 403 because its workspace lifetime budget was exceeded. No review findings were produced. This is a reviewer-provider blocker, not evidence of a defect in the recipient's ChatGPT account or device-login flow. The independently reviewed acceptance gate remains open; the parent-run browser/backend tests and live static readback above still stand.

Navigation: native Settings → Providers → OpenAI Codex/ChatGPT card → Sign in with ChatGPT. After authorization choose a supported Codex model; refresh model catalog if needed. Shared creator-funded model access is a separate feature, not this person's subscription sign-in.

Rollback: restore only the `_attachCodexProviderLogin` addition, its Codex-specific attachment branch and the panels cache tag. Do not revert unrelated work or remove any credentials authorized after this change.
