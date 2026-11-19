# Assimilis Business Suite Deployment (GPL-3.0 Isolated Plugins)

This directory deploys the full upstream web GUIs for:
- **OpenProject** (`GPL-3.0`) -> `/openproject/` (`127.0.0.1:8080`)
- **ERPNext** (`GPL-3.0`) -> `/erpnext/` (`127.0.0.1:8000`)
- **Frappe HRMS** (`GPL-3.0`) -> `/hrms/` (`127.0.0.1:8000/hrms`)

## Licence & Architectural Separation

Zero GPL-3.0 code is copied into Assimilis. Each upstream application runs inside its own container process and is reached strictly over HTTP/REST and the owner-gated nginx proxy. Stopping the containers cleanly detaches the upstream GUIs while Assimilis canvas cards keep working on their native fallback stores (`world_projects`, `world_erp`, `world_hrms`).

## Start on VPS

```bash
cd /opt/assimilis/webui/deployment/assimilis-business-suite
export OPENPROJECT_PG_PASS="<strong-random>"
export OPENPROJECT_SECRET_KEY_BASE="<64-char-hex>"
export FRAPPE_DB_ROOT_PASS="<strong-random>"
export FRAPPE_ADMIN_PASS="<strong-random>"
docker compose --profile all up -d
```

Include `nginx-business-suite.conf` inside the `elevedenbot.tech` HTTPS server block above `location /assimilis/`:

```nginx
include /opt/assimilis/webui/deployment/assimilis-business-suite/nginx-business-suite.conf;
```

Reload nginx:

```bash
sudo nginx -t && sudo systemctl reload nginx
```

Once enabled, pressing **Open Full GUI** on OpenProject, ERPNext, or Frappe HRMS in Assimilis opens `/openproject/`, `/erpnext/`, or `/hrms/` directly with no URL typing.

## Optional Live REST Bridge Credentials (for `Sync` button & SQLite Superset ingestion)

Set these environment variables on `assimilis-webui.service` if you want one-click bidirectional record sync from live upstream containers:

- `OPENPROJECT_URL=http://127.0.0.1:8080/openproject`
- `OPENPROJECT_API_KEY=<openproject-personal-access-token>`
- `ERPNEXT_URL=http://127.0.0.1:8000`
- `ERPNEXT_API_KEY=<frappe-api-key>`
- `ERPNEXT_API_SECRET=<frappe-api-secret>`
- `HRMS_URL=http://127.0.0.1:8000` (optional override; falls back to `ERPNEXT_URL`)

## Detach Cleanly

```bash
cd /opt/assimilis/webui/deployment/assimilis-business-suite
docker compose --profile all down
```
