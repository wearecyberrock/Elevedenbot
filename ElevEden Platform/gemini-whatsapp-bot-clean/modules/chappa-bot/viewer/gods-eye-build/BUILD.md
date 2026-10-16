# God's Eye View: built copy served by ElevEden

Built files of **God's Eye View** by **Bilawal Sidhu** (MIT, see `LICENSE` and `THIRD_PARTY_NOTICES.md` in this folder),
from the vendored source in `ElevEden Platform/gods-eye-view` (upstream commit `6be25595b16491ce01ffd8d81e66921f321ee200`).
CesiumJS (Apache-2.0) is included under `cesium/`.

ElevEden serves this folder at `/chappa/viewer/` behind its own login (modules/chappa-bot/viewer/routes.js), so the
3D globe in Chappa needs no separate process, port or install on the server. Nose posts each investigation's fused
findings into it through God's Eye's embed API (`?embed=1`, `gev:ready` / `gev:view` / `gev:view-applied`).

Not available in this static build: God's Eye's own server features (provider key setup, live flight/receiver feeds,
voice). The globe, camera, styles, keyless imagery and annotations (pins) are client-side and work.

Rebuild after updating the vendored source:

    cd "ElevEden Platform/gods-eye-view" && npm ci && npx vite build --base /chappa/viewer/
    # then copy dist/ here, moving dist/chappa/viewer/cesium to ./cesium
