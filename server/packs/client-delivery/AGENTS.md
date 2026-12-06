# Agentsar client delivery

How Agentsar takes a client from first call to running software and monthly support. Each client is one folder in `clients/`, copied from a template, and moves through six checked stages. What leaves: a signed SRS and proposal, the built system, a handover pack, and support.

Works in any agent that reads files (Claude Code, Codex, Gemini CLI, Hermes in Assimilis), with any model.

## Where things live

| Folder | What it holds |
|---|---|
| `clients/` | one folder per client (kept off git: client data stays on this machine) |
| `_shared/` | how Agentsar works: offer, house rules, interview guide, SRS standard, lifecycle and risk |
| `_templates/client/` | the stamp: every new client starts as a copy of this |
| `_tools/` | `new_client.py`, `trace.py` (SRS and test checks), `index.py`, `links.py` |
| `setup/` | one-time settings: rates, terms, contact details |

## Route by what just happened

| If | Go to | Then stop at |
|---|---|---|
| a new client called | run `python _tools/new_client.py <client-slug> "<Client name>"`, then `clients/<slug>/01_intake/` | the stage's check |
| a stage's check passed | the next numbered stage in that client's folder | that stage's check |
| asked for status | `python -I _tools/index.py clients`, then read `clients/_index.md` | report what exists |
| first time on this machine | [setup/questionnaire.md](setup/questionnaire.md) | answers in `setup/settings.md` |
| a client run taught us something | [_shared/CONTEXT.md](_shared/CONTEXT.md), "Improving the factory" | a proposed edit for Shakir |

## Inside Assimilis

This workspace also ships with Assimilis as a pack (`server/packs/client-delivery/` in the Assimilis repository).
There, Delegation Hub > Board > **New client** runs `new_client.py` and puts a card on the Board that works in the
client's folder, one stage per run. Change the workspace here first, then copy it into Assimilis.

## The one rule

Nothing moves to the next stage until the last one's check passes. The pipeline is in [CONTEXT.md](CONTEXT.md).
