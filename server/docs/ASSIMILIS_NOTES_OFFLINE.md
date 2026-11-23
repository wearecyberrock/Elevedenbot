# Assimilis Notes offline, and Obsidian through Syncthing

Your notes are plain Markdown in `assimilis-memory/` (the vault). Three ways reach the same files:

| Where | Works offline | How it syncs |
| --- | --- | --- |
| **Notes in the Assimilis app** (`/notes`, or the app icon with no connection) | Yes | Built in: kept on the device, uploads when it connects |
| Memory vault in the main chat | No | Saves straight to the server |
| **Obsidian** on your phone or laptop | Yes | Syncthing, between the device and the server |

## Notes in the app
- Open it from the vault (**Open Notes (works offline)**), from the app icon's long-press menu (**Notes**), or go to
  `/assimilis/notes`. Open it once while online on each device so it is kept there.
- With no connection the app icon opens Notes and says "You are offline: notes only".
- The line at the top says what is happening: *Offline · saved on this device · 2 waiting to upload*, *Sign in to
  upload*, or *All saved · synced 10:42*. A dot next to a note means it has not uploaded yet.
- **Insert file** adds a picture, PDF or document. Pictures show in the note; PDFs open in a new tab. Files you
  open or add are kept on the device; others download when you open them online.
- If a note was changed in two places (two devices, or Obsidian and the app), nothing is overwritten: yours is
  kept next to it as `Week 3 (phone copy)` with a ⚠ in the list. Merge what you need, by hand.
- Signing out of Assimilis uploads first; if something still has not gone up it asks before removing the copy
  on that device.

How it works: `static/assimilis-notes-sync.js` keeps the notes in the browser's IndexedDB (one store per
account), and uploads through `/api/assimilis/notes/{index,file,save,attach}` with the version each note was
written against. The service worker (`static/sw.js`) keeps the page and runs Background Sync. Tests:
`webui/tests/test_assimilis_notes_api.py`, `webui/tests/test_assimilis_notes_offline.cjs`.

## Obsidian on your phone and laptop (Syncthing)
The server runs Syncthing as `assimilis-notes-sync.service` (official package from apt.syncthing.net). It
shares only `/root/workspace/assimilis-memory` (folder ID `assimilis-notes`); the rest of the server is hidden
from it. Its control page is on the server only (127.0.0.1:8384). Devices connect on port 22000, or through
Syncthing's relays if that port is blocked.

**Server device ID:** `DOT2HNR-53T5DYP-M7TDLEA-XGDRXIG-VZX4RQR-S4B2JDT-NTQJ5HG-ZF2BWA6`

### Android phone
1. Install **Syncthing-Fork** (F-Droid or Google Play; the maintained Android app).
2. Open it, allow storage access, then Menu → **Show device ID**. Send that ID to Claude/Assimilis.
3. Tap **+** under Devices → **Add device**, paste the server ID above, name it *Assimilis server*, save.
4. Once the server is told about your phone, a notice appears: *Assimilis server wants to share "Assimilis
   notes"*. Accept it and choose a folder such as `Documents/Assimilis notes`.
5. Install **Obsidian** → **Open folder as vault** → choose that folder.

### Windows laptop
1. Install Syncthing for Windows from the official downloads page (https://syncthing.net/downloads/ →
   Windows, "Syncthing Windows Setup"); it starts with Windows and opens its page at http://127.0.0.1:8384.
2. **Actions → Show ID**, send that ID.
3. **Add Remote Device**, paste the server ID, name it *Assimilis server*, save.
4. Accept the *Assimilis notes* share and pick a folder, for example `Documents\Assimilis notes`.
5. In Obsidian: **Open folder as vault** → that folder. Your plugins and settings come along in `.obsidian`.

### Adding a device on the server (Claude does this)
```bash
ST="syncthing cli --home=/var/lib/assimilis-notes-sync"
$ST config devices add --device-id <ID> --name "<phone|laptop>"
$ST config folders assimilis-notes devices add --device-id <ID>
```
Syncthing's own clash files (`Note.sync-conflict-<date>-<device>.md`) show in Notes with ⚠ as well.
Removing a device: `$ST config devices <ID> delete`.

## Your notes in Assimilis memory
When you chat with Assimilis (main chat, or your WhatsApp self chat through the owner agent), memory also
searches your notes: every `.md` in the vault, except Obsidian's dot folders. The passages closest to your
message (by meaning with the same small model facts use, and by shared words) go to the agent under "From your
notes", and the chat shows it: *Memory · Retrieving · Compacting · Assimilating · used 2 notes*. Notes are
only recalled; nothing becomes a kept fact unless you keep it. A note written offline is found once it reaches
the server (Notes upload or Syncthing). The model links close wordings ("how does a tcp connection start" finds
your Handshake section), not distant paraphrases. Code: `controlplane/notes_recall.py`, used by the
`assimilis` memory plugin; the index is cached in `~/.hermes/cache/assimilis-notes-index.json` and only
changed notes are read again. Tests: `controlplane/tests/test_notes_recall.py`, `test_owner_memory.py`.
