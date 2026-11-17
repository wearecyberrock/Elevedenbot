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
| The same layout field (position, size, layer) changed on both | The value from the device that edited the object later, no copy |
| The same content field (text, title, settings…) changed on both | The version edited later stays in place. The other version is kept as a copy beside it, titled "… (other version)", and the World says so |
| Deleted on one device, changed on the other | The change wins: the object stays, with the change |
| Deleted on one device, untouched on the other | It's deleted |
| Made on one device | It's added |

* **Why keep a copy rather than pick one:** a note typed on a phone in a tunnel shouldn't vanish because the laptop
  saved later. The copy is an ordinary object, so the owner keeps one, merges by hand or deletes it.
* **"Newer"** means the object that was edited later, by each device's clock (see "A per-object edit time" below).
  A skewed clock only changes which version stays in place, and the other is still kept.
* **No duplicate copies:** a copy's id comes from the version it holds. Two devices settling the same clash make the
  same copy.
* **To merge by field,** the agreed copy now also keeps one fingerprint per field of each object and group. An
  agreed copy saved by an older World has no field fingerprints. Then a clash falls back to the newer save, without
  a copy, until the next save.

## A per-object edit time (second slice, 2026-11-17)
The first slice judged "newer" by save: a device that saved last won the in-place spot for every clash, even for an
object it had edited hours before the other device did. Now each object and group has its own edit time.

* **Where it's kept:** in the canvas itself, as `edits.objects[id]` and `edits.groups[id]`. Each is
  `{ t: time, h: fingerprint }`. The objects themselves are unchanged, so their fingerprints and the agreed copy
  are the same as before.
* **When it's set:** at every save, the World compares each object with its stamp. An object whose fingerprint
  moved was edited now. One that didn't keeps its time (`stampEdits`, in the "Sync merge" block).
* **In a merge:** a clash on one object is settled by the two edit times of that object. The merged canvas carries
  each object's time from whichever device made that version. An object merged field by field takes the later of
  the two. A kept "(other version)" copy is as old as the version it holds.
* **Older Worlds and older canvases:**
  * A canvas saved before this slice has no stamps. Its objects take the time of its last save, not "now", so
    opening it in a new World doesn't make everything look freshly edited.
  * A stamp that no longer matches its object (an older World edited it and kept the stale stamp) is ignored.
    That object's time is then the time its canvas was saved, which is the first slice's rule.
  * Two edits at the very same millisecond also fall back to the newer save.
* **The server** stores the canvas as text and never changes it, so it needed no change (`api/world_canvas.py`).
* **Cost:** stamping a canvas of 1,000 objects (2 MB) takes about 7 ms on this Mac (Node, 2026-11-17), next to
  about 3.5 ms for the save's own `JSON.stringify`. Saves are already debounced.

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
| The object edited later stays, even when the other device saved last | The phone's later edit stays in place though the laptop saved after it; the laptop's is the copy, stamped with its own earlier time |
| The later move wins, even when the other device saved last | The phone's position, no copy |
| An edit time survives a sync it had no part in | The laptop syncs a different object; the phone's object keeps the phone's edit time on both |
| A World from before edit times | It saves no stamps; the clash falls back to the newer save and both versions are still kept |
| A canvas saved before edit times | Its objects are stamped with its last save, a changed or new object with now, and an unchanged one keeps its stamp |

Each test ends with both devices and the server holding the same canvas and the same edit time for every object.

## Not in this slice
* **Link keys between separate Assimilis installs** (6.2: "given a link key, any two can message each other…").
  Today, devices share a canvas through one server, with one owner's sign-in.
* **Memory sync** (Phase 7: "including edits and deletes"): the rule and the API are in "Memory sync: the rule
  and the API" below. The link between two copies is not built.
* **The phone:** no phone app yet. A phone uses the World in its browser, which gets this slice.
* **A per-field edit time:** "newer" is per object, not per field. When two devices change different content
  fields of one object, both changes stay (the field merge), so a field time would only matter for a clash on the
  same field, where the object's time already decides.
* **Clock skew:** edit times come from each device's own clock. Nothing corrects a device whose clock is wrong.
* **Ink strokes and wires** merge whole (they have no fields worth merging).
* **A real browser going offline and back** wasn't run. The two-device test covers the merge and the server.
  String checks cover the retry and the `online` listener.

## Memory sync: the rule and the API (first slice, 2026-11-17)
Phase 7 asks for memory to sync between the desktop, the VPS and the phone, "including edits and deletes, not only
new entries". Three things needed deciding first. `FINAL_ANSWERS` (2026-11-17) says to make the best call and
write it down, so these are the calls. Shakir can change any of them in `webui/api/world_memory.py`.

**Where memory stands:** every memory store is one file on a World server. No device keeps a copy, so devices that
share one server already see the same memories. Sync starts to matter with a second copy: another install, or a
device that keeps its own. This slice builds what two copies need and decides the rule. It doesn't build the
second copy or the link between copies.

### The rule (decided in this slice)
| Case | Result |
|---|---|
| A memory only one copy has | It's added to the other |
| Edited on one copy | The other takes the edit. No second memory, however many edits |
| Pinned or unpinned | A change like any other: the later one stays |
| Edited on both copies, apart | The later edit stays in place. The other text is kept as a second memory, marked "(other version)" |
| Forgotten on one copy, edited on the other | It's forgotten, even if the edit came later, and stays forgotten on every copy |
| Forgotten on one copy | It's forgotten on the other, even one that was away |

* **Why forgetting wins here, when an edit beats a delete on a canvas:** a memory is often forgotten on purpose (a
  wrong fact, something private). Bringing it back because another device had edited it would be the wrong
  surprise. On a canvas, a deleted note that someone else was still writing is the worse loss.
* **A memory's text can now be edited** (it couldn't before; only the pin could change).
* **No duplicate second memories:** a second memory's id comes from the memory and the text it holds, so two
  copies that settle the same clash make the same one.

### What was added (`webui/api/world_memory.py`)
* Each entry has `updated` (when it last changed) and `was` (fingerprints of its earlier texts, up to 20). `was`
  is how a merge tells "this is the newer version of that text" from "two copies edited apart".
* A store's file keeps `forgotten` (id and time, the newest 5,000), so a forget can reach a copy that was away.
* Three new operations on `/api/world/memory`:
  * `edit`: change a memory's text, kind or tags;
  * `changes`: everything that changed on this copy since a time (its own clock);
  * `merge`: apply another copy's changes by the rule.
* A change a copy heard from another counts from when it arrived. So a copy in the middle (the server, between a
  laptop and a phone) passes it on, however old the change itself is.
* A merge checks every incoming memory as strictly as a new one: credentials, empty or over-long text and bad ids
  are refused. A role's memory scope covers all three operations.
* Stores saved before this slice load as they are. An entry's created time stands in for its changed time.

### How it's tested
`webui/tests/test_world_memory_sync.py`: two stand-in copies (two folders), and a third for the relay case, go
through the real `world_memory.handle`. Each test ends with the copies holding the same memories.

| Test | What it shows |
|---|---|
| Added on each copy | Both end with all three |
| Edited twice on one copy | The other has the last text, and no second memory |
| Edited on both | The later text in place, the other as one "(other version)" memory, the same on both |
| Forgotten here, edited there later | Gone on both, and a merge can't bring it back |
| A forget and a copy that was away | The forget arrives, and the notes made meanwhile stay |
| A copy in the middle | A laptop's old change reaches a phone through the server, after the phone was already ahead of it |
| A pin | The later one wins |
| `changes` | Only what changed since the mark |
| Merging twice | Nothing changes the second time |
| Bad input | A credential, a bad id, empty and over-long text are refused |
| An older store | Loads and syncs |
| A role's memory scope | `edit`, `changes` and `merge` are refused outside it |

### Not in this slice
* **The link between two copies.** Nothing calls `changes` and `merge` yet. Between installs that is the link-key
  design, which is Shakir's. For a device's own copy, something has to hold it (the desktop app's files, or the
  browser's IndexedDB) and run the exchange.
* **An edit button in the World.** The `edit` operation is on the server only.
* **Field by field.** Kind, tags and the pin travel with the later change as a whole.
* **Limits:** a store keeps its newest 5,000 forgets. A copy away for longer than that many forgets could bring
  an old memory back. A memory dropped because a store is full (2,000) isn't recorded as forgotten.
* **Clocks:** "later" is by each copy's own clock, as for canvases.
