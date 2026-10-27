# Hermes handoff: Phase 5 and the simple invite command (from Claude, 2026-10-25)

Shakir approved Phase 5. Work in your own clone on a branch, merge only when every suite passes, and deploy only with `controlplane/deploy_live.sh`. **Never edit `/opt/assimilis` directly.** It is a git checkout on branch `deploy`, and the script refuses to deploy over a dirty tree.

## Status 2026-10-26 01:20 UTC (Claude): linked phones are live
Deployed `f309c3e5`. The `assimilis-wahgwan-link` service is running. See `docs/WAHGWAN_LINKED_PHONES.md`.
Owner decisions (2026-10-25): AI replies are automatic; "hey Eden" approvals happen in the web UI; retire the old bot
only once Wha Gwan is better (chat layout, live chats, hunt mode and profiles are now in Wha Gwan).
Next: Shakir/Jordon link the BURMONTE phone, save a key, switch off old-bot replies for that number, and test.
Still open: media reading, the owner "hey Eden" runtime, Cloud/Gmail activation (B1–B5), campaigns and follow-ups.

## Status 2026-10-25 23:50 UTC (Claude, after Hermes ran out of API credit)
Done and on `main` (`ef44e741`), **not yet deployed** (deploy needs Shakir's go-ahead):
- **0.** Hermes' live-tree edits (resolved handoff archive) are committed. `/opt/assimilis` is clean again.
- **A.** `keygenerate` is done (`controlplane/keygen.py`, plus `#invite=` on the login page).
- **B, broker part.** Broker routes and the server-side bridge, from Hermes' run: see `docs/WAHGWAN_BROKER.md`.
- **Two logins in one browser.** The creator and a client can stay signed in together (this was the 403).
- **deploy_live.sh.** Fixed the fail-open test gate, added a consistent SQLite state backup, and set TMPDIR for the suites.
- `/opt/assimilis-reviews/{broker-completion,browser-session-isolation,release-finishing}` are superseded. Don't merge them.
  `wahgwan_linked.py` in broker-completion is unfinished (1 of 3 tests fails) and was not taken.

Still open: B items 1–5 (egress service, `ASSIMILIS_WAHGWAN_CONNECT`, worker, test allowlist, nginx) and all of C.

## 0. First, clean up the live tree (done)
`/opt/assimilis` has uncommitted edits (resolved-handoff archive) in `webui/deployment/wahgwan.js` and `webui/tests/test_wahgwan_team.cjs`. They are saved on branch `live/wip-2026-10-25-handoff-archive` (`23a432af`).
1. Review and test that branch, then merge it into `main`.
2. Make the live files match `main` again: run `git -C /opt/assimilis status` and only proceed once the edits are in `main`.
3. Deploy with `deploy_live.sh`.

## 1. Read first
- `AUTOMATION_REPORT.md`, `docs/PHASE5_CONNECT_PROPOSAL.md`, `docs/WHATSAPP_CURRENT_STATE.md`
- `docs/langbot-study/` (SPEC, GAP, PROVENANCE). LangBot is a clean-room reference only: never copy its code.
- Test commands: section 2 of `HERMES_NEXT_STEPS.md`, plus `node --test … webui/tests/test_wahgwan_team.cjs`. Use `TMPDIR=/tmp/wg`.

## 2. Task A: simple invite command (small, do it first)
Shakir wants to type something like `keygenerate client burmonte`.
- Add `controlplane/keygen.py` (or a subcommand of `accounts_cli.py`): `keygenerate <client|staff|admin> [business]`.
  - It wraps `Store.issue_invite`, with the default state `/var/lib/assimilis-controlplane`.
  - Run it as `assimilis-account`. The existing CLI defaults to an old staging path, so fix that default or pass `--state`.
  - Output one short line: the invite link `https://elevedenbot.tech/assimilis-login#invite=<token>` and its expiry.
  - The token is printed **to the operator's terminal only**. Never send it over chat or WhatsApp, never log it, never store it unhashed. It is single use, and the default lifetime is 24 hours.
- Make the login page read `#invite=` and prefill the registration form, then clear the hash.
- Optionally add a shell alias `keygenerate` in `/root/.bashrc`, running `runuser -u assimilis-account -- python3 -E -s /opt/assimilis/controlplane/keygen.py "$@"`.
- Tests first: role checks, business required for client and staff, nothing in logs, single use, expiry.
- Already issued: a client invite for `burmonte` in `/var/lib/assimilis-controlplane/invites/burmonte-client.json` (0600, expires 2026-10-28).

## 3. Task B: Phase 5 (approved)
Ready on branch `feat/wahgwan-connect-prep` (`4ac12f98`), **not merged**:
- Broker operations `cloud_send`, `cloud_media_meta`, `cloud_media_download`, `gmail_send`, `gmail_refresh` (12 broker tests).
- nginx snippet `webui/deployment/wahgwan-webhook-locations.conf`, with a real-nginx test.
- Rebase it on `main`, run every suite, then merge.

Still to build (tests first, each slice its own commit):
1. **`assimilis-egress.service`** (new user `assimilis-egress`).
   - It connects into the accounts service with `runtime/authority_ipc.py`. The accounts service keeps `IPAddressDeny=any` and no `connect()`.
   - Grants are spent over that accepted channel. The current RPC lease is 2 s and provider calls need up to 20 s, so add an exchange method with the turn deadline.
2. **Deployment flag `ASSIMILIS_WAHGWAN_CONNECT=1`** in `deployment_app.py`:
   - vault, `ConnectorManager` with the operator OAuth app (`wahgwan_operator_config.load_oauth_app`), and `WhatsAppIngress`;
   - add the webhook and setup routes to the allowlist;
   - also allowlist the staged hub routes the new UI uses (`desk`, `team-members`, `policy`, `customers`, `bots/<id>/config|capability|versions|settings|playbook|approve|clone`, `deliveries`, `system`, `channels`).
3. **Worker:** run `wahgwan_worker.py` with the broker adapter. Run the engine pipeline (`organelle/channels/wahgwan/engine`) on each verified inbound message, then follow its decision:
   - `ai_turn`: the client's own BYOK key only. Never fall back to the owner's key.
   - `not_configured`: alert the owner, never the customer.
   - `command`: run it and audit it (`hub.audit_command`).
   - `confirm_required`: issue a `yes <code>` (`engine.commands.Confirmations`).
   - `owner_turn`: call Assimilis/Hermes and reply with `pipeline.owner_reply`. The status line must show the real provider and model.
4. **Test-mode allowlist:** only Shakir's own number and email can receive anything until he switches it off.
5. **nginx:** add the two `include` lines from the proposal, then `nginx -t` and reload.

## 4. Task C: Shakir's WhatsApp by a NEW QR link (his choice)
- Build a Wha Gwan linked-device service: its own systemd unit, user and session folder under `/var/lib/assimilis-wahgwan-link/`. Use `whatsapp-web.js` (Apache-2.0, already on the server).
- **Never reuse, move or edit the old bot's `sessions/` or `sessions_backup/`.**
- Show the QR in the UI (Phones & mailboxes → private setup for `qr` accounts), or in a root-only terminal command. Shakir scans it once.
- Inbound messages go to the hub (scope from the canonical account), then to the engine pipeline. The owner path works only on his own line and only from his verified number:
  - mapping: `hub.start_number_verification` and `confirm_number`, with the code typed into the logged-in web page;
  - loop guard: drop our own sends (`from_self`, own provider ids, the `Assimilis ·` / `Assimilis error:` markers).
- After he links, Shakir sends `cmdshut` in his self chat so the old bot stops answering there. The old `eleveden` service stays running as the fallback.

## 5. Hard rules (unchanged)
- No `git reset --hard`, `git clean` or force-push.
- Never alter customer data, account or hub databases (except through tested app code, after a state backup), the vault, `sessions/` or `.env`.
- Never print secrets or ask for keys in chat. Secrets are entered only on the private setup screens.
- Identity comes only from the canonical account, or a **verified** number mapped to it. Names, message text and badges grant nothing.
- Customers never reach the owner runtime. Clients use only their own keys.

## 6. Open decisions for Shakir
1. Approve system-changing "hey Eden" requests in the web UI (recommended) or by `yes <code>` in WhatsApp?
2. Should AI replies send automatically, or wait for approval? (The default is approval.)
3. Keep or retire pm2 `eleveden-bot` (`/root/Elevedenbot`, running as root)?
4. Fix the old bot's risks R1 (admin numbers get Hermes tools) and R2 (hard-coded Creator number).
