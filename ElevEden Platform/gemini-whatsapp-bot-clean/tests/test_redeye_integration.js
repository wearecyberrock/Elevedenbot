"use strict";
// Real setupChappa + access middleware + Nose lifecycle. The executor returns
// offline fixtures; no external scan, shell, AI request or phone is started.
const assert = require("assert/strict");
const fs = require("fs"), path = require("path"), os = require("os"), http = require("http");
const { EventEmitter } = require("events");
const express = require("express");
const { AccessService } = require("../modules/access/accessService");
const { setupChappa } = require("../modules/chappa-bot/chappaRoutes");
const { JsonHistoryDB } = require("../modules/chappa-bot/historyJsonDB");
const { fixtures } = require("../modules/chappa-bot/nose/fixtures");
const { normalizeResult } = require("../modules/chappa-bot/nose/adapters");
const { validateResult } = require("../modules/chappa-bot/nose/schema");
const { enrichResult, scannerResult } = require("../modules/chappa-bot/nose/fusion");
const { NoseService } = require("../modules/chappa-bot/nose/service");

async function main() {
  const raw = structuredClone(fixtures.ip);
  Object.assign(raw.geo, { lat: 39.0438, lon: -77.4874 });
  const scanner = normalizeResult(raw);
  const before = JSON.stringify(scanner);
  const enriched = enrichResult(scanner);
  assert.equal(JSON.stringify(scanner), before, "Enrichment must not mutate scanner evidence");
  assert.equal(validateResult(enriched).valid, true);
  assert(enriched.fusion.findings.length > 0, "Fixture must exercise derived findings and sources");
  assert(enriched.fusion.attribution.some((line) => /OpenStreetMap/.test(line)));
  assert(enriched.fusion.attribution.some((line) => /Natural Earth/.test(line)));
  assert.deepEqual(scannerResult(enriched), scanner);
  const again = enrichResult(enriched);
  assert.deepEqual(again.findings, enriched.findings, "Repeated fusion must not duplicate findings");
  assert.equal(new Set(again.sources.map((source) => source.id)).size, again.sources.length);
  for (const fuse of [() => { throw new Error("private internal detail"); }, () => ({ findings: [{}] })]) {
    const unavailable = enrichResult(scanner, { fuse });
    assert.equal(unavailable.fusion.status, "unavailable");
    assert.equal(NoseService.prototype.view({ result: unavailable, fusion: unavailable.fusion }).result.fusion.status, "unavailable", "Reading history must not upgrade an unavailable engine");
    assert.deepEqual(unavailable.findings, scanner.findings);
    assert(unavailable.warnings.some((warning) => /enrichment unavailable/.test(warning)));
    assert(!JSON.stringify(unavailable).includes("private internal detail"));
    assert.equal(validateResult(unavailable).valid, true);
  }
  const invalid = enrichResult(scanner, { fuse: () => ({ findings: [{ ...enriched.fusion.findings[0], evidenceIds: ["missing-source"] }], sources: [], warnings: [] }) });
  assert.equal(invalid.fusion.status, "unavailable", "Broken derived provenance must preserve raw evidence");

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "redeye-integration-"));
  const oldWorkspace = process.env.CHAPPA_WORKSPACE_DIR;
  process.env.CHAPPA_WORKSPACE_DIR = dir;
  const env = { DASHBOARD_USER: "test-admin", DASHBOARD_PASS: "fixture-password123" };
  const app = express();
  let server, setup;
  try {
    const access = new AccessService({ file: path.join(dir, "users.json"), env });
    access.upsert({ username: "full-client", password: "fixture-password123", role: "owner", instances: ["*"] });
    app.use(access.middleware());
    setup = setupChappa(app, new EventEmitter(), {
      historyDb: new JsonHistoryDB(path.join(dir, "history.json")),
      operationsRoot: path.join(dir, "operations"),
      ptyManager: { write() { throw new Error("No terminal expected"); }, close() {} },
      nose: { executor: async (scan, { signal }) => {
        if (scan.target.value === "pending_fixture") return new Promise((resolve) => {
          signal.addEventListener("abort", () => resolve({ stdout: "", stderr: "", exitCode: -1 }), { once: true });
        });
        return { stdout: JSON.stringify(raw), stderr: "", exitCode: 0 };
      } },
    });
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const call = (route, body, username = "test-admin") => fetch(base + route, {
      method: body === undefined ? "GET" : "POST",
      headers: { authorization: "Basic " + Buffer.from(username + ":fixture-password123").toString("base64"), "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const start = await call("/api/chappa/nose/scans", { target: raw.target, type: "ip" });
    assert.equal(start.status, 202);
    const { scan } = await start.json();
    let completed;
    for (let i = 0; i < 100; i++) {
      completed = (await (await call(`/api/chappa/nose/scans/${scan.id}`)).json()).scan;
      if (!["queued", "running"].includes(completed.status)) break;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.equal(completed.status, "completed");
    assert.equal(validateResult(completed.result).valid, true, "Stored result must resolve every evidence ID");
    assert.equal(completed.result.findings.length, Object.values(completed.result.counts).reduce((a, b) => a + b, 0));
    assert(completed.result.summary.startsWith(`${completed.result.findings.length} findings:`));
    assert.deepEqual(completed.result.fusion, completed.fusion);
    const legacy = structuredClone(completed);
    legacy.result.sources = legacy.result.sources.filter((source) => source.module !== "redeye");
    legacy.result.counts = scanner.counts;
    legacy.result.summary = scanner.summary;
    const legacyRoot = path.join(dir, "legacy");
    fs.mkdirSync(path.join(legacyRoot, "scans"), { recursive: true });
    const legacyFile = path.join(legacyRoot, "scans", legacy.id + ".json");
    fs.writeFileSync(legacyFile, JSON.stringify(legacy));
    const savedBytes = fs.readFileSync(legacyFile, "utf8");
    const restored = new NoseService({ root: legacyRoot, executor: () => { throw new Error("Must not rescan history"); } });
    try {
      const old = restored.get({ username: "test-admin" }, legacy.id);
      assert.equal(validateResult(old.result).valid, true, "Historical views recover saved fusion sources");
      assert.deepEqual(old.result.counts, completed.result.counts);
      assert.equal(old.result.findings.length, completed.result.findings.length);
      assert.equal(fs.readFileSync(legacyFile, "utf8"), savedBytes, "Historical repair must not rewrite the original evidence");
    } finally { restored.close(); }
    const prefix = `/api/chappa/fusion/${scan.id}/`;
    const exports = {};
    for (const [endpoint, type] of [["fusion", "application/json"], ["geojson", "application/geo+json"], ["view", "application/json"], ["scene.json", "application/json"], ["report.md", "text/markdown"]]) {
      const response = await call(prefix + endpoint);
      assert.equal(response.status, 200, `Mounted ${endpoint} route`);
      assert(response.headers.get("content-type").startsWith(type));
      assert.equal(response.headers.get("cache-control"), "no-store");
      exports[endpoint] = await response.text();
    }
    const fusion = JSON.parse(exports.fusion);
    assert.equal((exports["report.md"].match(/\*\(inferred\)\*/g) || []).length, fusion.findings.length, "Markdown must list each derived finding once");
    assert(exports["report.md"].includes("OpenStreetMap"));
    assert(JSON.parse(exports.geojson).features.length > 0);
    assert(JSON.parse(exports.view).views.every((view) => view.embedUrl.startsWith("/chappa/viewer/?embed=1#")));
    assert.equal((await fetch(base + prefix + "fusion")).status, 401);
    for (const endpoint of Object.keys(exports)) assert.equal((await call(prefix + endpoint, undefined, "full-client")).status, 403, "Fusion follows the Nose shell permission gate");
    env.CLIENT_SHELL_ACCESS = "true";
    assert.equal((await call(prefix + "fusion", undefined, "full-client")).status, 404, "Another actor's scan must remain private even with shell access");
    assert.equal((await call("/api/chappa/fusion/00000000-0000-0000-0000-000000000000/fusion")).status, 404);
    assert.equal((await call("/api/chappa/fusion/invalid!id/fusion")).status, 400);
    const pending = await (await call("/api/chappa/nose/scans", { target: "pending_fixture", type: "person" })).json();
    assert.equal((await call(`/api/chappa/fusion/${pending.scan.id}/fusion`)).status, 409);
    assert.equal((await call("/api/chappa/nose/scans", { target: ["example.com", "example.org"], type: "domain" })).status, 400, "There is no bulk-target submission contract");
  } finally {
    setup?.close();
    if (server) { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); }
    if (oldWorkspace === undefined) delete process.env.CHAPPA_WORKSPACE_DIR;
    else process.env.CHAPPA_WORKSPACE_DIR = oldWorkspace;
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log("PASS Red Eye production integration: actual mounted exports, private actor lookup, shell permissions, valid evidence/counts, no duplicate enrichment/report, graceful failure and no bulk-target API.");
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
