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
- `assimilis-sekki mode` - what Sekki may do now: limited, full (look around read-only) or control
  (full control: every command may run). Only change the mode when the owner explicitly asks, e.g.
  `assimilis-sekki mode control 1` (1 hour), `mode control 24`, `mode control 0` (until turned off),
  `mode full`, `mode limited`.
- `assimilis-sekki schedule 06:00 18:00` - set check times (24-hour, UTC; the owner is in Jamaica,
  UTC-5, so 1 AM Jamaica is 06:00 UTC). Only when the owner asks.
- `assimilis-sekki apply <fix number>` / `assimilis-sekki dismiss SK-0001 "<reason>"` - only when the owner
  explicitly approves that fix or dismisses that case.

## Rules

- Pass the owner's request to `ask` as they wrote it; Sekki adds its own context, memory and limits.
- Sekki's power follows its mode, which only the owner sets. Never raise the mode on your own.
- Say "Sekki" and "Assimilis" to the owner, not Hermes, Vigil or a model name.
