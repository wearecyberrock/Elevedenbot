# Assimilis OS: modular plan (proposal, not yet built)

Assimilis is a SaaS agent that digests open-source tools and fuses them into one system.
This plan makes every capability a module, and every module plugs into the same three places:
a section of the product, a channel for talking to people, and the agent's skills.

## Principles
- One registry. Every capability is declared once, as a manifest.
- Wha Gwan is the communication centre. Every outbound message (WhatsApp, email, push, alerts)
  leaves through Wha Gwan, so policy, quiet hours, logging and approvals live in one place.
- Settings are a hub, not a popup. Each section owns its own page; Settings lists them.
- The digestion pipeline (`digestion/PIPELINE.md`) decides what enters the registry:
  queued -> triage -> deconstruct -> adapter -> quarantine -> shadow -> fused (or retired).

## Module kinds
| kind | examples | where it shows | how it connects |
|------|----------|----------------|-----------------|
| connection | Gmail/Google, Apps Script bridge, ClawLink, Composio, AgentMail | Get started (one section each), Connections | OAuth, pasted key, bridge URL, pairing |
| provider | OpenAI, Anthropic, ChatGPT subscription, Gemini | Settings > AI model | key (many per provider, labelled) or sign-in |
| tool | MCP server, npm package in sandbox | Settings > Tools, MCP | URL or package, plus optional key |
| skill | Assimilis guides, Google Bridge skill | Agent only | files under `link/skills` |
| section | Inbox, Customers, Bots, Payments, Schedules, HES | Wha Gwan or dashboard navigation | owned by one module |
| channel | WhatsApp, email, Web Push | outbound only, via Wha Gwan | registered per workspace |

## Manifest (one per module)
```
id, kind, group, name, note, status (live | ready | admin | planned)
auth: { type: key | oauth | bridge | link | none, keys: [...] }
surfaces: [ get-started | connections | settings:<page> | agent ]
capabilities: [ send_email, read_calendar, post_message, ... ]
```
The integrations map already has most of this shape (`controlplane/assimilis_tools.py`).

## Phases
1. **Registry and single send path.** Move the catalogue to manifests. Every send (HES alerts,
   replies, schedules) calls `wahgwan.notify` / `send_email`. Audit senders outside Wha Gwan.
2. **Multiple credentials.** Allow several labelled keys per provider or tool (e.g. two OpenAI
   keys). Today the credentials table holds one slot per provider.
3. **Custom providers and tools.** Add an OpenAI-compatible provider by URL and key; add MCP
   servers from Settings > Tools, with the admin policy shown in the page, not as a dead end.
4. **Settings hub.** Each section has its own page under Settings; the rail stays short.
5. **Digest new open-source tools** through the pipeline, each landing as a manifest plus a skill.

## Decisions for the owner
- Is multiple-key-per-provider needed for every client, or only for the owner?
- Which surface should a client see first: Get started, or the dashboard?
- Should admins see MCP and custom providers by default (today they depend on saved settings)?
