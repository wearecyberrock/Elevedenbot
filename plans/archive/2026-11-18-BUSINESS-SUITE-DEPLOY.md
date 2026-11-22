> **Archived 2026-11-21.** This was the Docker plan. It was replaced by the natively installed apps (`webui/deployment/assimilis-real-apps`), and that approach was in turn replaced by the ONE ASSIMILIS RULE (`AGENTS.md` section 7; `plans/pending/claude-do-this-updated-plan.md`, section 0). Kept for history; don't work from it.

# VPS Rollout Note — Business Suite & Apache Superset (v0.49.11)

## 1. Pull Latest `main` (Git-First Only)

```bash
cd /opt/assimilis && git fetch origin && git merge --ff-only origin/main || git merge --no-edit origin/main
chmod -R a+rX /opt/assimilis/webui/static /opt/assimilis/webui/deployment
sudo systemctl restart assimilis-webui.service
```

What works immediately out of the box with zero extra setup:
- **Apache Superset (`Apache-2.0`, `/superset`)**: auto-synced SQLite BI engine, Dashboards, Explore & SQL Lab.
- **OpenProject (`GPL-3.0`)**: native canvas planning card + Gantt + Critical Path + Sprint/Time tracking.
- **ERPNext (`GPL-3.0`)**: native Accounting, Invoices, GL, Inventory, Purchase Orders & Owner-Gated Purchase Approval Queue (ERPNext PO, Composio, Stripe, Browser Checkout).
- **Frappe HRMS (`GPL-3.0`)**: native Team Directory, Attendance, Leave, Expenses, Pay Runs & Hiring.

## 2. Optional: Boot Full Upstream GPL-3.0 GUIs (`/openproject/`, `/erpnext/`, `/hrms/`)

1. Start the detachable Docker Compose suite bound strictly to `127.0.0.1`:
   ```bash
   cd /opt/assimilis/webui/deployment/assimilis-business-suite
   export OPENPROJECT_PG_PASS="<strong-random>"
   export OPENPROJECT_SECRET_KEY_BASE="<64-char-hex>"
   export FRAPPE_DB_ROOT_PASS="<strong-random>"
   export FRAPPE_ADMIN_PASS="<strong-random>"
   docker compose --profile all up -d
   ```
2. Include `nginx-business-suite.conf` inside the HTTPS `elevedenbot.tech` server block in `/etc/nginx/sites-available/eleveden` (right next to `nginx-opendesign.conf`, above `location /assimilis/`), then reload nginx:
   ```bash
   sudo nginx -t && sudo systemctl reload nginx
   ```
3. Pressing **Open Full GUI** (or **Embed GUI**) inside OpenProject, ERPNext, or Frappe HRMS cards now launches `/openproject/`, `/erpnext/`, or `/hrms/` directly with no URL typing.

To detach the upstream containers at any time without affecting Assimilis:
```bash
cd /opt/assimilis/webui/deployment/assimilis-business-suite && docker compose --profile all down
```
