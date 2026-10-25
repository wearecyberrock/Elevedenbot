# Proposal: consume demo-mcp

**YELLOW**: risk 45/100, licence Apache-2.0 (ok)

- **Source:** /root/.local/state/eden-orchestrator/anansi-repair/consumer-test-daDquz/fixtures/demo-mcp
- **Kind:** mcp
- **Why:** Permissive: keep its LICENSE file with it and credit the authors.

## Will install
- source of MCP server demo-mcp -> `/root/.local/state/eden-orchestrator/anansi-repair/consumer-test-daDquz/hermes/consumed/mcp/demo-mcp`
- MCP config snippet -> `/root/.local/state/eden-orchestrator/anansi-repair/consumer-test-daDquz/hermes/consumed/mcp-snippets/demo-mcp.yaml`

## Owner does after
- Paste /root/.local/state/eden-orchestrator/anansi-repair/consumer-test-daDquz/hermes/consumed/mcp-snippets/demo-mcp.yaml under mcp_servers: in /root/.local/state/eden-orchestrator/anansi-repair/consumer-test-daDquz/hermes/config.yaml, then restart the agent.
- Build the copy yourself before first use: cd "/root/.local/state/eden-orchestrator/anansi-repair/consumer-test-daDquz/hermes/consumed/mcp/demo-mcp" && npm ci && npm run build (install scripts run at this point, so read the report first).
- Put DEMO_API_KEY in /root/.local/state/eden-orchestrator/anansi-repair/consumer-test-daDquz/hermes/.env yourself (never in a skill, config snippet or chat).

## Top findings
- critical: Downloads code and runs it straight away (1x) e.g. `package.json:1`
- high: Runs a script automatically when it is installed (1x) e.g. `package.json:1`

Full report: `/root/.local/state/eden-orchestrator/anansi-repair/consumer-test-daDquz/quarantine/demo-mcp/report.md`

To approve, the owner runs this in a terminal: `node consumer.mjs approve demo-mcp`
