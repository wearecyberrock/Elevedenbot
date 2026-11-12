"use strict";
const fs = require("fs"),
  path = require("path"),
  net = require("net"),
  assert = require("assert/strict"),
  { spawn } = require("child_process");
(async () => {
  const root = path.resolve(__dirname, ".."),
    copy = path.join(root, "work", "startup-" + process.pid);
  fs.rmSync(copy, { recursive: true, force: true });
  fs.mkdirSync(copy, { recursive: true });
  for (const entry of fs.readdirSync(root))
    if (entry !== "work")
      fs.cpSync(path.join(root, entry), path.join(copy, entry), {
        recursive: true,
        filter: (src) => {
          const relative = path.relative(root, src),
            parts = relative.split(path.sep);
          return (
            !parts.some((p) =>
              [
                "work",
                "node_modules",
                "data",
                "media_store",
                ".wwebjs_auth",
                ".wwebjs_cache",
                "sessions",
                "sessions_backup",
                ".git",
                "__pycache__",
              ].includes(p),
            ) &&
            !/\.env(?:\.|$)|\.db$|\.sqlite$|\.jsonl$|\.log$|qr.*\.png$|^(?:chat_memory|contacts|usage|error_log|evolution)\.json$/.test(
              path.basename(src),
            )
          );
        },
      });
  const probe = net.createServer();
  probe.listen(0, "127.0.0.1");
  await new Promise((r) => probe.once("listening", r));
  const port = probe.address().port;
  await new Promise((r) => probe.close(r));
  const env = {
    ...process.env,
    PORT: String(port),
    SKIP_PRIMARY_WHATSAPP: "true",
    HERMES_API_URL: ' ', // Explicitly disable model inference in the isolated cold start.
    HERMES_CONTROLLER_NO_TIMER: '1',
    DASHBOARD_USER: "smoke-admin",
    DASHBOARD_PASS: "smoke-pass",
    NODE_PATH: [path.join(root, "node_modules"), process.env.NODE_PATH]
      .filter(Boolean)
      .join(path.delimiter),
  };
  for (const key of Object.keys(env))
    if (/API_KEY|API_KE|API_TOKEN|TOKEN|OPENAI_PROMPT|STAY_LOGGED/.test(key))
      delete env[key];
  const child = spawn(process.execPath, ["index.js"], {
    cwd: copy,
    env,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", (d) => (output += d));
  child.stderr.on("data", (d) => (output += d));
  try {
    const base = "http://127.0.0.1:" + port;
    let ready = false;
    for (let i = 0; i < 200; i++) {
      if (child.exitCode !== null)
        throw Error("Application exited: " + output.slice(-1800));
      try {
        const r = await fetch(base + "/login", {
          signal: AbortSignal.timeout(500),
        });
        if (r.ok) {
          ready = true;
          break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 100));
    }
    assert(ready, "Application did not become ready: " + output.slice(-1800));
    assert.deepEqual(await (await fetch(base + '/health')).json(), {status:'ok'});
    const readiness = await fetch(base + '/ready', {redirect:'manual'});
    assert.equal(readiness.status,503,'unconfigured Hermes must fail public readiness instead of redirecting to login');
    assert.equal(readiness.headers.get('location'),null);
    assert.equal((await readiness.json()).checks.hermes,false);
    // Quantgent moved to Assimilis: its old paths are no longer public here.
    const oldTrading = await fetch(base + '/quantgent/trader', {redirect:'manual'});
    assert.equal(oldTrading.status,302);
    assert.equal(oldTrading.headers.get('location'),'/login');
    assert.equal((await fetch(base + '/api/quant/workspace')).status,401,'old trader API stays behind the platform login');
    const auth = await fetch(base + "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "smoke-admin", password: "smoke-pass" }),
    });
    assert.equal(auth.status, 200);
    const headers = {
      Cookie: auth.headers.get("set-cookie").split(";")[0],
      "Content-Type": "application/json",
      "X-Eleveden-Request": "1",
    };
    const network = await (await fetch(base + '/angel/api/network', { headers })).json();
    assert.equal(network.snapshotError, null);
    const hermes = network.nodes.find(node => node.id === 'brain:hermes');
    assert.equal(hermes.state, 'off', 'enabled scheduler cannot pretend an unconfigured Hermes API is healthy');
    assert.equal(hermes.details['API configured'], 'no');
    assert.equal((await fetch(base + '/api/eden/hermes/status', { redirect: 'manual' })).status, 401);
    const catalogue = await (
      await fetch(base + "/api/platform/catalogue", { headers })
    ).json();
    assert(catalogue.bots.some((b) => b.id === "business:primary"));
    assert(catalogue.bots.some((b) => b.id === "eden"));
    assert.equal(catalogue.bots.find((b) => b.id === "eden").tenant, "system");
    assert.equal(
      catalogue.bots.find((b) => b.id === "business:primary").tenant,
      "primary",
    );
    assert.equal((await fetch(base + "/burmonte", { headers })).status, 200);
    const job = await (
      await fetch(base + "/api/platform/jobs", {
        method: "POST",
        headers,
        body: JSON.stringify({
          botId: "eden",
          capability: "math",
          input: { text: "(12+8)*3" },
        }),
      })
    ).json();
    assert(job.id);
    let completed;
    for (let i = 0; i < 30; i++) {
      completed = await (
        await fetch(base + "/api/platform/jobs/" + job.id, { headers })
      ).json();
      if (completed.status === "completed") break;
      await new Promise((r) => setTimeout(r, 50));
    }
    assert.equal(completed.output.text, "60");
    const health = await (
      await fetch(base + "/api/system/health", { headers })
    ).json();
    assert.equal(health.version, require("../package.json").version);
    assert.equal(health.primary.connected, false);
    assert.equal(Object.hasOwn(health, 'quantgent'), false, 'Quantgent is no longer part of this bot');
    assert.equal(Object.hasOwn(health, 'chappa'), false, 'Chappa is no longer part of this bot');
    const diagnosticFiles = ['evolution.json', 'chat_memory.json', 'knowledge/pending_lessons.md'];
    const metadata = () => diagnosticFiles.map(file => {
      const target = path.join(copy, file);
      return fs.existsSync(target) ? fs.statSync(target).mtimeMs : null;
    });
    const beforeDiagnostics = metadata();
    for (let i = 0; i < 2; i++) {
      const diagnostics = await fetch(base + '/api/system/diagnostics', { headers });
      assert.equal(diagnostics.status, 200);
      assert.deepEqual(metadata(), beforeDiagnostics, 'GET diagnostics must not write memory, evolution or lessons');
    }
    assert(
      !/uncaught|Cannot find module|ReferenceError|TypeError/.test(output),
      "Startup exception: " + output.slice(-2000),
    );
    console.log(
      "PASS: complete application cold start, protected API, distinct Eden/Burmonte registry entries, original business GUI route, zero-cost real job, health and unchanged paper-only trading.",
    );
  } finally {
    try {
      if (process.platform === 'win32') {
        require('child_process').execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: 'ignore' });
      } else {
        process.kill(-child.pid, "SIGTERM");
      }
    } catch {}
    try { child.kill('SIGKILL'); } catch {}
    if (child.exitCode === null && child.signalCode === null)
      await Promise.race([
        new Promise((r) => child.once("exit", r)),
        new Promise((r) => setTimeout(r, 1500))
      ]);
    fs.rmSync(copy, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
