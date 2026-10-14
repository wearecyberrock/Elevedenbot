# Cloud login secrets (read this once)
`auto_tunnel.js` no longer contains the server login. Set these in your own Windows environment (Settings -> Environment Variables) or a private .bat that is NOT committed:
* `ELEVEDEN_VPS_HOST` = server address
* `ELEVEDEN_SSH_KEY` = path to your private key (recommended; run `ssh-keygen -t ed25519` and add the .pub to the server's `~/.ssh/authorized_keys`)
* or `ELEVEDEN_SSH_PASSWORD` (not recommended)

**Because the old password was stored in the project (and in anything already pushed/shared), change the server root password now, then disable password login
(`PasswordAuthentication no` in `/etc/ssh/sshd_config`) once your key works.** Rotate any dashboard/admin passwords that are still defaults.
Never commit `.env`, `ALL_CLIENT_CHAT_HISTORIES.*`, `BURMONTE_*_CHATS.md`, `chat_memory.json`, `contacts.json` or `data/`.
