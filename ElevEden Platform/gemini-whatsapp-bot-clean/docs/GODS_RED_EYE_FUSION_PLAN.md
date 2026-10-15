# God's Red Eye + God's Eye: fusion plan

God's Red Eye finds *who/what* (people, domains, emails, IPs, breaches). God's Eye shows *where* (3D geospatial viewer, localhost:4173). Fusion: every finding with a place appears on the map automatically.

## Data flow
1. A Super OSINT scan (`scan_auto`, `scan_ip`, `scan_domain`...) returns findings as JSON.
2. A **normaliser** turns each finding into an entity: `{type, value, source, confidence, lat?, lon?, time}`.
3. A **geo-enricher** adds coordinates: IP -> geolocation (offline MaxMind GeoLite2 DB first, API fallback); domain -> resolved IPs -> location; photo -> EXIF GPS (exiftool); address/city text -> geocoder.
4. Entities are pushed to God's Eye (`POST /api/entities` on the viewer, or a shared `entities.json` file). The map plots a pin, draws links between related entities (domain -> IP -> host), and opens a detail card.
5. Clicking a pin in God's Eye can start a new scan from that entity ("pivot").

## Phases
- **P1 (small):** `scan_ip` result -> pin on God's Eye. Shared entity schema. A "Show on map" button in the results.
- **P2:** auto-plot for domains/emails (via resolved hosts), EXIF GPS, link lines, time slider.
- **P3:** pivots from the map, saved investigations (cases), export report with a map image.

## Improvements to Super OSINT
- One **case** object holding every scan for a target, with de-duplication.
- Confidence score per finding and source name (never show unverified matches as facts).
- Result cache and rate limits per source; clear "tool missing" messages.
- Audit log (who scanned what and when) and roles, needed for lending to businesses/government.
- Scope guard: authorisation checkbox/note per case; refuse scans without it.
- Clean, dark dashboard: target box, live progress per module, entity graph, map tab.

## Open decisions
Offline vs API geolocation (recommend offline for privacy); where the shared entity store lives (recommend one local file/DB owned by Red Eye).
