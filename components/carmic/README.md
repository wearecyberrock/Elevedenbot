# Carmic private integration

## In Assimilis V2 (2026-11-23)

Carmic came from V1 (branch `assimilis-v1`) on the owner's order; `docs/SOURCES.md` lists every path. Read this
section first: the rest of this file is V1's own text and still says `/opt/assimilis/webui/...` where V2 says `server/...`.

* **Where it is.** This folder is the tool (limits and bridge `adapter.mjs`, the CLI `carmic.py`, `tool_backend.py`,
  the sandboxed render runner `render_job.cjs`, its tests, and the editor's source in `build/`). The engine side is
  `server/api/world_carmic_export.py`, `world_clips.py` and `world_clips_worker.py`; the screen (Editor and Clips
  tabs, the editor lease) is the World's own code in `server/static/assimilis-notes.js`.
* **How to open it.** On the Core, click **Carmic** (the Agents ring; it is marked Tool): its screen opens as a panel,
  behind the one Assimilis login. It is also an app on the canvas (Add object > Carmic Studio).
* **The editor is built, not committed.** `build/` is the editor's source (Vite, Pixi, mp4-muxer); the name is V1's.
  `components/carmic/build.sh` builds it into `server/static/carmic/` (git-ignored), with `PROPRIETARY-NOTICE.txt`
  and `THIRD_PARTY_NOTICES/` beside it. `./start.sh` and the desktop app's `build-runtime.sh` run it; on the server
  `deploy/vps/build-carmic.sh` runs it as "nobody" in a sandbox. It needs Node.js 20.19+ and, the first time, the npm
  registry. Built on 2026-11-23 from this source, the editor's files were byte for byte V1's shipped build.
* **The interface (redesigned 2026-11-23).** One header (the name, the Editor / Clips tabs, the Library control: drawn
  by the World, `buildCarmicHtml` and `carmicEditorHtml`) and one toolbar (in the editor's frame, `build/index.html`).
  The editor is a layers panel, the stage with its foot (status, size, zoom, fit), a grouped inspector, and a
  timeline with a ruler, track headers and zoom. Icons are Lucide's, as SVG paths in `build/src/icons.ts` with the
  licence beside it (`icons-lucide-LICENSE.txt`); there are no emoji. Every element id V1's script used is unchanged,
  and so is `window.CarmicEditor`. `server/tests/test_carmic_editor_shell.py` pins the layout's promises.
* **The look.** Carmic's screens wear Graphite always: the editor (tokens at the top of `build/src/style.css`) and
  the Editor / Clips wrapper. The tokens and how the look is built are written at the top of
  `server/static/brand/assimilis-graphite.css`.
* **Not in V2.** The old launcher files `assimilis-carmic.js` and `assimilis-carmic.css` were only ever on the V1
  server and are in no branch, so `render_job.cjs` (the sandboxed server render that `tool_backend.py` starts) cannot
  run until they are recovered from the old server or the runner is changed to use the World's launcher
  (`docs/PLAN.md`, Waiting on Shakir). V1's server-only checks that needed them or `/opt/assimilis` stay in V1:
  `tests/render.cjs`, `runtime_regressions.cjs`, `lease_browser.cjs`, `native_handlers.py`, `build-render.sh`,
  `verify_render.py`, `BUILD-SHA256.json`, and the two browser end-to-end scripts in V1's `tests/`.
* **Tests that run from the repo.** `node --test components/carmic/tests/*.cjs server/tests/test_assimilis_carmic.cjs`;
  `python components/carmic/tests/test_cli.py` and `test_tool_backend.py` (with the engine's Python);
  `cd server && ./scripts/test.sh tests/test_world_carmic_lease.py tests/test_carmic_limits.py
  tests/test_world_carmic_export.py tests/test_world_clips.py -q`.

## Parent integration contract
Load `static/assimilis-carmic.css` and `static/assimilis-carmic.js` in the native main page. Register Tools action **Carmic** as `window.AssimilisCarmic.open(button, {project:'carmic-integration-proof'})` (or `window.AssimilisCarmic.open()` for a new default project). Main index/Tools menu deliberately not edited here. `sessionId()` captures native `S.session.session_id`; modal closes after session switch, native IO checks the fence before/after every request, and no composer field is read/written. Static editor URL is `static/carmic/index.html?session_id=<selected native session>&p=<project>` relative to native document base (preserves `/assimilis/`). No Vite service, backend plugin, restart, inference tool change or unauthenticated file server.

## Private IO and outputs
Workspace projects live only in `carmic-projects/<project>/scene.yaml` and `assets/`; index `carmic-projects/index.json`. Browser parses YAML with alias limit. Native API adapter uses GET `api/file?session_id=...&path=...`, POST `api/file/create` or `api/file/save` with `{session_id,path,content}`, and POST `api/workspace/upload` multipart fields `session_id`, `path` (directory), `file`. Single upload response is the file record, not a `files` array; deduplicated `filename` is honored. Raw assets and binary readback use `api/file/raw`. Every save compares native readback text; every upload compares SHA256 readback bytes. All source paths are relative and constrained, remote URL inputs blocked. No upstream private projects/sounds bundled into public static files.

Modal image picker lists only published PNG/JPEG/WebP entries from this session’s Library index, rechecks selected id/path/checksum metadata against fresh index, and imports its private raw bytes as a new project layer with a frame-realm Blob. It does not accept arbitrary external/workspace paths. Brand-context batch import is not implemented; select its approved published image instead. Browser normal file import remains an explicit local user action.

Limits (2026-11-21, see "Limits and output" below): 10 minutes, 1–60 fps, 1,000 layers, 5,000 keys per object, a 4 MB scene (12 MiB of `scene.yaml`), 25 MiB for one asset upload, a 4 GiB export sent in 8 MiB pieces; numeric/prototype/path validation and a 12-frame proof limit. Formats `vertical` 9:16, `square` 1:1, `horizontal` 16:9 and `proof` 640×360; export sizes 720p, 1080p, 1440p and 4K at 24, 30 or 60 fps. Export requires browser H.264 WebCodecs (Chrome or Edge); sound is AAC when the browser has that encoder, and the status line says when it has not. Mobile is preview-focused: side inspectors hidden so stage remains visible; full editing best on desktop. Upstream AI “Ask AI” affordances are not a connected image-generation integration.

## Audited CLI (not a registered model tool)
```
python3 /opt/assimilis/components/carmic/carmic.py seed --workspace /root/workspace --project fresh-proof-name
python3 /opt/assimilis/components/carmic/carmic.py import-image --workspace /root/workspace --project fresh-proof-name --library-id <published-image-id>
```
Explicit absolute workspace required; all directory opens use O_NOFOLLOW/openat, lock per project-root, exclusive seed creation, published asset checksum validation. No existing project is overwritten by seed. Import updates only explicitly named new project. CLI import currently reads JSON-compatible YAML seed; after editor serializes general YAML use the native UI image picker instead. No arbitrary asset input path, service or executable source ingestion.

Created proof workspaces (no existing user projects modified): `/root/workspace/carmic-projects/carmic-integration-proof/` and `/root/workspace/carmic-projects/carmic-library-import-proof/`. The latter demonstrates real approved published-image CLI import.

## Verification commands
```
node --test /opt/assimilis/components/carmic/tests/boundaries.cjs /opt/assimilis/components/carmic/tests/native.cjs /opt/assimilis/webui/tests/test_assimilis_carmic.cjs
python3 /opt/assimilis/components/carmic/tests/test_cli.py
/opt/assimilis/webui/.venv/bin/python /opt/assimilis/components/carmic/tests/native_handlers.py
sh /opt/assimilis/components/carmic/tests/build-render.sh
HERMES_WEBUI_TEST_STATE_DIR=/opt/assimilis/components/carmic/tests/native-state /opt/assimilis/webui/.venv/bin/python -m pytest -q /opt/assimilis/webui/tests/test_file_manager_external_session.py -k foreign_profile
```
Build/run script invokes downloaded packages, Chromium and decoders only inside nonroot systemd units with empty credentials environment, private network, strict read-only filesystem except output, CPU/memory/task/time bounds. Installer was nonroot `npm ci --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org`; lock tarballs all registry host + SHA512 integrity. OS-level registry-only egress was not available during install; scripts were disabled. Build input is read-only inside its sandbox; no private source project is executed. FFmpeg/ffprobe copied from existing installed Hermes tool binaries, not downloaded by this component.

`render-out/verification.json` contains latest actual decode metadata, PNG/video checksums and 24 distinct decoded frames. Browser run performs actual Pixi WebGL + H264 WebCodecs render, native-shape IO fixture save/readback, selected Library image import, preserved draft/session fence and desktop/mobile screenshots. **Browser IO is a controlled native-contract fixture, not live authenticated browser coverage.** `native_handlers.py` separately exercises installed native create/save/read handlers against isolated workspace, traversal/symlink rejection and wrong session; native foreign-profile route regression tests pass. This does not establish new multi-tenant authorization or replace independent security review.

Actual proof PNG and 2-second MP4 were published only after rendering + decoded-frame verification using `production publish`, and index/file checksums read back. `published.json` contains exact Library asset handles; `published-verification.json` binds that publication’s earlier verified run (WebCodecs bytes may differ across reruns). Latest reruns are not automatically published. Output filenames may be deduplicated by native upload; editor displays actual returned names. MP4 is downloadable in current Design Library; video inline preview is parent Library capability, not added here.

## Live owner verification (parent)

Parent rebuilt the adapted editor after adding use of the host's CSRF-aware fetch wrapper in `build/src/native.ts`. `node /root/workspace/verify_carmic_live.cjs` exercised the actual authenticated owner session: scene save/readback, import of the published NO TRANSPORT panel with SHA verification, reload, proof PNG, WebCodecs MP4, raw-byte readback, draft preservation and mobile bounds. No page errors occurred. The loopback account-info route returned an unrelated 404; this does not establish public login/account coverage. Output in `carmic-projects/carmic-live-proof/` is explicitly test work only. Live `export-2.mp4` decoded to 24 distinct H.264 frames at 640×360, 12fps, 2s; both it and `proof-2.png` were published to Design Library as live integration proof. These are engineering proofs, not polished creative deliverables. Evidence: `/root/.hermes/cache/scratch/carmic-live-result.json`; screenshots `carmic-live-{desktop,mobile}.png` in scratch.

Parent rechecked all 116 pinned archive hashes with zero mismatches, repeated boundary/CLI/native-handler and build/render tests, and ran nonroot credential-stripped `npm audit --omit=dev` with zero reported advisories. This is limited screening, not a guarantee of safety. Independent review remains a gate before Tools activation.

## Provenance and licensing
`quarantine/` untouched pinned upstream archive; `SHA256.json` complete manifest; `SOURCE.md`, `scan-evidence.json`, `scan-hits.json` intake evidence. `PROPRIETARY-NOTICE.txt` carries owner-approved Shakir Russell proprietary notice outside archive. Font OFL and installed dependency licenses preserved in `THIRD_PARTY_NOTICES/`, also shipped with static editor. Rebuild stage `build/` is the adapted fork; Vite’s original unsafe middleware config is never copied or run. No automatic promotion or public redistribution authorization is implied.

## Clips: one long video in, draft shorts out (2026-11-21)

Carmic's second tab. It is Assimilis's own code and no other clipping product is copied. The server side is
`webui/api/world_clips.py` with `webui/api/world_clips_worker.py`; the screen is in `webui/static/assimilis-notes.js`
(`buildCarmicHtml`, `clipsDraw`). It opens from the navbar's **Carmic** tab and from the Carmic object on the canvas.

What it does with one long video:

1. transcribes it with a time for every word (faster-whisper, in its own process);
2. finds the strongest moments and scores them (hook 35%, ending 20%, pace 15%, substance 15%, length 15%; when a
   model answers, 60% those rules and 40% the model's 0 to 10). With **Look for** filled in ("the bank fee story"), the
   share of those words said in a moment is a sixth part, focus, worth a quarter of the rule score;
3. cuts each moment out;
4. reframes it to 1080×1920, following the speaker's face (MediaPipe; a calm camera with a dead zone and eased moves).
   Other shapes: 4:5 (1080×1350), 1:1 (1080×1080) and 16:9 (1920×1080);
5. burns in captions timed to each word (drawn with Pillow, so no ffmpeg caption filter is needed);
6. exports an MP4, a poster, an `.srt`, and a draft title and description for each clip.

Everything stays a draft on the server. Nothing in this code posts, publishes or sends a clip anywhere.

A finished clip can also go two places inside Assimilis, both on the owner's own server:

* **Save to Vault** copies the MP4 into the notes Vault and writes a note at `Clips/<title>.md` (the embed, the
  description, the source and times, the score, what is said, "draft. Not posted anywhere."), so the owner and the
  agents can find it. The Vault's own 45 MB limit for one file applies.
* **Put on canvas** adds a video object that plays the clip. The Carmic object on the canvas adds it directly. The
  navbar's Carmic tab is its own World and never writes the main canvas, so it leaves the clip in a small inbox
  (`localStorage`, `assimilis_canvas_inbox_v1`) that the Canvas tab empties; only a clip's own address is accepted.

It does not go through the editor's workspace session or `scene.yaml`: clips live in the server's own state folder
(`<state>/assimilis-carmic-clips/`), behind the signed-in owner's routes (`/api/world/carmic/clips`, `.../chunk`,
`.../file/<video>/<clip>.mp4|jpg|srt`). Ids are checked against fixed patterns before any path is built, uploads come
in ordered pieces with size limits (`ASSIMILIS_CLIPS_MAX_MB`, default 4096; `ASSIMILIS_CLIPS_TOTAL_MB`, default
30720), and only files that belong to a clip record are served.

Each step says plainly when its tool is missing, and the rest still runs:

| Missing on the machine | What happens |
|---|---|
| ffmpeg | The video is kept; nothing is cut. |
| faster-whisper, or its model on disk | The server's own speech to text is used when it has one (word times spread evenly inside 15-second pieces, marked approximate). With neither, clips can be cut by hand, without captions. |
| MediaPipe or its face model file | The 9:16 crop stays in the centre. |
| Pillow | Captions come as an `.srt` beside the clip, not burned in. |
| A model that answers | Titles and descriptions are the clip's own first words, and the card says so. |

Settings (environment): `ASSIMILIS_CLIPS_PYTHON` (the Python that has faster-whisper and mediapipe; default the
server's own), `ASSIMILIS_CLIPS_WHISPER_MODEL` (default `small.en`), `ASSIMILIS_CLIPS_LANGUAGE`,
`ASSIMILIS_CLIPS_ALLOW_MODEL_DOWNLOAD=1` (without it no model is ever fetched), `ASSIMILIS_CLIPS_FACE_MODEL` (a
MediaPipe face `.task` file), `ASSIMILIS_CLIPS_FONT`, `ASSIMILIS_CLIPS_MODEL_WAIT` (seconds to wait for the model,
default 120).

Reused from Darnell's video pipeline (`darnelldallas/agent-os`, `pipeline/`): the faster-whisper word-timestamp call
(`scripts/broll_marker.py`), the biggest-face-is-the-speaker rule and the MediaPipe Tasks set-up
(`scripts/thumbnail_frame_picker.py`, `scripts/detect_reactions.py`), and the shorts-editor agent's brief (30 to 60
seconds, vertical, captioned, a hook in the first second, drafts until approved).

Tests: `cd webui && ./scripts/test.sh tests/test_world_clips.py -q` and, against a running server with a real talking
video, `BASE=... VIDEO=... node tests/browser_carmic_clips_e2e.mjs`.

## Limits and output (plan section 6.1, first slice, 2026-11-21)

**One place.** Every limit, stage size and export size is in one JSON block in `adapter.mjs` (`LIMITS`, between the
`CARMIC-LIMITS` markers). `validate(scene, limits)` takes them as an argument. `carmic.py`, `tool_backend.py` and
`render_job.cjs` read the same block, so the Python side cannot drift. To change a limit, edit the number there and
rebuild the editor (`plans/pending/claude-do-this-updated-plan.md`, "Carmic's editor: how to build it").

| What | Before | Now |
|---|---|---|
| Scene length | 10 s | 600 s (10 minutes) |
| Frame rate | 1–30 fps | 1–60 fps; the header offers 24, 30 and 60 |
| Layers | 100 | 1,000 |
| Keys per object | 500 | 5,000 |
| Scene | 1 MB (in practice 0.4 MB: the native text route stops at 400,000 bytes) | 4 MB as compact JSON, 12 MiB of `scene.yaml`; read through `api/file/raw` |
| Shapes | 9:16, 16:9, proof | 9:16, 1:1 (`square`), 16:9, proof |
| Export size | 720×1280, 1280×720, 640×360 | 720p, 1080p, 1440p, 4K for each shape; the proof stays 640×360 |
| One export | 25 MiB, in memory, one upload | 4 GiB (`exportBytes`, and the server's `ASSIMILIS_CARMIC_EXPORT_MAX_MB`, default 4096) |

**Sizes.** A format is a stage size in stage pixels, which layers are placed in: `vertical` 720×1280, `square`
720×720, `horizontal` 1280×720, `proof` 640×360. `scene.quality` scales it for export: `720p` ×1, `1080p` ×1.5
(1080×1920, 1080×1080, 1920×1080), `1440p` ×2, `4k` ×3 (2160×3840, 2160×2160, 3840×2160). A larger export is the same
picture drawn with more pixels (the renderer, text and effect passes all work at that scale), so a scene keeps its
layout at every size. A scene saved before this has no `quality` and exports at its stage size, as it did; new scenes
start at `1080p`. The bitrate is 4.8 bits a pixel a second up to 30 fps and half as much again above it (10 Mbit/s
for 1080p30, 15 for 1080p60, 18 for 1440p30, 40 for 4K30, 60 for 4K60), H.264 High, level 5.2 for 4K at 60 fps. It is
a target: a hardware encoder keeps to it, Chromium's software encoder can go well over on noisy pictures. The proof
keeps its 12 Mbit/s.

**A long export.** An export estimated over 16 MiB is written to the browser's private file store (OPFS) as it is
encoded, so it is never all in memory, then sent to the server in ordered 8 MiB pieces
(`webui/api/world_carmic_export.py`, the pattern Clips uses) and removed from the browser. Each piece carries its
SHA-256 and the server refuses one that differs; the server reads each piece back from disk, then reads the finished
file back from the workspace piece by piece before it answers, and the editor compares the hash of those hashes with
its own. A short export keeps the single upload with its byte-for-byte readback, so the sandboxed render job and its
fixtures are unchanged. Without OPFS the editor holds up to 256 MiB in memory and says so beyond that. On a server
not yet restarted for the new route, a long export says so; short ones still work.

**What the browser export does not do.** An export of more than `exportWork` megapixel-frames (40,000: ten minutes of
1080p at 30 fps is 37,325; ten minutes of 1080p at 60 fps or of 4K is over) does not start: the Export button and a
notice over the stage say it needs the server render queue, which is not built yet, and to pick a smaller size, a
lower frame rate or a shorter scene. `tool_backend.py`'s sandboxed render says the same for anything past what it
was proven at (`LIMITS.sandbox`: 10 s, 30 fps, 720p). Still to do in section 6.1: the render queue (progress, cancel,
retry), H.265, WebM, GIF, PNG sequences, transparent output, and streaming a scene's timeline and assets rather than
loading them whole (a save still sends the whole scene, and the sound mix of a ten-minute scene is rendered in
memory).

**Tests.** `node --test components/carmic/tests/limits.cjs` (limits, sizes, the piece upload against a stand-in);
`cd webui && ./scripts/test.sh tests/test_world_carmic_export.py tests/test_carmic_limits.py -q` (the server route,
and that Python reads the same block; it also runs Carmic's node tests from the repo). In a real browser, against a
running server: `BASE=... node tests/browser_carmic_editor_e2e.mjs` (through the navbar's Carmic tab: makes a scene,
exports 1080p vertical, 16:9 and square, 1440p and 4K, decodes each for size, frame rate, length and distinct
frames, saves and reloads a ten-minute 1,000-layer scene, and sends a long export in pieces; `LONG=1` adds a whole
ten-minute export). Run on Darnell's Mac on 2026-11-22: all checks pass in headless Google Chrome (`CHANNEL=chrome`) and
in Playwright's own headless Chromium, which renders in software and is several times slower; `LONG=1` in Chrome
exported ten minutes at 720×1280 and 30 fps in 111 seconds (230.7 MB, 18,000 frames, every one decoded).
Not run: 1440p or 4K for longer than a second, ten minutes at 1080p, Edge, a browser without OPFS, the VPS. The tests touched in `components/carmic/tests/` find the component beside them, so they run from
the repo and from `/opt/assimilis` alike; `render.cjs`, `lease_browser.cjs`, `native_handlers.py`, `build-render.sh`
and `verify_render.py` still read `/opt/assimilis/...` and only run on the server.

## The editor lease on a first load, and the save deadline (2026-11-22)

**The lease.** The World gives the editor's lease to one Carmic object at a time (`carmicInit`, `carmicClaimEditor`
and `carmicFence` in `webui/static/assimilis-notes.js`). A solo tab's first load in a new browser makes a Carmic
object, then takes the server's copy of the canvas and drops its own. `carmicInit` waits for a workspace session
before it takes the lease, and it now looks again after that wait: an object that is gone takes no lease, and one
it held is released (`carmicForget`). Two callers that ask for a conversation's session while it is being made now
share that one session (`ensureAiBrainSession`); before, each made its own and the lease's session could change
under the editor.

**The save deadline** (`build/src/lifecycle.mjs`). A save has 15 seconds, plus a second for every 100,000 characters
of the scene.
* The deadline is counted in one-second slices, so time the page itself could not run (a slow renderer drawing a
  layer) costs one slice, not the whole deadline.
* A save past its deadline is still on its way, and a second write could land before it. So saving is paused: every
  save, edit and operation is refused with "Save deadline exceeded: saving is paused until that save lands. If it
  does not, reopen the editor.", and that stays on the status line.
* When that save settles, saving opens again. If it landed it is accepted and the line says "Saved"; if it failed,
  its own error is shown and a retry works. What was changed or queued in the meantime is saved without being asked
  again.
* "Saved" is shown from one place only, the lifecycle's `onSaved`, which is never called while saving is paused.
  `CarmicEditor.state()` has `paused` beside `dirty` and `error`.

**Tests.** `node --test components/carmic/tests/lifecycle.cjs` (a late save that lands, one that fails, one that
never lands, one queued behind it, and a page that was blocked for 18 seconds).
`cd webui && ./scripts/test.sh tests/test_world_carmic_lease.py -q` runs the World's own lease functions in Node with
the server's calls held (a dropped object does not take the lease, two askers share one session).
`tests/browser_carmic_editor_e2e.mjs` holds the scene's save call past the deadline in a real browser, and opens a
second, new browser with the calls held in the order that used to leave the editor refused. It and
`tests/browser_carmic_clips_e2e.mjs` no longer load the page a second time, and count every page error.
