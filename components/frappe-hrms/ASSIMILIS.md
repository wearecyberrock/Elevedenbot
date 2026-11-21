# frappe-hrms in Assimilis

The full source of https://github.com/frappe/hrms (branch `version-15`, commit `46b389047bb12fb9c86c1300c3d7bfd5f897f171`), copied in whole and unchanged on
2026-11-21 on the owner's instruction: "put the code into Assimilis ... put the full code and GUI in like
Open Design". Its own licence files are kept as they came: GPL-3.0 (license.txt); frappe-ui/ is MIT (frappe-ui/LICENSE). `SOURCE.json` records where it came from.

webui/deployment/assimilis-real-apps/frappe/install.sh installs it from this folder; the HRMS tab and the canvas HRMS object open its HR desk at :8444/app/hr (its employee self-service app is at :8444/hrms).

To update: replace this folder with a newer clean checkout (no `.git`), update `SOURCE.json`, and run the
installer again.
