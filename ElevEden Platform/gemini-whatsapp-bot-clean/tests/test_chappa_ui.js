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
    // Chappa opens straight into its workspace: tool list beside the command desk.
    // Eden's core lives in the Eden shell, so Chappa draws none of its own.
    assert.equal(await page.$(".eden-stage"), null, "Chappa draws no Eden core of its own");
    assert(
      await page.$eval(".sidebar", (e) => e.getBoundingClientRect().width > 200),
      "tool list visible on desktop",
    );
    assert(
      await page.$eval(".main-content", (e) => e.getBoundingClientRect().width > 600),
      "command desk visible beside the tool list",
    );
    await page.screenshot({ path: path.join(out, "chappa-workspace.png"), fullPage: true });
    await page.setViewport({ width: 1366, height: 768 });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
      "laptop width overflow",
    );
    assert(
      await page.evaluate(() => document.documentElement.scrollHeight > innerHeight),
      "long workspaces grow the browser document",
    );
    assert.deepEqual(
      await page.evaluate(() =>
        [".main-content", ".sidebar .tool-nav", ".workspace-body", ".queue-items-list"]
          .filter((selector) => {
            const el = document.querySelector(selector);
            return el && /auto|scroll/.test(getComputedStyle(el).overflowY);
          }),
      ),
      [],
      "workspace, library and queue use the page scroll",
    );
    await page.screenshot({ path: path.join(out, "chappa-laptop.png"), fullPage: true });
    await page.setViewport({ width: 1500, height: 1060 });
    assert.equal(
      (await page.evaluate(async () => await (await fetch("/api/history")).json())).runs.length,
      0,
      "opening the workspace does not execute a command",
    );
    // Tool groups collapse and reopen (the group holding the selected tool always stays open).
    const groupLabel = await page.evaluateHandle(() =>
      [...document.querySelectorAll("#tool-list .tool-group")]
        .find((g) => !g.querySelector(".tool-item.active"))
        ?.querySelector(".tool-group-label"),
    );
    if (groupLabel.asElement()) {
      await groupLabel.asElement().click();
      await page.waitForSelector("#tool-list .tool-group.c2-collapsed");
      await page.click("#tool-list .tool-group.c2-collapsed .tool-group-label");
      await page.waitForFunction(() => !document.querySelector("#tool-list .tool-group.c2-collapsed"));
    }
    await page.click("#open-explorer-btn");
    await page.waitForSelector("#explorer-modal:not(.hidden)", { visible: true });
    await page.click("#explorer-close-btn");
    await page.click(".edc-launch");
    await page.waitForSelector(".edc-panel:not([hidden])");
    await page.click(".edc-x");
    await page.click("#view-history-btn");
    await page.waitForSelector("#history-modal:not(.hidden)");
    await page.click("#history-close-btn");
    await page.type("#tool-search", "List Directory");
    await page.waitForFunction(
      () => document.querySelectorAll("#tool-list .tool-item").length === 1,
    );
    await page.click("#tool-list .tool-item");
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
    await page.click("#view-history-btn");
    await page.waitForSelector("#history-modal:not(.hidden)");
    await page.click("#history-close-btn");
    assert.equal(
      await page.$eval(field, (e) => e.value),
      "staged-folder",
      "opening and closing a dialog preserves configured fields",
    );
    await page.$eval(
      field,
      (e, value) => {
        e.value = value;
        e.dispatchEvent(new Event("input", { bubbles: true }));
      },
      original,
    );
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
    await page.$eval(".main-content", (e) => {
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
    // Phone: Tools expands an in-page library, so its full contents use page scrolling.
    await page.setViewport({ width: 390, height: 844 });
    await page.waitForSelector(".c2-tools-toggle", { visible: true });
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".sidebar")).display === "none");
    await page.click(".c2-tools-toggle");
    await page.waitForSelector(".sidebar", { visible: true });
    assert(
      await page.evaluate(() => {
        const sidebar = document.querySelector(".sidebar"),
          bar = document.querySelector(".top-bar"),
          library = document.querySelector(".sidebar .tool-nav");
        return getComputedStyle(sidebar).position === "static" &&
          sidebar.getBoundingClientRect().top >= bar.getBoundingClientRect().bottom - 1 &&
          getComputedStyle(library).overflowY === "visible" &&
          library.scrollHeight <= library.clientHeight + 1;
      }),
      "phone library opens beneath the header and grows the page",
    );
    await page.screenshot({ path: path.join(out, "chappa-mobile-tools.png") });
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.body.classList.contains("c2-drawer"));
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
      "PASS Chappa browser checks: document scrolling, inline phone tool library, collapsible tool groups, dialogs keep staged fields, single execution and fast queue, cloud/local desktop controls and WhatsApp-only Burmonte tabs.",
    );
  } finally {
    if (browser) await browser.close();
    await f.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
