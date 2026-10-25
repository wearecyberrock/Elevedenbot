# Inspection: leaky

- **Source:** /root/.local/state/eden-orchestrator/anansi-repair/consumer-test-Luv21N/fixtures/leaky
- **Kind:** code
- **Licence:** MIT (LICENSE): **ok**. Permissive: keep its LICENSE file with it and credit the authors.
- **Risk:** 15/100, verdict **GREEN**
- **Size:** 2 files, 0 KB

## Findings
- **high** Contains what looks like a real aws-key (masked) (1x)
  - `config.js`: `AKIA…[masked]`

_Static scan only: nothing from this intake was run. A clean scan lowers the risk; it does not prove the code is safe._
