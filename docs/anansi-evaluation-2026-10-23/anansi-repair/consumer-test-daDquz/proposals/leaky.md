# Proposal: consume leaky

**GREEN**: risk 15/100, licence MIT (ok)

- **Source:** /root/.local/state/eden-orchestrator/anansi-repair/consumer-test-daDquz/fixtures/leaky
- **Kind:** code
- **Why:** Permissive: keep its LICENSE file with it and credit the authors.

## Will install
- vendored code leaky -> `/root/.local/state/eden-orchestrator/anansi-repair/consumer-test-daDquz/vendor/leaky`

## Top findings
- high: Contains what looks like a real aws-key (masked) (1x) e.g. `config.js`

Full report: `/root/.local/state/eden-orchestrator/anansi-repair/consumer-test-daDquz/quarantine/leaky/report.md`

To approve, the owner runs this in a terminal: `node consumer.mjs approve leaky`
