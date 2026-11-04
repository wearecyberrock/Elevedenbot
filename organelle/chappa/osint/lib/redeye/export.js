'use strict';
// Exports of a fused case: GeoJSON (any map), CSV (spreadsheets) and a Markdown report.
// Entity values come from scanned targets (domains, profile names, file names), i.e. text an outsider controls,
// so CSV cells are protected against spreadsheet formulas and Markdown text is escaped.
const { LINES } = require('./credits');
const { hasGeo, isApprox, label } = require('./fusion');

const located = (result) => (result.entities || []).filter(hasGeo);
const pointOf = (e, fusion) => {
  const info = fusion?.entities?.[e.id] || {};
  return { id: e.id, type: e.type, label: label(e), lat: e.geo.lat, lon: e.geo.lon, approximate: isApprox(e), method: e.geo.method || null, country: info.region?.country || null, admin1: info.region?.admin1 || null, clusterId: info.clusterId || null };
};

/** Points for views and tours, with the colour that tells the reader what to trust. */
function toPoints(result, fusion) {
  const conflict = new Set((fusion?.findings || []).filter((f) => f.kind === 'geo_conflict').flatMap((f) => f.entityIds));
  return located(result).map((e) => ({ ...pointOf(e, fusion), color: conflict.has(e.id) ? 'red' : isApprox(e) ? 'amber' : 'green' }));
}

function toGeoJSON(result, fusion) {
  return {
    type: 'FeatureCollection',
    attribution: fusion?.attribution || [],
    features: located(result).map((e) => {
      const p = pointOf(e, fusion);
      return { type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: { id: p.id, type: p.type, label: p.label, approximate: p.approximate, method: p.method, country: p.country, admin1: p.admin1, cluster: p.clusterId } };
    }),
  };
}

const FORMULA = /^[=+\-@\t\r]/;
function csvCell(v) {
  let s = v === null || v === undefined ? '' : String(v).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, ' ');
  if (FORMULA.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function toCSV(result, fusion) {
  const head = ['id', 'type', 'value', 'lat', 'lon', 'approximate', 'method', 'country', 'region', 'cluster'];
  const rows = (result.entities || []).map((e) => {
    const p = hasGeo(e) ? pointOf(e, fusion) : null;
    return [e.id, e.type, label(e), p?.lat ?? '', p?.lon ?? '', p ? p.approximate : '', p?.method ?? '', p?.country ?? '', p?.admin1 ?? '', p?.clusterId ?? ''];
  });
  return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

const md = (s, max = 200) => String(s ?? '').replace(/[\x00-\x1f\x7f]+/g, ' ').slice(0, max).replace(/[\\`*_{}\[\]<>#|!~]/g, '\\$&').trim();

/**
 * Case report. `authorization` is the scope statement (who allowed this and why); a report without one says so
 * on its first lines, because an unscoped investigation should be visible as such.
 */
function toMarkdown(result, fusion, { title = 'Investigation report', authorization = '', analyst = '', generatedAt = new Date().toISOString() } = {}) {
  const out = [];
  out.push(`# ${md(title, 120)}`, '');
  out.push(`Target: **${md(result.target?.value || 'unknown')}** (${md(result.target?.kind || 'unknown', 40)})  `);
  out.push(`Generated: ${md(generatedAt, 40)}${analyst ? `  \nPrepared by: ${md(analyst, 80)}` : ''}`, '');
  out.push(authorization.trim() ? `**Authorization / scope:** ${md(authorization, 500)}` : '> **Authorization / scope: NOT RECORDED.** Do not rely on this report until the authority for this investigation is written down.', '');

  const sources = new Map((result.sources || []).concat(fusion?.sources || []).map((s) => [s.id, s]));
  out.push('## Findings', '');
  const groups = [['observed', 'Observed (what a source returned)'], ['candidate', 'Candidates and cross-checks (leads, not facts)'], ['reference', 'References (links to follow)']];
  const all = (result.findings || []).concat(fusion?.findings || []);
  for (const [cls, heading] of groups) {
    const list = all.filter((f) => f.classification === cls);
    if (!list.length) continue;
    out.push(`### ${heading}`, '');
    for (const f of list) {
      const ev = (f.evidenceIds || []).map((id) => sources.get(id)?.name || id).map((s) => md(s, 80)).join('; ');
      out.push(`- ${md(f.summary, 400)}${f.inferred ? ' *(inferred)*' : ''}${f.confidence ? ` Confidence: ${md(f.confidence, 20)}.` : ''}${ev ? ` Sources: ${ev}.` : ''}${f.limitations ? ` Limits: ${md(f.limitations, 300)}` : ''}`);
    }
    out.push('');
  }
  if (!all.length) out.push('No findings were recorded.', '');

  const pts = located(result);
  out.push('## Located entities', '');
  if (!pts.length) out.push('None of the entities in this case has a position.', '');
  else {
    out.push('| Entity | Type | Position | Precision | Region |', '|---|---|---|---|---|');
    for (const e of pts) {
      const p = pointOf(e, fusion);
      out.push(`| ${md(p.label, 80)} | ${md(p.type, 20)} | ${p.lat.toFixed(4)}, ${p.lon.toFixed(4)} | ${p.approximate ? 'approximate' : 'exact'} | ${md([p.admin1, p.country].filter(Boolean).join(', ') || 'unknown', 80)} |`);
    }
    out.push('');
  }
  const unlocated = (result.entities || []).length - pts.length;
  if (unlocated > 0) out.push(`${unlocated} other entit${unlocated === 1 ? 'y has' : 'ies have'} no position and are not shown on any map.`, '');

  if (fusion?.warnings?.length) out.push('## Warnings', '', ...fusion.warnings.map((w) => `- ${md(w, 300)}`), '');
  out.push('## Credits', '');
  const credits = fusion?.attribution?.length ? fusion.attribution : [LINES.godsEye];
  for (const line of credits) out.push(`- ${md(line, 400)}`);
  out.push('', "*Produced with God's Red Eye. Locations from IP addresses are approximate. This report states what sources returned and what was inferred; it does not verify anyone's identity.*", '');
  return out.join('\n');
}

module.exports = { toPoints, toGeoJSON, toCSV, toMarkdown, csvCell, md };
