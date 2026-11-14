# OpenCode · assimilated

Assimilis Code is [OpenCode](https://github.com/wearecyberrock/opencode) 1.19.5 (MIT, npm `opencode-ai`), a coding
agent. It works like the other World objects: open **Assimilis Code** in Assimilis World (Add object, or say
"open code").
* **Owner-only:** it is reached through the Assimilis server, which is already behind the owner gate.
* **Loopback-only:** nothing outside the server reaches OpenCode.
* **Socket-activated:** it costs nothing while nobody is using it.

## How it works (no DNS, no subdomain, no second sign-in)
* The World object draws its own panel: sessions, a model picker or "connect a model", the conversation with each
  tool step and changed file, and the permission cards.
* The panel talks to OpenCode's API through `webui/api/opencode_proxy.py`:
  * `POST /api/opencode/call` forwards one allow-listed request;
  * `GET /api/opencode/events` streams OpenCode's events, which is how permission requests arrive.
* **Never reachable from the World:** OpenCode's raw terminal (`/pty`), its direct shell (`/session/{id}/shell`,
  which skips asking first), config writes (which could switch asking off), TUI control and MCP management.

## Files
| File | What it is |
| --- | --- |
| `assimilis-code.socket` | Loopback front door on 7458. Enable this, not the service. |
| `assimilis-code-proxy.service` | Starts OpenCode on first use and stops it after 20 idle minutes. |
| `assimilis-code.service` | `opencode serve` (headless API) on 127.0.0.1:7459, capped at 1.5 GB and 100% CPU. |
| `opencode.json` | Permissions: edits and shell commands **ask** first (the same rule as WhatsApp commands); web reads are allowed. |
| `install.sh` | Installs the pinned OpenCode, links the binary to `/usr/local/bin`, checks the version, installs the units and enables the socket. |

## Owner steps (on the server, once)
1. **Install:** `sudo bash /opt/assimilis/webui/deployment/assimilis-code/install.sh`
2. **Open Assimilis Code in the World.** If no model is connected yet, the object asks for a provider and an API
   key. OpenCode keeps the key in its own store under `/var/lib/assimilis-code`, never in this repository.

## Full OpenCode app on port 8443 (owner only, no DNS)
The panel's **Full OpenCode** button opens `https://elevedenbot.tech:8443`: OpenCode's own web app (sessions,
terminal, everything), with the Assimilis layer on top. It sits behind the same owner sign-in.
Install with `nginx-opencode-8443.conf` (the steps are at the top of that file) and open port 8443 in the firewall.

## Models
* **Use my Assimilis keys:** gives OpenCode the provider keys already saved in Assimilis, server to server.
* **Default model:** "Make the chosen model my default" saves it in OpenCode's config. That is the only config
  write the bridge allows.
* **Same as Assimilis chat:** follows the model Assimilis chat uses.
