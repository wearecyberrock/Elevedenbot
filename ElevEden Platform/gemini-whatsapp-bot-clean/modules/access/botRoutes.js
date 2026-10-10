"use strict";
const express = require("express"), path = require("path");
const { assert, finite } = require("../platform/contracts");
const { canAccessTenant, canOwnBot, canExecuteTool, publicBot } = require("./policy");
const { applyOperations } = require("../platform/botOperations");
function installBotRoutes(app, {runtime, access, sync = () => {}}) {
  const wrap = fn => async (req, res) => {
    try { await sync(); await fn(req, res); }
    catch (e) { res.status(e.status || 400).json({error: e.code ? e.message : "Bot operation failed", code: e.code || "operation_failed"}); }
  };
  const getBot = req => {
    const bot = runtime.registry.bots.get(req.params.botId);
    assert(bot, "not_found", "Bot not found", 404);
    assert(canAccessTenant(req.actor, bot.tenant), "access_denied", "Bot permission required", 403);
    return bot;
  };
  const own = (req, bot) => assert(canOwnBot(req.actor, bot), "owner_required", "Owner access required", 403);
  app.get("/bots/:botId/:view", wrap((req,res) => {
    const bot = getBot(req);
    assert(["owner", "staff"].includes(req.params.view), "not_found", "View not found", 404);
    if (req.params.view === "owner") own(req, bot);
    res.sendFile(path.join(__dirname, "public/bot.html"));
  }));
  const router = express.Router();
  router.use(express.json({limit: "8kb"}));
  router.get("/:botId", wrap((req,res) => {
    const bot = getBot(req), owner = canOwnBot(req.actor, bot);
    res.json({bot: {...publicBot(bot, req.actor), readiness:require("../catalog/readiness").botReadiness(runtime, bot)}, actor: access.public(req.actor),
      jobs: runtime.jobs(req.actor).filter(j => j.botId === bot.id).map(({contextInstructions, ...j}) => j),
      ...(owner ? {settings: {enabled: bot.enabled, dailyBudgetUsd: bot.dailyBudgetUsd, jobBudgetUsd: bot.jobBudgetUsd}} : {}),
    });
  }));
  router.put("/:botId/settings", wrap((req,res) => {
    const bot = getBot(req); own(req, bot);
    assert(Object.keys(req.body).every(k => ["enabled", "dailyBudgetUsd", "jobBudgetUsd"].includes(k)), "restricted_settings", "Only operational settings can be changed here", 403);
    assert(req.body.enabled === undefined || typeof req.body.enabled === "boolean", "invalid_settings", "Enabled must be boolean");
    const settings = {
      enabled: req.body.enabled ?? bot.enabled,
      dailyBudgetUsd: finite(req.body.dailyBudgetUsd, bot.dailyBudgetUsd, 0, 1000),
      jobBudgetUsd: finite(req.body.jobBudgetUsd, bot.jobBudgetUsd, 0, 1000),
    };
    assert(settings.jobBudgetUsd <= settings.dailyBudgetUsd, "invalid_budget", "Task allowance cannot exceed daily allowance");
    runtime.store.put("bot-operations", bot.id, settings);
    applyOperations(runtime, bot);
    res.json(settings);
  }));
  router.get("/:botId/team", wrap((req,res) => {
    const bot = getBot(req); own(req, bot);
    res.json({users: access.users.filter(u => u.instances.includes(bot.tenant)).map(u => ({username:u.username, role:u.role, enabled:u.enabled !== false}))});
  }));
  router.put("/:botId/team", wrap((req,res) => {
    const bot = getBot(req); own(req, bot);
    const existing = access.users.find(u => u.username === req.body.username);
    if (req.actor.role !== "admin") {
      assert(!existing || existing.role === "staff" && existing.instances.includes(bot.tenant), "team_scope", "Only staff already assigned to this bot can be updated", 403);
      assert(!Object.keys(req.body).some(k => !["username", "password", "assigned"].includes(k)), "team_scope", "Only staff membership can be managed here", 403);
      assert(!existing || !req.body.password, "team_scope", "Existing staff passwords must be changed by the staff member or administrator", 403);
    }
    assert(req.body.assigned === undefined || typeof req.body.assigned === "boolean", "invalid_membership", "Assigned must be boolean");
    const scopes = new Set(existing?.instances || []);
    if (req.body.assigned === false) scopes.delete(bot.tenant); else scopes.add(bot.tenant);
    // Removing the final scope disables the account and revokes all its sessions.
    const instances = scopes.size ? [...scopes] : [bot.tenant];
    const user = access.upsert({ username:req.body.username, role:existing?.role || "staff", instances,
      enabled: scopes.size > 0, ...(req.body.password ? {password:req.body.password} : {}),
    });
    res.json({username:user.username, role:user.role, enabled:user.enabled});
  }));
  app.use("/api/bots", router);
  app.get("/tools/:toolId", wrap((req,res) => {
    const tool = runtime.registry.tools.get(req.params.toolId);
    assert(tool, "not_found", "Tool not found", 404);
    if (tool.adminOnly) {
      assert(req.actor.role === "admin", "tool_access_denied", "Administrator tool permission required", 403);
      const ready = require("../catalog/readiness").toolReadiness(tool);
      assert(ready.state === "ready", ready.state, ready.reason, 503);
      assert(tool.workspace, "needs_setup", "No application workspace configured", 503);
      return res.redirect(tool.workspace);
    }
    if (req.actor.role === "admin") {const r=require("../catalog/readiness").toolReadiness(tool);assert(r.state==="ready",r.state,r.reason,503);}
    const bot = [...runtime.registry.bots.values()].find(b => b.enabled && b.tools.includes(tool.id) && canExecuteTool(req.actor,b,tool.id));
    assert(bot, req.actor.role === "admin" ? "needs_setup" : "tool_access_denied", req.actor.role === "admin" ? "Assign this tool to a bot before running it." : "Tool permission required", req.actor.role === "admin" ? 503 : 403);
    const ready = require("../catalog/readiness").toolReadiness(tool);
    assert(ready.state === "ready", ready.state, ready.reason, 503);
    res.redirect("/platform?botId=" + encodeURIComponent(bot.id) + "&toolId=" + encodeURIComponent(tool.id));
  }));
}
module.exports = { installBotRoutes, applyOperations };
