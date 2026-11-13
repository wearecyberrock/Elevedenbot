# Assimilation: roamies

Source: https://github.com/wearecyberrock/Roamies  
Pinned: git:3d8d412bbeb50a621169eaee0fa7cd66214a594c  
Stage: **adapter planned (awaiting quarantine run)**  
Checked: 2026-11-13T20:03:32.141Z

## Triage
- 176 files, 24.5 MB; languages: JavaScript (76), Rust (19), Swift (6), Shell (3)
- Licence: MIT (from LICENSE): **ok**. Permissive: keep its LICENSE file with it and credit the authors.
- Security and prompt-injection scan: risk 100/100
  - high: Touches credential or browser-secret files (18x, e.g. showcase/tauri/sidecar/safety.mjs:16)
  - high: Sets itself up to start automatically (5x, e.g. showcase/tauri/sidecar/safety.mjs:195)
  - high: Contains what looks like a real anthropic-key (masked) (5x, e.g. showcase/tauri/sidecar/test/brain.test.mjs)
  - high: Downloads code and runs it straight away (4x, e.g. showcase/tauri/sidecar/safety.mjs:242)
  - high: Destructive command (4x, e.g. showcase/tauri/sidecar/test/safety.test.mjs:25)
  - high: Contains what looks like a real openai-key (masked) (2x, e.g. showcase/tauri/sidecar/test/brain.test.mjs)
  - high: Invisible or direction-flipping characters (can hide instructions) (1x, e.g. showcase/roamies/agent.js:73)
  - medium: Talks to a raw IP address (3x, e.g. showcase/tauri/sidecar/test/safety.test.mjs:97)
  - low: Builds and runs code at runtime (15x, e.g. showcase/tauri/sidecar/test/draw.test.mjs:406)
  - low: Runs shell commands (7x, e.g. showcase/tauri/sidecar/diagnostics.mjs:4)

## Deconstruct
- Fits: UI app (desktop), UI app (web)
- Entry: desktop-app

## Adapter plan
- Lands as: Component with its own CI builds (components/<name>), talking to Assimilis over the authenticated API

## Quarantine (next)
1. Copy into a sandbox user with no credentials and a loopback-only network (IPAddressDeny=any, IPAddressAllow=localhost).
2. Run its own test suite inside the sandbox and record pass/fail.
3. Write contract tests against the Assimilis socket it will use, plus error-boundary tests (foreign exceptions must not crash the caller).

## Shadow and fusion (owner steps)
- Owner step: duplicate real inputs to the candidate and compare with the current organelle.
- Owner step: approve promotion at a safe boundary; keep the old part as rollback; auto-rollback on regression.

## Blockers
None at triage. A passing scan is not proof the code is harmless.
