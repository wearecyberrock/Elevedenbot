# Eden's brain: Hermes Agent, vendored

This folder is a copy of **Hermes Agent** by **Nous Research** (MIT, see `LICENSE`, which must stay with any copy).
In ElevEden it is the engine of Eden's brain; Eden's own persona, rules and integrations live outside this folder
(`gemini-whatsapp-bot-clean/hermes/SOUL.md`, `gemini-whatsapp-bot-clean/AGENTS.md`, Angel).

| | |
|---|---|
| **Original project** | https://github.com/NousResearch/hermes-agent |
| **Licence** | MIT, Copyright (c) 2025 Nous Research |
| **Copied from** | release tag `v0.22.2` (commit `d923a5eb487a17c0a68801bba9ef0f56c81040a8`), official release archive |
| **Copied on** | 2026-10-16 |

## What differs from upstream
- Left out: `website/` (documentation site), `.github/` (upstream CI) and `apps/desktop/` (desktop app; Eden's brain
  runs on the server).
- Nothing in the engine was changed. Eden customises it only through Hermes's own extension points (persona,
  skills, plugins, configuration), so new releases can be taken without conflicts.

## How Eden uses it
- Eden's brain answers in Eden with the butler persona, reads the code, logs and Angel board, and plans work.
- Changes to Eden's code arrive in Angel as proposals (diff + test results); the owner approves and presses
  Evolve; the server's auto-deploy pulls the result. The brain's own tools stay limited to reading.
- Running it on the server is set up separately; nothing here starts by itself.

## Updating ("update Eden's brain")
Download the new release archive from https://github.com/NousResearch/hermes-agent/releases, replace this folder's
contents with the same exclusions, update the tag and commit above, run its tests, and commit.
