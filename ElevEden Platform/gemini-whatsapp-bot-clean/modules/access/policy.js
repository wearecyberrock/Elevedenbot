"use strict";
// Roles: admin (everything) · owner = "Client" in the UI (their businesses and apps) · staff (chats only).
// A client assigned "*" has every business and app, but never System (see accessService SYSTEM routes).
const ALL = "*";
const isFullClient = (actor) => !!actor && actor.enabled !== false && actor.role === "owner" && (actor.instances || []).includes(ALL);
function canAccessTenant(actor, tenant) {
  return !!actor && actor.enabled !== false && (actor.role === "admin" ||
    (tenant !== "system" && ["owner", "staff"].includes(actor.role) && ((actor.instances || []).includes(tenant) || (actor.instances || []).includes(ALL))));
}
function canOwnBot(actor, bot) {
  return canAccessTenant(actor, bot.tenant) && ["admin", "owner"].includes(actor.role);
}
function canExecuteTool(actor, bot, toolId) {
  return !!actor && (actor.role === "admin" ||
    (canAccessTenant(actor, bot.tenant) && bot.tools.includes(toolId) &&
      (!actor.toolPermissions || actor.toolPermissions.includes(toolId))));
}
function publicBot(bot, actor) {
  if (actor.role === "admin") return { ...bot, accessible: true, ownerAccessible: true };
  return {
    id: bot.id, name: bot.name, category:bot.category, implemented:bot.implemented, description:bot.description, license:bot.license, openSource:bot.openSource, enabled: bot.enabled, tenant: bot.tenant,
    capabilities: bot.capabilities, tools: bot.tools, owner_view: bot.owner_view, staff_view: bot.staff_view,
    workspace: actor.role === "owner" ? bot.owner_view : bot.staff_view,
    accessible: canAccessTenant(actor, bot.tenant), ownerAccessible: canOwnBot(actor, bot),
    jobBudgetUsd: bot.jobBudgetUsd,
  };
}
module.exports = { canAccessTenant, canOwnBot, canExecuteTool, publicBot, isFullClient, ALL };
