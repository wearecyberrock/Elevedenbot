"use strict";
const fs = require("fs"),
  path = require("path"),
  crypto = require("crypto"),
  express = require("express");
const { validateToolDefinition } = require("./loader");
// All routes inherit the platform's administrator/server-shell access policy.
function registerOperations(
  app,
  { loader, db, runner, root = path.join(__dirname, "../../data/chappa") },
) {
  const toolsDir = path.join(root, "tools");
  fs.mkdirSync(toolsDir, { recursive: true, mode: 0o700 });
  const add = (tool) => {
    loader.tools.set(tool.id, tool);
    loader.allowlist.add(tool.binary);
  };
  for (const name of fs
    .readdirSync(toolsDir)
    .filter((n) => n.endsWith(".json")))
    try {
      const tool = JSON.parse(
        fs.readFileSync(path.join(toolsDir, name), "utf8"),
      );
      if (validateToolDefinition(tool).valid) add(tool);
    } catch {}
  const route = (verb, url, fn) =>
    app[verb](url, express.json({ limit: "128kb" }), (req, res) => {
      try {
        fn(req, res);
      } catch (e) {
        res.status(400).json({ error: e.message });
      }
    });
  const text = (value, max = 200) => {
    if (
      typeof value !== "string" ||
      !value.trim() ||
      value.length > max ||
      value.includes("\0")
    )
      throw new Error(
        "A valid value is required (maximum " + max + " characters).",
      );
    return value.trim();
  };
  const commands = (values) => {
    if (!Array.isArray(values) || !values.length || values.length > 40)
      throw new Error("Add 1–40 command steps.");
    return values.map((v) => text(v, 4000));
  };
  route("get", "/api/saved-actions", (req, res) =>
    res.json({ actions: db.getSavedActions() }),
  );
  route("post", "/api/saved-actions", (req, res) => {
    const b = req.body || {},
      tool = loader.get(b.toolId);
    if (!tool?.commands.some((c) => c.id === b.commandId))
      throw new Error("Choose an existing tool and command.");
    const action = {
      id: crypto.randomUUID(),
      name: text(b.name),
      tool_id: b.toolId,
      command_id: b.commandId,
      field_values: b.fieldValues || {},
      cwd: b.cwd || "~",
    };
    db.saveAction(action);
    res.json({ success: true, action });
  });
  route("delete", "/api/saved-actions/:id", (req, res) => {
    db.deleteSavedAction(req.params.id);
    res.json({ success: true });
  });
  route("post", "/api/chains/compile", (req, res) =>
    res.json({ compiled: commands(req.body?.commands).join(" && ") }),
  );
  route("post", "/api/chains/save", (req, res) => {
    const b = req.body || {},
      steps = commands(b.commands);
    const chain = {
      id: crypto.randomUUID(),
      name: text(b.name),
      category: b.category ? text(b.category, 80) : "Custom",
      commands: steps,
      compiled_command: steps.join(" && "),
    };
    db.saveChain(chain);
    res.json({ success: true, chain });
  });
  route("delete", "/api/chains/:id", (req, res) => {
    db.deleteChain(req.params.id);
    res.json({ success: true });
  });
  route("post", "/api/chains/run", (req, res) => {
    const b = req.body || {};
    res.json(
      runner.startChainCommand({
        chainId: b.chainId,
        chainName: b.chainName,
        compiledCommand: text(b.compiledCommand, 20000),
        cwd: b.cwd || "~",
        userAccount: req.actor?.username || "local-operator",
      }),
    );
  });
  route("post", "/api/cancel", (req, res) =>
    res.json({ success: runner.cancelCommand(req.body?.runId) }),
  );
  route("post", "/api/custom-tools", (req, res) => {
    const b = req.body || {},
      binary = text(b.binary, 100);
    if (!/^[a-zA-Z0-9._-]+$/.test(binary))
      throw new Error("Use an executable name without paths or shell syntax.");
    if (
      !Array.isArray(b.commands) ||
      !b.commands.length ||
      b.commands.length > 30
    )
      throw new Error("Add 1–30 commands.");
    const tool = {
      id: "custom_" + crypto.randomUUID(),
      name: text(b.name || binary),
      binary,
      description:
        typeof b.description === "string"
          ? b.description.slice(0, 1000)
          : "Custom tool",
      category: "Custom",
      requires_sudo: false,
      danger_level: "medium",
      commands: b.commands.map((c, i) => ({
        id: "command_" + i,
        label: text(c.label),
        args_template: c.args_template,
        fields: (c.fields || []).map((f) => ({ ...f, type: f.type || "text" })),
      })),
    };
    const validation = validateToolDefinition(tool);
    if (!validation.valid) throw new Error(validation.errors.join(" "));
    if (
      tool.commands.some((c) =>
        c.args_template.some(
          (a) => typeof a !== "string" || a.includes("\0") || a.length > 2000,
        ),
      )
    )
      throw new Error("Arguments must be bounded text tokens.");
    fs.writeFileSync(
      path.join(toolsDir, tool.id + ".json"),
      JSON.stringify(tool, null, 2),
      { mode: 0o600 },
    );
    add(tool);
    res.json({
      saved: "live",
      id: tool.id,
      note: "Saved on this host. The executable must also be installed here.",
    });
  });
  route("post", "/api/antigravity-inbox", (req, res) => {
    const b = req.body || {},
      title = text(b.title || "Chappa task"),
      prompt =
        "Review this Chappa task: " +
        title +
        "\nSource: " +
        String(b.sourcePath || "") +
        "\n\n" +
        String(b.sourceText || "").slice(0, 60000) +
        "\n\nCommands:\n" +
        JSON.stringify(b.commands || [], null, 2);
    const inbox = path.join(root, "inbox");
    fs.mkdirSync(inbox, { recursive: true, mode: 0o700 });
    const file = path.join(inbox, crypto.randomUUID() + ".txt");
    fs.writeFileSync(file, prompt, { mode: 0o600 });
    res.json({
      file,
      prompt,
      note: "Local draft only. Copy it into your editor to send it.",
    });
  });
}
module.exports = { registerOperations };
