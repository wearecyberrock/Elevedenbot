# Offline school notes: Notes in the Assimilis app + Syncthing for Obsidian
Asked 2026-11-02: "I just need to write my school notes and such … make the icon / Assimilis work offline on
phone and laptop … when it connects it gets uploaded", plus Syncthing so Obsidian works too.
Branch: assimilis/offline-notes (based on live aa817f3d, not main: main carries 41 commits that are not live).

## Goal
Your phone and laptop can open your notes from the Assimilis icon with no internet: read, write, search,
follow [[links]] and add pictures or PDFs. What you write stays on the device and uploads by itself when it
connects. The same notes are plain Markdown in `assimilis-memory/`, so Obsidian (synced by Syncthing to your
Android phone and Windows laptop) and Assimilis edit the same files. Two edits to one note never overwrite
each other: the second is kept as a copy.

## Phases

### Phase 1: Your school vault comes into the live vault (Size: S)
Verified when: the vault in the main chat lists `school/computer-science/…` and opens a COMP2190 note.
- Copy `assimilis-memory/` from main (177 files: notes, lecture PDFs, pasted images, `.obsidian` settings and
  plugins, `.smart-env`, `copilot/`) into `/root/workspace/assimilis-memory/`. Never overwrite an existing
  file; report any name that already exists. Dot folders stay on disk (Obsidian needs them) and stay hidden in
  the app, as they are today.
- Verification command: a file count and checksum comparison of the copy against `git ls-tree origin/main`.
- Blocked by: none.

### Phase 2: Notes sync API (Size: M)
Verified when: `webui/tests/test_assimilis_notes_api.py` passes.
Files: `webui/api/assimilis_notes.py` (new), `webui/api/routes.py` (4 routes), the test file.
- `GET /api/assimilis/notes/index`: every note and attachment in the account's `assimilis-memory/` (the
  account's own workspace, not a chat session) with size, modified time and SHA-256, plus an account key
  so devices never mix accounts. Dot folders skipped; bounded (5,000 files).
- `GET /api/assimilis/notes/file?path=`: one note (text) or attachment (bytes, right content type).
- `POST /api/assimilis/notes/save {path, content, base_sha256, device}`: written in one atomic step only
  when the server copy still matches `base_sha256` (or is new). Otherwise yours is saved next to it as
  `Week 3 (phone copy).md` and the answer says so. Nothing is ever overwritten blind.
- `POST /api/assimilis/notes/attach?name=`: a picture/PDF/document goes into `attachments/`, at most 25 MB,
  never replacing an existing file (a number is added to the name).
- Syncthing's own clash files (`… .sync-conflict-<date>-<device>.md`) are listed as clash copies.
- Test seam: the live test server (`tests/_pytest_port`), one file run on its own.
- Blocked by: none.

### Phase 3: Insert documents in the vault (Size: S)
Verified when: `test_assimilis_vault.cjs` shows an inserted picture inline and a PDF as an open link.
Files: `webui/static/assimilis-vault.js`, `assimilis-vault.css`, the test.
- **Insert file** button: uploads through `notes/attach`, adds `![[name]]` at the cursor.
- The preview shows `![[picture.png]]` pictures (including your existing "Pasted image …" embeds) and
  opens PDFs and other files in a new tab.
- Blocked by: 2.

### Phase 4: Notes works offline in the icon (Size: L, split)
Verified when: with the network switched off in the browser, the icon opens Notes, a note is written, and
after the network returns it is on the server (browser test with offline emulation).

#### 4.1 Shared note code (S)
Move the Markdown preview, [[link]] resolving and backlinks out of `assimilis-vault.js` into
`assimilis-notes-core.js`, used by the vault and by Notes. The 14 vault tests stay green unchanged.
Blocked by: 3.

#### 4.2 Notes page (M)
`webui/static/notes.html`, `assimilis-notes.js`, `assimilis-notes.css`: folders, search, write/read,
[[links]], backlinks, Insert file, a clear "Offline: saved on this device, uploads when you're back"
or "All saved" line, clash notices. Phone and laptop layouts. Opened from the vault ("Open Notes") and
as a home-screen shortcut ("Notes") in the app's manifest.
Blocked by: 4.1.

#### 4.3 On-device store and upload queue (M)
IndexedDB per account: every note's text, attachments you opened or added, and a queue of changes. It
syncs when the page opens, when the device comes back online, every minute while open, and through
Background Sync where the browser has it (Chrome on Android and Windows). A server copy that changed
meanwhile follows the keep-both rule. Signing out asks first if anything has not uploaded yet, then
clears the device copy.
Blocked by: 2, 4.2.

#### 4.4 The service worker serves Notes offline (S)
`webui/static/sw.js`: pre-cache Notes and its files; when the app is opened with no connection it opens
Notes with "You're offline: notes only; chat comes back when you're online" instead of today's
"You are offline" page.
Blocked by: 4.2.

### Phase 5: Syncthing on the server for Obsidian (Size: S, plus your pairing)
Verified when: a note written in Obsidian on the laptop shows in the app's vault, and the other way round.
- Install Syncthing from the official signed apt repository; a systemd service that can write only to
  `/root/workspace/assimilis-memory` and its own state (sandboxed); control page on 127.0.0.1:8384 only;
  sync port 22000 (TCP and QUIC) open; relays allowed as fallback. Check the Hostinger panel firewall.
- It shares only the vault folder, including `.obsidian` (so your plugins come along).
- Your part: install Syncthing on the Android phone (the maintained Android app at that time) and on
  Windows, send me each device ID, accept the shared folder, then open the folder in Obsidian. I add the
  devices on the server and write the steps in `webui/docs/ASSIMILIS_NOTES_OFFLINE.md`.
- Blocked by: 1.

### Phase 6: Release and check on your devices
Run all tests, deploy through `deploy_live.sh`, then you test: airplane mode on the phone, write a note in
the icon, turn the network back on and see it in the vault and in Obsidian. I wait for your confirmation
that you did the test before calling this done.
Blocked by: 2–5.

## Decision log
| Decision | Chosen option | Why |
| --- | --- | --- |
| Offline approach | Both: offline Notes in the Assimilis icon, and Syncthing + Obsidian | Your choice 2026-11-02 |
| Clashes | Keep both copies, never overwrite | Your choice; matches Syncthing's own clash files |
| School vault | Copy it into the live vault, no overwrite | Your choice |
| On the device | All note text + attachments opened or added; cleared on sign-out | Your choice; keeps phones from filling up |
| Syncthing | Official package, port 22000 open, control page server-only | Your choice |
| Laptop | Windows | Your answer |
| Base code | Our own plain JavaScript, Obsidian-format files | Obsidian is closed-source; React adds a build step the app doesn't have |
| Branch base | Live, not main | main has 41 commits that are not live |
| Obsidian plugins (2026-11-02, added) | Real Obsidian app + Syncthing; no plugin runtime in Notes | Your choice: every plugin works offline today; Obsidian's app code is closed, only its plugin API is MIT |
| Notes in memory (added) | Memory recalls passages from all vault notes; never kept as facts | Your choice: "when connected it loads into memory" |

## Not yet specified
- 4.3: client accounts open the app under `/session/…` on the same web address, so the device store must be
  separated per account. Checked at 4.3's pickup (fog).
- 5: which Android Syncthing app is maintained right now; checked at pickup.

## Always / Never
- Always: plain Markdown and Obsidian-style `[[links]]` / `![[attachments]]`; every save checked against the
  server copy; offline state shown in words.
- Never: overwrite a note that changed elsewhere; let one account's notes be read on another account's
  device store; run Obsidian code in the browser; promise the AI chat offline (it runs on your server).
- Out of scope here: memory searching your notes and "Memory checked" in the chat strip (proposed earlier,
  next after this), Google Drive, OCR of pictures, handwriting.

## Progress
| Phase | Status |
| --- | --- |
| 1 School vault | done: 177 files copied into /root/workspace/assimilis-memory, checksums identical |
| 2 Sync API | done, live 24df41cd |
| 3 Insert documents | done, live 24df41cd |
| 4 Offline Notes | done, live 24df41cd |
| 5 Syncthing | server done (assimilis-notes-sync.service, folder assimilis-notes); waiting on your device IDs |
| 7 Notes in memory (added) | done, live d4922934; owner agent restarted |
| 6 Release check | waiting on you: airplane-mode test on the phone, and pairing |
