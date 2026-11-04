# Sekki access, invocation and fixes

Open **Tools → Chappa → Blue / Sekki → Schedule & access**.

## Execution paths

| Setting / path | What is implemented | Boundary |
|---|---|---|
| Limited | Backend case reasoning; Hermes is launched with the to-do tool only | No server-inspection tools in that subprocess |
| Full tools | Backend may use normal Hermes tools, instructed to investigate read-only; approvals remain enabled | **Not** a read-only OS sandbox; prompt instructions and risky-command approval are not universal write prevention |
| Full control | Explicitly delegated backend requests use `--yolo`, including changes | Dangerous broad authority; owner confirmation and duration required: 1 hour, 24 hours, or until turned off |
| Automatic triage | Limited, or capped to Full tools if Control is selected | Never receives `--yolo`; Full is still instruction-based read-only |
| Workflow analysis | Vigil workflow definitions guide case analysis and save its write-up in Activity / case notes | Not Vigil's full executor; capped to Full tools; launching analysis does not approve remediation |
| Approved fixes | A specific pending action is explicitly approved; commands are checked against the bounded fix allowlist | Separate from AI mode, available in Limited when Approved fixes is enabled; does not grant arbitrary commands |
| Ten-minute watcher | `watch --no-triage` observes enabled local sources and records cases/source health | No model invocation, autonomous fix or outbound message |

Expiry is checked at backend dispatch/readback. Expired Control falls back to Limited for new requests; an already-running process is **not** terminated or continuously re-authorized. Activity records request/mode/results, not a complete machine-enforced command audit.

## Owner workflows

- **Inspect:** open Cases, choose a case, read findings, MITRE tags and triage.
- **Analyse:** enable Playbooks if wanted, choose a workflow in a case, then confirm **Start analysis**. It invokes the configured backend model and can consume quota. Read its result in **Activity & chat**. Enabled is a preference, not proof of successful inference.
- **Apply a bounded fix:** open a proposed fix, review the commands/decision, then Approve. Cancel sends no request. Disabling Approved fixes blocks execution. UFW deny commands for 22/80/443, local/private IP bans and non-allowlisted commands are refused.
- **Verify:** successful command exit is shown as **verification pending**, not a resolved security finding. A fresh observation covering that category must confirm it cleared. A failed or partial read cannot clear unseen categories.
- **Chat:** Continue with Assimilis opens the existing account chat, preserving its selected model and unsent draft. Sekki's backend modes do not change that chat's own tool permissions. The legacy CLI `ask` path uses the configured default model and a separate request; it does not share this terminal conversation automatically.
- **Schedule:** save UTC-backed local-time check slots. Failed systemd activation returns failure, attempts to restore the previous timer file/runtime and does not claim the new times were saved. An unconfirmed rollback is reported explicitly.

CLI examples (owner authority only; setting Control is never implicit):

```text
assimilis-sekki cases
assimilis-sekki mode
assimilis-sekki watch --no-triage
assimilis-sekki playbook SK-0001 incident-response
assimilis-sekki apply ACTION_ID
```

Case/action identifiers above are examples, not approval of any live fix. Capability switches are checked by the backend as well as the UI. Do not enable a preference or elevate a mode merely to run a test.

## Release boundaries

This is the Sekki integration, not completion of every Chappa phase. Nose's authorized-case/job workflow remains unmigrated. The preserved God's Eye build identifies upstream `6be25595b16491ce01ffd8d81e66921f321ee200` and explicitly excludes third-party datasets/assets from its MIT grant: bundled cable/event datasets include non-commercial restrictions, and other datasets/models have separate obligations. That existing build is **not promoted** into this commercial product. A compatible-data rebuild and source/license/security/browser verification are required; the authenticated infrastructure graph is a separate topology view, not a geographic substitute.

External SIEM/EDR/feed connectors, Sigma ingestion, Node auditing, desktop/client security offers and full Vigil workflow parity are not established. Missing `pip-audit` remains unavailable. Malgent remains locked. No customer scan or private-person lookup is authorized by this release.

## Attribution and verification

Hermes Agent by Nous Research supplies execution. Sekki adapts Vigil SOC models and workflow definitions from the pin in `SOURCE.json`; copied code stays unchanged under `engine/`, with its Apache-2.0 LICENSE/NOTICE preserved. Wrapping or copying a dependency does not transfer its ownership.

Tests use isolated temporary SQLite stores, fake model/command runners and network-isolated nonroot browser fixtures. They exercise dispatch, mode expiry/downgrade, confirmations, disabled preferences, failure handling and case lifecycle, not a real firewall modification or live inference. Independent reviewer attempts were rejected at the provider's exhausted budget before review; no independent approval is claimed. Live readback must separately verify mode/schedule preservation, worker/timer health, owner authorization and deployed asset bytes.
