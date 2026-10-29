# Owner System Map

Read-only, dependency-free system documentation tool for the existing owner WebUI.
It is not a new authorization boundary or a replacement for native file-API access
controls. Do not expose it to client surfaces without a separate tenancy review.

## Integrate

Load `static/assimilis-system-map.css` and `static/assimilis-system-map.js` in the
owner page. Add a button with `data-open-system-map` in the parent's tool menu,
or call `window.AssimilisSystemMap.open()` directly. `.close()` is also available.
The component does not register tools, inject menu entries, change the composer,
restart services, or create endpoints.

Native reads are same-origin, authenticated `api/file?session_id=...&path=...`:

- `.assimilis-system-map/graph.json`
- `.assimilis-system-map/notes/system/<name>.md`, `notes/Assimilis.md`, `notes/PLAN.md`
- optional `.assimilis-system-map/health.json`

The API response must contain the UTF-8 text in `content`, matching existing
WebUI workspace file reads. Missing graph shows the seed command. Missing health
is normal. Session changes clear rendered content and abort pending requests;
responses are also checked against the captured session before rendering.
This is UI lifecycle protection, **not client isolation beyond the native APIs**.

## Seed the selected session workspace

Run only with the actual directory that the native session file API serves:

```sh
python3 /opt/assimilis/components/system-map/system_map.py seed --workspace /path/to/session/workspace
```

The workspace must already exist. The CLI creates a private
`.assimilis-system-map/` with 36 markdown notes (34 system notes, home, plan),
`graph.json`, 141 resolved typed edges, and two unresolved references (`Computer
Science` and `System Status`). Unresolved references are recorded, never fetched.
No school notes, dashboard notes, `.obsidian/`, executable plugins, or downloaded
repository code are imported or executed. School/plugin references already present
in home/plan prose remain documentation text, not instructions or imported data.

Source: [Elevedenbot, pinned commit
1eccc16953cd236d5c41ca9d1af83e4304f1b795](https://github.com/wearecyberrock/Elevedenbot/tree/1eccc16953cd236d5c41ca9d1af83e4304f1b795/assimilis-memory).
`seed.json` bundles only this commit's `system/*.md`, `Assimilis.md`, and `PLAN.md`.
The CLI checks the bundle's fixed SHA-256 before seeding, records provenance and
individual note hashes, validates destination paths and resolves links only to
included note IDs. No Git checkout, network access or third-party packages needed.

**Non-destructive policy:** any non-empty existing map directory is refused before
writes; no notes or graph are overwritten or silently merged. The seed is not a
live synchronizer. Owner edits remain intact, but the indexed search/relationships
in `graph.json` do not automatically rebuild from edited notes. Archive a map
manually and seed a fresh one if needed. No auto-delete or force option exists.

## Explicit read-only health snapshot

```sh
python3 /opt/assimilis/components/system-map/system_map.py probe --workspace /path/to/session/workspace
```

This makes only bounded `systemctl show --no-pager
--property=LoadState,ActiveState,SubState <unit>` subprocess calls, without a shell,
for this fixed allowlist:

- `nginx.service` → nginx
- `assimilis-accounts.service` → Account Service
- `assimilis-webui.service` → Assimilis WebUI service
- `assimilis-webui-gate.service` → Owner Gate
- `eleveden.service` → ElevEden Legacy

No start/stop/restart, HTTP probes, environment mutation, database reads, sockets,
network access, timers, or agents are involved. No service permissions required
beyond the host's normal read access. Only the map's generated `health.json` is
written, atomically; an existing unmarked or symlink snapshot is refused. Notes
and graph remain unchanged. Root symlinks are refused as well. This is not a
sandbox against a concurrent malicious local writer in the same workspace.

`failed` loaded units are `failing`; `inactive`/`deactivating` loaded units are
`degraded`. All other states are `unknown`. **Active is not application health**,
so even an active service is never painted healthy. Unmapped components, unavailable
systemd, missing units, errors, and snapshots older than five minutes are unknown.
Snapshot timestamps and unit states appear in detail. Refresh files only re-reads
the snapshot; it never invokes the probe. No job activity or animated edges are
fabricated. The reviewed seed's status claims describe source documentation, not
verified production runtime state.

## Tests

```sh
python3 /opt/assimilis/components/system-map/test_system_map.py
node /opt/assimilis/webui/tests/test_assimilis_system_map.cjs
```

Python uses only stdlib and isolated scratch workspaces, including real read-only
systemd probes, idempotency refusal, preserved private files, symlink/path checks,
pinned note digests, and resolved link validation. Browser tests serve request
fixtures for native API shapes and exercise the real JS/CSS in headless Chrome:
SVG nodes/edges, search, levels, literal untrusted notes, invalid paths, unchanged
draft, missing seed/session, stale session, snapshot health/expiry, auth errors,
keyboard close/focus, and a 390×740 mobile viewport. These fixtures do **not**
verify the production owner gate or prove native API tenancy enforcement.

Browser test dependencies already on this host: `/usr/bin/google-chrome`,
Puppeteer at `/opt/Elevedenbot/ElevEden Platform/gemini-whatsapp-bot-clean/node_modules/puppeteer`.
Override `PUPPETEER_PATH` if needed. Screenshot defaults to
`/root/.hermes/cache/scratch/assimilis-system-map-mobile.png`
(`SYSTEM_MAP_SCREENSHOT` overrides). No service restart is needed for static assets;
normal cache busting may be needed in the parent page.
