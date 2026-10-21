# Vigil on the VPS

**Vigil** is ElevEden's security operations agent: an open-source, agentic AI SOC (Apache-2.0) from [Vigil-SOC/vigil](https://github.com/Vigil-SOC/vigil), forked to [wearecyberrock/vigil](https://github.com/wearecyberrock/vigil). It triages alerts, investigates, hunts, maps findings to MITRE ATT&CK and proposes response actions. Its playbooks are Markdown, its agents are readable Python, and its integrations use MCP. Agent id: `vigil`.

It is **not** part of Eden's Node service. It runs as its own Docker stack (API, agent layer, web console, PostgreSQL, Redis and the Bifrost LLM gateway) next to Eden on the same server.

## How the pieces fit
```
Vigil (Docker)  --MCP, token, private address-->  Eden "eden-defense" tools (modules/vigil)
                                                    |- runs Chappa's defense_guard (read-only)
                                                    |- rates every finding 0-100
                                                    |- texts the owner on WhatsApp
                                                    '- keeps the owner's yes/no queue (V-1, V-2, ...)
Owner's phone  --"approve V-3" / "deny V-3" / "vigil pending"-->  Eden's WhatsApp bridge
```
Eden also runs the Chappa check by itself every 30 minutes, so protection does not depend on Vigil's AI model being online.

## Where it lives
- A git submodule at `vigil/` in this app folder, pinned to a tested commit of our fork.
- A normal `git pull` or deploy does **not** download it. Initialise it once on the server (step 2 below).
- Its secrets live only in `vigil/.env` on the server. That file is ignored by git. Never commit it, paste it or print it.
- Eden's side is `modules/vigil/` (tested by `tests/test_vigil.js`). Its memory is `data/vigil/` (not in git).
- The skill Vigil's agents follow is `skills/vigil-server-defender/`.

## Install on the VPS (the owner runs these)
1. **Check the server has room.** Run `free -h` (aim for 8 GB RAM, or use a hosted LLM provider), `df -h` (several GB free for the images) and `docker --version`. Install Docker first if it's missing.
2. **Fetch Vigil:**
   ```bash
   cd /opt/Elevedenbot
   git submodule update --init --depth 1 "ElevEden Platform/gemini-whatsapp-bot-clean/vigil"
   cd "ElevEden Platform/gemini-whatsapp-bot-clean/vigil"
   cp env.example .env
   ```
3. **Make it safe before the first start.** Edit `vigil/.env` and set the block below. Add the LLM provider key in `.env` only.
   ```ini
   ENVIRONMENT="production"
   DEV_MODE=false
   BIND_HOST="127.0.0.1"
   AGENT_BIND_HOST="127.0.0.1"
   DAEMON_BIND_HOST="127.0.0.1"
   DAEMON_WEBHOOK_BIND_HOST="127.0.0.1"
   VIGIL_COOKIE_SECURE=false        # only because the console is reached through an SSH tunnel
   DAEMON_AUTO_RESPONSE="true"      # the response pipeline is on...
   DAEMON_FORCE_APPROVAL="true"     # ...but every action waits for the owner...
   DAEMON_DRY_RUN="true"            # ...and nothing is executed: actions are only logged
   ```
   With all three set this way Vigil runs in "shadow mode": it works through every alert and decides what it would do, but nothing is carried out and each action is queued for approval.
4. **Turn on Eden's side.** In Eden's own `.env` (not Vigil's):
   ```ini
   VIGIL_ENABLED=true
   VIGIL_AUTO_RESPONSE=true
   VIGIL_FORCE_APPROVAL=true
   VIGIL_DRY_RUN=true
   VIGIL_ALERT_PHONES=<owner phone, digits only>   # or leave unset to use ADMIN_PHONES
   VIGIL_MCP_TOKEN=<32+ random characters>         # e.g. the output of: openssl rand -hex 24
   VIGIL_MCP_LISTEN=<docker gateway address>:3979  # see "Reaching Eden from the container"
   ```
   Then `sudo systemctl restart eleveden`. Eden texts "Defence is on" about a minute after it starts.
5. **Start Vigil** in the background (this also starts the SOC daemon): `./start.sh -d` inside `vigil/`.
6. **Open the console from your PC** through a tunnel. Never open its ports to the internet.
   ```bash
   ssh -N -L 6988:127.0.0.1:6988 -L 6987:127.0.0.1:6987 root@<vps-ip>
   ```
   Then browse to `http://localhost:6988` and create the admin account. No default account or password ships.
7. **Give Vigil the skill and the tools** (see the next two sections).

### Reaching Eden from the container
The tool endpoint is a separate listener, never on Eden's public port. It requires the bearer token and only accepts direct connections (a request that went through a proxy is refused). Eden refuses to start it on `0.0.0.0`.

Vigil runs in Docker, so it reaches the host through the Docker network gateway. Find that address and use it for `VIGIL_MCP_LISTEN`:
```bash
docker network ls                       # find Vigil's network
docker network inspect <network> --format '{{(index .IPAM.Config 0).Gateway}}'
```
Use that address with port 3979 (for example `VIGIL_MCP_LISTEN=<gateway>:3979`), then restart Eden. Do not allow port 3979 through the firewall.

### Connect the tools to Vigil
Vigil lists remote MCP servers in `mcp-config.json` through `mcp-remote` (see its `loglm` entry) and shows them under **Settings -> Integrations**. Add an `eden-defense` server the same way:
- URL: `http://host.docker.internal:3979/mcp`
- Header: `Authorization: Bearer <VIGIL_MCP_TOKEN>`

You should then see six tools: `defense_status`, `defense_audit`, `rate_finding`, `request_approval`, `check_approval`, `notify_owner`. Put the token in Vigil's `.env`, not in a file in git.

### Give Vigil the skill
Vigil reads skills from `VIGIL_SKILLS_PATH` (default `~/.vigil/skills`), one folder per skill, through its `read_skill` tool. Link ours so it updates with the repo:
```bash
mkdir -p ~/.vigil/skills
ln -s "/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/skills/vigil-server-defender" ~/.vigil/skills/vigil-server-defender
```
Restart Vigil. The skill tells its agents to run the Chappa check, rate everything, ask before changing anything and report to the owner.

> **Not yet tested:** Eden's side (rating, WhatsApp, approvals, tool endpoint) is covered by `tests/test_vigil.js`. Connecting a real Vigil container to it needs the server, so check the six tools appear and run `defense_status` from Vigil's chat before relying on it.

## The rating: when does a person have to approve?
Every finding or planned action gets one score out of 100:

`score = severity (0-40) + confidence (0-20) + asset (0-15) + exposure (0-10) + action risk (0-15)`

| Score | Tier | What the owner gets |
| --- | --- | --- |
| 80-100 | CRITICAL | A WhatsApp message at once (repeated every 30 min, at most 4 times). |
| 65-79 | HIGH | A WhatsApp message (every 2 h). |
| 45-64 | MEDIUM | A WhatsApp message (every 6 h). |
| 25-44 | LOW | The daily report only. |
| 0-24 | INFO | The daily report only. |

**A person must approve** any action that changes the server when: force-approval is on, or the tier is MEDIUM or higher, or it is hard to undo, or it touches a protected asset (secrets, customer data, SSH, the Eden service), or Vigil is under 60% sure, or it is one of the "always ask" actions (stop or restart a service, change SSH or firewall defaults, edit `.env` or secrets, rotate credentials, isolate the host, kill a process, delete data, edit code). A confident critical finding is never rated below HIGH. Anything unclear is rated as if it were worse. **Read-only work never needs approval**, because it changes nothing.

`proceed` is the single answer Vigil's agent obeys. It is true only when the owner approved **and** dry-run is off (or, with auto-response on and dry-run and force-approval off, for a LOW-rated, reversible, confident, ordinary action).

## What the owner sees on WhatsApp
```
[Eden] [Vigil] 🚨 CRITICAL 84/100 — Port 6379 (Redis) is open to the internet
Redis open without perimeter isolation. Bind to 127.0.0.1 or block via UFW.
Why: critical severity, 95% sure, reachable from the internet, action: reversible change.
Suggest: Bind Redis to 127.0.0.1 or block port 6379 in UFW.
Needs you: reply "approve V-3" or "deny V-3" (expires in 24h).
Mode: DRY RUN, nothing has been changed.
```
- Replies: `approve V-3`, `deny V-3`, `vigil pending` (what is waiting, and the modes). Only the verified owner phone can answer; anyone else is ignored.
- A daily report says how many checks ran, what was found, the host score, what is waiting and which modes are on.
- Messages are capped (8 an hour, 20 for critical), de-duplicated per finding, kept short and have secret-looking text hidden before sending.
- Dashboard: administrators can see `/api/vigil/status` and decide approvals at `/api/vigil/approvals`.

## Rules for Vigil (same spirit as Hermes)
- **Watch, rate, ask.** Every response action waits for the owner's approval while force-approval is on. Keep dry-run on until the owner has watched it for a while and says to lift it.
- **It doesn't edit Eden.** Vigil never changes ElevEden code, `.env` files, systemd units, the firewall or SSH config on its own. A fix it recommends for the server goes through Angel like any change: `node angel/angel.js propose vigil "<title>" --files <paths> --plan "<what and why>" --tests "<suite>" --git`, then wait for **Yes**.
- **The tools cannot change the server.** The six `eden-defense` tools only read, rate, message and record decisions. Chappa's defence check prints suggested firewall rules but never applies them. Carrying out an approved change is Vigil's own response integration (or Hermes through an Angel proposal), and only once dry-run is off.
- **Defensive only.** It monitors and investigates systems we own or are authorised to protect. No scanning or probing of anyone else's systems.
- **No customer data leaves the server.** Burmonte and other client data must not be sent to an external LLM or to WhatsApp. Use a local model or a provider the owner has approved.
- **Report** findings to the owner in plain words: what happened, how sure it is, what it proposes.

## Turning the safety modes off (owner only)
Do this slowly, one step at a time, and only after reading a week of daily reports:
1. **Start:** all three on (above). Nothing is ever executed.
2. **Dry-run off, force-approval on:** approved actions are now carried out, but every change still needs your "approve V-n".
3. **Force-approval off (rarely):** only LOW-rated, reversible, confident, ordinary actions run on their own. MEDIUM and above, protected assets, hard-to-undo and "always ask" actions still wait for you.
4. **Auto-response off:** Vigil asks about everything. Use it if you ever want to pause the autonomy.

Change the matching pair together (Eden's `VIGIL_*` and Vigil's `DAEMON_*`), then restart both.

## Update, stop, remove
- **Update the pinned version (on the PC):** `git submodule update --remote --depth 1 "ElevEden Platform/gemini-whatsapp-bot-clean/vigil"`. Test it, then commit the new pointer. On the server, run `git submodule update --init --depth 1 <path>`, then restart with `./start.sh -d`.
- For a tested build, prefer a release tag of upstream Vigil. Upstream `main` is its development branch.
- **Stop:** `./shutdown_all.sh`. Don't run `./start.sh -d --full` / `shutdown_all.sh --full` unless you mean it: they delete Vigil's database and keys (Docker volumes).
- **Pause Eden's side:** set `VIGIL_ENABLED=false` and restart Eden. The checks, texts and the tool endpoint all stop.
- Deploying Eden (`scripts/deploy_cloud.sh`) never restarts Eden just because the Vigil pointer moved.
