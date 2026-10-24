# Wha Gwan Bot: inventory for the Assimilis rebuild

- **Source inspected (read-only):** `/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean` (package `eleveden-platform` 3.1.0-beta.1). Production unit `eleveden.service` was `active` at inspection time. Nothing in that tree was edited, restarted, or written. No WhatsApp messages were sent and no live POST/PUT/DELETE endpoint was called.
- **Inspected:** 2026-10-23 (UTC), by a Hermes subagent.
- **File references** use `path:line` and are relative to the source root unless stated otherwise. **UNVERIFIED** marks anything not proven by code or a run.
- **Privacy:** phone numbers seen in code, session folder names and env defaults are written here as `<redacted-phone>`. Secrets files were not opened.

---

## 0. Summary

Wha Gwan Bot is the WhatsApp sales and customer-service product inside ElevEden. Each business gets a WhatsApp "bot" that answers customers on a linked phone. It follows that business's written sales script (the "playbook") and uses an AI model only when a scripted answer doesn't fit. A conversation is handed to human staff when needed (complaint, payment, request for a person, or a reply failure). Staff then answer from a web inbox. Burmonte is the first and only real tenant (`primary`). It is a Jamaican trading-education business, and its Deriv sign-up link is sent on the first reply.

**The main finding: there are two engines, not one.**

1. **"Primary" (Burmonte) legacy engine.** It lives almost entirely inside the 3,897-line `index.js`: globals, Socket.IO admin console, its own JSON files, its own queue, plus extras like cold-lead auto follow-ups, "hunt mode", broadcasts, scoring/judging, A/B variants and an Eden wake-word router piggy-backing on the same phone.
2. **Per-business "instance" engine.** `modules/instances/instanceService.js` is cleaner and testable: one folder per bot, its own state file, per-bot queues, a daily budget, QR or official Cloud API connection, and handoff hold messages.

Both share the handoff model, test-mode gate, platform provider router and access control. The rebuild should standardise on the instance engine's shape and treat Burmonte as just another instance. The primary-only extras should be dropped or redesigned with explicit approval gates.

**Safety findings to carry forward:**

- **(a)** The dashboard "global AI shutdown" switch is cosmetic. It sets a flag that no message path reads (§9).
- **(b)** Cold-lead follow-ups send WhatsApp messages automatically every 45 s with no human approval (§4.6).
- **(c)** Broadcasts and the dashboard "send" event can message any recipient with no approval step, rate cap or audit beyond a log line. The only limits are the test-mode gate and a 2.5 s stagger.
- **(d)** Developer/creator phone numbers are hard-coded in several places. A contact *named* "shakir" or "creator" changes the bot's system prompt.
- **(e)** A test-mode gate (exactly two allowed identities) is currently **enabled** on the server. It is the only enforced recipient restriction.

The REA 6.5.0 static analysis `wahgwan-modules-v1` (evidence `ev_ea921ce592b24c88741de9965b414563ceb13d7238911acfb74ecd609e9189d9`) finished. Its semantic call graph is truncated and covers only 6 of 23 JS files (§10).

---

## 1. Features as a user sees them

Navigation contract: `docs/NAVIGATION.md:46-51`. The tab strip is defined in `public/eden/wa-theme.js:37`: `Bots → /studio`, `Handoffs → /business`, `Customers → /customers`, `Phones → /instances/` (admin only).

| Area | What the user can do | Where |
|---|---|---|
| **Bots (Studio)** | Bot cards (logo/initial, Flagship badge for `primary`, "Official API" vs "QR · ban risk" badge, status); Open, Handoffs, Settings (admin); **+ New bot** (admin). Polls every 5 s. | `modules/access/public/studio.html:85-120`, `GET /api/business` |
| **New bot (instant)** | Quick-create form: industry template, name, logo, credentials by env-var *name*. | `modules/instances/public/launch.js:12-163`, `POST /api/instances/quick`, `modules/instances/botTemplates.js` |
| **Handoffs (Business desk)** | Conversation hub per business; search; waiting/overdue (>8 min) timers; assign/claim; **Send WhatsApp reply**; Resolve (resumes AI); owner backup download; customer deletion with typed confirmation; `cmd:` command box; WhatsApp admin numbers (admin); change password. | `modules/access/public/business.html:118-358`, `modules/access/businessRoutes.js` |
| **Customers** | Cross-business customer directory with search/paging; per-instance CSV export; Google Sheet webhook sync. | `public/customers.html:6-7`, `index.js:3135-3143`, `modules/instances/routes.js:55-59` |
| **Phones (Instances, admin)** | Create/edit/duplicate instances, start/stop, QR or 8-digit pairing code, Cloud API setup, logo/brand apply, chats, resume, import history, edit profile, run simulations, approve lessons, "Staff Support Desk & Handoffs". | `modules/instances/public/index.html:230-361`, `modules/instances/routes.js:39-83` |
| **Bot console (generic)** `/bots/:botId/owner\|staff` | Readiness/capabilities, recent jobs, daily/task allowance (USD), enabled toggle, team (add/remove staff), phone start/stop buttons. | `modules/access/public/bot.html`, `modules/access/botRoutes.js:18-68` |
| **Burmonte console** `/burmonte` (admin) | Tabs: Live, Chats, Customers, Response controls, Jobs & cost controls, Knowledge, Learning, Business instances, System health, Settings, Legacy connections. | `public/index.html:341-357` |
| ↳ Live | Live log, queue, team alerts, daily stats. | `public/index.html:401,470` |
| ↳ Chats | Transcripts, human override send, Resume AI, receipt confirm/reject, hunt mode per chat, broadcast/check-up. | Socket events (§2.3) |
| ↳ Response controls | Per-chat shutdown/resume, global shutdown (**cosmetic**, §9). | `index.js:1161-1203` |
| ↳ Knowledge | Whitelisted file editor (playbook, system prompt, business facts, examples, pending lessons, variants, architecture, evolution); configuration versions and one-click restore. | `index.js:2013-2071` |
| ↳ Learning | Evolve now (analyze, simulate, regression gate), approve/reject lessons, adversarial simulations, rule simulation, scores/judge, winner promotion. | `index.js:1744-1800, 2092-2117, 3757-3800`; `docs/EVOLUTION_LOOP.md:9-19` |
| ↳ Settings | Phone connection/QR/pairing, device switching, API keys (masked), provider mode, guardrails toggle, usage/balance, command panel. | `public/index.html:405-504` |
| **WhatsApp owner commands** | `cmd: help/status/learn/test/newtest/selfcheck/provider/guardrails/wipe/clear/relink/transfer/switch`. | `modules/access/ownerCommands.js:3-13`; `index.js:3224-3502`; `docs/LOCAL_LOGIN_AND_HANDOFF.md:28-39` |
| **Customer-facing behaviour** | First-reply Deriv link; scripted funnel at zero tokens; AI replies otherwise; service/safeguarding priority; human escalation phrases; handoff holding message (instances only); media (voice transcription, receipt/image classification). | `modules/business/salesPlaybook.js:1-140`; `modules/business/primaryBot.js:51-170`; `index.js:3374-3392`; `modules/instances/instanceService.js:63-72`; `media.js:1-25,174` |

---

## 2. HTTP routes, Socket.IO events and auth used by Wha Gwan UI

### 2.1 Auth model (applies to everything below)

- **Login:** `POST /api/auth/login` sets an `eleveden_session` HttpOnly, SameSite=strict cookie with 8 h expiry (`modules/access/accessService.js:298-337`). Sessions are held in memory, so a restart logs everyone out.
- **HTTP Basic** with the same credentials is also accepted (`accessService.js:130-131`).
- **Administrator:** credentials come from env `DASHBOARD_USER/ADMIN_USER` + `DASHBOARD_PASS/ADMIN_PASSWORD`. The usernames `admin` and `creator` always map to admin (`accessService.js:100-105`).
- **Users file:** `data/access/users.json` holds scrypt hashes (`:20-23, 37-46`). Demo users with password `123` are created only if `SEED_DEMO_USERS=true` (`:47-78`).
- **Roles** (`modules/access/policy.js:1-28`):
  - `admin`: everything.
  - `owner` ("Client"): assigned tenants. `"*"` = all tenants but never System paths.
  - `staff`: assigned tenants, chats only.
- **CSRF:** non-GET requests from cookie sessions need header `X-Eleveden-Request: 1` and a same-host Origin (`accessService.js:211-219`).
- **Path allow-list** for non-full owners/staff: `accessService.js:226-284`. System-only prefixes: `:8-16`.
- **Socket.IO** (default path) is admin-only at both handshake and per event (`index.js:647-666`). The whole Burmonte console is therefore admin-only.
- **Cloud API webhook** `/webhook/whatsapp/:id` bypasses login and is protected by verify token + HMAC signature (`accessService.js:194`; `modules/instances/routes.js:10-17`; `instanceService.js:242-248`).

### 2.2 HTTP routes

Auth codes:
- **A** = admin
- **O** = owner/admin of that tenant
- **S** = staff/owner/admin of that tenant
- **FC** = full client (`owner` with `*`) or admin
- **P** = public

| Method | Path | Auth | Request → Response (shape) | Handler |
|---|---|---|---|---|
| GET | `/login` | P | HTML | `accessService.js:295` |
| POST | `/api/auth/login` | P (10/min/IP) | `{username,password}` → `{actor,next:"/hub"}` + cookie | `accessService.js:298-337` |
| GET | `/api/auth/me` | any login | `{username,role,instances,enabled,toolPermissions?}` | `:339` |
| POST | `/api/auth/logout` | any login | → `{ok}` | `:340-349` |
| POST | `/api/auth/password` | non-admin | `{current,password}` → `{ok}` | `:350-375` |
| GET/PUT | `/api/access/users` | A | → `{users:[…weakPassword]}`; PUT upsert `{username,role,instances,password?,enabled,toolPermissions?}` | `:376-386` |
| GET | `/hub`, `/studio`, `/business`, `/system`, `/access` | login (path rules) | HTML | `:387-395` |
| GET | `/burmonte` | A (owner of primary is redirected to `/bots/business:primary/owner`) | `public/index.html` | `index.js:105`; `accessService.js:282-283` |
| GET | `/customers` | S | HTML | `index.js:3144` |
| GET | `/api/business` | any login | → `{businesses:[{id,label,status,connection}],actor}` (`primary` is hard-labelled "BURMONTE") | `businessRoutes.js:37-48` |
| GET/PUT | `/api/business/test-mode` | A | → `{version,enabled,identities[{phone,aliases}]}`; PUT `{enabled, identities[2]}` | `businessRoutes.js:27-34` → `testModeGate.js:34-50` |
| GET/PUT | `/api/business/:id/admin-numbers` | A | `{adminNumbers:[digits]}` | `businessRoutes.js:54-62` |
| GET | `/api/business/:id/chats` | S | → `{chats, attention:{chat:handoffView}, closed[≤100]}` | `:81-96` |
| GET | `/api/business/:id/staff` | S | → `{users:[{username,role,enabled}]}` | `:97-110` |
| POST | `/api/business/:id/assign` | S (staff can only claim for self) | `{chat,assignee}` → handoffView | `:111-140` |
| POST | `/api/business/:id/reply` | S (blocked if assigned to someone else) | `{chat,text≤4000}` → `{sent,handoff}`; **sends WhatsApp** | `:141-204` |
| POST | `/api/business/:id/resolve` | S | `{chat}` → `{ok}`; resumes AI | `:205-224` |
| GET | `/api/business/:id/backup` | O | JSON download `{version,business,chats,profiles,handoffs,closedHandoffs,playbook}` | `:225-247` |
| DELETE | `/api/business/:id/customer` | O | `{chat,confirm:chat}` → `{ok,scope}` | `:248-282` |
| POST | `/api/business/:id/command` | O (learn = A) | `{command:"cmd: …"}` → `{reply}` | `:283-316` |
| POST | `/api/business/:id/start\|stop` | O | → `{status}` | `:317-323` |
| GET | `/api/customer-profiles?q&instance&limit&offset` | S (rows filtered by tenant) | → `{total,rows:[{instance,business,chat,profile}],offset,limit}` | `index.js:3135-3143` |
| GET | `/api/instances` | S (filtered) | → `{instances[], queue, maxActive}` | `instances/routes.js:39` |
| GET | `/api/instances/scenarios` | S | → `{scenarios:[{id,name,description}]}` | `:40` |
| POST | `/api/instances` | A/FC | config (see §3) → 201 instance | `:41`, `instanceService.js:137` |
| POST | `/api/instances/quick` (5 MB) | A/FC | quick form → instance | `:43`, `instanceService.js:430` |
| GET | `/api/instances/quick/options` | S | industries/templates | `:47` |
| GET/PUT | `/api/instances/:id/whatsapp-cloud` | A | Cloud API setup; secrets are write-only | `:50-51`, `instanceService.js:222-241` |
| PUT/GET | `/api/instances/:id/logo` | O / S | `{image}` data URL → png | `:52-53` |
| POST | `/api/instances/:id/brand/apply` | O | applies logo to WhatsApp profile | `:54` |
| GET | `/api/instances/:id/customers[.csv]` | S | ledger rows / CSV | `:55-56`, `customerLedger.js:12-66` |
| GET/PUT/POST | `/api/instances/:id/sheet[/sync]` | S / O | Google Sheet webhook config/sync | `:57-59` |
| POST | `/api/instances/:id/duplicate` | A/FC | overrides → new instance | `:60` |
| PUT | `/api/instances/:id` | O (playbook/provider/credentials/phones locked to A) | config patch | `:29-32, 61` |
| POST | `/api/instances/:id/start\|stop` | O | → public instance | `:62-63` |
| POST | `/api/instances/:id/pair` | O | `{phone}` → `{code}` | `:64`, `instanceService.js:296-305` |
| GET | `/api/instances/:id/qr` | S | PNG (409 if not ready) | `:65-70` |
| GET | `/api/instances/:id/chats` | S | `{chats,attention,profiles,historyStatus,deliveries}` | `:71-75` |
| POST | `/api/instances/:id/resume` | O | `{chat}` | `:76` |
| POST | `/api/instances/:id/import-history` | O | `{chat}` | `:77` |
| PATCH | `/api/instances/:id/profile` | O | `{chat,fields}` | `:78` |
| GET/POST | `/api/instances/:id/simulations` | S / A | history / `{scenarioId,turns}` (**paid AI**) | `:79-80` |
| POST | `/api/instances/:id/approve-lesson` | A | `{simId}` | `:81` |
| GET/POST | `/webhook/whatsapp/:id` | P (token/HMAC) | Meta verify / signed payload | `:10-17` |
| GET | `/bots/:botId/owner\|staff` | O / S | `bot.html` | `botRoutes.js:18-23` |
| GET | `/api/bots/:botId` | S | `{bot+readiness, actor, jobs, settings?}` | `botRoutes.js:26-32` |
| PUT | `/api/bots/:botId/settings` | O | `{enabled,dailyBudgetUsd,jobBudgetUsd}` | `:33-46` |
| GET/PUT | `/api/bots/:botId/team` | O | staff membership | `:47-68` |
| GET | `/api/chats/shutdown-list` | FC* | `{ignored,handoffs,globalPaused}` | `index.js:1161-1167` |
| POST | `/api/chats/shutdown` / `resume` | FC* | `{contactId,reason?}` | `index.js:1169-1195` |
| POST | `/api/chats/global-shutdown` | FC* | `{enabled}` (**has no effect on replies**, §9) | `index.js:1197-1203` |
| GET | `/qr`, `/qr.png`, `/api/pair/status` | A | QR page/PNG, `{ready,hasQr,hasPairingCode,pairingCode}` | `index.js:1272, 1568-1591` |
| POST | `/api/pair/code` / `/api/pair/reset` | A | `{phone}` → `{code,rawCode,instructions}` / relink | `index.js:1594-1618` |
| POST | `/api/primary/start\|stop` | FC* | `{deviceId?}` | `index.js:3163-3178` |
| GET | `/api/system/health`, `/api/manager/status`, `/api/rules/*`, `/api/system/run-diagnostics`, `/api/system/powersave` | A | used by the Burmonte console | `index.js:730, 2514, 804-812, 1926, 764` |
| — | `/api/platform/*`, `/api/catalog/*` | mixed | jobs/budget iframe (`/platform`) | `modules/platform/routes.js`, `modules/catalog/routes.js` (not fully inventoried, **UNVERIFIED** shapes) |

\* `/api/chats/*` and `/api/primary/*` are not in the system-path list (`accessService.js:8-16`). A **full client** (owner with `*`) therefore reaches them. Ordinary owners and staff get 403 (`:284`).

### 2.3 Socket.IO events (Burmonte console, admin-only)

**Client → server**

| Group | Events | Server handler |
|---|---|---|
| Phone | `request_pairing_code`, `relinkDevice`, `list_devices`, `switch_device`, `link_new_device` | `index.js:1967, 2257, 3523-3595` |
| Chat control | `shutdown_chat`, `resume_chat`, `toggle_global_shutdown`, `toggle_ignore`, `resume_ai`, `delete_chat`, `wipe_memory`, `chat_read`, `chat_write` (raw transcript JSON overwrite) | `:1978-2007, 2073-2090, 2262-2292, 2393` |
| Sending | `send_whatsapp_msg` (any recipient), `send_eden_whatsapp` | `:2293-2345, 2176`. Checkup service: `broadcast_send`, `bot_checkup`, `generate_checkup_msg`, `toggle_hunt_mode`, `hunt_initiate`, `get_hunt_mode` (`modules/broadcast/checkupService.js:253-550`) |
| Knowledge | `kf_list`, `kf_read`, `kf_write`, `kf_versions`, `kf_restore` | `:2024-2071` |
| Learning | `get_evolution`, `run_evolution`, `evolve_cycle`, `approve_lesson`, `reject_lesson`, `run_simulation`, `run_rule_simulation`, `get_simulation_*`, `get_rules`, `apply_recommendation`, `get_scores`, `run_promotion`, `judge_chat`, `receipt_verdict` | `:2008-2117, 2365-2391, 3757-3840` |
| Providers / cost | `add_key`, `set_prompt_id`, `select_active_provider`, `toggle_guardrails`, `get_usage`, `set_balance`, `toggle_gateway_killswitch` (real queue kill switch) | `:2205-2256, 3724-3725, 3601-3606` |
| Other apps on the same socket | `approve/reject_eden_proposal`, `set_hermes_mode`, `run_hermes_pulse`, `set_eden_wake_config`, `toggle_quant_killswitch`, `quantgent_scan`, `refresh_plugins`, `verify_chappa_auth`, `save_multi_bot_config`, `media_selftest` | `:2119-2176, 3596, 3842-3892` |

**Server → client:** `qr`, `pairing_code`, `pairing_code_error`, `ready`, `disconnected`, `devices`, `switching`, `switch_result`, `memory_data` (**the whole chat store is pushed on every save**, `index.js:1132-1135`), `contact_profiles`, `handoff_status`, `shutdown_status`, `ignored_data`, `team_alert`, `log`, `keys`, `usage`, `scores`, `daily_stats`, `evolution_status`, `evolve_report`, `evolve_regression`, `kf_*`, `chat_content`, `rule_sim_*`, `sim_live_complete`, `broadcast_complete`, `hunt_*`, `bot_checkup_result`, `new_recommendation`, `engine_status`, `system_status`, `plugin_list`, `multi_bot_config`, `eden_whatsapp_sent`.

---

## 3. Data stores and file formats

| Store | Format | Scope | Written by |
|---|---|---|---|
| `chat_memory.json` | `{chatId:[{role:"user"\|"model", time, parts:[{text, image?, receipt?}], whatsappId?, sender?, staff?, move?, persona_profile?, autoColdFollowup?}]}` | **primary only** | `index.js:1111-1135` (sync full rewrite on every message) |
| `contacts.json` | `{rawNumber:{name,number,fields:{name:{value,source,observedAt},…},journey}}` | primary | `index.js:3124-3134, 3247-3260` |
| `data/primary-handoffs.json` | `{attention:{chat:handoff}, closed:[], deletedCustomers?}` | primary | `index.js:1113-1121` |
| `ignored_chats.json` | `{chatId:true}` | primary | `index.js:1139-1158` |
| `data/hunt_mode.json` | `{global:bool, chats:{…}}` (**UNVERIFIED** exact keys) | primary | `checkupService.js:27-58` |
| `data/admin-numbers.json` | `{adminNumbers:[digits]}`, falls back to env `ADMIN_PHONES` | primary | `modules/access/adminNumbers.js:49-60` |
| `data/whatsapp-test-mode.json` | `{version:1, enabled, identities:[{phone, aliases[@lid]}]}`, exactly 2; fails closed on corruption | **global (all phones)** | `testModeGate.js:12-50`. Currently `enabled:true`, 2 identities. |
| `knowledge/playbook.md` (30 KB), `prompts/system_prompt.txt`, `knowledge/business.md`, `knowledge/hunt_mode_playbook.md`, `knowledge/examples.md`, `knowledge/pending_lessons.md`, `knowledge/variants.json`, `knowledge/system_architecture.md`, `knowledge/burmonte-response-policy.json`, `knowledge/multi_bot_config.json` | Markdown/JSON; hot-reloaded by `fs.watch` | **primary** (the policy file applies only to `primary`, `clientResponsePolicy.js:9-11`) | `index.js:838-843, 908-931, 1679-1680, 2013-2022` |
| `knowledge/baselines/<label>/…` | Approved reference configs, imported as restorable versions | primary | `index.js:894-906` |
| `data/config-snapshots/<tenant>/{index.json, versions/, audit.log}` | Hash-verified versions of the 4 config files; baseline never pruned; 200 max | per tenant, but **only `primary` is wired** | `modules/business/configSnapshots.js:1-165`; `index.js:886-916` |
| `evolution.json`, `scores.sqlite` (sql.js), `usage.json`, `usage_prices.json`, `variant_assignments.json`, `error_log.json`, `receipts_seen.json` | Learning, scoring and usage artefacts | primary/global | `index.js:1021-1094`, `database.js`, `usage.js`, `media.js:25` |
| `data/simulation_learnings.json` | Simulation lessons | primary | `modules/simulation/liveSimulator.js` |
| `data/instances/<id>/config.json` | `{id,label,brand,sheet,connection:{type:"qr"\|"cloud",phoneNumberId,wabaId…},playbook≤40k,provider,credentials:[{provider,variable}],phone,ownerPhone,adminNumbers,promptId,verifiedEvidence,dailyBudgetUsd,models…}` | **per bot** | `instanceService.js:29-61, 137-140` |
| `data/instances/<id>/state.json` | `{chats:{chat:[{role:"user"\|"assistant",text,at,whatsappId,sender,staff?}]}, processed:{msgId:{status,chat,text,at}}, usage:{day,cost,tokens}, attention, profiles, historyStatus, closedHandoffs, deletedCustomers}` | per bot | `instanceService.js:119-131` |
| `data/instances/<id>/secrets.json` | Cloud API token, app secret, verify token (write-only through the API) | per bot | `instanceService.js:221-241` |
| `data/instances/<id>/session/` | whatsapp-web.js LocalAuth Chromium profile | per bot | `instanceService.js:252` |
| `data/instances/<id>/simulations.json`, logo PNG | Lessons and branding | per bot | `instanceService.js:449-457, 519-546` |
| `data/platform/{bots,providers,settings,budgets,jobs,health,…}/<sha>.json` | Platform registry, budget ledger, jobs (FileStore) | shared; budgets keyed by tenant/bot | `modules/platform/createPlatform.js:20-60`; `budget.js:9-14` |
| `data/access/users.json` | User hashes and roles | global | `accessService.js:37-86` |
| `sessions/<phone or device_*>/`, `sessions_backup/`, `devices.json`, `.active_device`, `latest_qr.png` | **primary** whatsapp-web.js sessions, backups and device map | primary | `index.js:2713-2720, 2866-2960`; `sessionManager.js:188-240` |
| `sessions/session-eden_agent/` | Eden's own separate WhatsApp client | Eden (not Wha Gwan) | `modules/platform/edenWhatsAppBridge.js:284` |
| `config/clients.yaml` | Legacy client registry | **unused at runtime** (`index.js:43` only constructs it) | `modules/whatsapp/clientRegistry.js:13-137` |
| `config/limits.yaml` | Budget/rate "limits" | **unused**: no runtime reader found by grep | — |

At inspection time `data/instances/` was empty on the server. Burmonte (`primary`) is the only live tenant.

---

## 4. WhatsApp connection and message flow

### 4.1 Library and sessions

- **`whatsapp-web.js`** is pinned to a git commit (`package.json` dependency `github:wwebjs/whatsapp-web.js#064a3d5…`). It drives headless Chromium through Puppeteer and is an unofficial linked device; the UI itself labels it "ban risk".
  - Primary: `index.js:2846-2886`. Uses `LocalAuth({dataPath: sessionFolder})`, a spoofed desktop UA and `--disable-blink-features=AutomationControlled`.
  - Instances: `instanceService.js:249-254`. Uses `LocalAuth({clientId:id, dataPath:data/instances/<id>/session})`.
- **Official WhatsApp Cloud API** is supported for instances only. `connection.type === 'cloud'` → `modules/whatsapp/cloudApiClient.js:19-95`, with HMAC-verified webhook (`instanceService.js:243-248`).
- **Pairing:**
  - QR: `client.on('qr')` → data URL emitted over the socket, plus `latest_qr.png` (`index.js:2905-2920`). Instances serve a PNG (`instances/routes.js:65-70`).
  - 8-digit pairing code: `requestPairingCode` (`index.js:1594-1608`; `instanceService.js:296-305`). Optional auto-pair via env `PAIR_PHONE_NUMBER` (`index.js:2873-2883`).
- **Multi-number:**
  - Primary has one active client with switchable saved devices (`index.js:3523-3595`; `devices.json`).
  - Instances: one client per instance, up to `MAX_ACTIVE_BUSINESS_PHONES` (default 3, max 32) at once (`index.js:668`; `instanceService.js:100, 258`).
  - Eden runs a separate, third client.
- **Resilience (primary only):** `WhatsAppSessionManager` provides a watchdog after 3 missed heartbeats, disconnect classification, backoff, session backups (keeps 5), an outbound retry queue, message-ID dedupe, and typing simulation with a 1.2–3 s delay (`modules/whatsapp/sessionManager.js:34-316`; used at `index.js:2932-2940, 2679-2690, 3223`).

### 4.2 Inbound → reply, primary (Burmonte)

1. `client.on('message')` → `handleIncomingMessage` (`index.js:3025, 3220`).
2. Test-mode gate; drop empty, status and fromMe messages; dedupe (`:3221-3223`).
3. Owner `cmd:` parse and sender authorisation (creator numbers or admin numbers; LIDs resolved via `getContact`) (`:3224-3243`).
4. Muted chat → stop (`:3244`). Import WhatsApp history once, up to 1,000 messages (`:3200-3219, 3245`). Update customer profile (`:3247-3260`).
5. Media pipeline (voice → transcription, images/PDF → receipt/ID classification) may reply or hand off (`:3264-3284`; `media.js`).
6. `[Eden]`-tagged text → ignore. "Hey Eden" wake-word router may hijack the chat and reply as Eden, or in wake-word-only mode silently log (`:3288-3331`).
7. Active handoff → store the message and stay silent (`:3337-3345`).
8. Commands: guardrails, **wipe all memory**, provider, test reset, selfcheck, relink (`:3347-3502`).
9. Service priority (safeguarding/support) → queue (`:3374-3378`).
10. Escalation regex (`scammed|fraud|police|refund|human|agent|manager…`) → open handoff, alert team (WhatsApp to `ALERT_PHONE`), canned reply (`:3381-3392`).
11. Optional guardrails: rate limit 8/min, 150/day; classifier strikes (`:3394-3415`).
12. Queue → `legacyReplyGateway` (4 concurrent, 200 queue, 20/min, **no cost cap**) (`:2496-2529`).
13. `processLegacyTask` (`:2563-2708`):
    - Test gate re-check; handoff re-check; staged-rollout cap from `TEST_MAX_PEOPLE`.
    - `PrimaryBusinessBot.reply` (`modules/business/primaryBot.js:51-170`):
      - Fixed-priority chain: service priority reply → approved pricing/facts → **scripted `fastReply` (zero tokens)** → AI.
      - Prompt order: playbook first, plus journey, business facts, service guidance, client policy, history summary, need, voice, turn plan; capped at `MAX_INSTRUCTIONS` = 60,000 chars (`modules/platform/contracts.js:176`).
      - Temperature 0.2. Then a repair pass for continuation/policy violations, then `ensureLink`.
    - Re-check handoff after generation (staff may have stepped in).
    - Last-mile service gate; leak guardrails with a 1-shot regeneration.
    - Auto-handoff on "team member" phrasing or payment/onboarding stage.
    - Save history; async context tagging (extra AI call); judge scheduling.
    - Send via `sessionManager.humanizedSend`, queuing if disconnected.

### 4.3 Inbound → reply, instance bots

`client.on('message')` ignores fromMe, status and groups, then calls `handle()` (`instanceService.js:267-271, 306-419`):

1. Test gate, command handling (help/status/learn only), dedupe via `state.processed`.
2. Per-bot lane queue (`BotLanes`: `BOT_MAX_CONCURRENT` default 8, `BOT_MAX_QUEUE` 500, 20/min) (`:77-93, 109`).
3. First-time history import (1,000), otherwise recent-40 resync so staff phone messages are seen (`:331-348`).
4. Profile + journey update. **Local daily budget check** `usage.cost >= dailyBudgetUsd` → refuse (`:365`).
5. Active handoff → at most one zero-cost holding message per `HANDOFF_HOLD_MINUTES` (default 10) with a reference `EV-xxxx-…`, otherwise silent (`:63-72, 366-381`).
6. Media or `human_help`/`payment_support` → hand off with a canned reply. Otherwise `ProviderPool.complete` (`:382-387`).
7. Send. Outcome per message is `sent`, `failed` or `delivery_unknown`; failure opens a handoff (`:395-418`).

### 4.4 Staff replies

- **Desk:** `POST /api/business/:id/reply` opens/marks the handoff "Staff conversation" before sending. A failed or uncertain send keeps the handoff with `deliveryUnconfirmedAt`, and a per-chat lock prevents double sends (`businessRoutes.js:141-204`).
- **Phone:** messages typed on the phone (`message_create`, fromMe) are recorded as `sender:'staff'` and open a handoff with status `responded`, which pauses the AI (`index.js:3079-3084`; `instanceService.js:272-284`).
- **Resolve:** deletes the handoff and resumes the AI without replaying missed replies (`businessRoutes.js:205-224`; `docs/LOCAL_LOGIN_AND_HANDOFF.md:22-24`).
- **Handoff record:** `{reason,time,at,status:waiting|assigned|responded|resolved,assignedTo,assignedAt,assignedBy,firstReplyAt,lastReplyAt,resolvedAt,resolvedBy}`. The view adds `waitSeconds` and `overdue` (>8 min) (`modules/handoff/handoff.js:1-46`).

### 4.5 Loop prevention and `[Eden]` markers

- `fromMe` messages are never answered (`index.js:3222`; `instanceService.js:268`).
- `message_create` echo dedupe: by `whatsappId`, by "last bot text equals this body" (`index.js:3036-3039`), and by an instance `pendingOutbound` key set before `sendMessage` (`instanceService.js:276-278, 396-398`).
- Broadcast and cold-lead messages are written to memory *before* sending so the echo is recognised (`checkupService.js:198, 375, 516`).
- `[Eden]` prefix: Eden's outbound messages are tagged (`modules/platform/edenWakeRouter.js:45, 73-90`; `edenWhatsAppBridge.js:76-96, 156, 517`). Any message starting with the tag is ignored by the primary handler (`index.js:3032, 3288`). This tag is the only loop guard between Eden and the sales bot on a shared phone.

### 4.6 Proactive (unprompted) sends from the primary phone

- **Cold-lead watcher** (`checkupService.js:67-224`; started at `index.js:3664-3675`):
  - Runs every 45 s.
  - Sends an AI-written follow-up 5 min after the bot's last message, or 3 min then 15 min in hunt mode, within a 90 min window. Max 1 follow-up (2 in hunt mode) per customer reply.
  - Skips: handoff or ignored chats, "bye/not interested", "going to sleep", a hard-coded creator chat (`:103`).
  - **No human approval.**
  - Under test mode its LLM is blocked (`testModeGate.js:107-119`), so no follow-ups are generated at present.
- **Broadcast** `broadcast_send`: an admin-chosen recipient list, manual text or AI-drafted (`mode:'auto'`), 2.5 s stagger. Skips handoff, ignored and blocked chats. No cap or approval (`checkupService.js:463-550`).
- **Hunt initiate / bot check-up:** one-off proactive AI messages (`checkupService.js:291-462`).
- **Team alert:** WhatsApp to `ALERT_PHONE`/`ADMIN_PHONE` (`index.js:3181-3198`).
- **Eden:** `POST /api/eden/whatsapp/send` and the wake-word "direct command" send through the **primary sales phone** (`index.js:546-566, 3048-3057, 3297-3306`).

### 4.7 Test-recipient restriction

`modules/whatsapp/testModeGate.js` wraps every client:
- `sendMessage` throws `WHATSAPP_TEST_MODE_BLOCKED` unless **both** the sending account and the destination are among exactly two configured identities (phone + up to 2 verified `@lid` aliases).
- `emit('message'|'message_create')` for other chats is swallowed.
- Histories are filtered.
- Bulk follow-up LLM calls are refused while enabled.
- Corrupt config fails closed (`testModeGate.js:7-123`).

Applied to the primary client (`index.js:2886`), instances (`instanceService.js:261, 308`) and the Eden bridge (`edenWhatsAppBridge.js:284, 478`). Configured via admin `PUT /api/business/test-mode`. **Currently enabled with 2 identities on the server.**

---

## 5. AI providers and cost controls

| Item | Detail | Ref |
|---|---|---|
| Primary reply path | `platform.complete(bot.id, …)` through the platform provider router, `prefer` = gemini/openai/auto; keys bridged into env `PRIMARY_OPENAI_RUNTIME_KEY`, `PRIMARY_GEMINI_RUNTIME_KEY_i` | `primaryBot.js:105-120`; `index.js:2502-2505` |
| Provider modes | `activeProvider` ∈ auto, bermonte (default: OpenAI stored prompt/agent id), openai, gemini; switched by `cmd:provider` or dashboard | `index.js:983-993, 3420-3435` |
| Fallback | When all providers are unavailable (`providers_unavailable`) for `primary`: **Hermes** native subscription via `askHermesBusiness`, debiting a fixed $0.05 allowance from the platform budget | `primaryBot.js:44, 119-158`; `modules/platform/hermesAdapter.js:225` |
| Instance replies | `ProviderPool` → platform, or direct OpenAI `chat.completions` / Gemini `generateContent` (`maxOutputTokens:1024`, last 40 turns); cost estimated from `usage_prices.json` | `modules/instances/providerPool.js:6-10, 48-107` |
| Default models | Scoring/vision `gpt-4o-mini`, transcribe `gpt-4o-mini-transcribe`, Gemini `gemini-3.8-flash` → `gemini-flash-latest` (env-overridable) | `llm.js:6-9` |
| Other paid calls (primary) | Context-engine tagging per reply (`index.js:2661`); judge every 3 bot replies (`JUDGE_EVERY_BOT_REPLIES`) (`:1021-1055`); nightly 03:00 winner promotion (`:1087-1094`); cold-lead / broadcast / hunt drafts; selfcheck; evolve analyzer + 2 simulations per click (`docs/EVOLUTION_LOOP.md:19`); rule simulations; media transcription/vision; guardrail regeneration | — |
| Zero-token paths | Scripted funnel `fastReply`/`ensureLink`, approved pricing/facts, service priority replies, handoff holding messages, regression gate | `salesPlaybook.js:1-10, 57`; `primaryBot.js:61-71` |
| Budgets | Platform `BudgetService`: global `PLATFORM_DAILY_BUDGET_USD` default 10, per-tenant `PLATFORM_TENANT_BUDGET_USD` default 5; per-bot `dailyBudgetUsd` default 5, `jobBudgetUsd` ≤0.05 default, editable in the bot console | `createPlatform.js:45-46, 544-547`; `budget.js:9-70`; `botRoutes.js:33-46` |
| Instance local cap | `state.usage.cost` vs `config.dailyBudgetUsd`, resets daily | `instanceService.js:329-330, 365, 403-404` |
| Queue caps | Primary gateway: 4/200/20 per min, `dailyCostCap: Infinity`. Instance lanes: 8/500/20 per min, `Infinity`. GatewayEngine default would be $0.50/day but is overridden. | `index.js:2498`; `instanceService.js:109`; `gatewayEngine.js:28-37` |
| Kill switch | `toggle_gateway_killswitch` (socket, admin) pauses all queues and rejects waiting items; in primary each rejection opens a handoff | `index.js:3601-3606, 2523-2527`; `gatewayEngine.js:43, 99-100, 165` |
| Unused config | `config/limits.yaml` ($0.50/day, $5/month) is not read | — |
| Test mode | Blocks bulk follow-up LLM spend and replies to non-test chats | `testModeGate.js:95-119` |

---

## 6. Tests

`package.json` scripts: `npm test` (`tests/run_all_tests.js`, which strips `*API_KEY*`/`*API_TOKEN*` env), `test:unit`, `test:instant`, etc. About 105 files are in `tests/`. Wha Gwan-relevant tests are listed below.

**How they were run (read-only):**
- The source was rsync-copied into `/root/.hermes/cache/scratch/wg/testcopy`, excluding `data/`, `sessions*`, `.env*`, `chat_memory.json`, `contacts.json`, scores, `docs/`, `.backups` and zips. `node_modules` was symlinked read-only.
- Each test ran under `env -i` (no API keys) inside `unshare -n`, a network namespace with only loopback up. No internet and no WhatsApp were possible.
- Running in-place is **not** safe as "read-only": e.g. the learning test logs appends to `playbook.md`, and several tests create files under `data/`. Always use a copy.

**Results:**

| Test | Result |
|---|---|
| `test_burmonte_sales.js` (first-reply link, funnel, LINK_AFTER_REPLIES, sleep-aware follow-ups, zero tokens) | PASS |
| `test_burmonte_response_policy.js` | PASS (node:test) |
| `test_burmonte_provider_fallback.js` (Hermes fallback isolation, budget never bypassed) | PASS |
| `test_whatsapp_test_mode_gate.js` | PASS (14/14), needs loopback |
| `test_config_snapshots.js` | PASS |
| `test_customer_journey.js` | PASS |
| `test_conversation_memory.js` | PASS |
| `test_session_manager.js` | PASS |
| `test_client_registry.js` | PASS (module is unused at runtime) |
| `test_access_and_staff_handoff.js` (hashed logins, CSRF, staff assign/reply/resolve, scoped backup/deletion, owner commands) | PASS, needs loopback |
| `test_admin_numbers.js` | PASS |
| `test_instant_bot_voice_and_ledger.js` | PASS, needs loopback |
| `test_instances_and_credit_rotation.js` (20 customers / 40 replies, isolation, budgets, queue bounds) | PASS, needs loopback |
| `test_whatsapp_cloud_api.js` | PASS, needs loopback |
| `test_existing_history_and_profiles.js` | PASS |
| `test_customer_service_and_learning.js` (29 Jamaican scenarios, lesson approval/audit isolation) | PASS |
| `test_bot_rbac.js` | **FAIL**: `tests/test_bot_rbac.js:64` expected 200 for `bot-owner` GET `/bots/business%3Aprimary/owner`, got 404. Cause **UNVERIFIED**; may come from the sanitised copy (no `data/`, no `docs/`) rather than a code bug. |

Totals: 17 files, 16 pass, 1 fail. The full `npm test` (load/stress/red-team, ~105 files) was **not** run. Raw logs: `/root/.hermes/cache/scratch/wg/test_results*.txt`.

---

## 7. Coupling to other apps

| App | Coupling | Ref |
|---|---|---|
| **Eden chat / Eden agent** | Same process, same `io`, same access layer. The Eden wake-word router runs **inside the primary sales message handler** and can reply as Eden or forward commands from the sales phone. `/api/eden/whatsapp/send` sends through the sales phone. A separate Eden WhatsApp client also exists. The Eden HUD shell/console scripts are loaded on every Wha Gwan page. | `index.js:508-566, 3288-3331, 3041-3077`; `public/eden/{shell,console,workspace,wa-theme}.js` |
| **Hermes** | Business fallback LLM for `primary`. Hermes proposals and controller run on the same socket. | `primaryBot.js:44`; `hermesAdapter.js:225`; `index.js:2119-2165` |
| **Angel** | Network snapshot reads `isBotReady`, businesses, configVersions and evolving state. | `index.js:676-712` |
| **Vigil** | Sends owner alerts and approvals over the Eden WhatsApp bridge (not the sales phone). Mounted in the same server. | `modules/vigil/index.js:51-55`; `index.js:571` |
| **Chappa** | Same server/io, PTY manager on the same admin socket; `verify_chappa_auth` on the Burmonte socket. No data coupling found. | `index.js:719-729, 3864` |
| **Quantgent** | `toggle_quant_killswitch` and `quantgent_scan` live on the Burmonte socket; separate `/quant-io`. Burmonte's product is trading education, but no data coupling was found. | `index.js:713-715, 3596, 3842` |
| **Platform runtime** | Bot registry, provider router, budget, jobs and catalog are shared by all apps (`syncBusiness` registers `business:<id>` bots). | `index.js:72-75, 2506-2513`; `createPlatform.js` |
| Global modules in repo root | `customerService.js`, `customerProfile.js`, `guardrails.js`, `llm.js`, `media.js`, `contextEngine.js`, `judge.js`, `database.js`, `usage.js`, `variantSelector.js`, `promotionEngine.js`, `evolutionAnalyzer.js`, `ruleSimulator.js` | Required from `modules/*` via `../../` (REA flags these as unresolved, §10) |

---

## 8. Proposed Wha Gwan ChannelOrganelle / ToolOrganelle contract

**Design rules:**
- Everything is tenant-scoped (`botId`).
- Every outbound send or config change goes through a **proposal → approval → execute → audit** step for the agent. Human UI actions count as approval by the acting user, with role checks.
- All operations are idempotent by `requestId`.
- Outbound always passes the test-mode gate.
- Read operations never return secrets.

Source of current implementation is cited per row. **REA** marks exports seen in the REA graph; otherwise the evidence is a code read.

| Operation | Kind | Approval | Maps to today |
|---|---|---|---|
| `listBots()` → `[{botId,label,status,connection,logo}]` | read | — | `GET /api/business` (`businessRoutes.js:37-48`) + `InstanceService.list/public` (`instanceService.js:213-218`) |
| `getBot(botId)` → config minus secrets, readiness, budget, queue | read | — | `GET /api/bots/:botId` (`botRoutes.js:26-32`), `GET /api/instances` (`routes.js:39`) |
| `createBot(spec)` / `quickCreateBot(form)` / `duplicateBot` | write | admin | `InstanceService.create/quickCreate/duplicate` (`:137, 430, 143`); `botTemplates.buildPlaybook` |
| `updateBotSettings(botId,{enabled,dailyBudgetUsd,jobBudgetUsd})` | write | owner | `PUT /api/bots/:botId/settings` (`botRoutes.js:33-46`) |
| `getPlaybook(botId)` / `listPlaybookVersions` | read | — | primary: `kf_read`, `configVersions.list` (`index.js:2028, 2055`); instance: `config.playbook` |
| `proposePlaybookChange(botId,diff,reason)` → proposalId | write (draft) | — | new; base on `pending_lessons.md` (`index.js:1680`) and `simulations.json` (`instanceService.js:519-546`) |
| `applyPlaybookChange(proposalId)` | write | admin (creator) + regression gate | `writeConfigFile` + snapshot (`index.js:908-916`), `approve_lesson` + `runRegressionGate` (`:2092-2109, 1774`), `InstanceService.approveLesson/update` |
| `restorePlaybookVersion(botId,versionId)` | write | admin | `createConfigSnapshots().restore` (`configSnapshots.js`, REA module) via `kf_restore` (`index.js:2058-2071`) |
| `addOwnerRule(botId,text)` | write | admin/creator | `appendOwnerLesson` (`ownerCommands.js:26-36`), `InstanceService.addOwnerLesson` (`:420`) |
| `listChats(botId,{filter:handoff\|quiet\|all,q,limit,offset})` | read | staff | `GET /api/business/:id/chats` (`businessRoutes.js:81-96`), `GET /api/instances/:id/chats` (`routes.js:71-75`) |
| `getChat(botId,chatId)` → messages, profile, journey, handoff | read | staff | same + `customerLedger.buildRow` (`customerLedger.js:54`, REA module) |
| `proposeReply(botId,chatId,text)` → proposalId (agent) | write (draft) | — | new |
| `sendReply(botId,chatId,text,{approvalId})` | **outbound** | staff (human) or approved proposal; chat must exist; test gate | `POST /api/business/:id/reply` (`businessRoutes.js:141-204`). **Do not** port `send_whatsapp_msg` (any recipient). |
| `pauseChat` / `resumeChat(botId,chatId,reason)` | write | staff | `openHandoff` / `resolve` (`handoff.js:1-31`; `businessRoutes.js:205-224`); `/api/chats/shutdown` (`index.js:1169-1195`); `InstanceService.resume` (`:497`) |
| `assignHandoff(botId,chatId,assignee)` / `listHandoffs(botId)` | write/read | staff (self) / owner | `businessRoutes.js:111-140`; `viewHandoff` |
| `pauseBot` / `resumeBot(botId)` (real kill switch) | write | owner/admin | `BotLanes.setKillswitch` (`instanceService.js:87`), `toggle_gateway_killswitch` (`index.js:3601-3606`). **Replace** the cosmetic `globalAiPaused`. |
| `proposeBroadcast(botId,{recipients,text\|draftMode})` → preview with per-recipient skip reasons and cost estimate | write (draft) | — | logic from `broadcast_send` (`checkupService.js:463-550`), `followupBlocked` (`:8`) |
| `executeBroadcast(proposalId)` | **outbound** | owner + explicit confirm; hard cap and rate | same; add a cap and audit log |
| `setFollowupPolicy(botId,{enabled,delays,max})` | write | owner | `startColdLeadWatcher` constants (`checkupService.js:93-122, 224`). Default **off**, and each send should be proposal-based or opt-in. |
| `getPhoneStatus(botId)` | read | staff | `/api/pair/status` (`index.js:1584`), `InstanceService.public` |
| `startPhone` / `stopPhone(botId)` | write | owner | `InstanceService.start/stop` (`:255-295`); `/api/business/:id/start\|stop` |
| `pairPhone(botId,{method:'qr'\|'code',phone?})` → QR PNG / code | write | owner (admin for a new number) | `GET /api/instances/:id/qr`, `POST /:id/pair` (`routes.js:64-70`; `instanceService.js:296-305`) |
| `configureCloudApi(botId,{phoneNumberId,wabaId,token,appSecret,verifyToken})` | write (secrets) | admin; via vault | `setCloudConnection` (`instanceService.js:222-241`) |
| `setTestMode({enabled,identities[2]})` / `getTestMode()` | write/read | admin | `testModeGate.configure/status` (`testModeGate.js:34-50`) |
| `setAdminNumbers(botId,[digits])` | write | admin | `adminNumbers.savePrimaryNumbers`, `InstanceService.setAdminNumbers` |
| `listCustomers(botId,q)` / `exportCustomers(botId,'csv')` / `syncSheet` | read/write | staff / owner | `index.js:3135-3143`; `customerLedger.toCSV/SheetSync` (REA module); `routes.js:55-59` |
| `editCustomerProfile(botId,chatId,fields)` / `deleteCustomer(botId,chatId,confirm)` | write | owner | `routes.js:78`; `businessRoutes.js:248-282` |
| `backupBot(botId)` | read | owner | `businessRoutes.js:225-247` |
| `importHistory(botId,chatId)` | write | owner | `routes.js:77`; `historyContext.fetchPreviousContext/mergeHistory` |
| `runSimulation(botId,{scenarioId,turns})` → transcript + proposed lessons | paid | admin + budget | `InstanceService.simulate` (`:521`); `liveSimulator.SCENARIOS` (7 scenarios, `liveSimulator.js:21-65`) |
| `runRegression(botId)` | read (zero tokens) | — | `runRegressionGate` (`index.js:1774`) → `tests/test_burmonte_sales.js` |
| `getUsage(botId)` | read | owner | `state.usage`, `BudgetService` status (`budget.js:148-167`), `get_usage` |
| Events (subscribe) | stream | per-tenant | Replace the global `io.emit('memory_data', …)` with scoped events: `message.in`, `message.out`, `handoff.changed`, `phone.status`, `qr`, `budget.warning` |

**Core domain modules to lift almost unchanged:**
- `modules/business/{salesPlaybook,customerJourney,clientResponsePolicy,configSnapshots,customerLedger}.js`
- `modules/handoff/handoff.js`
- `modules/whatsapp/{testModeGate,historyContext,conversationMemory,humanVoice,cloudApiClient}.js`
- `modules/instances/{instanceService,providerPool,botTemplates,branding}.js`
- plus root `customerService.js` and `customerProfile.js`

`primaryBot.js` should become the instance reply strategy: playbook-first prompt, zero-token script, repair pass. Its Burmonte constants (`LINK` regex, "BURMONTE" text, `approvedPricingReply` Starter/Pro/Elite) should move into per-bot config.

---

## 9. Risks, unknowns and bloat

### Risks (static evidence; runtime effect UNVERIFIED unless noted)

1. **The global AI shutdown does nothing.** `globalAiPaused` is set at `index.js:1199, 2003` but no message path reads it (grep: only `index.js:1137, 1149, 1165, 1199-1202, 1952, 2003-2005`). The UI shows "FROZEN" while replies continue. The working stop is `toggle_gateway_killswitch`.
2. **Unapproved outbound:** cold-lead auto follow-ups every 45 s (`checkupService.js:224`), broadcast, hunt, Eden direct-command forwarding (`index.js:3048-3057, 3297-3306`) and `send_whatsapp_msg` to an arbitrary recipient (`index.js:2293-2345`). Only the test-mode gate restrains them. Disabling test mode releases them all.
3. **Hard-coded identities:**
   - The developer LID and a phone number change the system prompt to "creator" mode. **A contact whose name contains "shakir" or "creator" gets the same treatment** (`index.js:944-953`).
   - Rollout exemption (`:2569`), cold-lead skip (`checkupService.js:103`), default creator phone (`adminNumbers.js:75`), default device number (`index.js:2715`) and a hard-coded fallback Deriv link (`index.js:963`).
4. **`cmd:wipe` / `cmd:clear`** delete *all* primary chat memory and handoffs. They are gated to the creator by `index.js:3234`, but irreversible with no backup. They also reassign `userHistories`, so the cold-lead watcher keeps a stale proxy (`index.js:3361` vs `3665`).
5. **Data handling:**
   - The full chat store is broadcast to every admin socket on every save (`index.js:1134`).
   - `chat_memory.json` is rewritten synchronously per message (`:1133`) with no atomic write (instances do use atomic writes).
   - Raw transcript overwrite exists via `chat_write` (`:2077-2090`).
6. **`/api/chats/*` and `/api/primary/*`** are reachable by full clients (owner `*`), not only admins (`accessService.js:8-16, 221-222`).
7. **Ban risk:** an unofficial whatsapp-web.js client with UA spoofing and `AutomationControlled` disabled (`index.js:2846-2860`), pinned to a git commit. The Cloud API path exists but is instances-only.
8. **Secrets hygiene:** `.env.before-production-fix` (mode 600, not opened) sits in the repo root next to `.env`. The copy used for tests excluded it.
9. **Two engines with divergent behaviour.** Example: the primary has no holding message and no local daily budget, and its queues use `dailyCostCap: Infinity`. Fixes in one engine are not shared with the other.
10. **In-memory login sessions** (restart signs out). A single Node process hosts every tenant and app; the docs admit only app-level isolation (`docs/LOCAL_LOGIN_AND_HANDOFF.md:41`).
11. `test_bot_rbac.js` failed in the sanitised copy (cause UNVERIFIED).

### Unknowns / UNVERIFIED

- Exact request/response shapes of `/api/platform/*` and `/api/catalog/*` used by the "Jobs & cost controls" iframe.
- `media.js` internals beyond its header (`media.js:1-25, 174`).
- `hunt_mode.json` exact schema.
- Whether production sets `AI_PROVIDER`, `TEST_MAX_PEOPLE`, `GUARDRAILS_ENABLED`, `HANDOFF_HOLD_MINUTES` or `LINK_AFTER_REPLIES` (`.env` not read).
- Real paid-model behaviour and live WhatsApp delivery (deliberately not exercised).
- REA intake state `blocked`: the reason is not stated in `assimilation.json`. It is presumably the "target tests/approval not run" gate in the engine's limitations ("Target tests, benchmarks, approval and production promotion have not run").

### Drop as bloat (do not port)

- `index.bak_*.js`, `index.js.bak`, `llm.bak_v2.js`, `media.bak_*.js`, `package*.bak_wweb.json`, `knowledge/playbook.bak_pace.md`
- `public/index.{bak_*,broken,pre-redesign}.html`
- `reinstall_*.ps1`, `*.bat`, `shot*.js`, `fix.js`, `patch_single_hub.js`, `update_arch.js`, `build_ui.js`, `hi.txt`, `BURMONTE_Bot_Export.zip`, `*.txt` reports
- `ClientRegistry` + `config/clients.yaml` and `config/limits.yaml` (unused)
- `globalAiPaused` (cosmetic)
- Device switching / `devices.json` (instances supersede it)
- Rollout "Canary/Pilot" modes; judge, nightly promotion and A/B variants (no measured value per `docs/EVOLUTION_LOOP.md:21-28`); context-engine move tagging (extra paid call per reply)
- Hunt-mode "elite closer" prompts (aggressive and Burmonte-specific)
- `cmd:wipe/clear`, `cmd:guardrails` via WhatsApp
- Eden wake-word routing inside the customer bot (Eden should have its own channel)
- Raw `chat_write`
- The Burmonte console's non-WhatsApp tabs: Hermes, Quantgent, Chappa, plugins, "Legacy connections"
- The entire primary-only code path in `index.js`, once Burmonte is migrated to an instance with its knowledge files as `config.playbook` / `businessFacts` and its snapshot history imported

---

## 10. REA 6.5.0 static analysis (`wahgwan-modules-v1`)

Read with `assimilis engine show wahgwan-modules-v1` and the files under `/root/.local/state/assimilis-engine/uid-0/quarantine/wahgwan-modules-v1/`. Not modified.

- **Evidence id:** `ev_ea921ce592b24c88741de9965b414563ceb13d7238911acfb74ecd609e9189d9` (sha256 `0e7905b4dbcf4cad89c436adabd8515b641b616c2e471228d2e63e084037e03f`)
- **Provider:** `rea-javascript-application` v1. Predicate `rea.javascript-application-analysis`, confidence `derived`.
- **Digests:** source `91293fe4…dc4f`, report `8f73fe28…1a42`.
- **Run facts:** `targetExecuted:false`, `productionChanged:false`.
- **Intake state:** `blocked`. Licence ISC (ok), risk 0/100 (green), `scanComplete:true`.
- **Scope:** 24 files (package.json + 23 JS) copied from `modules/{whatsapp,business,handoff,broadcast,instances,gateway,simulation}`. **Not included:** `index.js`, `modules/access/*`, `modules/platform/*`, root modules (`customerService.js`, `llm.js`, …), HTML.
- **Statistics:** 23 parsed, 0 parse failures, 33,979 AST nodes, 306 findings.
- **Inventory graph:** 238 nodes and 355 edges (213 imports, 63 calls, 48 contains, 30 exposes, 1 loads). Coverage `partial`, not truncated.
- **Semantic graph: truncated** (`semantic_graph_node_ceiling` 5,000, `semantic_graph_file_node_ceiling` 1,000).
  - It covers only 6 modules: `customerLedger`, `checkupService`, `customerJourney` and `configSnapshots` each hit the 1,000-node file ceiling; `primaryBot` 661; `clientResponsePolicy` 339.
  - **No semantic/call-flow coverage** for `instanceService`, `providerPool`, `routes`, `sessionManager`, `testModeGate`, `cloudApiClient`, `liveSimulator`, `gatewayEngine`, `handoff`, `salesPlaybook`.
  - Family status: all `partial`; call-flow 356 retained relations with 611 unknown ids; object-flow 1,035 unknowns; 2,206 unknowns overall.
  - Request, event, child-process and configuration families retained 0 relations (not evidence of absence).
- **Useful facts it confirms:**
  - **Endpoints:** 47 endpoint nodes. All `router.*` routes in `modules/instances/routes.js` (the list in §2.2 matches), plus `app.post /webhook/whatsapp/:id` and the `x-hub-signature-256` header read.
  - **Import graph:**
    - `primaryBot.js` → `clientResponsePolicy`, `customerJourney`, `salesPlaybook`, `providerPool`, `conversationMemory`, `humanVoice`.
    - `instanceService.js` → `customerJourney`, `customerLedger`, `gatewayEngine`, `handoff`, `botTemplates`, `branding`, `providerPool`, `liveSimulator`, `cloudApiClient`, `historyContext`, `testModeGate` (external: `whatsapp-web.js`, `events`, `crypto`).
    - `providerPool.js` → `openai`, `@google/generative-ai`, `customerJourney`, `conversationMemory`, `humanVoice`.
    - `checkupService.js` → `customerJourney`, `salesPlaybook`.
    - `customerLedger.js` → `dns`, `net` (SSRF guard for the sheet webhook).
  - **Calls:** `primaryBot.js` → `platform.store.get('jobs')`; `instanceService.js` → `platform.store.put('business-templates')`, `platform.registry.bots.get('business:primary')`.
  - **Unresolved (outside the artefact):** `../../customerService`, `../../customerProfile`, `../platform/{contracts,createPlatform,hermesAdapter}`, `../access/{adminNumbers,ownerCommands,policy}`, `../../llm`, `../../systemCA`, `../../usage_prices.json`, `../../knowledge/burmonte-response-policy.json`. These are exactly the coupling points to cut for an independent Wha Gwan organelle.
  - **Env vars detected:** `BOT_MAX_CONCURRENT`, `BOT_MAX_QUEUE`, `HANDOFF_HOLD_MINUTES`, `PUPPETEER_EXECUTABLE_PATH`, `WHATSAPP_TEST_POLICY_FILE`.
- **REA limitations (verbatim summary):** bindings recovered from inert syntax only; graph coverage incomplete, so unknowns are not absence; nothing executed; static relations don't prove runtime execution; dynamic paths may be unresolved. Fingerprints don't prove behavioural equivalence. A static scan is not a safety certificate.
- **Follow-up:** run a second intake split per directory (e.g. `instances` and `whatsapp` alone) to get under the 1,000-node file ceiling. Separately, include `index.js` + `modules/access` for route/socket coverage. Both are subject to owner authorisation.
