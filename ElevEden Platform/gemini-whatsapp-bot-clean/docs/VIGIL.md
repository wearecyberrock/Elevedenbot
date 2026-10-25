# Vigil on the VPS

**Vigil** is ElevEden's security operations agent: an open-source, agentic AI SOC (Apache-2.0) from [Vigil-SOC/vigil](https://github.com/Vigil-SOC/vigil), forked to [wearecyberrock/vigil](https://github.com/wearecyberrock/vigil). It triages alerts, investigates, hunts, maps findings to MITRE ATT&CK and proposes response actions. Its playbooks are Markdown, its agents are readable Python, and its integrations use MCP. Agent id: `vigil`.

It is **not** part of Eden's Node service. It runs as its own Docker stack (API, agent layer, web console, PostgreSQL, Redis and the Bifrost LLM gateway) next to Eden on the same server.

## Where it lives
- A git submodule at `vigil/` in this app folder, pinned to a tested commit of our fork.
- A normal `git pull` or deploy does **not** download it. Initialise it once on the server (step 2 below).
- Its secrets live only in `vigil/.env` on the server. That file is ignored by git. Never commit it, paste it or print it.

## Install on the VPS (the owner runs these)
1. **Check the server has room.** Run `free -h` (aim for 8 GB RAM, or use a hosted LLM provider), `df -h` (several GB free for the images) and `docker --version`. Install Docker first if it's missing.
2. **Fetch Vigil:**
   ```bash
   cd /opt/Elevedenbot
   git submodule update --init --depth 1 "ElevEden Platform/gemini-whatsapp-bot-clean/vigil"
   cd "ElevEden Platform/gemini-whatsapp-bot-clean/vigil"
   cp env.example .env
   ```
3. **Make it safe before the first start.** Edit `.env` and set the block below. Add the LLM provider key in `.env` only.
   ```ini
   ENVIRONMENT="production"
   DEV_MODE=false
   BIND_HOST="127.0.0.1"
   AGENT_BIND_HOST="127.0.0.1"
   DAEMON_BIND_HOST="127.0.0.1"
   DAEMON_WEBHOOK_BIND_HOST="127.0.0.1"
   VIGIL_COOKIE_SECURE=false        # only because the console is reached through an SSH tunnel
   DAEMON_AUTO_RESPONSE="false"     # Vigil proposes, a human approves
   DAEMON_FORCE_APPROVAL="true"
   DAEMON_DRY_RUN="true"            # log actions without executing; lift only when the owner says so
   ```
4. **Start it** in the background (this also starts the SOC daemon): `./start.sh -d`.
5. **Open the console from your PC** through a tunnel. Never open its ports to the internet.
   ```bash
   ssh -N -L 6988:127.0.0.1:6988 -L 6987:127.0.0.1:6987 root@<vps-ip>
   ```
   Then browse to `http://localhost:6988` and create the admin account. No default account or password ships.

## Rules for Vigil (same spirit as Hermes)
- **Watch and propose; never act alone.** Every response action waits for the owner's approval (`DAEMON_FORCE_APPROVAL=true`, auto-response off). Keep dry-run on until the owner has watched it and agrees to lift it.
- **It doesn't edit Eden.** Vigil never changes ElevEden code, `.env` files, systemd units, the firewall or SSH config. A fix it recommends for the server goes through Angel like any change:
  `node angel/angel.js propose vigil "<title>" --files <paths> --plan "<what and why>" --tests "<suite>" --git`, then wait for **Yes**.
- **Defensive only.** It monitors and investigates systems we own or are authorised to protect. No scanning or probing of anyone else's systems.
- **No customer data leaves the server.** Burmonte and other client data must not be sent to an external LLM. Use a local model or a provider the owner has approved.
- **Report** findings to the owner in plain words: what happened, how sure it is, what it proposes.

## Update, stop, remove
- **Update the pinned version (on the PC):** `git submodule update --remote --depth 1 "ElevEden Platform/gemini-whatsapp-bot-clean/vigil"`. Test it, then commit the new pointer. On the server, run `git submodule update --init --depth 1 <path>`, then restart with `./start.sh -d`.
- For a tested build, prefer a release tag of upstream Vigil. Upstream `main` is its development branch.
- **Stop:** `./shutdown_all.sh`. Don't run `./start.sh -d --full` / `shutdown_all.sh --full` unless you mean it: they delete Vigil's database and keys (Docker volumes).
- Deploying Eden (`scripts/deploy_cloud.sh`) never restarts Eden just because the Vigil pointer moved.
