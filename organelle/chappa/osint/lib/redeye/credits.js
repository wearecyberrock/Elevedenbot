'use strict';
// Credit lines for everything God's Red Eye builds on. Any output that used a source must carry its line
// (see docs/GODS_RED_EYE_FUSION_PLAN.md, section 7). Keep these in one place so exports cannot forget them.

const GODS_EYE = Object.freeze({
  name: "God's Eye View",
  author: 'Bilawal Sidhu',
  url: 'https://github.com/bilawalsidhu/gods-eye-view',
  license: 'MIT',
});
const NATURAL_EARTH = Object.freeze({ name: 'Natural Earth', url: 'https://www.naturalearthdata.com/', license: 'Public domain' });
const OSM = Object.freeze({ name: 'OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright', license: 'ODbL 1.0' });

const LINES = Object.freeze({
  godsEye: `Globe, views and bundled datasets: ${GODS_EYE.name} by ${GODS_EYE.author} (${GODS_EYE.license}), ${GODS_EYE.url}`,
  naturalEarth: `Country and region boundaries: ${NATURAL_EARTH.name} (${NATURAL_EARTH.license}), ${NATURAL_EARTH.url}`,
  osm: `Data-center locations: © ${OSM.name} (${OSM.license}), ${OSM.url}, via ${GODS_EYE.name}`,
});

/** Credit lines for what an output actually used: { godsEye, naturalEarth, osm } booleans. */
function attribution(used = {}) {
  const out = [];
  if (used.godsEye || used.naturalEarth || used.osm) out.push(LINES.godsEye);
  if (used.naturalEarth) out.push(LINES.naturalEarth);
  if (used.osm) out.push(LINES.osm);
  return out;
}

module.exports = { GODS_EYE, NATURAL_EARTH, OSM, LINES, attribution };
