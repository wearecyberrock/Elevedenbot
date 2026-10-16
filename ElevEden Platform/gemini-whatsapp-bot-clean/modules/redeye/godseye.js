'use strict';
// Builders for God's Eye View's own formats: views (camera + pins), share links, embed messages and scene
// documents. They mirror src/view/index.js and src/director/document.js of the vendored viewer, and the tests
// feed everything through the viewer's real parsers, so a format change upstream fails the build here.
// God's Eye View is by Bilawal Sidhu (MIT): https://github.com/bilawalsidhu/gods-eye-view
const { validCoord, centerOf, maxSpreadKm } = require('./geo');

const MAX_ANNOTATIONS = 24;          // upstream limit per view
const MAX_ANNOTATION_PARAM_CHARS = 6000;
const COLORS = ['primary', 'amber', 'cyan', 'green', 'red'];
const STYLE_URL = { normal: 'normal', retro: 'crt', surveillance: 'nvg', thermal: 'flir', anime: 'anime', noir: 'noir', snow: 'snow' };
const MAPS = ['photoreal', 'bing-aerial', 'bing-labels', 'esri-imagery', 'osm'];
// Our names for the viewer's layer ids (the viewer silently drops ids it does not know; tests check these exist).
const LAYERS = Object.freeze({
  datacenters: 'local-datacenters', cctv: 'cctv', cables: 'telegeography-submarine-cables', flights: 'flights',
  military: 'military', satellites: 'satellites', earthquakes: 'earthquakes', traffic: 'traffic',
});
const SCENE_DOCUMENT_VERSION = 6;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round = (v, d) => Number(v.toFixed(d));
const clean = (s, max) => String(s ?? '').replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** Camera that frames a set of points: high enough to contain them, close for a single exact position. */
function frame(points) {
  if (!points.length) throw new TypeError('Nothing to frame.');
  if (points.length === 1) {
    const p = points[0];
    return { lat: p.lat, lon: p.lon, altitude_m: p.approximate === false ? 1500 : 60000, heading_deg: 0, pitch_deg: -90 };
  }
  const c = centerOf(points), span = Math.max(maxSpreadKm(points), 1);
  return { lat: c.lat, lon: c.lon, altitude_m: Math.round(clamp(span * 1000 * 1.8, 2000, 20000000)), heading_deg: 0, pitch_deg: -90 };
}

/** One annotation (pin) per point; unplaceable points are dropped, never invented. */
function pinsFor(points) {
  return points.filter((p) => validCoord(p.lat, p.lon)).slice(0, MAX_ANNOTATIONS).map((p) => ({
    type: 'pin', latitude: round(p.lat, 5), longitude: round(p.lon, 5),
    label: clean(p.label, 120) || undefined,
    color: COLORS.includes(p.color) ? p.color : p.approximate === false ? 'green' : 'amber',
  })).map((a) => Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined)));
}

/**
 * A God's Eye view showing the points. Points: { lat, lon, label?, approximate?, color? }.
 * layers: our short names (see LAYERS) or viewer ids. Returns { camera, layers, style, map, follow, annotations }.
 */
function makeView(points, { layers = [], style = null, map = null } = {}) {
  const valid = points.filter((p) => validCoord(p.lat, p.lon));
  if (style !== null && !STYLE_URL[style]) throw new TypeError('Unknown view style: ' + style);
  if (map !== null && !MAPS.includes(map)) throw new TypeError('Unknown view map: ' + map);
  const ids = [...new Set(layers.map((l) => LAYERS[l] || l))];
  const cam = frame(valid);
  return {
    camera: { lat: round(clamp(cam.lat, -90, 90), 4), lon: round(clamp(cam.lon, -180, 180), 4), altitude_m: cam.altitude_m, heading_deg: 0, pitch_deg: -90 },
    layers: ids, style, map, follow: null, annotations: pinsFor(valid),
  };
}

/** The same points as several views of at most 24 pins each (the viewer's limit), nearest-first by input order. */
function makeViews(points, options) {
  const valid = points.filter((p) => validCoord(p.lat, p.lon)), out = [];
  for (let i = 0; i < valid.length; i += MAX_ANNOTATIONS) out.push(makeView(valid.slice(i, i + MAX_ANNOTATIONS), options));
  return out;
}

/** URL hash parameters that restore a view (layers are applied through the embed message, not the link). */
function viewToParams(view) {
  const p = new URLSearchParams({ v: '2', lat: view.camera.lat.toFixed(4), lon: view.camera.lon.toFixed(4), alt: String(view.camera.altitude_m), heading: String(view.camera.heading_deg), pitch: String(view.camera.pitch_deg), roll: '0' });
  if (view.style) p.set('style', STYLE_URL[view.style]);
  if (view.map) p.set('map', view.map);
  if (view.annotations.length) {
    const encoded = JSON.stringify(view.annotations);
    if (encoded.length <= MAX_ANNOTATION_PARAM_CHARS) p.set('an', encoded);
  }
  return p;
}

/** The address that opens the viewer at a view. `base` must be the viewer's own address (never user input). */
function viewUrl(base, view) {
  const u = new URL(base);
  u.hash = viewToParams(view).toString();
  return u.href;
}

/** The message a parent page posts into the embedded viewer (?embed=1) to show a view. */
function embedMessage(view, id) {
  return { type: 'gev:view', id: String(id), view };
}

/** A camera-tour scene document: one shot per point, flying to each in turn. */
function sceneDocument(points, { title = 'Case flythrough', id = 'redeye-case' } = {}) {
  const valid = points.filter((p) => validCoord(p.lat, p.lon)).slice(0, 200);
  const slug = (s) => clean(s, 40).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'place';
  const used = new Set();
  const shots = valid.map((p, i) => {
    let sid = `${String(i + 1).padStart(2, '0')}-${slug(p.label)}`; while (used.has(sid)) sid += '-x'; used.add(sid);
    return {
      id: sid, title: clean(p.label, 120) || `Place ${i + 1}`, durationSec: 5, holdSec: 2,
      camera: { lat: round(p.lat, 5), lon: round(p.lon, 5), alt: p.approximate === false ? 1500 : 60000, heading: 0, pitch: -60, roll: 0 },
      visual: { style: 'normal' }, layers: {},
    };
  });
  return { version: SCENE_DOCUMENT_VERSION, scenes: [{ id: slug(id), title: clean(title, 120), shots }] };
}

module.exports = { MAX_ANNOTATIONS, LAYERS, STYLE_URL, MAPS, SCENE_DOCUMENT_VERSION, frame, makeView, makeViews, viewToParams, viewUrl, embedMessage, sceneDocument };
