"use strict";
const express = require("express"),
  path = require("path");
const { assert, digest, id, finite, integer } = require("./contracts");
const { publicBot, canExecuteTool } = require("../access/policy");
const publicJob = (job) => {
  const { contextInstructions, ...visible } = job;
  return visible;
};
function installPlatformRoutes(app, runtime, { sync = () => {} } = {}) {
  const router = express.Router();
  router.use(express.json({ limit: "32mb" }));
  const wrap = (fn) => async (req, res) => {
    try {
      await sync();
      await fn(req, res);
    } catch (error) {
      res.status(error.status || 400).json({
        error: error.code ? error.message : "Platform operation failed.",
        code: error.code || "operation_failed",
      });
    }
  };
  const admin = (req) =>
    assert(
      req.actor.role === "admin",
      "admin_required",
      "Administrator access required.",
      403,
    );
  router.get(
    "/catalogue",
    wrap((req, res) => {
      const catalogue = runtime.registry.catalogue();
      const {botReadiness,toolReadiness}=require("../catalog/readiness");
      const visible = catalogue.bots.map(b => ({...publicBot(b, req.actor), readiness:botReadiness(runtime,b)}));
      res.json({
        bots: visible,
        providers: req.actor.role === "admin" ? runtime.router.status() : [],
        providerDefinitions:
          req.actor.role === "admin" ? catalogue.providers : [],
        tools: catalogue.tools.map(t => ({ ...t, category:"software_tool", readiness:toolReadiness(runtime.registry.tools.get(t.id)), accessible: t.adminOnly ? req.actor.role === "admin" : visible.some(b => b.enabled && b.accessible && canExecuteTool(req.actor, b, t.id)) })),
        adapters: req.actor.role === "admin" ? catalogue.adapters : [],
        version: require("../../package.json").version,
      });
    }),
  );
  router.get(
    "/status",
    wrap((req, res) => res.json(runtime.status(req.actor))),
  );
  router.get(
    "/jobs",
    wrap((req, res) =>
      res.json({ jobs: runtime.jobs(req.actor).map(publicJob) }),
    ),
  );
  router.get(
    "/jobs/:jobId",
    wrap((req, res) =>
      res.json(publicJob(runtime.getJob(req.actor, req.params.jobId))),
    ),
  );
  router.post(
    "/jobs",
    wrap((req, res) => {
      const raw = req.body;
      const options = raw.options || {};
      const request = {
        botId: raw.botId,
        capability: raw.capability,
        input: raw.input,
        steps: raw.steps,
        idempotencyKey: raw.idempotencyKey,
        options: {
          budgetUsd: options.budgetUsd,
          maxOutputTokens: options.maxOutputTokens,
          cacheTtlMs: options.cacheTtlMs,
          prefer: options.prefer,
          json: options.json,
          planning: options.planning,
          parallelSteps: options.parallelSteps,
          minQuality: options.minQuality,
        },
      };
      res.status(202).json(publicJob(runtime.submit(req.actor, request)));
    }),
  );
  router.post(
    "/jobs/:jobId/cancel",
    wrap((req, res) => res.json(runtime.cancel(req.actor, req.params.jobId))),
  );
  router.get(
    "/artifacts/:artifactId",
    wrap((req, res) => {
      const { meta, data } = runtime.artifacts.read(req.params.artifactId);
      assert(
        runtime.can(req.actor, meta.tenant),
        "not_found",
        "Artifact not found.",
        404,
      );
      res.set("X-Content-Type-Options", "nosniff");
      res.set(
        "Content-Disposition",
        'attachment; filename="' + meta.name + '"',
      );
      res.type(meta.mime).send(data);
    }),
  );
  router.put(
    "/bots/:botId",
    wrap((req, res) => {
      admin(req);
      const current = runtime.registry.bots.get(req.params.botId);
      if (current && req.params.botId.startsWith("business:")) {
        const managed = [
          "name",
          "tenant",
          "instructions",
          "dailyBudgetUsd",
          "workspace",
          "cacheTtlMs",
          "version",
        ];
        assert(
          managed.every(
            (key) =>
              !Object.hasOwn(req.body, key) ||
              digest(req.body[key]) === digest(current[key]),
          ),
          "business_settings",
          "Edit business facts, identity and daily budget in the business settings.",
          409,
        );
      }
      const bot = runtime.registry.registerBot({
        ...(current || {}),
        ...req.body,
        id: req.params.botId,
      });
      res.json(bot);
    }),
  );
  router.put(
    "/providers/:providerId",
    wrap((req, res) => {
      admin(req);
      assert(
        !/^business:[^:]+:/.test(req.params.providerId),
        "business_settings",
        "Generated business pools come from business settings. Create a separate provider ID and assign it to the bot.",
        409,
      );
      res.json(
        runtime.registry.registerProvider({
          ...req.body,
          id: req.params.providerId,
        }),
      );
    }),
  );
  router.put(
    "/grants",
    wrap((req, res) => {
      admin(req);
      const from = runtime.registry.bot(req.body.from),
        to = runtime.registry.bot(req.body.to);
      const capabilities = (req.body.capabilities || []).map(id);
      assert(
        capabilities.length &&
          capabilities.every((c) => to.capabilities.includes(c)),
        "invalid_grant",
        "Select supported target capabilities.",
      );
      const fields = (req.body.fields || ["text"]).map(String);
      assert(
        fields.length &&
          fields.every((f) =>
            ["text", "expression", "attachments", "durationSeconds"].includes(
              f,
            ),
          ),
        "invalid_grant",
        "Share only text, expressions, attachments or audio duration.",
      );
      const grant = {
        from: from.id,
        to: to.id,
        capabilities,
        fields,
        enabled: req.body.enabled === true,
        allowBilling: req.body.allowBilling === true,
      };
      runtime.store.put("grants", digest({ from: from.id, to: to.id }), grant);
      res.json(grant);
    }),
  );
  router.get(
    "/grants",
    wrap((req, res) => {
      admin(req);
      res.json({ grants: runtime.store.list("grants") });
    }),
  );
  router.put(
    "/settings",
    wrap((req, res) => {
      admin(req);
      const current = runtime.configure;
      const next = {
        dailyBudgetUsd: finite(req.body.dailyBudgetUsd, current.dailyBudgetUsd),
        tenantBudgetUsd: finite(
          req.body.tenantBudgetUsd,
          current.tenantBudgetUsd,
        ),
        maxConcurrent: integer(
          req.body.maxConcurrent,
          current.maxConcurrent,
          1,
          32,
        ),
        paused: runtime.paused,
      };
      runtime.store.put("settings", "platform", next);
      runtime.configure = next;
      runtime.budget.globalLimit = next.dailyBudgetUsd;
      runtime.budget.tenantLimit = next.tenantBudgetUsd;
      runtime.maxConcurrent = next.maxConcurrent;
      runtime.drain();
      res.json(next);
    }),
  );
  router.put(
    "/pause",
    wrap((req, res) => {
      admin(req);
      assert(
        typeof req.body.paused === "boolean",
        "invalid_pause",
        "paused must be boolean.",
      );
      runtime.paused = req.body.paused;
      runtime.configure.paused = runtime.paused;
      runtime.store.put("settings", "platform", runtime.configure);
      if (!runtime.paused) runtime.drain();
      res.json({ paused: runtime.paused });
    }),
  );
  router.get(
    "/revisions",
    wrap((req, res) => {
      admin(req);
      res.json({ revisions: runtime.store.list("revisions") });
    }),
  );
  router.post(
    "/revisions/:revisionId/restore",
    wrap((req, res) => {
      admin(req);
      res.json(runtime.registry.restore(req.params.revisionId));
    }),
  );
  router.post(
    "/evaluations",
    wrap(async (req, res) => {
      admin(req);
      const cases = req.body.cases;
      assert(
        Array.isArray(cases) && cases.length > 0 && cases.length <= 8,
        "invalid_evaluation",
        "Use 1–8 evaluation cases.",
      );
      const bot = runtime.registry.bot(req.body.botId);
      const steps = cases.map((c, i) => ({
        id: "case-" + i,
        botId: bot.id,
        capability: c.capability || "text",
        input: c.input || {},
      }));
      const job = await runtime.run(req.actor, {
        botId: bot.id,
        steps,
        options: { budgetUsd: req.body.budgetUsd, cacheTtlMs: 0 },
      });
      const results = cases.map((c, i) => {
        const output = job.output?.steps["case-" + i]?.text || "";
        const checked =
          typeof c.equals === "string" || typeof c.contains === "string";
        return {
          case: i,
          checked,
          passed:
            checked &&
            job.status === "completed" &&
            (c.equals === undefined || output === c.equals) &&
            (c.contains === undefined || output.includes(c.contains)),
          output,
        };
      });
      const evaluation = {
        id: "evaluation-" + require("crypto").randomUUID(),
        botId: bot.id,
        version: bot.version,
        jobId: job.id,
        status: job.status,
        estimatedCostUsd: job.estimatedCostUsd,
        passed: results.every((r) => r.passed),
        results,
        createdAt: new Date().toISOString(),
      };
      runtime.store.put("evaluations", evaluation.id, evaluation);
      res.json(evaluation);
    }),
  );
  app.use("/api/platform", router);
  app.get("/platform", (req, res) =>
    res.sendFile(path.join(__dirname, "public/index.html")),
  );
}
module.exports = { installPlatformRoutes };
