# Carmic private integration

## Parent integration contract
Load `static/assimilis-carmic.css` and `static/assimilis-carmic.js` in the native main page. Register Tools action **Carmic** as `window.AssimilisCarmic.open(button, {project:'carmic-integration-proof'})` (or `window.AssimilisCarmic.open()` for a new default project). Main index/Tools menu deliberately not edited here. `sessionId()` captures native `S.session.session_id`; modal closes after session switch, native IO checks the fence before/after every request, and no composer field is read/written. Static editor URL is `static/carmic/index.html?session_id=<selected native session>&p=<project>` relative to native document base (preserves `/assimilis/`). No Vite service, backend plugin, restart, inference tool change or unauthenticated file server.

## Private IO and outputs
Workspace projects live only in `carmic-projects/<project>/scene.yaml` and `assets/`; index `carmic-projects/index.json`. Browser parses YAML with alias limit. Native API adapter uses GET `api/file?session_id=...&path=...`, POST `api/file/create` or `api/file/save` with `{session_id,path,content}`, and POST `api/workspace/upload` multipart fields `session_id`, `path` (directory), `file`. Single upload response is the file record, not a `files` array; deduplicated `filename` is honored. Raw assets and binary readback use `api/file/raw`. Every save compares native readback text; every upload compares SHA256 readback bytes. All source paths are relative and constrained, remote URL inputs blocked. No upstream private projects/sounds bundled into public static files.

Modal image picker lists only published PNG/JPEG/WebP entries from this session’s Library index, rechecks selected id/path/checksum metadata against fresh index, and imports its private raw bytes as a new project layer with a frame-realm Blob. It does not accept arbitrary external/workspace paths. Brand-context batch import is not implemented; select its approved published image instead. Browser normal file import remains an explicit local user action.

Limits: 10 seconds, 1–30fps, 100 layers, 500 keys per object, 1 MB serialized scene, 25 MiB upload; numeric/prototype/path validation and 12-frame proof limit. Formats `proof` 640×360, horizontal 1280×720, vertical 720×1280. Export requires browser H.264 WebCodecs; proof here is video-only (AAC unavailable in test Chromium). Mobile is preview-focused: side inspectors hidden so stage remains visible; full editing best on desktop. Upstream AI “Ask AI” affordances are not a connected image-generation integration.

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
