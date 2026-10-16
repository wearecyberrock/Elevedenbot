# God's Red Eye: fusing Super OSINT / Nose with God's Eye View

Status: plan + engine built (2026-10-15). Engine: `modules/redeye/`. Replaces the earlier short plan.

## 1. What we actually have

| Piece | What it really does | Where | Owner right now |
|---|---|---|---|
| **Super OSINT** (`super_osint.py`) | Collectors: username (22 sites), email (Gravatar), domain (A record, certificate names, headers, ports), IP (PTR + approximate geolocation), crypto links, file strings, dark-web search links. Emits `--json`. | `modules/chappa-bot/scripts` | Codex (branch `codex/chappa-nose-workspace`) |
| **Nose** | The investigation product around it: case/scan/finding/entity/relationship/source schema v1, adapters, job runner, evidence map, viewer proxy (`/chappa/viewer/`). Its notes say the one missing piece is "the real God's Eye build and its actual API". | `modules/chappa-bot/nose`, `viewer` | Codex |
| **God's Eye View** (vendored, MIT) | 3D globe with 25+ live/static layers, annotations, camera tours, voice, an MCP tool server. Offline datasets: Natural Earth (public domain), 4,351 data-center footprints (OpenStreetMap, ODbL). | `ElevEden Platform/gods-eye-view` | upstream author (Bilawal Sidhu); we only read it |

Honest gaps in what exists (from Nose's own audit): no EXIF/GPS for files, no phone provider, MX is mislabeled, "threat reputation" is empty (= unavailable, not clean), and the God's Eye link in `super_osint.py` is `http://localhost:4173/#lat=..&lon=..&zoom=14`. **`zoom` is not a parameter God's Eye reads**; its link format uses `alt` (metres).

## 2. What "fused" means (six capabilities neither tool has alone)

| # | Capability | Result for the user |
|---|---|---|
| F1 | **Photo to place.** Real EXIF parser (camera, time, GPS). | Drop a photo, get an exact pin. Fills Nose's "no EXIF/GPS" gap. |
| F2 | **Place enrichment, offline.** Country and state/province for any coordinate; nearest known data centers. Uses God's Eye's bundled datasets, no keys, no network. | Every located finding gets a region name; IPs near data centers get a "hosting-like location" hint. |
| F3 | **Corroboration and conflict.** Cluster located entities; flag "same place" agreement; flag a domain whose IPs are on different continents (CDN/anycast: the location is not the owner's). | Fewer false conclusions. Everything derived is labeled `inferred`, never `observed`. |
| F4 | **Show on the globe.** Build God's Eye *views* (camera + pins + layers), share links, `gev:view` embed messages, GeoJSON. Validated against God's Eye's own code. | One click from a finding to the map; works with the iframe bridge. |
| F5 | **Case flythrough.** Export a God's Eye *scene document* (camera tour) with one shot per located entity. | Present a case as a guided tour. |
| F6 | **Report.** Markdown with scope/authorization, provenance, confidence, limitations and credits. | Something a client or authority can read. |

Non-goals (stated so nobody claims them): no verified identity, no threat score, no breach claims, no pins without real coordinates, no "(0,0)" substitutes (a real 0,0 is kept; missing stays unlocated).

## 3. Ownership boundary (so Codex and Claude cannot clash)

| Area | Edited by | Files |
|---|---|---|
| Nose, scanner adapters, job runner, case store, evidence map, Chappa UI, viewer proxy/service, Eden shell | **Codex** | everything under `modules/chappa-bot/**`, `public/eden/**`, `index.js` |
| God's Red Eye fusion engine | **Claude** | `modules/redeye/**`, `tests/test_redeye.js`, this plan |
| God's Eye source | nobody (vendored) | `ElevEden Platform/gods-eye-view/**` (see `VENDORED.md`) |

The engine is a pure library: no Express app of its own, no UI, no storage, no edits to Nose. It reads a Nose result object (schema v1) and returns new objects. Codex wires it in with the three small steps in section 6.

## 4. Data contract

**In:** a Nose result, schema v1: `entities[{id,type,value,geo?{lat,lon,accuracy?,method,sourceId,approximate}}]`, `findings[]`, `relationships[]`, `sources[]`.

**Out** (`fuse(result)`): a `fusion` object with
- `entities[id]`: `{region:{country,iso2,admin1}, datacenters:[{operator,distanceKm}], cluster}` plus provenance,
- `clusters[]`, `findings[]` (Nose finding shape, classification `candidate`/`reference`, `inferred:true`),
- `sources[]` (the datasets used, with licence),
- `attribution[]` (credit lines that must be shown with any output that used them).
The input is never mutated.

## 5. God's Eye integration facts (verified in the vendored source)

- **View** (`src/view/index.js`): `{camera:{lat,lon,altitude_m,heading_deg,pitch_deg}, layers[], style, map, follow, annotations[]}`. At most 24 annotations: `pin|highlight|area|arrow|route|label`, with `latitude/longitude`, `label` (<=120) and `color` (`primary|amber|cyan|green|red`).
- **Link:** `viewUrl(base, view)` writes the view into the URL hash: `#v=2&lat&lon&alt&heading&pitch&roll[&style&map][&an=<json>]`.
- **Embed:** `?embed=1` shows only the globe. The parent page posts `{type:'gev:view', id, view}`; the app answers `{type:'gev:view-applied', id, ok, steps}` and announces `{type:'gev:ready'}`.
- **Framing:** every page sends `X-Frame-Options: DENY` unless `GEV_EMBED_FRAME_ANCESTORS` names the parent (Codex's health probe rejects `DENY`, so this must be set).
- **Hosts:** the dev/preview server only accepts Host headers listed in `GEV_ALLOWED_HOSTS`.
- **Runtime:** Node `>=24.14 <25` or `>=26 <27`. No API keys are needed to start; photoreal tiles and some layers need keys added inside the app.
- **Scene document:** currently **version 6** (its own doc text still says 5). Always validate with `parseSceneDocument`.
- **Layer ids** are fixed (for example `local-datacenters`, `cctv`, `telegeography-submarine-cables`, `flights`); an unknown id is silently dropped.
- Our tests import God's Eye's own `createView`, `viewFromParams` and `parseSceneDocument` to prove our output is accepted.

## 6. Integration steps for Codex (task T-009; three small edits in his files)

1. In the Nose service, after a scan completes: `const fusion = require('../redeye').fuse(result)`; store it next to the result. Show `fusion.findings` in Findings, `fusion.entities[id].region` in the entity detail, and `fusion.attribution` in the footer of the Map view.
2. Mount the router: `app.use('/api/chappa/fusion', require('../redeye/router').createRouter({ loadResult: (req, id) => nose.getResult(req.actor, id) }))`. The callback keeps the existing actor/case permission rules; the router adds `GET /:id/view`, `/:id/geojson`, `/:id/scene.json`, `/:id/report.md`.
3. In the viewer bridge, send `redeye.godseye.embedMessage(view, id)` as the `gev:view` message and use `redeye.godseye.viewUrl()` for any "open" link. Replace the hardcoded `localhost:4173 ... zoom=14` link in `super_osint.py` with it.

Codex's record of what the Nose branch already implements, and the full table of `CHAPPA_GODEYE_*` viewer settings, is in [NOSE_GODS_EYE_STATUS.md](NOSE_GODS_EYE_STATUS.md). Its note that the viewer build was missing is now out of date: the viewer is vendored (see section 1).

Viewer deployment (also Codex, T-010): build the vendored viewer with `--base=/chappa/viewer/`, run it on `127.0.0.1:4173` with `GEV_EMBED_FRAME_ANCESTORS` and `GEV_ALLOWED_HOSTS` set, and use a distinctive string from its page as `CHAPPA_GODEYE_HEALTH_MARKER`. Check the VPS Node version first.

## 7. Credit and licence rules

| Source | Licence | What we must do |
|---|---|---|
| God's Eye View, by **Bilawal Sidhu** | MIT | Keep `LICENSE` + `THIRD_PARTY_NOTICES.md` with the copy; credit in `VENDORED.md`; credit line in every export that uses it and on the product's credits screen. |
| Natural Earth | Public domain | Credit is courteous; we include it. |
| Data centers (OpenStreetMap extract) | **ODbL 1.0** | Show "© OpenStreetMap contributors" wherever a data-center match is displayed. We do not redistribute a modified copy of the database. |
| Super OSINT's IP location (ip-api.com) | free tier is **non-commercial** | Before selling Red Eye, switch to a paid/commercial provider or an offline database. |

Every export (`attribution[]`, GeoJSON `properties`, Markdown footer, scene document title) carries the credit lines from `modules/redeye/credits.js`.

## 8. Build order and status

| Phase | Content | Status |
|---|---|---|
| P1 | Datasets loader, region lookup, data-center proximity, EXIF parser | built |
| P2 | Fusion (clusters, conflicts, hints), God's Eye view/link/embed/scene, GeoJSON/CSV/Markdown, router, CLI | built |
| P3 | Codex wires section 6; real viewer build and serve; viewer end-to-end check | open (T-009, T-010) |
| P4 | More collectors (real MX, phone parsing, certificate and ASN detail), saved cases, scheduled re-scans | later |
