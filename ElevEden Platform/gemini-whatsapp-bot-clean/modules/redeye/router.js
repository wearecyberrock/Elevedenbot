'use strict';
// Optional HTTP surface. The host app mounts it behind its own login and supplies loadResult(req, id), which
// returns the Nose result for a case or throws an error with a `status` (403 not yours, 404 unknown). That keeps
// case ownership and permissions where they already live; this router never stores or lists cases.
const express = require('express');
const { fuse } = require('./fusion');
const { makeViews, embedMessage, viewToParams, sceneDocument } = require('./godseye');
const { toPoints, toGeoJSON, toMarkdown } = require('./export');

const ID = /^[A-Za-z0-9_-]{1,64}$/;

function createRouter({ loadResult, viewerBase = '/chappa/viewer/', datasets, fuseOptions = {} } = {}) {
  if (typeof loadResult !== 'function') throw new TypeError('createRouter needs loadResult(req, id).');
  if (!viewerBase.endsWith('/') || !/^(\/(?!\/)|https?:\/\/)[^?#\s]*$/.test(viewerBase)) throw new TypeError('viewerBase must be a path or http(s) address ending in / with no query or fragment.');
  const router = express.Router();
  router.use((req, res, next) => { res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); next(); });

  const handler = (build) => async (req, res) => {
    if (!ID.test(req.params.id)) return res.status(400).json({ error: 'Invalid case id.' });
    try {
      const result = await loadResult(req, req.params.id);
      if (!result) return res.status(404).json({ error: 'Case not found.' });
      const fusion = fuse(result, { datasets, ...fuseOptions });
      return build(result, fusion, req, res);
    } catch (e) {
      const status = Number.isInteger(e?.status) && e.status >= 400 && e.status < 600 ? e.status : 500;
      return res.status(status).json({ error: status === 500 ? 'Could not build the fusion for this case.' : String(e.message || 'Request failed.').slice(0, 200) });
    }
  };

  router.get('/:id/fusion', handler((result, fusion, req, res) => res.json(fusion)));
  router.get('/:id/geojson', handler((result, fusion, req, res) => res.type('application/geo+json').send(JSON.stringify(toGeoJSON(result, fusion)))));
  router.get('/:id/view', handler((result, fusion, req, res) => {
    const layers = String(req.query.layers || '').split(',').filter(Boolean).slice(0, 8);
    const views = makeViews(toPoints(result, fusion), { layers });
    // viewerBase is configuration, never request input. Layers travel in the embed message; the link carries camera and pins.
    res.json({ views: views.map((view, i) => ({ view, message: embedMessage(view, `${req.params.id}-${i}`), url: viewerBase + '#' + viewToParams(view), embedUrl: viewerBase + '?embed=1#' + viewToParams(view) })), attribution: fusion.attribution });
  }));
  router.get('/:id/scene.json', handler((result, fusion, req, res) => {
    res.set('Content-Disposition', 'attachment; filename="case-flythrough.json"');
    res.type('application/json').send(JSON.stringify(sceneDocument(toPoints(result, fusion), { title: `Case flythrough: ${result.target?.value || ''}` })));
  }));
  router.get('/:id/report.md', handler((result, fusion, req, res) => {
    res.set('Content-Disposition', 'attachment; filename="report.md"');
    res.type('text/markdown; charset=utf-8').send(toMarkdown(result, fusion, { title: `Investigation: ${result.target?.value || ''}`, authorization: result.authorization || result.scope?.statement || '' }));
  }));
  return router;
}

module.exports = { createRouter };
