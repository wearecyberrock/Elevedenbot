"use strict";
const assert = require("assert/strict"),
  fs = require("fs"),
  path = require("path"),
  os = require("os"),
  express = require("express");
const { NoseService } = require("../modules/chappa-bot/nose/service");
const { registerNoseRoutes } = require("../modules/chappa-bot/nose/routes");
const { fixtures } = require("../modules/chappa-bot/nose/fixtures");
const { createRunnerExecutor } = require("../modules/chappa-bot/nose/executor");
const { buildArgArray } = require("../modules/chappa-bot/runner");
const vm = require("vm"),
  crypto = require("crypto"),
  { EventEmitter } = require("events");
const tick = () => new Promise((r) => setImmediate(r));
async function settled(service, actor, id) {
  for (let i = 0; i < 100; i++) {
    await tick();
    const job = service.get(actor, id);
    if (!["queued", "running"].includes(job.status)) return job;
  }
  throw Error("Fixture did not settle");
}
(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "nose-jobs-"));
  const services = [];
  let server;
  const create = (name, options = {}) => {
    const s = new NoseService({ root: path.join(root, name), ...options });
    services.push(s);
    return s;
  };
  try {
    // Exercise the real shared runner with fake child processes, never a live executable.
    const children = [],
      completions = [],
      runnerBus = new EventEmitter();
    runnerBus.on("run_completed", (value) => completions.push(value));
    const fakeSpawn = () => {
      const child = new EventEmitter();
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      child.signals = [];
      child.kill = (signal) => {
        child.signals.push(signal);
        queueMicrotask(() => child.emit("close", null));
        return true;
      };
      children.push(child);
      return child;
    };
    const sandbox = {
      module: { exports: {} },
      process: { platform: "linux", env: {} },
      setTimeout,
      clearTimeout,
      console,
      __dirname: path.dirname(require.resolve("../modules/chappa-bot/runner")),
    };
    sandbox.require = (name) =>
      name === "child_process"
        ? { spawn: fakeSpawn }
        : name === "./runtime"
          ? { root: () => root, toolState: () => ({ state: "installed" }) }
          : name === "./validators"
            ? require("../modules/chappa-bot/validators")
            : require(name);
    vm.runInNewContext(
      fs.readFileSync(require.resolve("../modules/chappa-bot/runner"), "utf8"),
      sandbox,
    );
    const runnerTool = {
      id: "fixture",
      binary: "python3",
      max_output_bytes: 1024,
      timeout_seconds: 1,
      commands: [
        { id: "scan", label: "fixture", fields: [], args_template: [] },
      ],
    };
    const runner = new sandbox.module.exports.CommandRunner(
      { get: () => runnerTool, isBinaryAllowed: () => true },
      { insertRun() {}, updateRun() {} },
      runnerBus,
    );
    const boundedId = crypto.randomUUID();
    assert.equal(
      runner.startCommand({
        toolId: "fixture",
        commandId: "scan",
        fieldValues: {},
        cwd: root,
        runId: boundedId,
      }).runId,
      boundedId,
    );
    children[0].stdout.emit("data", Buffer.from("x".repeat(2048)));
    await tick();
    assert.equal(completions.length, 1);
    assert.equal(completions[0].outputTruncated, true);
    assert(Buffer.byteLength(completions[0].stdout) <= 1024);
    assert.deepEqual(children[0].signals, ["SIGKILL"]);
    children[0].emit("error", new Error("Late duplicate"));
    assert.equal(completions.length, 1, "A process settles once");
    runnerTool.timeout_seconds = 0.005;
    runner.startCommand({
      toolId: "fixture",
      commandId: "scan",
      fieldValues: {},
      cwd: root,
    });
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(completions.at(-1).timedOut, true);
    runnerTool.timeout_seconds = 1;
    const cancelRun = runner.startCommand({
      toolId: "fixture",
      commandId: "scan",
      fieldValues: {},
      cwd: root,
    });
    assert.equal(runner.cancelCommand(cancelRun.runId), true);
    await tick();
    assert.deepEqual(children.at(-1).signals, ["SIGKILL"]);
    const beforeChain = completions.length;
    runner.startChainCommand({
      compiledCommand: "fixture-only",
      cwd: root,
      maxOutputBytes: 1024,
    });
    children.at(-1).stderr.emit("data", Buffer.from("x".repeat(2048)));
    await tick();
    assert.equal(completions.length, beforeChain + 1);
    assert.equal(completions.at(-1).outputTruncated, true);
    assert(Buffer.byteLength(completions.at(-1).stderr) <= 1024);
    assert.deepEqual(children.at(-1).signals, ["SIGKILL"]);
    children.at(-1).emit("error", new Error("Late chain error"));
    assert.equal(completions.length, beforeChain + 1);
    runner.startChainCommand({
      compiledCommand: "fixture-only",
      cwd: root,
      timeoutMs: 5,
    });
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(completions.at(-1).timedOut, true);
    const executions = [];
    class FixtureRunner {
      constructor(loader, db, io) {
        this.loader = loader;
        this.io = io;
      }
      startCommand(options) {
        const command = this.loader.get(options.toolId).commands[0];
        executions.push(
          buildArgArray(
            command.args_template,
            command.fields,
            options.fieldValues,
          ),
        );
        queueMicrotask(() =>
          this.io.emit("run_completed", {
            exitCode: 0,
            stdout: "{}",
            stderr: "",
          }),
        );
      }
      cancelCommand() {}
    }
    const localExecutor = createRunnerExecutor({ Runner: FixtureRunner });
    await localExecutor({
      id: "a".repeat(36),
      actor: "alice",
      target: { kind: "person", value: "prefix-{literal}" },
    });
    assert.equal(
      executions[0][1],
      "prefix-{literal}",
      "Target braces remain literal argument data",
    );
    const windowsExecutor = createRunnerExecutor({
      Runner: FixtureRunner,
      platform: "win32",
      runtimeInfo: {
        wsl: () => ({
          home: "/home/fixture",
          distro: "Ubuntu",
          workspace: "C:\\Fixture",
        }),
      },
    });
    const windowsResult = await windowsExecutor({
      id: "b".repeat(36),
      actor: "alice",
      target: { kind: "file", value: "C:\\Fixture\\file.jpg" },
    });
    assert.equal(executions[1][1], "/mnt/c/Fixture/file.jpg");
    assert.equal(windowsResult.executionTarget, "/mnt/c/Fixture/file.jpg");
    let calls = 0;
    const service = create("durable", {
      executor: async (job, { onProgress }) => {
        calls++;
        onProgress({ bytes: 12, stream: "stdout", chunk: "fixture partial" });
        onProgress({
          source: {
            module: "dns",
            name: "A lookup",
            status: "completed",
            observedAt: "2026-10-16T00:00:00Z",
          },
        });
        return {
          exitCode: 0,
          stdout: JSON.stringify(
            job.target.kind === "ip" ? fixtures.ip : fixtures.domain,
          ),
          stderr: "",
        };
      },
    });
    assert.equal(calls, 0, "Opening/listing does not execute");
    const queued = service.start("alice", {
      target: "example.com",
      type: "domain",
    });
    assert.equal(queued.status, "queued");
    assert.throws(() => service.get("bob", queued.id), /not found/);
    assert.throws(() => service.cancel("bob", queued.id), /not found/);
    const complete = await settled(service, "alice", queued.id);
    assert.equal(complete.status, "completed");
    assert(complete.result.findings.length);
    assert.equal(calls, 1);
    assert.equal(complete.sourceProgress.length, 1);
    assert(complete.progress.receivedBytes > 0);
    assert.equal(service.list("bob").length, 0);
    assert.equal(service.cases("alice")[0].scanIds[0], queued.id);
    assert.throws(() => service.artifact("bob", queued.id), /not found/);
    assert.match(service.artifact("alice", queued.id).stdout, /example.com/);
    const next = service.start("alice", {
      target: "203.0.113.10",
      type: "ip",
      caseId: queued.caseId,
    });
    await settled(service, "alice", next.id);
    assert.equal(service.cases("alice").length, 1);
    assert.throws(
      () =>
        service.start("bob", { target: "example.com", caseId: queued.caseId }),
      /not found/,
    );
    assert.throws(
      () => service.start("alice", { target: "not-a-phone", type: "phone" }),
      /valid phone number/,
    );
    assert.throws(() =>
      service.start("alice", { target: "example.com", activeProbes: "yes" }),
    );
    assert.throws(() =>
      service.start("alice", { target: "/outside/file", type: "file" }),
    );
    service.close();
    const restored = create("durable", {
      executor: async () => {
        throw Error("Must not rerun completed scans");
      },
    });
    assert.equal(restored.get("alice", queued.id).status, "completed");
    assert.equal(restored.list("alice").length, 2);
    const partial = create("partial", {
      executor: async () => ({
        exitCode: 3,
        stdout: JSON.stringify(fixtures.partial),
        stderr: "source unavailable",
      }),
    });
    const p = partial.start("alice", { target: "example.com" });
    assert.equal((await settled(partial, "alice", p.id)).status, "partial");
    const bad = create("malformed", {
      executor: async () => ({ exitCode: 0, stdout: "not JSON" }),
    });
    const b = bad.start("alice", { target: "example.com" });
    assert.equal((await settled(bad, "alice", b.id)).status, "failed");
    const empty = create("empty-result", {
      executor: async () => ({ exitCode: 0, stdout: "{}" }),
    });
    const emptyJob = empty.start("alice", { target: "example.com" });
    assert.equal(
      (await settled(empty, "alice", emptyJob.id)).status,
      "failed",
      "Empty JSON cannot become a successful no-findings scan",
    );
    const huge = create("limit", {
      maxOutputBytes: 1024,
      executor: async () => ({ exitCode: 0, stdout: "x".repeat(4096) }),
    });
    const h = huge.start("alice", { target: "example.com" });
    const hr = await settled(huge, "alice", h.id);
    assert.equal(hr.status, "failed");
    assert(hr.errors.some((e) => /storage limit/.test(e)));
    assert(huge.artifact("alice", h.id).stdout.length <= 1024);
    let release;
    const cancelling = create("cancel", {
      concurrency: 1,
      executor: () => new Promise((r) => (release = r)),
    });
    const c = cancelling.start("alice", { target: "example.com" });
    await tick();
    assert.equal(cancelling.get("alice", c.id).status, "running");
    cancelling.cancel("alice", c.id);
    await tick();
    assert.equal(cancelling.get("alice", c.id).status, "cancelled");
    release({ exitCode: 0, stdout: JSON.stringify(fixtures.domain) });
    await tick();
    assert.equal(cancelling.get("alice", c.id).status, "cancelled");
    const hanging = create("restart", {
      executor: () => new Promise(() => {}),
    });
    const interrupted = hanging.start("alice", { target: "example.com" });
    await tick();
    hanging.close();
    await tick();
    assert.equal(hanging.get("alice", interrupted.id).status, "interrupted");
    const resume = create("restart", {
      executor: () => {
        throw Error("Never implicitly rerun");
      },
    });
    assert.equal(resume.get("alice", interrupted.id).status, "interrupted");
    const timeout = create("timeout", {
      timeoutMs: 15,
      executor: () => new Promise(() => {}),
    });
    const t = timeout.start("alice", { target: "example.com" });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(timeout.get("alice", t.id).status, "failed");
    assert(timeout.get("alice", t.id).errors.some((e) => /time limit/.test(e)));
    const bounded = create("queue", {
      maxPerActor: 1,
      executor: () => new Promise(() => {}),
    });
    bounded.start("alice", { target: "example.com" });
    assert.throws(
      () => bounded.start("alice", { target: "example.net" }),
      /queue is full/,
    );
    const app = express();
    app.use((req, res, next) => {
      const username = req.headers["x-fixture-user"];
      if (username) req.actor = { username };
      next();
    });
    registerNoseRoutes(app, { service: restored });
    server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    const base =
      "http://127.0.0.1:" + server.address().port + "/api/chappa/nose";
    assert.equal((await fetch(base + "/scans")).status, 401);
    assert.equal(
      (
        await fetch(base + "/scans/" + queued.id, {
          headers: { "x-fixture-user": "bob" },
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await fetch(base + "/scans/" + queued.id + "/technical", {
          headers: { "x-fixture-user": "bob" },
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await fetch(base + "/scans/" + queued.id + "/export", {
          headers: { "x-fixture-user": "bob" },
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await fetch(base + "/scans/" + queued.id + "/export", {
          headers: { "x-fixture-user": "alice" },
        })
      ).status,
      200,
    );
    console.log(
      "PASS Nose jobs: prompt start, durable actor-scoped scans/cases/artifacts/export, reconnect, cancellation, interrupted restart, timeout, output/queue limits and partial/malformed failures; offline executors only.",
    );
  } finally {
    for (const service of services) service.close();
    await tick();
    if (server) await new Promise((r) => server.close(r));
    fs.rmSync(root, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
