# Chappa: Assimilis cyber, with Vigil inside

Written 2026-11-03 at Shakir's request: one plan for Chappa and Vigil ("both are cyber"). Status: **questions answered 2026-11-03; Chappa mode entrance live; build not
started.** Revised the same day: **Vigil SOC's functions are assimilated into Assimilis as Chappa tools**
(Shakir: "take the SOC function from Vigil, import into Assimilis and put it under Chappa tools"). Vigil becomes Chappa's always-on guard; the rest of Chappa (investigations, map, tools) follows.
Comes after Quantgent (`2026-11-quantgent-deriv.md`) in Shakir's order; the two do not block each other.

## Facts checked 2026-11-03
**Vigil today is two different things:**
1. **Vigil check (running):** `controlplane/assimilis-vigil-check` with `assimilis-vigil@{morning,midday,night}`
   timers. A read-only server audit (firewall, open ports, SSH logins, secret hygiene, memory) sent to Shakir's
   WhatsApp: the morning run always reports, midday and night only when something changed. It runs Chappa's
   `defense_guard.py` **from inside the old Eden app folder** (`/opt/Elevedenbot/.../modules/chappa-bot/scripts/`),
   which is outside the deployed tree: a fragile dependency.
2. **Vigil SOC (never installed):** an open-source agentic security-operations centre (Apache-2.0, forked to
   `wearecyberrock/vigil`), meant to run as a Docker stack (API, agents, console, PostgreSQL, Redis, LLM gateway).
   The submodule is empty and no containers exist. It wants about 8 GB of RAM; the server has 7.8 GB total with
   about 2.2 GB free. **It does not fit here.**

**Chappa** (`ElevEden Platform/gemini-whatsapp-bot-clean/modules/chappa-bot`, `modules/redeye`,
`ElevEden Platform/gods-eye-view`): defensive security and authorized investigations.
- `defense_guard.py`: the server audit Vigil uses.
- **Nose:** OSINT on a username, email, phone number or photo (E.164 and carrier hints, EXIF GPS, public search
  links, batches of up to 20 targets under one case).
- **Red Eye / God's Eye:** a 3D map (Cesium) that plots findings, with public layers such as traffic and CCTV.
- A command runner and terminal bridge (`runner.js`, `pty_bridge.py`), tools and a desktop helper.
- Tests: runtime, manager boundaries, Nose contract and jobs, Red Eye, God's Eye fusion all pass.
- **Not running:** like Quantgent, it lives in the old Eden app (`eleveden.service`, off since 2026-10-26). Only
  `defense_guard.py` still runs, through the Vigil timers.
- Docs: `docs/CHAPPA_*.md`, `OSINT_PLAN.md`, `NOSE_GODS_EYE_STATUS.md`, `REDEYE_INTEGRATION_AUDIT.md`, `VIGIL.md`.

**A mistake to fix:** the live map (`webui/api/live_map.py`) lists the three Vigil timers under HES as "check-ins".
They are security checks and belong under a Security (Chappa) area.

## Shape
**Chappa** is Assimilis's cyber area. Its **tools** include the SOC functions taken from Vigil SOC: the code
itself is assimilated, not re-imagined. What is dropped is only Vigil's heavy runtime around those functions
(Docker, PostgreSQL, Redis, its own LLM gateway, login and HTTP API); Assimilis supplies its own instead. The
existing Vigil check becomes the first source of findings. Everything stays read-only by default and proposes
changes that a person approves. New Assimilis parts go into Assimilis Engine (multiplatform plan rule), and it
must fit a desktop with no server.

### Vigil SOC source (checked 2026-11-03)
- Fork `wearecyberrock/vigil`, pinned at `d09e363` for this plan. Apache-2.0 (no NOTICE file). About 80,000 lines
  of Python in `core/` plus a TypeScript agent layer (`services/agent`, about 280 files).
- Capability domains in `core/` (Python lines): `integrations` 14.9k, `storage` 9.9k, `llm` 8.3k, `cases` 6.4k,
  `workflows` (playbooks) 5.2k, `memory` 4.6k, `agents` 3.7k, `ingestion` 2.5k, `findings` 2.1k, `detections`
  2.1k, `reporting` 1.9k, `response` (approval-gated actions) 1.5k, `threat_intel` (MITRE ATT&CK, STIX/TAXII)
  1.0k, `skills` 0.9k; plus `data/taxonomy`. Agent playbooks: `services/agent/eval/*.playbook.yaml`.

| Vigil part | In Assimilis |
|---|---|
| `findings`, `cases`, `detections`, `ingestion`, `response`, `threat_intel`, `reporting`, `workflows` (playbooks), `agents`, `skills`, `data/taxonomy` | **Assimilated** into Chappa tools, adapted to Assimilis |
| `storage` (PostgreSQL, Redis) | Replaced by SQLite files, as Assimilis already uses |
| `llm` (its own gateway) | Replaced by Assimilis Engine models (ChatGPT now, Ollama as the aim) |
| `memory` | Replaced by Assimilis memory |
| `auth`, `api`, `platform`, Docker/Helm `infra` | Replaced by the owner gate and Assimilis services; not carried over |
| `integrations` (SIEM/EDR connectors) | Only the ones Shakir's systems need, when they are needed |
| `federation`, `backup`, telemetry | Left out unless a later need appears |

Licence duties (Apache-2.0): keep Vigil's `LICENSE` with the copied code, mark each copied file as changed and
from where, and credit Vigil (Vigil-SOC/vigil) in the Chappa README. Assimilis's own ownership terms
(multiplatform plan) cover the rest of the code.

## Chappa's three sides (Shakir, 2026-11-03)
Chappa mode (Tools > Chappa, live on main beabddf1) opens with an animated CHAPPA MODE title and three sides:
- **OSINT: God's Red Eye** = Nose (lookups) + the God's Eye 3D map. Phases 3 to 5.
- **Blue (defence): Sekki** = the Vigil SOC agent from the repo, assimilated with its SOC abilities (findings,
  cases, MITRE, triage, playbooks, approved response). Assimilis becomes a SOC agent through it. Not the old
  defense_guard check, which stays as Sekki's first signal source. Phases 0 to 2.
- **Red (attack): Malgent** = new, not made yet, shown locked. Shakir is studying red teaming himself; any
  offensive feature comes later, only for his own lab or systems whose owner has given written permission.

## Phases
### Phase 0: Fix Vigil's footing (Size: S). Highest value, smallest risk
- Move `defense_guard.py` (and what it imports) into the Assimilis repo (e.g. `organelle/chappa/`) so the Vigil
  check no longer reads the old Eden folder; point `assimilis-vigil-check` at it; commit the vigil service and
  timer files that were installed by hand (the timers are already on main; check the service matches).
- Fix the live map: a **Security (Chappa)** area holding the Vigil guard and its three timers.
- Verified when: a morning Vigil run from the new path sends the same report; the live map shows Vigil under
  Security; the old Eden folder can be absent without breaking Vigil.
- Blocked by: none.

### Phase 1: Vigil guard page and history (Size: M)
- An owner-only page in Assimilis: the latest audit in plain words, the trend over days, and each finding with
  what it means and the suggested fix. WhatsApp reports stay as they are.
- Verified when: a planted test finding (e.g. an extra open port on a test listener) shows on the page and in the
  next WhatsApp report, then clears when removed.
- Blocked by: 0.

### Phase 2: Assimilate Vigil SOC into Chappa tools (Size: XL, split into these steps at pickup)
Each step copies the Vigil domain with its tests, swaps its infrastructure for Assimilis's, and keeps the tests
green. Order by value:
- **2a Findings and Cases** (`core/findings`, `core/cases`): every Vigil-check result and log alert becomes a
  Finding, grouped into Cases with evidence and a lifecycle; storage on SQLite.
- **2b Threat intel** (`core/threat_intel`, `data/taxonomy`): MITRE ATT&CK lookup attached to Findings; STIX/TAXII
  feeds optional.
- **2c Detections and ingestion** (`core/detections`, `core/ingestion`): rules that turn Assimilis's own signals
  into Findings: the defense_guard audit, SSH and nginx logs, failed-login bursts, unknown Syncthing devices, TLS
  expiry, vulnerable dependencies (`npm audit`, `pip-audit`).
- **2d Agents and playbooks** (`core/agents`, `core/workflows`, `core/skills`, the `*.playbook.yaml` files):
  triage, investigate and hunt, run by Assimilis Engine as Chappa skills (the TypeScript agent harness is
  not carried over; its playbooks and prompts are).
- **2e Response with approval** (`core/response`): proposed fixes wait for Shakir's approval (WhatsApp self chat
  or the Chappa page); dry-run by default, as Vigil's own safe settings say.
- **2f Reporting** (`core/reporting`): case reports and the WhatsApp summaries.
- Verified when, per step: the copied Vigil tests pass on the Assimilis storage and models; a planted problem
  (e.g. a test listener on an unexpected port) becomes a Finding, gets its MITRE technique, is triaged by the
  agent, produces a proposed fix that waits for approval, and appears in the report. Memory use stays within
  what the server has free (no Docker, PostgreSQL or Redis).
- Blocked by: 1.

### Phase 3: Chappa's home in Assimilis (Size: M)
- Move Chappa (Nose, Red Eye/God's Eye, runner, tools) out of the old Eden app into Assimilis behind the owner
  gate, as its own service; keep its tests green.
- The command runner keeps its manager boundaries and asks before running anything that changes a system.
- Verified when: the Chappa tests pass from the new home and the pages open for the owner only.
- Blocked by: 0.

### Phase 4: Nose investigations with authorization (Size: M)
- Every case records **why it is allowed**: yourself, your own business or systems, or a client with written
  permission (stored with the case). No case, no lookup. Every lookup is logged.
- Public sources only; no claims of live location or subscriber identity (Nose already says so).
- Verified when: a lookup without a recorded authorization is refused; an authorized case runs, is logged and
  exports a report.
- Blocked by: 3.

### Phase 5: God's Eye map in Assimilis (Size: M)
- The 3D map as a Chappa view of findings (from Nose cases and Vigil), with only public data layers.
- Verified when: a case's located findings appear on the map; the map loads on desktop and phone width.
- Blocked by: 3, 4.

### Phase 6: Security checks for clients (Size: M), the paid offer
- Chappa's SOC tools (Phase 2) offered to Wha Gwan clients for their sites and lines, **only with the site
  owner's written permission on file**; a monthly plain-English report and WhatsApp alerts.
- Verified when: one client's permission is on file, their checks run on schedule and the report reaches them.
- Blocked by: 2, and Shakir's pricing and legal answers.

### Phase 7: Desktop (with the multiplatform plan)
- Vigil and Chappa run on Assimilis desktop with no server: the guard checks the computer itself (firewall,
  open ports, updates, startup items), Nose and the map work locally, and local AI (Ollama) can write the reports.
- Blocked by: multiplatform Phase 3.

## Decision log
| Decision | Chosen | Why |
|---|---|---|
| Vigil and Chappa | One plan; Vigil is Chappa's guard | Shakir: both are cyber; Vigil already runs Chappa's audit |
| Vigil SOC | **Assimilate its SOC functions (the code) into Chappa tools**; drop only its runtime (Docker, PostgreSQL, Redis, LLM gateway, login/API) | Shakir's decision 2026-11-03; the runtime needs about 8 GB RAM (2.2 GB free) and would not fit a desktop with no server |
| Order | Fix Vigil's footing first, then the guard, then the rest of Chappa | Vigil runs today on a fragile path; smallest change with real protection value |
| Changes to systems | Proposed, then a person approves; read-only by default | Security tools that change things on their own are a risk of their own |
| People lookups (Nose) | Only with a recorded authorization per case; public sources only | Privacy law (Jamaica Data Protection Act 2020) and safety; avoids stalking misuse |

## Answers (Shakir, 2026-11-03)
1. **First goal:** both together: protect his own server and build the client offer at the same time.
   Order inside that: Phase 0, then 2a (findings and cases, used by both), then client checks in parallel
   with the rest of Phase 2.
2. **Watch list:** this server first, then his other domains and sites, the WhatsApp lines (e.g. BURMONTE:
   connection drops, odd sends) and his own laptop and phone (desktop, Phase 7).
3. **Reports:** only when urgent. The routine morning, midday and night WhatsApp reports stop once Sekki
   takes over; urgent findings alert right away. The Chappa page keeps the full history.
4. **Nose use:** all four: his own exposure, scam-number checks, client due diligence, and paid
   investigations for clients (each with written permission on file).
5. **Client permission and price:** a short written permission form (no form, no checks); price decided later.
6. **Connectors:** none for now; later cloud alerts (hosting provider), antivirus/EDR, and threat-intel feeds
   (STIX/TAXII). Only those Vigil connectors are carried over.
7. **Open firewall finding** (UFW off; ports 631, 21027, 22000, 35309, 49336 open, 2026-11-03 17:00 check):
   left for Sekki as its first real case. Nothing changed now.

## Questions asked at pickup (answered above)
1. **First goal:** protect your own server and sites first (recommended), or start with the paid client offer?
2. **Your sites and assets** Vigil should watch beyond elevedenbot.tech (domains, other servers, the BURMONTE line)?
3. **Vigil reports:** keep morning, midday and night, or change the times or channel?
4. **Nose use:** which investigations do you actually need (your own accounts' exposure, client due diligence,
   scam-number checks)? This sets which sources are worth keeping.
5. **Client offer:** price, and whether you want a short written permission form for clients (recommended).
6. **Vigil integrations:** which outside security tools (if any) should Chappa connect to later (for example a
   firewall, an antivirus or a cloud provider's alerts)? Only those connectors are carried over.

## Always / Never
- Always: read-only by default; findings in plain words with the fix; approvals before any change; every action
  and lookup logged; tests per phase; deploys through `controlplane/deploy_live.sh` from main.
- Never: scan or test anything Shakir or a client has not given permission for; run offensive tools against
  third parties; look up private people without a recorded authorization; claim live location or identity data
  the sources do not give; change a system without approval.

## Progress
| Phase | Status |
|---|---|
| 0 Vigil footing + live map fix | **done 2026-11-03** (main 21b7941d): renamed to Assimilis Sekki (`assimilis-sekki-check`, `assimilis-sekki@`/timers, `/var/lib/assimilis-sekki`); guard in `organelle/chappa/sekki`; ran with the Eden folder hidden; live map Security (Chappa) area. Backup `/var/backups/assimilis-vigil-to-sekki-2026-11-03-2237` |
| 1 Vigil guard page | **done 2026-11-03**: Chappa mode Blue page shows Sekki's cases live (main ec3ba6dc) |
| 2 Vigil SOC into Chappa tools (2a-2f) | **in progress.** Vigil SOC imported in full, unchanged (241491e9, organelle/chappa/sekki/engine; 4,188/4,881 of its unit tests pass with no DB). Live (ec3ba6dc): 2a findings + cases on Vigil's models over SQLite; 2b MITRE via Vigil's lookup + Sekki techniques; 2d triage = Vigil investigate playbook via Assimilis Engine (hermes -z, owner's ChatGPT model; tools switch Limited/Full); 2e approved fixes (code-built ufw only, allow-listed); 2f urgent-only WhatsApp + Notes (Security/Sekki). Assimilis memory recall in triage; "expected" teaches memory and the Baseline note. **Left:** 2c continuous ingestion (logs, nginx, logins, TLS, dependency audits), Vigil's detections engine, more of Vigil's agents/workflows, OpenRouter budget (org cap $30 hit) if API models are wanted. |
| 3 Chappa home | not started |
| 4 Nose with authorization | not started |
| 5 God's Eye map | not started |
| 6 Client checks | not started |
| 7 Desktop | not started |
