#!/usr/bin/env node
'use strict';
// God's Red Eye command line.
//   node modules/redeye/cli.js datasets                      what map data is available
//   node modules/redeye/cli.js exif photo.jpg [--out dir]    read a photo's metadata and map it
//   node modules/redeye/cli.js fuse case.json [--out dir] [--authorization "text"] [--viewer URL]
//        case.json is a Nose result (schema v1). Writes fusion.json, view.json, scene.json,
//        case.geojson, entities.csv and report.md into --out (default: ./redeye-out).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const redeye = require('./index');

function args(argv) {
  const pos = [], flags = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) flags[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
    else pos.push(argv[i]);
  }
  return { pos, flags };
}

function writeAll(dir, result, fusion, { viewer, authorization, title }) {
  fs.mkdirSync(dir, { recursive: true });
  const points = redeye.exporters.toPoints(result, fusion);
  const views = redeye.godseye.makeViews(points, { layers: ['datacenters'] });
  const files = {
    'fusion.json': JSON.stringify(fusion, null, 2),
    'view.json': JSON.stringify(views.map((view, i) => ({ view, message: redeye.godseye.embedMessage(view, 'case-' + i), ...(viewer ? { url: redeye.godseye.viewUrl(viewer, view) } : {}) })), null, 2),
    'scene.json': JSON.stringify(redeye.godseye.sceneDocument(points, { title: title || 'Case flythrough' }), null, 2),
    'case.geojson': JSON.stringify(redeye.exporters.toGeoJSON(result, fusion), null, 2),
    'entities.csv': redeye.exporters.toCSV(result, fusion),
    'report.md': redeye.exporters.toMarkdown(result, fusion, { title: title || 'Investigation report', authorization }),
  };
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text);
  return Object.keys(files);
}

function main(argv) {
  const { pos, flags } = args(argv);
  const [cmd, input] = pos;
  if (cmd === 'datasets') {
    const ds = redeye.createDatasets();
    console.log(JSON.stringify({ root: ds.root, available: ds.available() }, null, 2));
    return 0;
  }
  if (cmd === 'exif' && input) {
    const buf = fs.readFileSync(input);
    const parsed = redeye.parseExif(buf);
    const fragment = redeye.exifToFragment(parsed, { name: path.basename(input), sha256: crypto.createHash('sha256').update(buf).digest('hex') });
    const result = { schemaVersion: 1, target: { kind: 'file', value: path.basename(input) }, ...fragment, relationships: [], modules: [], errors: [] };
    const fusion = redeye.fuse(result);
    console.log(JSON.stringify({ exif: parsed, fusion: { findings: fusion.findings.map((f) => f.summary), attribution: fusion.attribution } }, null, 2));
    if (flags.out) console.log('Wrote: ' + writeAll(flags.out, result, fusion, { title: 'Photo: ' + path.basename(input) }).join(', '));
    return 0;
  }
  if (cmd === 'fuse' && input) {
    const result = JSON.parse(fs.readFileSync(input, 'utf8'));
    const fusion = redeye.fuse(result);
    console.log(`Entities ${fusion.stats.entities} (located ${fusion.stats.located}), clusters ${fusion.stats.clusters}, findings ${fusion.stats.findings}.`);
    for (const f of fusion.findings) console.log(`- [${f.kind}] ${f.summary}`);
    for (const w of fusion.warnings) console.log('! ' + w);
    const dir = flags.out && flags.out !== 'true' ? flags.out : 'redeye-out';
    console.log('Wrote ' + writeAll(dir, result, fusion, { viewer: flags.viewer, authorization: flags.authorization || '', title: `Investigation: ${result.target?.value || ''}` }).join(', ') + ' into ' + dir);
    return 0;
  }
  console.error('Usage: redeye datasets | exif <photo.jpg> [--out dir] | fuse <case.json> [--out dir] [--authorization text] [--viewer URL]');
  return 2;
}

if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { console.error('Error: ' + e.message); process.exitCode = 1; }
}
module.exports = { main };
