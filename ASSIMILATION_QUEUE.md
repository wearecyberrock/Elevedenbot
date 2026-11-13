# Assimilis · Assimilation Queue

The ordered list of everything waiting to be rebuilt into Assimilis, one part at a time.
Each item goes through the digestion pipeline (see `digestion/PIPELINE.md`):

    queued → triage → deconstruct → adapter → quarantine → shadow → fused   (or: retired)

Rules
- Only ONE item is "active" at a time; others stay queued.
- Pin source + licence before touching code. Unknown licence = blocked.
- The old system (ElevEden at /opt/Elevedenbot, port 3000) keeps running until the
  replacement for that part is fused and verified. Rollback = point traffic back.
- Status here must match evidence (tests, screenshots, reports). No "done" without proof.

Owner decision 2026-10-23: client tenants (Burmonte/Jahtaria) are not in active use, so the
whole website/system may be redesigned. Their data stays archived, not deleted.

## Current owner direction

Wha Gwan is now the active unified communications product: integrate compatible
Hermes communication capabilities, the existing Wha Gwan WhatsApp tool and the
supplied LangBot repository behind one scoped interface, while keeping Wha Gwan's
WhatsApp-style design. See `digestion/WAHGWAN_UNIFIED_COMMUNICATIONS.md`.
Client bots and the owner's private Prime route remain separate. A phone used to
test client bots is not an owner-authority binding. New account/bot metadata and local queues are live as a disconnected preview at `/wahgwan`; live transport fusion remains staged. No live transport migration, customer send or Gmail authorization has occurred.

The canonical login/account/invitation rollout is live; its current evidence is
`controlplane/LOGIN_ROLLOUT.md`. Customer AI execution remains gated. Older status
notes below are historical baseline evidence, not current deployment assertions.

## Done / in place

| # | Part | Status | Evidence |
|---|------|--------|----------|
| 0 | Terminal (Assimilis TUI, `assimilis` / `assimilated`) | fused | red skin `assimilis`, SSH login boots into it, F2 menu; fixed top chrome (title → status → USD/JMD → system details / commands / skills dropdowns) outside the scrolling transcript; tests in /root/.local/state/hermes-terminal |
| 0b | Assimilation engine (REA 6.5.0 + Consumer intake) | staged (no auto-promotion); one front door built | /opt/assimilis-engine, `assimilis engine status`; `components/assimilis-engine` (`engine.mjs assimilate <anything>`, website copy tool, Assimilation Skill+), 6 tests in CI; first run: `digestion/reports/assimilation-roamies.md` |

## Queue (in order)

| # | Part | Today lives in | Status | Notes |
|---|------|----------------|--------|-------|
| 1 | **Assimilis WebUI shell** (chat, sessions, tools list, login, intro) | hermes-webui fork → `/opt/assimilis/webui`, service `assimilis-webui` on 127.0.0.1:8790; owner-gated public preview https://elevedenbot.tech/assimilis/ | owner foundation live; tenant execution gated | Base: hermes-webui (MIT, nesquena upstream @543252f). Red brand layer `static/assimilis.{css,js}`, tools list `static/assimilis-tools.json`, red login page. REA evidence ev_bd1136b1… (intake `assimilis-webui-static-v1`, coverage truncated → engine state blocked; reference only). Public owner gate and branded login deployed; native panels retained, GO/Alt+G navigation search and TL tool search implemented. Browser and access-policy suites pass. Remaining: owner sign-in/public inference acceptance, streaming/terminal lifecycle, full root cutover. Evidence: `webui/docs/ASSIMILIS_PREVIEW.md`. |
| 2 | **Wha Gwan Bot** (WhatsApp sales/communication engine: bots, handoffs, customers, phones, broadcast, playbooks, learning/evolution) | `gemini-whatsapp-bot-clean/modules/{whatsapp,business,handoff,broadcast,instances,gateway,simulation}` + `/burmonte`, `/studio` | ACTIVE — staged unified communications | Main communications product within Assimilis: compatible Hermes channels + Wha Gwan phone/business engine + LangBot reference/adapters. Preserve the WhatsApp-style UI and client playbooks; no live transport migration yet. Current contract: `digestion/WAHGWAN_UNIFIED_COMMUNICATIONS.md`. Prior inventory: `digestion/reports/wahgwan-inventory.md`, `digestion/reports/langbot-triage.md`. REA evidence ev_ea921ce5… (intake `wahgwan-modules-v1`: 23 JS files parsed, 306 findings, graph truncated → blocked for promotion; used as analysis input). |
| 3 | Access & login (users, roles, tenant isolation) | `modules/access`, `/login` | required before multi-user release | Canonical Developer/Creator (Shakir only) must be separate from Admin; staff/client membership and private skills/memory/history resolved server-side. All WebUIs use the Hermes backend agent loop, never direct provider calls. Strict session isolation and audited developer inspection required. Full contract: `webui/docs/ASSIMILIS_TENANCY_CONTRACT.md`. Owner WebUI must remain closed to customer accounts until tested. |
| 4 | **Assimilis Memory** — notes/recall, Obsidian-derived system understanding and Coordination | `/opt/assimilis/components/system-map`, native Hermes memory/task panels; legacy ANANSI and Angel adapters retained | owner unified UI preview live; backend migration partial | One owner-facing Tools entry with Notes & recall, System map and Coordination. Reuse native persistent memory, Kanban/current-task/schedules rather than create duplicate stores, boards or schedulers. No memory database swap, automatic ANANSI recall or legacy Angel proposal migration claimed. See `webui/docs/ASSIMILIS_MEMORY_UNIFICATION.md`. |
| 5 | Sekki (defence, from Vigil SOC; inside Chappa) | `modules/vigil`, `/opt/eden-vigil-soc` | **assimilated — live** | Vigil SOC engine runs as Sekki on SQLite at `organelle/chappa/sekki/` (engine = upstream unchanged, Apache-2.0; `assimilis_sekki` = the Assimilis layer). Cases, findings, MITRE, triage, approval-gated fixes, modes limited/full/control, one owner schedule. Approval-gated changes stay. |
| 6 | Coordination (legacy Angel; folded into #4, not a separate product) | Existing `angel/`, `/angel`, `/angel/network` compatibility paths retained | standalone Tools listing retired; legacy backend retained | No new duplicate map, memory store, task board or scheduler. Preserve unique proposal/approval, fenced claim, review and handoff semantics until tested migration. No destructive cleanup or automatic worker launch. |
| 7 | Chappa (defensive security + authorized OSINT, Nose, God's Eye map) | `modules/chappa-bot` | **assimilated — live** | Chappa mode: cinematic entrance then three sides. OSINT = **God's Red Eye** (Nose + God's Eye fused into one investigate box: type a username/email/domain/IP/phone, it auto-detects, fans out across every public source and plots evidence on the globe; batch or CSV for many targets). Blue = **Sekki** (row 5). Red = **Malgent**, deliberately not built. Worker runs from the untracked `components/chappa/current`, not from git. God's Eye View is MIT (Bilawal Sidhu) — keep notice. |
| 8 | Quantgent (trading research, paper mode) | `modules/quantgent`, `/quantgent/` | **assimilated — live** | Owner workstation at `/assimilis/quantgent/`, served from `components/quantgent/releases/` (untracked, not updated by a deploy). Demo first; real money stays behind an explicit click. |
| 9 | Owner continuity across WhatsApp / WebUI / terminal (P-024) | `/opt/assimilis-continuity-p024`, `modules/platform` | queued | Keep `[Eden]` transport marker until a tested migration replaces it. |
| 10 | Catalog & downloads, System health, Tasks & budgets | `modules/catalog`, `/hub` system tiles | queued | Fold into WebUI settings/tools. |
| 11 | Skills library (Assimilis-owned skills; Hermes skills shown as "Assimilated · Hermes") | `~/.hermes/skills`, repos below | queued | Do not rename upstream Hermes skills (updates would duplicate them). |
| 12 | **Assimilis Design** (OpenDesign) — agent design workspace | `nexu-io/open-design` (Apache-2.0) → `/opt/assimilis-opendesign` | **assimilated — live, on demand** | Embedded whole, not copied from: briefs, design systems, design templates, plugin runtime and agent runtimes all work. It drives the local agent CLIs this box already has (Claude Code, Codex, OpenCode), so "Use your own AI → Local AI" needs no OpenDesign account. Owner-gated at `/design/`; socket-activated so it starts when opened and stops after 20 min idle, capped 2 GB / 120% CPU. Deployment: `webui/deployment/assimilis-opendesign/`. |
| 13 | AGY adapter (external Google backend, proprietary) | `/home/eleveden/.local/bin/agy` | adapter only | Never absorbed into the open-source core. |
| 14 | Retire ElevEden website (port 3000 UI) | `/opt/Elevedenbot` | queued | Only after 1–10 are fused. Bot runtime may stay as a backend service. |

## Source repos given by the owner (reference material)

| Repo | Use | Licence | Local copy |
|------|-----|---------|-----------|
| wearecyberrock/hermes-webui | WebUI base (#1) | MIT | /opt/assimilis/webui (from /opt/unname-webui) |
| wearecyberrock/awesome-claude-design | design/layout reference (#1) | check per item | /root/.hermes/cache/scratch/anansi-ui-review-62tzxy79/awesome-claude-design |
| AnxForever/stylekit | design tokens reference (#1) | check | not cloned |
| wearecyberrock/LangBot | messaging framework reference (#2) | Apache-2.0 | /root/.hermes/cache/scratch/anansi-orchestration-review-kqattr7w/LangBot |
| wearecyberrock/crewAI | orchestration reference (#6) | MIT | …/anansi-orchestration-review-kqattr7w/crewAI |
| wearecyberrock/awesome-hermes-skills | skills (#11) | check per skill | …/anansi-skills-review-9q2yoex8/awesome-hermes-skills |
| wearecyberrock/aaron-marketing-skills | skills (#11) | check | …/anansi-skills-review-9q2yoex8/aaron-marketing-skills |
| Elevedenbot glitch-reveal-video (@83750d96) | visual language: red/cyan split on near-black | owner's | in repo |

Scratch copies are pruned when idle; pin + copy into `quarantine/` before real use.

## Tenancy implementation evidence (staged, not public)

- `/opt/assimilis/controlplane/`: storage authority and HTTP policy implemented;
  27 disposable-fixture tests pass, including two overlapping threaded HTTP
  clients, private/context records, role escalation denial, revocation, scoped
  BYOK and audited targeted developer inspection. Raw output:
  `controlplane/verification.log`. No legacy accounts migrated or client routes
  publicly enabled. Transaction-level revocation races and live stream controls
  remain unverified.
- `/opt/assimilis/runtime/`: pinned shared-source containment probe; two disposable
  non-root Docker workers each pass 16 focused containment checks. Parent reran
  the probes. This is not an escape audit or working inference runtime. Both real
  Hermes import attempts fail on missing `dotenv`; no inference performed.
  Evidence: `runtime/containment-results.json`, `runtime/RUNTIME-PACKAGING.md`.
- All-extras native bundle remains incomplete; core-only frozen requirements
  exported instead. Remaining: reviewed binary-only dependency provisioning,
  controlled provider egress, tool policy, real Hermes/BYOK lifecycle acceptance,
  immutable legacy creator identity binding and backed-up migration/rollback.
- Keep owner root WebUI separate. Legacy `admin` with empty instance assignments
  is only the existing compatibility heuristic, not proof of developer identity.
  Never broaden that gate to admit clients or use root port 8790 as their worker.

## Decisions log

- 2026-10-23 · Wha Gwan: rebuild on the per-bot **instance engine** shape (one folder/state/queue/budget per bot); Burmonte becomes one instance via a read-only migration copy. Drop primary-only extras (hunt mode, cold-lead auto follow-ups, Eden wake-word on the sales phone, cosmetic global AI pause) unless re-designed with approval gates. Every outbound broadcast/manual send = proposal → owner approval → send, with audit + rate cap. Creator/admin identity comes only from server-side verified numbers, never contact names. Source: digestion/reports/wahgwan-inventory.md.
- 2026-10-23 · LangBot: **reference only** (no WhatsApp adapter; GPL-3.0 vendored libs; telemetry on by default; ~80 deps). Borrow ideas with attribution: adapter contract, normalised message model, per-conversation ordered queue + global concurrency, pipeline stages (banned-session → pause/handoff), signed webhook with idempotency keys. Pin b8f7b295 (4.11.2). Source: digestion/reports/langbot-triage.md.
- 2026-10-23 · Wha Gwan architecture in Assimilis: WebUI **extension** (panel) + loopback **sidecar** service (`organelle/channels/wahgwan`, token-v1 proxy auth). v1 = state/contract/approvals/pause without live WhatsApp transport; v2 = transport (Cloud API preferred, QR fallback) after the owner picks the number.
