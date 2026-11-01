# Assimilis OS: modular plan (approved 2026-11-01)

Assimilis is a SaaS agent that digests open-source tools and fuses them into one system.
Every capability is a module, and every module plugs into the same places: a section of the
product, a channel for talking to people, and the agent's skills. Hermes stays the runtime;
Assimilis is the memory, assimilation and policy layer (see `ASSIMILIS AGENT OS PRIME/README.md`).

## Principles
- One registry. Every capability is declared once, as a manifest.
- Wha Gwan is the communication centre and the visual face of the system. Every outbound message
  (WhatsApp, email, push, alerts) leaves through Wha Gwan, and every connection, the AI engine
  (Hermes setup), keys and memory are set up and shown there.
- Settings are pages, not popups. Each section owns its own page; Settings lists them.
- The digestion pipeline (`digestion/PIPELINE.md`) decides what enters the registry:
  queued -> triage -> deconstruct -> adapter -> quarantine -> shadow -> fused (or retired).

## Owner decisions (approved "approve all", 2026-11-01)
- Several keys per provider for every account, not only the owner.
- Clients land on Wha Gwan Get started first; the dashboard stays one click away.
- Admins see MCP servers by default; custom providers follow once the runner accepts a base URL.

## Module kinds
| kind | examples | where it shows | how it connects |
|------|----------|----------------|-----------------|
| connection | Gmail/Google, Apps Script bridge, ClawLink, Composio, AgentMail | Get started (one section each), Connections | OAuth, pasted key, bridge URL, pairing |
| provider | OpenAI, Anthropic, ChatGPT subscription, Gemini | Wha Gwan > AI model | several labelled keys per provider, or sign-in |
| tool | MCP server, npm package in sandbox | Settings > Tools, MCP | URL or package, plus optional key |
| skill | Assimilis guides, Google Bridge skill | Agent only | files under `link/skills` |
| section | Inbox, Customers, Bots, Payments, Schedules, HES, Memory | Wha Gwan or dashboard navigation | owned by one module |
| channel | WhatsApp, email, Web Push | outbound only, via Wha Gwan | registered per workspace |

## Status
| # | Item | State |
|---|------|-------|
| 1 | Single send path: HES alerts through `wahgwan.notify` / `send_email` | done; Gmail step off on live (accounts unit blocks `connect`), needs the link-service sender |
| 2 | Several labelled keys per provider, one in use (`credential_keys`) | done |
| 3 | Hermes setup (provider, model, backups, keys) lives in Wha Gwan > AI model; dashboard links there | done |
| 4 | Prime Stage 7: workspace memory in every agent turn, `/v1/assimilis/memory` and `/trace`, Memory page | done |
| 5 | Settings: no popups. Dashboard Settings is a page; the main Assimilis Settings opens directly with a profile card | done |
| 6 | Every connection gets a WhatsApp-quality section: its own setup panel outside and its own inbox inside. Live ones work; others show the same UI marked Coming soon | next |
| 7 | ClawLink: correct naming (not "10 apps"), pairing flow, show an existing connection | naming done; pairing next |
| 8 | MCP: add several servers from one page, each with its own keys; clear admin policy | next |
| 9 | Navigation: full-width page tabs instead of a cramped rail and More menu | next |
| 10 | Design library: full-page tabs, filter by design group, add to a group, upload any file or document, link into the Obsidian memory vault | next |
| 11 | Custom OpenAI-compatible providers by URL | needs runner (AssimilisParallel) support for a base URL |
| 12 | Digest new open-source tools through the pipeline, each as a manifest plus a skill | ongoing |

## Manifest (one per module)
```
id, kind, group, name, note, status (live | ready | admin | planned)
auth: { type: key | oauth | bridge | link | none, keys: [...] }
surfaces: [ get-started | connections | settings:<page> | agent ]
capabilities: [ send_email, read_calendar, post_message, ... ]
```
The integrations map already has most of this shape (`controlplane/assimilis_tools.py`).

## Memory (Prime Stage 7)
- Per workspace under the account state directory (`memory/<tenant>/`), atomic owner-only files.
- Each turn: retrieve trusted facts that share words with the message, compact them, add them to
  the system prompt. Unconfirmed facts never reach the model.
- The agent proposes facts in a ```remember block; they wait as candidates until the person keeps them.
- Every step is traced (retrieval, compacting, merging, verification, assimilating, forgetting) and
  shown on the Memory page. Secrets are refused.
- Next: link memory to the Obsidian vault on `main` (`assimilis-memory/`) so files added in the
  design library become notes the memory can cite.
