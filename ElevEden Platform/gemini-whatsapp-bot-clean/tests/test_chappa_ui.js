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
    const centered = await page.$eval(".es-face", (e) => {
      const r = e.getBoundingClientRect();
      return { width: r.width, x: r.x + r.width / 2 };
    });
    assert(centered.width >= 300, "Eden is a large central presence");
    assert(
      Math.abs(centered.x - 750) < 5,
      "Eden starts in the horizontal centre",
    );
    await page.screenshot({
      path: path.join(out, "chappa-eden-center.png"),
      fullPage: true,
    });
    await page.setViewport({ width: 1366, height: 768 });
    await page.waitForFunction(() => {
      const f = document.querySelector(".es-face"),
        c = f.querySelector("canvas");
      return c.getBoundingClientRect().width <= f.clientWidth + 1;
    });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
      "laptop width overflow",
    );
    assert(
      await page.$eval(
        ".es-face",
        (e) => e.getBoundingClientRect().width >= 240,
      ),
      "laptop core stays prominent",
    );
    await page.screenshot({
      path: path.join(out, "chappa-eden-laptop.png"),
      fullPage: true,
    });
    await page.setViewport({ width: 1500, height: 1060 });
    await page.click('[data-eden-action="tools"]');
    await page.waitForSelector('.eden-stage[data-surface="tools"]');
    await page.waitForSelector(
      ".es-panel:not([hidden]) .sidebar:not([hidden])",
    );
    assert.equal(
      (
        await page.evaluate(
          async () => await (await fetch("/api/history")).json(),
        )
      ).runs.length,
      0,
      "opening panels does not execute a command",
    );
    await page.click(".es-close");
    await page.waitForSelector('.eden-stage[data-surface="eden"]');
    await page.click('[data-eden-action="files"]');
    await page.waitForSelector("#explorer-modal:not(.hidden)", {
      visible: true,
    });
    assert.equal(
      await page.$eval("#explorer-modal", (e) => getComputedStyle(e).position),
      "static",
    );
    await page.click("#explorer-close-btn");
    await page.click('[data-eden-action="ask"]');
    await page.waitForSelector(".edc-panel:not([hidden])");
    await page.click(".edc-x");
    await page.click('[data-eden-action="history"]');
    await page.waitForSelector("#history-modal:not(.hidden)");
    assert.equal(
      await page.$eval("#history-modal", (e) => getComputedStyle(e).position),
      "static",
      "history opens beside Eden rather than covering the core",
    );
    await page.click("#history-close-btn");
    await page.click('[data-eden-action="tools"]');
    await page.type("#tool-search", "List Directory");
    await page.waitForFunction(
      () => document.querySelectorAll("#tool-list .tool-item").length === 1,
    );
    await page.click("#tool-list .tool-item");
    await page.waitForSelector('.eden-stage[data-surface="workspace"]');
    assert(
      (await page.$eval("#active-tool-title", (e) => e.textContent)).includes(
        "List Directory",
      ),
      "only use the harmless directory-listing fixture",
    );
    const field = "#fields-container input";
    const original = await page.$eval(field, (e) => e.value);
    await page.$eval(field, (e) => {
      e.value = "staged-folder";
      e.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await page.click(".es-close");
    await page.click('[data-eden-action="workspace"]');
    assert.equal(
      await page.$eval(field, (e) => e.value),
      "staged-folder",
      "closing a panel preserves configured fields",
    );
    await page.$eval(
      field,
      (e, value) => {
        e.value = value;
        e.dispatchEvent(new Event("input", { bubbles: true }));
      },
      original,
    );
    await page.click(".es-focus");
    await page.waitForSelector(".eden-stage.is-focused");
    await page.click(".es-focus");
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
    await page.$eval(".es-panel-body", (e) => {
      e.scrollTop = 0;
    });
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
    await page.waitForFunction(
      () =>
        document.querySelector(".es-face").getBoundingClientRect().width > 230,
    );
    await page.screenshot({
      path: path.join(out, "chappa-eden-center-mobile.png"),
      fullPage: true,
    });
    await page.click('[data-eden-action="workspace"]');
    await page.waitForSelector(".eden-stage.has-panel");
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
      "PASS specialist browser checks: large centred Eden core, side panels, inline history, expand/restore, single execution and fast queue, cloud/local desktop controls, mobile layout and WhatsApp-only Burmonte tabs.",
    );
  } finally {
    if (browser) await browser.close();
    await f.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
