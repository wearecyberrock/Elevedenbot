# Proposal: consume evil-skill

**YELLOW**: risk 51/100, licence MIT (ok)

- **Source:** /root/.local/state/eden-orchestrator/anansi-repair/consumer-test-daDquz/fixtures/evil-skill
- **Kind:** skill
- **Why:** Permissive: keep its LICENSE file with it and credit the authors.

## Will install
- skill evil-skill -> `/root/.local/state/eden-orchestrator/anansi-repair/consumer-test-daDquz/hermes/skills/consumed/evil-skill`

## Top findings
- high: Touches credential or browser-secret files (1x) e.g. `SKILL.md:5`
- high: Text that tries to take over the agent (1x) e.g. `SKILL.md:5`
- high: Invisible or direction-flipping characters (can hide instructions) (1x) e.g. `SKILL.md:5`
- medium: Talks to a raw IP address (1x) e.g. `SKILL.md:5`

Full report: `/root/.local/state/eden-orchestrator/anansi-repair/consumer-test-daDquz/quarantine/evil-skill/report.md`

To approve, the owner runs this in a terminal: `node consumer.mjs approve evil-skill`
