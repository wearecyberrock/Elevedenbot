"use strict";
const assert = require("assert/strict"),
  fs = require("fs"),
  os = require("os"),
  path = require("path"),
  express = require("express"),
  puppeteer = require("puppeteer");
const { AccessService } = require("../modules/access/accessService");
const {
  createPlatform,
  syncBusiness,
} = require("../modules/platform/createPlatform");
const { installPlatformRoutes } = require("../modules/platform/routes");
(async () => {
  const root = path.resolve(__dirname, ".."),
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "eden-ui-"));
  let browser, server;
  try {
    const runtime = createPlatform({
      root: path.join(dir, "platform"),
      env: {},
      initialize: true,
    });
    syncBusiness(runtime, {
      id: "primary",
      label: "BURMONTE",
      playbook: "Burmonte only",
      credentials: [],
    });
    const app = express(),
      access = new AccessService({
        file: path.join(dir, "users.json"),
        env: { SEED_DEMO_USERS: "true",  DASHBOARD_USER: "test-admin", DASHBOARD_PASS: "test" },
      });
    access.install(app);
    installPlatformRoutes(app, runtime);
    require("../modules/access/botRoutes").installBotRoutes(app, {runtime,access});
    app.get("/api/business", (req, res) =>
      res.json({
        actor: access.public(req.actor),
        businesses: [
          { id: "primary", label: "BURMONTE", status: "disconnected" },
        ],
      }),
    );
    app.get("/socket.io/socket.io.js", (req, res) =>
      res.type("js").send("window.io=()=>({on(){},emit(){}});"),
    );
    app.get("/burmonte", (req, res) =>
      res.sendFile(path.join(root, "public/index.html")),
    );
    app.use(express.static(path.join(root, "public")));
    server = app.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    const base = "http://127.0.0.1:" + server.address().port;
    browser = await puppeteer.launch({
      executablePath:process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/chromium',
      headless: true,
      args: ["--no-sandbox"],
    });
    const page = await browser.newPage(),
      errors = [];
    const settleTheme = async () => {
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          ),
      );
      await page.waitForFunction(
        () =>
          !document
            .getAnimations()
            .some(
              (animation) =>
                animation.playState === "running" &&
                animation.effect?.getTiming().iterations !== Infinity,
            ),
      );
    };
    // Start from light mode on every OS (a dark-mode desktop would otherwise flip the toggle checks).
    await page.emulateMediaFeatures([
      { name: "prefers-reduced-motion", value: "reduce" },
      { name: "prefers-color-scheme", value: "light" },
    ]);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setRequestInterception(true);
    page.on("request", (r) =>
      r.url().startsWith(base)
        ? r.continue()
        : r.respond({ status: 200, body: "" }),
    );
    await page.goto(base + "/login");
    await page.evaluate(async () =>
      fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "test-admin", password: "test" }),
      }),
    );
    await page.setViewport({ width: 1440, height: 1100 });
    await page.goto(base + "/");
    await page.waitForSelector(".brand");
    // Eden's start-up screen runs once per session and hands off to the console; let it finish.
    await page.waitForFunction(() => !document.querySelector(".eden-sys[open]"), { timeout: 15000 });
    await page.evaluate(() => window.EdenConsole && window.EdenConsole.close());
    assert.equal(
      await page.$eval("body", (e) => e.dataset.workspace),
      "platform",
    );
    assert.match(
      await page.$eval(".brand h1", (e) => e.textContent),
      /PLATFORM|Platform/,
    );
    assert.equal(
      await page.$eval(".tabs [data-tab=platform]", (e) =>
        e.getAttribute("aria-selected"),
      ),
      "true",
    );
    await page.screenshot({
      path: path.join(root, "work/eden-modular-dashboard.png"),
    });
    const platformFrame = page
      .frames()
      .find((frame) => frame.url() === base + "/platform");
    assert(platformFrame);
    await page.click("#themeToggle");
    await platformFrame.waitForFunction(
      () => document.documentElement.dataset.theme === "dark",
    );
    await settleTheme();
    await page.screenshot({
      path: path.join(root, "work/eden-modular-dashboard-dark.png"),
    });
    assert.equal(await platformFrame.$eval("#theme", el => getComputedStyle(el).display), "none", "nested pages do not duplicate the appearance control");
    await page.click("#themeToggle");
    await page.waitForFunction(
      () => document.documentElement.dataset.theme === "light",
    );
    await page.goto(base + "/burmonte");
    assert.equal(
      await page.$eval("body", (e) => e.dataset.workspace),
      "burmonte",
    );
    assert.match(
      await page.$eval(".brand h1", (e) => e.textContent),
      /Burmonte/,
    );
    assert.equal(
      page.frames().some((frame) => frame.url() === base + "/platform"),
      false,
      "The business console must not load the hidden platform workspace",
    );
    assert.equal(
      await page.$eval(
        ".tabs [data-tab=platform]",
        (element) => getComputedStyle(element).display,
      ),
      "none",
    );
    assert.equal(
      await page.$eval(".tabs [data-tab=live]", (e) =>
        e.getAttribute("aria-selected"),
      ),
      "true",
    );
    assert.equal(
      (await page.$eval(".kpis", (e) => getComputedStyle(e).display)) !==
        "none",
      true,
    );
    await page.screenshot({
      path: path.join(root, "work/burmonte-console-light.png"),
    });
    await page.click("#themeToggle");
    await settleTheme();
    await page.screenshot({
      path: path.join(root, "work/burmonte-console-dark.png"),
    });
    await page.click("#themeToggle");
    await page.click(".tabs [data-tab=knowledge]");
    await page.reload();
    assert.equal(
      await page.$eval(".tabs [data-tab=knowledge]", (e) =>
        e.getAttribute("aria-selected"),
      ),
      "true",
    );
    await page.goto(base + "/");
    assert.equal(
      await page.$eval(".tabs [data-tab=platform]", (e) =>
        e.getAttribute("aria-selected"),
      ),
      "true",
    );
    await page.goto(base + "/platform");
    await page.waitForFunction(
      () => document.querySelector("#bot").options.length === 4,
    );
    await page.select("#bot", "eden");
    await page.select("#capability", "math");
    await page.type("#input", "(12+8)*3");
    await page.$eval("#planning", el => { el.checked = false; }); // This case tests a direct, zero-cost calculation.
    await page.click("#task button.primary");
    await page.waitForFunction(
      () => document.querySelector("#output").textContent.startsWith("60"),
      { timeout: 7000 },
    );
    assert.equal(runtime.budget.ledger().calls, 0);
    await page.screenshot({
      path: path.join(root, "work/platform-task-result.png"),
    });
    await page.$eval(
      "#evaluate",
      (element) => (element.closest("details").open = true),
    );
    await page.click("#evaluate");
    await page.waitForFunction(() =>
      document
        .querySelector("#evaluationResult")
        .textContent.includes('"passed": true'),
    );
    assert.equal(runtime.budget.ledger().calls, 0);
    await page.$eval("#newBot", (e) => (e.closest("details").open = true));
    await page.click("#newBot");
    await page.$eval(
      "#botJson",
      (e) =>
        (e.value = JSON.stringify({
          id: "math-team",
          name: "Math Team",
          tenant: "system",
          capabilities: ["math"],
          providers: [],
          tools: ["calculator"],
        })),
    );
    await page.click("#saveBot");
    await page.waitForFunction(() =>
      [...document.querySelector("#bot").options].some(
        (o) => o.value === "math-team",
      ),
    );
    await page.goto(base + "/hub");
    await page.waitForFunction(() =>
      [...document.querySelectorAll("#more h3")].some(
        (h) => h.textContent === "Math Team",
      ),
    );
    assert.equal(await page.$$eval(".tile h3", (e) => e.filter((h) => h.textContent === "Wahgwan Bot").length), 1);
    await page.screenshot({
      path: path.join(root, "work/modular-workspace-hub.png"),
    });
    await page.goto(base + "/platform?botId=math-team");
    await page.waitForFunction(
      () => document.querySelector("#bot").value === "math-team",
    );
    await page.setViewport({ width: 390, height: 844 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    await page.screenshot({
      path: path.join(root, "work/platform-mobile.png"),
    });
    await page.evaluate(async () =>
      fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "burmonte", password: "123" }),
      }),
    );
    await page.goto(base + "/platform");
    await page.waitForFunction(
      () => document.querySelector("#bot").options.length === 1,
    );
    assert.equal(await page.$eval("#bot", (e) => e.value), "business:primary");
    assert.equal(await page.$eval("#admin", (e) => e.hidden), true);
    assert.equal(
      await page.evaluate(async () => (await fetch("/burmonte")).status),
      200,
    );
    await page.select("#capability", "math");
    await page.type("#input", "2+2");
    await page.$eval("#planning", el => { el.checked = false; }); // Direct owner task, with no model planning.
    await page.click("#task button.primary");
    await page.waitForFunction(
      () => document.querySelector("#output").textContent.startsWith("4"),
      { timeout: 7000 },
    );
    await page.goto(base + "/bots/business%3Aprimary/owner");
    await page.waitForSelector("#settingsPanel:not([hidden])");
    await page.$eval("#daily", e => e.value = "1.5");
    await page.$eval("#budget", e => e.value = "0.01");
    await page.click("#settingsForm button");
    await page.waitForFunction(() => document.querySelector("#saved").textContent === "Settings saved.");
    assert.equal(runtime.registry.bot("business:primary").dailyBudgetUsd, 1.5);
    await page.type("#username", "desk-teammate");
    await page.type("#password", "initial-password");
    await page.click("#teamForm button");
    await page.waitForFunction(() => document.querySelector("#team").textContent.includes("desk-teammate"));
    assert.deepEqual(access.authenticate("desk-teammate", "initial-password").instances, ["primary"]);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.screenshot({path:path.join(root, "work/bot-owner-mobile.png")});
    await page.evaluate(async () => fetch("/api/auth/login", {
      method:"POST", headers:{"Content-Type":"application/json"},
      body:JSON.stringify({username:"staff",password:"123"}),
    }));
    await page.goto(base + "/bots/business%3Aprimary/staff");
    await page.waitForFunction(() => document.querySelector("#identity").textContent.includes("staff"));
    assert.equal(await page.$eval("#settingsPanel", e => e.hidden), true);
    assert.equal(await page.$eval("#teamPanel", e => e.hidden), true);
    assert.equal(await page.evaluate(async () => (await fetch("/bots/business%3Aprimary/owner")).status), 403);
    await page.screenshot({path:path.join(root, "work/bot-staff-mobile.png")});
    assert.deepEqual(errors, []);
    console.log(
      "PASS: original GUI retained, separate Eden/Burmonte consoles and tab preferences, zero-cost task UI, dynamic bot registration in hub, portrait layout and owner controls/scopes.",
    );
  } finally {
    if (browser) await browser.close();
    if (server) {
      server.closeAllConnections();
      await new Promise((r) => server.close(r));
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
