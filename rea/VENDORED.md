# REA: vendored copy

This folder is a copy of **REA (Reverse Engineer Anything)**, an MCP server for reverse engineering across binaries,
applications and runtime behaviour.

|                      |                                                                                                                  |
| -------------------- | ---------------------------------------------------------------------------------------------------------------- |
| **Authors**          | morluto and the REA contributors                                                                                 |
| **Original project** | https://github.com/morluto/rea · https://rea.tools · npm package `rea-agents`                                    |
| **Licence**          | MIT (see `LICENSE`; `THIRD_PARTY_NOTICES.md`, `DISCLAIMER.md` and `licenses/` must stay with any copy)           |
| **Copied from**      | release tag `rea-agents-6.5.0` (commit `3b79af28e80785afce9f5998d8f03289402a1847`), the official release archive |
| **Copied on**        | 2026-10-16                                                                                                       |
| **Runtime**          | Node.js ^22.19.0, ^24.11.0 or >=26 (from `package.json` engines)                                                 |

All credit for REA belongs to its authors. It is not an ElevEden product.

## What differs from upstream

- Left out to keep the repository small: `.github/` (upstream CI) and `website/` (source of rea.tools).
- REA's own submodules (listed in its `.gitmodules`) are not included; the release archive ships them empty.
- Runtime source is unchanged. Restored executable mode on `scripts/rea.mjs` for direct POSIX MCP registration. The native Hermes verifier recognizes both verbose and compact tool listings.

## Status in ElevEden

REA integrates with Eden through Hermes's existing MCP and skill extension points.
`ElevEden Platform/gemini-whatsapp-bot-clean/scripts/setup_hermes.sh` uses the official
REA setup transaction to register this local build and install its full bundled skill.
See that app's `docs/RELIABILITY_AND_REA_SETUP.md` for build, Hermes MCP dependencies,
profile selection, backups, verification and deployment limits. No core Hermes tool
or bespoke REA runtime adapter was added. Real Hermes discovery of all 207 tools and
fixture JavaScript analysis were verified in an isolated profile with a local model fixture.

## Updating

Download the new release archive from https://github.com/morluto/rea/releases, replace this folder's contents
(keeping the same exclusions), update the tag and commit above, and review `CHANGELOG.md`.
