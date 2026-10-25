# ANANSI + the Consumer

A capability layer for a Hermes agent. It sits beside Hermes and is not a fork of it.

- **The Consumer**: brings in open-source skills, MCP servers, command-line tools and code safely. Everything goes
  through quarantine, a licence check, a static security and prompt-injection scan (0-100 risk), adaptation to Hermes's
  formats, and the owner's approval. Provenance is recorded, upstream updates are re-scanned, and files that change
  after approval are flagged.
- **ANANSI**: layered skill memory that code searches for the model.
  - Layers: surface → past cases → topic groups → full reference.
  - Learns from every task, private per user, with shareable bridges.
  - In a benchmark on Hermes's 211 skills, finding the right skill fell from 4,094 tokens to about 80 after learning.
- **Agent parts**: observability (money, waste, which requests work best), triggers (schedules, events, budgets,
  digests, chains, predicted habits), RAM (instant lossless context paging, identity switching) and survive
  (handoffs, work-in-progress branches, resume after a crash, an owner kill switch).
- **Hermes plugin**: `hermes-plugin/anansi` wires all of it in through Hermes's own hooks, and optionally as Hermes's
  context engine.

## Start
```bash
node consumer.mjs                     # every command
npm test                              # 15 Node tests + the plugin checks (python; use py on Windows)
node consumer.mjs dna                 # rebuild harnessDNA.md: every skill -> its code -> its links
```

## Read next
- [ANANSI.md](ANANSI.md): the design, and the measured results.
- [AGENT_PARTS.md](AGENT_PARTS.md): the parts of an agent, and what was built for each.
- [harnessDNA.md](harnessDNA.md): the code map. Read it instead of searching the code.
- [bench/RESULTS.md](bench/RESULTS.md): the benchmark against Hermes, and its limits.

Runtime data (memory, users, traces, downloads) lives in folders that `.gitignore` keeps out of the repo.
