# The real apps, installed natively (no Docker)

Owner, 2026-11-21: "every object should use their actual GUI", "use the actual GUI", "no Docker".

Each navbar tab and each canvas object opens the **real app's own GUI**:

* Its "built-in version" (the Assimilis page) shows only while the real app is not installed, and only when you press
  "Use the built-in version".
* Each real app's **full source is in this repo**, unchanged, in `components/<app>/` (owner, 2026-11-21: "put the full
  code and GUI in like Open Design"). Each installer builds the app from that folder and runs it as its own program
  on the server, like Open Design. Nothing is downloaded from the apps' GitHub repositories.
* Each folder keeps the app's own licence files. The owner is sorting out the licence question; agents do not change
  any licence file (AGENTS.md).

| App | Source in this repo | Install | Address | Memory while running | Tested |
|---|---|---|---|---|---|
| Apache Superset 4.1.2 | Apache-2.0 | `superset/install.sh` | `https://elevedenbot.tech:8446/` | about 0.6 GB; starts on first use, stops after 30 min idle | **Yes**: installed, signed in, SQL Lab, through its nginx site |
| OpenProject 15 | GPL-3.0 | `openproject/install.sh` | `https://elevedenbot.tech/openproject/` | about 2 GB | nginx only; its installer could not run in the build session |
| ERPNext + Frappe HRMS v15 | GPL-3.0 | `frappe/install.sh` | `https://elevedenbot.tech:8444/app` (ERPNext), `/hrms` (HRMS) | about 2–3 GB | nginx only |
| Chatwoot | MIT (no `enterprise/`) | `chatwoot/install.sh` | `https://elevedenbot.tech:8445/` | about 1.5 GB | nginx only |

Already native and already the real GUI:

* OpenCode: `../assimilis-code`, on :8443.
* Open Design: `../assimilis-opendesign`, at `/design/`.
* Open Higgsfield: `../assimilis-open-higgsfield`, at `/higgsfield`.
* Quantgent's desk, at `/assimilis/quantgent/`.

## Why some apps have their own port

OpenProject supports a path prefix, so it lives on the main site.

Frappe, Chatwoot and Superset serve their files from the root of their address, so each one gets its own port, like
OpenCode's 8443. Each port's nginx site:

* sends every request through the same owner sign-in gate;
* allows only `https://elevedenbot.tech` to show it in a frame (`frame-ancestors`).

## Install (as root on the VPS, after `git pull`)

Pick what fits the server's memory: all four need about 6–7 GB on top of Assimilis.

```bash
sudo bash /opt/assimilis/webui/deployment/assimilis-real-apps/superset/install.sh
```
```bash
sudo bash /opt/assimilis/webui/deployment/assimilis-real-apps/openproject/install.sh
```
```bash
sudo bash /opt/assimilis/webui/deployment/assimilis-real-apps/frappe/install.sh
```
```bash
sudo bash /opt/assimilis/webui/deployment/assimilis-real-apps/chatwoot/install.sh
```

Then the nginx sites, one per installed app.

1. Superset, ERPNext + HRMS and Chatwoot each have their own site, on their own port. The head of each `.conf` file
   gives the two commands to copy and link it, and its firewall port.
2. OpenProject: add `openproject/nginx-openproject.conf` inside the main HTTPS server block, above
   `location /assimilis/`.
3. Then:

```bash
sudo nginx -t && sudo systemctl reload nginx
```

Passwords made by the installers stay on the server, readable by root only:

* Superset: `/var/lib/assimilis-superset/admin-password`.
* ERPNext + HRMS: `/var/lib/assimilis-frappe/admin-password`.

OpenProject starts with `admin` / `admin` and asks for a new password at once. In Chatwoot you create the first
account yourself.

## Different host or ports

The navbar works out the addresses from the host it is served on. To override one, set these on the Assimilis
service:

* `ASSIMILIS_SUPERSET_FULL_URL`
* `ASSIMILIS_FRAPPE_FULL_URL`
* `ASSIMILIS_CHATWOOT_FULL_URL`
* `ASSIMILIS_OPENCODE_FULL_URL`
