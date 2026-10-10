"use strict";
// Trusted, optional example: add "wordcount" to config/platform/modules.json.
module.exports.register = ({ registry }) => {
  registry.registerTool({
    id: "word-count",
    name: "Document count",
    capabilities: ["document"],
    sideEffects: false,
    execute: async ({ input, signal }) => {
      if (signal.aborted)
        throw Object.assign(new Error("Task cancelled."), {
          code: "cancelled",
        });
      const text = String(input.text || "");
      const words = text.trim() ? text.trim().split(/\s+/).length : 0;
      const data = {
        words,
        characters: [...text].length,
        lines: text ? text.split(/\r?\n/).length : 0,
      };
      return {
        text: `${words} words · ${data.characters} characters · ${data.lines} lines`,
        data,
      };
    },
  });
  if (!registry.bots.has("document-helper"))
    registry.registerBot({
      id: "document-helper",
      name: "Document Helper",
      tenant: "system",
      version: "1",
      capabilities: ["document"],
      providers: [],
      tools: ["word-count"],
      jobBudgetUsd: 0,
      instructions: "Count supplied text locally. No AI provider is required.",
    });
};
