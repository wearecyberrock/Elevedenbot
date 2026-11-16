# VPS agent: roll out "assimilated" OpenCode and Open Design, the live sign-in logo and the model picker (2026-11-14)

**For:** the agent working on the production server (checkout at `/opt/assimilis`).
**Owner request:** do every step below in order and stop at the first one that fails. Then report back with what
passed, what failed and the exact error. Never print secrets, keys or passwords. Git first (AGENTS.md section 5).

## What this release changes
* **Sign-in page:** it fits one screen without scrolling. The logo is the World's live logo
  (`static/brand/assimilis-logo-live.js`), fully automatic: the arms turn into the eye's pixel cloud every few
  seconds. The World's welcome uses the same file.
* **Assimilis World:**
  * "Assimilis" appears beside the top-left icon;
  * conversations have a themed model picker (search, grouped by provider);
  * OpenCode and Open Design are now named "· assimilated", not renamed.
* **OpenCode panel:**
  * a **Full OpenCode** button opens OpenCode's own web app on **port 8443** (owner only, no DNS);
  * a **Models** section: *Use my Assimilis keys*, *Make the chosen model my default*, and the picker option
    *Same as Assimilis chat*.
* **Assimilated layer** (`webui/deployment/assimilated/`): injected by nginx into Open Design and full OpenCode.
  * It follows the Assimilis theme: dark, and light-only apps get a dark rendering.
  * The live logo roams over the app and never blocks clicks.
  * An "· assimilated" chip in the corner hides or shows it.

## 1. Pull
```bash
cd /opt/assimilis && git fetch origin && git merge --ff-only origin/main || git merge --no-edit origin/main
```
Check: `git log --oneline -3` includes the "assimilated" release commit; `git status` is clean.

## 2. Main site nginx (the live file is `/etc/nginx/sites-available/eleveden`)
Merge these changes from `webui/deployment/nginx-site.conf` into the live file by hand. Keep the certbot and
server-only lines, the same way as the previous rollout.
* The `/assimilis-brand/` regex now also allows `.js`: `([a-z0-9-]+\.(?:svg|png|js))$`. The sign-in page loads
  the live-logo script from it.
* Two new locations: `= /assimilis-assimilated.js` and `= /assimilis-assimilated.css`.
* Open Design: replace the live copy of the `/design/` and `/projects/` blocks with the ones in
  `webui/deployment/assimilis-opendesign/nginx-opendesign.conf`. Its `sub_filter` now injects the assimilated layer
  instead of renaming the app to "Assimilis Design". Wherever the live file includes or contains those blocks,
  update them there.

Back up first: `sudo cp -a /etc/nginx/sites-available/eleveden /root/nginx-site.backup-$(date +%Y%m%d-%H%M%S)`.
Then run `sudo nginx -t && sudo systemctl reload nginx`. Restore the backup if `nginx -t` fails.

## 3. Full OpenCode on port 8443
1. Check that OpenCode serves its web app (not only the API) on the socket:
   ```bash
   curl -s http://127.0.0.1:7458/ | head -c 300
   ```
   * Expect HTML that mentions `/assets/`.
   * If it returns JSON or a 404 instead, change the `ExecStart` in
     `webui/deployment/assimilis-code/assimilis-code.service` from `opencode serve` to
     `opencode web --hostname 127.0.0.1 --port 7459` (same flags). Commit that change to `main`, pull, then run
     `sudo bash /opt/assimilis/webui/deployment/assimilis-code/install.sh`. Report which one you needed.
2. Install the site (the steps are also at the top of the file):
   ```bash
   sudo cp /opt/assimilis/webui/deployment/assimilis-code/nginx-opencode-8443.conf /etc/nginx/sites-available/assimilis-code-8443
   ```
   ```bash
   sudo ln -sf /etc/nginx/sites-available/assimilis-code-8443 /etc/nginx/sites-enabled/assimilis-code-8443
   ```
   ```bash
   sudo nginx -t && sudo systemctl reload nginx
   ```
3. Open the firewall:
   ```bash
   sudo ufw allow 8443/tcp
   ```
   If ufw is not used, open 8443 in whatever firewall is. If the hosting provider has a firewall in its panel,
   tell the owner to open TCP 8443 there.
4. Verify:
   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' https://elevedenbot.tech:8443/
   ```
   Expect `302` to `/assimilis-login` without a session. Then ask the owner to open the World, then OpenCode,
   then **Full OpenCode ↗**, signed in. It should show OpenCode's app with the roaming logo and the
   "OpenCode · assimilated" chip. Ask them to send one prompt from there. If OpenCode's own requests get 403,
   check `journalctl -u assimilis-webui-gate -n 50` for `origin_denied`, then the `map` at the top of the 8443
   file.

## 4. Restart the web UI
```bash
sudo systemctl restart assimilis-webui.service
```
It picks up the new routes: `/api/opencode/share-keys`, `/api/opencode/assimilis-model`, and the bridge rule that
allows `PATCH /config` with `{model}` only.

## 5. Verify
1. Signed out, the sign-in page fits the window without scrolling, and the logo turns into the eye every few
   seconds:
   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' https://elevedenbot.tech/assimilis-brand/assimilis-logo-live.js
   ```
   Expect `200`.
2. In the World:
   * "Assimilis" sits beside the top-left icon;
   * the conversation's model button opens a dark searchable list grouped by provider;
   * the OpenCode panel's **Models**, then *Use my Assimilis keys*, lists the shared providers by name only.
3. `https://elevedenbot.tech/design/` shows Open Design in dark, with its own name, the roaming logo and the
   "Open Design · assimilated" chip. Clicking the chip hides the logo.
4. Run the tests:
   ```bash
   cd /opt/assimilis/webui && ./scripts/test.sh tests/test_brand_and_code.py tests/test_world_home.py tests/test_public_help.py -q
   ```
   ```bash
   cd /opt/assimilis/webui && node --test tests/test_assimilis_auth_ui.cjs tests/test_assimilis_help.cjs
   ```

## 6. Report
Append a short status to the end of this file: each step passed or failed, with the error, and anything the owner
must do (such as the provider firewall). Commit it to `main` (docs only) and push.

### Rollout status (2026-11-14 UTC)
* **Step 1 (Pull):** Passed — fast-forwarded `deploy` to `origin/main` (`40c12358`), clean working tree. Applied world-read (`chmod a+r`) permissions to pulled web assets after initial checkout under root `umask` caused a transient `403` on `/assimilis-login`.
* **Step 2 (Main site nginx):** Passed — backed up `/etc/nginx/sites-available/eleveden` to `/root/nginx-site.backup-20261114-142406`, updated `/assimilis-brand/` regex to allow `.js`, added `/assimilis-assimilated.js` and `/assimilis-assimilated.css` locations (Open Design `/design/` and `/projects/` already load directly via `include .../nginx-opendesign.conf`), and verified `nginx -t` + `systemctl reload nginx`.
* **Step 3 (Full OpenCode on port 8443):** Passed — confirmed `http://127.0.0.1:7458/` already serves OpenCode's web app (`/assets/index-pLP2E0sC.js`, `/assets/index-DLiUNAg_.css`), installed `/etc/nginx/sites-available/assimilis-code-8443` + symlink in `sites-enabled`, reloaded nginx, added `ufw allow 8443/tcp` (note `ufw` service is inactive), and verified `curl https://elevedenbot.tech:8443/` returns `302 https://elevedenbot.tech/assimilis-login`.
* **Step 4 (Restart web UI):** Passed — restarted `assimilis-webui.service` (`active (running)`).
* **Step 5 (Verify):** Passed for CLI checks & automated suites:
  * HTTP `200` on `/assimilis-brand/assimilis-logo-live.js`, `/assimilis-assimilated.js`, `/assimilis-assimilated.css`, `/assimilis-login`, `/assimilis-login.css`, `/assimilis-login.js`.
  * `./scripts/test.sh tests/test_brand_and_code.py tests/test_world_home.py tests/test_public_help.py -q`: `46 passed`.
  * `node --test tests/test_assimilis_auth_ui.cjs tests/test_assimilis_help.cjs`: `34/34` passed in `test_assimilis_auth_ui.cjs`, `7/7` test entries (`pass 7, fail 0`) across both suites.
* **Owner actions / manual visual checks:**
  * If using a hosting-provider network firewall outside the VPS, allow inbound **TCP 8443**.
  * Signed-out visual check of `/assimilis-login`, signed-in World checks (top-left "Assimilis", grouped searchable model picker, OpenCode **Models** -> *Use my Assimilis keys*, **Full OpenCode ↗** on `:8443` + one prompt), and `/design/` assimilated dark view + toggle chip.

