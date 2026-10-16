"use strict";
const assert = require("assert/strict"),
  fs = require("fs"),
  path = require("path"),
  os = require("os"),
  http = require("http"),
  vm = require("vm"),
  { EventEmitter } = require("events"),
  express = require("express");
const runtime = require("../modules/chappa-bot/runtime"),
  { location, toWsl } = require("../modules/chappa-bot/desktop"),
  { setupChappa } = require("../modules/chappa-bot/chappaRoutes"),
  { JsonHistoryDB } = require("../modules/chappa-bot/historyJsonDB"),
  { AccessService, isSystemPath } = require("../modules/access/accessService");
async function fixture(options={}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "chappa-host-")),
    old = process.env.CHAPPA_WORKSPACE_DIR;
  process.env.CHAPPA_WORKSPACE_DIR = dir;
  fs.mkdirSync(path.join(dir, "project"));
  fs.writeFileSync(
    path.join(dir, "project/readme.txt"),
    "local workspace fixture",
  );
  fs.writeFileSync(path.join(dir, ".env"), "fixture only");
  const app = express(),
    io = new EventEmitter(),
    access = new AccessService({
      file: path.join(dir, "users.json"),
      env: { SEED_DEMO_USERS: "true", 
        DASHBOARD_USER: "test-admin",
        DASHBOARD_PASS: "fixture-password123",
      },
    });
  access.upsert({
    username: "full-client",
    password: "fixture-password123",
    role: "owner",
    instances: ["*"],
  });
  app.use(access.middleware());
  const setup = setupChappa(app, io, {
    ...options,
    historyDb: new JsonHistoryDB(path.join(dir, "history.json")),
    operationsRoot: path.join(dir, "operations"),
    ptyManager: { write() {}, restart() {}, close() {} },
  });
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return {
    dir,
    app,
    io,
    setup,
    server,
    base: "http://127.0.0.1:" + server.address().port,
    async close() {
      setup.close();
      await new Promise((r) => server.close(r));
      if (old === undefined) delete process.env.CHAPPA_WORKSPACE_DIR;
      else process.env.CHAPPA_WORKSPACE_DIR = old;
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}
function windowsRegression() {
  const ctx = {
    home: "/home/operator",
    distro: "Ubuntu-24.04",
    workspace: "C:\\projects\\Elevedenbot",
  };
  assert.equal(
    location("~", ctx),
    "\\\\wsl.localhost\\Ubuntu-24.04\\home\\operator",
  );
  assert.equal(
    location("tools/my folder", ctx),
    "\\\\wsl.localhost\\Ubuntu-24.04\\home\\operator\\tools\\my folder",
  );
  assert.equal(location("/mnt/d/Client Files", ctx), "D:\\Client Files");
  assert.equal(
    location("C:\\Users\\tester\\Desktop", ctx),
    "C:\\Users\\tester\\Desktop",
  );
  assert.throws(() => location("\0", ctx));
  assert.equal(toWsl("D:\\Client Files", ctx), "/mnt/d/Client Files");
  assert.equal(
    toWsl("\\\\wsl.localhost\\Ubuntu-24.04\\home\\operator", ctx),
    "/home/operator",
  );
  // Simulate Windows process creation; no WSL, desktop program or command executes in this test.
  const calls = [],
    children = [];
  const spawn = (binary, args, options) => {
    calls.push({ binary, args, options });
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.stdin = { write() {}, destroyed: false };
    child.kill = () => true;
    children.push(child);
    return child;
  };
  const sandbox = {
    module: { exports: {} },
    process: { platform: "win32", env: {} },
    console: { log() {}, warn() {}, error() {} },
    setTimeout,
    clearTimeout,
    __dirname: path.dirname(require.resolve("../modules/chappa-bot/runner")),
  };
  sandbox.require = (name) =>
    name === "child_process"
      ? { spawn }
      : name === "./runtime"
        ? {
            root: () => ctx.workspace,
            wsl: () => ctx,
            toolState: () => ({ state: "not_checked_in_wsl" }),
          }
        : require(
            name === "./desktop"
              ? require.resolve("../modules/chappa-bot/desktop")
              : name === "./validators"
                ? require.resolve("../modules/chappa-bot/validators")
                : name,
          );
  vm.runInNewContext(
    fs.readFileSync(require.resolve("../modules/chappa-bot/runner"), "utf8"),
    sandbox,
  );
  const loader = {
    get: () => ({
      id: "ls",
      binary: "ls",
      commands: [
        { id: "list", args_template: ["{path}"], fields: [{ name: "path" }] },
      ],
    }),
    isBinaryAllowed: () => true,
  };
  const db = { insertRun() {}, updateRun() {} },
    runner = new sandbox.module.exports.CommandRunner(
      loader,
      db,
      new EventEmitter(),
    );
  runner.startCommand({
    toolId: "ls",
    commandId: "list",
    fieldValues: { path: "~/my folder; literal" },
    cwd: "~",
  });
  assert.equal(calls[0].binary, "wsl");
  assert.equal(calls[0].options.shell, false);
  assert(calls[0].args.includes("/home/operator/my folder; literal"));
  assert.equal(calls[0].args[calls[0].args.indexOf("--cd") + 1], ctx.home);
  assert.equal(calls[0].args[1], ctx.distro);
  children[0].emit("close", 0);
  // Replacing a PTY must not let the old process's close event erase the new terminal.
  const ptySandbox = {
    ...sandbox,
    module: { exports: {} },
    __dirname: "C:\\projects\\Elevedenbot\\modules\\chappa-bot",
    require: (name) =>
      name === "child_process"
        ? { spawn }
        : name === "./runtime"
          ? { wsl: () => ctx, root: () => ctx.workspace }
          : name === "./desktop"
            ? { toWsl }
            : require(name),
  };
  vm.runInNewContext(
    fs.readFileSync(
      require.resolve("../modules/chappa-bot/pty_manager"),
      "utf8",
    ),
    ptySandbox,
  );
  const pty = new ptySandbox.module.exports(new EventEmitter());
  assert.equal(pty.process, null, 'Constructing a PTY manager must not launch a shell');
  const beforeWrite = calls.length;
  pty.write('printf hello\\r');
  assert.equal(calls.length, beforeWrite + 1, 'Only explicit terminal input starts the shell');
  const previous = pty.process;
  pty.restart("D:\\Client Files");
  const current = pty.process;
  previous.emit("close", 0);
  assert.equal(pty.process, current);
  assert.equal(calls.at(-1).binary, "wsl");
  assert(calls.at(-1).args.includes("/mnt/d/Client Files"));
  pty.close();
  assert.equal(pty.process, null);
  console.log(
    "PASS Windows regression: local WSL argument arrays, user-specific home, desktop path conversion, multi-drive PTY restart and cleanup.",
  );
}
async function main() {
  windowsRegression();
  const f = await fixture();
  try {
    const auth =
      "Basic " +
      Buffer.from("test-admin:fixture-password123").toString("base64");
    const call = async (route, body, user = auth) => {
      const r = await fetch(f.base + route, {
        method: body === undefined ? "GET" : "POST",
        headers: { authorization: user, "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: r.status, data: await r.json() };
    };
    assert.equal((await fetch(f.base + "/api/ls")).status, 401);
    const host = await call("/api/chappa/runtime");
    assert.equal(host.status, 200);
    assert.equal(host.data.workspace, f.dir);
    assert.equal(host.data.desktopActions, process.platform === "win32");
    const dirs = await call("/api/directories");
    assert(
      dirs.data.directories.every(
        (d) => typeof d.value === "string" && typeof d.label === "string",
      ),
    );
    // On Windows, Chappa runs commands inside WSL, so the folder list is WSL paths (or "~" when WSL is unavailable),
    // not the Windows workspace; elsewhere it lists the workspace itself.
    if (process.platform === "win32") assert(dirs.data.directories[0].value === "~");
    else assert(dirs.data.directories.some((d) => d.value.endsWith("project")));
    // dir-files lists WSL folders on Windows (see above), so the workspace file is checked elsewhere only.
    if (process.platform !== "win32")
    assert.equal(
      (await call("/api/dir-files?dir=project")).data.files[0],
      "readme.txt",
    );
    assert.equal(
      (await call("/api/inspect?path=project%2Freadme.txt")).data.text,
      "local workspace fixture",
    );
    assert.equal((await call("/api/inspect?path=.env")).status, 400);
    assert.equal((await call("/api/ls?path=..")).status, 400);
    if (process.platform !== "win32") {
      fs.symlinkSync(os.tmpdir(), path.join(f.dir, "escape"));
      assert.equal((await call("/api/ls?path=escape")).status, 400);
      assert.equal(
        (await call("/api/open-external", { target: "vscode" })).status,
        501,
      );
    }
    for (const endpoint of [
      "/api/ls",
      "/api/inspect",
      "/api/open-external",
      "/api/chappa/runtime",
      "/api/chappa/commands",
      "/api/chappa/nose/scans",
      "/api/osint/scan",
    ]) {
      assert(isSystemPath(endpoint, {}));
      assert.equal(
        (
          await call(
            endpoint,
            undefined,
            "Basic " +
              Buffer.from("full-client:fixture-password123").toString("base64"),
          )
        ).status,
        403,
      );
    }
    assert(isSystemPath('/chappa/viewer/', {}));
    const deniedViewer=await fetch(f.base+'/chappa/viewer/',{redirect:'manual',headers:{authorization:'Basic '+Buffer.from('full-client:fixture-password123').toString('base64')}});
    assert.equal(deniedViewer.status,302,'Protected viewer pages follow the existing page redirect policy');
    assert.equal(deniedViewer.headers.get('location'),'/hub');
    assert.equal(
      runtime.toolState({
        id: "not-installed",
        binary: "chappa_fixture_missing_982347",
      }).state,
      process.platform === "win32" ? "not_checked_in_wsl" : "missing",
    );
    const preset = await call("/api/saved-actions", {
      name: "List workspace",
      toolId: "ls",
      commandId: "list_details",
      fieldValues: { path: "." },
      cwd: f.dir,
    });
    assert.equal(preset.status, 200);
    assert.equal((await call("/api/saved-actions")).data.actions.length, 1);
    const compiled = await call("/api/chains/compile", {
      commands: ["printf first", "printf second"],
    });
    assert.equal(compiled.data.compiled, "printf first && printf second");
    const saved = await call("/api/chains/save", {
      name: "Two steps",
      commands: ["printf first", "printf second"],
      compiled_command: "ignored override",
    });
    assert.equal(saved.data.chain.compiled_command, compiled.data.compiled);
    if (process.platform !== "win32") {
      const done = new Promise((r) => f.io.once("run_completed", r));
      const run = await call("/api/chains/run", {
        chainId: saved.data.chain.id,
        chainName: "Two steps",
        compiledCommand: compiled.data.compiled,
        cwd: f.dir,
      });
      assert.equal(run.status, 200);
      assert.equal((await done).stdout, "firstsecond");
      assert.equal(
        (await call("/api/history")).data.runs.filter(
          (r) => r.tool_id === "custom_chain",
        ).length,
        1,
      );
    }
    console.log(
      "PASS Chappa host API: real directory values, workspace browsing, credential/traversal/symlink restrictions, desktop/cloud distinction and administrator access.",
    );
  } finally {
    await f.close();
  }
}
if (require.main === module)
  main().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
module.exports = { fixture };
