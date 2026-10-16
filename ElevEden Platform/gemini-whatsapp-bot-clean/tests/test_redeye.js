'use strict';
// God's Red Eye: fusion of Nose/Super OSINT findings with God's Eye View's data and formats.
// Offline. Uses the vendored God's Eye datasets and imports the viewer's own parsers to prove our output is accepted.
const assert = require('assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { pathToFileURL } = require('url');
const { spawnSync } = require('child_process');
const express = require('express');
const redeye = require('../modules/redeye');
const { createRouter } = require('../modules/redeye/router');
const GE = path.resolve(__dirname, '..', '..', 'gods-eye-view');

// A JPEG with EXIF built from scratch, in either byte order.
function buildJpeg({ little = false, gps = { lat: 17.9714, lon: -76.7936, alt: 12 }, make = 'Acme', model = 'Cam1', software = 'Edit 1.0', taken = '2024:05:01 10:20:30', gpsDate = '2024:05:01', gpsTime = [10, 20, 30], latRef, lonRef } = {}) {
  const w16 = (b, o, v) => (little ? b.writeUInt16LE(v, o) : b.writeUInt16BE(v, o));
  const w32 = (b, o, v) => (little ? b.writeUInt32LE(v, o) : b.writeUInt32BE(v, o));
  const ascii = (s) => Buffer.from(s + '\0', 'latin1');
  const rat = (pairs) => { const b = Buffer.alloc(pairs.length * 8); pairs.forEach(([n, d], i) => { w32(b, i * 8, n); w32(b, i * 8 + 4, d); }); return b; };
  const dms = (v) => { v = Math.abs(v); const d = Math.floor(v), m = Math.floor((v - d) * 60), s = ((v - d) * 60 - m) * 60; return rat([[d, 1], [m, 1], [Math.round(s * 10000), 10000]]); };
  const ent = (tag, type, count, payload, ptr) => ({ tag, type, count, payload, ptr });
  const ifd0 = [ent(0x010f, 2, make.length + 1, ascii(make)), ent(0x0110, 2, model.length + 1, ascii(model)), ent(0x0131, 2, software.length + 1, ascii(software)), ent(0x8769, 4, 1, null, 'exif')];
  if (gps) ifd0.push(ent(0x8825, 4, 1, null, 'gps'));
  const exif = [ent(0x9003, 2, 20, ascii(taken))];
  const g = [];
  if (gps) {
    g.push(ent(1, 2, 2, ascii(latRef || (gps.lat < 0 ? 'S' : 'N'))), ent(2, 5, 3, dms(gps.lat)), ent(3, 2, 2, ascii(lonRef || (gps.lon < 0 ? 'W' : 'E'))), ent(4, 5, 3, dms(gps.lon)));
    if (gps.alt !== undefined) g.push(ent(5, 1, 1, Buffer.from([gps.alt < 0 ? 1 : 0])), ent(6, 5, 1, rat([[Math.round(Math.abs(gps.alt) * 100), 100]])));
    g.push(ent(7, 5, 3, rat(gpsTime.map((n) => [n, 1]))), ent(29, 2, 11, ascii(gpsDate)));
  }
  const size = (list) => 2 + 12 * list.length + 4;
  const at = { ifd0: 8 }; at.exif = at.ifd0 + size(ifd0); at.gps = at.exif + size(exif); const dataStart = at.gps + (gps ? size(g) : 0);
  const data = []; let dataLen = 0;
  const write = (list) => {
    const b = Buffer.alloc(size(list)); w16(b, 0, list.length);
    list.forEach((e, i) => {
      const o = 2 + i * 12; w16(b, o, e.tag); w16(b, o + 2, e.type); w32(b, o + 4, e.count);
      if (e.ptr) w32(b, o + 8, at[e.ptr]);
      else if (e.payload.length <= 4) e.payload.copy(b, o + 8);
      else { w32(b, o + 8, dataStart + dataLen); data.push(e.payload); dataLen += e.payload.length; if (e.payload.length % 2) { data.push(Buffer.alloc(1)); dataLen++; } }
    });
    return b;
  };
  const head = Buffer.alloc(8); head.write(little ? 'II' : 'MM', 0, 'latin1'); w16(head, 2, 42); w32(head, 4, 8);
  const tiff = Buffer.concat([head, write(ifd0), write(exif), ...(gps ? [write(g)] : []), ...data]);
  const app1 = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const len = Buffer.alloc(2); len.writeUInt16BE(app1.length + 2);
  const jfif = Buffer.from([0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46]); // a leading APP0 segment the parser must skip
  return Buffer.concat([Buffer.from([0xff, 0xd8]), jfif, Buffer.from([0xff, 0xe1]), len, app1, Buffer.from([0xff, 0xd9])]);
}

const deepFreeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(deepFreeze); } return o; };
const src = { id: 's1', module: 'ip', name: 'IP geolocation', observedAt: '2026-10-15T00:00:00Z', status: 'completed' };
const ent = (id, type, value, lat, lon, geo = {}) => ({ id, type, value, canonicalValue: value, evidenceIds: ['s1'], ...(lat !== undefined ? { geo: { lat, lon, method: 'geoip', sourceId: 's1', approximate: true, ...geo } } : {}) });
const sampleCase = () => ({
  schemaVersion: 1, target: { kind: 'domain', value: 'example.test' }, sources: [src], findings: [], modules: [], warnings: [], errors: [],
  entities: [ent('d', 'domain', 'example.test'), ent('i1', 'ip', '203.0.113.1', 39.0438, -77.4874, { countryCode: 'US' }), ent('i2', 'ip', '203.0.113.2', 50.11, 8.68), ent('i3', 'ip', '203.0.113.3', 1.35, 103.82), ent('i4', 'ip', '203.0.113.4', 39.05, -77.45, { countryCode: 'CA' }), ent('z', 'ip', '203.0.113.9', 0, 0)],
  relationships: ['i1', 'i2', 'i3'].map((t) => ({ id: 'r' + t, fromEntityId: 'd', toEntityId: t, relation: 'resolves_to', evidenceIds: ['s1'] })),
});

(async () => {
  // ---- 1. datasets: real God's Eye data, read in place ----
  const ds = redeye.createDatasets();
  assert(ds.root && ds.root.toLowerCase().endsWith('gods-eye-view'), "God's Eye must be vendored next to the bot folder");
  assert.deepEqual(ds.available(), { godsEye: true, regions: true, datacenters: true });
  assert.deepEqual(ds.region(17.9714, -76.7936), { country: 'Jamaica', iso2: 'JM', admin1: 'Kingston', level: 'admin1' });
  assert.equal(ds.region(48.8566, 2.3522).iso2, 'FR');
  assert.equal(ds.region(66, -175).iso2, 'RU', 'a unit cut at the antimeridian is still found');
  assert.equal(ds.region(0, -30), null, 'open ocean has no country');
  assert.equal(ds.region(NaN, 10), null); assert.equal(ds.region(91, 10), null);
  const dc = ds.nearestDatacenters(39.0438, -77.4874, { maxKm: 5, limit: 2 });
  assert(dc.length === 2 && dc[0].distanceKm <= dc[1].distanceKm && dc[0].distanceKm < 5, 'Ashburn, Virginia (data center alley) has data centers within 5 km');
  assert.deepEqual(ds.nearestDatacenters(0, -30, { maxKm: 50 }), [], 'none in the mid-Atlantic');
  const none = redeye.createDatasets({ root: null });
  assert.deepEqual(none.available(), { godsEye: false, regions: false, datacenters: false }); assert.equal(none.region(17.97, -76.79), null);
  assert.equal(redeye.createDatasets({ root: path.join(os.tmpdir(), 'no-such-godseye') }).region(1, 1), null, 'a wrong folder degrades instead of throwing');
  console.log('  1. datasets: regions and data centers from the vendored God\'s Eye data; missing data degrades cleanly ✓');

  // ---- 2. EXIF: exact positions, both byte orders, and hostile files ----
  for (const little of [false, true]) {
    const p = redeye.parseExif(buildJpeg({ little }));
    assert(p.found && p.gps && Math.abs(p.gps.lat - 17.9714) < 1e-4 && Math.abs(p.gps.lon + 76.7936) < 1e-4, 'GPS read in ' + (little ? 'little' : 'big') + '-endian files');
    assert.equal(p.gps.altitudeM, 12); assert.deepEqual(p.camera, { make: 'Acme', model: 'Cam1', software: 'Edit 1.0' });
    assert.equal(p.takenAtLocal, '2024-05-01T10:20:30'); assert.equal(p.gpsTimeUtc, '2024-05-01T10:20:30Z');
  }
  const south = redeye.parseExif(buildJpeg({ gps: { lat: -33.8568, lon: 151.2153, alt: -3 } }));
  assert(south.gps.lat < -33.8 && south.gps.lon > 151.2 && south.gps.altitudeM === -3, 'S and below-sea-level signs');
  assert.equal(redeye.parseExif(buildJpeg({ gps: { lat: 0, lon: 0, alt: 1 } })).gps, null, 'exactly 0,0 means no GPS fix: not used as a location');
  assert(redeye.parseExif(buildJpeg({ gps: { lat: 0, lon: 0, alt: 1 } })).warnings.some((w) => /no GPS fix/.test(w)));
  assert.equal(redeye.parseExif(buildJpeg({ gps: null })).gps, null);
  assert(redeye.parseExif(buildJpeg({ gps: null })).warnings.some((w) => /No GPS position/.test(w)));
  assert.equal(redeye.parseExif(Buffer.from('not a jpeg at all')).found, false);
  assert.equal(redeye.parseExif('a string').found, false); assert.equal(redeye.parseExif(Buffer.alloc(0)).found, false);
  const good = buildJpeg();
  const cut = redeye.parseExif(good.subarray(0, 120)); assert.equal(cut.gps, null, 'a truncated file gives no position'); assert.equal(typeof cut.found, 'boolean');
  // Mutation fuzzing: flipping bytes anywhere must never throw, hang or produce an out-of-range position.
  let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const t0 = Date.now();
  for (let i = 0; i < 1500; i++) {
    const m = Buffer.from(good); const flips = 1 + Math.floor(rnd() * 6);
    for (let k = 0; k < flips; k++) m[Math.floor(rnd() * m.length)] = Math.floor(rnd() * 256);
    const r = redeye.parseExif(m);
    if (r.gps) assert(Math.abs(r.gps.lat) <= 90 && Math.abs(r.gps.lon) <= 180 && !(r.gps.lat === 0 && r.gps.lon === 0), 'fuzzed GPS stays valid');
  }
  assert(Date.now() - t0 < 5000, 'fuzzing finishes quickly (no pathological loops)');
  // An IFD that claims 65,535 entries must be capped, not trusted.
  const huge = Buffer.from(good); const tiffAt = huge.indexOf('Exif\0\0', 0, 'latin1') + 6; huge.writeUInt16BE(0xffff, tiffAt + 8);
  assert.doesNotThrow(() => redeye.parseExif(huge));
  const frag = redeye.exifToFragment(redeye.parseExif(good), { name: 'IMG_0001.jpg', sha256: 'abc' });
  assert(frag.entities[0].geo.method === 'exif-gps' && frag.entities[0].geo.approximate === false && frag.sources[0].module === 'exif');
  assert(frag.findings.every((f) => f.classification === 'observed' && /edited|removed/.test(f.limitations)), 'photo findings say metadata can be edited');
  assert.equal(redeye.exifToFragment(redeye.parseExif(Buffer.from('x')), { name: 'x' }).sources[0].status, 'unavailable');
  console.log('  2. EXIF: exact GPS in both byte orders, signs, 0,0 refused, 1,500 fuzzed files safe ✓');

  // ---- 3. fusion: the cross-checks, and honesty about them ----
  const input = deepFreeze(sampleCase());
  const f = redeye.fuse(input); // throws if it tries to change the frozen input
  const kinds = f.findings.map((x) => x.kind);
  for (const k of ['hosting_hint', 'geo_cluster', 'geo_conflict', 'geo_country_mismatch']) assert(kinds.includes(k), 'finds ' + k);
  assert(f.findings.every((x) => x.classification === 'candidate' && x.inferred === true && x.limitations), 'everything derived is a labeled candidate with limits');
  assert(f.findings.filter((x) => x.kind === 'geo_conflict')[0].summary.includes('CDN'), 'CDN / anycast wording on a spread-out domain');
  assert.equal(f.stats.located, 5); assert.equal(f.stats.unlocated, 1); assert.equal(f.entities.d, undefined, 'unlocated entities are left alone');
  assert.deepEqual(f.entities.z, { region: null, datacenters: [], clusterId: null }, '0,0 is a real position: kept, not dropped or replaced');
  assert.equal(f.entities.i1.region.iso2, 'US'); assert.equal(f.entities.i1.clusterId, f.entities.i4.clusterId); assert(f.entities.i1.clusterId);
  const ids = new Set(f.sources.map((s) => s.id));
  assert(f.findings.every((x) => x.evidenceIds.every((id) => ids.has(id) || id === 's1')), 'every finding points at a recorded source');
  assert(f.attribution.some((l) => /Bilawal Sidhu/.test(l)) && f.attribution.some((l) => /OpenStreetMap contributors/.test(l)) && f.attribution.some((l) => /Natural Earth/.test(l)), 'credits for everything used');
  const exact = redeye.fuse({ entities: [ent('p', 'file', 'a.jpg', 39.0438, -77.4874, { approximate: false }), ent('q', 'file', 'b.jpg', 39.04381, -77.48741, { approximate: false })], relationships: [] });
  assert(exact.clusters.length === 1 && exact.clusters[0].radiusKm < 0.05, 'two exact positions in the same spot cluster tightly');
  const far = redeye.fuse({ entities: [ent('p', 'ip', '1.1.1.1', 10, 10), ent('q', 'ip', '2.2.2.2', 10.5, 10.5)], relationships: [] }, { datasets: none });
  assert.deepEqual(far.datasets, { godsEye: false, regions: false, datacenters: false }); assert(far.warnings[0].includes("God's Eye datasets"));
  assert(!far.findings.some((x) => x.kind === 'hosting_hint') && far.attribution.length === 0, 'no data, no claims, no credits needed');
  assert.throws(() => redeye.fuse(null), TypeError); assert.throws(() => redeye.fuse({}), TypeError);
  assert.deepEqual(redeye.fuse({ entities: [], relationships: [] }).stats, { entities: 0, located: 0, unlocated: 0, clusters: 0, findings: 0 });
  console.log('  3. fusion: hosting hints, clusters, CDN conflicts, country mismatches; labeled inferred; input untouched ✓');

  // ---- 4. God's Eye compatibility: the viewer's own code is the judge ----
  const view = await import(pathToFileURL(path.join(GE, 'src/view/index.js')).href);
  const layerState = await import(pathToFileURL(path.join(GE, 'src/data/layerState.js')).href);
  const sceneDoc = await import(pathToFileURL(path.join(GE, 'src/director/document.js')).href);
  const points = redeye.exporters.toPoints(input, f);
  const mine = redeye.godseye.makeView(points, { layers: ['datacenters', 'cctv'], style: 'normal', map: 'osm' });
  const theirs = view.createView({ camera: mine.camera, layers: mine.layers, style: mine.style, map: mine.map, annotations: mine.annotations });
  assert.deepEqual(theirs.camera, mine.camera); assert.deepEqual(theirs.annotations, mine.annotations, 'the viewer keeps every pin we make');
  assert.deepEqual([...theirs.layers].sort(), [...mine.layers].sort(), 'the viewer knows every layer id we use');
  for (const id of Object.values(redeye.godseye.LAYERS)) assert(layerState.REGISTERED_LAYER_IDS.includes(id), 'layer id exists upstream: ' + id);
  const url = redeye.godseye.viewUrl('https://example.test/chappa/viewer/', mine);
  const back = view.viewFromParams(new URLSearchParams(new URL(url).hash.slice(1)));
  assert.deepEqual(back.camera, mine.camera); assert.equal(back.annotations.length, mine.annotations.length); assert.equal(back.style, 'normal'); assert.equal(back.map, 'osm');
  const scene = sceneDoc.parseSceneDocument(JSON.stringify(redeye.godseye.sceneDocument(points, { title: 'Case' })));
  assert.equal(scene.scenes[0].shots.length, points.length); assert.equal(sceneDoc.SCENE_DOCUMENT_VERSION, redeye.godseye.SCENE_DOCUMENT_VERSION, 'scene document version matches the viewer');
  const many = Array.from({ length: 60 }, (_, i) => ({ lat: (i % 80) - 40, lon: (i % 160) - 80, label: 'P' + i }));
  const views = redeye.godseye.makeViews(many); assert.deepEqual(views.map((v) => v.annotations.length), [24, 24, 12], 'pins are split at the viewer limit of 24');
  assert.equal(redeye.godseye.makeView([{ lat: 10, lon: 10, label: 'a\u0000b\nc ' + 'x'.repeat(300) }]).annotations[0].label.length <= 120, true);
  assert.equal(redeye.godseye.makeView([{ lat: 10, lon: 10, label: 'a\u0000b\nc' }]).annotations[0].label, 'a b c', 'control characters stripped from labels');
  assert.equal(redeye.godseye.makeView([{ lat: 10, lon: 10 }, { lat: 200, lon: 0 }, { lat: NaN, lon: 1 }]).annotations.length, 1, 'impossible positions are dropped, never guessed');
  assert.throws(() => redeye.godseye.makeView([]), TypeError); assert.throws(() => redeye.godseye.makeView([{ lat: 1, lon: 1 }], { style: 'bogus' }), TypeError); assert.throws(() => redeye.godseye.makeView([{ lat: 1, lon: 1 }], { map: 'bogus' }), TypeError);
  assert.deepEqual(redeye.godseye.embedMessage(mine, 'abc'), { type: 'gev:view', id: 'abc', view: mine });
  assert(redeye.godseye.makeView([points[0]]).camera.altitude_m >= 50, 'a single approximate point is framed at city scale');
  console.log('  4. God\'s Eye: views, links, embed messages and scene documents accepted by the viewer\'s own parsers ✓');

  // ---- 5. exports: attacker-controlled text must stay text ----
  const evil = { schemaVersion: 1, target: { kind: 'domain', value: '<img src=x onerror=alert(1)>.test' }, sources: [src], findings: [{ id: 'f', kind: 'k', classification: 'observed', summary: '[click](javascript:alert(1)) | **bold** <script>x</script>', entityIds: ['e'], evidenceIds: ['s1'] }],
    entities: [ent('e', 'domain', '=HYPERLINK("http://evil","x")', 10, 20), ent('e2', 'domain', '+cmd|calc', 11, 21), ent('e3', 'domain', 'a,"b"\nc', 12, 22)], relationships: [] };
  const evilFusion = redeye.fuse(evil);
  const csv = redeye.exporters.toCSV(evil, evilFusion);
  assert(csv.includes(`"'=HYPERLINK(""http://evil"",""x"")"`) && csv.includes("'+cmd|calc"), 'CSV formula injection is defused');
  assert(!csv.split('\r\n').some((l) => /^[=+@-]/.test(l.split(',')[2] || '')), 'no cell starts with a formula character');
  const mdText = redeye.exporters.toMarkdown(evil, evilFusion, { title: '<b>T</b>' });
  assert(!/(^|[^\\])[<>]/m.test(mdText.replace(/^> .*$/gm, '')), 'no unescaped HTML angle brackets from scanned text (the report\'s own "> " notice lines are excluded)');
  assert(!/(^|[^\\])\[[^\]]*\]\(/.test(mdText) && !/(^|[^\\])\*\*bold/.test(mdText), 'no live Markdown links or emphasis from scanned text');
  assert(mdText.includes('\\[click\\]') && mdText.includes('\\<script\\>'), 'scanned text is kept, escaped');
  assert(mdText.includes('NOT RECORDED'), 'a report without authorization says so');
  assert(redeye.exporters.toMarkdown(input, f, { authorization: 'Signed by the client, 2026-10-14' }).includes('Signed by the client') && !redeye.exporters.toMarkdown(input, f, { authorization: 'x' }).includes('NOT RECORDED'));
  const report = redeye.exporters.toMarkdown(input, f);
  assert(report.includes('Bilawal Sidhu') && report.includes('OpenStreetMap contributors') && /does not verify anyone/.test(report) && /\(inferred\)/.test(report), 'report carries credits, limits and the inferred label');
  const gj = redeye.exporters.toGeoJSON(input, f);
  assert.equal(gj.features.length, 5); assert.deepEqual(gj.features[0].geometry.coordinates, [-77.4874, 39.0438], 'GeoJSON is [lon, lat]'); assert(gj.attribution.length >= 3);
  assert(gj.features.some((x) => x.geometry.coordinates[0] === 0 && x.geometry.coordinates[1] === 0), '0,0 stays on the map');
  console.log('  5. exports: GeoJSON order, CSV formulas defused, Markdown escaped, credits and authorization shown ✓');

  // ---- 6. router: permissions stay with the host app, errors do not leak ----
  assert.throws(() => createRouter({}), TypeError);
  const app = express();
  app.use('/api/fusion', createRouter({ loadResult: async (req, id) => {
    if (id === 'case1') return sampleCase(); if (id === 'secret') throw Object.assign(new Error('Not your case.'), { status: 403 });
    if (id === 'boom') throw new Error('database password is hunter2 at /srv/internal'); return null;
  } }));
  const server = http.createServer(app); await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/fusion';
  const get = async (p) => { const r = await fetch(base + p); return { status: r.status, type: r.headers.get('content-type') || '', headers: r.headers, text: await r.text() }; };
  try {
    let r = await get('/case1/fusion'); assert.equal(r.status, 200); assert.equal(JSON.parse(r.text).stats.located, 5); assert.equal(r.headers.get('cache-control'), 'no-store'); assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    r = await get('/case1/geojson'); assert(/geo\+json/.test(r.type)); assert.equal(JSON.parse(r.text).type, 'FeatureCollection');
    r = await get('/case1/view?layers=datacenters,cctv'); const v = JSON.parse(r.text); assert(v.views.length === 1 && v.views[0].message.type === 'gev:view' && v.views[0].url.startsWith('/chappa/viewer/#v=2') && v.views[0].embedUrl.startsWith('/chappa/viewer/?embed=1#v=2') && v.attribution.length);
    assert.deepEqual(v.views[0].view.layers.sort(), ['cctv', 'local-datacenters']);
    r = await get('/case1/scene.json'); assert(/attachment/.test(r.headers.get('content-disposition'))); assert.equal(JSON.parse(r.text).version, 6);
    r = await get('/case1/report.md'); assert(/markdown/.test(r.type) && /attachment/.test(r.headers.get('content-disposition')) && r.text.includes('# Investigation: example.test'), 'reports download, never render as a page');
    assert.equal((await get('/nope/fusion')).status, 404); assert.equal((await get('/secret/fusion')).status, 403); assert.equal((await get('/bad%20id/fusion')).status, 400);
    r = await get('/boom/fusion'); assert.equal(r.status, 500); assert(!/hunter2|internal/.test(r.text), 'server errors never leak internals');
  } finally { server.closeAllConnections(); await new Promise((r) => server.close(r)); }
  console.log('  6. router: host-controlled permissions, safe downloads, no leaked errors ✓');

  // ---- 7. command line ----
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'redeye-')), caseFile = path.join(dir, 'case.json'), photo = path.join(dir, 'IMG.jpg');
  fs.writeFileSync(caseFile, JSON.stringify(sampleCase())); fs.writeFileSync(photo, buildJpeg());
  const cli = path.join(__dirname, '..', 'modules', 'redeye', 'cli.js');
  let c = spawnSync(process.execPath, [cli, 'fuse', caseFile, '--out', path.join(dir, 'out'), '--authorization', 'Test scope', '--viewer', 'https://example.test/v/'], { encoding: 'utf8' });
  assert.equal(c.status, 0, c.stderr); for (const n of ['fusion.json', 'view.json', 'scene.json', 'case.geojson', 'entities.csv', 'report.md']) assert(fs.existsSync(path.join(dir, 'out', n)), n);
  assert(JSON.parse(fs.readFileSync(path.join(dir, 'out', 'view.json'), 'utf8'))[0].url.startsWith('https://example.test/v/#v=2')); assert(fs.readFileSync(path.join(dir, 'out', 'report.md'), 'utf8').includes('Test scope'));
  c = spawnSync(process.execPath, [cli, 'exif', photo, '--out', path.join(dir, 'photo')], { encoding: 'utf8' });
  assert.equal(c.status, 0, c.stderr); assert(/"lat": 17\.97/.test(c.stdout) && /Jamaica/.test(fs.readFileSync(path.join(dir, 'photo', 'report.md'), 'utf8')), 'photo to Jamaica');
  assert.equal(spawnSync(process.execPath, [cli, 'bogus'], { encoding: 'utf8' }).status, 2); assert.equal(spawnSync(process.execPath, [cli, 'fuse', path.join(dir, 'missing.json')], { encoding: 'utf8' }).status, 1);
  assert.equal(spawnSync(process.execPath, [cli, 'datasets'], { encoding: 'utf8' }).status, 0);
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('  7. command line: datasets, photo to map, case to files ✓');

  console.log("PASS: God's Red Eye — real God's Eye datasets read in place, EXIF photo positions (fuzzed), labeled cross-checks, views/links/scenes accepted by the viewer's own parsers, safe exports and router, credits on every output.");
})().catch((e) => { console.error(e); process.exitCode = 1; });
