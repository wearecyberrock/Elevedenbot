const express = require('express');
const path = require('path');
const qrcode = require('qrcode');
const { InstanceService } = require('./instanceService');

function setupInstances(app, options = {}) {
  const service = options.service || new InstanceService(options);
  const router = express.Router();
  router.use(express.json({ limit: '100kb' }));
  const route = fn => async (req, res) => {
    try { await fn(req, res); }
    catch (error) { res.status(error.message === 'Instance not found' ? 404 : 400).json({ error: error.message }); }
  };
  router.get('/', route((req, res) => res.json({ instances: service.list(), queue: service.gateway.getStatus(), maxActive: service.maxActive })));
  router.get('/scenarios', route((req, res) => res.json({ scenarios: require('../simulation/liveSimulator').SCENARIOS.map(({ id, name, description }) => ({ id, name, description })) })));
  router.post('/', route((req, res) => res.status(201).json(service.create(req.body))));
  router.put('/:id', route((req, res) => res.json(service.update(req.params.id, req.body))));
  router.post('/:id/start', route(async (req, res) => res.json(await service.start(req.params.id))));
  router.post('/:id/stop', route(async (req, res) => res.json(await service.stop(req.params.id))));
  router.post('/:id/pair', route(async (req, res) => { res.set('Cache-Control', 'no-store'); res.json({ code: await service.pair(req.params.id, req.body.phone) }); }));
  router.get('/:id/qr', route(async (req, res) => {
    const entry = service.entry(req.params.id);
    res.set('Cache-Control', 'no-store');
    if (!entry.qr) return res.status(409).json({ error: 'QR is not ready; check the phone status' });
    res.type('png').send(await qrcode.toBuffer(entry.qr, { width: 400, margin: 4, errorCorrectionLevel: 'M' }));
  }));
  router.get('/:id/chats', route((req, res) => {
    const entry = service.entry(req.params.id);
    res.set('Cache-Control', 'no-store');
    res.json({ chats: entry.state.chats, attention: entry.state.attention, profiles: entry.state.profiles, historyStatus: entry.state.historyStatus, deliveries: Object.entries(entry.state.processed).slice(-100).map(([id, value]) => ({ id, ...value })) });
  }));
  router.post('/:id/resume', route((req, res) => { service.resume(req.params.id, String(req.body.chat)); res.json({ ok: true }); }));
  router.post('/:id/import-history', route(async (req, res) => res.json(await service.refreshHistory(req.params.id, String(req.body.chat)))));
  router.patch('/:id/profile', route((req, res) => res.json(service.editProfile(req.params.id, String(req.body.chat), req.body.fields))));
  router.get('/:id/simulations', route((req, res) => res.json({ history: service.learnings(req.params.id) })));
  router.post('/:id/simulations', route(async (req, res) => res.json(await service.simulate(req.params.id, req.body))));
  router.post('/:id/approve-lesson', route((req, res) => res.json(service.approveLesson(req.params.id, String(req.body.simId)))));
  app.use('/api/instances', router);
  app.use('/instances', express.static(path.join(__dirname, 'public')));
  return service;
}
module.exports = { setupInstances };
