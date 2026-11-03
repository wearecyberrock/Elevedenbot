# Assimilis device app: install once, notes sync by themselves

> 2026-11-03: superseded in scope by `2026-11-assimilis-multiplatform.md`. Phase 2 (Windows) folds into its Phase 6, Phase 3 (Android) into its Phase 9.
Asked 2026-11-02: "build the feature in the app icon so the folder creation and Syncthing automatically works and
all you need is to download the icon". A web app (the current icon) cannot run Syncthing: browsers block raw
network connections and background writes to a real folder. So: a real app per platform, with Syncthing
inside (MPL-2.0 allows bundling), plus one-tap pairing from the signed-in Assimilis page.

## Phases

### Phase 1: Pair this device (server) (Size: S)
Verified when: opening `/assimilis/notes/pair?device=<ID>&name=laptop` while signed in, and pressing Approve,
adds the device in Syncthing and shares the notes folder; signed out it asks to sign in; a bad ID is refused.
- `webui/api/assimilis_devices.py` + routes: GET/POST `/api/assimilis/devices` (list, approve, remove), owner
  only, talking to Syncthing's REST API on 127.0.0.1:8384 with its key (read from its config, never sent out).
- Notes gets a **Devices** panel: server ID with Copy (QR code later; local default), paired devices in plain
  words, devices that asked to connect, Remove, and a pair link (`notes?pair=<ID>&name=`) that fills the form but
  never approves by itself.
- New devices join send-only first; two-way after their first full sync (today's laptop lesson).
- Tests: pytest against a fake Syncthing API. Blocked by: none.

### Phase 2: Windows installer (Size: M)
Verified when: on a clean Windows the installer creates `Documents\Assimilis notes`, Syncthing starts at login
with only that folder, the pairing page opens, and after Approve the notes arrive.
- NSIS installer built on this server (makensis); official signed Syncthing release, SHA-256 checked.
- First run writes Syncthing's config: the server device, the notes folder at a fixed path, auto-accept, GUI
  on localhost only, then opens the pairing page with the device ID.
- Start-menu Assimilis shortcut (opens the installed Assimilis app or the site). Uninstaller keeps the notes.
- Blocked by: 1.

### Phase 3: Android app (Size: L, split at pickup)
Verified when: installing the APK on the Samsung SM-A145M, signing in and tapping Pair brings the notes into
`Documents/Assimilis notes` and Obsidian opens them.
- A fork of Syncthing-Fork (MPL-2.0), renamed Assimilis, preconfigured with the server and folder; a tab that
  opens Assimilis; Pair via the signed-in page.
- Built by GitHub Actions on the repo (the server is too small for Android builds).
- Blocked by: 1.

### Phase 4: Download page and release
A download page in Assimilis (Windows installer, Android APK, checksums). Your test on both devices.

## Decision log
| Decision | Chosen option | Why |
| --- | --- | --- |
| Approach | Native app per platform with Syncthing inside | Your choice; a web app cannot run Syncthing |
| Pairing | Approve from the signed-in Assimilis page | No IDs sent by hand, only the owner approves |
| New devices | Send-only until the first full sync | A wrong folder path can never push files up |
| Gate (2026-11-02) | Pairing foundation first; no purchases, CI builds, releases or credential changes without approval | Shakir's instruction; Phase 2-4 choices (APK vs Play, GitHub builds, signing) still open |

## Not yet specified
- Phase 3: how the fork's settings are preseeded (fog until the fork is checked out).

## Always / Never
- Always: Syncthing from official, checksummed sources; one folder only; control pages on localhost.
- Never: send the Syncthing API key or any secret to a device; sync a device's home folder.

## Progress
| Phase | Status |
| --- | --- |
| 1 Pairing | built and tested on assimilis/device-pairing (not deployed) |
| 2 Windows | waiting on approval (signing choice) |
| 3 Android | waiting on approval (distribution, GitHub builds) |
| 4 Release | not started |
