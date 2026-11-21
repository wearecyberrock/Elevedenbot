# erpnext in Assimilis

The full source of https://github.com/frappe/erpnext (branch `version-15`, commit `6ad0ff6362db0c672e3706aa0a0d65119b1a34e2`), copied in whole and unchanged on
2026-11-21 on the owner's instruction: "put the code into Assimilis ... put the full code and GUI in like
Open Design". Its own licence files are kept as they came: GPL-3.0 (license.txt). `SOURCE.json` records where it came from.

webui/deployment/assimilis-real-apps/frappe/install.sh installs it from this folder; the ERPNext tab and the canvas ERP object open it at :8444/app.

To update: replace this folder with a newer clean checkout (no `.git`), update `SOURCE.json`, and run the
installer again.
