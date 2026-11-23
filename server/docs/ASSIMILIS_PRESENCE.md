# Assimilis presence and initiative

Implemented in the real Hermes WebUI fork, not a separate mockup.

## Provider repair

WebUI previously ran on Python 3.12 while Hermes PM injected Python 3.14 package
paths. Installing Anthropic in the local venv did not fix that ABI mismatch.
`hermes pm install --extra anthropic` installed the pinned SDK (0.87.0).
`deployment/launch-managed.py` now launches the WebUI through the runtime prefix
returned by `hermes --print-runtime-command`. The same managed interpreter imports
both the engine and the SDK. The service was restarted and the chat request
reached Anthropic. Anthropic then returned HTTP 400: "This organization has been
disabled." No more automatic probes were sent after that non-retryable account
error. The SDK/import defect is fixed; Anthropic inference is ACCOUNT-BLOCKED,
not verified successful. Provider account appeal or another working provider is
required. No credential changes or silent model substitutions were made.

Rollback service unit: /root/.local/state/assimilis-webui/before-managed-runtime.service.
Do not restore it casually: that reintroduces mixed-runtime imports.

## Greeting and face

The original full-screen face described below is SUPERSEDED by the inline reactor-2 release. Current behaviour: dim reactor in the output area, bounded inline engagement, no modal/blur, and separate visual dismissal versus Stop voice. See ASSIMILIS_REACTOR_IMPLEMENTATION.md.

- Default greeting: Welcome back, Shakir (private owner-only workspace).
- Faded A-shaped visual face behind chat; sharp red/cyan eye/lens geometry.
- Face button, /face, "show your face" or "show me your face" typed as a complete
  composer message brings it forward; exact local UI commands are not sent as
  model prompts. These are WebUI commands, not cross-channel engine commands.
- Native voice mode brings the face forward. Listening/thinking/speaking state
  comes from the existing voice indicator / engine busy state.
- Background content is masked in foreground face mode; Back to chat / Escape
  closes it and stops native voice mode. Draft restoration is tested.
- Mood meter is an activity/expression display, not sentiment inference or
  consciousness. No made-up emotional scores.
- Reduced-motion CSS suppresses activity animation. No microphone is started
  automatically. Start talk mode invokes the existing native voice control.

## Initiative: OFF by default

Commands (in the WebUI composer):
    /initiative on
    /initiative off
    /initiative status

On asks for confirmation: a six-hour planning trial, up to four scheduled runs,
using the configured model (may consume inference quota). It uses a bounded
snapshot of the selected conversation, never all users' history. The snapshot is
captured when enabled; it is NOT continuously refreshed or an implemented
multi-user memory layer. The job is restricted to `enabled_toolsets: []`, including
no MCP tools, and local output only. Plans suggest next steps; they do not execute
changes, send WhatsApp messages or spend on external actions.

Plans appear in native Tasks and completion notifications, not as forged new
user/model chat turns. Inference failure (e.g. disabled Anthropic organization)
remains a failed job, not a generated plan. /off pauses all matching initiative
jobs in the active profile. Cron is provided by the existing service-backed
Hermes scheduler; gateway was active at verification. Recurrence, a real model
plan and external delivery have NOT been exercised. No initiative job was enabled
by this implementation; the native configuration probe was created paused and
then deleted with read-back verification.

## Verification

    node --test tests/test_assimilis_presence.cjs tests/test_assimilis_initiative.cjs tests/test_assimilis_shell.cjs tests/test_owner_gate.mjs

Four suites passed. Presence browser test checks greeting, draft preservation,
foreground mask, Escape, simulated native voice indicator and mobile geometry.
Real microphone/audio was not tested on this headless VPS. Initiative unit test
uses an in-memory API fixture; separate real native API probe created/paused a
job, saved the zero-tool allowlist and repeat limit, read it back and removed it.
No model was invoked by that initiative probe.

Screenshots: /root/.hermes/cache/scratch/assimilis-face-{background,front,mobile}.png
