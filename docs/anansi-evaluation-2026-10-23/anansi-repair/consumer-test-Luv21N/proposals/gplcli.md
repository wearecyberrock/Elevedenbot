# Proposal: consume gplcli

**GREEN**: risk 0/100, licence GPL-3.0 (ok)

- **Source:** /root/.local/state/eden-orchestrator/anansi-repair/consumer-test-Luv21N/fixtures/gplcli
- **Kind:** cli
- **Why:** GPL-3.0 is copyleft, but the agent only runs it as a separate program, so your own code is not bound by it. Keep its licence with it.

## Will install
- skill teaching the agent the gplcli CLI -> `/root/.local/state/eden-orchestrator/anansi-repair/consumer-test-Luv21N/hermes/skills/consumed/gplcli`

## Owner does after
- Install the CLI yourself: pipx install gplcli==0.1.0

## Top findings
- None.

Full report: `/root/.local/state/eden-orchestrator/anansi-repair/consumer-test-Luv21N/quarantine/gplcli/report.md`

To approve, the owner runs this in a terminal: `node consumer.mjs approve gplcli`
