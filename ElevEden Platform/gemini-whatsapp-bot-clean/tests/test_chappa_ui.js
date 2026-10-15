"use strict";
const assert = require("assert/strict"),
  path = require("path"),
  fs = require("fs"),
  os = require("os"),
  express = require("express"),
  puppeteer = require("puppeteer");
const { fixture } = require("./test_chappa_runtime");
(async () => {
  const f = await fixture();
  let browser;
  try {
    const root = path.join(__dirname, ".."),
      out =
        process.env.CHAPPA_UI_ARTIFACT_DIR ||
        path.join(os.tmpdir(), "chappa-ui-artifacts");
    fs.mkdirSync(out, { recursive: true });
    f.app.use("/eden", express.static(path.join(root, "public/eden")));
    f.app.get("/session.js", (q, r) =>
      r.sendFile(path.join(root, "public/session.js")),
    );
    f.app.get("/api/auth/me", (q, r) =>
      r.json({ username: "test-admin", role: "admin", instances: [] }),
    );
    f.app.get("/api/business", (q, r) =>
      r.json({ actor: { role: "admin", instances: [] }, businesses: [] }),
    );
    f.app.get("/api/platform/catalogue", (q, r) =>
      r.json({ bots: [], tools: [] }),
    );
    f.app.get("/api/catalog/downloads", (q, r) => r.json({ downloads: [] }));
    f.app.get("/socket.io/socket.io.js", (q, r) =>
      r
        .type("js")
        .send(
          "window.__socketEvents={};window.__socketWrites=[];window.io=()=>({connected:true,on:(n,f)=>(window.__socketEvents[n]||=[]).push(f),once(){},off(){},emit:(n,d)=>window.__socketWrites.push({n,d})});",
        ),
    );
    f.app.get("/burmonte", (q, r) =>
      r.sendFile(path.join(root, "public/index.html")),
    );
    browser = await puppeteer.launch({
      headless: true,
      executablePath:
        process.env.PUPPETEER_EXECUTABLE_PATH || "/usr/bin/chromium",
      args: ["--no-sandbox"],
    });
    const page = await browser.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.emulateMediaFeatures([
      { name: "prefers-reduced-motion", value: "reduce" },
    ]);
    await page.setExtraHTTPHeaders({
      authorization:
        "Basic " +
        Buffer.from("test-admin:fixture-password123").toString("base64"),
    });
    await page.setViewport({ width: 1500, height: 1060 });
    for (const name of ["run_started", "run_output", "run_completed"])
      f.io.on(name, (data) => {
        page
          .evaluate(
            (n, d) => {
              for (const fn of window.__socketEvents?.[n] || []) fn(d);
            },
            name,
            data,
          )
          .catch((e) => errors.push(e.message));
      });
    await page.goto(f.base + "/chappa/");
    await page.waitForSelector(".eden-specialist-core canvas");
    const intro = await page.$(".eden-boot[open] .eden-skip");
    if (intro) await intro.click();
    await page.waitForFunction(
      () => !document.querySelector(".eden-boot[open]"),
    );
    await page.waitForFunction(
      () => document.body.dataset.chappaHost === "linux",
    );
    await page.waitForFunction(
      () => document.getElementById("global-cwd-select").options.length > 1,
    );
    await page.waitForFunction(
      () => !document.getElementById("run-btn").disabled,
    );
    assert(await page.$eval("#open-vscode-btn", (b) => b.disabled));
    assert(
      (await page.$eval(".chappa-host-strip", (e) => e.textContent)).includes(
        "VPS",
      ),
    );
    await page.click(".eden-specialist-toggle");
    await page.waitForSelector(".eden-specialist.compact");
    await page.click(".eden-specialist-toggle");
    await page.evaluate(() =>
      [...document.querySelectorAll(".eden-specialist-actions button")]
        .find((b) => b.textContent === "History")
        .click(),
    );
    await page.waitForSelector("#history-modal:not(.hidden)");
    await page.click("#history-close-btn");
    await page.click("#run-btn");
    await page.waitForFunction(async () => {
      const r = await (await fetch("/api/history")).json();
      return r.runs.some((r) => r.exit_code === 0);
    });
    assert.equal(
      await page.evaluate(
        () =>
          window.__socketWrites.filter(
            (e) =>
              e.n === "pty_input" &&
              typeof e.d === "string" &&
              e.d.endsWith("\r") &&
              !e.d.startsWith("\x15cd "),
          ).length,
      ),
      0,
      "API command must not execute again through PTY",
    );
    await page.waitForFunction(
      () => !document.getElementById("run-btn").disabled,
    );
    await page.waitForFunction(() => {
      const c = document.querySelector(".eden-specialist-core canvas");
      return (
        c &&
        c
          .getContext("2d")
          .getImageData(0, 0, c.width, c.height)
          .data.some((v, i) => i % 4 === 3 && v > 0)
      );
    });
    await page.click("#queue-btn");
    await page.click("#queue-btn");
    await page.$eval("#run-queue-btn", (b) =>
      b.scrollIntoView({ block: "center", behavior: "instant" }),
    );
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        ),
    );
    assert.equal(
      await page.$eval(".edc-panel", (e) => getComputedStyle(e).display),
      "none",
      "Hidden Eden console must not block command controls",
    );
    await page.click("#run-queue-btn");
    await page.waitForFunction(
      async () => {
        const d = await (await fetch("/api/history")).json();
        return (
          d.runs.filter((r) => r.exit_code === 0).length === 3 &&
          document.getElementById("queue-panel").classList.contains("hidden") &&
          !document.getElementById("run-queue-btn").disabled
        );
      },
      { timeout: 10000 },
    );
    await page.screenshot({
      path: path.join(out, "chappa-desktop.png"),
      fullPage: true,
    });
    await page.setRequestInterception(true);
    page.on("request", (r) =>
      r.url().endsWith("/api/chappa/runtime")
        ? r.respond({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              platform: "win32",
              label: "Windows / WSL",
              hostname: "fixture-laptop",
              workspace: "C:\\project",
              commandWorkspace: "/home/fixture",
              desktopActions: true,
              tools: [],
              note: "Commands execute locally in WSL on this laptop.",
            }),
          })
        : r.continue(),
    );
    await page.reload();
    await page.waitForFunction(
      () => document.body.dataset.chappaHost === "win32",
    );
    assert.equal(
      await page.$eval("#open-vscode-btn", (b) => b.disabled),
      false,
    );
    assert(
      (await page.$eval(".chappa-host-strip", (e) => e.textContent)).includes(
        "locally in WSL",
      ),
    );
    await page.setViewport({ width: 390, height: 844 });
    await page.screenshot({
      path: path.join(out, "chappa-mobile.png"),
      fullPage: true,
    });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
      "mobile overflow",
    );
    await page.setViewport({ width: 1500, height: 1060 });
    await page.evaluate(() => localStorage.setItem("burmonte_tab", "nexus"));
    await page.goto(f.base + "/burmonte");
    await page.waitForFunction(
      () => document.body.dataset.workspace === "burmonte",
    );
    assert.equal(await page.$$eval("[data-specialist]", (e) => e.length), 0);
    assert.equal(
      await page.$eval(
        ".tabs [data-tab=nexus]",
        (e) => getComputedStyle(e).display,
      ),
      "none",
    );
    assert.equal(
      await page.$eval(".tabs [data-tab=live]", (e) =>
        e.getAttribute("aria-selected"),
      ),
      "true",
    );
    await page.evaluate(() => showTab("nexus"));
    assert.equal(
      await page.$eval(".tabs [data-tab=live]", (e) =>
        e.getAttribute("aria-selected"),
      ),
      "true",
    );
    if (errors.length) throw new Error(errors.join("\n"));
    console.log(
      "PASS specialist browser checks: red Eden canvas and collapse, history, single execution and fast command queue, cloud/local desktop controls, mobile layout and WhatsApp-only Burmonte tabs.",
    );
  } finally {
    if (browser) await browser.close();
    await f.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
