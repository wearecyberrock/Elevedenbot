# ElevEden — Burmonte Pilot Checklist

**Purpose:** Working checklist to take ElevEden from "tested local prototype" (v2.2.0) to
"pilot-proven product." Derived from RELEASE-2.1.0.md's definition-of-done, PRODUCT_READINESS.md,
and the platform assessment. Read this before starting any new work session — future AI agents
included.

**Status key:** `[ ]` not started · `[~]` in progress · `[x]` done · `[!]` blocked

---

## 0. Context for Future Sessions (read first)

- **What this is:** Local-first, multi-tenant AI bot platform. Bots: Burmonte (WhatsApp sales
  agent for Jamaican SMBs), Chappa (security/OSINT console), Quantgent (paper trading).
  Core value = the Eden platform: tenant RBAC, provider router, budget caps, job runtime.
- **Where it runs:** One Node.js process on `127.0.0.1:3000`, file-backed storage, on the
  founder's Windows 11 laptop. No cloud, no Docker, no HTTPS.
- **Known test baseline (2026-10-11, commit 55d176f):** `npm test` = **23/24 suites pass**.
  The one failure ("Collective Workflows, Review Gates & Media Delivery") is caused ONLY by
  FFmpeg/FFprobe not being installed on this machine (`PlatformError: needs_setup`). Installing
  FFmpeg is expected to make it 24/24. Do not treat it as a code defect.
- **Honesty rule (from the project's own docs):** simulated tests prove software behavior, NOT
  AI answer quality, live provider validity, or superiority to competitors (iZap). Never claim
  otherwise in client-facing material.

---

## 1. Security Quick Fixes (do BEFORE any client touches this — all small)

- [ ] Remove / set `ADMIN_PASSWORD_OVERRIDE=false` in `.env`
- [ ] Change default dashboard credentials (`admin/admin`) to strong unique passwords
- [ ] Move hardcoded prompt ID fallback (`pmpt_6ac2d...`) in `index.js` behind env check
- [ ] Confirm no API key values are committed anywhere in Git history (revoke/replace any that are)
- [ ] Set `STAY_LOGGED_IN` appropriately for shared-machine use

## 2. Pilot Setup (RELEASE-2.1.0 definition-of-done, steps 1–2)

- [ ] Start locally with admin's private credentials; change all local test-account passwords
- [ ] Confirm primary playbook has client's APPROVED prices, contact details, escalation policy
- [ ] Reconcile conflicting price references → one owner-approved catalog (PRODUCT_READINESS flag)
- [ ] Apply client's small test budget; keep controlled test mode on
- [ ] Sign in as Burmonte owner: confirm owner dashboard works
- [ ] Sign in as assigned staff: confirm staff cannot enter owner view, cannot edit playbooks
      or system config

## 3. Live Phone & Conversation Testing (definition-of-done step 3)

- [ ] Pair the intended test phone (QR or pairing code); wait for `connected`
- [ ] Client sends representative questions and responses are verified safe:
  - [ ] Price / service question → correct approved prices only
  - [ ] Repeated greetings → no loop, no spam
  - [ ] Unclear request → graceful clarification, no invented facts
  - [ ] Unsupported claim request → honest refusal
  - [ ] "I want a person" → staff handoff works
- [ ] Staff verify receipts / payment claims independently (bot answers are not proof)

## 4. Restart & Failure Resilience (definition-of-done step 4)

- [ ] Restart server + reconnect phone: histories, handoff ownership, permissions survive
- [ ] Repeated incoming event does NOT generate a duplicate reply (dedup check)
- [ ] Provider exhaustion/outage → visible failure message, no fabricated results

## 5. Multi-Tenancy & Isolation (definition-of-done step 5)

- [ ] Duplicate a business; assign new owner/staff team
- [ ] Configure its own credential bindings + test phone
- [ ] Verify neither business can read the other's conversations, jobs, or artifacts
- [ ] Verify budget enforcement actually blocks over-limit spend

## 6. Defect Log & Pilot Exit (definition-of-done step 6)

- [ ] Log every defect: scenario / expected / actual / sanitized evidence
- [ ] Re-run affected scenario after each fix
- [ ] Client approves all checks → pilot ends → ONLY then plan internet/mobile/cloud delivery
- [ ] Record pilot metrics: conversations handled, handoffs, cost per conversation (API usage),
      staff corrections needed, client quality rating

---

## 7. Post-Pilot Roadmap (do NOT start before pilot exit)

1. Dockerize + deploy to cloud VPS (Railway/DigitalOcean); PostgreSQL instead of JSON files
2. Plan WhatsApp Cloud API migration path (unofficial protocol = ban risk + ToS exposure);
   Baileys is a lower-RAM intermediate step
3. HTTPS + token-based auth on REST endpoints
4. Retention/deletion policies for customer PII
5. One real case study with measured numbers before any broader sales effort

---

*Generated 2026-10-10/11 from the ElevEden platform assessment. Keep updated as items complete.*
