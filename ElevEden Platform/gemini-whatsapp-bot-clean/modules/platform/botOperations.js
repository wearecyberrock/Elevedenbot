"use strict";
function applyOperations(runtime, bot) {
  const operations = runtime.store?.get("bot-operations", bot.id);
  return operations ? runtime.registry.registerBot({ ...bot, ...operations }, {persist: false}) : bot;
}
module.exports = { applyOperations };
