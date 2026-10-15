"use strict";
// Local fixtures only; no broker credentials or external account requests.
const fs = require("fs"),
  path = require("path"),
  os = require("os");
const appRoot = path.join(__dirname, ".."),
  puppeteer = require("puppeteer");
const artifactDir =
  process.env.QUANT_UI_ARTIFACT_DIR ||
  path.join(os.tmpdir(), "quantgent-ui-artifacts");
fs.mkdirSync(artifactDir, { recursive: true });
const { startFixture, candles } = require(
  appRoot + "/tests/test_quantgent_workstation",
);
(async () => {
  const chartSource = () => {
    let price = 100;
    return Array.from({ length: 200 }, (_, i) => {
      const open = price;
      price += Math.sin(i * 1.71) * 0.17 + Math.sin(i / 9) * 0.07 + 0.012;
      return {
        time: 1700000000 + i * 60,
        open,
        high: Math.max(open, price) + 0.07,
        low: Math.min(open, price) - 0.06,
        close: price,
        volume: 0,
      };
    });
  };
  const f = await startFixture({ chartSource });
  let browser;
  try {
    browser = await puppeteer.launch({
      executablePath:
        process.env.PUPPETEER_EXECUTABLE_PATH || "/usr/bin/chromium",
      headless: true,
      args: ["--no-sandbox"],
    });
    const page = await browser.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setViewport({ width: 1500, height: 1060, deviceScaleFactor: 1 });
    await page.goto(f.base + "/quantgent/trader");
    await page.click("#tabSignup");
    await page.type("#email", "browser@test.com");
    await page.type("#password", "fixture-password123");
    await page.click("#authGo");
    await page.waitForSelector("#desk:not([hidden])");
    await page.waitForSelector('.eden-stage[data-surface="eden"]');
    const center = await page.$eval(".es-face", (e) => {
      const r = e.getBoundingClientRect(),
        s = e.closest(".eden-stage").getBoundingClientRect();
      return {
        width: r.width,
        delta: Math.abs(r.x + r.width / 2 - s.x - s.width / 2),
      };
    });
    if (center.width < 300 || center.delta > 5)
      throw new Error("Quantgent did not open on the large central Eden core");
    await page.screenshot({
      path: path.join(artifactDir, "quantgent-eden-center.png"),
      fullPage: true,
    });
    await page.click(".top-right [data-quant-guide]");
    await page.waitForSelector("#quantGuide[open]");
    if (
      !(await page.$eval("#qgAccount", (e) =>
        e.textContent.includes("not connected"),
      ))
    )
      throw new Error("Guide lost disconnected-account context");
    await page.click("#qgRead");
    await page.click("#qgNext");
    await page.click("#qgReference");
    await page.type("#qgSearch", "RSI");
    if (
      (await page.$$eval(
        "#qgTermList details:not([hidden])",
        (e) => e.length,
      )) !== 1
    )
      throw new Error("Guide search did not filter the glossary");
    await page.click("#qgQuick");
    await page.click("#qgShow");
    await page.waitForSelector("#view-connections:not([hidden])");
    if (f.log.length) throw new Error("Guide navigation placed an order");
    await page.click(".top-right [data-quant-guide]");
    if (!(await page.$eval("#qgCount", (e) => e.textContent.includes("2 / 7"))))
      throw new Error("Guide did not retain the current step");
    await page.click("#qgNext");
    await page.click("#qgNext");
    await page.screenshot({
      path: path.join(artifactDir, "quantgent-guide-desktop.png"),
      fullPage: true,
    });
    await page.click("#qgPractice");
    await page.waitForSelector("#view-research:not([hidden])");
    if (
      !(await page.$eval("#datasetLabel", (e) =>
        e.textContent.includes("GENERATED PRACTICE DATA"),
      ))
    )
      throw new Error("Practice dataset was not clearly labelled");
    if (f.log.length) throw new Error("Practice dataset placed an order");
    // A response for an older dataset must not replace the newly loaded one.
    await page.setRequestInterception(true);
    let releaseComparison;
    const intercepted = new Promise((resolve) => {
      releaseComparison = (req) => {
        if (req.url().endsWith("/research/compare")) resolve(req);
        else req.continue();
      };
    });
    page.on("request", releaseComparison);
    await page.click("#compareGo");
    const pendingComparison = await intercepted;
    await page.click(".top-right [data-quant-guide]");
    await page.click("#qgPractice");
    await pendingComparison.continue();
    await page.waitForFunction(
      () => !document.getElementById("compareGo").disabled,
    );
    if (!(await page.$eval("#exportReport", (e) => e.disabled)))
      throw new Error("Old dataset response became exportable");
    if (
      !(await page.$eval("#comparisonRows", (e) =>
        e.textContent.includes("Dataset changed"),
      ))
    )
      throw new Error("Old dataset response replaced the current dataset");
    page.off("request", releaseComparison);
    await page.setRequestInterception(false);
    await page.click('[data-view="connections"]');
    await page.type("#appId", "12345");
    await page.click("#saveAppId");
    await page.waitForFunction(() =>
      document.getElementById("toast").textContent.includes("saved"),
    );
    await page.type("#brokerToken", "demo-fixture-browser");
    await page.click("#connectDeriv");
    await page.waitForFunction(() =>
      document.getElementById("connectionBadge").textContent.includes("DEMO"),
    );
    await page.click('[data-view="trade"]');
    await page.click("#refreshChart");
    await page.waitForSelector("#chartEmpty[hidden]");
    await page.waitForFunction(
      () => document.querySelectorAll("#chart canvas").length > 0,
    );
    await page.waitForSelector(".eden-specialist-core canvas");
    await page.click(".es-focus");
    await page.waitForSelector(".eden-stage.is-focused");
    await page.click(".es-focus");
    await page.click("#autoTab");
    await page.click("#adaptiveRisk");
    await page.click("#autoStart");
    await page.waitForFunction(() =>
      document.getElementById("adaptiveState").textContent.includes("warming"),
    );
    if (f.log.length)
      throw new Error("Starting automation without a signal placed an order");
    const adaptive = await page.evaluate(
      async () =>
        (await (await fetch("/api/quant/status")).json()).status.marketContext
          .adaptive.enabled,
    );
    if (!adaptive)
      throw new Error("Adaptive opt-in was not passed to the engine");
    await page.click(".es-close");
    await page.waitForSelector('.eden-stage[data-surface="eden"]');
    if (
      !(await page.evaluate(
        async () =>
          (await (await fetch("/api/quant/status")).json()).status.running,
      ))
    )
      throw new Error("Returning to Eden stopped the trading session");
    await page.click('[data-eden-action="trade"]');
    if (!(await page.$eval("#adaptiveRisk", (e) => e.checked)))
      throw new Error("Returning to the trading panel lost its settings");
    await page.click("#stopSession");
    await page.waitForFunction(
      () =>
        document.getElementById("sessionState").textContent ===
        "Session paused",
    );
    await page.waitForSelector("#toast[hidden]");
    await page.$eval(".es-panel-body", (e) => {
      e.scrollTop = 0;
    });
    await page.screenshot({
      path: path.join(artifactDir, "quantgent-desktop.png"),
      fullPage: true,
    });
    await page.click("#drawHorizontal");
    const box = await page.$eval("#chart", (e) => {
      const r = e.getBoundingClientRect();
      return { x: r.x, y: r.y };
    });
    await page.mouse.click(box.x + 180, box.y + 180);
    await page.waitForFunction(
      () => document.getElementById("drawHint").textContent === "",
    );
    const drawings = await page.evaluate(
      async () =>
        (await (await fetch("/api/quant/workspace")).json()).drawings.R_100
          ?.length,
    );
    if (drawings !== 1) throw new Error("Drawing not persisted");
    await page.click('[data-view="research"]');
    const ticks = path.join(os.tmpdir(), "quant-browser-ticks.json");
    fs.writeFileSync(
      ticks,
      JSON.stringify(
        Array.from({ length: 1000 }, (_, i) => 100 + Math.sin(i / 9)),
      ),
    );
    await (await page.$("#researchFile")).uploadFile(ticks);
    await page.waitForFunction(() =>
      document.getElementById("datasetLabel").textContent.includes("1,000"),
    );
    await page.click("#compareGo");
    await page.waitForFunction(
      () => document.querySelectorAll("#comparisonRows tr").length === 6,
    );
    await page.waitForSelector("#researchEquity svg");
    if ((await page.$$eval("#researchEquity polyline", (e) => e.length)) !== 6)
      throw new Error("Missing comparison equity paths");
    if (
      (await page.$$eval("#diagnosticStrategy option", (e) => e.length)) !== 6
    )
      throw new Error("Missing strategy risk drilldown choices");
    await page.select("#diagnosticStrategy", "mean_reversion");
    await page.waitForFunction(
      () =>
        document.getElementById("diagnosticStreak").textContent ===
        "No settled trades",
    );
    await page.select("#diagnosticStrategy", "digit_differ");
    await page.waitForFunction(
      () => document.querySelectorAll("#payoutRows tr").length === 3,
    );
    if (
      (await page.$eval("#diagnosticStrategy", (e) => e.value)) !==
      "digit_differ"
    )
      throw new Error("Strategy diagnostic selection failed");
    if (
      !(await page.$eval("#diagnosticStreak", (e) =>
        e.textContent.includes("consecutive losses"),
      ))
    )
      throw new Error("Missing settled-outcome risk diagnostics");
    if (
      !(await page.$eval("#datasetIdentity", (e) =>
        e.textContent.includes("engine 2.6.0"),
      ))
    )
      throw new Error("Missing dataset identity/version");
    if (
      !(await page.$eval("#evidenceData", (e) =>
        e.textContent.includes("held-out ticks"),
      ))
    )
      throw new Error("Missing evidence summary");
    await page.screenshot({
      path: path.join(artifactDir, "quantgent-research.png"),
      fullPage: true,
    });
    await page.click(".top-right [data-quant-guide]");
    await page.click("#qgPractice");
    if (!(await page.$eval("#exportReport", (e) => e.disabled)))
      throw new Error("New dataset retained an old exported report");
    if ((await page.$$eval("#researchEquity svg", (e) => e.length)) !== 0)
      throw new Error("New dataset retained stale equity paths");
    await page.click('[data-view="connections"]');
    await page.type("#jseSymbol", "NCBFG");
    await page.type("#jseSource", "Browser fixture broker export");
    const csv = path.join(os.tmpdir(), "quant-browser-jse.csv");
    fs.writeFileSync(
      csv,
      "date,open,high,low,close,volume\n" +
        candles()
          .map((c) =>
            [
              new Date(c.time * 1000).toISOString(),
              c.open,
              c.high,
              c.low,
              c.close,
              100,
            ].join(","),
          )
          .join("\n"),
    );
    await (await page.$("#jseFile")).uploadFile(csv);
    await page.click("#importJse");
    await page.waitForFunction(
      () => document.getElementById("marketTitle").textContent === "JSE:NCBFG",
    );
    await page.waitForSelector("#chartEmpty[hidden]");
    await page.waitForSelector("#jseNotice:not([hidden])");
    await page.click('[data-view="connections"]');
    await page.select("#equityVenue", "US");
    await page.$eval("#jseSymbol", (e) => (e.value = "AAPL"));
    await page.click("#importJse");
    await page.waitForFunction(
      () => document.getElementById("marketTitle").textContent === "US:AAPL",
    );
    await page.waitForSelector("#derivTicket[hidden]");
    await page.click('[data-view="trade"]');
    await page.evaluate(() =>
      document.getElementById("watchlist").querySelector("button")?.click(),
    );
    await page.waitForFunction(
      () =>
        document.getElementById("marketTitle").textContent ===
          "Volatility 10" &&
        document.getElementById("marketMeta").textContent.includes("Deriv"),
    );
    await page.setViewport({ width: 390, height: 844 });
    await page.waitForFunction(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll("#chart canvas")].every(
          (c) => c.getBoundingClientRect().width <= innerWidth,
        ),
    );
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        ),
    );
    await page.waitForSelector("#toast[hidden]");
    await page.screenshot({
      path: path.join(artifactDir, "quantgent-mobile.png"),
      fullPage: true,
    });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    );
    if (overflow) throw new Error("Mobile horizontal overflow");
    await page.click(".rail-tab[data-quant-guide]");
    await page.waitForSelector("#quantGuide[open]");
    if (
      !(await page.$eval("#qgAccount", (e) =>
        e.textContent.includes("DEMO ACCOUNT"),
      ))
    )
      throw new Error("Guide lost demo-account context");
    await page.screenshot({
      path: path.join(artifactDir, "quantgent-guide-mobile.png"),
      fullPage: true,
    });
    if (
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      )
    )
      throw new Error("Mobile guide horizontal overflow");
    await page.keyboard.press("Escape");
    await page.waitForFunction(
      () => !document.getElementById("quantGuide").open,
    );
    await page.click(".es-close");
    await page.waitForSelector('.eden-stage[data-surface="eden"]');
    await page.waitForFunction(() =>
      document
        .querySelector(".es-face")
        .getAnimations()
        .every((a) => a.playState !== "running"),
    );
    await page.screenshot({
      path: path.join(artifactDir, "quantgent-eden-center-mobile.png"),
      fullPage: true,
    });
    if (
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      )
    )
      throw new Error("Central mobile stage overflow");
    if (errors.length) throw new Error(errors.join("\n"));
    console.log(
      "PASS browser: guided demo setup, glossary search, saved guide progress, passive navigation, labelled practice data, stale comparison rejection, candle rendering, automation opt-in, persistent drawings, research diagnostics, JSE/U.S. imports and mobile guide/layout.",
    );
  } finally {
    if (browser) await browser.close();
    for (const { engine, client } of f.setup.engines.values()) {
      if (engine) await engine.stop();
      client.close();
    }
    await new Promise((r) => f.server.close(r));
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
