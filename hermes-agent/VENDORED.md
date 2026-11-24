# Eden's brain: Hermes Agent, vendored

This folder is a copy of **Hermes Agent** by **Nous Research** (MIT, see `LICENSE`, which must stay with any copy).
In ElevEden it is the engine of Eden's brain; Eden's own persona, rules and integrations live outside this folder
(`gemini-whatsapp-bot-clean/hermes/SOUL.md`, `gemini-whatsapp-bot-clean/AGENTS.md`, Angel).

| | |
|---|---|
| **Original project** | https://github.com/NousResearch/hermes-agent |
| **Licence** | MIT, Copyright (c) 2025 Nous Research |
| **Copied from** | release tag `v0.23.3` (commit `caafe5389ae585ef77387a962aee05b1bcf17029`), official release archive |
| **Copied on** | 2026-11-23 |

## What differs from upstream
- Left out: `website/` (documentation site), `.github/` (upstream CI), `apps/desktop/`, `contributors/`, `evals/`, `tests/`, and `tests-js/`.
- Assimilis additions kept across upgrades: `tools/assimilis_world_tool.py`, `skills/creative/assimilis-holo-lab/SKILL.md`, `ui-tui` Assimilis workspace chrome (`catalogStore.ts`, `usageSummary.ts`, `unnameFx.json`, `appLayout.tsx`, `useMainApp.ts`), OpenRouter API-key setup (`hermes_cli/auth.py`, `inventory.py`, `tui_gateway/methods_complete.py`), TUI completer tweak (`hermes_cli/cli_tui_mixin.py`), and subscription-included usage reporting (`tui_gateway/server.py`, `apps/shared/src/gateway-types.ts`).

## How Eden uses it
- Eden's brain answers in Eden with the butler persona, reads the code, logs and Angel board, and plans work.
- Changes to Eden's code arrive in Angel as proposals (diff + test results); the owner approves and presses
  Evolve; the server's auto-deploy pulls the result. The brain's own tools stay limited to reading.
- Running it on the server is set up separately; nothing here starts by itself.

## Updating ("update Eden's brain")
Download the new release archive from https://github.com/NousResearch/hermes-agent/releases, replace this folder's
contents with the same exclusions, update the tag and commit above, run its tests, and commit.
