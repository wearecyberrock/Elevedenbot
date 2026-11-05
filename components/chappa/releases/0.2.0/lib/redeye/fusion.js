'use strict';
// The fusion step: take a Nose result (schema v1) and add what the offline map data can say about it.
// Pure: the input is never changed. Everything derived here is classified "candidate" with inferred:true,
// because an approximate IP location, a nearby data center or a shared city is a lead, not a fact.
const crypto = require('crypto');
const { createDatasets } = require('./datasets');
const { validCoord, haversineKm, clusterPoints, centerOf, maxSpreadKm } = require('./geo');
const { attribution } = require('./credits');

const SOURCE_REGIONS = 'redeye-natural-earth', SOURCE_DATACENTERS = 'redeye-osm-datacenters', SOURCE_ANALYSIS = 'redeye-analysis';
const stableId = (...parts) => crypto.createHash('sha256').update(parts.join('\0')).digest('hex').slice(0, 24);
const label = (e) => String(e.canonicalValue || e.value || e.id).replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 120);

const DEFAULTS = Object.freeze({
  approximateClusterKm: 25,   // city-level locations: same area
  exactClusterKm: 0.2,        // GPS-level locations: same spot
  hostingKm: 10,              // approximate location this close to a data center: hosting-like hint
  exactHostingKm: 1,          // exact location this close: inside or next to a data center
  conflictKm: 1500,           // one name, addresses this far apart: CDN / anycast
});

const hasGeo = (e) => e && e.geo && validCoord(e.geo.lat, e.geo.lon);
const isApprox = (e) => e.geo.approximate !== false; // unless a source says the position is exact, treat it as approximate

function fuse(result, options = {}) {
  if (!result || !Array.isArray(result.entities)) throw new TypeError('fuse() needs a Nose result with an entities array.');
  const cfg = { ...DEFAULTS, ...(options.thresholds || {}) };
  const ds = options.datasets || createDatasets();
  const now = options.now || new Date().toISOString();
  const available = ds.available();
  const warnings = [];
  if (!available.godsEye) warnings.push("God's Eye datasets were not found, so region and data-center checks were skipped.");

  const located = result.entities.filter(hasGeo);
  const byId = new Map(result.entities.map((e) => [e.id, e]));
  const used = { godsEye: false, naturalEarth: false, osm: false };
  const entities = {}, findings = [];
  const finding = (kind, summary, entityIds, evidenceIds, confidence, limitations) => {
    findings.push({ id: stableId('finding', kind, ...entityIds), kind, classification: 'candidate', inferred: true, summary, entityIds, evidenceIds, confidence, limitations });
  };

  // F2: region + data-center proximity for every located entity.
  for (const e of located) {
    const { lat, lon } = e.geo, approx = isApprox(e), info = (entities[e.id] = { region: null, datacenters: [], clusterId: null });
    const region = available.regions ? ds.region(lat, lon) : null;
    if (region) {
      info.region = region; used.naturalEarth = used.godsEye = true;
      const claimed = String(e.geo.countryCode || '').toUpperCase();
      if (claimed && region.iso2 && claimed !== region.iso2) {
        finding('geo_country_mismatch', `${label(e)}: the source says ${claimed}, but its coordinates fall in ${region.country} (${region.iso2}).`, [e.id], [e.geo.sourceId, SOURCE_REGIONS].filter(Boolean), 'low',
          'Coordinates may be rounded, on a border or wrong; the boundary data is coarse near coastlines.');
      }
    }
    if (available.datacenters) {
      const near = ds.nearestDatacenters(lat, lon, { maxKm: approx ? cfg.hostingKm : cfg.exactHostingKm, limit: 3 });
      if (near.length) {
        info.datacenters = near; used.osm = used.godsEye = true;
        const names = [...new Set(near.map((d) => d.operator).filter(Boolean))].slice(0, 3).join(', ') || 'unnamed facilities';
        finding('hosting_hint', approx
          ? `${label(e)}: its approximate location is within ${near[0].distanceKm} km of known data centers (${names}). The address may be hosted rather than a home or office.`
          : `${label(e)}: its exact position is within ${near[0].distanceKm} km of known data centers (${names}).`,
        [e.id], [e.geo.sourceId, SOURCE_DATACENTERS].filter(Boolean), 'low',
        'IP geolocation is city-level at best, and data centers cluster in the same suburbs as ordinary buildings. This is a hint, not a hosting verdict.');
      }
    }
  }

  // F3a: clusters of located entities that sit in the same place.
  const clusters = [];
  const pts = located.map((e) => ({ lat: e.geo.lat, lon: e.geo.lon, radiusKm: isApprox(e) ? cfg.approximateClusterKm : cfg.exactClusterKm }));
  for (const group of clusterPoints(pts)) {
    if (group.length < 2) continue;
    const members = group.map((i) => located[i]);
    const c = centerOf(group.map((i) => pts[i]));
    const id = stableId('cluster', ...members.map((m) => m.id).sort());
    clusters.push({ id, memberIds: members.map((m) => m.id), center: { lat: c.lat, lon: c.lon }, radiusKm: Math.round(c.radiusKm * 100) / 100 });
    for (const m of members) entities[m.id].clusterId = id;
    finding('geo_cluster', `${members.length} entities share a location (within ${Math.max(1, Math.round(c.radiusKm))} km): ${members.slice(0, 4).map(label).join(', ')}${members.length > 4 ? ` and ${members.length - 4} more` : ''}.`,
      members.map((m) => m.id), [...new Set(members.map((m) => m.geo.sourceId).filter(Boolean))], 'low',
      'Sharing a location can be a coincidence, a shared network provider or an imprecise lookup.');
  }

  // F3b: one name, addresses on different continents = CDN or anycast, so the pins do not locate the owner.
  const resolved = new Map();
  for (const rel of result.relationships || []) {
    if (!/^(resolves_to|has_address|a_record|aaaa_record)$/.test(rel.relation || '')) continue;
    const to = byId.get(rel.toEntityId);
    if (!hasGeo(to)) continue;
    if (!resolved.has(rel.fromEntityId)) resolved.set(rel.fromEntityId, new Map());
    resolved.get(rel.fromEntityId).set(to.id, to);
  }
  for (const [fromId, targets] of resolved) {
    const list = [...targets.values()];
    if (list.length < 2) continue;
    const spread = maxSpreadKm(list.map((t) => t.geo));
    if (spread > cfg.conflictKm) {
      const from = byId.get(fromId);
      finding('geo_conflict', `${from ? label(from) : fromId} resolves to ${list.length} addresses up to ${Math.round(spread)} km apart. That pattern is typical of a CDN or anycast network, so these locations do not show where its owner is.`,
        [fromId, ...list.map((t) => t.id)], [...new Set(list.map((t) => t.geo.sourceId).filter(Boolean))], 'medium',
        'Only addresses seen in this scan are compared; the owner may still be near one of them.');
    }
  }

  const sources = [];
  if (used.naturalEarth) sources.push({ id: SOURCE_REGIONS, module: 'redeye', name: 'Natural Earth boundaries (bundled with God\'s Eye View)', url: 'https://www.naturalearthdata.com/', observedAt: now, status: 'completed' });
  if (used.osm) sources.push({ id: SOURCE_DATACENTERS, module: 'redeye', name: 'OpenStreetMap data centers (bundled with God\'s Eye View)', url: 'https://www.openstreetmap.org/copyright', observedAt: now, status: 'completed' });
  if (findings.length) sources.push({ id: SOURCE_ANALYSIS, module: 'redeye', name: 'God\'s Red Eye cross-checks', observedAt: now, status: 'completed' });
  const analysisFindings = findings.map((f) => ({ ...f, evidenceIds: [...new Set([...f.evidenceIds, SOURCE_ANALYSIS])] }));

  return {
    version: 1,
    engine: { name: "God's Red Eye", basedOn: "God's Eye View by Bilawal Sidhu (MIT)" },
    generatedAt: now,
    datasets: available,
    stats: { entities: result.entities.length, located: located.length, unlocated: result.entities.length - located.length, clusters: clusters.length, findings: analysisFindings.length },
    entities, clusters, findings: analysisFindings, sources,
    attribution: attribution(used),
    warnings,
  };
}

module.exports = { fuse, DEFAULTS, hasGeo, isApprox, label, stableId, haversineKm };
