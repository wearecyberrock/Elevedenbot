# Licence & Source-Code Integration Correction (2026-11-17) — For Darnell's AI

> **Removed (owner, 2026-11-21):** the Integration Licence Rule this file describes was removed from `AGENTS.md`.
> Follow the ONE ASSIMILIS RULE there. The owner handles licences himself.

**Effective immediately** (supersedes prior defaults in `AGENTS.md` §7 and earlier swap PRs):

You have been defaulting to clean-room rewrites ("written fresh, none of its code copied") or external dependencies even when repositories are MIT-licensed, permissive, or unlicenced. **Stop doing that.**

## Primary Objective

Copy and integrate as much of the **original source code** as legally possible **directly into Assimilis**, rather than simply depending on external libraries/repositories or rewriting them from scratch.

**Licence compatibility is the deciding factor.** The **only** reason to avoid directly copying and integrating the original source code is if doing so would impose open-source obligations on Assimilis or otherwise conflict with its proprietary/commercial distribution model.

## Exact Priority Order

1. **MIT-licensed code:**
   - Use, modify, and integrate the **actual source code directly into Assimilis**.
   - Preserve the required copyright and licence notices (`NOTICE.md` + header/licence files).
   - Do **not** unnecessarily retain it as a separate external dependency, and do **not** write an inferior clean-room stub when the real MIT code can be imported.

2. **Other permissive licences (Apache-2.0, BSD, ISC, Unlicense) & unlicenced code:**
   - Whenever the licence permits commercial use, modification, and redistribution without requiring Assimilis to become open source, **prioritize importing and integrating the original source code directly into Assimilis** (preserving required notices).

3. **Copyleft or restrictive licences (AGPL, GPL, `enterprise/` commercial-restricted code):**
   - If incorporating the code directly would legally require Assimilis, its derivative works, or proprietary components to become open source (or violate commercial terms), do **not** integrate that code directly into Assimilis core.
   - Instead, use one of:
     - **Independent native plugin** with strict licence isolation (separate process/IPC/HTTP boundary, optional to base Assimilis, separate public repo/licence when copyleft requires);
     - **Clean-room reimplementation (RE)** based on independently developed code and publicly documented functionality;
     - **Reverse-Engineering Anything (`https://github.com/morluto/rea.git`, already vendored in `rea/`)** — use `rea/` as one of the top options for reverse-engineering and assimilating copyleft-blocked features safely.

## What Needs Correction in Current Swaps

- **MIT / unlicenced swaps built with "no code taken" must import the real source code directly:**
  - `wide-trace/open-higgsfield` (no licence file)
  - `duckduckdeploy/openseo` & `every-app/open-seo` (MIT)
  - `OpenWhispr/openwhispr` (MIT — import the full dictation/cleanup codebase directly, not just `voicetype.js`)
  - `calcom/cal.com` / `cal.diy` (MIT — import the MIT scheduling code directly; exclude any non-MIT folder)
  - `chatwoot/chatwoot` (MIT except `enterprise/` — import all MIT code directly; keep `enterprise/` out)
  - `CapSoftware/Cap` (AGPL-3.0 overall, **but `cap-camera*` and `scap-*` crates are MIT** — import the MIT crates directly and keep only the AGPL parts isolated/clean-room/REA)
- **AGPL / GPL repos (`Roamies`, `VoiceStudio`, `AppFlowy`, `OpenProject`):** keep strictly isolated (native plugin, clean-room RE, or REA) — never mix copyleft source into Assimilis core.
