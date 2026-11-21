# openproject in Assimilis

The full source of https://github.com/opf/openproject (branch `stable/15`, commit `8849fa53fe7e3c944b6509989e5bc24aa791d0fe`), copied in whole and unchanged on
2026-11-21 on the owner's instruction: "put the code into Assimilis ... put the full code and GUI in like
Open Design". Its own licence files are kept as they came: GPL-3.0 (LICENSE, COPYRIGHT). `SOURCE.json` records where it came from.

webui/deployment/assimilis-real-apps/openproject/install.sh builds and runs it from this folder; the OpenProject tab and the canvas OpenProject object open it at /openproject/.

To update: replace this folder with a newer clean checkout (no `.git`), update `SOURCE.json`, and run the
installer again.
