# Wha Gwan: handoff from Claude to Hermes (after R07–R15)

Read `CLAUDE_HANDOFF.md` first. Its constraints still apply. This file describes what Claude added and what Hermes should do next.
**Nothing here is production-ready, deployed or tested against real accounts.**

## 1. What is in the repository

Nine stacked draft PRs. Each targets the one before it. Merge them in this order, and after each merge retarget the next PR to `main`:

| Order | PR | Branch | Package |
|---|---|---|---|
| 1 | #9 | `claude/r07-staff-handoff` | R07 staff reply, last-mile reauthorization, F28 timer, F32 no-replay resume |
| 2 | #10 | `claude/r08-bot-config` | R08 playbook versions and approval, settings, clean clones, capability reasons |
| 3 | #11 | `claude/r09-inbound` | R09 signed WhatsApp Cloud webhook, dedupe, verified customer address, receipts |
| 4 | #12 | `claude/f35-holding` | F35 holding message while staff wait |
| 5 | #13 | `claude/r11-sender` | R11 staged send coordinator, owner-confirmed uncertain sends |
| 6 | #14 | `claude/r10-media` | R10 verified inbound media blobs, staged media fetcher |
| 7 | #15 | `claude/r13-customers` | R13 customer directory, corrections, exports, deletion |
| 8 | #16 | `claude/r14-policy` | R14 24-hour window, tenant pause, Creator kill switch, retention |
| 9 | #17 | `claude/r15-review-fixes` | R15 fixes for 10 findings from the integrated review |

`organelle/channels/wahgwan/IMPLEMENTATION_CHECKLIST.md` records the exact state of each package. Every package is PARTIAL, and no box is ticked.

New code lives in `organelle/channels/wahgwan/hub/{config,ingress,holding,media,customers,policy}.py`, `controlplane/wahgwan_{ingress,sender,media}.py`, and `webui/deployment/wahgwan.js`. Every new HTTP route is **staged**: none is on the public allowlist in `controlplane/deployment_app.py`.

## 2. Reproduce the test evidence on the VPS first

All tests are Python stdlib unittest plus Node's built-in test runner. Use a short `TMPDIR`, because AF_UNIX socket paths have a length limit.

```bash
export TMPDIR=/tmp/wg && mkdir -p $TMPDIR
python3 -m unittest discover -s controlplane/tests -p 'test_*.py'             # expect 89 OK (1 skipped)
python3 -m unittest discover -s organelle/channels/wahgwan/tests -p 'test_*.py' # expect 113 OK
for t in runtime/test_*.py; do python3 $t; done   # test_containment needs the excluded hermes-release tree
node --test webui/tests/test_wahgwan_hub_ui.cjs webui/tests/test_wahgwan_setup.cjs webui/tests/test_owner_gate.mjs webui/tests/test_wahgwan_team.cjs  # expect 59 pass
```

Save the results against the exact merged commit hash. Don't reuse Claude's numbers as evidence.

## 3. Gates that need Shakir's explicit approval (do not do these on your own)

1. **Egress broker routes.** `runtime/egress_broker.py` currently allows only setup probes. Real sends (Graph `POST /{v}/{phone_id}/messages`, Gmail send) and media fetches (Graph `GET /{v}/{media_id}`, `lookaside.fbsbx.com`) must go through the broker with **exact** method/host/path rules. Don't loosen the account service's denied-connect policy, and don't call providers from the control plane directly in production.
2. **Enabling staged routes and workers.** This covers putting `WhatsAppIngress`, `SendCoordinator` and `MediaFetcher` behind the deployment allowlist or a supervised worker, plus the team, bot config, customers, policy and deliveries routes.
3. **Real accounts (R18).** Use only the private setup flow with the exact intended account. Never ask for passwords or tokens in chat.

## 4. Next engineering work for Hermes (finite slices, each with tests that fail first)

1. **Merge and verify:** merge #9–#17 in order, run section 2 on the merged `main`, and record the results.
2. **Broker routes (after approval):** add the exact send and media routes to `egress_broker.py`, plus restricted-unit tests like the existing R01 ones. Then route `SendCoordinator` and `MediaFetcher` through the broker IPC.
3. **Worker supervision:** add a supervised loop around `SendCoordinator.run_once` and `MediaFetcher.run_once` (one tenant scope per pass, bounded, no retry of `delivery_unknown`), plus a scheduled `purge_retention` and `recover_expired`.
4. **Gmail:** token refresh (refresh grant, revision-fenced save), then approved-mailbox inbound (history polling). Gmail currently refuses expired grants.
5. **WhatsApp templates:** approved template sends for outside the 24-hour window. `policy.py` currently refuses those sends.
6. **Inference wiring:** call the contained runtime (R02) with `hub.runtime_config` (the approved playbook) and `hub.turn_input` (text plus verified media), then add per-bot spend reservation against `daily_allowance_usd` / `task_allowance_usd` (R14, F08).
7. **R12 phone/QR linking:** only after a reviewed isolated bridge passes R03 licence/provenance closure. Never reuse client auth sessions or fake a QR.
8. **R03 / R15:** independent human security review of the integrated source, plus dependency/licence closure before any promotion.
9. **R16:** back up and restore the new tables (`hub.sqlite3` and the media blobs under `wahgwan/media/`) in a disposable environment before cutover.
10. **Remaining parity items:** F21 history import, F41 sheets sync, F44 voice transcription, F45 classification, F04 template wizard, F07 logo store, F31 linked-phone echo.

## 5. Invariants Claude relied on (keep them)

- The scope comes only from canonical server identity, or from the webhook path's account id. It never comes from payload or browser claims.
- Every send is rechecked at the last mile (`mark_sending`): kill switch, tenant pause, window, bot enabled, handoff, grant, assignment and credential revision.
- `delivery_unknown` is never retried, and it blocks its conversation until the owner confirms what happened.
- Holds and human replies are fenced by every handoff transition. Resolve never replays held AI work.
- Deletion is local only: it tombstones event keys and redacts audit rows.
