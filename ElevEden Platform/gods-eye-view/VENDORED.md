# God's Eye View: vendored copy

This folder is a copy of **God's Eye View**, an open-source 3D geospatial viewer.

| | |
|---|---|
| **Original author** | Bilawal Sidhu |
| **Original project** | https://github.com/bilawalsidhu/gods-eye-view |
| **Licence** | MIT (see `LICENSE`; the licence and `THIRD_PARTY_NOTICES.md` must stay with any copy) |
| **Copied from** | upstream commit `6be25595b16491ce01ffd8d81e66921f321ee200` (`v0.2.1-154-g6be2559`, merge of PR #621) |
| **Copied on** | 2026-10-15 |

All credit for God's Eye View belongs to Bilawal Sidhu and its contributors. ElevEden uses it as the map layer
of its OSINT tooling ("God's Red Eye" / `modules/redeye`). It is not an ElevEden product.

## What differs from upstream
- `server/standalone/key-setup.js`: a small fallback for Node versions that lack `util.parseEnv`. Nothing else in the source was changed.
- Left out to keep the repository small: `docs/media/` (demo GIFs, 68 MB), `.github/` (upstream CI and issue templates), `.agents/`, and `node_modules/`.
- No API keys are included. Copy `.env.example` to `.env` and add your own keys; `.env` is git-ignored.

## Running it
```
cd "ElevEden Platform/gods-eye-view"
npm install
npx vite --host 127.0.0.1 --port 4173
```
Chappa can start and stop it from its God's Eye tool (it looks for this folder automatically).

## Updating from upstream
Clone the upstream repository somewhere else, copy over the source files (excluding `node_modules`, `.git`, `docs/media`,
`.github`), re-apply the `key-setup.js` change if it is still needed, update the commit hash above, and run the God's Eye tests.
