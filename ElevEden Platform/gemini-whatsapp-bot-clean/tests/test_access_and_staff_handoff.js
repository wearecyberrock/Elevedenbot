const assert = require("assert/strict"),
  fs = require("fs"),
  os = require("os"),
  path = require("path"),
  express = require("express");
const { AccessService } = require("../modules/access/accessService"),
  { InstanceService } = require("../modules/instances/instanceService"),
  { setupInstances } = require("../modules/instances/routes"),
  { setupBusinessRoutes } = require("../modules/access/businessRoutes"),
  {
    parseCommand,
    appendOwnerLesson,
  } = require("../modules/access/ownerCommands"),
  { openHandoff, viewHandoff } = require("../modules/handoff/handoff");
async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "eleveden-access-test-"));
  let server;
  try {
    const access = new AccessService({
      file: path.join(dir, "users.json"),
      env: { SEED_DEMO_USERS: "true",  DASHBOARD_USER: "test-admin", DASHBOARD_PASS: "test-admin-pass" },
    });
    assert.equal(access.authenticate("burmonte", "123").role, "owner");
    assert(!fs.readFileSync(access.file, "utf8").includes('"password"'));
    assert(!access.authenticate("burmonte", "wrong"));
    access.upsert({
      username: "alpha-owner",
      role: "owner",
      instances: ["alpha"],
      password: "owner-test-pass",
    });
    access.upsert({
      username: "alpha-staff",
      role: "staff",
      instances: ["alpha"],
      password: "staff-test-pass",
    });
    access.upsert({
      username: "beta-owner",
      role: "owner",
      instances: ["beta"],
      password: "beta-test-pass",
    });
    const app = express();
    access.install(app);
    const instances = new InstanceService({
      root: path.join(dir, "instances"),
    });
    for (const id of ["alpha", "beta"])
      instances.create({
        id,
        playbook: "Approved " + id,
        credentials: [
          { provider: "openai", variable: id.toUpperCase() + "_KEY" },
        ],
        ownerPhone: "18765550001",
      });
    setupInstances(app, { service: instances, access });
    app.get("/api/chappa/secret", (req, res) => res.json({ terminal: true }));
    const chats = {
        "18765550123@c.us": [
          { role: "user", text: "Talk to a person", at: Date.now() },
        ],
      },
      attention = {
        "18765550123@c.us": openHandoff(null, "Support", Date.now() - 600000),
      };
    const sent = [];
    const alpha = instances.entry("alpha");
    Object.assign(alpha.state, { chats, attention });
    alpha.client = {
      sendMessage: async (chat, text) => {
        sent.push({ chat, text });
      },
    };
    alpha.status = "connected";
    instances.persist(alpha);
    setupBusinessRoutes(app, {
      access,
      instances,
      primary: {
        adminNumbers: () => require('../modules/access/adminNumbers').primaryNumbers(dir,{}),
        setAdminNumbers: numbers => require('../modules/access/adminNumbers').savePrimaryNumbers(dir,numbers),
        status: () => ({ status: "disconnected" }),
        store: () => ({
          chats: {},
          profiles: {},
          attention: {},
          closed: [],
          persist: () => {},
        }),
      },
    });
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const base = "http://127.0.0.1:" + server.address().port;
    async function login(username, password) {
      const r = await fetch(base + "/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      assert.equal(r.status, 200);
      return r.headers.get("set-cookie").split(";")[0];
    }
    const owner = await login("alpha-owner", "owner-test-pass"),
      staff = await login("alpha-staff", "staff-test-pass");
    async function request(
      url,
      { method = "GET", body, cookie = owner, csrf = true } = {},
    ) {
      return fetch(base + url, {
        method,
        headers: {
          cookie,
          "content-type": "application/json",
          ...(csrf ? { "X-Eleveden-Request": "1" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    }
    const administrator = await login('test-admin','test-admin-pass');
    for (const cookie of [owner,staff]) {
      assert.equal((await request('/api/business/alpha/admin-numbers',{cookie})).status,403);
      assert.equal((await request('/api/business/alpha/admin-numbers',{method:'PUT',cookie,body:{adminNumbers:['18765550222']}})).status,403);
    }
    assert.equal((await request('/api/instances/alpha',{method:'PUT',body:{adminNumbers:['18765550222']}})).status,403);
    assert.equal((await request('/api/business/alpha/admin-numbers',{method:'PUT',cookie:administrator,csrf:false,body:{adminNumbers:[]}})).status,403);
    assert.equal((await request('/api/business/alpha/admin-numbers',{method:'PUT',cookie:administrator,body:{adminNumbers:['bad']}})).status,400);
    let permissions = await request('/api/business/alpha/admin-numbers',{method:'PUT',cookie:administrator,body:{adminNumbers:['+1 (876) 555-0001','18765550002']}});
    assert.equal(permissions.status,200);
    assert.deepEqual((await permissions.json()).adminNumbers,['18765550001','18765550002']);
    await instances.handle('alpha',{id:'second-admin',chat:'18765550002@c.us',text:'CMD: status'});
    assert.match(sent.at(-1).text,/connected/);
    instances.setAdminNumbers('alpha',[]);
    assert((await instances.handle('alpha',{id:'revoked-owner',chat:'18765550001@c.us',text:'cmd: status'})).commandDenied);
    instances.setAdminNumbers('alpha',['18765550001']);
    assert.deepEqual(new InstanceService({root:path.join(dir,'instances')}).entry('alpha').config.adminNumbers,['18765550001']);
    sent.length = 0;
    assert.equal((await request('/api/business/primary/admin-numbers',{cookie:owner})).status,403);
    const primaryPermission = await request('/api/business/primary/admin-numbers',{method:'PUT',cookie:administrator,body:{adminNumbers:['18765550003']}});
    assert.equal(primaryPermission.status,200);
    assert.deepEqual((await (await request('/api/business/primary/admin-numbers',{cookie:administrator})).json()).adminNumbers,['18765550003']);
    assert.deepEqual(alpha.config.adminNumbers,['18765550001']);
    require('../modules/access/adminNumbers').savePrimaryNumbers(dir,['18765550001']);
    assert.equal((await fetch(base + "/api/instances")).status, 401);
    assert.deepEqual(
      (await (await request("/api/business")).json()).businesses.map(
        (i) => i.id,
      ),
      ["alpha"],
    );
    assert.equal((await request("/api/chappa/secret")).status, 403);
    assert.equal((await request("/api/access/users")).status, 403);
    assert.equal((await request("/api/instances/beta/chats")).status, 403);
    assert.equal((await request("/api/business/beta/chats")).status, 403);
    assert.deepEqual(
      (await (await request("/api/instances")).json()).instances.map(
        (i) => i.id,
      ),
      ["alpha"],
    );
    assert.equal(
      (
        await request("/api/instances/alpha", {
          method: "PUT",
          body: { credentials: [{ provider: "openai", variable: "BETA_KEY" }] },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await request("/api/business/alpha/command", {
          method: "POST",
          cookie: staff,
          body: { command: "cmd: learn steal" },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await request("/api/business/alpha/assign", {
          method: "POST",
          body: { chat: "18765550123@c.us", assignee: "alpha-staff" },
          csrf: false,
        })
      ).status,
      403,
    );
    let r = await request("/api/business/alpha/assign", {
      method: "POST",
      body: { chat: "18765550123@c.us", assignee: "beta-owner" },
    });
    assert.equal(r.status, 400);
    r = await request("/api/business/alpha/assign", {
      method: "POST",
      cookie: staff,
      body: { chat: "18765550123@c.us", assignee: "alpha-staff" },
    });
    assert.equal(r.status, 200);
    assert((await r.json()).overdue);
    r = await request("/api/business/alpha/reply", {
      method: "POST",
      cookie: staff,
      body: { chat: "18765550123@c.us", text: "We can help you." },
    });
    assert.equal(r.status, 200);
    assert.equal(sent.length, 1);
    assert.equal(alpha.state.attention["18765550123@c.us"].status, "responded");
    assert(alpha.state.attention["18765550123@c.us"].firstReplyAt);
    assert.equal(
      viewHandoff(alpha.state.attention["18765550123@c.us"]).overdue,
      false,
    );
    r = await request("/api/business/alpha/resolve", {
      method: "POST",
      cookie: staff,
      body: { chat: "18765550123@c.us" },
    });
    assert.equal(r.status, 200);
    assert.equal(Object.keys(alpha.state.attention).length, 0);
    assert.equal(alpha.state.closedHandoffs[0].resolvedBy, "alpha-staff");
    assert.equal(
      (await request("/api/business/alpha/backup", { cookie: staff })).status,
      403,
    );
    assert.equal((await request("/api/business/alpha/backup")).status, 200);
    r = await request("/api/business/alpha/command", {
      method: "POST",
      body: { command: "CMD: learn Keep Jamaican Dollar prices clear." },
    });
    assert.equal(r.status, 403);
    assert.equal(alpha.config.playbook, "Approved alpha");
    r = await request("/api/business/alpha/command", {method:"POST", cookie:administrator, body:{command:"cmd: learn Keep Jamaican Dollar prices clear."}});
    assert.equal(r.status, 200);
    assert.match(alpha.config.playbook, /Keep Jamaican Dollar/);
    assert.equal(instances.entry("beta").config.playbook, "Approved beta");
    assert.equal(
      (
        await request("/api/business/alpha/customer", {
          method: "DELETE",
          body: { chat: "18765550123@c.us", confirm: "wrong" },
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await request("/api/business/alpha/customer", {
          method: "DELETE",
          body: { chat: "18765550123@c.us", confirm: "18765550123@c.us" },
        })
      ).status,
      200,
    );
    assert.equal(Object.keys(alpha.state.chats).length, 0);
    assert(alpha.state.deletedCustomers["18765550123@c.us"]);
    const restored = new InstanceService({ root: path.join(dir, "instances") });
    assert.equal(
      restored.entry("alpha").config.playbook,
      alpha.config.playbook,
    );
    assert(restored.entry("alpha").state.deletedCustomers["18765550123@c.us"]);
    for (const text of [
      "cmd: learn Mi shop opens at 9 AM.",
      "cmdlearn: Mi shop opens at 9 AM.",
      "CMD : LEARN Mi shop opens at 9 AM.",
    ])
      assert.deepEqual(parseCommand(text), {
        name: "learn",
        argument: "Mi shop opens at 9 AM.",
      });
    assert.equal(parseCommand("cmd: test").name, "test");
    assert.equal(parseCommand("cmd: unknown").name, "unknown");
    assert.equal(parseCommand("a normal message"), null);
    const lesson = path.join(dir, "playbook.md");
    appendOwnerLesson(lesson, "Always ask staff for prices.");
    appendOwnerLesson(lesson, "Always ask staff for prices.");
    assert.equal(fs.readFileSync(lesson, "utf8").match(/RULE:/g).length, 1);
    assert.throws(() => appendOwnerLesson(lesson, "password=secret"));
    alpha.status = "connected";
    const denial = await instances.handle("alpha", {
      id: "cmd-denied",
      chat: "18765550222@c.us",
      text: "cmd:learn Change the price",
    });
    assert(denial.commandDenied);
    await instances.handle("alpha", {
      id: "cmd-owner",
      chat: "18765550001@c.us",
      text: "cmd:learn Be clear and helpful.",
    });
    assert(!/Be clear and helpful/.test(alpha.config.playbook));
    await instances.handle("alpha", {id:"cmd-creator",chat:"18768090451@c.us",text:"cmd:learn Be clear and helpful."});
    assert.match(alpha.config.playbook, /Be clear and helpful/);
    assert.equal(instances.entry("beta").config.playbook, "Approved beta");
    access.upsert({
      username: "alpha-owner",
      role: "owner",
      instances: ["alpha"],
      password: "replacement-pass",
    });
    assert.equal((await request("/api/auth/me")).status, 401);
    assert(!access.authenticate("alpha-owner", "owner-test-pass"));
    assert(access.authenticate("alpha-owner", "replacement-pass"));
    // Exercise the actual primary WhatsApp handler, including sender authorization and reset scope.
    const vm = require("vm"),
      { createRequire } = require("module");
    const source = fs.readFileSync(path.join(__dirname, "../index.js"), "utf8");
    const rootRequire = createRequire(path.join(__dirname, "../index.js"));
    const ctx = {
      require: (name) =>
        name === "./media.js"
          ? { handleMediaMessage: async () => false }
          : rootRequire(name),
      __dirname: dir,
      fs,
      path,
      process: { env: { ADMIN_PHONE: "18765550001" } },
      guardrailsEnabled: false,
      sessionManager: null,
      ignoredChats: {},
      contactProfiles: {},
      userHistories: {
        "18765550001@c.us": [
          { role: "user", parts: [{ text: "Old owner test" }] },
        ],
        "18765550999@c.us": [
          { role: "user", parts: [{ text: "Keep other customer" }] },
        ],
      },
      humanHandoffs: {},
      playbookText: "",
      PLAYBOOK_FILE: path.join(dir, "knowledge", "playbook.md"),
      configVersions: { snapshot() { return null; } },
      isBotReady: true,
      legacyReplyGateway: { getStatus: () => ({ waiting: 0 }) },
      client: null,
      apiKeys: [],
      currentKeyIndex: 0,
      hydratePrimaryHistory: async () => {},
      saveContactProfiles: () => {},
      noteDailyChat: () => {},
      saveMemory: () => {},
      savePrimaryHandoffs: () => {},
      io: { emit: () => {} },
      guiLog: () => {},
      alertTeamMember: async () => {},
      isHandoffActive: () => false,
      guardrails: { redactSecrets: (t) => t },
    };
    vm.createContext(ctx);
    vm.runInContext(
      source.slice(
        source.indexOf("async function primaryOwnerCommand("),
        source.indexOf("require('./modules/access/businessRoutes')"),
      ),
      ctx,
    );
    vm.runInContext(
      source.slice(
        source.indexOf("async function handleIncomingMessage("),
        source.indexOf(
          "// ---------- Socket handlers for device management ----------",
        ),
      ),
      ctx,
    );
    const replies = [];
    async function commandFrom(from, body) {
      await ctx.handleIncomingMessage({
        from,
        body,
        id: { _serialized: body },
        getContact: async () => ({}),
        reply: async (text) => replies.push(text),
      });
    }
    await commandFrom(
      "18765550999@c.us",
      "cmdlearn: Do not accept this instruction.",
    );
    assert.match(replies.at(-1), /configured business owner/);
    assert(!fs.existsSync(path.join(dir, "knowledge/playbook.md")));
    await commandFrom("18765550001@c.us", "CMD: learn Keep JMD Prices Clear.");
    assert.match(replies.at(-1), /Creator \/ Admin access required/);
    assert(!fs.existsSync(path.join(dir, "knowledge/playbook.md")));
    await commandFrom("18768090451@c.us", "CMD: learn Keep JMD Prices Clear.");
    assert.match(replies.at(-1), /Owner instruction saved/);
    assert.match(
      fs.readFileSync(path.join(dir, "knowledge/playbook.md"), "utf8"),
      /Keep JMD Prices Clear/,
    );
    await commandFrom("18765550001@c.us", "cmd: status");
    assert.match(replies.at(-1), /connected/);
    const {savePrimaryNumbers} = require('../modules/access/adminNumbers');
    savePrimaryNumbers(dir,['18765550002']);
    await commandFrom('18765550002@c.us','CMD: status');
    assert.match(replies.at(-1),/connected/);
    await commandFrom('18765550001@c.us','cmd: status');
    assert.match(replies.at(-1),/selected admin/);
    savePrimaryNumbers(dir,[]);
    await commandFrom('18765550002@c.us','cmd: status');
    assert.match(replies.at(-1),/selected admin/);
    savePrimaryNumbers(dir,['18765550001']);
    await commandFrom("18765550001@c.us", "cmd: test");
    assert.equal(ctx.userHistories["18765550001@c.us"], undefined);
    assert(ctx.userHistories["18765550999@c.us"]);
    const disk = new AccessService({ file: access.file, env: access.env });
    assert(disk.authenticate("alpha-owner", "replacement-pass"));
    assert(!fs.readFileSync(access.file, "utf8").includes("replacement-pass"));
    console.log(
      "PASS: hashed business logins, revoked sessions, owner/staff permissions, cross-business denial, credential binding protection, CSRF, staff assignment/reply/resolve, scoped backup/deletion and owner commands.",
    );
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
