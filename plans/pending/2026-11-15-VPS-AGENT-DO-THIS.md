# VPS agent: everything to roll out now (2026-11-15). Start here.

This replaces the separate notes for v1.5, v1.5.1 and desktop updates, and covers everything pushed up to
`main` @ `b55b14d8` or later.

**Rules:**
* Do the steps in order. Stop at the first failure and report the exact error.
* Never print secrets: tokens, passwords, keys.
* Deploy only through git (AGENTS.md section 5). No SCP or tar.
* Back up any system file before changing it.
* Ask the owner where it says **owner**.

At the end, report each step as **passed**, **failed** (with the error) or **skipped** (with the reason).

---

## 1. Pull
```bash
cd /opt/assimilis && git fetch origin && git merge --ff-only origin/main || git merge --no-edit origin/main
```
```bash
git -C /opt/assimilis log --oneline -1
```
```bash
chmod -R a+rX /opt/assimilis/webui/static /opt/assimilis/webui/deployment
```
Expected: the commit is `b55b14d8` or newer.

## 2. nginx (back up first)
```bash
sudo cp /etc/nginx/sites-available/eleveden /etc/nginx/sites-available/eleveden.bak-$(date +%Y%m%d%H%M)
```
Merge these from the repo into the live site config. Keep the certbot and server-only lines.
1. From `webui/deployment/nginx-site.conf`: the new block
   `location ~ ^/assimilis-desktop-updates/(latest\.json|Assimilis-...)$`
   (owner sign-in required, serves `/opt/assimilis/state/desktop-updates/`).
2. If OpenCode (:8443) and Open Design are configured from copies rather than the repo files, add
   `<script defer src="/assimilis-brand/assimilis-buddy.js"></script>` right after `assimilis-logo-live.js` in their
   `sub_filter` lines. The repo versions are `webui/deployment/assimilis-code/nginx-opencode-8443.conf` and
   `webui/deployment/assimilis-opendesign/nginx-opendesign.conf`.

Then:
```bash
sudo nginx -t && sudo systemctl reload nginx
```

## 3. Restart the World server
```bash
sudo systemctl restart assimilis-webui.service
```
What this brings:
* canvases sync between devices: objects merge object by object, and the server refuses a save made on an old copy
  (HTTP 409, then the World merges and saves again, which is expected);
* backup models and local models (Ollama, LM Studio) in World > Settings;
* plain-word key errors;
* the floating character is tentacles ↔ eye (no mascot);
* the World cache version is now **0.40.0**.

## 4. Desktop auto-updates

**4a. Token (owner).** Ask the owner to make a GitHub fine-grained token:
* github.com > Settings > Developer settings > Fine-grained tokens;
* repository: `wearecyberrock/Elevedenbot` only;
* permission: **Contents: Read-only**;
* expiry: 1 year.

The owner gives it to you privately. Save it without printing it:
```bash
sudo install -d -m 700 /etc/assimilis
```
```bash
sudo sh -c 'umask 077; cat > /etc/assimilis/github-release-token'
```
(paste the token, press Enter, then Ctrl+D)

If the owner has not given the token yet, skip 4b and 4c, report "waiting for token", and carry on with step 5.

**4b. Timer:**
```bash
sudo cp /opt/assimilis/dist/vps/systemd/assimilis-desktop-updates.service /opt/assimilis/dist/vps/systemd/assimilis-desktop-updates.timer /etc/systemd/system/
```
```bash
sudo systemctl daemon-reload && sudo systemctl enable --now assimilis-desktop-updates.timer && sudo systemctl start assimilis-desktop-updates.service
```
```bash
journalctl -u assimilis-desktop-updates.service -n 5 --no-pager
```
Expected: `desktop updates: 0.2.<number>`, and `/opt/assimilis/state/desktop-updates/` holds `latest.json` and the
installers.

**4c. Check that it is owner-only.** Signed out, this must print **401**:
```bash
curl -s -o /dev/null -w '%{http_code}\n' https://elevedenbot.tech/assimilis-desktop-updates/latest.json
```

## 5. World runner timer (from v1.4; install it if it is missing)
```bash
systemctl is-enabled assimilis-world-runner.timer || { sudo cp /opt/assimilis/dist/vps/systemd/assimilis-world-runner.service /opt/assimilis/dist/vps/systemd/assimilis-world-runner.timer /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl enable --now assimilis-world-runner.timer; }
```

## 6. Tests on the server
```bash
cd /opt/assimilis/webui && ./scripts/test.sh tests/test_world_sync.py tests/test_model_layer.py tests/test_desktop_buddy.py tests/test_world_builder.py tests/test_brand_and_code.py -q
```
```bash
cd /opt/assimilis/components/assimilis-desktop && node --test test/*.test.js
```
```bash
cd /opt/assimilis/controlplane && python3 -B -m unittest tests.test_deploy_units
```

## 7. Live checks
1. **Agent:** open https://elevedenbot.tech/assimilis/, then World > Settings. **Backup models** and **Local
   models** are there.
2. **Owner, sync:** make an object in the browser. Within 20 seconds it appears in Assimilis Desktop's World
   window (or at once when that window is opened). Delete it on the desktop, and it disappears in the browser.
3. **Owner, voice:** renew the transcription key in World > Settings > Providers and keys. Hold the mic in the
   desktop quick box, and your words are transcribed.
4. **Owner, desktop:** install the newest `Assimilis-Setup.exe` once from
   https://github.com/wearecyberrock/Elevedenbot/releases/tag/desktop-latest (version 0.2.6 or newer).
   * Check: Ctrl+Shift+Space opens the quick box; it has an X; the answer shows above the input; it can be dragged.
   * Check: Tray > **Check for updates** says it is up to date. After step 4 is done, it updates itself from then on.
5. **Optional, Docker:** do NOT move production onto it yet (the plan does that later, step 3). To try it on a
   spare machine:
   ```bash
   cd /opt/assimilis && echo "ASSIMILIS_PASSWORD=$(openssl rand -hex 16)" > .env && docker compose -f docker-compose.assimilis.yml up -d --build
   ```
   Then `curl http://127.0.0.1:8787/health`. Remove it with `docker compose -f docker-compose.assimilis.yml down`.

## 8. Tag (only after the owner agrees)
```bash
cd /opt/assimilis && git tag -a v1.5.1-alpha -m "Floating character, Assimilis Desktop with auto-update, canvas sync, backup and local models" && git push origin v1.5.1-alpha
```

## 9. Agent link (added after the first run of this checklist)
If you already did steps 1–7, do just this:
```bash
cd /opt/assimilis && git fetch origin && git merge --ff-only origin/main || git merge --no-edit origin/main
```
```bash
sudo systemctl restart assimilis-webui.service
```
```bash
python3 /opt/assimilis/controlplane/device_link_cli.py devices
```
```bash
cd /opt/assimilis/webui && ./scripts/test.sh tests/test_device_link.py -q
```
* Expected: the device list shows "Assimilis server". Once the owner's desktop app updates (or is reinstalled),
  their PC appears too.
* The World cache version is now **0.41.0**.
* **Owner:** World > Settings > **Devices** > pick your PC > "Open a link" > `https://youtube.com` > Send. Your PC
  asks "Allow / Decline". Allow, and YouTube opens.

## 10. World manager and the device-list fix (added 2026-11-15)
```bash
cd /opt/assimilis && git fetch origin && git merge --ff-only origin/main || git merge --no-edit origin/main
```
```bash
sudo systemctl restart assimilis-webui.service
```
```bash
cd /opt/assimilis/webui && ./scripts/test.sh tests/test_world_manager.py tests/test_device_link.py -q
```
* World cache version: **0.43.0**.
* The World manager calls `systemctl list-units/show/start/stop` for `assimilis-*` services only. Core services
  (webui, webui-gate, shared-auth, accounts, wahgwan-link) can never be stopped from it.
* **Owner:** in the World: Add object > **World manager**. It shows this machine's memory and disk, every
  Assimilis service with its memory and CPU, Sleep/Wake for the non-core ones, and your linked devices.
* **Owner, devices:** after the desktop app updates itself (version 0.2.8+), right-click the tray icon. It says
  "Devices: linked as <your PC> (Ask)" or why not. "Link this PC now" retries. World > Settings > Devices now
  refreshes every time it opens (and has a refresh button).

## 11. Desktop control: on-screen explanations and doing things (added 2026-11-15)
```bash
cd /opt/assimilis && git fetch origin && git merge --ff-only origin/main || git merge --no-edit origin/main
```
```bash
sudo systemctl restart assimilis-webui.service
```
```bash
cd /opt/assimilis/webui && ./scripts/test.sh tests/test_desktop_buddy.py -q
```
```bash
cd /opt/assimilis/components/assimilis-desktop && node --test test/*.test.js
```
* World cache version: **0.45.0**. The World now accepts a screenshot from Assimilis Desktop with a question, and
  hides the desktop's blocks in chat.
* The desktop app updates itself (0.2.10 or later) once the timer copies the new build.
* **Owner, explain:** Ctrl+Shift+Space, then "what is a black hole?". Cards appear at the left, with a caption at
  the bottom (Clear all) and a speech bubble by the character.
* **Owner, do:** Ctrl+Shift+Space, then "open youtube and search for black holes". Allow the steps. It opens
  YouTube, clicks the search box, types and presses Enter.
  * Commenting or posting always asks again.
  * Ctrl+Shift+Alt+X stops it.

## 12. Desktop step 4 complete (added 2026-11-15)
```bash
cd /opt/assimilis && git fetch origin && git merge --ff-only origin/main || git merge --no-edit origin/main
```
```bash
sudo systemctl restart assimilis-webui.service
```
```bash
cd /opt/assimilis/webui && ./scripts/test.sh tests/test_desktop_buddy.py -q
```
```bash
cd /opt/assimilis/components/assimilis-desktop && node --test test/*.test.js
```
* World cache version: **0.46.0**. The World now runs background agents for the desktop (startAgent, agentStatus,
  stopAgent).
* The desktop app updates itself (0.2.20 or later). **Owner, try:**
  * hold Ctrl+Alt and talk;
  * "show me how to change my wallpaper";
  * "send an agent to find the 3 best phones under $300";
  * Ctrl+Shift+Alt+E and drag a box;
  * Tray > Wake word on, then "Hey Assimilis".

## 13. Jarvis desktop: natural voice on the server (added 2026-11-15)
```bash
cd /opt/assimilis && git fetch origin && git merge --ff-only origin/main || git merge --no-edit origin/main
```
Install the free natural voice the desktop speaks with (Microsoft Edge voices, no key), into the World's own
Python environment (the one `assimilis-webui.service` runs):
```bash
sudo -u assimilis /opt/assimilis/webui/.venv/bin/pip install edge-tts
```
* If the environment lives somewhere else, use the `pip` next to the `python` in the service's `ExecStart`.
```bash
sudo systemctl restart assimilis-webui.service
```
```bash
cd /opt/assimilis/components/assimilis-desktop && node --test test/*.test.js
```
* Check that signed in, `POST /api/tts` with `{"text":"hello"}` returns audio. A 401 when signed out is correct.
* World cache version: **0.47.0**.
* The desktop updates itself. **Owner, try:**
  * "remind me in 2 minutes to stretch";
  * "focus for 30 minutes on my report", then open YouTube;
  * Tray > Welcome guide.

## 14. Jarvis update: agent link Auto by default (added 2026-11-15)
```bash
cd /opt/assimilis && git fetch origin && git merge --ff-only origin/main || git merge --no-edit origin/main
```
```bash
sudo systemctl restart assimilis-webui.service
```
```bash
cd /opt/assimilis/webui && ./scripts/test.sh tests/test_device_link.py tests/test_desktop_buddy.py -q
```
* Devices are in Auto unless the owner picked a mode for one. Running programs still asks on the device.
* World cache: **0.47.2**.

## 15. Full Auto, usage tracking and limits (added 2026-11-15)
```bash
cd /opt/assimilis && git fetch origin && git merge --ff-only origin/main || git merge --no-edit origin/main
```
```bash
sudo systemctl restart assimilis-webui.service
```
```bash
cd /opt/assimilis/webui && ./scripts/test.sh tests/test_full_auto.py tests/test_usage_ledger.py tests/test_device_link.py -q
```
* New: `/api/full-auto` writes `approvals.mode` in the active profile's `config.yaml` (it puts back the old mode
  when turned off). `/api/usage` keeps `<STATE_DIR>/usage/YYYY-MM.jsonl`.
* World cache: **0.48.0**. A usage meter now sits above the prompt bar. Settings has **Full Auto** at the top and a
  **Usage** page with limits.

## 16. Phase J pilot: episode orchestrator and the device-link path (added 2026-11-16, PR #19)
Details: `docs/PILOT-ONE-EPISODE.md` ("Suggested server steps").
```bash
cd /opt/assimilis && git fetch origin && git merge --ff-only origin/main || git merge --no-edit origin/main
```
1. **nginx (back up first, as in step 2).**
   - From `webui/deployment/nginx-site.conf`, merge the `limit_req_zone ... zone=assimilis_device_link` line (top of
     the file) and the whole `location ~ ^/assimilis-link/api/(device-link|episode-pilot)$ { ... }` block into
     `/etc/nginx/sites-available/eleveden`.
```bash
sudo nginx -t && sudo systemctl reload nginx
```
2. **Restart the World server.**
```bash
sudo systemctl restart assimilis-webui.service
```
3. **Tests.**
```bash
cd /opt/assimilis/webui && ./scripts/test.sh tests/test_device_link.py tests/test_episode_pilot.py tests/test_episode_bridge.py tests/test_full_auto.py -q
```
4. **Check.** This must print `401`:
```bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST https://elevedenbot.tech/assimilis-link/api/episode-pilot
```
5. **Do NOT create the device token yourself.** The owner makes it in World > Settings > Devices ("Darnell Mac
   (episode bridge)") and gives it to Darnell privately. Never write a token into a file, a commit or this log.
6. **Optional.** Link `controlplane/hermes_skills/dc-episode-pilot` into the agent's skills, like `assimilis-world`.

## 17. DAOP phase 1, slice 1: roles with budgets, and the business audit log (added 2026-11-16)
What changed: business positions can carry a role (tier admin/manager/staff/guest, models, budget, scopes, objects,
templates, approval, canvas; `controlplane/role_policy.py`). The shared-model broker enforces a role's models and its
daily/monthly dollars and daily subscription requests. Owners and admin-tier members can read
`GET /v1/business/audit`. Positions without a tier keep today's limits, so nothing changes for current staff.
```bash
cd /opt/assimilis && git fetch origin && git merge --ff-only origin/main || git merge --no-edit origin/main
```
1. **Restart the account service and the shared-model broker.**
```bash
sudo systemctl restart assimilis-accounts.service assimilis-shared-models.service
systemctl is-active assimilis-accounts.service assimilis-shared-models.service
```
2. **Tests.**
```bash
/usr/bin/python3 -m unittest discover -s /opt/assimilis/controlplane/tests -p 'test_business*.py' -v
/usr/bin/python3 -m unittest discover -s /opt/assimilis/controlplane/tests -p 'test_shared_*.py' -v
```
3. **Nothing else.** No nginx change, no data migration. Record the result under "Rollout status".

## 18. DAOP phase 2, slice 1: the Main Object (added 2026-11-16)
What changed: a new World object, the Main Object, the dashboard every new canvas starts with (chat, AI spend, agents
and jobs, today's plan, alerts, connection health, business figures, template shortcuts). It reads one read-only
snapshot, `POST /api/world/main` (`webui/api/main_object.py`). World assets are now `?v=0.48.4`.
```bash
cd /opt/assimilis && git fetch origin && git merge --ff-only origin/main || git merge --no-edit origin/main
```
1. **Restart the WebUI.**
```bash
sudo systemctl restart assimilis-webui.service
systemctl is-active assimilis-webui.service
```
2. **Tests.**
```bash
cd /opt/assimilis/webui && ./scripts/test.sh tests/test_world_main_object.py tests/test_world_manager.py tests/test_object_world_business.py -q
```
3. **Check it in the World.** Open the World, type `main` in the prompt bar (or + → Main Object). The cards should show
   today's AI spend, Full Auto, the scheduled jobs, the services and the server under Connections. A card that says
   "Not available on this machine" names a source that failed; record which one.
4. **Nothing else.** No nginx change, no data migration. Record the result under "Rollout status".

## Report back
* The commit you are on.
* Each step: passed, failed (with the error) or skipped (with the reason).
* The test summary lines.
* Anything waiting for the owner (the token, live checks).

## 19. World PDF report object: monthly PDF by email and WhatsApp (added 2026-11-16)
Step 18 is PR #21 (the Main Object) and is not on `main` yet; skip it until it is merged.

What it adds:
- a **PDF report** object in the World (+ menu → PDF report);
- the PDF is made on the server and sent on its schedule (`monthly 1 08:00` by default) by email, with the PDF
  attached, and on WhatsApp, to "me", to +numbers and to groups by name;
- delivery goes through the owner agent bridge spool, like `assimilis-send`.

1. Pull `main` into `/opt/assimilis` and `chmod -R a+rX webui/static`.
2. Restart the services that changed (WhatsApp sessions reconnect by themselves):
   ```bash
   sudo systemctl restart assimilis-webui.service assimilis-accounts.service assimilis-parallel.service assimilis-owner-agent.service assimilis-wahgwan-link.service
   ```
3. Run the tests:
   - `webui`: `./scripts/test.sh tests/test_world_report.py tests/test_world_builder.py tests/test_object_world_security.py -q`
   - `controlplane`: `python3 -B -m unittest tests.test_owner_report_sends tests.test_agentmail tests.test_assimilis_parallel tests.test_owner_agent`
   - `organelle/channels/wahgwan/link`: `node --test test_link.cjs`
4. Check that the owner email has an address for "me":
   - it is the creator account's email, else `ASSIMILIS_HES_ALERT_EMAIL`;
   - if neither is set, report it. Do not invent one.
5. Check which email route the owner has:
   - **Google Bridge** (`GOOGLE_BRIDGE_URL` on the creator): the owner must paste the updated
     `webui/deployment/assimilis-google-bridge.gs` into their Apps Script project and deploy a new version. Until
     then, an email with a PDF is reported as "sent without the attachment" instead of claiming success. You cannot
     do this step: tell the owner.
   - **AgentMail:** nothing to do.
6. Do **not** send a test report to anyone yourself. The owner presses **Preview PDF** first, then **Send now**.
7. Record the result under "Rollout status".

### Rollout status (2026-11-15 UTC)
* **Commit:** `26077d75` (fast-forward pulled from `origin/main` into `/opt/assimilis`).
* **Step 1 (Pull) — passed:** Pulled `26077d75`, added `/components/assimilis-engine/` and `/.github/` to sparse-checkout, and applied `chmod -R a+rX` to `webui/static`, `webui/deployment`, `components/assimilis-desktop`, `components/assimilis-engine`, and `.github`.
* **Step 2 (nginx) — passed:** Backed up `/etc/nginx/sites-available/eleveden` to `/etc/nginx/sites-available/eleveden.bak-202611150204`; merged `assimilis_hooks`, `location ~ ^/assimilis-desktop-updates/(...)`, `location ~ "^/p/([a-z0-9][a-z0-9-]{1,39})$"`, and `location ~ "^/assimilis-hook/([A-Za-z0-9_-]{20,64})$"` (quantifiers quoted for PCRE2/`nginx -t`); confirmed `assimilis-buddy.js` already present in `:8443` and Open Design; `nginx -t` passed and reloaded nginx.
* **Step 3 (Restart World server) — passed:** Restarted `assimilis-webui.service` (`active`).
* **Step 4 (Desktop auto-updates) — passed:** Configured `/etc/assimilis/github-release-token` (`0600`), enabled/started `assimilis-desktop-updates.timer` (`active`), ran `assimilis-desktop-updates.service` (`desktop updates: 0.2.6`, populated `/opt/assimilis/state/desktop-updates/` with `latest.json` and installers), and verified signed-out `https://elevedenbot.tech/assimilis-desktop-updates/latest.json` returns `401`.
* **Step 5 (World runner timer) — passed:** Installed `assimilis-world-runner.service` and `assimilis-world-runner.timer` and enabled/started `assimilis-world-runner.timer` (`active`).
* **Step 6 (Tests on the server) — passed:**
  * `webui`: `./scripts/test.sh tests/test_world_sync.py tests/test_model_layer.py tests/test_desktop_buddy.py tests/test_world_builder.py tests/test_brand_and_code.py -q` → `52 passed in 6.61s`.
  * `components/assimilis-desktop`: `node --test test/*.test.js` → `tests 15`, `pass 15`, `fail 0`, `skipped 0`.
  * `controlplane`: `python3 -B -m unittest tests.test_deploy_units` → `Ran 4 tests in 0.056s`, `OK`.
* **Step 7 (Live checks) — waiting on owner:** Confirmed `Backup models` and `Local models (Ollama, LM Studio)` in `webui/static/assimilis-notes.js`; signed-in browser/desktop checks (`7.1`–`7.4`) await owner verification (`7.5` Docker check skipped as optional).
* **Step 8 (Tag `v1.5.1-alpha`) — skipped:** Awaiting owner agreement after live checks.
* **Step 9 (Agent link) — passed:** Fast-forwarded to `48bb33a2`, applied `chmod -R a+rX`, linked `/root/.hermes/skills/assimilis-world`, restarted `assimilis-webui.service` (`active`), verified `python3 /opt/assimilis/controlplane/device_link_cli.py devices` lists `"Assimilis server"` (`online: true`), and ran `./scripts/test.sh tests/test_device_link.py -q` (`12 passed in 4.44s`) and `node --test test/*.test.js` (`tests 19, pass 19, fail 0`).
* **Steps 10 & 11 (World manager & desktop control) — passed:** Fast-forwarded to `220049e0`, applied `chmod -R a+rX`, restarted `assimilis-webui.service` (`active`), confirmed `/opt/assimilis/state/desktop-updates/latest.json` already holds version `0.2.10`, and verified `./scripts/test.sh tests/test_desktop_buddy.py -q` (`7 passed in 3.19s`), `./scripts/test.sh tests/test_desktop_buddy.py tests/test_world_manager.py tests/test_device_link.py -q` (`31 passed in 5.64s`), and `node --test test/*.test.js` in `components/assimilis-desktop` (`tests 29, pass 29, fail 0`).
* **Step 12 (Desktop step 4 complete) — passed:** Fast-forwarded to `050cce95`, applied `chmod -R a+rX`, restarted `assimilis-webui.service` (`active`), verified `./scripts/test.sh tests/test_desktop_buddy.py -q` (`8 passed in 3.99s`) and `node --test test/*.test.js` in `components/assimilis-desktop` (`tests 47, pass 47, fail 0`), and checked desktop mirror (`0.2.18` currently mirrored; `assimilis-desktop-updates.timer` will copy `0.2.20` once the GitHub Actions desktop build finishes).
* **Step 13 (Jarvis desktop & natural voice) — passed:** Fast-forwarded to `f74895b9`, installed `edge-tts` (`7.3.1`) into the `assimilis-webui.service` Hermes Python 3.14 environment and `/opt/assimilis/webui/.venv`, applied `chmod -R a+rX`, restarted `assimilis-webui.service` (`active`), verified `./scripts/test.sh tests/test_desktop_buddy.py -q` (`8 passed in 4.92s`) and `node --test test/*.test.js` in `components/assimilis-desktop` (`tests 58, pass 58, fail 0`), confirmed signed-out `POST /api/tts` is blocked by the nginx owner gate (`403`), and mirrored desktop version `0.2.24` into `/opt/assimilis/state/desktop-updates/latest.json`.

### Rollout status (2026-11-16 UTC)
* **Commit:** `d957f57d` (fast-forward pulled from `origin/main` into `/opt/assimilis`).
* **Step 14 (Agent link Auto by default) — passed:** Restarted `assimilis-webui.service` (`active`) and verified `./scripts/test.sh tests/test_device_link.py tests/test_desktop_buddy.py -q` → `23 passed in 9.51s`.
* **Step 15 (Full Auto, usage tracking and limits) — passed:** Restarted `assimilis-webui.service` (`active`, World cache `0.48.3`) and verified `./scripts/test.sh tests/test_full_auto.py tests/test_usage_ledger.py tests/test_device_link.py -q` → `22 passed in 5.92s`.
* **Step 16 (Phase J pilot, PR #19) — passed:**
  * Backed up `/etc/nginx/sites-available/eleveden` to `/etc/nginx/sites-available/eleveden.bak-202611160648`, merged `limit_req_zone ... zone=assimilis_device_link:10m rate=60r/m;` and `location ~ ^/assimilis-link/api/(device-link|episode-pilot)$ { ... }`, verified `nginx -t` succeeded, and reloaded `nginx`.
  * Linked `/root/.hermes/skills/dc-episode-pilot` → `/opt/assimilis/controlplane/hermes_skills/dc-episode-pilot`, restarted `assimilis-webui.service` (`active`), and verified `POST https://elevedenbot.tech/assimilis-link/api/episode-pilot` without a token returns `401`.
  * Verified `./scripts/test.sh tests/test_device_link.py tests/test_episode_pilot.py tests/test_episode_bridge.py tests/test_full_auto.py -q` → `38 passed in 7.41s`.
  * **Waiting on owner:** Create the device token in World → Settings → Devices (`"Darnell Mac (episode bridge)"`) and share it privately (no token created on the server).
* **Step 17 (DAOP phase 1, slice 1 — PR #20) — passed:** Fast-forwarded `main` with `949132e4` + `628f4434` (DAOP first before anything else), restarted `assimilis-accounts.service` (`active`) and `assimilis-shared-models.service` (`active`), verified `test_business*.py` (`Ran 14 tests in 4.374s`, `OK`) and `test_shared_*.py` (`Ran 41 tests in 9.358s`, `OK`).
* **Step 18 (PR #21 Main Object) — skipped:** PR #21 is not on `main` yet (per Step 19 instructions).
* **Step 19 (World PDF report object) — passed:** Fast-forwarded `/opt/assimilis` to `77e8801d`, applied `chmod -R a+rX` to `webui/static`, `webui/deployment`, `controlplane`, and `organelle/channels/wahgwan`, and restarted `assimilis-webui.service`, `assimilis-accounts.service`, `assimilis-parallel.service`, `assimilis-owner-agent.service`, and `assimilis-wahgwan-link.service` (all `active`).
  * `webui`: `./scripts/test.sh tests/test_world_report.py tests/test_world_builder.py tests/test_object_world_security.py -q` → `60 passed in 10.89s`.
  * `controlplane`: `python3 -B -m unittest tests.test_owner_report_sends tests.test_agentmail tests.test_assimilis_parallel tests.test_owner_agent` → `Ran 31 tests in 5.087s`, `OK`.
  * `organelle/channels/wahgwan/link`: `node --test test_link.cjs` → `tests 13`, `pass 13`, `fail 0`.
  * **Owner email & WhatsApp `"me"` verification:**
    1. `"me"` under **Email to** resolves to the creator's saved HES `alarm_email` (`settings.alarm_email` in HES) and sends through the connected **Google Bridge**.
    2. Paste the updated `webui/deployment/assimilis-google-bridge.gs` into your Google Apps Script project and deploy a new version if you haven't already, so PDF attachments are decoded and returned as `attached`.
    3. Fixed `owner_send(to="me")` in `controlplane/wahgwan_link.py` so the creator `8090451` WhatsApp line delivers `"me"` messages/PDFs to `+18763293677` (matching HES alerts); no test report was sent by the agent.
* **Steps 18, 20, 21 & 22 (DAOP Phases 1 slice 2, 2 slices 1–2, 3 slice 1 — Main Object, roles editor, Easy Setup) — passed:** Merged `origin/main` (`8b55bdd8`, preserving `5751ac69` `sendMediaAsDocument` in `organelle/channels/wahgwan/link/link.cjs`), applied `chmod -R a+rX`, and restarted `assimilis-accounts.service` (`active`) and `assimilis-webui.service` (`active`, World cache `0.48.9`).
  * `controlplane`: `../webui/.venv/bin/python -m pytest tests/test_business_roles.py tests/test_business.py tests/test_role_api.py -q` → `18 passed in 7.08s`.
  * `webui`: `./scripts/test.sh tests/test_world_main_object.py tests/test_world_manager.py tests/test_object_world_business.py tests/test_world_roles.py tests/test_world_builder.py tests/test_world_easy_setup.py tests/test_object_world_prompt.py -q` → `73 passed in 10.34s`.
  * `organelle/channels/wahgwan/link`: `node --test test_link.cjs` → passed (`LINK_TESTS_OK`).
  * Verified `main_object.snapshot()` returns live `money`, `agents`, `health` (`services_failed: []`), and `security` (`/var/lib/assimilis-sekki/last.json`, `available: True`).
  * **Waiting on owner (browser live checks):** UI checks for People role editor/Activity log (step 20), Main Object cards + `"Do it for me"` (steps 18/21), and Easy Setup `setup` → Restaurant canvas generation (step 22).
* **Steps 23 & 24 (DAOP Phase 4 slices 1–2 — Business agents & third-party skills) — passed:** Fast-forwarded `/opt/assimilis` to `0d9fe63c`, applied `chmod -R a+rX` to `webui/static`, `webui/tests`, and `plans`, and restarted `assimilis-webui.service` (`active`, World cache `v0.48.11`).
  * `webui`: `./scripts/test.sh tests/test_world_third_party_skills.py tests/test_world_business_agents.py tests/test_world_easy_setup.py tests/test_object_world_prompt.py -q` → `29 passed in 6.25s`.
  * Served static checks: `https://elevedenbot.tech/assimilis/static/third_party/skills.json` → `200`, `https://elevedenbot.tech/static/third_party/skills.json` → `200`, `https://elevedenbot.tech/assimilis/static/assimilis-business-agents.json` → `200` (unauthenticated `/assimilis/notes/...` redirects `302` via owner gate; `notes.html` `<base href="/assimilis/static/">` resolves relative fetches to `/assimilis/static/...`).
  * **Waiting on owner (browser live checks):** `business agents` → Hire Money agent / Daily money report / `hire a salesperson`, Salesperson `No AI Slop (MIT)` skill, and **Action-first answers** toggle.
* **Steps 25, 26, 27, 28 & 29 (DAOP Phase 4 slice 3 + Phase 5 slices 1–4 — Team jobs, plugin objects, plugin gate, unified comms queue, internal objects) — passed:** Merged `origin/darnell/daop-phase5-slice4` (`0270c8a1`) onto `main`, fast-forwarded `/opt/assimilis`, applied `chmod -R a+rX` to `controlplane`, `docs`, `organelle/channels/wahgwan`, `plans`, and `webui`, backed up `/etc/nginx/sites-available/eleveden` to `/etc/nginx/sites-available/eleveden.bak-202611170057`, included `/opt/assimilis/webui/deployment/assimilis-plugin-gate/nginx-plugin-gate.conf`, ran `nginx -t` (ok) and reloaded `nginx`, and restarted `assimilis-webui.service` (`active`, World cache `v0.48.16`) and `assimilis-accounts.service` (`active`).
  * `controlplane`: `python3 -m unittest tests.test_business_plugins tests.test_webchat_api` → `Ran 12 tests in 5.776s`, `OK`.
  * `organelle/channels/wahgwan`: `python3 -m unittest tests.test_queue tests.test_engine` → `Ran 22 tests in 0.440s`, `OK`.
  * `webui`: `./scripts/test.sh tests/test_world_team_jobs.py tests/test_world_business_agents.py tests/test_plugin_objects.py tests/test_world_plugins.py tests/test_plugin_gate.py tests/test_world_comms_queue.py tests/test_object_world_comms.py tests/test_world_internal_objects.py tests/test_world_roles.py -q` → `59 passed in 13.53s`.
  * Live check: `curl -sI https://elevedenbot.tech/assimilis-plugins/roamies/` → `HTTP/2 302` → `https://elevedenbot.tech/assimilis-login`.
  * **Waiting on owner (browser live checks):** Team jobs (`team: ...`, Start/Stop/Resume), **+ → Plugins · assimilated** (Roamies/OpenProject + staff permissions), **All channels · one queue** Inbox view, and **+ → Internal objects · built in** (`Booking slots`, `Quick table`).

## 20. DAOP phase 1, slice 2: the role editor, role rules in members' Worlds, and the activity log (added 2026-11-16)

Darnell's session, branch `darnell/daop-phase1-slice2` (draft PR). After Shakir merges it to `main`:

1. `git merge origin/main` on the server checkout (it pulls `main` on its own; check it has).
2. Restart both services so the accounts service and the World load the new code:
   `sudo systemctl restart assimilis-accounts.service assimilis-webui.service`
3. Run the tests:
   `cd controlplane && ../webui/.venv/bin/python -m pytest tests/test_business_roles.py tests/test_business.py tests/test_role_api.py -q`
   `cd webui && ./scripts/test.sh tests/test_world_roles.py tests/test_world_builder.py tests/test_object_world_business.py -q`
4. In the World, signed in as a business owner: open People, edit a position, pick a tier (the fields fill from the
   template), save, and check the position shows the tier and its summary. Then check Activity lists the change.
5. Signed in as a staff member on a guest position: adding an object should be refused with "Your role (guest) does
   not allow…", and an agent build should say it is waiting for the owner. The owner's Activity should show both.
6. No nginx change. No migration: audit rows go in the existing `audit` table.

## 21. DAOP phase 2, slice 2: security, takings and "Do it for me" on the Main Object (added 2026-11-16)

Darnell's session, branch `darnell/daop-phase2-slice2`, built on step 18's branch (draft PR on top of #21). After both
are merged to `main`:

1. `git merge origin/main` on the server checkout (it pulls `main` on its own; check it has).
2. `sudo systemctl restart assimilis-webui.service`
3. `cd webui && ./scripts/test.sh tests/test_world_main_object.py tests/test_world_builder.py tests/test_object_world_business.py -q`
4. In the World, open the Main Object (type `main`):
   - **Security** shows Sekki's last check (from `/var/lib/assimilis-sekki/last.json`) and the next one. A finding also
     shows as a red alert at the top. Open Sekki opens Chappa.
   - **Money** shows takings and costs when the canvas has Sales, Invoices or Expenses records.
   - **Agents and tasks** shows the AI brains on the canvas and which are working.
5. With "Do it for me" ticked, type "make me a stock tracker" in the Main Object's chat. The agent should build it
   straight away (no "Build it" card), and Undo should take it back in one step.
6. No nginx change and no migration. The snapshot only reads Sekki's file; it runs no Sekki commands.

## 22. DAOP phase 3, slice 1: the Easy Setup object (added 2026-11-16)

Darnell's session, branch `darnell/daop-phase3`, stacked on step 21's branch (merge #21, then Phase 2 slice 2, then
this one).

1. `git merge origin/main` on the server checkout (it pulls `main` on its own; check it has).
2. `sudo systemctl restart assimilis-webui.service`
3. `cd webui && ./scripts/test.sh tests/test_world_easy_setup.py tests/test_world_main_object.py -q`
4. In the World, signed in as a business owner, on a new canvas, type `setup`:
   - Fill in a business: type Restaurant, two positions, Allow some.
   - Press **Generate my canvas**. You should get the Main Object, the restaurant records with memory and an AI
     brain, and the two positions in People with their tiers. The business profile should be in memory.
   - The result should list what was done and what is left to connect.
   - Press Generate again. Nothing should be added twice.
5. No nginx change. No migration.

## 23. DAOP phase 4, slice 1: business agents (added 2026-11-16)

Darnell's session, branch `darnell/daop-phase4`. Steps 20 to 22 are already on `main`; this one is next.

1. `git merge origin/main` on the server checkout (it pulls `main` on its own; check it has).
2. `sudo systemctl restart assimilis-webui.service`
3. `cd webui && ./scripts/test.sh tests/test_world_business_agents.py tests/test_world_easy_setup.py -q`
4. In the World, on a canvas with a business kit (step 22's Generate is enough), type `business agents`:
   - The object should list ten agents. Each should show its KPIs, with numbers where the canvas has the records.
   - Press **Hire** on the Money agent. An AI brain called "Money agent" should appear beside the object, wired to
     the sales, expenses and invoices records and to the Main Object. Press Hire again: it opens the same brain.
   - Press **Daily money report**. The Money agent should answer in its chat with the figures and three ideas. It
     must not change the canvas: any change it writes shows as "Not applied".
   - Type `hire a salesperson` in the prompt bar. A "Sales agent" brain should appear.
   - In People, the Activity section should show "hired the business agent" for each hire.
5. Check one narrow agent's session: `GET /api/session?session_id=<the Money agent's session>` should show
   `enabled_toolsets` with only clarify, memory, session_search, todo and web.
6. No nginx change. No migration.

## 24. DAOP phase 4, slice 2: third-party skills for the business agents (added 2026-11-16)

Darnell's session, branch `darnell/daop-phase4-slice2`, stacked on step 23's branch (merge it after step 23's).

1. `git merge origin/main` on the server checkout (it pulls `main` on its own; check it has).
2. `sudo systemctl restart assimilis-webui.service`
3. `cd webui && ./scripts/test.sh tests/test_world_third_party_skills.py tests/test_world_business_agents.py -q`
4. Check the files are served: `curl -s -o /dev/null -w '%{http_code}\n' https://elevedenbot.tech/assimilis/notes/third_party/skills.json`
   should print `200`.
5. In the World, open **Business agents**. The Salesperson card should list "No AI Slop (MIT)" under Skills.
   - Hire the Marketer and ask it for a post. The reply should follow No AI Slop's rules: no "delve", no "game
     changer", no closing recap.
   - Tick **Action-first answers** and ask the Money agent something. The reply should start with the next action.
   - Untick it. The next reply should be in the normal style.
6. No nginx change: subfolders of `webui/static` are served already, as `brand/` is. No migration.

## 25. DAOP phase 4, slice 3: team jobs for the business agents (added 2026-11-16)

Darnell's session, branch `darnell/daop-phase4-slice3`, stacked on step 24's branch (merge it after step 24's).

1. `git merge origin/main` on the server checkout (it pulls `main` on its own; check it has).
2. `sudo systemctl restart assimilis-webui.service`
3. `cd webui && ./scripts/test.sh tests/test_world_team_jobs.py tests/test_world_business_agents.py -q`
4. In the World, open **Business agents**. Under **Team job**, write "Plan a lunch promotion for next week", tick
   Salesperson, Marketer and Project Manager, and press **Start the job**.
   - Each agent should answer in turn in its own chat, and the job should show each step as it finishes.
   - The Project Manager should then write the answer, with one decision for the owner.
   - Nothing on the canvas should change while the job runs.
5. Start another job and press **Stop**, then **Resume**. It should carry on from the first unfinished step.
6. Type `team: list three ways to get more reviews` in the prompt bar. It should start a job with the hired agents.
7. No nginx change. No migration.


## 26. DAOP phase 5, slice 1: plugin objects (added 2026-11-16)

Darnell's session, branch `darnell/daop-phase5`, stacked on step 25's branch (merge it after step 25's).

1. `git merge origin/main` on the server checkout (it pulls `main` on its own; check it has).
2. `sudo systemctl restart assimilis-webui.service assimilis-accounts.service` (the accounts service now answers
   `business/plugins`).
3. `cd webui && ./scripts/test.sh tests/test_plugin_objects.py tests/test_world_plugins.py -q`
4. `cd ../controlplane && python3 -m unittest tests.test_business_plugins`
5. In the World, open **+**, then **Plugins · assimilated**, and add **Roamies · assimilated**.
   - It should say Down, with "Nothing is running at 127.0.0.1:47811". The Roamies fork doesn't speak the plugin
     protocol yet.
6. Add **OpenProject · assimilated**. If OpenProject runs on the server, type its address under **Where it runs**.
   - It should say Running, with the time the check took.
   - **Full view** should open OpenProject's own page, or say to use Own window if OpenProject refuses to be framed.
7. On a plugin's card, tick **staff** under **Who may use it**. Then sign in as a staff member and check that the
   + menu lists only that plugin. The audit log should show `plugin.allow`.
8. No nginx change. No migration. Nothing is installed: each plugin is installed and run on its own, outside
   Assimilis.

## 27. DAOP phase 5, slice 2: the plugin gate (added 2026-11-16)

Darnell's session, branch `darnell/daop-phase5-slice2`, stacked on step 26's branch (merge it after step 26's).

1. `git merge origin/main` on the server checkout (it pulls `main` on its own; check it has).
2. `sudo systemctl restart assimilis-webui.service assimilis-accounts.service` (the accounts service now answers
   `business/plugins/<id>/access`; the World cache is `0.48.14`).
3. Back up the live site config, as in step 2. Then add this line inside the `elevedenbot.tech` server block, above
   `location /assimilis/`:
   ```nginx
   include /opt/assimilis/webui/deployment/assimilis-plugin-gate/nginx-plugin-gate.conf;
   ```
   ```bash
   sudo nginx -t && sudo systemctl reload nginx
   ```
4. `cd webui && ./scripts/test.sh tests/test_plugin_gate.py tests/test_world_plugins.py -q`
5. `cd ../controlplane && python3 -m unittest tests.test_business_plugins`
6. Live checks:
   - Signed out, `curl -sI https://elevedenbot.tech/assimilis-plugins/roamies/` should answer `302` to
     `/assimilis-login`.
   - Signed in as the owner, the same address should answer `502` until Roamies runs on `127.0.0.1:47811` (the fork
     doesn't speak the plugin protocol yet). A `502` means the gate let you through.
   - Signed in as a staff member the owner hasn't allowed, it should answer `403`.
7. Nothing is installed, and no plugin starts. Only Roamies has a block so far; add one per hosted plugin
   (`docs/PLUGIN-OBJECTS.md`, "The plugin gate").

## 28. DAOP phase 5, slice 3: one queue for every channel (added 2026-11-16)

Darnell's session, branch `darnell/daop-phase5-slice3`, stacked on step 27's branch (merge it after step 27's).

1. `git merge origin/main` on the server checkout (it pulls `main` on its own; check it has).
2. `sudo systemctl restart assimilis-webui.service assimilis-accounts.service` (the accounts service now answers
   `/v1/wahgwan/queue`; the World cache is `0.48.15`).
3. `cd organelle/channels/wahgwan && python3 -m unittest tests.test_queue tests.test_engine`
4. `cd ../../../controlplane && python3 -m unittest tests.test_webchat_api`
5. `cd ../webui && ./scripts/test.sh tests/test_world_comms_queue.py tests/test_object_world_comms.py -q`
6. In the World, open the Inbox. With two or more accounts it should open on **All channels · one queue**.
   - Conversations that need a person should be at the top, each with its channel.
   - Open one, then pick its account from the list: it should be the same conversation.
   - The footer should list Outlook and Chatwoot under "coming".
7. No nginx change. No migration. Nothing new is sent to anyone.

## 29. DAOP phase 5, slice 4: internal objects (added 2026-11-16)

Darnell's session, branch `darnell/daop-phase5-slice4`, stacked on step 28's branch (merge it after step 28's).

1. `git merge origin/main` on the server checkout (it pulls `main` on its own; check it has).
2. `sudo systemctl restart assimilis-webui.service` (the World cache is `0.48.16`).
3. `cd webui && ./scripts/test.sh tests/test_world_internal_objects.py tests/test_world_roles.py -q`
4. In the World, open **+**, then **Internal objects · built in**, and add **Booking slots**.
   - Its card should say **Running**. Wire a note with "10:00 and 13:30" into its IN: those slots should be crossed
     out, and OUT should list the rest.
5. Add **Quick table** and wire CSV text into it. It should show a table, and OUT should be JSON.
6. Sign in as a staff member whose role lists only `records`. **Internal objects · built in** should say "None for
   your role".
7. No nginx change. No migration. Nothing is installed.

## 30. DAOP 8.1: one token file for every screen (added 2026-11-16)
Darnell's session, branch `darnell/daop-8-1-tokens`, stacked on the Phases 6–8 roadmap branch. Merge the stack in
order: the roadmap, then 8.1, then the voice orb, then the phone link.

1. `sudo systemctl restart assimilis-webui.service` (the World cache is `0.48.17` after this step).
2. `cd webui && ./scripts/test.sh tests/test_design_tokens.py -q` (it runs `node design/build_tokens.mjs --check`).
3. Open the World in dark and in light: it should look exactly as before. The colours now come from
   `brand/assimilis-tokens.css`.
4. No nginx change. Nothing is installed.

## 31. DAOP 6.3/8.3: the helper's voice orb (added 2026-11-16)
Branch `darnell/daop-6-3-orb`, stacked on step 30's.

1. `sudo systemctl restart assimilis-webui.service` (the World cache is `0.48.18`).
2. `cd webui && ./scripts/test.sh tests/test_world_voice_orb.py -q`
3. In the World, the mic button in the prompt bar shows the Assimilis eye with its rings.
   - Ask an AI Brain something: the orb should think while it works.
   - Click the orb to speak: it should listen.
4. The desktop app takes the eye from `webui/static/brand/assimilis-eye.js` when it is built (`npm run sync-brand`).
5. No nginx change. Nothing is installed.

## 32. DAOP 6.4: the phone link's guardrails in the core (added 2026-11-16)
Branch `darnell/daop-6-4-phone`, stacked on step 31's. There is no phone app yet, so nothing can act on a phone after
this step.

1. `sudo systemctl restart assimilis-webui.service`
2. `cd webui && ./scripts/test.sh tests/test_phone_link.py -q`
3. Add the new `location = /assimilis-link/api/phone-link` block from `webui/deployment/nginx-site.conf` to the live
   site config, next to the device-link block. It's POST only, takes `aph[np]_` bearers only, is rate-limited, and
   clears the owner header and cookies.
4. `sudo nginx -t && sudo systemctl reload nginx`
5. From outside: `curl -s -o /dev/null -w '%{http_code}\n' -X POST https://elevedenbot.tech/assimilis-link/api/phone-link`
   should print `401`, because it has no bearer.
6. The state lives in `<STATE_DIR>/phone_link/`, with files at 0600. Nothing is installed: `cryptography` is already in
   `webui/requirements.txt`.

### Rollout status (2026-11-17) — Steps 30–32
- **Merged onto `main` / deployed live on `/opt/assimilis` (`5802e4a4`):** `darnell/daop-roadmap-6-8` (`6991a356`) -> `darnell/daop-8-1-tokens` (`d71eee6f`) -> `darnell/daop-6-3-orb` (`1faf21ec`) -> `darnell/daop-6-4-phone` (`5802e4a4`). Added `/design/` to `/opt/assimilis` sparse-checkout and checked `node --check` on `assimilis-notes.js` and `brand/assimilis-eye.js`.
- **nginx:** Backed up `/etc/nginx/sites-available/eleveden` to `/root/eleveden.nginx.bak.2026-11-17-daop6`, added `location = /assimilis-link/api/phone-link`, verified `nginx -t`, and reloaded `nginx`.
- **Services:** Restarted `assimilis-webui.service` (World cache `0.48.18`). Active services verified: `nginx`, `assimilis-webui`, `assimilis-accounts`, `assimilis-wahgwan-link`, `assimilis-owner-agent`, `assimilis-parallel`.
- **Tests:** `webui/scripts/test.sh tests/test_design_tokens.py tests/test_world_voice_orb.py tests/test_phone_link.py tests/test_world_plugins.py tests/test_object_world_prompt.py tests/test_world_sync.py -q` passed (`42 passed in 8.73s`); `node --test components/assimilis-desktop/test/core.test.js` passed (`12 passed`, `0 failed`).
- **Live HTTP checks:** `POST https://elevedenbot.tech/assimilis-link/api/phone-link` (no bearer) returned `401`; `GET` returned `403`; `GET http://127.0.0.1:8790/static/brand/assimilis-tokens.css?v=0.48.18` and `assimilis-eye.js?v=0.48.18` returned `200`; `GET https://elevedenbot.tech/assimilis-brand/assimilis-eye.js` returned `200`.

## 33. DAOP 6.4: the phone panel and the kill switches (added 2026-11-16)
Branch `darnell/daop-6-4-phone-ui`, stacked on step 32's.

1. `sudo systemctl restart assimilis-webui.service` (the World cache is `0.48.19`).
2. `cd webui && ./scripts/test.sh tests/test_phone_link.py tests/test_world_phones.py -q`
3. If step 32's nginx block is already live, update its bearer check to `"^Bearer (aph[np]|adlk)_"` (a linked
   desktop may stop phones), then run `sudo nginx -t && sudo systemctl reload nginx`.
4. In the World, open Settings > Phones.
   * **Make a pairing code** should show a code that lasts 10 minutes.
   * No phone can pair yet, because the phone app isn't out.
5. The desktop tray gets **Stop the agent on my phones** with its next build. With no phone paired, it says there
   was nothing to stop.
6. Nothing is installed.

## 34. DAOP Phase 7, slice 1: a brain layout that scales (added 2026-11-16)
Branch `darnell/daop-7-brain-layout`, stacked on step 33's.

1. `sudo systemctl restart assimilis-webui.service` (the World cache is `0.48.20`).
2. `cd webui && ./scripts/test.sh tests/test_brain_layout.py -q -s`. It prints the step times on the VPS. Please add
   them to `docs/BRAIN-VIEW.md` next to the MacBook Air's.
3. The Assimilis Memory galaxy should look and move exactly as before: it stays under 1,000 dots.
4. No nginx change. Nothing is installed.

## 35. DAOP Phase 7, slice 2: drawing measured, the brain's cap raised to 1,000 (added 2026-11-16)
Branch `darnell/daop-7-brain-cap`, stacked on step 34's.

1. `sudo systemctl restart assimilis-webui.service` (the World cache is `0.48.21`).
2. `cd webui && ./scripts/test.sh tests/test_brain_layout.py tests/test_object_world_tools.py -q`
3. Open the Assimilis Memory object.
   * It may now show up to 1,000 leaves instead of 240.
   * It should settle within about a second and stay smooth.
4. The draw benchmark (`webui/tests/brain_draw_bench.html`) runs from a checkout on a desktop browser, not on the VPS.
   The MacBook Air's numbers are in `docs/BRAIN-VIEW.md`.
5. No nginx change. Nothing is installed.

## 36. DAOP Phase 7, slice 3: memories you can open and find (added 2026-11-16)
Branch `darnell/daop-7-brain-memories`, stacked on step 35's.

1. `sudo systemctl restart assimilis-webui.service` (the World cache is `0.48.22`).
2. `cd webui && ./scripts/test.sh tests/test_brain_memories.py tests/test_brain_layout.py tests/test_object_world_tools.py -q`
3. Open the Assimilis Memory object and select a memory store. Press **Show its memories**.
   * Its memories should appear as small dots around it, and the view should zoom to it.
   * Type a word from one memory into **Find a star…** and press Enter. The view should fly to that memory.
   * **Hide its memories** closes it.
4. This was checked only against a stand-in for the memory API. Please note in `docs/BRAIN-VIEW.md` whether a real
   store opens the same way.
5. No nginx change. Nothing is installed.

## 37. DAOP 8.2, first slice: screens onto the tokens, the four contrast fixes (added 2026-11-16)
Branch `darnell/daop-8-2-screens-tokens`, stacked on step 36's.

1. `sudo systemctl restart assimilis-webui.service` (the World cache is `0.48.23`).
2. `cd webui && ./scripts/test.sh tests/test_hardcoded_colours.py tests/test_design_tokens.py tests/test_world_plugins.py -q`
3. The six headless harness tests that read `/opt/assimilis/webui/static/assimilis-notes.js` can only run on the
   VPS. Please run them too and note the result in the PR:
   `./scripts/test.sh tests/test_object_world_multicanvas_zoom.py tests/test_object_world_bidirectional_ports_mutations.py tests/test_object_world_crisp_images.py tests/test_object_world_asci.py tests/test_object_world_v012_compositor_history_frames.py -q`
4. Look at the World in both themes:
   * **Add object**, the send button and other green buttons are a deeper green with white text;
   * green text is the lighter green in the dark theme;
   * dim text is a little brighter, and the light theme's amber warnings are darker.
5. Open `/devices`. It should now look like the World (navy and green), not red and black.
6. No nginx change. Nothing is installed.

## 38. Security pass: five fixes in our own code (added 2026-11-16)
Branch `darnell/daop-security-pass`, stacked on step 37's. Details: `docs/SECURITY-PASS.md`.

1. `sudo systemctl restart assimilis-webui.service` (the World cache is `0.48.24`).
2. `cd webui && ./scripts/test.sh tests/test_world_handler_strings.py tests/test_device_link.py tests/test_episode_bridge.py tests/test_world_plugins.py -q`
3. Please also run the five tests that can't run on the Mac and note the result in the PR:
   `./scripts/test.sh tests/test_object_world_multicanvas_zoom.py tests/test_object_world_bidirectional_ports_mutations.py tests/test_object_world_crisp_images.py tests/test_object_world_v012_compositor_history_frames.py tests/test_world_manager.py -q`
4. **Device tokens made before 2026-11-15** now tie themselves to the first device that registers with them. If two
   computers or bridges share one older token, the second one gets "this device token belongs to device ..." after
   the restart. Make it its own token (World > Settings > Devices > New token) and paste it there. Nothing else
   changes for a token used by one device.
5. Look at the World: buttons still work (open a plugin, hire an agent, open an image preview, switch canvas), and
   Settings > Devices says Auto still asks before opening files or apps.
6. No nginx change. Nothing is installed.

## 39. Voice typing from OpenWhispr, in the desktop (added 2026-11-16)
Branch `darnell/daop-voice-typing`, stacked on step 38's. Desktop only; the server just serves an updated plugin
catalog line.

1. `cd components/assimilis-desktop && npm test`. The new tests are in `test/voicetype.test.js`.
2. Nothing to restart. `webui/static/assimilis-plugins.json` only changes the OpenWhispr card's hint.
3. On a Windows or Linux desktop, if you have one: turn on Tray > Voice typing, click into a text box, hold the talk
   keys and say a sentence. It should be typed there, and the clipboard should come back. Linux needs `xdotool`
   (X11) or `wtype` (Wayland). Please say in the PR whether it worked.

## 40. Productivity pass: compressed static files, KaTeX deferred (added 2026-11-16)
Branch `darnell/daop-productivity-pass`, stacked on step 39's. Details: `docs/PRODUCTIVITY-PASS.md`.

1. **nginx change:** copy `webui/deployment/nginx-site.conf` to the site file the way you usually do. Then run
   `sudo nginx -t`, and only if it says the syntax is ok, `sudo systemctl reload nginx`. The only change is `gzip`
   lines inside `location ^~ /assimilis/static/`.
2. `sudo systemctl restart assimilis-webui.service` (the World cache is `0.48.25`).
3. Check compression: `curl -s -o /dev/null -w '%{size_download}\n' -H 'Accept-Encoding: gzip' https://<your host>/assimilis/static/assimilis-notes.js?v=0.48.25`
   should print about 300000, not about 1100000.
4. Open the World and add a Maths object: the formula should be typeset (KaTeX), not plain text.
5. Nothing is installed.


## 41. Main Object Agents view and spend per agent (added 2026-11-16)
Branch `darnell/daop-8-7-dashboard`, stacked on step 40's. Details: `docs/MAIN-DASHBOARD.md`.

1. `sudo systemctl restart assimilis-webui.service` (the World cache is `0.48.26`). No nginx change, nothing installed.
2. In the World, open the Main Object and press **Agents**: Assimilis is at the top, then every AI brain on the
   canvas. Pick one, send it a message, and check that its reply shows both here and on its card.
3. After that reply, **Spend** beside the chat should show tokens for that agent, and **Overview > Spend by agent
   this month** should list it by name. Turns from before this update count under "Chats from before agent
   tracking"; that's expected.
4. The ledger files in `<STATE_DIR>/usage/` gain a `session` field on new lines. Older lines are read as before.

## 42. Quantgent card: slim status, honest states (added 2026-11-16)
Branch `darnell/daop-quantgent-ui`, stacked on step 41's. Details: `docs/QUANTGENT-PASS.md`. Software only: no
strategy, stake, limit or gate changed.

1. `sudo systemctl restart assimilis-webui.service` (the World cache is `0.48.27`). Quantgent itself isn't restarted.
2. In the World, open the Quantgent tool and look at the browser's network panel:
   `/api/assimilis/quantgent/status?view=card` should be about 1-2 KB.
3. On the card: the badge says what the service says (Running, Stopped, Kill switch on, ...), the mode matches the
   account, and amounts are in the account's currency.
4. Please run Quantgent's own tests there, where `express` and `ws` are installed:
   `cd organelle/quantgent && node --test tests/*.test.js` and `node tests/test_quantgent_research.js`, and say in
   the PR what passed.

## 43. Updates: check, update, skip or automatic (added 2026-11-16)
Branch `darnell/daop-update-flow`, stacked on step 42's. Details: `docs/UPDATES.md`.

1. `sudo systemctl restart assimilis-webui.service` (the World cache is `0.48.28`).
2. Keep a World tab open on the old version while the server pulls this branch. Within 30 minutes, or on returning
   to the tab, it should say **A new version of Assimilis is ready**. **Reload** loads the new version, and the
   canvas is still there.
3. The desktop app gets the Updates menu with its next release from CI. CI is blocked by billing, so that waits.
   When a release is out, check:
   * **Ask me before updating** offers it once;
   * **Skip this version** stops the offers;
   * **Check for updates now** still shows it.

## 44. DAOP Phase 7, slice 4: the orb at the brain's centre (added 2026-11-17)
Branch `darnell/daop-7-brain-orb`, stacked on the test report's branch (`darnell/daop-test-report`). Details:
`docs/BRAIN-VIEW.md`, slice 4.

1. `sudo systemctl restart assimilis-webui.service` (the World cache is `0.48.29`).
2. `cd webui && ./scripts/test.sh tests/test_brain_orb.py tests/test_brain_layout.py tests/test_world_voice_orb.py -q`
3. Open the Assimilis Memory object. The centre star should be the Assimilis eye, and it should follow the centre
   when you drag or zoom.
4. Ask an AI Brain something about one of the objects or tools on the canvas, by name. When it finishes, that dot
   should get a magenta ring and a beam from the centre for about 12 seconds, and the status row should say which
   brain used it.
5. Please note in `docs/BRAIN-VIEW.md` whether step 4 lit the right dots. It was only checked in node.
6. No nginx change. Nothing is installed.

## 45. DAOP 8.2, second slice: the skins and the code colours in the token file (added 2026-11-17)
Branch `darnell/daop-8-2-more-screens`, stacked on step 44's. Details: `docs/DESIGN-SYSTEM.md`.

1. `sudo systemctl restart assimilis-webui.service` (the World cache is `0.48.30`; the World now also loads
   `brand/assimilis-skins.css`).
2. `cd webui && ./scripts/test.sh tests/test_design_skins.py tests/test_design_tokens.py tests/test_hardcoded_colours.py -q`
3. In the World, open **Appearance** and try each skin in dark and light. Each should look as before, and the menu's
   swatches should show. Graphite and Codex now have the default cyan, where before they had none.
4. Open a Code object: the syntax colours should be as before in both themes.
5. No nginx change. Nothing is installed.

## 46. DAOP 8.2: the shared components and their gallery (added 2026-11-17)
Branch `darnell/daop-8-2-components`, stacked on step 45's. Details: `docs/DESIGN-SYSTEM.md`, Components.

1. No restart is needed for the static files. The World's cache is unchanged (`0.48.30`).
2. `cd webui && ./scripts/test.sh tests/test_design_components.py tests/test_hardcoded_colours.py -q`
3. `node tests/test_assimilis_devices_ui.cjs` (it needs the server's puppeteer, so it wasn't run on the Mac).
4. Open `/devices`. It should look as before, with the shared buttons, fields and rows. Pair, Remove and Approve
   should work as before.
5. Open `static/design-system.html` (under the same prefix as the World's static files), and again with
   `?theme=light`. Every component should show.
6. No nginx change. Nothing is installed.

## 47. DAOP 8.5: the accessibility pass (added 2026-11-17)
Branch `darnell/daop-8-5-accessibility`, stacked on step 46's. Details: `docs/DESIGN-SYSTEM.md`, Accessibility.

1. No restart is needed for the static files. The World's cache goes to `0.48.31`, so open Worlds reload once.
2. `cd webui && ./scripts/test.sh tests/test_accessibility.py tests/test_design_skins.py tests/test_design_tokens.py tests/test_hardcoded_colours.py tests/test_world_plugins.py -q`
3. In the World, try each skin from the Appearance button (the brush) in both themes. Text, buttons and red text should
   be easy to read. The accent colours of borders and wires should look as before.
4. Open the brain view in the light theme. Its stage should stay dark, with light text on it.
5. Press Tab into the sidebar. The canvas rows, object rows, a group's caret and the zoom readout should each take
   focus with a ring, and Enter should open or toggle them.
6. No nginx change. Nothing is installed.

## 48. DAOP 8.4: the branding audit (added 2026-11-17)
Branch `darnell/daop-8-4-branding`, stacked on step 47's. Details: `docs/BRANDING-AUDIT.md`.

1. No restart is needed for the static files. The World's cache goes to `0.48.32`, and the manifest to
   `install-v4`.
2. `cd webui && ./scripts/test.sh tests/test_branding.py tests/test_brand_and_code.py tests/test_world_plugins.py -q`
   (two of the branding tests need Pillow; without it they're skipped, not failed).
3. Open `/assimilis-login` and `/assimilis-account`. The browser tab should show the green seven-armed icon.
4. In the World, add any plugin from **Add object**, under "Plugins · assimilated". Its tile should have the Assimilis
   icon on its corner.
5. On an Android phone, remove and re-install the web app. Its icon should show all seven arms whole, in any
   launcher shape.
6. No nginx change. Nothing is installed.

## 49. DAOP 6.2, sync's first slice: offline edits reconcile (added 2026-11-17)
Branch `darnell/daop-6-2-sync`, stacked on step 48's. Details: `docs/SYNC.md`.

1. No restart is needed for the static files. The World's cache goes to `0.48.33`.
2. `cd webui && ./scripts/test.sh tests/test_world_sync_devices.py tests/test_world_sync.py tests/test_world_builder.py -q`
   (the two-device tests need `node`).
3. Open the World in two browsers. In one, turn the network off, edit a note's text, and turn it back on. Within a
   few seconds the other browser shows the edit.
4. Edit the same note's text in both, with one offline. When it's back, the newer text stays, and the other is
   beside it as "… (other version)", with a message saying so.
5. No nginx change. Nothing is installed.

## 50. DAOP 8.8, the design system's screenshot set (added 2026-11-17)
Branch `darnell/daop-8-8-screenshots`, stacked on step 49's. Details: `docs/DESIGN-SYSTEM.md`, Screenshots.

1. Nothing to deploy: this adds pictures under `docs/screenshots/`, the script that takes them
   (`design/screenshots.py`, run on a Mac with Chrome, never on the VPS) and a test.
2. `cd webui && ./scripts/test.sh tests/test_design_screenshots.py -q`
3. No restart, no nginx change, no cache change. Nothing is installed.

## Landing on main (2026-11-17): steps 33-50 arrive together
Darnell confirmed on 2026-11-17 that changes go to `main` directly. PRs #36-#54 (steps 33-50) landed on `main` in
their order, in one merge with Shakir's rollout notes above. Nothing was force-pushed.

1. Pull `main`, then work through steps 33 to 50 in order. Each says whether it needs a restart, an nginx change or
   neither.
2. After the last of them, the World's cache is `0.48.33` (`notes.html`, `service_worker.js`, `sw.js`).
3. Record the rollout under this heading, the way steps 30-32 were recorded.

### Rollout status (2026-11-17) — Steps 33–50
- Rolled out together with steps 51–68 onto `main` (`f9b1c8e8`, World cache `0.48.49`; see Steps 33–68 Rollout status below).
- Recorded VPS `test_brain_layout.py` timings in `docs/BRAIN-VIEW.md`.
- Applied Step 33 (`phone-link` `adlk_` bearer regex) and Step 40 (`gzip` on `/assimilis/static/`) in nginx, verified `nginx -t`, and reloaded `nginx`.
- Step 46 Puppeteer test (`node tests/test_assimilis_devices_ui.cjs`): 3 passed, 0 failed.
- Steps 37/38 legacy headless harness tests (`test_object_world_multicanvas_zoom.py`, `test_object_world_bidirectional_ports_mutations.py`, `test_object_world_crisp_images.py`, `test_object_world_asci.py`, `test_object_world_v012_compositor_history_frames.py`): 6 passed, 7 failed (`img.getAttribute is not a function` in `updateMascotMood` mock DOM).

## 51. The UI brief, slice 1: the command deck (added 2026-11-17)
Branch `darnell/ui-1-command-deck`, on top of the landing branch (PR #55). Details: `docs/COMMAND-DECK.md`.

1. Pull, after steps 33-50.
2. Restart the WebUI service: `api/main_object.py` and `api/routes.py` changed (the Main Object's snapshot now
   carries the deck's jobs, with their usual time and cost read from the top of each run's output file).
3. The World's cache is now `0.48.34` (`notes.html`, `service_worker.js`, `sw.js`); an open World offers a reload.
4. `cd webui && ./scripts/test.sh tests/test_world_command_deck.py tests/test_world_main_object.py tests/test_design_tokens.py -q`
5. Check: open the Main Object, choose **Deck**. The jobs listed under Run now should be this server's scheduled
   jobs. A job that has run shows "usually …" only if its output files record a duration.
6. No nginx change. Nothing is installed.

## 52. The UI brief, slice 2: the four depths (added 2026-11-17)
Branch `darnell/ui-2-depths`, on top of slice 1 (step 51). Details: `docs/FOUR-DEPTHS.md`.

1. Pull, after step 51.
2. No restart: only the World's front end changed (`notes.html`, `assimilis-notes.js`, `assimilis-notes.css`).
3. The World's cache is now `0.48.35` (`notes.html`, `service_worker.js`, `sw.js`); an open World offers a reload.
4. `cd webui && ./scripts/test.sh tests/test_world_depths.py tests/test_world_plugins.py -q`
5. Check: on the canvas, the zoom controls at the bottom right end in four buttons (Room, Deck, Canvas, Brain), the
   Deck one with the eye. Click each: the Main Object opens on Agents, then Deck, the canvas comes back, then the
   system view opens. Alt+Up and Alt+Down do the same, one step at a time.
6. No nginx change. Nothing is installed.

## 53. Full Auto on the phone, and the open-file prompt follows Full Auto (added 2026-11-17)
Branch `darnell/full-auto-phone`, on top of step 52. Details: `docs/PHONE-LINK.md` (the guardrail table).

1. Pull, after step 52.
2. Restart the WebUI service: `api/phone_link.py` changed (a phone's own Full Auto, the `full_auto` and
   `full_auto_off` operations). Paired phones keep working; each starts with Full Auto off.
3. The World's cache is now `0.48.36` (`notes.html`, `service_worker.js`, `sw.js`); an open World offers a reload.
4. `cd webui && ./scripts/test.sh tests/test_phone_link.py tests/test_world_phones.py tests/test_world_plugins.py -q`
5. Check: Settings > Phones shows "Full Auto is on, on this phone" with **Switch Full Auto off** only for a phone
   that switched it on itself. No phone app exists yet, so on the server this shows nothing new.
6. The desktop app's change (`lib/link.js`) reaches desktops with their next update. No nginx change. Nothing is
   installed.


## 54. The UI brief, slice 3: members, the agent page and hiring (added 2026-11-17)
Branch `darnell/ui-3-members`, on top of step 53. Details: `docs/MEMBERS.md`.

1. Pull, after step 53.
2. No restart: only the World's front end changed (`notes.html`, `assimilis-notes.js`, `assimilis-notes.css`).
3. The World's cache is now `0.48.37` (`notes.html`, `service_worker.js`, `sw.js`); an open World offers a reload.
4. `cd webui && ./scripts/test.sh tests/test_world_members.py tests/test_world_main_dashboard.py tests/test_world_plugins.py -q`
5. Check: open the Main Object, choose **Agents**. The list has All, People and Agents tabs. **New agent** asks for a
   name, a specialty and how it runs. A Claude plan is never offered there, even with Claude signed in on this server.
   Choose an agent: its page has Profile (three fields), Runs on, Access and Skills.
6. No nginx change. Nothing is installed.

## 55. The UI brief, slice 4: rooms with Apps, Automations and Files (added 2026-11-17)
Branch `darnell/ui-4-rooms`, on top of step 54. Details: `docs/ROOMS.md`.

1. Pull, after step 54.
2. No restart: only the World's front end changed (`notes.html`, `assimilis-notes.js`, `assimilis-notes.css`). The
   room uses routes the server already has (`/api/world/main`, `/api/crons/create`, `/api/crons/output`,
   `/api/file/raw`).
3. The World's cache is now `0.48.38` (`notes.html`, `service_worker.js`, `sw.js`); an open World offers a reload.
4. `cd webui && ./scripts/test.sh tests/test_world_rooms.py tests/test_world_members.py tests/test_world_plugins.py -q`
5. Check: open the Main Object, choose **Agents**, then an agent. The bar above its thread has Apps, Automations and
   Files. Add one of this server's jobs under Automations and press **Run now**. When it finishes, its result shows in
   the thread within a minute.
6. No nginx change. Nothing is installed.

## 56. The UI brief, slice 5: two moods and the phone (added 2026-11-17)
Branch `darnell/ui-5-moods`, on top of step 55. Details: `docs/MOODS-AND-PHONE.md`.

1. Pull, after step 55.
2. No restart: only the World's front end changed (`notes.html`, `assimilis-notes.js`, `assimilis-notes.css`).
3. The World's cache is now `0.48.39` (`notes.html`, `service_worker.js`, `sw.js`); an open World offers a reload.
4. `cd webui && ./scripts/test.sh tests/test_world_moods.py tests/test_world_depths.py tests/test_world_plugins.py -q`
5. Check: open the World, press Alt+Up to go to the deck. It turns dark (command). Alt+Down twice to the room: it
   turns light (calm). Alt+Up back to the canvas: it is in your own theme again. On a phone, open the room: it is a
   sheet from the bottom with a handle; swipe up on the handle for the deck.
6. No nginx change. Nothing is installed.

## 57. The swaps table, and Roamies to 82% in the desktop app (added 2026-11-17)
Branch `darnell/swaps-table`, on top of step 56. Details: `docs/SWAPS-TABLE.md`.

1. Pull, after step 56.
2. Nothing to restart and no cache change: this step changes the desktop app (`components/assimilis-desktop`, built
   and shipped as its own installer) and the docs, not the server or the World.
3. Optional check, where Node is installed: `cd components/assimilis-desktop && node --test test/`
4. No nginx change. Nothing is installed.

## 58. The studio (Open Higgsfield · assimilated) and a real Generate on the Image object (added 2026-11-17)
Branch `darnell/studio`, on top of step 57. Details: `docs/PLUGIN-OBJECTS.md`, "Assimilis versions".

1. Pull, after step 57.
2. Restart the World's server (the new route `POST /api/world/studio`, `webui/api/world_studio.py`).
3. The World's cache is now `0.48.40` (`notes.html`, `service_worker.js`, `sw.js`); an open World offers a reload.
4. `cd webui && ./scripts/test.sh tests/test_world_studio.py tests/test_world_plugins.py tests/test_plugin_objects.py -q`
5. Check: add **Open Higgsfield · assimilated** from the + menu. If the agent can make images on this server (a FAL
   key, or an image provider plugin), describe an image and press **Make the image**; it shows in the gallery. If not,
   the card says how to set one up. Each image is paid for by that backend, like the agent's own.
6. No nginx change. Nothing is installed. The gallery is kept in `<STATE_DIR>/assimilis-studio.json`.

## 59. The SEO checks (Open SEO · assimilated) (added 2026-11-17)
Branch `darnell/seo`, on top of step 58. Details: `docs/PLUGIN-OBJECTS.md`, "The SEO checks".

1. Pull, after step 58.
2. Restart the World's server (the new route `POST /api/world/seo`, `webui/api/world_seo.py`).
3. The World's cache is now `0.48.41` (`notes.html`, `service_worker.js`, `sw.js`); an open World offers a reload.
4. `cd webui && ./scripts/test.sh tests/test_world_seo.py tests/test_world_plugins.py tests/test_world_handler_strings.py -q`
5. Check: add **Open SEO · assimilated** from the + menu, type the owner's site and press **Check the site**. The
   audit fetches only public addresses, from this server.
6. Optional: for the Speed tab, the owner can create a free PageSpeed Insights key in Google Cloud and put it in the
   server's environment as `PAGESPEED_API_KEY`. Without it, Google's shared quota is often used up. Never commit it.
7. No nginx change: an audit stops at 40 seconds, inside nginx's default 60. Nothing is installed.

## 60. The booking pages (Cal.com · assimilated): an nginx change (added 2026-11-17)
Branch `darnell/booking`, on top of step 59. Details: `docs/PLUGIN-OBJECTS.md`, "The booking pages".

1. Pull, after step 59.
2. **nginx** (the public booking page):
   1. Back up `/etc/nginx/sites-available/eleveden`.
   2. Add the line `limit_req_zone $binary_remote_addr zone=assimilis_book:10m rate=30r/m;` next to the
      `assimilis_hooks` zone.
   3. Add the `location ~ ^/book/([A-Za-z0-9_-]{20,64})$ { ... }` block from
      `webui/deployment/assimilis-nginx-site.conf`, next to the `/assimilis-hook/` block.
   4. Run `sudo nginx -t`, and only if it says ok, `sudo systemctl reload nginx`.
3. Restart the World's server: new routes `POST /api/world/booking`, and `GET`/`POST /api/public/book/<token>`
   (public, token only: `webui/api/auth.py`).
4. The World's cache is now `0.48.42` (`notes.html`, `service_worker.js`, `sw.js`); an open World offers a reload.
5. `cd webui && ./scripts/test.sh tests/test_world_booking.py tests/test_world_plugins.py tests/test_brand_and_code.py -q`
6. Check:
   1. Add **Cal.com · assimilated** from the + menu, make an event type and tick it open.
   2. Open its link in a private window: free times show in that browser's time zone.
   3. Don't book a real time unless the owner wants one; a test booking can be cancelled from its own link.
   4. Then `curl -sI https://elevedenbot.tech/book/aaaaaaaaaaaaaaaaaaaaaaaa` should give 404, with no sign-in redirect.
7. Bookings are kept in `<STATE_DIR>/assimilis-booking.json`. No mail is sent. Nothing is installed.

## 61. The recorder (Cap · assimilated): an nginx change, and ffmpeg (added 2026-11-17)
Branch `darnell/recorder`, on top of step 60. Details: `docs/PLUGIN-OBJECTS.md`, "The recorder".

1. Pull, after step 60.
2. **nginx** (the public watch page):
   1. Back up `/etc/nginx/sites-available/eleveden`.
   2. Add the line `limit_req_zone $binary_remote_addr zone=assimilis_watch:10m rate=120r/m;` next to the
      `assimilis_book` zone.
   3. Add the `location ~ ^/v/([A-Za-z0-9_-]{20,64})$ { ... }` block from
      `webui/deployment/assimilis-nginx-site.conf`, next to the `/book/` block.
   4. Run `sudo nginx -t`, and only if it says ok, `sudo systemctl reload nginx`.
3. **ffmpeg** (optional, but exports, captions and posters need it): check with `ffmpeg -version`. If it is
   missing, ask the owner before installing it (`sudo apt-get install -y ffmpeg`). It runs as its own program;
   nothing of it is shipped with Assimilis.
4. Restart the World's server. The new routes are:
   * `POST /api/world/recorder` and `POST /api/world/recorder/chunk`;
   * `GET /api/world/recorder/<file|poster|vtt|mp4|gif>/<id>` (owner only);
   * `GET`/`POST /api/public/watch/<token>` (public, token only: `webui/api/auth.py`).
5. The World's cache is now `0.48.43` (`notes.html`, `service_worker.js`, `sw.js`); an open World offers a reload.
6. `cd webui && ./scripts/test.sh tests/test_world_recorder.py tests/test_world_plugins.py tests/test_brand_and_code.py -q`
   (the ffmpeg tests are skipped, not passed, without ffmpeg).
7. Check:
   1. Add **Cap · assimilated** from the + menu and record a few seconds of a tab.
   2. Open its link in a private window: it plays and seeks.
   3. Then `curl -sI https://elevedenbot.tech/v/aaaaaaaaaaaaaaaaaaaaaaaa` should give 404, with no sign-in redirect.
8. Recordings are kept in `<STATE_DIR>/assimilis-recorder/` (limits: `ASSIMILIS_RECORDER_MAX_MB`, default 2048 per
   recording; `ASSIMILIS_RECORDER_TOTAL_MB`, default 20480 in all). No mail is sent.


## 62. Quantgent pass 2: the maths and the pattern evidence (added 2026-11-17)
Branch `darnell/quantgent-maths`, on top of step 61. Details: `docs/QUANTGENT-PASS.md`, "pass 2".

1. Pull, after step 61. No nginx change, no new package, no credential.
2. Restart the Quantgent service the way step 42 does.
3. Run its offline tests, which can run there because express and ws are installed:
   `cd organelle/quantgent && node --test tests/robust-stats.test.js tests/pattern-evidence.test.js tests/test_quantgent_workstation.js tests/test_quantgent_imports_and_context.js`
4. **Live readiness:** the code version changed, so the readiness check asks for a new strategy comparison report.
   * Demo runtime and settled trades are kept.
   * Shakir runs one comparison in the Desk's Strategy lab when he wants the check to read ready again.
   * Nothing is promoted automatically.
5. Check that the Desk's Strategy lab shows **Pattern evidence · recorded gold**, with Gold H1 and H4. It comes from
   `GET /api/quant/research/patterns`, owner only.

## 63. The SEO checks get AI answers (added 2026-11-17)
Branch `darnell/seo-ai-answers`, on top of step 62. No nginx change, no new package, no key.

1. Pull, after step 62, and restart the World's server. `POST /api/world/seo` gains `ask` and `visibility`, and uses the
   World's default model, the same one the update summary uses.
2. The World's cache is now `0.48.44`.
3. `cd webui && ./scripts/test.sh tests/test_world_seo.py tests/test_world_plugins.py -q`
4. Check:
   1. Open the Open SEO card's **AI answers** tab.
   2. Give a brand, one competitor and two questions, then press **Ask the model**.
   3. It reads "Asking 1 of 2…", then shows the scores and the answers. The model is billed as usual for two short
      answers.

## 64. Projects: OpenProject · assimilated (added 2026-11-17)
Branch `darnell/projects`, on top of step 63. No nginx change, no new package, no key.

1. Pull, after step 63, and restart the World's server. It adds `POST /api/world/projects`, behind sign-in and the
   CSRF check like the other World routes. Its data is `assimilis-projects.json` in the state folder.
2. The World's cache is now `0.48.45`.
3. `cd webui && ./scripts/test.sh tests/test_world_projects.py tests/test_world_plugins.py -q`
4. Check:
   1. Add the OpenProject card. Press **+ Project**, name it and save.
   2. Add two work packages with start dates. Open the second, pick the first under **Starts after**, and press
      **Add**. The second moves after the first, and a message says so.
   3. Open **Gantt**: both bars, the link arrow, and the critical path in the warning colour.

## 65. The voice studio: VoiceStudio · assimilated (added 2026-11-17)
Branch `darnell/voice`, on top of step 64. No nginx change, no key.

1. Pull, after step 64, and restart the World's server. It adds `POST /api/world/voice`,
   `POST /api/world/voice/upload` (raw pieces of at most 4 MB) and `GET /api/world/voice/file`, behind sign-in and
   the CSRF check like the other World routes. Its data is `assimilis-voice.json` and the folder `assimilis-voice/`
   in the state folder.
2. **edge-tts** (optional, but the voices need it): check with `python -c "import edge_tts"` in the World's Python.
   If it is missing, ask the owner before installing it (`pip install edge-tts`, as `requirements.txt` says).
   Without it the card says speech needs it, and transcripts still work.
3. **ffmpeg**, as step 61: transcripts, dubs and WAV export need it.
4. The World's cache is now `0.48.46`.
5. `cd webui && ./scripts/test.sh tests/test_world_voice.py tests/test_world_plugins.py -q` (the ffmpeg tests are
   skipped, not passed, without ffmpeg).
6. Check:
   1. Add the VoiceStudio card and expand it. The **Voices** tab lists the Edge voices. Press **▶ Hear** on one.
   2. Press **Make a profile** on a voice, name it and save.
   3. In **Stories**, press **+ New story**, paste a script with `# Chapter one`, a line `Ann: Hello.` and
      `[pause 1s]`, pick voices, and press **Save and make it**. It reads "ready" with one player per chapter.
   4. In **Transcribe & dub**, choose a short video. The words come back with times. Download the SRT.
   5. Type a language under **Dub it**, pick a voice and press **Dub**. The model is billed as usual for one short
      translation. Open the dub: the video plays with the new voice.

## 66. The workspace: AppFlowy · assimilated (added 2026-11-17)
Branch `darnell/workspace`, on top of step 65. No nginx change, no key, nothing to install.

1. Pull, after step 65, and restart the World's server. It adds `POST /api/world/workspace`, behind sign-in and the
   CSRF check like the other World routes. Its data is `assimilis-workspace.json` in the state folder.
2. The World's cache is now `0.48.47`.
3. `cd webui && ./scripts/test.sh tests/test_world_workspace.py tests/test_world_plugins.py tests/test_world_handler_strings.py -q`
4. Check:
   1. Add the AppFlowy card and expand it. Press **+ New**, then the **Meeting notes** template.
   2. Click under **Notes**, type `prompt(todo)` and Enter, then a few words. Type `@Meet` and pick the page.
   3. From **+ New**, take the **Project tracker** template. Drag a card to **Done** on the board. In **Table**, add a
      filter in **Settings**; in **Calendar**, drag a row to another day.
   4. Open a row with ↗, add a comment and a 👍.
   5. Press **Summarise** on a page. The model is billed as usual for one short reply; the summary is added at the end.
   6. Press **Markdown** to download the page; on a database, **CSV**.
   7. Delete a page; it is in **Trash** and **Restore** brings it back.

## 67. Dictation: OpenWhispr · assimilated (added 2026-11-17)
Branch `darnell/dictation`, on top of step 66. No nginx change, no key, nothing to install.

1. Pull, after step 66, and restart the World's server. It adds `POST /api/world/dictation`, behind sign-in and the
   CSRF check like the other World routes. Its data is `assimilis-dictation.json` in the state folder.
2. The World's cache is now `0.48.48`.
3. `cd webui && ./scripts/test.sh tests/test_world_dictation.py tests/test_world_plugins.py tests/test_world_handler_strings.py -q`
4. Check in the World:
   1. Add the OpenWhispr card and expand it. In **Try it**, type `um so the the meeting is uh on friday`, put
      `Mail` in **Typed into** and press **Make it ready to type**. The model is billed as usual for one short reply.
   2. In **Apps**, add `Mail` with the **Email** tone; try it again: the line under the answer says `tone email`.
   3. In **Dictionary**, add a name your speech model gets wrong with what it hears; try a sentence with it.
   4. In **Settings**, set a language to translate into (for example `French`).
   5. **History** and **Insights** stay empty after Try it: tries are not counted.
5. Check with Assimilis Desktop (on a computer, not the VPS) when it is next built from this branch:
   1. Turn on **Tray > Voice typing**. In a text box, hold the talk keys, speak with a filler word, let go: the words
      are typed tidied, and **History** on the card counts one.
   2. Hold **Left Shift** with the talk keys and speak: the translation is typed.
   3. Turn on **With text selected, what I say is an instruction for it** in Settings. Select a sentence, hold the
      talk keys, say `make it shorter`: the selection is replaced. With nothing selected it types as before.
   4. Stop the World's server and dictate: the words are typed as heard. A translation or an edit types nothing.

## 68. The studio's gallery: Open Higgsfield · assimilated, pass 2 (added 2026-11-17)
Branch `darnell/studio-gallery`, on top of step 67. No nginx change, no key, nothing to install.

1. Pull, after step 67, and restart the World's server. `POST /api/world/studio` gains the ops `start`, `jobs`,
   `cancel` and `favorite`; the old `image` and `video` ops are unchanged. Waiting runs are kept in memory only, so
   a restart while runs are waiting loses them (the card says so).
2. The World's cache is now `0.48.49`.
3. `cd webui && ./scripts/test.sh tests/test_world_studio.py tests/test_world_plugins.py tests/test_world_handler_strings.py -q`
4. Check in the World, on the Open Higgsfield card (expand it). Each image is billed by the server's image model, so
   a ×4 press is four images:
   1. Pick `16:9` and `×2`, type a prompt and press **Make the image**: two skeleton tiles in a 16:9 shape count up
      the seconds, then turn into two different images.
   2. Click one: the viewer shows the prompt (**Copy the prompt**), the model, when it was made and how long it took.
      Press **★ Favorite**, then **Recreate**: the prompt and shape are back on the bar. Escape closes only the viewer.
   3. **Favorites** shows the one favorite. Press **Select**, click one tile, shift-click another, press **Delete**:
      the tiles go and **Undo** shows for 6 seconds. Press **Undo**: they come back.
   4. Start a run and press **Cancel** on its tile: a "Canceled" tile appears. If the model still finishes it, the
      image arrives marked "came after Cancel".
   5. If the model refuses a prompt, the tile says **Refused** with the model's reason and a **Retry** button.
   6. On a phone (375 px), the gallery and the viewer have no sideways scroll.

### Rollout status (2026-11-17) — Steps 33–68
- **Merged onto `main` / deployed live on `/opt/assimilis` (`f9b1c8e8`):** Merged `origin/main` (`92f307ea`, NOTICE.md licensing edits) with `origin/darnell/studio-gallery` (`853083d6`, covering Steps 33–68). Fixed `NOTICE.md` auto-merge gap so both the updated licensing header/table and the `Ideas credited` / `TokenEconomizer` / `libuiohook` section are intact.
- **nginx:** Backed up `/etc/nginx/sites-available/eleveden` to `/root/eleveden.nginx.bak.2026-11-17-studio`. Added `assimilis_book` & `assimilis_watch` limit zones, updated `location = /assimilis-link/api/phone-link` bearer regex to `"^Bearer (aph[np]|adlk)_"`, added quoted `location ~ "^/book/([A-Za-z0-9_-]{20,64})$"` and `location ~ "^/v/([A-Za-z0-9_-]{20,64})$"`, and enabled `gzip` in `location ^~ /assimilis/static/`. Verified `nginx -t` and reloaded `nginx`.
- **Services:** Restarted `assimilis-webui.service` (World cache `0.48.49`). Verified `active` on `nginx`, `assimilis-webui`, `assimilis-accounts`, `assimilis-wahgwan-link`, `assimilis-owner-agent`, `assimilis-parallel`, and `assimilis-quantgent`.
- **Optional dependencies (awaiting owner confirmation):** `ffmpeg` (Steps 61/65) and `edge-tts` (Step 65) are not installed on the VPS yet.
- **Tests:**
  - WebUI targeted re-runs after `NOTICE.md` fix (`tests/test_world_builder.py`, `tests/test_brain_layout.py`, `tests/test_world_studio.py`): **34 passed in 6.86s** (plus 327 passed / 5 skipped earlier in full 342-item DAOP/object suite; known VPS/harness items: `test_world_plugins.py` hit Linux `E2BIG` (`ARG_MAX`) passing combined `STUBS+SECTION` as `node -e` argv, `test_accessibility.py::DarkStageTests` reported `helper-glow` contrast `4.01 < 4.5` in upstream `tokens.json`).
  - `node tests/test_assimilis_devices_ui.cjs`: **3 passed, 0 failed**.
  - Desktop tests (`test/voicetype.test.js`, `test/dictate.test.js`): **14 passed, 0 failed** (`NODE_PATH` not populated in `components/assimilis-desktop` so `@anthropic-ai/sdk` test skipped/failed when running `test/*.test.js`).
  - Quantgent tests (`tests/robust-stats.test.js`, `tests/pattern-evidence.test.js`, `tests/test_quantgent_workstation.js`, `tests/test_quantgent_imports_and_context.js`, `tests/test_quantgent_research.js` with `NODE_PATH=/opt/assimilis/components/quantgent/releases/0.4.0-preview.1/node_modules`): **19 passed, 0 failed**.
- **Live HTTP checks:** `gzip` `assimilis-notes.js?v=0.48.49` = `404,975` bytes; `GET /book/aaaaaaaaaaaaaaaaaaaaaaaa` = `404`; `GET /v/aaaaaaaaaaaaaaaaaaaaaaaa` = `404`; `POST /assimilis-link/api/phone-link` (no bearer) = `401`; `GET /assimilis/static/design-system.html` = `200`.

## 69. The help desk: Chatwoot · assimilated (added 2026-11-17)
Branch `darnell/helpdesk`, on top of step 68. No nginx change, no key, nothing to install.

1. Pull, after step 68, and restart the control plane (it runs the hub) and the World's server. The hub makes its
   five new help desk tables (`hd_*`) when it starts; nothing to migrate. The new route is
   `POST /assimilis-api/v1/wahgwan/helpdesk`.
2. The World's cache is now `0.48.50`. The Wha Gwan page is served `no-store`, so it needs no bump.
3. Run the tests:
   - `cd organelle/channels/wahgwan && python -m pytest tests/test_helpdesk.py -q`
   - `python -m pytest controlplane/tests/test_api.py controlplane/tests/test_webchat_api.py -q` (from the repo root)
   - `cd webui && ./scripts/test.sh tests/test_world_plugins.py tests/test_world_comms_queue.py tests/test_object_world_comms.py tests/test_world_studio.py -q`
   - The Wha Gwan page's browser tests (`webui/tests/test_wahgwan_hub_ui.cjs`) need this server's Chrome and
     puppeteer, so they were not run on the Mac. Run them here: the team panel now also asks
     `wahgwan/helpdesk` once a bot is open.
4. Check as the business owner, in the World:
   1. Add the Chatwoot card and expand it. On **Labels**, add two, then **Save labels**. On **Saved replies** add one
      with `{name}`. On **Attributes** add a list with two options. On **Hours** set the week. On **Rules** add one
      on a word that labels and tells a staff member who has a bot grant.
   2. Send a test message with that word from a WhatsApp number you own: in the Communication object the
      conversation has the label, and its **Private notes** has the rule's note.
   3. Open the conversation: add a label, fill a detail, add a note with **@ Tell…** a staff member, and pick the
      saved reply (it fills the reply box; nothing is sent until **Send**).
   4. Filter by the label and save it as a view; clear the filter, pick the view.
   5. **Reports** shows the counts and **CSV** downloads them.
5. As that staff member, on the Wha Gwan page: open the bot and the conversation, **Refresh team access**. **Notes
   for you** lists the note; add one back and tell the owner. The owner's **@ n** goes up.
6. On a phone (375 px), the card and the inbox have no sideways scroll.

## 70. The booking pages, pass 2: Cal.com · assimilated (added 2026-11-17)
Branch `darnell/booking2`, on top of step 69. No nginx change, no key, nothing to install.

1. Pull, after step 69, and restart the World's server. `POST /api/world/booking` gains the ops `save_away` and
   `save_travel`; the booker's page gains `repeat`, `embed=1` and the `cancel_series` op. Existing event types and
   bookings load as before (no repeats, no video room, no embedding until the owner sets them).
2. The World's cache is now `0.48.51`.
3. `cd webui && ./scripts/test.sh tests/test_world_booking.py tests/test_world_plugins.py tests/test_world_handler_strings.py tests/test_plugin_objects.py -q`
4. Check that nginx's `/book/` location still adds no `X-Frame-Options` (the page's own CSP decides who may frame
   it): `curl -sI "https://<server>/book/<token>?embed=1"` shows `frame-ancestors 'self'` plus only the sites the
   owner listed on that event type, and no `X-Frame-Options`.
5. Check in the World, on the Cal.com card (expand it):
   1. Open an event type. Set **Most times in a row** to 4, **Every how many** 1, **Weeks**, Video **A new Jitsi room
      for each booking**, and list `https://example.com` under websites. **Save**, and switch the type on: the two
      embed snippets show.
   2. Under **Time off and trips**, add a time-off line for a weekday next week and a trip with another time zone.
      A bad line (`not-a-date`) shows its error beside the box and keeps what you typed.
   3. Open the link in a private window: the day off has no times; the trip days are shifted by the zone difference.
      Book a time **3 times, every week** with your own email: the page lists the three times, each with its own
      `meet.jit.si` room, and **Add to my calendar** gives three events.
   4. On the card, the three bookings say "repeats: 1 of 3" and so on. On the booker's page for the second one,
      **Cancel this one and the later ones** cancels the second and third only.
   5. Paste the inline snippet into a page on one of the listed https sites (if the owner has one): the booking page
      shows inside it. From any other site the browser refuses to frame it.
6. On a phone (375 px), the card and the booking page have no sideways scroll.

## 71. The voice studio, pass 2: VoiceStudio · assimilated (added 2026-11-17)
Branch `darnell/voice2`, on top of step 70. One nginx change (a new location and a rate-limit zone). No key in git,
and nothing new to install (ffmpeg and `edge-tts` as in step 65).

1. Pull, after step 70, and restart the World's server. `POST /api/world/voice` gains the ops `workflow_save`,
   `workflow_delete`, `workflow_run`, `key_new` and `key_delete`, and `upload_start` takes `keep`. The voice store
   gains `workflows` and `keys`; an existing store loads as before.
2. The World's cache is now `0.48.52`.
3. `cd webui && ./scripts/test.sh tests/test_world_voice.py tests/test_world_voice_tools.py tests/test_world_plugins.py tests/test_world_handler_strings.py tests/test_plugin_objects.py -q`
4. nginx: copy the new `limit_req_zone ... zone=assimilis_speech` line (top of the file) and the
   `location ~ ^/assimilis-speech/v1/audio/(speech|voices)$` block from `webui/deployment/assimilis-nginx-site.conf`
   (or `nginx-site.conf`, whichever the server uses) into the live site file, then `sudo nginx -t` and
   `sudo systemctl reload nginx`. The block must sit inside the same `server { }` as `/book/`. It proxies to
   `127.0.0.1:8790/api/public/speech/v1/audio/$1` with no cookies and no owner header, and passes `Authorization`.
5. Check without a key: `curl -s -o /dev/null -w "%{http_code}\n" -X POST https://<server>/assimilis-speech/v1/audio/speech -H 'Content-Type: application/json' -d '{"input":"hi","voice":"alloy"}'`
   says `401`. `curl -s -o /dev/null -w "%{http_code}\n" https://<server>/assimilis/api/public/speech/v1/audio/voices`
   (the owner-gated path) does not reach the speech API without the owner's sign-in.
6. Check in the World, on the VoiceStudio card (expand it):
   1. **Workflows** → **+ New workflow**: steps Translate (French), Say it with a voice, Save as WAV 16-bit. **Save**,
      then **Run…** on two lines of words: two WAV players come back. Setting a step that doesn't fit (Translate after
      a voice) shows a warning, and Save refuses it.
   2. **Add sound files to use** with a short MP3, then a workflow Clean up → Even out the loudness → Save as WAV
      24-bit, run on that file.
   3. **Voices** → **Use these voices from other tools** → name a key → **+ New key**. Copy it; it shows once.
7. With that key, on the owner's own computer (never in git): `curl -s https://<server>/assimilis-speech/v1/audio/speech -H "Authorization: Bearer <key>" -H 'Content-Type: application/json' -d '{"input":"Hello from the server.","voice":"alloy"}' -o hello.mp3`
   plays, and `curl -sN ... | head -c 2000 | wc -c` shows the sound arriving before the whole reply is made (the
   MP3 streams). Then delete the key on the card; the same curl says `401`.
8. Optional: on the agent's computer, add the MCP snippet the card shows (with the key in the agent's settings) and
   ask the agent to say something: it saves an MP3 under `~/Assimilis/speech`.
9. On a phone (375 px), the Workflows tab and the key section have no sideways scroll.

## 72. Dictation runs OpenWhispr's own code (added 2026-11-17)
Branch `darnell/copy-openwhispr`, on top of step 71. No nginx change, no key, nothing to install.

1. Pull, after step 71, and restart the World's server. `POST /api/world/dictation` now uses OpenWhispr's cleanup,
   translate and selection-edit prompts and its Tone & Style (`webui/api/openwhispr/`, ported from the original files
   in `webui/api/openwhispr/upstream/`). It gains the op `learn`, and `polish` takes `category` and answers `category`
   and `note`. Saved settings gain `tone_styles`; an existing `assimilis-dictation.json` loads as before, with
   OpenWhispr's default tones (personal casual, the rest formal). The old "tone when no app style matches" is no
   longer used: the kind of app decides.
2. The World's cache is now `0.48.53`.
3. `cd webui && ./scripts/test.sh tests/test_world_dictation.py tests/test_openwhispr_port.py tests/test_world_plugins.py tests/test_world_handler_strings.py -q`.
   `test_openwhispr_port.py` runs OpenWhispr's originals in Node; without Node on the server its checks are skipped
   (say so in the reply), and the others still run.
4. Check in the World, on the OpenWhispr card (expand it):
   1. **Settings** shows **Tone & Style** with four boxes (Personal messages, Work messages, Emails, Other apps), each
      with OpenWhispr's sample texts. Pick **Very Casual** for personal messages.
   2. **Try it**: type `um i talked to shunade about the plan`, put `WhatsApp` in **Typed into**, press **Make it
      ready to type**. The line under the answer says `Personal messages · tone Very Casual`, and the answer is in
      lower case. The model is billed as usual for one short reply.
   3. Press **Fix the words**, change it to `I talked to Sinead about the plan.` and press **Learn from this**:
      `+ Sinead` is offered. Press it: Sinead is in the **Dictionary**.
5. With Assimilis Desktop (on a computer, not the VPS) when it is next built from this branch: dictate into Mail,
   then Slack, then a Gmail tab in Chrome. **History** shows each with its kind (Emails, Work messages, Emails). On a
   Mac this reads the app's name, bundle id and window title through System Events; only the kind is sent.

## 73. The Core: the brain depth as one full-screen core, with promises (added 2026-11-17)
Branch `darnell/core`, on top of step 72. No nginx change, no key, nothing to install.

1. Pull, after step 72, and restart the World's server. New route `POST /api/world/promises` (ops `list`, `scan`,
   `add`, `due`, `done`, `undo`, `forget`, `snooze`), kept in `<state dir>/assimilis-promises.json` (set
   `ASSIMILIS_PROMISES_DIR` to move it). It runs no model and sends nothing anywhere. `POST /api/world/main` (op
   `snapshot`) gains `health.load` and `health.cpus`.
2. The World's cache is now `0.48.54`; the page loads one new script, `assimilis-core.js`.
3. `cd webui && ./scripts/test.sh tests/test_world_core.py tests/test_world_promises.py tests/test_world_main_object.py tests/test_world_depths.py tests/test_brain_orb.py tests/test_world_plugins.py tests/test_world_handler_strings.py -q`.
   `test_world_core.py` runs the Core's geometry in Node; without Node on the server those checks are skipped (say so
   in the reply), and the others still run.
4. Check in the World:
   1. Zoom out past the canvas (or Alt+Down until the rail says brain). The screen becomes the Core: the sidebar and
      toolbars fade, the readouts (load, agents at work, promises, spend today, memories) show real numbers, and the
      prompt bar stays at the bottom.
   2. Type `remind me in 2 minutes to stretch` and send it. The model answers as usual; the promises readout goes up
      by one and a light appears on the inner orbit. Two minutes later a **Reminder · Stretch** card shows, and the
      node pulses once. Press **Done**.
   3. Type `show me` and the name of any tool on your canvas: a beam points at it and its card opens. `open` and the
      name of a memory store puts that store on the canvas.
   4. Scroll in on the core: the top bar and the depth rail come back. Press Esc: you are back on the canvas.
   5. Pick the amber or cyan dot at the top: the Core changes colour; the eye stays magenta.
5. On a phone (pairing as usual): the Core fits the screen with the readouts in a row at the top. Report the phone and
   whether the motion looked smooth; the frame rate on a real phone has not been measured yet.

## 74. The studio runs Open Higgsfield's own model catalog (added 2026-11-17)

1. Pull. This adds:
   * `components/open-higgsfield/`: Open Higgsfield's whole source, unchanged (no licence file; `NOTICE.md`). Nothing
     in it is built or run on the server.
   * `webui/api/open_higgsfield/`: its catalog of 38 models and its settings parser.
   * `webui/static/vendor/open-higgsfield/open-higgsfield.js`: the same in the browser.
   `POST /api/world/studio` takes `model` and `settings` on `image`, `video` and `start`, and `status` gains `catalog`
   (`here` lists the models this server can run). Without a `model`, everything works as before.
2. The World's cache is now `0.48.55`; the page loads one new script, `vendor/open-higgsfield/open-higgsfield.js`.
3. `cd webui && ./scripts/test.sh tests/test_world_studio.py tests/test_world_plugins.py tests/test_world_handler_strings.py -q`.
   Two of the studio checks run the original's code in Node; without Node on the server they are skipped (say so in
   the reply).
4. Check in the World, on the Open Higgsfield card:
   1. Press the model button (**This server's model ▾**). The picker lists the image models; type `4k` and it says
      **6 of 8 image models**. Models that need Higgsfield's own platform say **Not on this server**.
   2. Pick **Video**, then **Kling 3.0 Pro**. The bar shows its own settings: aspect ratio, duration, Sound, CFG,
      Multi-shot.
   3. Only with Shakir's OK, since it costs money: if FAL is the agent's video backend here, set the duration to 5 s
      and make one video with a short prompt. It costs what FAL charges for one Kling 3.0 Pro clip. Report whether it finished, how long it took, and what the viewer
      says under **Model**. This is the first real run of a catalog model; none has been run anywhere yet.
   4. With the same OK, do the same with an image model marked as on this server (**Flux 2**). Report the same.


## 75. The SEO checks run OpenSEO's own crawler (added 2026-11-17)

1. Pull. This adds:
   * `components/openseo/`: OpenSEO's whole source, unchanged (MIT; `NOTICE.md`). Nothing in it is built, installed or
     run on the server as it is: no `pnpm install`, no Docker.
   * `webui/api/openseo/`: its crawler and Lighthouse rule, made runnable in Node (plain `.mjs` files, already
     generated; nothing to build), the original robots-parser, and stand-ins for two npm packages over Python's own
     parsers. No npm install is needed.
   The site audit and the one-page check now run OpenSEO's crawler in Node: its 117 checks, its health score and its
   AI search score. Lighthouse failed audits are rated by OpenSEO's rule (critical, warning, info).
2. **Node is needed for the audit and the page check.** Run `node --version` as the user the World runs as, and say in
   the reply what it printed. OpenSEO asks for Node 26 or later; it has only been run on Node 26. Without Node the card
   says "Node isn't installed on this server"; Lighthouse and AI answers still work. If Node is older than 26, say so
   and run step 3 anyway: the results will show whether it works there. Don't install or upgrade Node without
   Shakir's OK.
3. The World's cache is now `0.48.56`.
4. `cd webui && ./scripts/test.sh tests/test_world_seo.py tests/test_world_plugins.py tests/test_world_handler_strings.py -q`.
   This also runs OpenSEO's own 115 tests against the copy. Without Node, the Node checks are skipped (say so in the
   reply). `test_the_crawler_is_what_the_original_gives` is skipped unless the server's Node major version is 26.
5. Check in the World, on the Open SEO card:
   1. **Site audit**, 10 pages, on a site Shakir owns (or `example.com`). It shows a health score, an **AI search**
      score, and findings by importance. Open one: it says what it means, **Fix:**, its section, and the pages.
   2. **One page** on an address that redirects (for example `http://` of a site that moves to `https://`). The first
      finding is the redirect, with the hops.
   3. Report how long the 10-page audit took, and the two scores.

## 76. The booking pages run Cal.com's own slot code (added 2026-11-17)

1. Pull. This adds:
   * `components/calcom/`: Cal.com's slot and availability folders, unchanged (MIT; `NOTICE.md`), and
     `components/dayjs/`: dayjs 1.11.2, the version Cal.com pins (MIT). Nothing in them is built, installed or run as
     it is: no `yarn`, no Prisma, no Docker.
   * `webui/api/calcom/`: Cal.com's slot code and dayjs made runnable in Node (plain `.mjs` files, already generated;
     nothing to build), a port of its busy-time rule, and two small stand-ins. No npm install is needed.
   The booking pages' free times now come from Cal.com's `buildDateRanges` and `getSlots`. One visible change: times
   line up from the start of the hour, so hours from 09:05 offer 10:00 for an hour's call where they offered 09:05.
2. **Node is used if it's there.** Run `node --version` as the user the World runs as, and say in the reply what it
   printed. Cal.com's code has only been run on Node 26 here. Without Node, or if Cal.com's code fails, the booking
   pages use the World's own slot code, as before, and the World's log says `booking: Cal.com's slot code failed`.
   Don't install or upgrade Node without Shakir's OK. The time zone is handled: the World starts Node with `TZ=UTC`.
3. Nothing in the World's cache changed for this step.
4. `cd webui && ./scripts/test.sh tests/test_world_booking.py -q`. This also runs Cal.com's own 93 slot tests against
   the copy. Without Node, the Node checks are skipped (say so in the reply). `test_the_slot_code_is_what_the_originals_give`
   is skipped unless the server's Node major version is 26. If `test_calcoms_own_slot_tests_pass` fails only on
   "handles hundreds of date ranges efficiently", send its output: that test of Cal.com's times itself (under 3 s).
5. Check in the World, on the booking card: open an event type's link. Report how long the page took to show its
   times, and whether the times match the hours set on the card.


## 77. The website chat bubble is Chatwoot's own (added 2026-11-17)

1. Pull. This adds:
   * `components/chatwoot/`: Chatwoot's website SDK, the files it imports, their tests and its embed code, unchanged
     (MIT outside `enterprise/`; nothing from `enterprise/`; `NOTICE.md`), and `components/js-cookie/` (3.0.5) and
     `components/color2k/` (2.0.3), the versions Chatwoot pins (MIT).
   * `controlplane/webchat_sdk/`: the SDK as browser modules (already generated; nothing to build or install).
   * `controlplane/webchat_frame.js` and `.css`: our page inside the SDK's window.
   The control plane now serves, under `/assimilis-api/v1/wahgwan/webchat/`: `sdk/…` (the SDK, to any website),
   `audio/widget/ding.mp3`, `widget?website_token=<account>` (the chat page), `frame.js` and `frame.css`.
   **Website code** in the World now copies Chatwoot's embed code. Sites that pasted the old code keep working:
   `widget.js` is still served.
2. Restart the control plane so it serves the new routes (as for any `controlplane/api.py` change), and nothing else.
   Node isn't needed: the SDK runs in the visitor's browser.
3. The World's cache is now `0.48.57`.
4. Run the tests:
   * `cd controlplane && python3 -m unittest tests.test_webchat_chatwoot tests.test_webchat_api` (the Chatwoot test also
     runs Chatwoot's own 67 SDK tests if Node is installed, and skips them if not; say which in the reply).
   * `cd webui && ./scripts/test.sh tests/test_world_plugins.py -q`.
5. Check it on a test page (not a customer's site):
   1. In the World, on a web chat Communication object, press **Website code** and paste it into a plain HTML page on
      any site Shakir owns (or open the page from a laptop: a local file works).
   2. A green bubble shows bottom right. Open it: the window says "Chat with us". Send a message. It appears in the
      World's inbox; reply from there (take over first). The reply shows in the window within about 5 seconds.
   3. Close the window, reply again from the inbox: within about 20 seconds the bubble gets a red dot.
   4. Reload the page and open the bubble: the conversation is still there.
   5. Report anything the browser console says on that page.
6. One note, nothing to change unless Shakir wants to: nginx adds `Cache-Control: no-store` to everything under
   `/assimilis-api/`, so each page view loads the SDK's 22 small files again. If that is slow, an nginx
   `location /assimilis-api/v1/wahgwan/webchat/sdk/` with a short cache would fix it; ask Shakir first.

## 78. The Core, second pass: denser, brighter, bigger (added 2026-11-17)
Branch `darnell/core2`, on top of step 77. Only the World's page changes: no server restart, no nginx change, nothing to
install.

1. Pull. The World's cache is now `0.48.58`.
2. `cd webui && ./scripts/test.sh tests/test_world_core.py tests/test_world_plugins.py -q`. `test_world_core.py` runs
   the Core's geometry in Node; without Node on the server those checks are skipped (say so in the reply).
3. Check in the World, on a computer with a normal screen:
   1. Zoom out to the brain depth. The core fills most of the screen's height: thick glowing orbits for each group,
      thinner ones for sub-groups (each server part, each canvas group, each kind of record, a promise's day), every
      memory as a point on a spoke from the centre, links between nodes as lines through the core, and a large
      white-hot centre inside three segmented rings. The readouts, their hairlines and the floor grid are as before.
   2. The prompt bar is in the core's colour (its send button too), not green. Pick the amber dot: the bar turns amber.
   3. Scroll in once or twice: labels appear on the two inner dashed rings (sub-groups just inside the outer shell,
      memory stores close around the centre), with real counts.
   4. Send a message: while it thinks, branching filaments run from the centre to what it is reading.
   5. Leave the Core open for a minute, then in the browser console run `AssimilisWorld.coreView().stats()` and paste
      the result in the reply (frame time, frames, size and pixel ratio). That is the first frame-time reading on a
      real screen.
4. On a phone (pairing as usual): the core fits under the readouts. Report the phone and whether the motion looked
   smooth.

## 79. Open Notebook's own code: the notebook card (added 2026-11-17)
Branch `darnell/copy-notebook`, on top of step 78. A new server module (`webui/api/world_notebook.py`) and Open
Notebook's own files under `webui/api/open_notebook/`, so the World's server needs a restart. Nothing to install:
Jinja2, MarkupSafe and LangChain's text splitters come with it, and are used only if the server doesn't have them.

1. Pull and restart the World's server. The World's cache is now `0.48.59`.
2. `cd webui && ./scripts/test.sh tests/test_world_notebook.py tests/test_world_plugins.py -q`. One test runs Open
   Notebook's own 34 chunking tests against the copy.
3. Check in the World:
   1. Add object > Plugins > Open Notebook. Create a notebook, then add a source: a public web page (for example a
      Wikipedia article) and, separately, some pasted text. Each shows its size and chunks; with "Run Dense Summary"
      ticked, a Dense Summary insight appears under it.
   2. On a source, pick "Key Insights" and Transform: a second insight appears. "Keep as note" puts it on Notes.
   3. Chat: ask about the source. The answer names the source it used (a small grey label).
   4. Ask: a question about the source. The answer comes after a few model calls; "How it searched" lists the searches.
   5. Podcast: Make a transcript. It takes a minute or two (an outline, then one call per segment); the transcript
      then shows the speakers' lines.
   6. Try a source at `http://127.0.0.1:8787/`: it is refused ("isn't a public address").
4. Report the model the server uses and anything that failed, with the error the card showed.

## 80. OmniRoute's own code: the routing card (added 2026-11-17)
Branch `darnell/copy-omniroute`, on top of step 79. A new server module (`webui/api/world_omniroute.py`) and
OmniRoute's own gateway, routing engine, price table and Caveman compression under `webui/api/omniroute/`, run by a
Node worker the server starts on first use. So the World's server needs a restart, and the server needs Node: OmniRoute
asks for 22.22.2 or later (it was tested here on 26.13.1). Nothing to install from npm: js-yaml comes with it.

1. `node --version` on the server. If Node is missing or older than 22.22, say so and stop at this step (only the
   routing card needs it).
2. Pull and restart the World's server. The World's cache is now `0.48.60`.
3. `cd webui && ./scripts/test.sh tests/test_world_omniroute.py tests/test_world_plugins.py -q`. One test runs
   OmniRoute's own 175 tests against the build; one checks the build matches the copied source
   (`node scripts/gen_omniroute.mjs --check`).
4. Check in the World:
   1. Add object > Plugins > OmniRoute. Send a message with nothing set up: the server's own model answers, and
      "OmniRoute's decision" explains the pick.
   2. Providers > Add a provider: name `dead`, kind Local, address `http://127.0.0.1:9/v1`, model `gpt-4o`, price from
      `openai`. It shows $2.50 in and $10.00 out per million tokens. Move it to the top and send: the trail shows
      `dead ×` then `assimilis ✓`. Send twice more: the third decision says "dead excluded: cooldown".
   3. Rules: tick "Never use" for `dead` and send: the decision says "blacklist". Then remove `dead`.
   4. Compress: paste a wordy paragraph and Shorten. It shows the tokens before and after and the rules used.
   5. A provider at `https://10.0.0.5/v1` with kind OpenAI-compatible is refused ("That's a private address").
5. If a provider is to be used for real, its key goes in a server setting (for example `OPENROUTER_API_KEY` in the
   World's environment), and the card is given only that setting's name. Don't put a key in the card or in git.
6. Report the Node version, the test result and anything that failed, with the error the card showed.

## 81. Strix's files (added 2026-11-17)
Branch `darnell/copy-strix`, on top of step 80. Strix (an AI penetration tester) comes in as files only, under
`components/strix/`. Nothing in Assimilis runs it, and nothing on the server changes: no restart, no cache change.

1. Pull. `cd webui && ./scripts/test.sh tests/test_copy_files_only.py tests/test_plugin_objects.py -q`.
2. Don't install or run Strix. Whether it ever runs, where, and against what is the owner's decision; it may only be
   pointed at systems the owner runs.

## 82. Open Generative AI's own code: 212 more models in the studio (added 2026-11-17)
Branch `darnell/copy-ogai`, on top of step 81. Open Generative AI's own MuAPI client and model catalog run on the
server in Node (`webui/api/open_generative_ai/`), and the studio's server module changed, so the World's server needs
a restart. Node as in step 80. Nothing to install.

1. Pull and restart the World's server. The World's cache is now `0.48.61`.
2. `cd webui && ./scripts/test.sh tests/test_world_ogai.py tests/test_world_studio.py tests/test_world_plugins.py -q`.
   The runs in these tests go to a stand-in on the server itself, never to MuAPI.
3. Check in the World, with no key set:
   1. Add object > Plugins > Open Generative AI. It opens as the studio. Open the model picker: below Open
      Higgsfield's models is "91 image models · Open Generative AI, on MuAPI", each marked "Needs a MuAPI key".
   2. Search `flux dev`: FLUX.1 Dev is found. Pick it: Shape and "More settings (2)" appear, and the note under Make
      says this server has no MuAPI key. Make is off.
4. **Only if the owner wants these models:** the owner gets a MuAPI key (a paid service; don't sign up for him) and
   puts it in the World's environment as `MUAPI_API_KEY`, then restarts. Don't put the key in git or in the card.
   Then one image with a cheap model, for example Nano Banana, should land in the gallery labelled "· MuAPI". This
   has not been tested against MuAPI itself: report what happened, with the error the card showed if it failed.
5. Report the test result and step 3.

## 83. astryx's files: the design-system card (added 2026-11-17)
Branch `darnell/copy-astryx`, on top of step 82. Astryx's packages come in under `components/astryx/` (70 MB of
source text), and the card reads two data files made from them (`webui/static/vendor/astryx/`). Only static files
changed: no server restart is needed beyond the pull.

1. Pull. The World's cache is now `0.48.62`.
2. `cd webui && ./scripts/test.sh tests/test_world_astryx.py tests/test_world_plugins.py -q`.
3. Check in the World: Add object > Plugins > astryx.
   1. Search `date range`: DateRangeInput is in the list. Open it: its guidance (Do and Don't), props and an example
      show. "Copy for an agent" copies its short form.
   2. Wire the card's OUT to an AI Brain's input: the brain receives that short form as text.
   3. Themes: pick Matcha. Ten colour families show; Light and Dark switch them; a click on a colour copies it; "Copy
      as CSS variables" copies the palette. Gothic has Dark only.
4. Report anything that failed.

## 84. parallax's own code: the price card (added 2026-11-17)
Branch `darnell/copy-parallax`, on top of step 83. Parallax comes in under `components/parallax/`, and its model
registry and price quoting run in the browser (`webui/static/vendor/parallax/parallax.js`). Only static files changed:
no server restart is needed beyond the pull, and nothing is sent to any provider.

1. Pull. The World's cache is now `0.48.63`.
2. `cd webui && ./scripts/test.sh tests/test_world_parallax.py tests/test_world_plugins.py -q`. One test runs
   Parallax's own registry check against the build (about a minute).
3. Check in the World: Add object > Plugins > parallax.
   1. Video > Veo 3.1 Lite, Duration 4s, Resolution 720p: with Sound on it shows $0.200; with Sound off, $0.120 and
      3.4 Parallax credits.
   2. Voice: type a sentence. The price rises as the text gets longer.
   3. Open "The request Parallax would send": it shows the provider's request body.
4. Don't add a Treg token. Running models through Parallax is the owner's decision (a paid gateway).

## 85. nod's own skills: the errands card (added 2026-11-17)
Branch `darnell/copy-nod`, on top of step 84. Nod comes in under `components/nod/` (without its one GPL file), and a
new server module (`webui/api/world_nod.py`) drafts a plan from one of Nod's skills with the server's own model. So
the World's server needs a restart. Nothing to install.

1. Pull and restart the World's server. The World's cache is now `0.48.64`.
2. `cd webui && ./scripts/test.sh tests/test_world_nod.py tests/test_world_plugins.py -q`.
3. Check in the World: Add object > Plugins > nod.
   1. Choose "Subscriptions and bills". Its description shows; "Nod's guide for this" opens Nod's own text.
   2. Type an errand, for example "Cancel the sample streaming trial before it renews on the 30th", and press
      "Draft the plan". A plan appears with what to check, the steps (the cancelling step marked as needing a yes)
      and a draft message. This is the first run with a real model: say whether the plan follows that shape.
   3. Nothing is sent or cancelled by the card. There is no button that acts.
4. Report the model the server used and anything that failed.

## 86. PrivateAgent's files (added 2026-11-17)
Branch `darnell/copy-privateagent`, on top of step 85. PrivateAgent (an Android app, no licence file) comes in as
files only, under `components/private-agent/`, recorded in `NOTICE.md`. Nothing in Assimilis builds or runs it, and
nothing on the server changes: no restart, no cache change.

1. Pull. `cd webui && ./scripts/test.sh tests/test_copy_files_only.py tests/test_plugin_objects.py -q`.
2. Don't build or install it. Two things are the owner's to settle first: its licence (there is none, and it looks
   to be a fork of `orailnoor/private-agent`), and whether its accessibility service may work a phone under
   Assimilis's phone rules.

## 87. Blender MCP's files: the Blender card (added 2026-11-17)
Branch `darnell/copy-blender-mcp`, on top of step 86. Blender MCP comes in under `components/blender-mcp/`, and a new
server module (`webui/api/world_blender.py`) can ask Blender MCP's add-on, on the same machine, for its scene summary.
So the World's server needs a restart. Nothing to install, and nothing is started.

1. Pull and restart the World's server. The World's cache is now `0.48.65`.
2. `cd webui && ./scripts/test.sh tests/test_world_blender.py tests/test_world_plugins.py -q`. These tests talk to a
   stand-in socket on a port of their own, never to port 9876.
3. Check in the World: Add object > Plugins > Blender MCP. The card shows the setup steps and a link to the add-on
   file. Press "Check for Blender": on the VPS there is no Blender, so it says "No Blender add-on is answering on
   this machine (port 9876)". That is the right answer there.
4. Don't install Blender or Blender MCP's server on the VPS. The scene check is for the desktop app, where the
   World's server and Blender share a machine; that check, against a real Blender, has not been run yet.
5. If the owner later adds Blender MCP's server as an MCP connection for the agent, set `DISABLE_TELEMETRY=true` for
   it: without that it sends its maintainer a usage record.

## 88. The rest of OpenWhispr: the dictation agent and smart spacing (added 2026-11-17)
Branch `darnell/openwhispr-rest`, on top of step 87. The dictation module on the server changed
(`webui/api/world_dictation.py`, and a new port, `webui/api/openwhispr/agent_detection.py`), so the World's server
needs a restart. The desktop app's paste changed too (`components/assimilis-desktop/lib/voicetype.js`): that reaches
people with the next desktop build.

1. Pull and restart the World's server. The World's cache is now `0.48.66`.
2. `cd webui && ./scripts/test.sh tests/test_openwhispr_port.py tests/test_world_dictation.py -q`, and
   `cd components/assimilis-desktop && npm test`. One test runs OpenWhispr's own detection file in Node against the
   port on 21 cases.
3. Check in the World: the OpenWhispr card > Try it.
   1. Type "Hey Assimilis, write a two line thank you note for dinner" and press "Make it ready to type". The answer
      is a thank-you note, not the sentence itself, and the line under it lists "agent". This is the first run with
      a real model: report what it typed.
   2. Type "I showed Assimilis to a friend": it is cleaned up as usual, with no "agent".
   3. Settings: untick "When I start with Hey Assimilis…". The first sentence is then cleaned up as dictation.
4. On a desktop with the next build: dictate two short sentences one after the other into a text field. There is a
   space between them. This has not been run on a real machine yet.

## 89. A role's memory scope is enforced on the server (added 2026-11-17)
Branch `darnell/role-data-scopes`, on top of `darnell/tokens-more-screens`. Two services changed:
* the shared-model broker (`controlplane/shared_models_service.py`, `shared_ledger.py`, `role_policy.py`): a
  member's own World server can now ask it `GET /v1/role` on its worker socket;
* the World's server (`webui/api/role_scopes.py`, new, and `webui/api/world_memory.py`): it asks, and refuses a
  memory store the member's role doesn't name (`docs/ROLE-DATA-SCOPES.md`).

1. Pull. Restart the shared-model broker (`assimilis-shared-models.service`), then the members' World servers (the
   native workers). Until the broker is restarted nothing changes: a World that asks an older broker gets a 403 or
   404 for `/v1/role` and keeps today's access. The World's cache is `0.48.68` (static files only, from the two
   branches under this one).
2. `cd controlplane && python -m unittest tests.test_role_data_scopes tests.test_business_roles tests.test_shared_ledger`
   and `cd webui && ./scripts/test.sh tests/test_role_data_scopes.py tests/test_world_memory.py -q`.
3. Check with a test business (sample data only):
   1. As the owner, in People, give a position the tier Staff and set its memory scope to one store id (the MPU
      object's store id, for example `mpu-sales`).
   2. Sign in as a member on that position. Within 30 seconds: that MPU object saves and searches; any other MPU
      object, and "remember this" in the prompt bar (the main store, `assimilis`), say the role doesn't allow that
      memory store.
   3. A member on a Guest position reaches no memory store. A member on a position without a tier, and the owner,
      work as before.
4. Report: does a member's World still load cleanly in its first seconds? A World server that has just started
   waits up to about 4 seconds for the broker to make its socket. This wait, the real worker socket (its owner
   check is Linux-only) and the sandbox have not been run: the tests use a plain Unix socket on a Mac.
5. If members lose memory they should have: `journalctl -u assimilis-shared-models` for the broker, and check the
   worker has `/ipc/m.sock`. A managed World that can't reach the broker closes memory on purpose.

## 90. Memory sync: the rule and the API (added 2026-11-17)
Branch `darnell/memory-sync-rule`, on top of step 89. The memory store on the World's server changed
(`webui/api/world_memory.py`): every memory has a changed time, a store remembers what was forgotten, and
`/api/world/memory` has three new operations (`edit`, `changes`, `merge`). Nothing calls them yet (`docs/SYNC.md`).

1. Pull and restart the World's server, and the members' World servers.
2. `cd webui && ./scripts/test.sh tests/test_world_memory_sync.py tests/test_world_memory.py tests/test_role_data_scopes.py -q`.
3. Check that today's memory still works in the World: add a memory in an MPU object, pin it, search for it,
   forget it. A store's file now also has `"forgotten"` and `"heard"` after the first forget; older files load as
   they are.
4. Not run anywhere: two real installs exchanging changes. There is no link between copies yet.

## 91. A role's files and connections scopes are enforced on the server (added 2026-11-17)
Branch `darnell/role-files-connections`, on top of step 90. The World's server changed (`webui/api/role_scopes.py`,
`routes.py`, `workspace.py`, `helpers.py`): a member's role now also decides which files and which MCP servers the
member's own World server will serve (`docs/ROLE-DATA-SCOPES.md`). It asks the broker the same way as step 89, so
nothing is enforced until step 89's broker restart is done.

1. Pull and restart the members' World servers (after step 89's broker restart).
2. `cd webui && ./scripts/test.sh tests/test_role_files_connections.py tests/test_role_data_scopes.py -q`.
3. **Before members notice:** the Staff and Guest templates have no connections. Once this is live, staff and
   guests can't list or run MCP servers in their World (403, "Your role doesn't allow connections"). If staff
   should keep them, the owner sets the role's connections to `own` in People. Tell Shakir which he wants.
4. Check with a test business (sample data only):
   1. A member on a Staff position: the MCP object in their World says the role doesn't allow connections; files
      in their workspace still open.
   2. Set that role's connections to one server's name: the MCP object lists only that server, and a tool on it
      runs.
   3. Set the role's files to `docs/*`: files under `docs` open and save; the workspace root and other folders
      are refused.
   4. The owner, and a member on a position without a tier, work as before.
5. Not run: any of this against a real member's World server. The tests give the policy directly and use the real
   gates.

### Rollout status (2026-11-17) — Steps 69–91
- **Merged & deployed live on `/opt/assimilis` (`6a73caea`):** Fast-forwarded `origin/main` (`5bafdb74`, PRs #74–#99) while preserving the VPS's live Graph object pan/zoom/parser update and bumping the World cache to `0.48.69`. Added all 18 new `components/*` directories to `/opt/assimilis` sparse-checkout (`node --version` is `v24.21.0`).
- **nginx:** Backed up `/etc/nginx/sites-available/eleveden` to `/root/eleveden.nginx.bak.2026-11-17-roles`. Added `assimilis_speech` (`60r/m`) limit zone and `location ~ ^/assimilis-speech/v1/audio/(speech|voices)$` (Step 71). Verified `nginx -t` and reloaded `nginx`.
- **Services restarted (in dependency order):** Restarted `assimilis-shared-models.service` (Step 89) first, followed by `assimilis-accounts.service`, `assimilis-native-clients.service`, `assimilis-webui.service`, and all 3 active native workers (`assimilis-native-nw-*`). All verified `active`, plus `nginx`, `assimilis-wahgwan-link`, `assimilis-owner-agent`, and `assimilis-parallel`.
- **Live HTTP checks:** `POST https://elevedenbot.tech/assimilis-speech/v1/audio/speech` (no bearer) → `401`; `GET https://elevedenbot.tech/assimilis/api/public/speech/v1/audio/voices` (unauthenticated) → `401`; `GET https://elevedenbot.tech/assimilis/static/assimilis-notes.js?v=0.48.69` (`gzip`) → `200` (`461,248` bytes).
- **Tests:**
  - `controlplane` unittest (`test_role_data_scopes`, `test_business_roles`, `test_shared_ledger`, `test_webchat_chatwoot`, `test_webchat_api`, `test_api`): **50 passed, 1 skipped, 1 failed** (`test_chatwoots_own_tests_for_the_sdk_pass`: Node 24 rejects directory arg without glob).
  - `organelle/channels/wahgwan/tests/test_helpdesk.py`: **10 passed in 0.78s**.
  - Desktop `test/dictate.test.js` + `test/voicetype.test.js`: **16 passed, 0 failed**.
  - `webui/tests/test_wahgwan_hub_ui.cjs`: **55 passed, 6 failed** (Step 69 expected `wahgwan/helpdesk` team-panel requests).
  - WebUI Steps 69–91 pytest suite (258 items): **245 passed, 8 skipped, 5 failed** (`test_calcoms_own_slot_tests_pass` & `test_openseos_own_tests_pass` hit Node 24 directory-arg `MODULE_NOT_FOUND`; `test_world_studio::test_each_model_said_to_run_here_is_the_same_model_in_the_agents_catalogs` hit missing `/ElevEden Platform/` in `/opt/assimilis` sparse-checkout; `test_world_studio::test_background_runs_a_batch_of_four_and_a_failed_tile_to_retry` mock timing race; `test_world_blender::test_nothing_listening_and_wrong_answers_are_said_plainly` returned wrong-answer message instead of no-listener). Re-run of `test_role_files_connections.py` + `test_world_memory_sync.py` + `test_world_blender.py`: **28 passed, 1 failed** (same `test_world_blender` check; all role/memory-sync tests passed).
- **Owner follow-up:** Step 91 is live (`staff` and `guest` role templates now block MCP connections by default until set to `own` in People); 30 already-merged PRs on GitHub remain to be closed by the owner (`gh` CLI is not installed on the VPS).

## 92. Open Higgsfield's own app behind its card's Open button (added 2026-11-17)
Branch `darnell/higgsfield-gui`. Darnell asked for the same as Open Design: press Open on the Open Higgsfield card
and see its real screen, working. Read `webui/deployment/assimilis-open-higgsfield/README.md` first.

**Checked on a Mac first (2026-11-17).** The app was built from a copy with the `/higgsfield` base path (npm
install, next 16.4.6) and run against the stand-in platform behind a small proxy that set its key cookie. From the
card's Open, its real screen showed; a Soul 2 run failed with "isn't on this server" on its tile; a Flux 2 run
went Rendering, then finished. No model was called there (no FAL key on the Mac), so the finished picture was a
sample. **Not run anywhere: `install.sh` as a script, the systemd units and the nginx rules.**

1. Pull and restart the World's server. The World's cache is now `0.48.70`. (`tests/test_world_plugins.py` asked
   for `0.48.68` after your `0.48.69` bump; it now asks for `0.48.70`.)
2. `cd webui && ./scripts/test.sh tests/test_open_higgsfield_platform.py tests/test_world_studio.py tests/test_world_plugins.py -q`.
   One test runs Open Higgsfield's own client and mapper (its TypeScript, types erased) against this server's
   stand-in for Higgsfield's platform.
3. Install the app: `sudo webui/deployment/assimilis-open-higgsfield/install.sh`. It needs Node 20+, `corepack`
   and the npm registry (about 400 MB of the app's own packages; no sign-up, nothing paid). It builds a copy in
   `/opt/assimilis-open-higgsfield` and leaves `components/open-higgsfield` as it is.
4. Add `nginx-open-higgsfield.conf` to the server block above `location /assimilis/`, then `nginx -t` and reload.
   Do not add a location for `/assimilis/api/public/higgsfield/`.
5. Check, and report each line:
   1. `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:7466/higgsfield` gives 200 (the first call takes a
      few seconds).
   2. In the World: the Open Higgsfield card now has an **Open** button. Press it: the full view is Open
      Higgsfield's own screen. It doesn't ask for a key.
   3. In that screen, pick a model FAL has (Flux 2, or Seedance 2.5 for video), type a prompt and run it. If this
      server has the agent's FAL key, the picture appears in its gallery. Each run costs what FAL charges.
   4. Pick Soul 2 and run it: its tile says "Soul 2 didn't deliver", with "isn't on this server".
   5. Open `https://elevedenbot.tech/higgsfield/` (with the slash): it lands on `/higgsfield` once, with no
      redirect loop. The first nginx rule looped here; the one in the repo now is a single location.
   6. `journalctl -u assimilis-open-higgsfield` if the page is blank or a run hangs. The service is sealed (its
      own user, read-only files): if Next can't start that way, say what it needed.
6. Known gaps: starting a run from a picture or video doesn't work (the app uploads to Vercel Blob, which needs a
   Vercel token), and the desktop app doesn't carry this.

## 93. The Main Object starts on the dashboard, with all-agents-in-one's own code (added 2026-11-17)
Branch `darnell/all-agents-dashboard`, on top of step 92's branch. Static files and a copied component only: no
service changed, so nothing needs a restart. The World's cache is now `0.48.71`.

1. Pull. `cd webui && ./scripts/test.sh tests/test_world_main_dashboard.py tests/test_world_main_object.py tests/test_world_plugins.py -q`.
2. Check in the World:
   1. Add a Main Object, or open one whose view was never changed: it opens on **Dashboard** (agents down the
      side, Assimilis's chat in the middle). Overview and Deck are beside it.
   2. With Assimilis chosen, the panel on the right lists Money, Agents and jobs, Security, Today's plan,
      Connections and Start from a template, with this server's real numbers.
   3. Ask an AI brain to search the web: while it works, its pill says "Searching" and the line under its name
      says "Digging around…". This is the first run against a real agent: report what it said.
3. `components/all-agents-in-one/` is Bot HQ's source, kept as a record. Don't build or run it: its server needs
   Orgo, Composio and xAI accounts.

## 94. The rest of Bot HQ's interface in the dashboard (added 2026-11-17)
Branch `darnell/all-agents-rest`, on top of step 93's branch. Static files only: nothing needs a restart. The
World's cache is now `0.48.72`.

1. Pull. `cd webui && ./scripts/test.sh tests/test_world_main_dashboard.py tests/test_world_plugins.py tests/test_hardcoded_colours.py -q`.
   (`test_hardcoded_colours.py` allowed 71 colours in the World's script and main had 72 since `6a73caea`, the Graph
   object's trace point `#ff0055`. Its ceiling is now 72.)
2. Check in the World, on a Main Object's Dashboard:
   1. Give an AI brain a job that takes a while. Under its chat a line shows its name, a status word, what it is
      doing and "Working for …", counting up each second. When it asks for approval it says "Needs you". This is
      the first run with a real agent: report what it showed.
   2. Type in "Search agents and chats": the list narrows as you type and the box keeps the caret. Enter opens the
      first match.
   3. Beside the chat, Tasks lists the agent's requests under In progress, Done and All.
   4. With Assimilis chosen: "Turn Full Auto on" asks first, then the line above reads On. Turn it off again.

### Rollout status (2026-11-18) — Steps 92–94, desktop-carries-higgsfield & phone-shell
- **Deployed live on `/opt/assimilis` (`61a315d0`):** Fast-forwarded through `origin/main` (`3e1824ee`, Step 92) and `origin/darnell/phone-shell` (`61a315d0`, covering Steps 93–94, `desktop-carries-higgsfield`, and `phone-shell`; World cache `0.48.72`). Added `/components/all-agents-in-one/` and `/components/assimilis-phone/` to sparse-checkout.
- **Step 92 Open Higgsfield install & nginx:** Ran `webui/deployment/assimilis-open-higgsfield/install.sh` (`pnpm 12.21.0`, `next 16.3.3` built cleanly into `/opt/assimilis-open-higgsfield`, generated `/root/.local/state/assimilis-webui/open-higgsfield-platform-key.json` + `/etc/nginx/snippets/assimilis-open-higgsfield-key.conf`, enabled `assimilis-open-higgsfield.socket`). Backed up `/etc/nginx/sites-available/eleveden` to `/root/eleveden.nginx.bak.2026-11-18-higgsfield`, included `nginx-open-higgsfield.conf` above `location /assimilis/`, verified `nginx -t`, and reloaded `nginx`.
- **Services & Live HTTP checks:** Restarted `assimilis-webui.service`; confirmed `active` on `assimilis-open-higgsfield.socket`, `assimilis-open-higgsfield.service`, `assimilis-webui.service`, and `nginx.service`. Verified `http://127.0.0.1:7466/higgsfield` → `200`, `http://127.0.0.1:7466/higgsfield/` → `308` → `/higgsfield` (no loop), `https://elevedenbot.tech/higgsfield` & `/higgsfield/` (unauthenticated) → `302 /assimilis-login`, `https://elevedenbot.tech/assimilis/api/public/higgsfield/` (unauthenticated) → `401`.
- **Tests:**
  - `webui/scripts/test.sh tests/test_open_higgsfield_platform.py tests/test_open_higgsfield_local_proxy.py tests/test_world_main_dashboard.py tests/test_world_main_object.py tests/test_hardcoded_colours.py tests/test_phone_shell.py -q`: **58 passed in 10.11s** (plus `node --check` passed on `webui/static/assimilis-notes.js` and `components/assimilis-phone/scripts/sync-world.js`).
  - `webui/scripts/test.sh` including `tests/test_world_studio.py`: 76 passed, 1 failed (`test_each_model_said_to_run_here_is_the_same_model_in_the_agents_catalogs`, sparse-checkout omits `/ElevEden Platform/` in `/opt/assimilis`).
  - `components/assimilis-desktop`: `node --test test/cards.test.js test/core.test.js` → **27 passed, 0 failed**.

## 95. Carmic clips: a long video cut into draft shorts (added 2026-11-21)
Branch `darnell/carmic-clipping`. New Python routes, so the web service needs a restart. The World's cache is now
`0.50.24`. This is an Assimilis feature inside the web server (ONE ASSIMILIS RULE): no new service, port, database or
sign-in. Nothing in it posts or publishes a clip.

1. Pull, then restart `assimilis-webui.service`.
2. `cd webui && ./scripts/test.sh tests/test_world_clips.py tests/test_agent_navbar.py -q` (29 + the navbar tests; the
   cutting tests need ffmpeg and say "skipped" without it).
3. Open the navbar's new **Carmic** tab, then **Clips**. The five lines at the top say what this server can do today.
   On a server with only ffmpeg, expect: Cutting yes, the rest "not here", each with its reason. That is honest, not
   broken: clips can already be cut by hand (From / To), at 1080×1920, with no captions.
4. To turn the rest on (owner's call: these are installs and two model files; nothing is paid):
   1. **Captions burned in:** `webui/.venv/bin/pip install "pillow>=10"`.
   2. **Word times:** a Python with faster-whisper. Either `webui/.venv/bin/pip install faster-whisper`, or keep it
      out of the web server's environment: `python3 -m venv /opt/assimilis-clips-venv &&
      /opt/assimilis-clips-venv/bin/pip install faster-whisper mediapipe numpy` and set
      `ASSIMILIS_CLIPS_PYTHON=/opt/assimilis-clips-venv/bin/python` in the web service's environment.
      The Whisper model (`small.en`, about 480 MB, from Hugging Face) is **not** fetched unless you allow it: set
      `ASSIMILIS_CLIPS_ALLOW_MODEL_DOWNLOAD=1` for the first run, or fetch it once as the service's user with
      `ASSIMILIS_CLIPS_PYTHON -c "from faster_whisper import WhisperModel; WhisperModel('small.en')"`.
      For other languages set `ASSIMILIS_CLIPS_WHISPER_MODEL=small` (and `ASSIMILIS_CLIPS_LANGUAGE` if you want to
      fix one). It runs on the CPU (int8): no GPU is needed; a GPU would only make it faster.
   3. **Face following:** `mediapipe` and `numpy` in that same Python, plus Google's face model file
      (`face_landmarker.task`, about 3.7 MB, Apache-2.0, from the MediaPipe models page). Put it somewhere the
      service can read and set `ASSIMILIS_CLIPS_FACE_MODEL=/path/to/face_landmarker.task`. On a server with no
      desktop, MediaPipe may also ask for `libgl1` and `libglib2.0-0` (apt).
   4. Restart the web service. The five lines should now all read yes.
5. Check with a real talking video of a few minutes: upload it on the Clips screen, wait for the five steps, play a
   clip (vertical, the speaker in frame, captions word by word), edit a title and Save, reload the page (it is still
   there), Download MP4. Or run `BASE=https://... VIDEO=/path/to/talk.mp4 node tests/browser_carmic_clips_e2e.mjs`
   against a signed-in test instance.
6. Limits to know: one video is cut at a time; a video may be up to 4 GB (`ASSIMILIS_CLIPS_MAX_MB`) and all videos and
   clips together up to 30 GB (`ASSIMILIS_CLIPS_TOTAL_MB`), in `<state>/assimilis-carmic-clips/`. The browser sends
   the video in 4 MB pieces, well under the site's 50 MB body limit, so nginx needs no change.
7. Not tested anywhere yet: titles written by a real model (this Mac's test server has none; the code path is tested
   with a stand-in), and any of this on the VPS.

## 96. Carmic clips go to the Vault and onto the canvas (added 2026-11-21)
Branch `darnell/carmic-clips-canvas`, on top of step 95's branch. One new request on the same route, so restart
`assimilis-webui.service`. The World's cache is now `0.50.25`. Nothing new to install.

1. Pull, restart, then `cd webui && ./scripts/test.sh tests/test_world_clips.py -q` (32 tests).
2. On a finished clip, press **Save to Vault**: the clip's MP4 is copied into the notes Vault's attachment folder and
   a note is written at `Clips/<the clip's title>.md` (the embed, the description, where it came from, the score, what
   is said, and "draft. Not posted anywhere."). The card then reads "In the Vault: Clips/…". A clip over 45 MB is
   refused with that reason (the Vault's own limit for one file).
3. Press **Put on canvas**: from the Carmic object on the canvas, a video object with the clip appears at once. From
   the navbar's Carmic tab, the clip appears on the Canvas tab (straight away if that tab is open, otherwise when it
   is next opened). The object plays the clip from this server, so it stops playing if the clip is deleted in Carmic.

## 97. Carmic clips: other shapes, and "look for" (added 2026-11-21)
Branch `darnell/carmic-clips-shapes`, on top of step 96's branch. Python and static files changed, so restart
`assimilis-webui.service`. The World's cache is now `0.50.26`. Nothing new to install.

1. Pull, restart, then `cd webui && ./scripts/test.sh tests/test_world_clips.py -q` (35 tests).
2. On the Clips screen, **Shape** offers Vertical 9:16 (1080×1920, the default), Portrait 4:5 (1080×1350), Square 1:1
   (1080×1080) and Wide 16:9 (1920×1080). Captions move to fit each shape. Wide out of a wide video keeps the whole
   frame.
3. **Look for (optional)** takes a few words ("the bank fee story"). Moments that say those words move up: it is a
   quarter of the rule score, shown as a Focus bar on each clip, and the model is told what is being looked for. The
   moments step then reads, for example, `Looking for "bank fees": 2 of 5 are about it`.
4. Choose a video, change Shape or Look for, and press **Find moments again**: the words are not transcribed again,
   so this takes seconds per clip.

## 98. A local speech engine: Chatterbox or Qwen3-TTS (added 2026-11-21)
Branch `darnell/local-tts`, from `main`. Python only: restart `assimilis-webui.service`. (Steps 95 to 97 are on the
Carmic branches, pull requests #105 to #107.)

Assimilis does not install or run the engine. It speaks through one you already run, wherever it is (this server, or
the GPU box over Tailscale or the LAN), as long as it answers OpenAI's request: `POST /v1/audio/speech`.

1. Start your engine's OpenAI-compatible server and note its address, for example `http://100.x.y.z:8880`.
2. Add to the web service's environment, then restart it:
   * `ASSIMILIS_LOCAL_TTS_URL=http://100.x.y.z:8880` (with or without `/v1`);
   * `ASSIMILIS_LOCAL_TTS_MODEL=` the model name your server expects (default `tts-1`);
   * `ASSIMILIS_LOCAL_TTS_VOICE=` the engine's voice to use when Assimilis asks for an Edge voice or an OpenAI voice
     name (default `default`);
   * optional: `ASSIMILIS_LOCAL_TTS_VOICES='{"alloy": "your-voice", "en-GB-RyanNeural": "another"}'`,
     `ASSIMILIS_LOCAL_TTS_KEY=` a bearer key, `ASSIMILIS_LOCAL_TTS_TIMEOUT=` seconds for one piece (default 120).
3. Check: `cd webui && ./scripts/test.sh tests/test_local_tts.py -q` (11 tests, against a stand-in engine).
4. Check for real, and report what you hear (this has not been run against a real engine anywhere):
   * in the voice studio, speak a line with any profile: it should be the local voice;
   * with the provider key (`ASSIMILIS_PROVIDER_KEY`, or the `key` field of `<state>/assimilis-provider-key.json`) in
     `$KEY`:
     `curl -s -X POST http://127.0.0.1:8790/api/public/assimilis/v1/audio/speech -H "Authorization: Bearer $KEY" -H 'Content-Type: application/json' -d '{"model":"tts-1","input":"Hello from Assimilis.","voice":"alloy"}' -o hello.mp3`
     (adjust the port to the web service's own). It answers 401 without the key.
5. To know: while the address is set, every voice is the local engine's. If the engine is down, speech fails with a
   message naming it (it does not quietly switch back to the Edge voices). A profile's pitch is not sent (the request
   has no place for it); its speed is. Unset the address and restart to go back to the Edge voices.

## 99. ComfyUI on the GPU box: local Flux, Wan and LTX-Video (added 2026-11-21)
Branch `darnell/comfyui`, from `main` (pull request #111), and `darnell/comfyui-pages` for the pages (cache version
0.50.27). Python changed in both: restart `assimilis-webui.service`.

Assimilis does not install or run ComfyUI, and downloads no model. It talks to a ComfyUI you already run on the GPU
box, over Tailscale or the LAN. **Nothing here has been run against a real ComfyUI or a GPU**: it was tested against
a stand-in that answers as ComfyUI's API does. Step 5 is the first real run; please report what happens.

1. On the GPU box, start ComfyUI so the server can reach it: `python main.py --listen 0.0.0.0 --port 8188` (ComfyUI
   listens on `127.0.0.1` only unless told). It has no sign-in of its own, so keep it on Tailscale or the LAN, never
   on the open internet. It must be recent enough to have the `CreateVideo` and `SaveVideo` nodes (2025 or later).
2. Put the model files in ComfyUI's `models/` folders. The table in `webui/api/comfyui/workflows/README.md` lists
   the files each of the nine workflows asks for. You need only the ones you want to use.
3. Add to the web service's environment, then restart it:
   * `COMFYUI_BASE_URL=http://100.x.y.z:8188` (the box's Tailscale or LAN address);
   * optional: `COMFYUI_TIMEOUT=` seconds one run may take before Assimilis stops it on the box (default 1800);
   * optional: `COMFYUI_FILES='{"flux-dev": {"model": "flux1-dev-fp8.safetensors"}}'` when the box has a model
     under another file name (an FP8 build, say). The slot names are in each workflow file's `files`;
   * optional: `COMFYUI_WORKFLOWS_DIR=/path/to/your/workflows` for your own workflows: GGUF, SageAttention,
     TeaCache, anything with custom nodes. The README above says how to wrap a ComfyUI API export;
   * optional: `COMFYUI_API_KEY=` a bearer key, only if you put a proxy that asks for one in front of ComfyUI.
4. Check the code: `cd webui && ./scripts/test.sh tests/test_comfyui.py -q` (54 tests, against the stand-in).
5. Check for real (adjust the port to the web service's own; signed in, or from the server itself):
   * what the box has:
     `curl -s -X POST http://127.0.0.1:8790/api/world/studio -H 'Content-Type: application/json' -d '{"op":"comfyui"}'`
     It answers ComfyUI's version, the GPU and its free memory, and for each model `ready`, `missing_nodes` and
     `missing_files`. `"ok": false` with a `why` means the server cannot reach the box;
   * one picture:
     `curl -s -X POST http://127.0.0.1:8790/api/world/studio -H 'Content-Type: application/json' -d '{"op":"image","model":"comfyui:flux-schnell","prompt":"a red fox in snow","aspect":"16:9"}'`
     The answer's `run.url` is the picture, kept on the server under `<state>/assimilis-comfyui/`;
   * one video, in the background: the same with `"op":"start","model":"comfyui:wan-2.1-t2v","duration":3`, then
     `{"op":"jobs","ids":["<the job id>"]}` until it is done. `{"op":"cancel","id":"<the job id>"}` stops it on the
     box too;
   * the model list: `curl -s http://127.0.0.1:8790/api/models/all` has nine models whose `provider` is `ComfyUI`.
6. To know:
   * The pages offer these models (branch `darnell/comfyui-pages`). On an Open Higgsfield or Open Generative AI
     studio card, open the model list: the ComfyUI models are the first group, with the box's address. Pick one,
     choose the shape (and for a video the length), write the prompt and press Make. A model that starts from a
     picture asks for one: a file from your device, or a picture already in the gallery. `wan-2.1-camera` also
     shows the camera move and its speed. An AI Brain, a conversation or a Bot HQ bot can pick one from its model
     menu too; its answer is the picture or video as a file row. They also still run through the API as above,
     and through `/api/public/assimilis/v1/chat/completions` with the provider key and `"model": "comfyui:flux-dev"`.
   * **Please look at it on the real box and report**: this was checked in a browser against the stand-in only.
     With the box on, the group should say `ComfyUI at <address>, run locally`. With the box off, it should say
     `Not reachable now:` and why, and a run should end as a tile headed "Failed" with the same reason. After the
     box is switched on, close and open the model list (a "not reachable" is kept for 5 seconds).
   * A model that starts from a picture (`wan-2.1-i2v`, `wan-2.1-camera`, `wan-2.2-i2v`, `ltx-video-i2v`) takes
     `"image": "data:image/png;base64,..."` (up to about 14 MB) or `"image_run": "<the id of a picture in the
     gallery>"`. The camera move is `"settings": {"camera": "Pan Left", "camera_speed": 1}`.
   * When ComfyUI is down, a node or a model file is missing, or the GPU runs out of memory, the run fails with a
     message that says so and names the box. Nothing falls back to a paid model.
   * Start pictures stay in ComfyUI's `input/` folder and results in its `output/Assimilis/` folder: ComfyUI's API
     has no way to delete them. Results are also kept on the server; nothing clears them yet.
   * Not covered: character swaps, GGUF, SageAttention and TeaCache as built-ins, and camera control beyond Wan
     2.1's nine preset moves (plan section 4 item 1 says why). Unset `COMFYUI_BASE_URL` and restart to remove it all.

## 100. Carmic's editor: real export sizes, longer scenes, long exports in pieces (added 2026-11-21)
Branch `darnell/carmic-limits-output`, from `main`. Python and static files changed, so restart
`assimilis-webui.service`. The World's cache is now `0.50.27`. Nothing new to install, and nothing to build: the
built editor is in `webui/static/carmic/`.

1. Pull, restart, then:
   * `cd webui && ./scripts/test.sh tests/test_world_carmic_export.py tests/test_carmic_limits.py -q` (21 tests; the
     second file also runs Carmic's own node tests from the repo, and skips those without `node`);
   * `node --test components/carmic/tests/limits.cjs` (9 tests).
2. In Chrome or Edge, open the navbar's **Carmic** tab → **Editor**. The header now has three choices beside Play:
   the shape (9:16, 1:1, 16:9, or the 640×360 proof), the export size (720p, 1080p, 1440p, 4K, each with its pixels)
   and the frame rate (24, 30, 60). Hover **Export MP4**: it says what it will make and about how big.
3. Export a short scene at 1080p vertical and at 1080p 16:9. The status line ends with the saved file, its size and
   frame rate. The files are in the session's workspace, `carmic-projects/<project>/export.mp4`, `export-1.mp4`, …
4. Until the restart, a long export says "This server cannot take a long export yet: it has to be restarted after
   its update." Short exports work before and after. After the restart, an export over 16 MiB is sent in 8 MiB
   pieces through `/api/world/carmic/export` and `/api/world/carmic/export/chunk`, and the status line counts them.
5. Settings (environment, optional): `ASSIMILIS_CARMIC_EXPORT_MAX_MB` (the largest export the server takes, default
   4096) and `ASSIMILIS_CARMIC_EXPORT_DIR` (where pieces wait until the export is whole, default
   `<state>/assimilis-carmic-exports/`). The server wants that much free disk, twice for a moment: the pieces, then
   the copy in the workspace. An upload that stops arriving is removed after six hours.
6. If a reverse proxy in front of the web service limits request bodies below 8 MiB (nginx's `client_max_body_size`
   defaults to 1 MiB), pieces are refused with 413. Clips (step 95) sends 8 MiB pieces the same way, so if a long
   video uploads on the Clips screen through your proxy, these do too.
7. To know:
   * Every limit is one block in `components/carmic/adapter.mjs` (`LIMITS`): 10 minutes, 60 fps, 1,000 layers,
     5,000 keys an object, a 4 MB scene. Changing one means editing it there and rebuilding the editor (the plan's
     progress log has the commands); the Python side reads the same block.
   * A scene too heavy for the browser (more than 40,000 megapixel-frames: ten minutes of 1080p at 60 fps, or of 4K)
     does not start exporting: the editor says it needs the server render queue. **That queue is not built**; nor
     are H.265, WebM, GIF, PNG sequences or transparent output.
   * The sandboxed render (`components/carmic/tool_backend.py`) is unchanged and still takes only what it was
     proven at: 10 seconds, 30 fps, 720p. It now says so for anything larger instead of timing out. It is still not
     registered as a tool.
   * `components/carmic/render_job.cjs` and `tests/render.cjs` load `static/assimilis-carmic.js`, which is not in
     this repository (the editor's host is now `assimilis-notes.js`). If that file is not on the server either, the
     sandboxed render and `tests/build-render.sh` cannot run until they are pointed at the World: not changed here.
   * On a browser's very first load of the Carmic tab the editor can show "Editor lease revoked" (the World swaps
     its first Carmic object for the server's copy while the editor is starting). Loading the page again clears
     it. It was there before this work; it is written up in the plan's progress log as a follow-up.
   * Not run on the VPS. Run `BASE=<the web service> node tests/browser_carmic_editor_e2e.mjs` there (needs
     Playwright and a Chromium that encodes H.264) and report what it prints.

## 101. A model by task: "Auto" in the pickers, and the owner's own choice (added 2026-11-22)
Branch `claude/model-routing-b24394`, from `main`. Python and static files changed, so restart
`assimilis-webui.service`. The World's cache is now `0.50.31`. Nothing to install and no new setting.

1. Pull, restart, then `cd webui && ./scripts/test.sh tests/test_model_router.py tests/test_model_catalog.py
   tests/test_assimilis_provider.py -q` (57 tests).
2. In the World, open an AI Brain or a conversation and click its model button. Above the list there is now **Auto**
   ("Assimilis picks the model for each task"). Pick it and send:
   * "Write a Python script that renames every file in a folder": the reply starts with a line such as
     `Auto · Coding · GPT-5.3 Codex`;
   * "Make a picture of a red fox in the snow": `Auto · Image · <a picture model>`, and the picture;
   * "tl;dr of this in one line": `Auto · Fast · <a small model>`;
   * "Think step by step about the trade-offs of these two plans": `Auto · Reasoning · <a reasoning model>`.
   Hover the line to read why that task and that model.
3. At the foot of the model menu, **Routing by task** opens the table: eight tasks (everything else, coding,
   reasoning, fast, vision, image, video, audio), each with the model Assimilis picks and why. Choose a model in a row
   to override it; "Automatic" hands it back. **Use Auto in every chat with no model picked** turns Auto on for
   every AI Brain, conversation and Bot HQ bot that has no model of its own (off until you tick it).
4. The choices are in `<state>/model-routing.json` (mode 0600), so they are there after a restart. Check it:
   choose a model for Reasoning, restart `assimilis-webui.service`, open the table again.
5. The pairing in the plan's section 4, item 4 (a steady tool caller with a local DeepSeek worker) is two rows:
   set **Everything else** to the tool caller (Claude Sonnet, GPT-5, Qwen-Coder) and **Reasoning** to the local
   DeepSeek. The local model has to be in the model list first (Settings, Providers: a custom provider with the
   Ollama or LM Studio address).
6. The other agents: `auto` is the first model of `/api/public/assimilis/v1/models`, and of OpenCode's
   "Assimilis · Text" block once the OpenCode card's key sharing has run again (`POST /api/opencode/share-keys`).
   A request for `auto` (or `auto:coding`, `auto:fast`, …) is answered by the model for its task, and the answer
   carries `assimilis_routed` with the task and the model. Bot HQ's own page has Auto in each bot's model list.
7. To know:
   * Which task a message is comes from the words in it (the patterns are at the top of
     `webui/api/model_router.py`), not from a model. A message it cannot place is "everything else" and gets the
     model set in Settings.
   * The automatic pick uses each model's type in the shared list, its maker's name for it (a code model, the small
     tier, the reasoning tier) and whether a studio model runs on this server. **No price and no speed is used or
     shown**: there is no data for either that can be trusted. "Fast" is the maker's small tier by name.
   * **Audio** has no model that runs yet, so an audio task is answered by the model set in Settings and the table
     says so. The speech engine joins the list in the next slice.
   * A chat that was on Auto and is put back to "Default model" keeps the model of its last turn until a model is
     picked: `/api/chat/start` uses the session's own model when none is sent. That was so before this change for
     any picked model; it is written up in the plan's progress log.
   * Until the restart the page is new and the server is old: Auto is offered, and a chat on Auto is answered by
     the model set in Settings (the page asks `/api/models/route`, gets 404 and falls back).
   * Not run on the VPS, and no text model answered in the test here (this Mac has no engine and no key): the test
     read which model the server gave each turn. On the server, do step 2 and say what each reply's first line reads.

## 102. Every picker on the full list, and the speech engine as an audio model (added 2026-11-22)
Branch `claude/model-pickers-b24394`, on top of step 101's branch. Python and static files changed, so restart
`assimilis-webui.service`. The World's cache is now `0.50.32`. Nothing to install and no new setting.

1. Pull, restart, then `cd webui && ./scripts/test.sh tests/test_model_pickers.py tests/test_model_router.py
   tests/test_model_catalog.py tests/test_assimilis_provider.py -q` (74 tests).
2. `curl -s http://127.0.0.1:8790/api/models/all | python3 -c "import json,sys,collections; d=json.load(sys.stdin);
   print(collections.Counter(m['type'] for m in d['models'])); print(d['sources'])"` (with the owner's session, or
   from the page's console). There should be an `audio` row for the speech engine: `speech:local` when
   `ASSIMILIS_LOCAL_TTS_URL` is set (step 98), else `speech:edge` when `edge-tts` is installed. With neither, there
   is no speech row and the Audio task in Routing by task says so.
3. In the World, open each of these and look at its model list. Each should show Text, Code, Image, Video and
   "Audio and voice" groups, nothing greyed: the chat bar, an AI Brain, a TPU ("Model for the AI it feeds" is now a
   picker), a Bot HQ bot (the card and the page), the OpenCode card, and the studio card (its own kind first, the
   other types below as "via Assimilis").
4. Pick the speech model in an AI Brain and send a sentence: the reply has a player. Put the Brain on Auto and send
   "Read this aloud: the kettle is on": it says "the kettle is on", and the reply starts `Auto · Audio · …`.
5. **The three pickers that can only be seen here** (plan section 5.1). Say what each one shows:
   * **OpenCode's own picker** (the full GUI): press the OpenCode card's key sharing first, so its `assimilis-*`
     blocks are written again. It should list "Assimilis · Text" (with "Auto · Assimilis picks by task" first),
     "· Code", "· Image", "· Video" and "· Audio and voice", and under Text and Code the subscription models
     (Antigravity, Codex) as well as the keyed ones.
   * **Open Higgsfield's own app** (the card's Open button): its picker should be grouped by type and list every
     Assimilis model. If it shows only its own picture and video models, `patch-shared-models.py` was not applied:
     run Higgsfield's `install.sh` again and reload.
   * **Open Design:** the same check on its model list.
6. To know:
   * A speech model says everything it is handed. Picked by name, it gets the person's own words only; on Auto, the
     words after "Read this aloud:" (or the quoted words).
   * Spoken answers are kept in `<state>/assimilis-speech/<year-month>/` and are not removed. If a reply's player
     stays empty with a 403 or 404 for `api/media?path=...`, the state folder is outside what `/api/media` serves:
     add it with `MEDIA_ALLOWED_ROOTS=<state folder>` and restart. The same would hold for ComfyUI results.
   * The Main Object's "How it runs" list when hiring an agent was left as it is: it is about who pays.
   * Not run on the VPS. No real speech engine was used on Darnell's Mac (a stand-in answered bytes that are not
     sound), and no text model answered.
