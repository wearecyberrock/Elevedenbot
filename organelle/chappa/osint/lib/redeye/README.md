# God's Red Eye (`modules/redeye`)

Fuses OSINT findings (Super OSINT / Nose) with God's Eye View's map data and formats. A pure library: no UI, no storage,
no changes to Nose or Chappa. Plan and ownership boundaries: `docs/GODS_RED_EYE_FUSION_PLAN.md`. Credits: `CREDITS.md`.

```js
const redeye = require('./modules/redeye');

const fusion = redeye.fuse(noseResult);              // region, data-center hints, clusters, CDN conflicts, credits
const points = redeye.exporters.toPoints(noseResult, fusion);
const views  = redeye.godseye.makeViews(points, { layers: ['datacenters'] });   // God's Eye views (<= 24 pins each)
redeye.godseye.viewUrl(viewerUrl, views[0]);         // share link
redeye.godseye.embedMessage(views[0], 'case-1');     // { type: 'gev:view', ... } for the embedded viewer
redeye.godseye.sceneDocument(points);                // camera-tour JSON God's Eye can import
redeye.exporters.toGeoJSON(noseResult, fusion);      // also toCSV, toMarkdown (report with credits)
redeye.parseExif(fs.readFileSync('photo.jpg'));      // camera, time, GPS; redeye.exifToFragment() makes Nose-style pieces
```

HTTP (host app mounts it behind its own login and decides who may read a case):

```js
app.use('/api/chappa/fusion', require('./modules/redeye/router').createRouter({
  loadResult: (req, id) => nose.getResult(req.actor, id),   // throw { status: 403 | 404 } to refuse
  viewerBase: '/chappa/viewer/',
}));
// GET /:id/fusion  /:id/geojson  /:id/view?layers=datacenters,cctv  /:id/scene.json  /:id/report.md
```

Command line: `node modules/redeye/cli.js datasets | exif photo.jpg --out dir | fuse case.json --out dir`.

Rules the code keeps: derived statements are `candidate` + `inferred`; no position is ever invented (a real 0,0 stays, a
camera's "no fix" 0,0 is refused); the input is never changed; every output that used a source carries its credit line.
Test: `node tests/test_redeye.js` (uses the vendored God's Eye datasets and imports its own parsers).
