---
name: vps-health-check
description: >-
  Use for the routine check of the Eden server, or when someone says Eden is slow, down or not replying. Collects evidence first and reports only what the evidence shows.
owner: hermes
---

# VPS health check

## Steps (read-only)
1. Service: `systemctl is-active eleveden` and `systemctl status eleveden --no-pager | head -15`.
2. Recent errors: `journalctl -u eleveden --since "1 hour ago" --no-pager | grep -i -E "error|crash|unhandled|ECONN" | tail -30`. Redact anything that looks like a key or phone number.
3. Resources: `df -h /`, `free -m`, `uptime`.
4. App state: the platform health endpoint or the System health tab (phones live, AI provider status, queues).
5. Git: `git fetch origin && git rev-list --left-right --count HEAD...origin/main` (is the server behind, or does it have unpushed commits?).
6. Angel: `node angel/angel.js check hermes` for waiting work and failed tasks.

## Report
One short paragraph: what is healthy, what is not, the evidence for each (a command and the line that proves it), and what you propose. Use `angel-propose-and-apply` for any fix that changes code.

## Never
- Say "healthy" from a single endpoint. A running service does not prove a reply works; for reply problems use `eden-whatsapp-reliability`.
- Restart the service just to look busy; a restart drops live WhatsApp sessions unless the owner has agreed or a crash demands it.
- Dump customer chats, session files or credentials.
