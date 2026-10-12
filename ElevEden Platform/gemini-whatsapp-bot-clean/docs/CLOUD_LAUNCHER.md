# Cloud launcher and admin recovery (2.2.1)

## Windows laptop

Pull `main` into your laptop checkout, then open `ElevEden Platform/gemini-whatsapp-bot-clean`.

- Double-click **Start_Cloud_Dashboard.bat** to configure the connection and open the cloud dashboard.
- Double-click **Manage_Cloud_Server.bat** for service start/status, restart, login checking, password recovery and connection settings.

First launch asks for VPS address, SSH username, key path, SSH/laptop/application ports, repository/application folders and systemd service. The defaults match this project's Hostinger deployment; change the address for your own server. Settings are remembered under `%LOCALAPPDATA%\ElevEdenCloud\connection.json`, outside Git. No password or private-key contents are stored. OpenSSH must already be installed; it handles SSH passphrases, VPS password fallback and host-fingerprint verification in the tunnel window. Verify an unfamiliar host fingerprint through Hostinger, not merely by accepting it. Do not paste passwords into terminal commands or commit them.

On a new SSH connection, the launcher starts the configured existing systemd service, then opens the browser only after the login page responds. It reuses an existing matching SSH tunnel, rejects unrelated programs occupying the selected laptop port, binds forwarding only to localhost and reports SSH failures. Keep the tunnel window open. Closing it disconnects your laptop; the VPS bot continues running independently under systemd. This launcher does not reinstall the VPS, pair phones, send customer messages or turn a private dashboard into a public website.

SSH keys can be cached using the Windows OpenSSH agent if you want to avoid repeated passphrase prompts. Enable/start `ssh-agent` in administrator PowerShell, then run `ssh-add` with your key path; the launcher does not change Windows services automatically. Dashboard login remains separate.

## Fix a locked-out admin account now

Use the **Hostinger browser terminal**, not laptop PowerShell, for this one-time command:

```bash
(
set -e
git -c safe.directory=/opt/Elevedenbot \
  -c core.sshCommand='ssh -i /root/.ssh/eleveden_git -o IdentitiesOnly=yes' \
  -C /opt/Elevedenbot pull --ff-only origin main
chown -R eleveden:eleveden /opt/Elevedenbot
cd '/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean'
python3 scripts/cloud-admin.py --reset --username shakiradmin --service eleveden
)
```

Enter the new dashboard password twice when prompted; typing is hidden. Symbols are supported, but avoid backslashes, line breaks, and using both single and double quotes in the same password. Minimum 12 characters, maximum 128. The helper removes duplicate dashboard-user/password assignments, preserves API keys and unrelated `.env` settings, retains ownership, writes with mode 0600, makes a private backup outside Git, restarts the existing service, then tests the real admin-login endpoint. A successful result says **Verified admin login. Username: shakiradmin**. It does not print a password.

If Git reports local changes or a divergent branch, stop and inspect rather than forcing a reset. A repository update does not automatically restart the bot; the recovery command restarts it explicitly. The checkout must already have its Node dependencies installed. Run metadata-only diagnostics with `python3 scripts/cloud-admin.py`; use `--check` for a hidden-password check against the running service. Linux `root`/sudo access is required for recovery; the management launcher uses an interactive SSH terminal so prompts work correctly. If SSH access itself is lost, use Hostinger's browser terminal first.

After recovery, open a private/incognito browser window, go through the launcher and use the new username/password. This prevents old browser autofill from submitting an earlier credential. Logout does not change passwords. If `DASHBOARD_USER` was missing, the old username was `admin` (or `ADMIN_USER`); `shakiradmin` is not inferred automatically. Editing `.env` does not change a running process until restart. The helper does not reset root SSH credentials, re-enable test accounts, remove customer history or touch WhatsApp session files.

## Limits and validation

Python recovery tests exercise the real Express authentication routes, symbol encoding, duplicate settings, private backups, file permissions, and no-secret output. PowerShell tests exercise configuration validation, argument handling, loopback binding, existing-tunnel reuse and collisions through mocked Windows/SSH operations. These tests run with PowerShell 7 on Linux; the Windows desktop/SSH integration and your live Hostinger login still need verification on your laptop/VPS. The launcher uses Windows PowerShell 5.1-compatible syntax and per-process execution-policy bypass for this local repository script, without changing machine policy.
