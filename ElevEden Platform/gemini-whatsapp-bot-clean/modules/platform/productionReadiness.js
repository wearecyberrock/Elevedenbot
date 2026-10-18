'use strict';

function readinessSnapshot({ hermes, scheduler, whatsapp }) {
  const channels = Object.fromEntries(Object.entries(whatsapp).map(([name, channel]) => [name, {
    required: channel.required === true,
    ready: channel.ready === true,
  }]));
  const checks = {
    hermes: hermes?.healthy === true,
    scheduler: scheduler?.active === true && scheduler?.isLeader === true && scheduler?.totalJobs > 0,
    whatsapp: Object.values(channels).every(channel => !channel.required || channel.ready),
  };
  return {
    status: Object.values(checks).every(Boolean) ? 'ready' : 'degraded',
    checks,
    whatsapp: channels,
    // Runtime readiness does not establish that a model answered a real message.
    inferenceVerified: false,
    timestamp: new Date().toISOString(),
  };
}

// Install before dashboard authentication. Only booleans/status are public:
// no paths, credentials, customer state, process telemetry or provider details.
function installProductionHealth(app, { getHermes, getScheduler, getWhatsApp }) {
  app.get('/health', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ status: 'ok' });
  });
  let pending = null;
  app.get('/ready', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      // Concurrent probes share the expensive backend check, while WhatsApp and
      // scheduler state are read fresh for every response.
      if (!pending) pending = Promise.resolve().then(getHermes).finally(() => { pending = null; });
      const snapshot = readinessSnapshot({
        hermes: await pending,
        scheduler: getScheduler(),
        whatsapp: getWhatsApp(),
      });
      res.status(snapshot.status === 'ready' ? 200 : 503).json(snapshot);
    } catch {
      res.status(503).json({ status: 'degraded', error: 'Readiness probe failed' });
    }
  });
}

module.exports = { readinessSnapshot, installProductionHealth };
