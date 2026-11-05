"use strict";
const fs = require("fs"),
  path = require("path"),
  crypto = require("crypto");
const {
  SCHEMA_VERSION,
  capabilities,
  targetInput,
  batchTargetInput,
  text,
  boundedText,
  JOB_STATES,
} = require("./schema");
const { normalizeResult } = require("./adapters");
const { enrichResult } = require("./fusion");
// Adapted: fixed bounded executor supplied by the owner-only Chappa adapter.
const unavailableFile = () => { throw fail("Only case-scoped photo uploads are allowed."); };
const ACTIVE = new Set(["queued", "running"]);
const idPattern = /^[a-f\d-]{36}$/i;
const fail = (message, status = 400) =>
  Object.assign(new Error(message), { status });
class NoseService {
  constructor({
    root = path.resolve(__dirname, "../../../data/chappa/nose"),
    executor,
    concurrency = 2,
    maxQueued = 20,
    maxPerActor = 4,
    maxRecords = 2000,
    maxOutputBytes = 524288,
    timeoutMs = 95000,
    resolveFile = unavailableFile,
    caseExists = () => false,
  } = {}) {
    this.root = root;
    this.executor = executor || require("../../executor.cjs").execute;
    this.caseExists = caseExists;
    this.concurrency = concurrency;
    this.maxQueued = maxQueued;
    this.maxPerActor = maxPerActor;
    this.maxRecords = maxRecords;
    this.maxOutputBytes = maxOutputBytes;
    this.timeoutMs = timeoutMs;
    this.resolveFile = resolveFile;
    this.jobs = new Map();
    this.active = new Map();
    this.closed = false;
    fs.mkdirSync(path.join(root, "scans"), { recursive: true, mode: 0o700 });
    fs.mkdirSync(path.join(root, "artifacts"), {
      recursive: true,
      mode: 0o700,
    });
    const files = fs
      .readdirSync(path.join(root, "scans"))
      .filter((n) => /^[a-f\d-]{36}\.json$/i.test(n));
    for (const file of files) {
      try {
        const job = JSON.parse(
          fs.readFileSync(path.join(root, "scans", file), "utf8"),
        );
        if (
          job.schemaVersion !== SCHEMA_VERSION ||
          !idPattern.test(job.id) ||
          typeof job.actor !== "string" ||
          !idPattern.test(job.caseId) ||
          !job.target ||
          typeof job.target.value !== "string" ||
          !Array.isArray(job.errors) ||
          !Array.isArray(job.modules) ||
          !Array.isArray(job.artifacts) ||
          !job.progress ||
          !JOB_STATES.includes(job.status)
        )
          continue;
        this.jobs.set(job.id, job);
        if (ACTIVE.has(job.status)) {
          job.status = "interrupted";
          job.finishedAt = new Date().toISOString();
          job.errors.push(
            "Server restarted before this scan finished. Start a new scan to retry.",
          );
          this.persist(job);
        }
      } catch {
        /* An invalid record is not exposed as a successful scan. */
      }
    }
  }
  actor(actor) {
    const value = typeof actor === "string" ? actor : actor?.username;
    if (typeof value !== "string" || !value || value.length > 200)
      throw fail("Login required.", 401);
    return value;
  }
  persist(job) {
    const file = path.join(this.root, "scans", job.id + ".json"),
      temp = file + ".tmp";
    fs.writeFileSync(temp, JSON.stringify(job), { mode: 0o600 });
    fs.renameSync(temp, file);
  }
  view(job) {
    const copy = JSON.parse(JSON.stringify(job));
    // Older integrations stored derived findings without their source records
    // or updated counts. Repair the returned view from its saved fusion, without
    // rerunning datasets, mutating history or starting a new investigation.
    if (copy.result?.fusion && copy.result.fusion.status !== "unavailable") {
      const saved = copy.result.fusion;
      copy.result = enrichResult(copy.result, { fuse: () => saved });
      copy.fusion = copy.result.fusion;
    }
    return copy;
  }
  get(actor, id) {
    actor = this.actor(actor);
    const job = this.jobs.get(id);
    if (!job || job.actor !== actor)
      throw fail("Investigation not found.", 404);
    return this.view(job);
  }
  list(actor, { caseId, limit = 50 } = {}) {
    actor = this.actor(actor);
    return [...this.jobs.values()]
      .filter((j) => j.actor === actor && (!caseId || j.caseId === caseId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, Math.max(1, Math.min(100, Number(limit) || 50)))
      .map((j) => this.view(j));
  }
  cases(actor) {
    actor = this.actor(actor);
    const cases = new Map();
    for (const j of [...this.jobs.values()]
      .filter((j) => j.actor === actor)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
      let c = cases.get(j.caseId);
      if (!c) {
        c = {
          schemaVersion: SCHEMA_VERSION,
          id: j.caseId,
          owner: actor,
          title: j.target.value,
          targets: [],
          scanIds: [],
          createdAt: j.createdAt,
          updatedAt: j.createdAt,
        };
        cases.set(j.caseId, c);
      }
      c.scanIds.push(j.id);
      if (
        !c.targets.some(
          (t) => t.kind === j.target.kind && t.value === j.target.value,
        )
      )
        c.targets.push(j.target);
      if (j.createdAt < c.createdAt) c.createdAt = j.createdAt;
    }
    return [...cases.values()];
  }

  startBatch(actor, input = {}) {
    actor = this.actor(actor);
    const parsedTargets = batchTargetInput(input);
    const caseId = input.caseId || crypto.randomUUID();
    const scans = [];
    for (const t of parsedTargets) {
      const scan = this.start(actor, {
        target: t.value,
        type: t.kind,
        activeProbes: input.activeProbes === true,
        caseId,
      });
      scans.push(scan);
    }
    return {
      schemaVersion: SCHEMA_VERSION,
      caseId,
      total: scans.length,
      scans,
    };
  }
  start(actor, input = {}) {
    actor = this.actor(actor);
    if (this.closed) throw fail("Investigation service is closed.", 503);
    if (this.jobs.size >= this.maxRecords)
      throw fail(
        "Investigation storage limit reached. Export or archive records before starting another.",
        429,
      );
    const pending = [...this.jobs.values()].filter((j) => ACTIVE.has(j.status));
    if (
      pending.length >= this.maxQueued ||
      pending.filter((j) => j.actor === actor).length >= this.maxPerActor
    )
      throw fail(
        "Investigation queue is full. Wait for a scan to finish.",
        429,
      );
    const target = targetInput(input);
    if (
      input.activeProbes !== undefined &&
      typeof input.activeProbes !== "boolean"
    )
      throw fail("activeProbes must be a boolean.");
    if (target.kind === "file") {
      target.value = this.resolveFile(target.value);
      const stat = fs.statSync(target.value);
      if (!stat.isFile())
        throw fail("Choose a file in the configured workspace.");
    }
    let caseId = input.caseId;
    if (caseId) {
      if (
        typeof caseId !== "string" ||
        !idPattern.test(caseId) ||
        !this.caseExists(caseId, actor)
      )
        throw fail("Case not found.", 404);
    } else caseId = crypto.randomUUID();
    const createdAt = new Date().toISOString(),
      job = {
        schemaVersion: SCHEMA_VERSION,
        id: crypto.randomUUID(),
        caseId,
        actor,
        target,
        toolId: input.toolId || "nose",
        toolVersion: input.toolVersion || "1",
        activeProbes: input.activeProbes === true,
        status: "queued",
        createdAt,
        startedAt: null,
        finishedAt: null,
        modules: [{ id: "scanner", name: "Nose scanner", status: "queued" }],
        warnings: [],
        errors: [],
        result: null,
        sourceProgress: [],
        progress: { phase: "queued", receivedBytes: 0 },
        artifacts: [],
      };
    this.jobs.set(job.id, job);
    try { this.persist(job); } catch (error) { this.jobs.delete(job.id); throw error; }
    queueMicrotask(() => this.pump());
    return this.view(job);
  }
  cancel(actor, id) {
    const view = this.get(actor, id),
      job = this.jobs.get(view.id);
    if (!ACTIVE.has(job.status)) return view;
    job.status = "cancelled";
    job.finishedAt = new Date().toISOString();
    job.modules = [
      { id: "scanner", name: "Nose scanner", status: "cancelled" },
    ];
    job.progress.phase = "cancelled";
    this.persist(job);
    this.active.get(id)?.controller.abort();
    return this.view(job);
  }
  artifact(actor, id) {
    const job = this.get(actor, id);
    if (!job.artifacts.length) throw fail("Technical artifact not found.", 404);
    return JSON.parse(
      fs.readFileSync(path.join(this.root, "artifacts", id + ".json"), "utf8"),
    );
  }
  pump() {
    if (this.closed) return;
    for (const job of this.jobs.values()) {
      if (this.active.size >= this.concurrency) break;
      if (job.status === "queued") this.execute(job);
    }
  }
  async execute(job) {
    const controller = new AbortController(),
      slot = { controller };
    this.active.set(job.id, slot);
    job.status = "running";
    job.executionMode = "per-target-process";
    job.terminalOutput = {stdout: "", stderr: "", exitCode: null, truncated: false};
    job.startedAt = new Date().toISOString();
    job.progress.phase = "collecting";
    job.modules[0].status = "running";
    this.persist(job);
    let timeout,
      stdoutPartial = "",
      stderrPartial = "",
      lastProgressSave = Date.now();
    try {
      const deadline = new Promise((_, reject) => {
        timeout = setTimeout(() => {
          controller.abort();
          reject(fail("Investigation exceeded its execution time limit.", 504));
        }, this.timeoutMs);
        timeout.unref?.();
      });
      const cancelled = new Promise((_, reject) =>
        controller.signal.addEventListener(
          "abort",
          () => {
            if (["cancelled", "interrupted"].includes(job.status))
              reject(new Error("Investigation stopped."));
          },
          { once: true },
        ),
      );
      const execution = Promise.resolve().then(() =>
        this.executor(this.view(job), {
          signal: controller.signal,
          onProgress: (p) => {
            if (job.status !== "running") return;
            job.progress.receivedBytes = Math.min(
              this.maxOutputBytes,
              job.progress.receivedBytes + Math.max(0, Number(p.bytes) || 0),
            );
            if (typeof p.chunk === "string") {
              const field=p.stream === "stderr" ? "stderr" : "stdout";
              const output=job.terminalOutput[field]+p.chunk;
              job.terminalOutput.truncated ||= output.length>16000;
              job.terminalOutput[field]=output.slice(-16000);
              if (p.stream === "stdout")
                stdoutPartial = boundedText(
                  stdoutPartial + p.chunk,
                  this.maxOutputBytes,
                );
              else stderrPartial = boundedText(stderrPartial + p.chunk, 16000);
            }
            if (p.source && job.sourceProgress.length < 250) {
              job.sourceProgress.push({
                module: text(p.source.module, 100),
                name: text(p.source.name, 200),
                status: ["completed", "failed", "unavailable"].includes(
                  p.source.status,
                )
                  ? p.source.status
                  : "failed",
                observedAt: text(p.source.observedAt, 40),
                error: text(p.source.error, 400),
              });
            }
            if (Date.now() - lastProgressSave >= 1000) {
              lastProgressSave = Date.now();
              this.persist(job);
            }
          },
        }),
      );
      const output = await Promise.race([execution, deadline, cancelled]);
      const stdout = boundedText(output?.stdout, this.maxOutputBytes),
        stderr = boundedText(
          output?.stderr,
          Math.min(16000, this.maxOutputBytes),
        );
      job.terminalOutput = {stdout: String(output?.rawStdout ?? stdout).slice(-16000), stderr: stderr.slice(-8000), exitCode: output?.exitCode ?? null, truncated: !!output?.outputTruncated || String(output?.rawStdout ?? stdout).length>16000};
      const artifact = {
        schemaVersion: SCHEMA_VERSION,
        scanId: job.id,
        owner: job.actor,
        kind: "technical-output",
        stdout,
        stderr,
        exitCode: output?.exitCode ?? null,
        createdAt: new Date().toISOString(),
      };
      fs.writeFileSync(
        path.join(this.root, "artifacts", job.id + ".json"),
        JSON.stringify(artifact),
        { mode: 0o600 },
      );
      job.artifacts = [
        { id: job.id, scanId: job.id, kind: "technical-output" },
      ];
      let result;
      try {
        result = normalizeResult(JSON.parse(stdout), {
          target: job.target,
          targetAliases:
            typeof output.executionTarget === "string"
              ? [output.executionTarget]
              : [],
          observedAt: job.startedAt,
        });
      } catch (e) {
        job.errors.push(
          "Could not read structured scanner output: " + text(e.message, 300),
        );
      }
      if (result) {
        result = enrichResult(result);
        job.fusion = result.fusion;
        job.result = result;
        job.modules = result.modules;
        job.warnings = result.warnings;
        job.errors.push(...result.errors);
      }
      if (output?.timedOut) job.errors.push("Scanner timed out.");
      if (
        output?.outputTruncated ||
        Buffer.byteLength(output?.stdout || "") > this.maxOutputBytes
      )
        job.errors.push("Scanner output exceeded the storage limit.");
      if (output?.exitCode !== 0)
        job.errors.push(
          "Scanner exited without completing successfully (" +
            String(output?.exitCode ?? "unknown") +
            ").",
        );
      if (!["cancelled", "interrupted"].includes(job.status))
        job.status = job.errors.length
          ? result?.findings.length
            ? "partial"
            : "failed"
          : "completed";
    } catch (e) {
      if (!["cancelled", "interrupted"].includes(job.status)) {
        job.status = job.result?.findings.length ? "partial" : "failed";
        job.errors.push(text(e.message, 400));
      }
    } finally {
      clearTimeout(timeout);
      if (!job.artifacts.length && (stdoutPartial || stderrPartial)) {
        fs.writeFileSync(
          path.join(this.root, "artifacts", job.id + ".json"),
          JSON.stringify({
            schemaVersion: 1,
            scanId: job.id,
            owner: job.actor,
            kind: "technical-output",
            stdout: stdoutPartial,
            stderr: stderrPartial,
            exitCode: null,
            createdAt: new Date().toISOString(),
          }),
          { mode: 0o600 },
        );
        job.artifacts = [
          { id: job.id, scanId: job.id, kind: "technical-output" },
        ];
      }
      job.finishedAt = job.finishedAt || new Date().toISOString();
      job.progress.phase = job.status;
      job.errors = [...new Set(job.errors)];
      if (job.modules.length === 1 && job.modules[0].id === "scanner")
        job.modules[0].status = job.status;
      this.persist(job);
      this.active.delete(job.id);
      this.pump();
    }
  }
  close() {
    this.closed = true;
    for (const job of this.jobs.values())
      if (ACTIVE.has(job.status)) {
        job.status = "interrupted";
        job.finishedAt = new Date().toISOString();
        job.errors.push("Investigation service stopped before completion.");
        this.persist(job);
      }
    for (const slot of this.active.values()) slot.controller.abort();
  }
}
module.exports = {
  NoseService,
  createNoseService: (options) => new NoseService(options),
  capabilities,
};
