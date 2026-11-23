# Roamies in Assimilis (the Assimilis Companion)

This folder is the full Roamies app, `wearecyberrock/clean-r-2` at `3d8d412` (MIT, see `LICENSE`), copied whole.
Only the name you see and the icons were changed, so Roamies updates can be pulled in again.

## What changed from clean-r-2

| Where | Change |
|---|---|
| `showcase/tauri/src-tauri/tauri.conf.json` | `productName` is "Assimilis Companion" |
| `showcase/tauri/src-tauri/icons/*` | every icon remade from `server/static/brand/assimilis-app-icon-512.png` at the same sizes |
| `showcase/tauri/src-tauri/Info.plist` | the macOS permission prompts say Assimilis |
| `showcase/onboarding/*`, `showcase/panel/*` | display text says Assimilis (window titles, buttons, update messages) |

Kept on purpose: the "Hey Roamies" wake word (the voice helper listens for those words), the credit to its maker
Ken Kai and the links to the Roamies source, the app identifier `com.kenkai.roamies` (changing it moves the app's saved
settings and keychain entries), and every internal name in the Rust, Swift and Node code.

## Build it

Needs Rust, Node 20+ and the Tauri CLI (`cargo install tauri-cli`). On a Mac, also Xcode command-line tools.

```bash
cd roamies/showcase/tauri && ./build.sh
```

The sidecar's tests: `cd roamies/showcase/tauri/sidecar && npm ci && npm test` (all pass at the time of the copy).
