# Chappa: Assimilis cyber, with Vigil inside

Written 2026-11-03 at Shakir's request: one plan for Chappa and Vigil ("both are cyber"). Status: **plan, not
started.** Vigil becomes Chappa's always-on guard; the rest of Chappa (investigations, map, tools) follows.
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
**Chappa** is Assimilis's cyber area. **Vigil** is its guard: always on, read-only by default, reporting on
WhatsApp, and proposing fixes that a person approves. Built lean inside Assimilis (and, by the multiplatform
plan's rule, new parts go into Assimilis Engine) instead of the heavy Vigil SOC stack, so it also fits a
desktop with no server. Ideas worth taking from the Vigil SOC fork (Markdown playbooks, MITRE ATT&CK mapping,
"propose, then a human approves") are reused; its code is Apache-2.0, so copying parts is allowed with its notice.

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

### Phase 2: Vigil watches more of your own things (Size: M)
- Add read-only checks for Shakir's own assets: TLS certificate expiry, security headers and open ports of his
  sites (elevedenbot.tech and the ones he names), known-vulnerable dependencies in the repo (`npm audit`,
  `pip-audit`), failed-login bursts in the logs, backups present and recent, and Syncthing/notes devices unknown to him.
- Fixes are proposed with the exact change and only applied after Shakir approves (Vigil SOC's
  "propose, approve" rule); nothing is changed automatically.
- Verified when: each check has a test with a planted problem and a clean case.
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
- Vigil's own-asset checks (Phase 2) offered to Wha Gwan clients for their sites and lines, **only with the site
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
| Vigil SOC Docker stack | Not installed; build a lean Vigil inside Assimilis and reuse the fork's ideas | Needs about 8 GB RAM, the server has 2.2 GB free; desktop-first and no-server direction |
| Order | Fix Vigil's footing first, then the guard, then the rest of Chappa | Vigil runs today on a fragile path; smallest change with real protection value |
| Changes to systems | Proposed, then a person approves; read-only by default | Security tools that change things on their own are a risk of their own |
| People lookups (Nose) | Only with a recorded authorization per case; public sources only | Privacy law (Jamaica Data Protection Act 2020) and safety; avoids stalking misuse |

## Questions to answer at pickup (one batch)
1. **First goal:** protect your own server and sites first (recommended), or start with the paid client offer?
2. **Your sites and assets** Vigil should watch beyond elevedenbot.tech (domains, other servers, the BURMONTE line)?
3. **Vigil reports:** keep morning, midday and night, or change the times or channel?
4. **Nose use:** which investigations do you actually need (your own accounts' exposure, client due diligence,
   scam-number checks)? This sets which sources are worth keeping.
5. **Client offer:** price, and whether you want a short written permission form for clients (recommended).
6. **Vigil SOC later:** drop the Docker stack for good, or keep it as an option for a bigger server?

## Always / Never
- Always: read-only by default; findings in plain words with the fix; approvals before any change; every action
  and lookup logged; tests per phase; deploys through `controlplane/deploy_live.sh` from main.
- Never: scan or test anything Shakir or a client has not given permission for; run offensive tools against
  third parties; look up private people without a recorded authorization; claim live location or identity data
  the sources do not give; change a system without approval.

## Progress
| Phase | Status |
|---|---|
| 0 Vigil footing + live map fix | not started |
| 1 Vigil guard page | not started |
| 2 More checks | not started |
| 3 Chappa home | not started |
| 4 Nose with authorization | not started |
| 5 God's Eye map | not started |
| 6 Client checks | not started |
| 7 Desktop | not started |
