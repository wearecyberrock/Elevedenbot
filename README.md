# Assimilis

**Current Version:** `v0.7.0-alpha` | **Stage:** `0.7 Alpha (Feature Complete)`

Assimilis is a private AI agent platform owned by Shakir Russell and Adriel. It grows
by **assimilating**: useful software and ideas are taken in, checked, adapted and
fused into it one part at a time, and the owner approves each step. It runs on
Hermes Agent (Nous Research) as its engine and is live at
`https://elevedenbot.tech/assimilis/`.

## Project Status

- **Stage**: 0.7 Alpha (Feature Complete). All 18 claimed capabilities verified operational end-to-end with >700 automated unit and integration tests passing.
- **Working Features**: Agent OS runtime, parallel processing, multi-user isolation, persistent memory vault, high-contrast GUI with telemetry HUD, general assistant chat with pure OAuth, Gmail money import/export, note app synchronization, Wah Gwan WhatsApp communications, code editing tools, open-source digestion pipeline, reverse engineering analysis, cybersecurity OSINT, Sekki SOC agent, sandboxed hacking tools, Quantgent automated trading workstation, self-improvement review loops, and HES (Human Efficiency System).
- **Known Issues & Pre-Beta Roadmap**:
  - Standalone desktop distribution packaging (Tauri / Electron wrapper) is in progress.
  - Transition of owner WebUI process from root to unprivileged system user.
  - Carmic automotive subsystem is currently experimental without automated unit test coverage.
- **Full Audit Report & History**: See [`CHANGELOG.md`](CHANGELOG.md) and [`NOTICE.md`](NOTICE.md).

**Start here:** 
- **Running locally on your PC (Windows, Mac, Linux):** See [`LOCAL_QUICKSTART.md`](LOCAL_QUICKSTART.md) (`./start-pc.sh` or `.\start-pc.ps1`).
- **Architecture map:** this map, then [`ASSIMILATION_QUEUE.md`](ASSIMILATION_QUEUE.md) (what is being worked on), then [`CLAUDE_HANDOFF.md`](CLAUDE_HANDOFF.md) (the handoff for AI agents finishing the code: where to start and what to preserve).

## How assimilation flows

```
assimilis-vault/        ideas and pinned outside software wait here
      │  owner picks one
      ▼
ASSIMILATION_QUEUE.md   ordered list, one item active at a time
      │
      ▼
digestion/              1 triage → 2 deconstruct → 3 adapter →
                        4 quarantine → 5 shadow run → 6 fusion (owner approves)
      │
      ▼
organelle/ controlplane/ webui/   fused: now part of Assimilis
```

## Map of this repository

### 1. Assimilis: code we wrote

| Folder | What it does |
|---|---|
| `controlplane/` | The account service behind every Assimilis page: logins, invitations, roles, the `/assimilis-api` routes, the Wha Gwan WhatsApp link engine, the HES API, the owner-agent bridge and the deploy script (`deploy_live.sh`). See its README. |
| `organelle/` | Parts that were assimilated and now live inside Assimilis, each behind a fixed interface: `channels/wahgwan/` (Wha Gwan communications) and `hes/` (HES, the Human Efficiency System). See its README. |
| `webui/static/assimilis*`, `webui/deployment/` | The Assimilis layer on top of Hermes WebUI: branding, the Tools menu, and the pages for login, account, dashboard, Wha Gwan and HES, plus the nginx config. |
| `runtime/` | Safety work for running each workspace's own agent: containment probes, the network egress broker and a dependency licence inventory. Start with `RUNTIME-PACKAGING.md`. |
| `integration/terminal/` | The Assimilis terminal (the `assimilis` command): launcher and theme. |
| `digestion/` | The assimilation pipeline (`PIPELINE.md`) and the triage reports for each part. |
| `ElevEden Platform/anansi/` | ANANSI and the Consumer: layered skill memory, plus the intake that brings outside skills and tools in safely. |
| `ElevEden Platform/gemini-whatsapp-bot-clean/` | ElevEden, the original platform (Eden, Wha Gwan Bot, Angel, Vigil). It still runs on port 3000 and is being assimilated part by part. |

### 2. Open source we absorbed (their licences stay with them)

| Folder | Project | Licence |
|---|---|---|
| `webui/` (everything except the Assimilis layer above) | Hermes WebUI | MIT |
| `ElevEden Platform/eden-agent/` | Hermes Agent by Nous Research, the engine | MIT |
| `rea/` | REA, Reverse Engineer Anything, used by the assimilation engine | MIT |
| `ElevEden Platform/gods-eye-view/` | God's Eye View by Bilawal Sidhu | MIT |

The full list, including smaller bundled libraries, is in [`NOTICE.md`](NOTICE.md).

### 3. Waiting to be assimilated

| Path | What it is |
|---|---|
| `assimilis-vault/` | Ideas and pinned outside software, before they enter the queue. |
| `ASSIMILATION_QUEUE.md` | The ordered queue, with the status and evidence for each part. |

### 4. Memory and inputs

| Folder | What it is |
|---|---|
| `assimilis-memory/` | Assimilis Memory: an Obsidian vault with a note for every part of the system (graph view, levels GUI → skills, red when failing) and the owner's class notes. Plan to make it live: `assimilis-memory/PLAN.md`. |
| `assimilis-images/` | Pictures and documents Assimilis reads, for example the university timetable used by HES. |

### 5. Shakir's other projects

| Folder | What it is |
|---|---|
| `EDEN NODE PROJECT/node_budding/` | Node Budding: an experimental self-growing neural network, compared against a standard one. |
| `Yden Restore/` | Betta File Explorer: a Windows file explorer and cloud vault. |

### 6. Records

| Path | What it is |
|---|---|
| `docs/` | Design notes, and in `history/` and `business/` the earlier milestone, handoff and business papers. See its README. |
| `LICENSE`, `NOTICE.md` | The licence (PolyForm Noncommercial: commercial use needs permission) and the third-party parts that keep their own licences. |

## Where it runs

Production is the VPS at `elevedenbot.tech`, under `/opt/assimilis`:

| Service | Port (localhost) | From |
|---|---|---|
| `assimilis-webui` | 8790 | `webui/` |
| `assimilis-webui-gate` (owner gate) | 8792 | `webui/deployment/owner-gate.mjs` |
| `assimilis-accounts` | 8793 | `controlplane/deployment_app.py` |
| `eleveden` (legacy) | 3000 | `ElevEden Platform/gemini-whatsapp-bot-clean/` |

Deploys go through `controlplane/deploy_live.sh`, which tests the target commit first.

## Licence

[PolyForm Noncommercial License 1.0.0](LICENSE), a standard licence listed by
SPDX (`PolyForm-Noncommercial-1.0.0`). It is not open source: personal, study and
non-profit use is allowed, and any commercial use needs written permission from
Shakir Russell and Adriel. Third-party parts keep their own licences
([`NOTICE.md`](NOTICE.md)).
