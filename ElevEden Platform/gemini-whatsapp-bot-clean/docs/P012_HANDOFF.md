# P-012 current handoff

## Scope and authorization

Owner explicitly approved P-012: private owner/admin Antigravity agent-level fallback for Eden. This is not a replacement inference provider inside a live Hermes CLI session, and does not inherit all Hermes tools/memory. P-010 and P-011 are separate unfinished requests; do not claim them delivered.

## Published source

Branch: `angel/p012-release`, based on the remote main at preparation time. The feature branch includes only scoped fallback code/tests/docs/runtime setup, not the live checkout's unrelated unpublished commits. Main has NOT been merged or overwritten. Before any later push, fetch/rebase safely; never reset/force-push the live divergent checkout.

## Implemented

- Shared Hermes transport retains the primary and passes bounded conversation history.
- Private verified WhatsApp owner and server-derived dashboard admin fallback only; no group/customer/staff fallback.
- Antigravity CLI uses explicit authenticated service account, tested Flash model, plan mode with ordinary permissions, literal argv, minimal environment, private scratch cwd, one concurrent request and bounded output/deadlines.
- Replies identify Antigravity backup and web provenance is truthful.
- No uncertain timeout/partial/action replay. Non-native JSON requires explicit no-execution certification.
- Native SSE safe-failure path rejects prior text, tools, approvals, reasoning, positive/missing usage, incomplete/multiple terminal streams. It additionally requires root-owned evidence bound to the live gateway process and its start ticks.
- Primary HTTP execution budget is capped at 32 seconds within a 52-second route budget; backup receives the remaining time up to 20 seconds.

## Actual verification

The first full release candidate passed seven targeted suites: fallback helper, CLI bridge, dashboard clearance, adapter/scheduler, WhatsApp bridge, Hermes brain and browser Brain UI. Browser UI responses are fixtures, not authenticated live browser inference.

Independent review found an async null-response crash, prior-content SSE ambiguity and an old ten-second primary deadline. Regressions were observed failing and fixed. The latest helper/CLI/dashboard suites pass, including an eleven-second primary and stream/replay guards.

A staged real-service-account probe returned `EDEN_PRIMARY_ROUTE_OK` from the real Hermes gateway. With an explicitly injected initial quota stream, the same adapter returned a real labelled `EDEN_AUTOMATIC_BACKUP_OK` from Antigravity. Nonadmin fallback was denied. This verifies fault-injected routing, not a naturally occurring exhausted primary, and predates the last evidence hardening. Rerun the staged/live probes after installing the final files.

## Runtime setup already installed on VPS

- Antigravity CLI 1.4.2 under `/home/eleveden/.local/bin/agy`; Google account sign-in was completed by the owner. Do not copy or publish its credential store.
- Tested model `gemini-3.8-flash-low`; the account's default Argon model was quota-blocked during testing. Recheck current quota rather than assuming that remains true.
- Root Hermes setting `platforms.api_server.tool_progress_events` set explicitly true through `hermes config set` and read back.
- `/usr/local/libexec/eden-antigravity-stream-evidence.py` installed from `scripts/attest_antigravity_stream.py`.
- `/etc/systemd/system/hermes-gateway.service.d/40-antigravity-stream-evidence.conf` installed from `scripts/systemd/hermes-gateway-antigravity-evidence.conf`.
- Gateway restarted successfully; its ExecStartPost generated `/etc/eden-antigravity/stream-evidence.json`. This file contains no credentials and is tied to that running process; it is regenerated on gateway starts. Do not commit its ephemeral PID values.
- systemd-analyze reported a pre-existing quoted EnvironmentFile warning in the separate zz-eleveden-production.conf drop-in. That warning was not repaired here; gateway still started. Do not conflate it with completion of application deployment.

## Still required — NOT deployed yet

The final P-012 application code has NOT been copied into the live application checkout or loaded by restarting eleveden. Owner requested immediate source publication before context/token exhaustion. Do not report the Eden fallback as active yet.

1. Read AGENTS.md and Angel task T-019, inspect current live changes and preserve other agents' work.
2. Verify final helper's root-owned process evidence under the service user. Rerun unit suites and the real primary plus fault-injected real-backup probes using final source.
3. Final independent review of the hardening delta remains appropriate before deployment. Earlier review required the fixes described above; no final approval is claimed.
4. Install only approved scoped files with original ownership preserved, after checking no concurrent edits. Back up exactly the overwritten files; leave .env, data, customer/session files and unrelated sources alone.
5. Restart eleveden, wait and verify health, then run actual handler tests under eleveden. Verify one authenticated web/WhatsApp message separately; no authenticated browser or owner-phone round trip is claimed.
6. Mark T-019 ready for review with exact deployed/source SHA and evidence. Do not self-approve.

Existing production repo: `/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean`.
Publication worktree: `/root/.hermes/cache/scratch/eden-p012-release/ElevEden Platform/gemini-whatsapp-bot-clean`.
Implementation worktree: `/root/.hermes/cache/scratch/eden-p012/ElevEden Platform/gemini-whatsapp-bot-clean`.
Scratch probes are not durable deliverables. Do not depend on scratch paths surviving cleanup; reproduce probes from the checked-in tests and documented commands.

## Reproduce runtime configuration after deployment approval

Use `hermes config set platforms.api_server.tool_progress_events true` for the intended root Hermes profile. Install the checked-in Python script at the libexec path named in the checked-in systemd drop-in, install that drop-in into hermes-gateway.service.d, run daemon-reload and systemd-analyze verify, then restart the gateway and verify ExecStartPost/evidence plus service-user reads. Never hand-edit Hermes YAML or weaken credential permissions. The script is intended for this VPS's installed native gateway and absolute launcher; inspect paths before using elsewhere.
