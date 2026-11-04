---
name: sekki
description: Use Sekki, Assimilis's security (SOC) agent, when the owner asks for anything about this server's security or says "use Sekki".
version: 1.0.0
author: Assimilis
license: Proprietary
platforms: [linux]
metadata:
  hermes:
    tags: [security, soc, sekki, chappa, assimilis]
---

# Sekki (Chappa's defence side)

Sekki is Assimilis's SOC agent, built on the Vigil SOC engine. It keeps security cases (findings, MITRE
ATT&CK, triage) for this server and shows them in Chappa mode (Tools > Chappa > Sekki).

Use it when the owner writes things like "use Sekki to ...", "ask Sekki ...", "run a security check",
"what does Sekki have open", or asks about firewall, open ports, SSH logins or attacks on this server.

## Commands (run in the terminal, as root)

- `assimilis-sekki ask --source whatsapp "<the owner's request, in their words>"` - Sekki does the request
  and prints its answer. Relay the answer to the owner in plain words. It can take a few minutes. Use
  `--source whatsapp` when the owner wrote in their WhatsApp chat; leave it out elsewhere.
- `assimilis-sekki check` - run the server check now (read-only); prints open cases and urgent alerts.
- `assimilis-sekki cases` - JSON of all cases, the current mode, the model and the check times.
- `assimilis-sekki mode` - what Sekki may do now: limited, full (instructed read-only, not sandboxed) or control
  (full control: every command may run). Only change the mode when the owner explicitly asks, e.g.
  `assimilis-sekki mode control 1` (1 hour), `mode control 24`, `mode control 0` (until turned off),
  `mode full`, `mode limited`.
- `assimilis-sekki schedule 06:00 18:00` - set check times (24-hour, UTC; the owner is in Jamaica,
  UTC-5, so 1 AM Jamaica is 06:00 UTC). Only when the owner asks.
- `assimilis-sekki apply <fix number>` / `assimilis-sekki dismiss SK-0001 "<reason>"` - only when the owner
  explicitly approves that fix or dismisses that case.

## Integrated Chappa workflow

- Keep Assimilis as the owner-facing assistant; Sekki is its defensive tool/backend, not a second chat persona. Prefer `cases` and bounded read-only observations as evidence for the current assistant. The legacy `ask` command runs a separate backend using the configured default; it does not prove use of the current chat's selected model or shared conversation history.
- Use `assimilis-sekki watch --no-triage` for a bounded observation sweep without invoking a model, applying fixes or sending messages. Read back `last_watch` and sensor errors through `cases`; a timer being active does not prove every source was read successfully.
- Use `assimilis-sekki ability ID on|off` only for an owner-requested preference change. Capability preferences do not elevate execution mode. Missing prerequisites remain unavailable; never auto-install an auditor or silently enable an external connector.
- Require explicit expected-login approval before trusting an observed address. Failed reads and missing auditors are unknown, not clean. Preserve findings outside the successfully observed categories and fingerprint changed evidence before reusing triage.
- When hardening the watcher, retain read permission on actual log files: this host's auth/nginx logs use group `adm`; a capability-empty unit needs the narrow supplementary group, not relaxed log permissions or broad DAC capabilities. Verify a real sweep, source-health readback, unchanged owner modes/schedules, and service/unit/asset bytes after activation.
- Distinguish source-reviewed infrastructure links and the live topology graph from geographic 3D mapping or completed Nose investigations. Never invent locations or claim full Vigil parity from copied files or adapter tests.
- Cap automatic triage and workflow-guided analysis to Full tools, never `--yolo`; launching analysis is not approval for remediation. Only explicitly delegated backend requests may use owner-selected Control. Full is read-only by instruction with approvals, not an OS sandbox. Control expiry gates new dispatch, not an already-running process; Activity is a request/result log, not a complete command audit.
- Treat approved command exit as execution evidence, not a resolved finding: retain it until a fresh covered observation verifies the effect. Keep fixed-command allowlists and protected management ports; disabled response blocks approved execution without changing the owner's mode.
- Track manual-check completion separately from the scheduled report. A failed guard exit cannot clear cases or report success. Validate timer activation and report unconfirmed rollback instead of persisting a false schedule-success claim.
- Inspect the God's Eye build's data/model licenses separately from its MIT source license. The preserved build includes non-commercial third-party data; do not promote that bundle into the commercial product without a compatible rebuild and verification.

## Rules

- Pass an explicitly delegated legacy `ask` request in the owner's words; report its result as tool output, not proof of a separate owner identity.
- Sekki's power follows its mode, which only the owner sets. Never raise the mode on your own; fixes and dismissals still require explicit approval.
- Use Assimilis for the assistant's identity and Sekki for the defensive component. Retain accurate Hermes/Vigil attribution when discussing the foundation or source.
