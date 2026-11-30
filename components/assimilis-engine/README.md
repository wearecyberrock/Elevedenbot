# Assimilis engine

One front door for assimilation (`PLAN.md`): `node engine.mjs assimilate <anything>`.

* **Code:** repos, folders and packages go through triage: pin, licence (`lib/license.mjs`) and a security and
  prompt-injection scan (`lib/scan.mjs`). Then deconstruction, an adapter plan and a quarantine plan.
* **Websites:** go through the copy tool (brand, structure, an owned rebuild).
* **Apps and binaries:** go to REA, the reverse-engineering MCP server registered in Hermes as `rea`.

Nothing foreign is executed, and nothing goes live without the owner. Evidence lands in Assimilis's data folder:
`$ASSIMILIS_HOME/assimilation/reports/` (default `~/.assimilis/...`).

```bash
node engine.mjs assimilate https://github.com/owner/repo --name repo
```

```bash
node engine.mjs copy-site https://example.com
```

```bash
npm test
```

The agent uses it through the `assimilate` tool (plugin `server/hermes-plugins/assimilis_evolution`) and the skill
`hermes-agent/skills/software-development/assimilation-engine`. The rest of the Assimilation Engine is described in
`docs/ASSIMILATION-ENGINE.md`: the evolution journal, the weekly report, the scheduled jobs and REA.
