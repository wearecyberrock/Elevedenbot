# Wha Gwan flagship sources (30 October 2026) — STALE, do not build onto live

These files were found untracked in the live tree on 2026-11-03 and saved here so nothing was lost.

`build_wahgwan.py` combines `wahgwan-app.js`, `wahgwan-base.css`, `wahgwan-flagship.css` and the vendored
Motion 14.7.1 (`vendor/wahgwan/`, MIT) into `wahgwan.js` and `wahgwan.css`. Run from these files it rebuilds
exactly the 30 October version recorded in `wahgwan-assets.json` (wahgwan.js 290,757 bytes).

The live `wahgwan.js` has moved on since then (Connections cards and more; 326,965 bytes on main aaa7cc68).
Running `build_wahgwan.py` from these sources would overwrite those changes. To use them again, first fold the
later edits in `wahgwan.js` back into `wahgwan-app.js`, then build in a scratch copy and compare.
