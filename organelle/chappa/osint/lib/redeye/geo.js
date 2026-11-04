'use strict';
// Small geometry helpers. Pure functions, no I/O.

const EARTH_RADIUS_KM = 6371.0088;
const rad = (d) => (d * Math.PI) / 180;

const validCoord = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

function haversineKm(lat1, lon1, lat2, lon2) {
  const dLat = rad(lat2 - lat1), dLon = rad(lon2 - lon1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Even-odd point-in-ring over a flat [x0,y0,x1,y1,...] ring (x = lon, y = lat). */
function inRing(flat, lat, lon) {
  let inside = false;
  const n = flat.length / 2;
  if (n < 3) return false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = flat[2 * i], yi = flat[2 * i + 1], xj = flat[2 * j], yj = flat[2 * j + 1];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Inside an outer ring and outside all of that polygon's holes. `rings` = [outer, ...holes]. */
function inPolygon(rings, lat, lon) {
  if (!rings.length || !inRing(rings[0], lat, lon)) return false;
  for (let i = 1; i < rings.length; i++) if (inRing(rings[i], lat, lon)) return false;
  return true;
}

/**
 * Group points that are close to each other (single link). Each point: { lat, lon, radiusKm }.
 * Two points are linked when their distance is within the larger of their radii. Returns arrays of indexes.
 */
function clusterPoints(points) {
  const parent = points.map((_, i) => i);
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const limit = Math.max(points[i].radiusKm, points[j].radiusKm);
      if (haversineKm(points[i].lat, points[i].lon, points[j].lat, points[j].lon) <= limit) parent[find(i)] = find(j);
    }
  }
  const groups = new Map();
  points.forEach((_, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(i); });
  return [...groups.values()];
}

/** Mean position (fine at city scale) and the farthest member distance from it. */
function centerOf(points) {
  const lat = points.reduce((s, p) => s + p.lat, 0) / points.length;
  // average longitude on the unit circle so points either side of the antimeridian do not cancel
  const x = points.reduce((s, p) => s + Math.cos(rad(p.lon)), 0), y = points.reduce((s, p) => s + Math.sin(rad(p.lon)), 0);
  const lon = (Math.atan2(y, x) * 180) / Math.PI;
  const radiusKm = Math.max(0, ...points.map((p) => haversineKm(lat, lon, p.lat, p.lon)));
  return { lat, lon, radiusKm };
}

/** Largest distance between any two points, in km. */
function maxSpreadKm(points) {
  let max = 0;
  for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) max = Math.max(max, haversineKm(points[i].lat, points[i].lon, points[j].lat, points[j].lon));
  return max;
}

module.exports = { EARTH_RADIUS_KM, validCoord, haversineKm, inRing, inPolygon, clusterPoints, centerOf, maxSpreadKm };
