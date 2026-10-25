# Wha Gwan remaining implementation and release checklist

This is an execution checklist, NOT a readiness declaration. Check a box only after its stated acceptance has real evidence. ACTIVE means a worker owns the implementation, not that it is finished.

Already separately verified: staged dispatch core, encrypted vault/OAuth state, atomic connector lifecycle fencing, and contained agent-loop fixture plumbing. Those are not end-to-end production communication.

## Remaining work packages

- [x] **R01 — Secure broker/account IPC and dedicated non-root lifecycle**
  - State: PASS staged implementation — parent reran restricted disposable units, exact source hashes and cleanup; owner-broker-recovery-verification.json. Production deployment remains R17.
  - Acceptance: Pass the exact account-service restrictions without loosening connect/network policy; scoped authority and cleanup verified.
- [x] **R02 — Real isolated Hermes execution through that broker**
  - State: PASS actual AIAgent fixture integration — two overlapping turns, provider failure and cancellation; run bf1b1bb473b4. Real-provider acceptance remains R18.
  - Acceptance: Two overlapping actual agent turns plus provider failure/cancellation over the exact IPC path; selected key/model/context, no tools or owner fallback.
- [ ] **R03 — Dependency/native runtime provenance and license closure**
  - State: PARTIAL — reduced text artifact verified with no unknown license identities; promotion/distribution not approved. Broader dependencies and final independent review remain open.
  - Acceptance: Required notices and source/binary provenance retained, unknown components excluded or resolved; independent review before promotion.
- [x] **R04 — Private WhatsApp Cloud and Gmail setup screens**
  - State: PASS staged UI — frontend independent review completed; parent browser/backend regressions exited 0. No live authorization or production deployment.
  - Acceptance: Owned-account save/verify/disconnect and OAuth start/complete use real authenticated backend contracts; secrets never returned or stored in browser.
- [x] **R05 — First-party OAuth callback landing**
  - State: PASS staged callback — authenticated completion and security regressions passed. Operator configuration/deployment and real authorization remain separate gates.
  - Acceptance: Strip callback query, verify fresh login/account binding, complete with authenticated same-origin POST; no anonymous exchange/open redirect.
- [ ] **R06 — Original inbox ergonomics and accessible mobile layout**
  - State: PARTIAL — setup/mobile/draft regressions passed; broader inbox integration remains open.
  - Acceptance: Preserve green/dark style, account/bot switching, scoped search, drafts, independent scrolling, keyboard access and reachable composer; real screenshots.
- [ ] **R07 — Staff grants, assignments and human handoff**
  - State: PARTIAL — owner moved this slice from VPS worker t_0bbcb2ef to branch claude/r07-staff-handoff. Staged: assigned human desk reply (idempotent request identity, one recipient per conversation, uncertain-send refusal), last-mile reauthorization of grant/assignment/identity, AI proposals refused during a hold, resolve waits for pending replies and never replays held backlog, owner reassignment and staff reply UI. Fixture/HTTP/browser regressions only; independent review open. F28 staged: wait seconds, eight-minute overdue flag, responded only on provider-accepted human reply. F35 staged on claude/f35-holding: legacy holding template/ref, one per interval, none once a staff reply is pending or confirmed, owner wording/interval/switch. Remaining: F31 linked-phone staff replies (needs R09/R12), verified customer address from inbound routing replacing the first-reply recipient pin.
  - Acceptance: Backend-enforced business/bot grants, atomic claim/reassignment, removal/revocation, human-reply-versus-AI race and resume-without-backlog-replay.
- [ ] **R08 — Bot configuration, approved playbook/version and business controls**
  - State: PARTIAL — branch claude/r08-bot-config (stacked on R07). Staged: owner-only revision-checked playbook drafts with explicit approval/restore (legacy bots read as approved v1), provider/model/enabled/allowance settings, clean disabled clones (no grants/history/drafts/keys), capability reasons that never claim ready, disabled bot stops AI proposals and unsent AI work. Fixture/HTTP/browser regressions only. Remaining: F04 template wizard, F07 logo store, F08 spend reservation (R14), F09 usage/health, F10 run history.
  - Acceptance: Scoped edit/clone/version rules, provider selection and truthful capability states; never clone credentials/history or overwrite approved client behavior.
- [ ] **R09 — Verified WhatsApp and Gmail inbound routing**
  - State: PARTIAL — branch claude/r09-inbound (stacked on R08). Staged WhatsApp Cloud webhook: per-account verify-token challenge and X-Hub-Signature-256 with that account's own app secret (missing secret fails closed), foreign phone-number events ignored, durable per-conversation dedupe, atomic batch with capacity backpressure, verified sender address per conversation (replaces the R07 first-reply pin), recipient-bound monotonic receipts, explicit unsupported media. Not on the public allowlist; no live Meta subscription. Remaining: Gmail mailbox ingress, F31 linked-phone echo (R12).
  - Acceptance: Account-specific challenge/signature or approved mailbox ingress, durable dedupe, wrong-phone/foreign-scope rejection and private customer history.
- [ ] **R10 — Text, images and supported media in one scoped turn**
  - State: PARTIAL — branch claude/r10-media (stacked on R11). Staged: WhatsApp image/PDF/voice metadata kept with its caption as one message; content-addressed tenant blobs (scope + verified SHA-256, never provider ids/paths/URLs); type signature, 16 MiB bound and provider hash checked before keeping; explicit failed/unsupported states; turn_input waits for pending media; scoped sandboxed download route; staged MediaFetcher pinned to Meta's media host. Gate: production sends (R11) and media fetches must go through the runtime egress broker, whose allowlist has only setup probes; adding exact routes needs review. Remaining: voice transcription (F44), PDF/image classification (F45), outbound media.
  - Acceptance: Safe tenant blob identity, bounded type/size, caption/media atomicity, no arbitrary URL/path or cross-sender mutable slot; unsupported media explicit.
- [ ] **R11 — Actual live send coordinator and delivery ledger**
  - State: PARTIAL — branch claude/r11-sender (stacked on F35). Staged SendCoordinator.run_once: lease, vault snapshot, hub last-mile admission, credential-revision recheck, exactly one provider call with the leased recipient/text, settle; never retries; possibly-reached-provider errors settle delivery_unknown and keep the conversation blocked until the owner confirms delivered/not delivered (no resend). Gmail verifies the mailbox identity first and refuses expired grants. Owner recent-sends list with honest statuses. Not started by deployment; no real provider send. Remaining: worker process/supervision, Gmail token refresh, real-account acceptance (R18).
  - Acceptance: Approved immutable recipient/text/account; private lease, last-mile authorization and credential revision; verified receipts; no retry or overtaking uncertain sends.
- [ ] **R12 — Phone/account lifecycle, reconnect and linked-phone support**
  - State: QUEUED — t_229d944c.
  - Acceptance: Scoped start/stop/auth/QR readiness, reviewed isolated bridge and bounded recovery; never reuse client auth, fake QR, or present metadata as connected.
- [ ] **R13 — Customer directory, conversation filters, exports and deletion**
  - State: PARTIAL — branch claude/r13-customers (stacked on R10). Staged owner-only directory from verified ingress (search/paging/account filter, unknown stays unknown), audited checked corrections (name/stage/notes), consistent secret-free JSON export, formula-safe CSV ledger, typed-confirmation local deletion that refuses in-progress/uncertain sends, cancels unstarted ones, removes unreferenced blobs and tombstones event keys against replay, with a local-only disclaimer. Remaining: F21 history import, F41 Sheets/webhook sync, retention schedule (R14).
  - Acceptance: Scoped CRM/search/correction and safe exports/retention, deletion tombstones; source-backed original F01–F64 acceptance stays open until evidenced.
- [ ] **R14 — Consent, provider windows/templates, budgets, fairness and storage bounds**
  - State: PARTIAL — branch claude/r14-policy (stacked on R13). Staged at proposal and last-mile admission: WhatsApp 24-hour customer-service window for verified conversations, tenant-wide pause, Creator-only platform kill switch; owner retention (30-3650 days) purging expired conversations like an owner deletion but never one with a send in progress or uncertain. Remaining: template messages outside the window, inference spend reservation (needs wired inference), consented follow-ups (F53-F55 off), sustained load tests.
  - Acceptance: Global/tenant/account admission limits, pause/kill switches, opted-in follow-ups, pagination/retention and sustained tests; no hidden autonomous spend.
- [ ] **R15 — Independent full security/compatibility review**
  - State: PARTIAL — automated review of R07-R14 found 10 issues, all fixed with regression tests on claude/r15-review-fixes (inbound no longer consumes outbound capacity, hourly inbound bound; owner-confirmed staff reply counts as a response; holds obey policy, never stack and expire; resolve cancels unsent replies; deletion redacts audit rows; window uses provider message time; retention covers lanes without verified ingress; checked facts can be cleared; single-pass directory and debounced search; shared handoff/capacity helpers). An independent human security review and dependency/artifact review remain required before promotion.
  - Acceptance: Review integrated source and artifacts, reproduce/fix findings, rerun final test revision; fixture success is not a security guarantee.
- [ ] **R16 — Backup, migration, restore and rollback**
  - State: QUEUED — t_bbfe033c.
  - Acceptance: Preserve new account/state records; restore in disposable environment, exercise fallback and validate service-unit/network boundaries before cutover.
- [ ] **R17 — Production deployment and repository main publication**
  - State: QUEUED — t_bbfe033c.
  - Acceptance: Only passing approved artifacts; read back exact public assets/auth denials/service health and remote commit; exclude private data and runtime caches.
- [ ] **R18 — Authorized real-account acceptance and final readiness**
  - State: EXTERNAL AUTHORIZATION GATE — t_fc276668.
  - Acceptance: Use the working private setup flow, then approved fresh real text/image/inference/send/receipt/reconnect tests. No borrowed credentials or invented results.

## Original-feature acceptance: F01–F64

Each item below maps to source and an acceptance oracle in ORIGINAL_FEATURE_PARITY.md. Unchecked means full parity acceptance has not been closed; some components already exist or are partially implemented. It does NOT mean every feature is completely absent. Unsafe legacy mechanisms require scoped replacements, not blind copying. Any deferment must be explicit and owner-approved, not silently removed from the product.

- [ ] **F01** — Studio bot cards, avatars/initials, status/counts, Open/Handoffs/Settings: L:modules/access/public/studio.html:69-119
- [ ] **F02** — WhatsApp green/dark, split inbox and navigation assets: L:public/eden/wa-theme.css:1-50; L:public/eden/wa-theme.js:1-43
- [ ] **F03** — Light/dark preference, sign-out, help guide, errors: L:modules/access/public/business.html:20-24; L:modules/access/public/business.html:110-152; L:modules/access/public/business.html:328-357
- [ ] **F04** — Quick-create industry/tone/company/offers/hours/location/logo and optional start: L:modules/instances/public/launch.js:30-80
- [ ] **F05** — Duplicate with clean state, phone/provider overrides: L:modules/instances/instanceService.js:143-197
- [ ] **F06** — Edit playbook, provider/model, prompt, evidence, owner/admin phones: L:modules/instances/public/index.html:249-300; L:modules/instances/routes.js:29-32
- [ ] **F07** — Logo upload/preview and apply company name/photo: L:modules/instances/public/launch.js:86-101; L:modules/instances/instanceService.js:449-470
- [ ] **F08** — Daily/task USD allowance, enabled toggle: L:modules/access/public/bot.html:4-5; L:modules/access/botRoutes.js:33-45
- [ ] **F09** — Provider binding/health/cooldown, tokens and estimated cost: L:modules/instances/public/index.html:249-251; L:modules/instances/instanceService.js:213-216
- [ ] **F10** — Capability/readiness reasons, recent jobs and task entry: L:modules/access/public/bot.html:4-16; L:modules/access/botRoutes.js:26-31
- [ ] **F11** — Team add/remove/restore and owner/staff dashboards: L:modules/access/public/bot.html:6-16; L:modules/access/botRoutes.js:47-67
- [ ] **F12** — Login/password/self-service and role-scoped access: L:modules/access/public/business.html:61-77; L:modules/access/public/business.html:344-368
- [ ] **F13** — Multiple concurrent instance phones: L:modules/instances/instanceService.js:96-109; L:modules/instances/instanceService.js:249-270
- [ ] **F14** — Saved device listing/switch/link-new for primary: L:index.js:3523-3595
- [ ] **F15** — Start/stop saved phone and recovery UI: L:modules/instances/public/index.html:218-219; L:modules/instances/public/index.html:300-302
- [ ] **F16** — QR PNG and phone pairing code with readiness/error: L:modules/instances/routes.js:64-70; L:modules/instances/public/index.html:301-302
- [ ] **F17** — Official Cloud setup, secret-presence flags and webhook help: L:modules/instances/public/index.html:315-355; L:modules/instances/instanceService.js:222-247
- [ ] **F18** — Phone connection states/QR expiry/auth failure: L:modules/instances/instanceService.js:255-266; L:modules/instances/public/index.html:250-302
- [ ] **F19** — Primary reconnect classification/backoff/watchdog: L:modules/whatsapp/sessionManager.js:43-119; L:modules/whatsapp/sessionManager.js:133-174
- [ ] **F20** — Primary periodic session backup and saved history: L:modules/whatsapp/sessionManager.js:184-217
- [ ] **F21** — Existing history import and recent staff resync: L:modules/instances/instanceService.js:331-347; L:modules/instances/instanceService.js:504-516
- [ ] **F22** — Business selector, counts, refresh and transcript hub: L:modules/access/public/business.html:35-37; L:modules/access/public/business.html:154-189
- [ ] **F23** — Chat ID search in business desk: L:modules/access/public/business.html:183-212
- [ ] **F24** — Primary All/Needs human/Quiet/Won filters and name/phone/text query: L:public/index.html:625-633; L:public/index.html:2457-2478
- [ ] **F25** — Recency/preview, browser unread, country/stage badges and chat details: L:public/index.html:1403-1498
- [ ] **F26** — Timestamp/day grouping and message/staff labels: L:public/index.html:1403-1423; L:modules/access/public/business.html:241-254
- [ ] **F27** — Independently scrolling thread/list and composer: L:public/index.html:635-650
- [ ] **F28** — Handoff reasons, waiting/assigned/responded/resolved and overdue timer: L:modules/handoff/handoff.js:1-44
- [ ] **F29** — Claim/reassign staff only within business: L:modules/access/businessRoutes.js:111-139
- [ ] **F30** — Human desk reply pauses automation and prevents concurrent sends: L:modules/access/businessRoutes.js:141-203
- [ ] **F31** — Replies typed on linked phone recognized as staff, bot-echo dedupe: L:modules/instances/instanceService.js:272-284; L:modules/instances/instanceService.js:393-399
- [ ] **F32** — Resolve/resume and resolved archive without replay: L:modules/access/businessRoutes.js:205-223; L:modules/access/public/business.html:306-324
- [ ] **F33** — Quiet/ignored chat and whole-bot shutdown controls: L:index.js:1161-1203; L:index.js:3601-3606
- [ ] **F34** — Human escalation for media, complaints/payment/support; team alert: L:modules/instances/instanceService.js:382-414; L:index.js:3181-3198; L:index.js:3374-3392
- [ ] **F35** — Holding reference/message while staff wait: L:modules/instances/instanceService.js:65-72; L:modules/instances/instanceService.js:366-380
- [ ] **F36** — Scoped backup download incl playbook/chats/handoffs: L:modules/access/businessRoutes.js:225-246
- [ ] **F37** — Typed-confirmation local customer deletion: L:modules/access/businessRoutes.js:248-280
- [ ] **F38** — Customer search/paging/business filter with sourced facts: L:public/customers.html:3-7
- [ ] **F39** — Correct profile fields and earlier-context state: L:modules/instances/public/index.html:304-306; L:modules/instances/instanceService.js:498-515
- [ ] **F40** — Customer ledger rows/counts/stage/last contact/CSV: L:modules/instances/public/launch.js:103-147; L:modules/instances/routes.js:55-56
- [ ] **F41** — Optional Sheets/webhook sync, include-last-messages choice and manual sync: L:modules/instances/public/launch.js:104-136; L:modules/instances/instanceService.js:483-496
- [ ] **F42** — Playbook-first, approved facts/prices, zero-token script/link and journey: L:modules/business/primaryBot.js:51-96; L:modules/business/primaryBot.js:159-169
- [ ] **F43** — Continuation, past-history recall, natural voice and repair: L:modules/business/primaryBot.js:84-104; L:modules/business/primaryBot.js:159-166
- [ ] **F44** — Voice transcription into normal text path: L:media.js:174-215
- [ ] **F45** — Image/PDF normalization and classification; unsupported video/sticker handling: L:media.js:178-188; L:media.js:218-239; L:media.js:297-327
- [ ] **F46** — Receipt flags/duplicate/date/tier, staff confirm/reject; ID document no-store: L:media.js:234-294; L:index.js:2370-2388
- [ ] **F47** — Knowledge file allowlist/editor, config versions/baseline restore: L:index.js:2013-2071
- [ ] **F48** — Analyze/evolve, approve/reject lessons and regression gate: L:index.js:1744-1800; L:index.js:2092-2117
- [ ] **F49** — Scenario simulations, transcript/audit history, proposed lessons: L:modules/instances/instanceService.js:519-556; L:modules/instances/public/index.html:307-310
- [ ] **F50** — Judge/scores, A/B winner promotion and rule recommendation lab: L:index.js:1021-1094; L:index.js:3757-3840
- [ ] **F51** — cmd help/status/learn plus primary maintenance commands: L:modules/access/businessRoutes.js:283-315; L:modules/instances/instanceService.js:310-318
- [ ] **F52** — Admin-number allowlist and global two-identity test gate: L:modules/access/businessRoutes.js:27-62; L:modules/instances/instanceService.js:308-318
- [ ] **F53** — Primary broadcast manual or personalized drafts, selection/quiet-only: L:public/index.html:1009-1053; L:modules/broadcast/checkupService.js:463-550
- [ ] **F54** — Timed cold follow-up and Hunt/check-up initiate: L:modules/broadcast/checkupService.js:88-141; L:modules/broadcast/checkupService.js:224-224; L:modules/broadcast/checkupService.js:291-462
- [ ] **F55** — Primary arbitrary-recipient manual send and bot check-up: L:index.js:2293-2345; L:modules/broadcast/checkupService.js:291-462
- [ ] **F56** — Delivery sent/failed/unknown and recent records: L:modules/instances/instanceService.js:395-417; L:modules/instances/routes.js:71-74
- [ ] **F57** — Queue/cost metrics, per-sender ordering and real gateway killswitch: L:modules/instances/instanceService.js:75-109; L:index.js:3601-3606
- [ ] **F58** — Primary global socket transcript/log/system and raw memory editor: L:index.js:1132-1135; L:index.js:2073-2090; L:index.js:2119-2176
- [ ] **F59** — Eden wake-word/private owner assistant routed through sales phone and loop marker: L:index.js:3288-3331
- [ ] **F60** — Admin scheduler status/manual trigger and periodic judge promotion: L:index.js:77-98; L:index.js:1087-1094; L:modules/platform/hermesScheduler.js:227-250
- [ ] **F61** — Optional audible attention-queue alert and team-alert display: L:public/index.html:402-402; L:public/index.html:1698-1708; L:public/index.html:2515-2546
- [ ] **F62** — Health/diagnostics and SuperPowerSave controls embedded in primary admin console: L:public/index.html:363-398; L:index.js:730-732; L:index.js:764-769; L:index.js:1918-1926
- [ ] **F63** — Optional primary guardrails/rate-limiter/strikes with provider controls: L:public/index.html:448-466; L:index.js:3394-3415; L:index.js:3724-3725
- [ ] **F64** — Primary capped rollout with named canary/pilot help claims: L:index.js:2568-2582; L:public/index.html:3919-3920

## Execution ownership and safety

### t_0bbcb2ef recovery verification (current source, not full parity closure)

- R04/R05: current real temporary HTTPS setup/callback tests pass, including same-account stale-response ordering, fresh canonical identity, one-time OAuth exchange and logout. Private operator-app provision/load and actual disposable nginx query-log suppression tests pass. The nginx snippet is staged only and still requires independent configuration review and ingress-log policy before real authorization; production wiring was not changed.
- R06/R07: 70 serialized browser/gate checks, 146 control-plane tests, 149 hub tests and 28 auth checks pass on the recovered deploy source (backend rerun after fd9dc3c6). Team HTTPS tests now additionally prove transcript-free staff handoff navigation, resolve/archive reopening, grant removal, and a delayed canonical desk response after logout. Dark desktop and 320px screenshots were inspected. Full product parity remains unchecked.
- F32: staged UI now includes Needs human / Resolved archive, preserves correct account/bot selection even without a transcript, and labels resolved waits as ended. Backend future-only/uncertain-lane behavior is unchanged and covered by passing existing suites. No real send/receipt or worker resume is claimed.
- F01–F64: see the current-source verification addendum in ORIGINAL_FEATURE_PARITY.md. Remaining original-feature gaps are explicit, not authorized omissions. Broader configuration/customer UI is currently tested with intercepted API fixtures, not all exercised against actual HTTP.
- Evidence: `04-setup-ui-result.md`, `04-recovery-source.sha256`, `04-recovery-browser-verified.log`, `04-recovery-controlplane-final.log`, `04-recovery-hub-final.log`, `04-recovery-auth.log` in the authorized private build evidence directory. This card is not marked done solely from suite counts. No deployment, account authorization, production restart, billing, commit or publication was performed by this run.

- Broker worker owns runtime/authority/broker implementation; frontend worker owns its named UI assets/browser fixtures only. Shared backend changes remain serialized at integration.
- Downstream full UI integration waits for both broker and frontend review acceptance. Routing, review, deployment and real acceptance remain explicit queue gates.
- No account authorization, existing client session migration, real message send, billing change or owner-key fallback is implied by this checklist.
- Durable board: `wahgwan-release`. Default on new/recovery runs: `gpt-6.1-sol` via `openai-codex`.
- Final READY requires evidence across implementation, authorization, real inference/delivery, isolation, backup/rollback and feature parity—not only green fixture suites.
