# VPS agent: roll out the sign-in, email reset, help AI and privacy release (2026-11-14)

**For:** the agent working on the production server (checkout at `/opt/assimilis`).
**Owner request:** "do all you said". Do every step below in order and stop at the first one that fails. Then
report back with what passed, what failed and the exact error. Never print secrets, keys, codes or passwords.

The release is commit `1b518f75` on `main`, plus the eye indicators in `afd0a20a`. It changes:
* the sign-in page: centred and flat, the animated logo, "Forgot password?" by emailed code, email and privacy
  acceptance at sign-up;
* the accounts service: `controlplane/email_reset.py` and new `/v1/password/forgot`, `/v1/password/reset` and
  `/v1/email` routes;
* the signed-out AI help chat (`webui/api/public_help.py`);
* the privacy, terms and licences page;
* nginx locations: the public `/assimilis-brand/` images, `/assimilis-help-chat`, and rate limits on the reset paths;
* `/assimilis-brand.css`, which now points at `webui/deployment/assimilis-brand.css`.

## Rules
* Git first (AGENTS.md section 5): the server only pulls `main`. Do not edit tracked files on the server.
  * If a fix is needed, commit it to `main` from a checkout and pull again.
  * If the server keeps a local `deploy` branch, fast-forward or merge `origin/main` into it. Never force-reset
    away local commits without telling the owner.
* Back up before you overwrite system files (nginx).
* Do not restart nginx with a config that fails `nginx -t`.

## 1. Pull the release
```bash
cd /opt/assimilis && git fetch origin && git status -sb
```
```bash
cd /opt/assimilis && git merge --ff-only origin/main || git merge --no-edit origin/main
```
Check: `git log --oneline -3` shows `1b518f75` (or a later commit) and `git status` is clean.

## 2. Install the nginx site and reload
Find the live site file. The repository has two variants and you must update the one nginx actually loads:
```bash
ls -l /etc/nginx/sites-enabled/ && grep -l "assimilis-login" /etc/nginx/sites-enabled/* /etc/nginx/conf.d/* 2>/dev/null
```
* If the live file matches `webui/deployment/nginx-site.conf` (it has the `assimilis-help.js` `sub_filter`
  lines), install that one. If it matches `webui/deployment/assimilis-nginx-site.conf`, install that one.
* Compare first: `diff <live file> /opt/assimilis/webui/deployment/<variant>`.
  * Expect only these differences: the new `/assimilis-brand/` and `/assimilis-help-chat` locations, the
    `assimilis_help_chat` zone, the `password/forgot|password/reset` rate-limit regex, and the
    `/assimilis-brand.css` alias.
  * Certbot lines (`ssl_certificate`, `listen 443`) must stay. If the live file has certbot or other
    server-only lines that the repo file lacks, merge by hand and keep them.

```bash
sudo cp -a <live file> /root/nginx-site.backup-$(date +%Y%m%d-%H%M%S)
```
```bash
sudo cp /opt/assimilis/webui/deployment/<variant> <live file> && sudo nginx -t && sudo systemctl reload nginx
```
If `nginx -t` fails, restore the backup immediately and report the error.

## 3. Restart the services that changed
```bash
sudo systemctl restart assimilis-accounts.service assimilis-webui.service
```
```bash
systemctl is-active assimilis-accounts.service assimilis-webui.service assimilis-webui-gate.service
```
Also restart the AssimilisParallel / owner-agent services if they are running, so the system email route
(`send_email` in `controlplane/assimilis_parallel.py`) is current. Find their names with
`systemctl list-units 'assimilis*'`.

## 4. Check the email route for reset codes
The reset code is sent by `LinkService.send_system_email`:
* first through the creator's Gmail, via the Google Bridge (`GOOGLE_BRIDGE_URL` and `GOOGLE_BRIDGE_TOKEN` in the
  creator's tool keys);
* then through the creator's AgentMail inbox (`AGENTMAIL_API_KEY` and `AGENTMAIL_INBOX_ID`).

Confirm that at least one of them is set for the creator. Check names only, never values. If neither is set, tell
the owner to connect Gmail (Google Bridge) or AgentMail in Assimilis; until then, codes are not sent and the
accounts log says "No system email route".

## 5. Verify on the live site (from the server)
1. Public brand image:
   ```bash
   curl -sI https://elevedenbot.tech/assimilis-brand/assimilis-logo-animated.svg | head -1
   ```
   Expect `200`.
2. Signed-out pages:
   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' https://elevedenbot.tech/assimilis-login
   ```
   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' https://elevedenbot.tech/assimilis-privacy
   ```
   Expect `200` for both. The login HTML contains `Forgot password?` and `Assimilis by Agentsar`.
3. Client stylesheet:
   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' https://elevedenbot.tech/assimilis-brand.css
   ```
   Expect `200` (it was 404 after the classic retirement).
4. Help AI:
   ```bash
   curl -s -X POST https://elevedenbot.tech/assimilis-help-chat -H 'Content-Type: application/json' -H 'Origin: https://elevedenbot.tech' -d '{"messages":[{"role":"user","content":"I forgot my password"}]}'
   ```
   Expect `{"reply": "..."}` that mentions "Forgot password". A 503 means no model answered: check
   `journalctl -u assimilis-webui -n 50`.
5. Forgot password (no enumeration):
   ```bash
   curl -s -X POST https://elevedenbot.tech/assimilis-api/v1/password/forgot -H 'Content-Type: application/json' -H 'Origin: https://elevedenbot.tech' -d '{"login":"nobody-here"}'
   ```
   Expect `{"sent": true}`.
6. Full reset test, with the owner's permission only. Create a test client account with an invitation and an
   email the owner controls, then run "Forgot password?" on the sign-in page. Confirm the code arrives, the reset
   works, and old sessions are signed out. Delete or disable the test account afterwards.
7. In a browser, signed out, check that `https://elevedenbot.tech/assimilis-login` shows:
   * the centred page and the animated logo;
   * the help button, which answers as an AI.

## 6. Run the server-only browser tests
These need the puppeteer install under `/opt` and were updated for this release, but could not run in the cloud:
```bash
cd /opt/assimilis/webui && node --test tests/test_assimilis_auth_ui.cjs tests/test_assimilis_help.cjs tests/test_assimilis_recovery.cjs tests/test_assimilis_help_native_chat.cjs
```
Report any failure with its output. Fix it with a commit to `main` if the cause is clear; otherwise report it.

## 7. Earlier pending owner steps (from this session)
* **Assimilis Code (OpenCode) without DNS:** if it is not installed yet, run
  `sudo bash /opt/assimilis/webui/deployment/assimilis-code/install.sh`. Then open Assimilis Code in Assimilis
  World and confirm the panel loads. Connecting a model needs the owner's API key, entered in the panel. Never
  enter it yourself.
* **Milestone tag:** the cloud session could not push tags. Ask the owner which version numbering to use, because
  tags up to `v3.1.0-beta.1` already exist while `VERSION` says `v1.1.0-world`. Tag only after they answer.

## 8. Report
Write a short status at the end of this file: each step passed or failed, with the error, and anything the owner
must do. Commit it to `main` (docs only) and push.

### Rollout status (2026-11-14 UTC)
* **Step 1 (Pull release):** Passed — fast-forwarded `deploy` to `origin/main` (`8bdd578d`). Branch audit confirmed `origin/claude/trusting-heisenberg-7raq3g` is at `8bdd578d` and `origin/review/brand-animations` (`817ee3a7`) remains a separate review branch.
* **Step 2 (Nginx merge & reload):** Passed — backed up `/etc/nginx/sites-available/eleveden` to `/root/nginx-site.backup-20261114-131243`, selectively merged the release rules while preserving existing server-only locations/Certbot directives, and verified `nginx -t` + `systemctl reload nginx`.
* **Step 3 (Restart services):** Passed — restarted `assimilis-accounts.service`, `assimilis-webui.service`, `assimilis-owner-agent.service`, `assimilis-parallel.service`, and `assimilis-wahgwan-link.service` (all `active`).
* **Step 4 (System email route check):** Passed — verified for `SHAKIRCREATOR` under `/var/lib/assimilis-controlplane` that `GOOGLE_BRIDGE_URL` and `GOOGLE_BRIDGE_TOKEN` are set (`AGENTMAIL_API_KEY` and `AGENTMAIL_INBOX_ID` unset).
* **Step 5 (Live endpoint checks):** Passed for CLI checks — HTTP `200` on `/assimilis-brand/assimilis-logo-animated.svg`, `/assimilis-login`, `/assimilis-login.css`, `/assimilis-privacy`, `/assimilis-brand.css`, `POST /assimilis-help-chat`, and `POST /assimilis-api/v1/password/forgot` (`{"sent": true}`). Interactive end-to-end email reset (5.6) and visual signed-out browser check (5.7) await owner action/permission.
* **Step 6 (Server-only Puppeteer + regression tests):** Passed after commit `4e49293f` (adjusted `.check` `min-height: 44px` in `webui/deployment/login.css`, updated `webui/tests/test_assimilis_auth_ui.cjs` for checkbox label target, `Assimilis by Agentsar` footer, and `#show-forgot` tab stop, and updated `webui/tests/test_assimilis_help.cjs` for async `/assimilis-help-chat`):
  * `node --test tests/test_assimilis_auth_ui.cjs tests/test_assimilis_help.cjs tests/test_assimilis_recovery.cjs tests/test_assimilis_help_native_chat.cjs`: `34/34` passed in `test_assimilis_auth_ui.cjs`, `15/15` passed across the other three files.
  * `./scripts/test.sh tests/test_world_home.py tests/test_public_help.py tests/test_brand_and_code.py -q`: `38 passed`.
  * `python3 -m unittest controlplane/tests/test_email_reset.py`: `6 tests OK`.
* **Step 7 (Owner pending items):**
  * **Assimilis Code:** OpenCode `1.19.5` / `assimilis-code.socket` (`active`, unit files match repo) verified working by the owner with its built-in model.
  * **Interactive sign-in:** Verified working by the owner.
  * **Milestone tag:** Owner selected the alpha numbering (`v1.2.0-alpha`); updated `VERSION`/`CHANGELOG.md`, replaced the temporary beta tag, and tagged `v1.2.0-alpha`.

