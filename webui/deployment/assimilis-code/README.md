# Assimilis Code (OpenCode)

Assimilis Code is [OpenCode](https://github.com/wearecyberrock/opencode) 1.19.5 (MIT, npm `opencode-ai`), a coding
agent with a web app. It runs on this server as an Object World agent object, the same way as Assimilis Design:
* **Owner-only:** behind the owner gate.
* **Loopback-only:** nothing outside the server reaches OpenCode directly.
* **Socket-activated:** it costs nothing while nobody is using it.

It opens at **https://code.elevedenbot.tech/**.

## Why a subdomain, and how sign-in reaches it
OpenCode's web app expects to live at the site root, and Open Design already claims the root `/api/` paths on
elevedenbot.tech, so Assimilis Code gets its own name.

The login cookies are `__Host-` cookies: they belong to `elevedenbot.tech` only and are never sent to `code.`. So
the subdomain gets its own creator session through a one-time hand-off:
1. `code.` sends an unsigned visitor to `https://elevedenbot.tech/assimilis-code-handoff`.
2. That route, `controlplane/deployment_app.py` `/v1/code-handoff`, checks the creator's main-site session. It
   then mints a code that can be used once, within 60 seconds.
3. `code.elevedenbot.tech/_assimilis_code_auth?code=…` (`/v1/code-redeem`, loopback only) exchanges the code for a
   creator session cookie on `code.` itself.

From then on, the owner gate checks that cookie as usual.

## Files
| File | What it is |
| --- | --- |
| `assimilis-code.socket` | Loopback front door on 7458. Enable this, not the service. |
| `assimilis-code-proxy.service` | Starts OpenCode on first use and stops it after 20 idle minutes. |
| `assimilis-code.service` | `opencode web` on 127.0.0.1:7459: the web app and its API. `serve` is the headless API only, with no interface. Capped at 1.5 GB and 100% CPU. |
| `opencode.json` | Permissions: edits and shell commands **ask** first (the same rule as WhatsApp commands); web reads are allowed. |
| `nginx-code.conf` | The `code.elevedenbot.tech` server block: the owner gate and the hand-off redeem route. |
| `install.sh` | Installs the pinned OpenCode, links the binary to `/usr/local/bin`, checks the version, installs the units and enables the socket. |

The main site's `/assimilis-code-handoff` route is in `../nginx-site.conf` (and `../assimilis-nginx-site.conf`).

## Owner steps (on the server, once)
1. **DNS:** add an A record `code` pointing to the VPS, then issue the certificate:
   `certbot --nginx -d code.elevedenbot.tech`.
2. **Install:**
   `sudo bash /opt/assimilis/webui/deployment/assimilis-code/install.sh`
3. **nginx:**
   * Add `nginx-code.conf`.
   * Make sure the main site config includes the `/assimilis-code-handoff` route.
   * Run `nginx -t && systemctl reload nginx`.
4. **Connect a model** in OpenCode's settings: Anthropic, Google, OpenAI or another provider. Keys stay in OpenCode's
   own store under `/var/lib/assimilis-code`, never in this repository.
