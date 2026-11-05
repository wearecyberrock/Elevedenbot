'use strict';
// Offline datasets bundled with God's Eye View (vendored at "ElevEden Platform/gods-eye-view").
// Nothing is copied: this reads them in place, once, on first use. If the folder is missing, every lookup
// reports "unavailable" instead of guessing.
//   natural_earth/*.json   country and state/province boundaries (Natural Earth, public domain)
//   datacenters/*.geojsonl 4,351 data-center footprints (OpenStreetMap contributors, ODbL 1.0)
const fs = require('fs');
const path = require('path');
const { haversineKm, inPolygon, validCoord } = require('./geo');

function resolveRoot(env = process.env) {
  const candidates = [env.REDEYE_GODSEYE_DIR, env.CHAPPA_GODEYE_DIR, path.resolve(__dirname, '../../../gods-eye-view')].filter(Boolean);
  for (const dir of candidates) {
    try { if (fs.statSync(path.join(dir, 'src', 'data', 'local_data')).isDirectory()) return dir; } catch { /* try the next one */ }
  }
  return null;
}

// Rings are stored as integers in units of 10^-decimals degrees: the first vertex absolute, every later one a delta.
function decodeRing(encoded, decimals) {
  const factor = 10 ** decimals, n = Math.floor(encoded.length / 2), flat = new Float64Array(n * 2);
  let x = 0, y = 0;
  for (let i = 0; i < n; i++) { x += encoded[2 * i]; y += encoded[2 * i + 1]; flat[2 * i] = x / factor; flat[2 * i + 1] = y / factor; }
  return flat;
}

function loadUnits(file) {
  const json = JSON.parse(fs.readFileSync(file, 'utf8'));
  const decimals = Number(json.meta?.decimals ?? 3);
  return json.features.map((f) => {
    const polygons = (f.polygons || []).map((poly) => poly.map((ring) => decodeRing(ring, decimals)));
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    // Bounds come from outer rings only (holes lie inside them).
    for (const poly of polygons) {
      const outer = poly[0]; if (!outer) continue;
      for (let i = 0; i < outer.length; i += 2) {
        if (outer[i] < minX) minX = outer[i]; if (outer[i] > maxX) maxX = outer[i];
        if (outer[i + 1] < minY) minY = outer[i + 1]; if (outer[i + 1] > maxY) maxY = outer[i + 1];
      }
    }
    return { name: f.name || null, country: f.country || f.name || null, iso2: f.iso2 || null, polygons, bbox: [minX, minY, maxX, maxY] };
  });
}

function findUnit(units, lat, lon) {
  // Some units are cut at the antimeridian and stored beyond +-180, so try the point shifted by a full turn too.
  for (const x of [lon, lon + 360, lon - 360]) {
    for (const u of units) {
      if (x < u.bbox[0] || x > u.bbox[2] || lat < u.bbox[1] || lat > u.bbox[3]) continue;
      if (u.polygons.some((rings) => inPolygon(rings, lat, x))) return u;
    }
  }
  return null;
}

function createDatasets(options = {}) {
  const root = options.root === undefined ? resolveRoot(options.env) : options.root;
  const dir = root ? path.join(root, 'src', 'data', 'local_data') : null;
  const cache = {};
  const load = (key, fn) => {
    if (cache[key] !== undefined) return cache[key];
    try { cache[key] = dir ? fn() : null; } catch { cache[key] = null; }
    return cache[key];
  };
  const admin1 = () => load('admin1', () => loadUnits(path.join(dir, 'natural_earth', 'states_provinces.json')));
  const countries = () => load('countries', () => loadUnits(path.join(dir, 'natural_earth', 'countries.json')));
  const datacenters = () => load('datacenters', () => {
    const out = [];
    for (const line of fs.readFileSync(path.join(dir, 'datacenters', 'datacenters.geojsonl'), 'utf8').split('\n')) {
      if (!line) continue;
      try {
        const f = JSON.parse(line), g = f.geometry || {};
        const ring = g.type === 'Polygon' ? g.coordinates?.[0] : g.type === 'MultiPolygon' ? g.coordinates?.[0]?.[0] : g.type === 'Point' ? [g.coordinates] : null;
        if (!ring?.length) continue;
        const lon = ring.reduce((s, p) => s + p[0], 0) / ring.length, lat = ring.reduce((s, p) => s + p[1], 0) / ring.length;
        if (!validCoord(lat, lon)) continue;
        const tags = f.properties?.tags || {};
        out.push({ lat, lon, operator: tags.operator || tags['operator:short'] || tags.name || null, osmId: f.properties?.osm_id ?? f.id ?? null });
      } catch { /* skip one bad line */ }
    }
    return out;
  });

  return {
    root,
    /** What is actually present (loads lazily; reports false when a file is missing or unreadable). */
    available() { return { godsEye: !!root, regions: !!(admin1() || countries()), datacenters: !!datacenters() }; },
    /** Country and state/province containing a point, or null (ocean, unknown, or datasets missing). */
    region(lat, lon) {
      if (!validCoord(lat, lon)) return null;
      const a = admin1()?.length ? findUnit(admin1(), lat, lon) : null;
      if (a) return { country: a.country, iso2: a.iso2, admin1: a.name, level: 'admin1' };
      const c = countries()?.length ? findUnit(countries(), lat, lon) : null;
      return c ? { country: c.country, iso2: c.iso2, admin1: null, level: 'country' } : null;
    },
    /** Known data centers within maxKm of a point, nearest first. */
    nearestDatacenters(lat, lon, { maxKm = 10, limit = 3 } = {}) {
      const list = datacenters();
      if (!list || !validCoord(lat, lon)) return [];
      const hits = [];
      for (const d of list) { const km = haversineKm(lat, lon, d.lat, d.lon); if (km <= maxKm) hits.push({ operator: d.operator, distanceKm: Math.round(km * 100) / 100, osmId: d.osmId }); }
      return hits.sort((a, b) => a.distanceKm - b.distanceKm).slice(0, limit);
    },
  };
}

module.exports = { createDatasets, resolveRoot, decodeRing };
