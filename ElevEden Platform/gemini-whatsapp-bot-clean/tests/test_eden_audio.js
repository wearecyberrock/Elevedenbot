"use strict";
// Real local media playback under Chromium's gesture-required autoplay policy.
// No speech API, microphone, WhatsApp session or broker connection.
const assert = require("assert/strict"),
  fs = require("fs"),
  os = require("os"),
  path = require("path"),
  express = require("express"),
  puppeteer = require("puppeteer");
const { AccessService } = require("../modules/access/accessService");
(async () => {
  const root = path.resolve(__dirname, ".."),
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "eden-audio-"));
  const app = express(),
    access = new AccessService({
      file: path.join(dir, "users.json"),
      env: { SEED_DEMO_USERS: "true", 
        DASHBOARD_USER: "audio-admin",
        DASHBOARD_PASS: "audio-fixture-password123",
      },
    });
  access.install(app);
  app.use("/eden", express.static(path.join(root, "public/eden")));
  app.get("/sound-test", (q, r) =>
    r.send(
      '<!doctype html><html><body><div id="reactor" style="width:220px;height:220px"></div><button id="nav" data-view="research">Research</button><button data-eden-greet id="hello">Say hello</button><script>window.__energies=[];window.__sounds=[];window.addEventListener("eden:audio",e=>window.__energies.push(e.detail.energy));window.addEventListener("eden:sound",e=>window.__sounds.push(e.detail.kind));</script><script src="/eden/core.js"></script><script>EdenCore.create(document.getElementById("reactor"));</script></body></html>',
    ),
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const base = "http://127.0.0.1:" + server.address().port;
  let browser;
  try {
    assert.equal((await fetch(base + "/eden/audio.js")).status, 200);
    assert.equal((await fetch(base + "/eden/binary.js")).status, 200);
    const logo = await fetch(base + "/logo-mark.png", { redirect: "manual" });
    assert.equal(logo.status, 200, "the boot logo is available before sign-in");
    assert.match(logo.headers.get("content-type") || "", /^image\/png/);
    assert.equal(Buffer.from(await logo.arrayBuffer()).subarray(0, 8).toString("hex"), "89504e470d0a1a0a", "the logo response is PNG bytes, not a login page");
    assert.equal(
      (await fetch(base + "/eden/eden-voice.mp3")).status,
      200,
      "welcome media works without a dashboard or trader session",
    );
    assert.equal(
      (await fetch(base + "/api/auth/me")).status,
      401,
      "media access does not expose account APIs",
    );
    browser = await puppeteer.launch({
      executablePath:
        process.env.PUPPETEER_EXECUTABLE_PATH || "/usr/bin/chromium",
      headless: true,
      args: [
        "--no-sandbox",
        "--autoplay-policy=document-user-activation-required",
      ],
    });
    const errors = [];
    async function page() {
      const p = await browser.newPage();
      p.on("pageerror", (e) => errors.push(e.message));
      await p.setExtraHTTPHeaders({
        authorization:
          "Basic " +
          Buffer.from("audio-admin:audio-fixture-password123").toString(
            "base64",
          ),
      });
      await p.evaluateOnNewDocument(() => {
        if (navigator.mediaDevices)
          navigator.mediaDevices.getUserMedia = () => {
            window.__microphoneRequested = true;
            return Promise.reject(new Error("No microphone in this test"));
          };
      });
      return p;
    }
    const p = await page();
    await p.goto(base + "/sound-test");
    await p.waitForSelector(".eden-audio-dock");
    await p.evaluate(() => { const field=document.createElement('textarea');field.id='typing-fixture';document.body.append(field); });
    await p.type('#typing-fixture','Keep Eden moving while I type');
    assert.equal(await p.$eval('#reactor',e=>e.dataset.paused),'false','standalone input must not freeze the core');
    const pixels=await p.$eval('#reactor canvas',c=>{const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;return data.reduce((sum,v)=>sum+v,0);});
    await p.waitForFunction(before=>{const c=document.querySelector('#reactor canvas');return c.getContext('2d').getImageData(0,0,c.width,c.height).data.reduce((sum,v)=>sum+v,0)!==before;},{timeout:2000},pixels);
    assert.equal(await p.evaluate(()=>document.activeElement.id),'typing-fixture','typing animation needs no extra click');
    assert.equal(await p.evaluate(() => EdenAudio.settings.enabled), false);
    await p.click("#hello");
    await p.waitForSelector(".eden-audio-dock[open]");
    await p.click(".ea-enable");
    await p.waitForFunction(
      () => EdenAudio.settings.speaking && window.__energies.some((v) => v > 0),
    );
    assert.equal(
      await p.evaluate(() => window.__microphoneRequested || false),
      false,
    );
    await p.click("#nav");
    await p.waitForFunction(() => window.__sounds.includes("navigate"));
    await p.click(".ea-enable");
    assert.equal(await p.evaluate(() => EdenAudio.settings.speaking), false);
    assert.equal(await p.evaluate(() => window.__energies.at(-1)), 0);
    const silentCount = await p.evaluate(() => window.__sounds.length);
    await p.click("#nav");
    assert.equal(
      await p.evaluate(() => window.__sounds.length),
      silentCount,
      "mute stops navigation tones",
    );
    await p.click(".ea-voice");
    await p.click(".ea-enable");
    await p.$eval(".ea-volume", (e) => {
      e.value = "23";
      e.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await p.reload();
    await p.waitForFunction(() => !!window.EdenAudio);
    const settings = await p.evaluate(() => EdenAudio.settings);
    assert(settings.enabled && !settings.voice);
    assert.equal(settings.volume, 0.23);
    assert(!settings.speaking);
    await p.click("#hello");
    assert.equal(
      await p.evaluate(() =>
        document.activeElement.classList.contains("ea-voice"),
      ),
      true,
    );
    const corrupt = await page();
    await corrupt.evaluateOnNewDocument(() =>
      localStorage.setItem("eden-audio-v1", "null"),
    );
    await corrupt.goto(base + "/sound-test");
    await corrupt.waitForFunction(() => !!window.EdenAudio);
    assert.equal(
      await corrupt.evaluate(() => EdenAudio.settings.enabled),
      false,
      "malformed preferences fall back safely",
    );
    await corrupt.close();
    const blocked = await page();
    await blocked.evaluateOnNewDocument(() => {
      localStorage.setItem(
        "eden-audio-v1",
        JSON.stringify({ enabled: true, voice: true, volume: 0.4 }),
      );
    });
    await blocked.goto(base + "/sound-test");
    await blocked.waitForFunction(() =>
      document
        .querySelector(".ea-status")
        ?.textContent.includes("Click a control"),
    );
    assert.equal(
      await blocked.evaluate(() => EdenAudio.settings.speaking),
      false,
    );
    await blocked.click("#nav");
    await blocked.waitForFunction(() => EdenAudio.settings.speaking);
    await blocked.evaluate(() => EdenAudio.stop());
    const broken = await page();
    await broken.setCacheEnabled(false);
    await broken.setRequestInterception(true);
    broken.on("request", (r) =>
      r.url().endsWith("/eden/eden-voice.mp3") ? r.abort() : r.continue(),
    );
    await broken.goto(base + "/sound-test");
    await broken.waitForFunction(() => !!window.EdenAudio);
    await broken.click("#nav");
    await broken.waitForFunction(() =>
      document.querySelector(".ea-status").textContent.includes("unavailable"),
    );
    assert.equal(
      await broken.evaluate(() => EdenAudio.settings.speaking),
      false,
    );
    const login = await page();
    await login.evaluateOnNewDocument(() => {
      localStorage.setItem(
        "eden-audio-v1",
        JSON.stringify({ enabled: false, voice: true, volume: 0.4 }),
      );
    });
    await login.goto(base + "/login");
    await login.waitForSelector(".eden-sys[open] .eden-audio-dock");
    await login.click(".eden-audio-dock summary");
    await login.click(".ea-enable");
    await login.waitForFunction(() => EdenAudio.settings.speaking);
    await login.waitForFunction(() => !document.querySelector(".eden-sys"), {
      timeout: 14000,
    });
    assert.equal(
      await login.$eval(
        ".eden-audio-dock",
        (e) => e.parentElement === document.body,
      ),
      true,
      "audio controls survive boot removal",
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS Eden audio: actual local welcome playback, audio-driven core energy, navigation tones, immediate mute, saved voice/volume settings, autoplay recovery, missing media, modal boot controls and protected account APIs. No microphone or external requests.",
    );
  } finally {
    if (browser) await browser.close();
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
