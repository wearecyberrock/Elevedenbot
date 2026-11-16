# VPS agent: switch on Assimilis Desktop auto-updates

> **Superseded:** use `plans/pending/2026-11-15-VPS-AGENT-DO-THIS.md`, which includes these steps.

Do the steps in order and stop at the first failure. Report what passed, what failed and the exact error. Never print
the token. Deploy only through git.

1. **Pull:**
   ```bash
   cd /opt/assimilis && git fetch origin && git merge --ff-only origin/main || git merge --no-edit origin/main
   ```
2. **Token (owner):** the owner makes a GitHub fine-grained token on github.com > Settings > Developer settings.
   * Repository: `wearecyberrock/Elevedenbot` only.
   * Permission: **Contents: Read-only**. Expiry: 1 year.
   * The owner gives it to you privately. Save it:
   ```bash
   sudo install -d -m 700 /etc/assimilis
   ```
   ```bash
   sudo sh -c 'umask 077; cat > /etc/assimilis/github-release-token'
   ```
   (paste the token, press Enter, then Ctrl+D)
3. **Mirror timer:**
   ```bash
   sudo cp /opt/assimilis/webui/deployment/desktop-updates/assimilis-desktop-updates.service /opt/assimilis/webui/deployment/desktop-updates/assimilis-desktop-updates.timer /etc/systemd/system/
   ```
   ```bash
   sudo systemctl daemon-reload && sudo systemctl enable --now assimilis-desktop-updates.timer && sudo systemctl start assimilis-desktop-updates.service
   ```
   ```bash
   journalctl -u assimilis-desktop-updates.service -n 5 --no-pager
   ```
   Expected: `desktop updates: 0.2.<number>`, and `/opt/assimilis/state/desktop-updates/` holds `latest.json` and
   the installers.
4. **nginx:** merge the new `location ~ ^/assimilis-desktop-updates/(...)` block from
   `webui/deployment/nginx-site.conf` (owner sign-in required), then:
   ```bash
   sudo nginx -t && sudo systemctl reload nginx
   ```
   * Signed out: `curl -s -o /dev/null -w '%{http_code}\n' https://elevedenbot.tech/assimilis-desktop-updates/latest.json`
     must print **401**.
5. **Owner, once:** install the newest `Assimilis-Setup.exe` from
   https://github.com/wearecyberrock/Elevedenbot/releases/tag/desktop-latest. From then on the app updates itself:
   * it checks a minute after starting and every 6 hours;
   * tray > **Check for updates** checks now.
