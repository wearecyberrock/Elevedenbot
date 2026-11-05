# Chappa authorized investigations integration

## Shipped scope

The God’s Red Eye frontend now uses the main Assimilis dashboard design system
with visible Tools / Terminal / Assimilis panes, a real PTY, and a center view
picker. Case/worker APIs are retained. See
[`webui/docs/chappa-workspace.md`](../../../webui/docs/chappa-workspace.md) for
the replacement frontend, per-case session ownership and verification boundaries.

This adds the owner-only Nose workflow to the existing Chappa UI: saved authorization cases, exact target scope, manual single/batch starts, JPEG/PNG uploads, source progress/results, cancellation, revocation, persistent history and JSON report export. Creating or opening a case does not start a lookup. A declaration/reference is retained, not independently certified as legal permission. Malgent is unchanged and excluded from this release.

The geographic case viewer is a **clean CesiumJS adapter**, not the complete legacy God's Eye application. It uses the verified official Cesium 1.138.0 distribution and public-domain Natural Earth country boundaries. Evidence-backed photo EXIF coordinates render on a real interactive 3D globe, with source and metadata limitations. No coordinates are generated for unlocated entities. No restricted legacy data, third-party models, satellite imagery, provider feeds, CCTV or aircraft/ship tracking are included. Data/provider terms must be reviewed before adding any of those layers.

## Reused source and modifications

`SOURCE.json` pins the owner source files by their original SHA-256 and identifies the checkout revision. The enclosing owner license is preserved in `LEGACY_LICENSE.md`; this does not relicense external dependencies. The legacy repository and its private data remain untouched.

Reused: Nose's durable job lifecycle, result normalization, classification, evidence/source model and scanner; Red Eye's EXIF parser, evidence fusion, geographic helpers and attribution. Changed adapter points:

- Nose service requires an external saved-case validator; its unrestricted terminal/desktop runner is not imported. The fixed executor runs only the scanner with a credential-stripped environment, bounded output/deadline and cancellation. Failed queue/snapshot persistence removes the executable queue entry.
- The original scanner's unconditional `unsupported` flag for phone results is removed; a wrapper replaces its guessed phone city/carrier coordinates with syntax/reference-only results. Its free non-commercial IP-geolocation endpoint is excluded. IP PTR remains supported; geolocation/reputation providers remain explicitly unavailable.
- Python address-resolution/connect guards reject private, local, reserved and multicast connections, including redirect/rebinding attempts that resolve to those numeric addresses. Active port probes are disabled in both adapter and launcher. This is a mitigation, not proof that the runtime is harmless.
- Photos are case-scoped, signature checked, limited to 2 MB, stored under opaque IDs and never accepted as server file paths. Existing Red Eye bounds-checked JPEG EXIF parsing supplies location claims. Metadata can be forged or stripped; coordinates are not proof of the photographer's position or current device location.
- Red Eye's optional region/data-center enrichment is not silently sourced from the old application. Missing datasets are labelled unavailable; observations remain available. The geographic viewer's country outlines are separate public-domain data, not invented case evidence.

## Boundaries and limits

The service listens only on `/run/assimilis-chappa/http.sock` under a dedicated nonroot identity. Root owner WebUI bridges fixed actions; socket/state permissions and inaccessible paths exclude ordinary client workers. No browser-supplied actor, socket path, arbitrary URL endpoint or command is used for routing. Existing owner authentication and CSRF checks remain intact. Full-control Sekki mode does not elevate this worker or enable active probes.

Limits: one running scan, 20 queued / per batch, 20 photos per case, 100 scans per case, 200 stored scans, 500 case declarations, 2 MB per photo, bounded scanner output and worker CPU/RAM/time/process quotas. Storage limits refuse new work; there is no automatic history deletion. Exports are bounded; excessively large responses fail explicitly rather than silently truncating. Atomic file replacement is used; power-loss/fsync durability and multi-host storage are not claimed.

Legacy investigations are not reassigned to the owner or auto-run: their original authorization/actor context must be reconciled before any separate history import. No legacy data is erased by this deployment.

## Built-in module selection and route repair

The investigation form offers the installed Nose modules (or auto-detection) with each module's actual description. This selects the built-in scanner module, not arbitrary external programs from a pentest catalogue. Single and pasted/CSV batch requests preserve that explicit module. Photo analysis remains behind case-authorized uploads. Unsupported modules and malformed targets are rejected by the worker; selecting a module never starts a lookup. Batch sizes and the existing saved-case authorization remain enforced.

The WebUI POST router must admit `investigate` and `investigateMany` as well as the older fixed actions. Worker-only browser fixtures bypass this router, so `webui/tests/test_chappa_route_dispatch.py` executes the actual route branch with a stubbed transport to catch omissions. It does not establish authenticated live admission or external-provider success. The browser module-picker test asserts the exact single/batch payload, no execution on selection and exclusion of unavailable/file modules.

The sensor-style geographic view retains visible Cesium/Natural Earth attribution, bounds/source validation shared by pins and legend, native keyboard camera controls and empty/error recovery. It remains an offline basemap, not the full God's Eye View feed application. The referenced `gods-eye-view-free` source is MIT, but its third-party datasets/assets and provider terms are separate; no carved-out non-commercial data is added here. No licence for the referenced `hackingtool-plugin` was established, and its arbitrary-shell/sudo runner is not installed or exposed.

## Real external-tool adapters

The tool browser reads `tools` metadata from the worker. Nose remains the default; Sherlock 0.16.2 and Subfinder 2.17.0 are independent pinned upstream adapters, not renamed Nose target types. `toolId` and the pinned tool version survive single/batch dispatch, saved jobs and export. A missing or changed runtime is unavailable, not simulated. The normal case authorization and scope checks apply before dispatch.

See `TOOLS_REVIEW.md` for catalogue triage, upstream pins, licences, static-screening limits and actual sandbox holdouts. `install_osint_tools.py` reproducibly stages the separately installed runtime without executing upstream installers. `lib/toolchain.json` binds the reviewed artifact hashes; promotion is separate. The API exposes no shell, sudo, custom command, data file, source list or proxy setting. Existing jobs without a tool ID remain Nose records.

The real-engine holdout programs must run explicitly in a nonroot systemd `PrivateNetwork=yes` unit with restricted paths/resources and a disposable runtime directory. Do not include `external_http_holdout.cjs` in a broad test glob: its `CHAPPA_OFFLINE_HOLDOUT=1` guard is a fixture opt-in, not an OS network sandbox. Production runs retain the worker service's nonroot identity, private socket, filesystem and network/resource restrictions.

## Time display

Chappa forces 12-hour display (`8:00pm`, `6:30am`) and accepts those forms in the schedule editor. Stored UTC values remain canonical for systemd. Display changes do not alter the owner's actual audit schedule. Native account chat and drafts are preserved.

## Verification and recovery

Run explicit suites under a credential-free nonroot identity with external networking disabled:

- `node --test tests/app.test.cjs` in this component.
- `python3 tests/test_safety.py` in this component.
- `node --test tests/test_assimilis_chappa.cjs tests/test_chappa_osint.cjs` in `webui`.
- The Chappa/Sekki API/map and backend tests with their established virtual environments.

Browser integration uses the real fixed Python scanner, real photo upload and EXIF parsing, actual JSON export payload and actual local Cesium rendering on phone width. Synthetic phone/photo fixtures are labelled test data, never production findings. Provider-backed AI, optional external intelligence providers and paid client/desktop security offerings are not established by these tests. Independent reviewer access remains unavailable at the exhausted provider budget; no independent approval is claimed.

Deploy the immutable worker release behind the existing owner gate; preserve an old `current` pointer and scoped WebUI backups. Stop the new worker before rollback, restore only the affected WebUI files and prior release pointer, and preserve `/var/lib/assimilis-chappa` and `/var/lib/assimilis-sekki`. A Git main-branch merge is verified separately from the running deployment. Never reset the dirty serving checkout to publish this work.
