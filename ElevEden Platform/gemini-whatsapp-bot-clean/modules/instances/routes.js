const { isFullClient } = require('../access/policy');
const express = require('express');
const path = require('path');
const qrcode = require('qrcode');
const { InstanceService } = require('./instanceService');

function setupInstances(app, options = {}) {
  const service = options.service || new InstanceService(options);
  const router = express.Router();
  app.get('/webhook/whatsapp/:id', (req, res) => {
    try { if (service.cloudVerify(req.params.id, req.query['hub.mode'], req.query['hub.verify_token'])) return res.type('text').send(String(req.query['hub.challenge'] || '')); } catch {}
    res.sendStatus(403);
  });
  app.post('/webhook/whatsapp/:id', express.raw({ type: '*/*', limit: '1mb' }), (req, res) => {
    try { service.receiveCloudWebhook(req.params.id, req.body, req.get('x-hub-signature-256')); res.sendStatus(200); }
    catch (e) { res.sendStatus(e.status === 401 ? 401 : e.message === 'Instance not found' ? 404 : 400); }
  });
  // Logo uploads carry an image, so those two routes bring their own (bigger) body parser.
  const bigBody = /^\/(quick|[^/]+\/logo)$/;
  router.use((req, res, next) => bigBody.test(req.path) ? next() : express.json({ limit: '100kb' })(req, res, next));
  if (options.access) router.use((req,res,next)=>{
    const actor=req.actor,access=options.access;
    if(actor.role==='admin'||isFullClient(actor))return next(); // a client with every business manages all WhatsApp bots
    const id=req.path.split('/')[1];
    if(id&&id!=='scenarios'&&!access.can(actor,id))return res.status(403).json({error:'Business access denied'});
    if(req.method==='POST'&&req.path==='/')return res.status(403).json({error:'Administrator creates business instances'});
    if(actor.role==='staff'&&req.method!=='GET')return res.status(403).json({error:'Owner access required'});
    if(req.path.endsWith('/duplicate') || req.path.endsWith('/approve-lesson') || (req.path.endsWith('/simulations') && req.method !== 'GET'))return res.status(403).json({error:'Administrator access required'});
    if(req.method==='PUT'){
      const config=service.entry(id).config;
      for(const field of ['playbook','promptId','models','provider','verifiedEvidence','credentials','ownerPhone','adminNumbers','phone'])if(field in req.body&&JSON.stringify(req.body[field])!==JSON.stringify(config[field]||(field==='adminNumbers'?[]:'')))return res.status(403).json({error:'Administrator manages playbooks, prompts, phone and API bindings'});
    }
    next();
  });
  const route = fn => async (req, res) => {
    try { await fn(req, res); }
    catch (error) { res.status(error.message === 'Instance not found' ? 404 : 400).json({ error: error.message }); }
  };
  router.get('/', route((req, res) => res.json({ instances: service.list().filter(i=>!options.access||options.access.can(req.actor,i.id)), queue: service.gateway.getStatus(), maxActive: service.maxActive })));
  router.get('/scenarios', route((req, res) => res.json({ scenarios: require('../simulation/liveSimulator').SCENARIOS.map(({ id, name, description }) => ({ id, name, description })) })));
  router.post('/', route((req, res) => res.status(201).json(service.create(req.body))));
  // Instant bot: company form (+ logo) -> configured instance, ready to pair.
  router.post('/quick', express.json({ limit: '5mb' }), route(async (req, res) => {
    if (options.access && req.actor.role !== 'admin' && !isFullClient(req.actor)) return res.status(403).json({ error: 'Administrator creates business instances' });
    res.status(201).json(await service.quickCreate(req.body || {}));
  }));
  router.get('/quick/options', route((req, res) => { const t = require('./botTemplates'); res.json({ industries: Object.entries(t.INDUSTRIES).map(([id, v]) => ({ id, label: v.label })), tones: Object.keys(t.TONES) }); }));
  // Official WhatsApp Business API setup (secrets are write-only; staff and scoped clients can't see them).
  const canManage = req => !options.access || req.actor.role === 'admin' || isFullClient(req.actor);
  router.get('/:id/whatsapp-cloud', route((req, res) => { if (!canManage(req)) return res.status(403).json({ error: 'Administrator access required' }); res.json(service.cloudSetup(req.params.id)); }));
  router.put('/:id/whatsapp-cloud', route((req, res) => { if (!canManage(req)) return res.status(403).json({ error: 'Administrator access required' }); res.json(service.setCloudConnection(req.params.id, req.body || {})); }));
  router.put('/:id/logo', express.json({ limit: '5mb' }), route(async (req, res) => res.json(await service.setLogo(req.params.id, req.body.image))));
  router.get('/:id/logo', route((req, res) => { const png = service.logo(req.params.id); if (!png) return res.status(404).json({ error: 'No logo yet' }); res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).type('jpeg').send(png); }));
  router.post('/:id/brand/apply', route(async (req, res) => res.json(await service.applyBrand(req.params.id))));
  router.get('/:id/customers', route((req, res) => { res.set('Cache-Control', 'no-store'); res.json({ customers: service.customers(req.params.id), sheet: service.sheetStatus(req.params.id) }); }));
  router.get('/:id/customers.csv', route((req, res) => { res.set({ 'Cache-Control': 'no-store', 'Content-Disposition': `attachment; filename="${req.params.id}-customers.csv"`, 'X-Content-Type-Options': 'nosniff' }).type('text/csv').send(service.customersCsv(req.params.id)); }));
  router.get('/:id/sheet', route((req, res) => res.json(service.sheetStatus(req.params.id))));
  router.put('/:id/sheet', route(async (req, res) => res.json(await service.setSheet(req.params.id, req.body))));
  router.post('/:id/sheet/sync', route(async (req, res) => res.json(await service.syncSheet(req.params.id))));
  router.post('/:id/duplicate', route((req, res) => res.status(201).json(service.duplicate(req.params.id, req.body))));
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
