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
    await page.click(".eden-specialist-toggle");
    await page.waitForSelector(".eden-specialist.compact");
    await page.click(".eden-specialist-toggle");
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
    await page.screenshot({
      path: path.join(artifactDir, "quantgent-research.png"),
      fullPage: true,
    });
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
    await page.setViewport({ width: 390, height: 844 });
    await page.screenshot({
      path: path.join(artifactDir, "quantgent-mobile.png"),
      fullPage: true,
    });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    );
    if (overflow) throw new Error("Mobile horizontal overflow");
    if (errors.length) throw new Error(errors.join("\n"));
    console.log(
      "PASS browser: signup, app ID/token connection, real chart-library rendering, persistent drawing, six-strategy research, CSV/JSE import and mobile layout.",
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
