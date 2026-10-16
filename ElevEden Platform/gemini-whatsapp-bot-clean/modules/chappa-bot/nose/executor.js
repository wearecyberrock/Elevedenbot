"use strict";
const path = require("path");
const { EventEmitter } = require("events");
const { CommandRunner } = require("../runner");
const runtime = require("../runtime");
const { toWsl } = require("../desktop");
// Private lifecycle bus: investigation output is never sent to the shared terminal socket.
function createRunnerExecutor({
  workspace = runtime.root(),
  timeoutSeconds = 90,
  maxOutputBytes = 524288,
  Runner = CommandRunner,
  platform = process.platform,
  runtimeInfo = runtime,
} = {}) {
  return (scan, { signal, onProgress = () => {} } = {}) =>
    new Promise((resolve, reject) => {
      const io = new EventEmitter(),
        script = path.resolve(__dirname, "../scripts/super_osint.py");
      const executionTarget =
        platform === "win32" && scan.target.kind === "file"
          ? toWsl(scan.target.value, runtimeInfo.wsl())
          : scan.target.value;
      const args = [
        platform === "win32" ? toWsl(script, runtimeInfo.wsl()) : script,
        "{target}",
        "--type",
        scan.target.kind,
        "--json",
        "--progress",
      ];
      if (scan.activeProbes && scan.target.kind === "domain")
        args.push("--active-probes");
      const tool = {
        id: "super_osint",
        binary: "python3",
        requires_sudo: false,
        danger_level: "low",
        timeout_seconds: timeoutSeconds,
        max_output_bytes: maxOutputBytes,
        commands: [
          {
            id: "nose_scan",
            label: "Nose investigation",
            args_template: args,
            fields: [
              {
                name: "target",
                type: "text",
                required: true,
                validate: "safe_pattern",
              },
            ],
            output_parser: "json",
          },
        ],
      };
      const loader = {
        get: (id) => (id === "super_osint" ? tool : undefined),
        isBinaryAllowed: (v) => v === "python3",
      };
      // Nose's own durable artifacts replace global terminal history for private cases.
      const db = { insertRun() {}, updateRun() {} };
      const runner = new Runner(loader, db, io);
      let done = false,
        progressBuffer = "";
      const abort = () => runner.cancelCommand(scan.id);
      const finish = (data) => {
        if (done) return;
        done = true;
        signal?.removeEventListener("abort", abort);
        io.removeAllListeners();
        resolve({ ...data, executionTarget });
      };
      io.on("run_completed", finish);
      io.on("run_output", (d) => {
        onProgress({
          phase: "collecting",
          bytes: Buffer.byteLength(d.chunk || ""),
          stream: d.stream,
          chunk: d.chunk,
        });
        if (d.stream === "stderr") {
          progressBuffer += d.chunk;
          let end;
          while ((end = progressBuffer.indexOf("\n")) >= 0) {
            const line = progressBuffer.slice(0, end);
            progressBuffer = progressBuffer.slice(end + 1);
            if (line.startsWith("NOSE_PROGRESS "))
              try {
                onProgress({ source: JSON.parse(line.slice(14)) });
              } catch {}
          }
        }
      });
      try {
        if (signal?.aborted) {
          finish({
            exitCode: -1,
            stdout: "",
            stderr: "Cancelled before execution.",
          });
          return;
        }
        runner.startCommand({
          toolId: "super_osint",
          commandId: "nose_scan",
          fieldValues: { target: executionTarget },
          cwd: workspace,
          userAccount: scan.actor,
          runId: scan.id,
        });
        signal?.addEventListener("abort", abort, { once: true });
        if (signal?.aborted) abort();
      } catch (e) {
        io.removeAllListeners();
        reject(e);
      }
    });
}
module.exports = { createRunnerExecutor };
