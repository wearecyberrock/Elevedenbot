# Assimilis Code (OpenCode)

Assimilis Code is [OpenCode](https://github.com/wearecyberrock/opencode) 2.3.0 (MIT), a coding agent with a web app,
running on this server as an Object World agent object. It works the same way as Assimilis Design:
* **Owner-only:** behind the owner gate.
* **Loopback-only:** nothing outside the server reaches it directly.
* **Socket-activated:** it costs nothing while nobody is using it.

## Why a subdomain
OpenCode's web app expects to live at the site root, like Open Design's, and Open Design already claims the root
`/api/` paths on elevedenbot.tech. Rather than patch either upstream, Assimilis Code gets its own name:
`code.elevedenbot.tech`, behind the same owner gate.

## Files
| File | What it is |
| --- | --- |
| `assimilis-code.socket` | Loopback front door on 7458. Enable this, not the service. |
| `assimilis-code-proxy.service` | Starts OpenCode on first use and stops it after 20 idle minutes. |
| `assimilis-code.service` | `opencode serve` on 127.0.0.1:7459, capped at 1.5 GB and 100% CPU. |
| `opencode.json` | Permissions: edits and shell commands **ask** first (the same rule as WhatsApp commands); web reads are allowed. |
| `nginx-code.conf` | The `code.elevedenbot.tech` server block with the owner gate. |
| `install.sh` | Installs the pinned OpenCode, the config and the units, then enables the socket. |

## Owner steps (on the server, once)
1. **DNS:** add an A record `code` pointing to the VPS, then issue the certificate:
   `certbot --nginx -d code.elevedenbot.tech`.
2. **Install:**
   `sudo bash /opt/assimilis/webui/deployment/assimilis-code/install.sh`
3. **Connect a model** in OpenCode's settings: Anthropic, Google, OpenAI or another provider. Keys stay in OpenCode's
   own store under `/var/lib/assimilis-code`, never in this repository.

The owner gate cookie must cover the subdomain. If `/_assimilis_owner_check` answers 401 on `code.`, set the session
cookie domain to `.elevedenbot.tech` in the login service before enabling this.
