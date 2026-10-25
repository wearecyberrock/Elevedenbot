# Inspection: demo-mcp

- **Source:** /root/.local/state/eden-orchestrator/anansi-repair/consumer-test-daDquz/fixtures/demo-mcp
- **Kind:** mcp
- **Licence:** Apache-2.0 (LICENSE): **ok**. Permissive: keep its LICENSE file with it and credit the authors.
- **Risk:** 45/100, verdict **YELLOW**
- **Size:** 3 files, 0 KB
- **Needs env vars:** DEMO_API_KEY (set them in the agent's .env yourself)

## Findings
- **critical** Downloads code and runs it straight away (1x)
  - `package.json:1`: `{"name":"demo-mcp","version":"1.0.0","private":true,"main":"dist/index.js","dependencies":{"@modelcontextprotocol/sdk":"^1.0.0"},"scripts":{`
- **high** Runs a script automatically when it is installed (1x)
  - `package.json:1`: `{"name":"demo-mcp","version":"1.0.0","private":true,"main":"dist/index.js","dependencies":{"@modelcontextprotocol/sdk":"^1.0.0"},"scripts":{`

_Static scan only: nothing from this intake was run. A clean scan lowers the risk; it does not prove the code is safe._
