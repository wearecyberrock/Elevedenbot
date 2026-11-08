# Assimilis Portable Distributions & Commercial Packaging

This directory contains the production-grade deployment packages and installers for **Assimilis Agentic OS**:

1. **`vps/`**: Portable Linux Server & VPS Distribution
2. **`desktop/`**: Portable Desktop Edition with Graphical Setup Wizard (Windows, macOS, Linux)

---

## 🌐 1. Portable VPS Edition (`dist/vps`)

Designed for cloud VPS instances (Ubuntu 22.04/24.04, Debian 12, AWS, DigitalOcean, Hetzner, Linode).

### One-Command Quick Install
On any fresh VPS, run:
```bash
sudo ./dist/vps/install.sh
```

### What It Does Automatically
- Verifies CPU, RAM, and disk requirements.
- Configures isolated service users (`assimilis-account`, `assimilis-link`).
- Installs sandboxed Python (3.12+) and Node.js (20+) runtimes.
- Assimilates and provisions Graphify AST engine and Eden Memory.
- Installs headless Chromium dependencies for autonomous WhatsApp Web links.
- Deploys and enables systemd service daemons (`assimilis-wahgwan-link`, `assimilis-owner-agent`, `assimilis-webui`).
- Installs master control CLI: `assimilis-ctl`.

### Master Management CLI (`assimilis-ctl`)
```bash
assimilis-ctl status      # Live status of all daemons, databases, and memory
assimilis-ctl doctor      # Automated diagnostic pre-flight audit
assimilis-ctl restart     # Graceful restart of background services
assimilis-ctl logs        # Live unified journalctl logs
assimilis-ctl backup      # Atomic compressed snapshot of state and databases
assimilis-ctl restore     # Restore from previous snapshot
```

---

## 🖥️ 2. Portable Desktop Edition (`dist/desktop`)

Designed for personal computers and workstations running Windows, macOS, or Linux desktop environments.

### Running the Setup Wizard
- **Windows:** Double-click `setup-desktop.bat` or run `.\setup-desktop.ps1` in PowerShell.
- **Linux / macOS:** Run `./setup-desktop.sh` (or `python3 setup_wizard.py`).

### Setup Wizard Features
1. **Welcome Screen:** Overview of Assimilis Object World, Eden Memory, and WhatsApp routing.
2. **Commercial License Agreement (EULA):** Required "I accept the agreement" gate with disabled progression until accepted.
3. **Destination Folder Selection:** Default `~/Assimilis` (or `%LOCALAPPDATA%\Assimilis` on Windows) with directory browser.
4. **Component Selection:** Choose between Object World, Eden Memory, WhatsApp Bridge, and Desktop Shortcuts.
5. **Git Release Channel Strategy:** Select between Sovereign Upgrade (prompt first), Auto-upgrade, or Pinned version.
6. **Live Progress Screen:** Real-time extraction, environment initialization, and shortcut binding.
7. **Complete Screen:** One-click launch into Assimilis Object World (`http://localhost:8790`).

*(Note: If executed in a headless terminal without a graphical display, `setup_wizard.py` automatically falls back to an interactive CLI wizard).*

---

## 🔄 3. Sovereign Upgrades & Git Release Model

Assimilis solves the commercial self-upgrade problem by enforcing **User Sovereignty**:
- **Central Team of Developers:** Commits improvements, runs QA, and pushes semver tags to GitHub (`v1.0.0`, `v1.1.0`, etc.).
- **Commercial End-Users & Server Admins:** Retain absolute control over when and what they upgrade.

### Update CLI Commands
```bash
# Check current version vs available Git releases
assimilis-update check

# View detailed release and channel status
assimilis-update status

# Upgrade to the latest stable release (creates automatic backup & health check)
assimilis-update upgrade

# Upgrade or switch to a specific version tag
assimilis-update upgrade --version v1.0.0-foundation

# Pin the current installation to prevent any accidental updates
assimilis-update pin --version v1.0.0-foundation

# Unpin to allow updates again
assimilis-update unpin
```

### Safety & Rollback Guarantee
Every upgrade execution:
1. Snapshots existing controlplane, databases, and settings.
2. Checks out the target git release tag.
3. Executes `ReleaseManager.verify_health()`.
4. If the health check fails, it **automatically aborts and rolls back** to the previous working version with zero downtime.
