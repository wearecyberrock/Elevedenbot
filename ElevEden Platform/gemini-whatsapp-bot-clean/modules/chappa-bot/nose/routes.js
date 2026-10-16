"use strict";
const express = require("express");
const { NoseService, capabilities } = require("./service");
function registerNoseRoutes(app, options = {}) {
  const service = options.service || new NoseService(options),
    base = "/api/chappa/nose";
  const route = (method, url, fn) =>
    app[method](base + url, express.json({ limit: "8kb" }), (req, res) => {
      try {
        service.actor(req.actor);
        fn(req, res);
      } catch (e) {
        res.status(e.status || 400).json({ error: e.message });
      }
    });
  route("get", "/capabilities", (q, r) =>
    r.json({ schemaVersion: 1, capabilities }),
  );
  route("get", "/cases", (q, r) => r.json({ cases: service.cases(q.actor) }));
  route("get", "/scans", (q, r) =>
    r.json({ scans: service.list(q.actor, q.query) }),
  );
  route("post", "/scans", (q, r) =>
    r.status(202).json({ scan: service.start(q.actor, q.body) }),
  );
  route("post", "/scans/batch", (q, r) =>
    r.status(202).json(service.startBatch(q.actor, q.body)),
  );
  route("get", "/scans/:id", (q, r) =>
    r.json({ scan: service.get(q.actor, q.params.id) }),
  );
  route("post", "/scans/:id/cancel", (q, r) =>
    r.json({ scan: service.cancel(q.actor, q.params.id) }),
  );
  route("get", "/scans/:id/technical", (q, r) =>
    r.json({ artifact: service.artifact(q.actor, q.params.id) }),
  );
  route("get", "/scans/:id/export", (q, r) => {
    const scan = service.get(q.actor, q.params.id);
    r.attachment("nose-" + scan.id + ".json").json({ schemaVersion: 1, scan });
  });
  return { service, close: () => service.close() };
}
module.exports = { registerNoseRoutes };
