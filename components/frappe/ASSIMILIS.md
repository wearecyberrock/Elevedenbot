# frappe in Assimilis

The full source of https://github.com/frappe/frappe (branch `version-15`, commit `0f31ab048faa89330ab4f30c1a113c7606ca4dec`), copied in whole and unchanged on
2026-11-21 on the owner's instruction: "put the code into Assimilis ... put the full code and GUI in like
Open Design". Its own licence files are kept as they came: MIT (LICENSE). `SOURCE.json` records where it came from.

The framework ERPNext and HRMS run on. webui/deployment/assimilis-real-apps/frappe/install.sh builds the bench from this folder.

To update: replace this folder with a newer clean checkout (no `.git`), update `SOURCE.json`, and run the
installer again.
