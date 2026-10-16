'use strict';
const fs = require('fs');
const path = require('path');
const express = require('express');
const { isFullClient } = require('../../access/policy');
const { createViewerService, PUBLIC_PATH } = require('./service');

/**
 * Serves God's Eye View's built files (options.staticDir) at /chappa/viewer/ behind the same login. Nothing else
 * has to run: no child process, port, health probe or install on the server. Returns a service with the same
 * status/boot/stop surface as the proxy transport, so the Nose UI does not care which one is in use.
 */
function staticViewerService(staticDir) {
  const status = {
    configured: true, running: true, serviceReachable: true, rendererReady: false, bridgeAvailable: true,
    state: 'reachable', code: 'static_build', url: PUBLIC_PATH + 'index.html',
    reason: "God's Eye View is served by ElevEden from its built files.", canStart: false, canStop: false, managed: false,
  };
  return {
    staticDir,
    status: async () => ({ ...status }),
    boot: async () => ({ ...status, success: true }),
    stop: async () => ({ ...status, success: false, stopped: false, reason: "The built viewer is part of ElevEden; there is no separate process to stop." }),
    proxy: (req, res) => res.status(404).json({ error: 'Not part of the God\'s Eye build.' }),
    close() {},
  };
}

function registerViewer(app, options = {}) {
  const env = options.env || process.env;
  const staticDir = options.staticDir && fs.existsSync(path.join(options.staticDir, 'index.html')) ? options.staticDir : null;
  const service = staticDir ? staticViewerService(staticDir) : createViewerService(options);
  // /chappa/* alone is less restricted than /api/godeye/*. Apply the same
  // operator policy to every asset, including direct proxy requests.
  function authorize(req, res, next) {
    res.set('Cache-Control', 'no-store');
    if (!req.actor) return res.status(401).json({ error: 'Login required' });
    if (req.actor.role !== 'admin' && !(env.CLIENT_SHELL_ACCESS === 'true' && isFullClient(req.actor))) return res.status(403).json({ error: 'Administrator access required' });
    next();
  }
  app.get('/api/godeye/status', authorize, async (req, res) => res.json(await service.status()));
  app.post('/api/godeye/boot', authorize, async (req, res) => { const result = await service.boot(); res.status(result.success ? 200 : 503).json(result); });
  app.post('/api/godeye/stop', authorize, async (req, res) => { const result = await service.stop(); res.status(result.success ? 200 : 409).json(result); });
  const toSlash = (req, res, next) => {
    if (req.originalUrl.split('?')[0] === PUBLIC_PATH.slice(0, -1) && ['GET', 'HEAD'].includes(req.method)) return res.redirect(308, PUBLIC_PATH + (req.originalUrl.includes('?') ? '?' + req.originalUrl.split('?').slice(1).join('?') : ''));
    next();
  };
  if (staticDir) {
    // Pages are never cached (they carry the embed switch); the large Cesium/asset files are cached privately.
    const files = express.static(staticDir, {
      index: 'index.html', dotfiles: 'ignore', redirect: false,
      setHeaders(res, file) {
        res.setHeader('Cache-Control', /\.html?$/i.test(file) ? 'no-store' : 'private, max-age=86400');
        res.setHeader('X-Content-Type-Options', 'nosniff');
      },
    });
    app.use(PUBLIC_PATH.slice(0, -1), authorize, toSlash, (req, res, next) => (['GET', 'HEAD'].includes(req.method) ? files(req, res, next) : res.status(405).set('Allow', 'GET, HEAD').json({ error: 'The built viewer is read-only.' })), (req, res) => res.status(404).json({ error: 'Not part of the God\'s Eye build.' }));
    return service;
  }
  app.use(PUBLIC_PATH.slice(0, -1), authorize, toSlash, (req, res) => service.proxy(req, res));
  return service;
}
module.exports = { registerViewer };
