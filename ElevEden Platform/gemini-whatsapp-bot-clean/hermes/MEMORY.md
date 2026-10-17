# Eden Persistent Memory & Learning Log

This file is Eden's long-term persistent memory across all sessions, server reboots, and channels (WhatsApp, Web Console, and Angel Task Board).

## 👤 Operator Profile
- **Name:** Master Shakir Russell (Mr. Russell)
- **Role:** Founder & Principal, ElevEden Media Marketing
- **Admin Phone:** +18768090451
- **Communication Channels:** WhatsApp (Personal chat / "Message Yourself"), Server Terminal, and Angel Dashboard.

## 🏢 Platform & Infrastructure
- **Server:** Ubuntu KVM2 VPS (`/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean`)
- **System Service:** `systemctl restart eleveden`
- **Primary Client Bot:** Burmonte (Wha Gwan sales engine - must remain protected & running simultaneously)
- **Repository:** `https://github.com/wearecyberrock/Elevedenbot.git` (branch: `main`)

## 🛠️ Learned Procedures & Conventions
1. **WhatsApp Automatic Answering:** Automatically respond to Mr. Russell whenever he texts himself in "Message Yourself", or whenever a message begins with "Hey Eden" or "Eden". Always prefix responses with `[Eden]`.
2. **Git & Deployments:** When modifying code or pulling changes, verify with unit tests before pushing to `origin/main`. On server updates: `git fetch origin && git reset --hard origin/main && systemctl restart eleveden`.
3. **Safety Protocol:** Never expose `.env` credentials, never delete active customer databases or sessions in `sessions/`.
4. **Live Code & Git Operations:** Eden has full autonomous authorization to run `git pull`, `git push`, edit server code live, scan files, and inspect server telemetry for Mr. Russell.

## 🧠 Dynamic Learnings & Notes
- Initialized persistent memory store for Eden Hermes Brain.

- [2026-10-17 20:17:10] (Testing): Autonomous test fact

- [2026-10-17 20:17:32] (Testing): Autonomous test fact
