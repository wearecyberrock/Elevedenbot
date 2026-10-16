'use strict';
const { isFullClient } = require('../../access/policy');
const { createViewerService, PUBLIC_PATH } = require('./service');

function registerViewer(app, options = {}) {
  const env = options.env || process.env;
  const service = createViewerService(options);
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
  app.use(PUBLIC_PATH.slice(0, -1), authorize, (req, res) => {
    if (req.originalUrl.split('?')[0] === PUBLIC_PATH.slice(0, -1) && ['GET', 'HEAD'].includes(req.method)) return res.redirect(308, PUBLIC_PATH + (req.originalUrl.includes('?') ? '?' + req.originalUrl.split('?').slice(1).join('?') : ''));
    return service.proxy(req, res);
  });
  return service;
}
module.exports = { registerViewer };
