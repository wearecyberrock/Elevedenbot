# REA: vendored copy

This folder is a copy of **REA (Reverse Engineer Anything)**, an MCP server for reverse engineering across binaries,
applications and runtime behaviour.

| | |
|---|---|
| **Authors** | morluto and the REA contributors |
| **Original project** | https://github.com/morluto/rea · https://rea.tools · npm package `rea-agents` |
| **Licence** | MIT (see `LICENSE`; `THIRD_PARTY_NOTICES.md`, `DISCLAIMER.md` and `licenses/` must stay with any copy) |
| **Copied from** | release tag `rea-agents-6.5.0` (commit `3b79af28e80785afce9f5998d8f03289402a1847`), the official release archive |
| **Copied on** | 2026-10-16 |
| **Runtime** | Node.js ^22.19.0, ^24.11.0 or >=26 (from `package.json` engines) |

All credit for REA belongs to its authors. It is not an ElevEden product.

## What differs from upstream
- Left out to keep the repository small: `.github/` (upstream CI) and `website/` (source of rea.tools).
- REA's own submodules (listed in its `.gitmodules`) are not included; the release archive ships them empty.
- Nothing in the source was changed. Nothing in it has been installed or run in ElevEden yet.

## Status in ElevEden
REA is stored here so it travels with the repository. It is not wired into Eden: no Eden route, Angel task or Chappa
tool calls it, and no REA output is simulated anywhere. Using it as a development tool follows the official setup
(`npx rea-agents setup`, see `README.md`); an Eden runtime adapter is a separate, not-yet-built step
(see `ElevEden Platform/gemini-whatsapp-bot-clean/docs/EVOLUTION_LOOP.md`).

## Updating
Download the new release archive from https://github.com/morluto/rea/releases, replace this folder's contents
(keeping the same exclusions), update the tag and commit above, and review `CHANGELOG.md`.
