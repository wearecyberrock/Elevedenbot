# Assimilis engine

One front door for assimilation (`PLAN.md`): `node engine.mjs assimilate <anything>`.
* **Code:** repos, folders and packages go through triage (pin, licence, security scan), deconstruction,
  an adapter plan and a quarantine plan, reusing the Consumer's licence and scan code
  (`ElevEden Platform/anansi`).
* **Websites:** go through the copy tool (brand, structure, an owned rebuild).
* **Apps and binaries:** go to REA.

Nothing foreign is executed, and nothing goes live without the owner. Evidence lands in `digestion/reports/`.

```bash
node engine.mjs assimilate https://github.com/owner/repo --name repo
```

```bash
node engine.mjs copy-site https://example.com
```

```bash
npm test
```

Assimilation Skill+ for Hermes: `skill/assimilation-plus/SKILL.md`. On the server, link it into the owner's skills,
for example `~/.hermes/skills/assimilation-plus`.
