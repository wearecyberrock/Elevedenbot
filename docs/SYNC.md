# Sync between devices (DAOP 6.2)

DAOP 6.2 says every Assimilis (the VPS, the Mac and Windows apps, the phone) works on its own and keeps working
offline, "queues its changes and reconciles them when it is back online", and that "the rule for two edits of the
same thing is decided and tested in the first sync slice". This is that slice, for the World's canvases.

## What was already there (before 2026-11-17)
* **Canvases:** every World, in a browser or in the desktop app, saves its canvas to the server
  (`api/world_canvas.py`).
  * Each device remembers the last copy it and the server agreed on, as one fingerprint per object, wire, group and
    ink stroke.
  * A save names that copy (`base_saved_at`). If another device saved since, the server refuses it (409). The
    device then fetches the newer copy, merges object by object, and saves again, so a whole-canvas overwrite can't
    happen.
  * A deleted canvas stays deleted on every device.
  * An open World checks for other devices' changes every 20 seconds while it's in view.
* **Gaps** (found reading `assimilis-notes.js`):
  1. **The same object changed on two devices:** the device that merged kept its own version, and the other
     device's change was lost without a word.
  2. **An edit and a delete:** an object deleted here and edited there was deleted, but one deleted there and
     edited here was kept. So the outcome depended on which device merged.
  3. **Offline:** after six failed saves the World stopped trying until the page was reloaded. Nothing restarted
     it when the device came back online.
  4. **After a reload:** changes made offline that never reached the server stayed on the device until the next
     edit.

## The rule (decided in this slice)
| Case | Result |
|---|---|
| Different objects changed on each device | Both changes stay |
| Different fields of one object (moved here, renamed there) | Both changes stay, field by field |
| The same layout field (position, size, layer) changed on both | The newer save's value, no copy |
| The same content field (text, title, settings…) changed on both | The newer save's version stays in place. The other version is kept as a copy beside it, titled "… (other version)", and the World says so |
| Deleted on one device, changed on the other | The change wins: the object stays, with the change |
| Deleted on one device, untouched on the other | It's deleted |
| Made on one device | It's added |

* **Why keep a copy rather than pick one:** a note typed on a phone in a tunnel shouldn't vanish because the laptop
  saved later. The copy is an ordinary object, so the owner keeps one, merges by hand or deletes it.
* **"Newer"** means the later save, by each device's clock. A skewed clock only changes which version stays in
  place, and the other is still kept.
* **No duplicate copies:** a copy's id comes from the version it holds. Two devices settling the same clash make the
  same copy.
* **To merge by field,** the agreed copy now also keeps one fingerprint per field of each object and group. An
  agreed copy saved by an older World has no field fingerprints. Then a clash falls back to the newer save, without
  a copy, until the next save.

## Offline
* The latest canvas stays queued while the device is offline or the server is down.
* Each retry waits longer: 3 s, 6, 12, 24, 48, then once a minute. Before, it stopped after six tries.
* The moment the browser says it's back online, the World sends the queue, or fetches if there's nothing to send.
* Changes that were made offline and never sent go up at the next check, even after a reload. The World compares
  the canvas with the agreed copy.

## How it's tested
`webui/tests/test_world_sync_devices.py` runs two stand-in devices, a laptop and a phone:
* Each has its own canvas and its own agreed copy.
* Both run the World's own merge code: the "Sync merge" block of `assimilis-notes.js`, loaded in Node, unchanged.
* Both save through the real server code (`api/world_canvas.handle`, in a temporary folder).
* Their steps mirror the World's: save with the agreed copy named; on a 409, fetch, reconcile and save again.

| Test | What it shows |
|---|---|
| An offline edit reconciles | The laptop, offline, edits one note and adds one. The phone renames another. Back online, both devices and the server hold all three changes |
| Different fields of one object | Moved on the laptop and rewritten on the phone: both stay, no copy |
| The same text changed on both | The phone's (newer) text stays in place, the laptop's is kept as "n1 (other version)", once |
| Both move one object | The newer position wins, no copy |
| An edit beats a delete, either way round | Both deleted objects come back, with the other device's edit |
| Deleting an untouched object | It stays deleted |
| Offline edits after a reload | They still reach the phone |

Each test ends with both devices and the server holding the same canvas.

## Not in this slice
* **Link keys between separate Assimilis installs** (6.2: "given a link key, any two can message each other…").
  Today, devices share a canvas through one server, with one owner's sign-in.
* **Memory sync** (Phase 7: "including edits and deletes"): memories have their own store and API.
* **The phone:** no phone app yet. A phone uses the World in its browser, which gets this slice.
* **A per-object edit time:** "newer" is per save, not per object. A device that saved later, but edited this object
  earlier, still wins the in-place spot. The other version is kept, so nothing is lost, but the order can surprise.
* **Ink strokes and wires** merge whole (they have no fields worth merging).
* **A real browser going offline and back** wasn't run. The two-device test covers the merge and the server.
  String checks cover the retry and the `online` listener.
