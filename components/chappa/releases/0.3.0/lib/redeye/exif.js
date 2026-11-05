'use strict';
// EXIF reader for JPEG files: camera, software, time taken and GPS position. No dependencies.
// Photos come from unknown sources, so every read is bounds-checked, sizes are capped and a bad file can only
// produce warnings, never an exception or a huge allocation.
const crypto = require('crypto');
const { validCoord } = require('./geo');

const MAX_SEGMENTS = 64, MAX_ENTRIES = 512, MAX_TEXT = 256;
const stableId = (...parts) => crypto.createHash('sha256').update(parts.join('\0')).digest('hex').slice(0, 24);

class Reader {
  constructor(buf, base, little) { this.b = buf; this.base = base; this.le = little; }
  u16(o) { const p = this.base + o; if (o < 0 || p + 2 > this.b.length) throw new RangeError('read past end'); return this.le ? this.b.readUInt16LE(p) : this.b.readUInt16BE(p); }
  u32(o) { const p = this.base + o; if (o < 0 || p + 4 > this.b.length) throw new RangeError('read past end'); return this.le ? this.b.readUInt32LE(p) : this.b.readUInt32BE(p); }
}

const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1 };

/** Entries of one IFD as { tag, type, count, valueOffset(rel. to TIFF start) }. */
function readIfd(r, offset) {
  const n = Math.min(r.u16(offset), MAX_ENTRIES), out = [];
  for (let i = 0; i < n; i++) {
    const at = offset + 2 + i * 12;
    const tag = r.u16(at), type = r.u16(at + 2), count = r.u32(at + 4);
    const size = (TYPE_SIZE[type] || 0) * count;
    out.push({ tag, type, count, at: size <= 4 ? at + 8 : r.u32(at + 8), size });
  }
  return out;
}

function value(r, e) {
  if (!TYPE_SIZE[e.type] || e.size > 1024) return null;
  if (e.type === 2) {
    const len = Math.min(e.count, MAX_TEXT); let s = '';
    for (let i = 0; i < len; i++) { const c = r.b[r.base + e.at + i]; if (r.base + e.at + i >= r.b.length || c === 0) break; s += String.fromCharCode(c); }
    return s.trim();
  }
  const out = [];
  for (let i = 0; i < Math.min(e.count, 6); i++) {
    if (e.type === 3) out.push(r.u16(e.at + i * 2));
    else if (e.type === 4) out.push(r.u32(e.at + i * 4));
    else if (e.type === 5) { const den = r.u32(e.at + i * 8 + 4); out.push(den ? r.u32(e.at + i * 8) / den : NaN); }
    else if (e.type === 1 || e.type === 7) out.push(r.b[r.base + e.at + i]);
  }
  return out;
}

const dms = (v) => (Array.isArray(v) && v.length === 3 && v.every(Number.isFinite) ? v[0] + v[1] / 60 + v[2] / 3600 : NaN);

function findExifSegment(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let p = 2;
  for (let seg = 0; seg < MAX_SEGMENTS && p + 4 <= buf.length; seg++) {
    if (buf[p] !== 0xff) return null;
    const marker = buf[p + 1];
    if (marker === 0xda || marker === 0xd9) return null; // image data starts: no EXIF before it
    const len = buf.readUInt16BE(p + 2);
    if (len < 2 || p + 2 + len > buf.length) return null;
    if (marker === 0xe1 && buf.toString('latin1', p + 4, p + 10) === 'Exif\0\0') return p + 10;
    p += 2 + len;
  }
  return null;
}

/**
 * Read EXIF from a JPEG buffer.
 * @returns {{found:boolean, camera:{make:?string,model:?string,software:?string}, takenAtLocal:?string,
 *            gpsTimeUtc:?string, gps:?{lat:number,lon:number,altitudeM:?number}, warnings:string[]}}
 */
function parseExif(input) {
  const out = { found: false, camera: { make: null, model: null, software: null }, takenAtLocal: null, gpsTimeUtc: null, gps: null, warnings: [] };
  const buf = Buffer.isBuffer(input) ? input : null;
  if (!buf) { out.warnings.push('Not a file buffer.'); return out; }
  const start = findExifSegment(buf);
  if (start === null) { out.warnings.push('No EXIF data found (not a JPEG, or the metadata was removed).'); return out; }
  try {
    const order = buf.toString('latin1', start, start + 2);
    if (order !== 'II' && order !== 'MM') throw new RangeError('bad byte order');
    const r = new Reader(buf, start, order === 'II');
    if (r.u16(2) !== 42) throw new RangeError('bad TIFF header');
    const ifd0 = readIfd(r, r.u32(4)), get = (list, tag) => list.find((e) => e.tag === tag);
    out.found = true;
    for (const [key, tag] of [['make', 0x010f], ['model', 0x0110], ['software', 0x0131]]) { const e = get(ifd0, tag); if (e) out.camera[key] = value(r, e) || null; }
    const exifPtr = get(ifd0, 0x8769);
    if (exifPtr) {
      const sub = readIfd(r, r.u32(exifPtr.at));
      const d = get(sub, 0x9003) || get(sub, 0x9004);
      if (d) { const t = value(r, d); if (/^\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2}$/.test(t || '')) out.takenAtLocal = t.replace(':', '-').replace(':', '-').replace(' ', 'T'); }
    }
    const gpsPtr = get(ifd0, 0x8825);
    if (gpsPtr) {
      const g = readIfd(r, r.u32(gpsPtr.at)), pick = (tag) => { const e = get(g, tag); return e ? value(r, e) : null; };
      const latRef = pick(1), lonRef = pick(3), lat = dms(pick(2)), lon = dms(pick(4));
      if (Number.isFinite(lat) && Number.isFinite(lon) && /^[NS]/i.test(latRef || '') && /^[EW]/i.test(lonRef || '')) {
        const la = /^S/i.test(latRef) ? -lat : lat, lo = /^W/i.test(lonRef) ? -lon : lon;
        if (!validCoord(la, lo)) out.warnings.push('GPS coordinates are out of range and were ignored.');
        else if (la === 0 && lo === 0) out.warnings.push('GPS position is exactly 0, 0, which cameras write when there is no GPS fix. It was not used as a location.');
        else {
          const alt = pick(6), ref = pick(5);
          out.gps = { lat: la, lon: lo, altitudeM: Array.isArray(alt) && Number.isFinite(alt[0]) ? (ref && ref[0] === 1 ? -alt[0] : alt[0]) : null };
        }
      } else if (g.length) out.warnings.push('GPS block present but incomplete.');
      const date = pick(29), time = pick(7);
      if (/^\d{4}:\d{2}:\d{2}$/.test(date || '') && Array.isArray(time) && time.length === 3 && time.every(Number.isFinite)) {
        const p = (n) => String(Math.floor(n)).padStart(2, '0');
        out.gpsTimeUtc = date.replace(/:/g, '-') + 'T' + p(time[0]) + ':' + p(time[1]) + ':' + p(time[2]) + 'Z';
      }
    }
    if (!out.gps && !out.warnings.length) out.warnings.push('No GPS position in this file.');
  } catch (e) {
    out.warnings.push('The EXIF block is damaged or truncated (' + (e instanceof RangeError ? e.message : 'unreadable') + '); partial results only.');
  }
  return out;
}

/**
 * Nose-style pieces for a photo: one source, one file entity (located when GPS exists), findings.
 * Metadata can be edited or stripped, so findings say what the file claims, not where it was really taken.
 */
function exifToFragment(parsed, { name = 'photo', sha256 = '', observedAt = new Date().toISOString() } = {}) {
  const sourceId = stableId('source', 'exif', name, sha256);
  const label = String(name).replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 200);
  const entity = { id: stableId('entity', 'file', sha256 || label), type: 'file', value: label, canonicalValue: label, evidenceIds: [sourceId] };
  const findings = [];
  const limits = 'Metadata can be edited, copied from another file or removed. It shows what the file claims, not proof of where or when it was taken.';
  if (parsed.gps) {
    entity.geo = { lat: parsed.gps.lat, lon: parsed.gps.lon, accuracy: null, method: 'exif-gps', sourceId, approximate: false };
    findings.push({ id: stableId('finding', 'exif-gps', entity.id), kind: 'exif_location', classification: 'observed', summary: `Photo metadata records a GPS position (${parsed.gps.lat.toFixed(5)}, ${parsed.gps.lon.toFixed(5)}).`, entityIds: [entity.id], evidenceIds: [sourceId], confidence: 'medium', limitations: limits });
  }
  const cam = [parsed.camera.make, parsed.camera.model].filter(Boolean).join(' ');
  if (cam || parsed.takenAtLocal || parsed.camera.software) {
    const bits = [cam && `camera ${cam}`, parsed.camera.software && `software ${parsed.camera.software}`, parsed.takenAtLocal && `taken ${parsed.takenAtLocal} (camera clock, no time zone)`].filter(Boolean);
    findings.push({ id: stableId('finding', 'exif-device', entity.id), kind: 'exif_device', classification: 'observed', summary: 'Photo metadata: ' + bits.join('; ') + '.', entityIds: [entity.id], evidenceIds: [sourceId], confidence: 'medium', limitations: limits });
  }
  return { sources: [{ id: sourceId, module: 'exif', name: 'EXIF metadata', observedAt, status: parsed.found ? 'completed' : 'unavailable', ...(parsed.found ? {} : { error: parsed.warnings[0] }) }], entities: [entity], findings, warnings: parsed.warnings };
}

module.exports = { parseExif, exifToFragment };
