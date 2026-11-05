# Credits and licences (God's Red Eye)

God's Red Eye is ElevEden's fusion of OSINT findings with a map. It stands on other people's work.

## God's Eye View
By **Bilawal Sidhu**. MIT licence. https://github.com/bilawalsidhu/gods-eye-view

Vendored, unmodified apart from one small Node-version fallback, at `ElevEden Platform/gods-eye-view` (see its `VENDORED.md`,
`LICENSE` and `THIRD_PARTY_NOTICES.md`). This module reads its bundled datasets and writes its view and scene formats.
It does not copy its code. Its tests import the viewer's own parsers to prove our output is accepted.

## Data used through God's Eye View
| Data | Licence | Where it shows up |
|---|---|---|
| Natural Earth country and state/province boundaries | Public domain | region names for located entities |
| Data-center footprints, from OpenStreetMap | **ODbL 1.0**, © OpenStreetMap contributors | "hosting-like location" hints. The credit line must be shown wherever a match is displayed. |

We do not copy or republish the datasets; they are read in place.

## Where credit appears
Every output that used a source carries its line, generated from `credits.js`: the `attribution` list in `fuse()` output,
the GeoJSON `attribution` member, the report's Credits section and the CLI output. New code that uses a source must use
`credits.attribution({...})`.

## What we do not claim
The product text states that locations from IP addresses are approximate and that nothing here verifies identity.
