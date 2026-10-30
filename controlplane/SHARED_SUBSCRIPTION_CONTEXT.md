# Shared subscription context preservation

The creator subscription broker forwards tenant-built prompts; it must never
substitute creator memory or read another tenant's personal state.

The installed native Codex auxiliary adapter extracts only the last `system`
message as Responses `instructions`. Its shared replay converter accepts user,
assistant and tool history, so `developer` messages are not replayed. Meanwhile,
the Chat Completions transport rewrites GPT-family identity from `system` to
`developer`. This combination can silently discard a correctly loaded soul and
USER.md even while file APIs show the right content.

For the openai-codex subscription route, `Subscriptions.completion` now collects
all supplied system/developer text blocks, preserves their order, and presents
one system instructions envelope to the native converter. Text-part lists are
flattened as text rather than Python representations. Remaining conversation and
tool messages retain their order, and the caller's history is not mutated. Other
provider routes are unchanged. No credentials or owner memory enter a worker.

## Verification and limitations

`tests/test_subscriptions.py` exercises the actual installed native converter
with both system and developer identity, additional delivery guidance, typed text
parts and unchanged input. Before repair, fixture personal identity disappeared
from final `instructions`. The sharing and subscription fixture suites pass after
repair. These fixtures require the deployed Hermes engine and broker interpreter.

A native recipient WebUI session must also answer a saved-context question without
the test question supplying the answer. Reading `/api/memory`, inspecting a stored
system prompt or a direct broker completion alone does not prove the full chat
path receives that context. Do not change a live transcript to manufacture recall.

Reload the broker at an idle boundary after passing tests. Existing worker code
and saved prompts do not need replacing for this boundary fix. Preserve an exact
pre-edit `shared_subscriptions.py` for rollback. Restoring it and reloading the
broker restores prior behaviour without altering any memory or ledger data.
