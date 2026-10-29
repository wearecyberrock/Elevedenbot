# Production publisher and owner Design Library

The owner Hermes WebUI has a **Design Library** navigation entry below Chat. It opens a bounded, searchable gallery with image thumbnails, full-size previews and explicit Download controls. Opening/closing it preserves the chat draft.

## Publish finished files

From the intended workspace:

```sh
production publish --workspace /path/to/workspace /path/to/workspace/finished.png
production publish --workspace /path/to/workspace --title "Download all assets" /path/to/workspace/assets.zip
```

The implementation is `scripts/production.py` (Python standard library). A local `production` command may link to this script; otherwise invoke it with Python. This is a CLI publishing tool, not an additional model tool injected into an active turn.

Only explicitly selected regular files inside the chosen workspace are published. Inputs cannot escape through `..` or symlinks. Executable formats, HTML/SVG and secret configuration formats are not accepted. Supported files include PNG/JPEG/WebP/GIF, ZIP, PDF, common Office documents, text/CSV, MP4, MP3 and WAV. Only the raster image formats are previewed inline. Each input is capped at 100 MiB and an index at 500 files.

Files are copied under `.assimilis-library/assets/` and indexed in `.assimilis-library/index.json`. The publisher uses an exclusive lock, content hashes and atomic replacement. The index and assets are private (0600), with private Library directories (0700). Re-publishing identical bytes updates one entry rather than duplicating it. No automatic filesystem scan or external upload occurs. This workspace-local index does not provide a separate tenant security model.

## Serving and scope

The frontend uses the existing native endpoints:

- `api/file?session_id=<selected session>&path=.assimilis-library/index.json`
- `api/file/raw?session_id=<selected session>&path=<indexed relative path>`
- `download=1` for downloads. The browser saves the downloaded bytes with the original display filename, not the content-addressed storage filename.

URLs resolve relative to the active WebUI base URL, preserving deployments such as `/assimilis/`. `S.session.session_id` is authoritative, not `S.session.id`. A selected session is required; the native backend owns workspace resolution, authentication and safe file opening. The canonical creator gate protecting the owner workspace is unchanged. Do not copy private outputs to public `static/` assets. This implementation is for the owner WebUI, not the separate multi-tenant account application.

`static/index.html` loads `assimilis-library.js` and `.css`; these static additions do not require an agent or account service restart. An already open browser page needs one reload to discover the navigation entry. New publications can then be shown using Library's Refresh button.

## Reusable Brand Contexts

Select approved image checkboxes, choose **Save Brand Context**, and enter a business name, category, design rules, optional avoidances and a description of what to reuse from each selected image. Up to 24 focused raster references may be selected. Only saved data changes; this does not execute a new skill, train a model or invoke image generation.

The saved-context dropdown separates business/category contexts. Selecting a saved context restores its references; **Edit references** reopens descriptions. Keep the selection, add newly approved pictures and save another version. Changing business or category creates a distinct context rather than overwriting another identity. New-context selection clears the previous brand's image selection.

Each save creates a unique `.assimilis-library/brand-context-<UUID>.json` via native `api/file/create`, then reads that exact file back before reporting success. No shared index is overwritten. Old versions remain intact; the newest version for each context identity is shown. A stale editor detects a newer version before saving, but this is not a transactional merge system: concurrent revisions remain on disk and may require operator reconciliation. The frontend reads at most 200 version files before requiring archival.

Context JSON is plain design data: business/category, rules/avoidances, reference paths, hashes when available, descriptions, explicit approval flags and parent/version metadata. It stays inside the private Library directory (0700) and uses existing owner-authenticated, session-scoped native file access. Native-created JSON uses the native file-create mode, which may be 0644; do not claim each context file itself is 0600 or that this alone implements tenant containment. The owner WebUI's creator gate is unchanged.

**Use in chat** inserts a reference to the selected context file into the main draft, preserving the user's text and replacing an earlier UI-generated context block. It does not send a message, run inference, or spend a generation call. The generation workflow must load the JSON and inspect the real reference images; descriptions alone are not proof of visually conditioned generation. The generic `brand-design-context` skill documents reference-image use and business separation. Client-specific style data must not be copied into global skills. New designs do not become approved references automatically.

Source: `static/assimilis-design-context.js`, loaded before `assimilis-library.js`. Static delivery needs a browser refresh, not an agent/account-service restart.

## Verification

```sh
python3 tests/test_production_publish.py
node --test --test-concurrency=1 tests/test_assimilis_library.cjs tests/test_assimilis_account.cjs tests/test_assimilis_shell.cjs
```

The publisher tests use disposable workspaces. Browser fixtures verify session parameters, relative deployment prefixes, unsafe-path filtering, real saved download bytes, desktop/mobile preview geometry and draft preservation. Production acceptance should additionally read the exact published index/files through native authenticated HTTP, compare their checksums, exercise a real browser download and verify anonymous public requests remain denied. Fixture success alone is not evidence of public delivery.

## Rollback

Remove the two Library asset tags from `static/index.html` to hide the entry, leaving native chat/navigation intact. Keep the private workspace files/index until the owner authorizes deleting them; hiding the feature is not permission to delete generated output. Remove the local `production` launcher separately if retiring the workflow. No account DB migration or inference runtime change is needed.
