# Carmic isolated render jobs

## Interface

Run **only inside the parent-created nonroot OS sandbox**:

```sh
node /opt/assimilis/components/carmic/render_job.cjs /ABS/JOB/DIR
```

The runner refuses UID 0 before importing the adapter, YAML, Puppeteer, or executing compiled editor code. It does not create the sandbox, use live authentication, borrow cookies, read private upstream projects, publish, install dependencies, or contact a live Assimilis API.

Input `config.json` has exactly these fields (unknown fields are rejected):

```json
{"project":"selected-project","scene_file":"scene.json","asset_root":"staged","operation":"render"}
```

- `project`: one safe path segment, at most 64 characters.
- `scene_file`: job-relative JSON or YAML file, at most 1,000,000 bytes.
- `asset_root`: job-relative directory containing **only copied, selected project assets**. Its contents are mapped relative to the project: scene `src: assets/image.png` reads `JOB/staged/assets/image.png`. An empty directory works for scenes with no external assets.
- `operation`: `proof` creates a real PNG contact sheet; `render` creates the contact sheet **and** a real WebCodecs MP4.
- Every `src` is checked against staged files before Chrome starts. The reviewed sibling `adapter.mjs` supplies `safe`, `projectName`, and `validate`; YAML uses the already installed `build/node_modules/yaml`, with alias limits. Scene data is never passed to `eval` or used as browser evaluation source.

All input paths must be safe relative paths (no traversal, URL encoding, backslashes, empty segments, symlinks, special files or hardlinked files). Assets are bounded to 25 MiB/file, 100 MiB total, 1,024 directory entries, depth 16. Config is limited to 4 KiB. The asset filenames `scene.yaml`, `proof.png`, `export.mp4` at the asset root are reserved.

Use a fresh, exclusively owned job directory. `output`, `result.json`, `.browser`, and `.tmp` must not already exist, including dangling symlinks. Chrome creates its profile and temporary files under this job. **Keep the absolute job path short (prefer 50 bytes or less)**: Chrome's temporary Unix-domain socket has the platform pathname length limit. A parent sandbox can mount a longer staging directory at a short job path if needed.

## Output and failures

The sole native broker write destinations are:

- `output/scene.yaml`: actual editor save (validated and read back by the bridge).
- `output/proof.png`: actual Pixi/WebGL contact sheet.
- `output/export.mp4`: actual WebCodecs export, for `render` only.

`result.json` is written at the job root, and the same result is printed as one JSON line to stdout:

```json
{
  "ok": true,
  "operation": "render",
  "project": "selected-project",
  "renderer": "Chromium/PixiJS/WebGL/WebCodecs",
  "broker": "isolated staged job; no live authentication",
  "files": [
    {"path":"output/proof.png","bytes":123,"sha256":"actual-file-sha256"}
  ],
  "errors": []
}
```

The example is a schema illustration, not a render result. Actual files are enumerated with their byte lengths and SHA-256 hashes. `ok:true` requires the expected output files, PNG/MP4 magic checks, and no captured browser/broker errors. Exit status is 0 on success, 1 on failure. Partial outputs on failure are **not approved**. A valid, writable job gets `result.json` even on preflight/renderer failure. Root refusal, unsafe/missing job directories, existing reserved paths, or OS sandbox hard-kill can fail before that file exists; stdout/nonzero exit must also be checked.

The parent backend must independently hash the disk files, decode/check PNG and MP4 (including ffprobe metadata and actual decode), and merge only verified outputs into the selected project. The runner does not claim its signature check is a full media decode.

## Isolation contract

The parent must provide a cleared environment and a nonroot systemd sandbox with private network, strict read-only filesystem, no live credentials, only the job writable, and resource/time limits. Tested settings:

```text
User=nobody Group=nogroup PrivateNetwork=yes ProtectSystem=strict
ProtectHome=yes PrivateTmp=yes NoNewPrivileges=yes
ReadWritePaths=ABS_JOB_DIR RuntimeMaxSec=90 MemoryMax=2G
CPUQuota=150% TasksMax=256
```

Do not expose upstream workspace directories in the job. The runner snapshots staged bytes and only compiled `index.html`, `assets/`, `fonts/`, and the real launcher JS/CSS. It serves no source, notices directory, arbitrary filesystem paths, or original upstream project tree. A loopback-only ephemeral HTTP broker has a random synthetic sid and a separate random per-job request capability; neither is a live credential. Native reads are confined to the synthetic project/index and an empty job-only Library index. Writes are exact allowlisted output paths. Invalid broker requests revoke its lease; external browser requests are aborted and fail the result. The launcher still supplies its real generation/abort lease via `claimEditor`.

The CSP allows `unsafe-eval` because the actual installed Pixi renderer generates its own shader/program functions; removing it was tested and prevents WebGL initialization. This is not an interface for agent-supplied scripts. The trusted compiled editor remains within the OS sandbox; do not treat it as a multi-tenant JS isolation boundary.

The runner has an 80-second job watchdog, bounded browser startup/navigation/protocol waits, bounded HTTP bodies, and cleanup that revokes the broker and closes Chrome. The parent's 90-second hard timeout remains the final process-group/resource boundary. Chromium uses `--no-sandbox` **inside that OS sandbox**.

Runtime dependencies are the existing Node 24, `/usr/bin/google-chrome`, installed Puppeteer at `/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer`, the reviewed adapter/YAML, and existing `/opt/assimilis/webui/static/carmic` build. Nothing is rebuilt by this runner.

## Tests

Safe validation tests (no third-party source/browser execution, including when invoked as root):

```sh
node --check /opt/assimilis/components/carmic/render_job.cjs
node --test /opt/assimilis/components/carmic/tests/test_render_job.cjs
```

Explicit real integration tests require root **only to launch the transient systemd sandbox**; the actual renderer runs as nobody with cleared environment. They create/remove one short temporary job under `tests/`, check actual saved output hashes, and do not touch services/static/live workspaces:

```sh
CARMIC_RENDER_INTEGRATION=1 node --test /opt/assimilis/components/carmic/tests/test_render_job.cjs
CARMIC_RENDER_INTEGRATION=1 CARMIC_RENDER_OPERATION=render node --test /opt/assimilis/components/carmic/tests/test_render_job.cjs
```

Final build changes by the parent should be followed by both integration commands again. The integration test's MP4 signature check does not replace the parent's ffprobe/full-decode acceptance gate.
