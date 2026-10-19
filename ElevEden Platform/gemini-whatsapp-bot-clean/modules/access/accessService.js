const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const basic = require("basic-auth");
const { canAccessTenant, isFullClient, ALL } = require("./policy");
// What "System" means for a client who otherwise has everything ("*"): the admin area, server settings,
// user management, diagnostics and anything that runs commands or reads files on the server itself.
const SYSTEM_PAGES = new Set(["/", "/system", "/access", "/platform"]);
const SYSTEM_API = ["/api/access/", "/api/system/", "/api/manager/", "/api/rules/", "/angel", "/api/angel"];
const SERVER_SHELL_API = ["/api/run", "/api/pty/", "/api/tools/exec", "/api/godeye/", "/chappa/viewer", "/api/osint/scan", "/api/tree", "/api/directories", "/api/ls", "/api/inspect", "/api/open-external", "/api/chappa/runtime", "/api/chappa/nose", "/api/chappa/fusion", "/api/chappa/commands", "/api/chains/", "/api/saved-actions", "/api/custom-tools", "/api/antigravity-inbox", "/api/dir-files", "/api/cancel"];
function isSystemPath(p, env = process.env) {
  if (p === '/api/eden/chat') return false;
  if (['/hermes-ui', '/hermes-ui.html', '/qr', '/eden/qr', '/qr.png'].includes(p) || p.startsWith('/api/eden/') || p.startsWith('/api/dual/') || p.startsWith('/api/pair/')) return true;
  if (SYSTEM_PAGES.has(p) || SYSTEM_API.some((x) => p.startsWith(x))) return true;
  return env.CLIENT_SHELL_ACCESS !== "true" && SERVER_SHELL_API.some((x) => p === x || p.startsWith(x.endsWith("/") ? x : x + "/"));
}
const { safeCompare } = require("express-basic-auth");
// An easy-to-guess password: short, digits only, or a well-known default.
const isWeakPassword = (p) => { p = String(p || ""); return p.length < 10 || /^d+$/.test(p) || /^(password|qwerty|admin|letmein|123)/i.test(p); };
function hash(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  return salt + ":" + crypto.scryptSync(password, salt, 64).toString("hex");
}
function verify(password, digest) {
  try {
    const [salt, key] = digest.split(":");
    return crypto.timingSafeEqual(
      Buffer.from(key, "hex"),
      crypto.scryptSync(password, salt, 64),
    );
  } catch {
    return false;
  }
}
class AccessService {
  constructor({
    file = path.join(__dirname, "../../data/access/users.json"),
    env = process.env,
  } = {}) {
    this.file = file;
    this.env = env;
    this.sessions = new Map();
    this.attempts = new Map();
    this.users = fs.existsSync(file)
      ? JSON.parse(fs.readFileSync(file, "utf8"))
      : [];
    // Demo accounts (owner/burmonte/staff, password "123") are created only when SEED_DEMO_USERS=true is set, for
    // local demos and tests. A real installation starts with the configured administrator alone and creates its
    // owner and staff accounts from the Access panel, so no account ever has a password that is written in code.
    if ((!fs.existsSync(file) || !this.users.length) && String(this.env.SEED_DEMO_USERS) === "true") {
      this.users = [
        {
          username: "owner",
          passwordHash: hash("123"),
          weakPassword: true,
          role: "owner",
          instances: ["primary"],
          enabled: true,
        },
        {
          username: "burmonte",
          passwordHash: hash("123"),
          weakPassword: true,
          role: "owner",
          instances: ["primary"],
          enabled: true,
        },
        {
          username: "staff",
          passwordHash: hash("123"),
          weakPassword: true,
          role: "staff",
          instances: ["primary"],
          enabled: true,
        },
      ];
      this.save();
    }
  }
  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(this.file + ".tmp", JSON.stringify(this.users, null, 2), {
      mode: 0o600,
    });
    fs.renameSync(this.file + ".tmp", this.file);
  }
  public(u) {
    return {
      username: u.username,
      role: u.role,
      instances: u.instances || [],
      enabled: u.enabled !== false,
      ...(u.toolPermissions ? { toolPermissions: u.toolPermissions } : {}),
    };
  }
  authenticate(username, password) {
    if (password.length > 128 || username.length > 48) return null;
    // The built-in administrator has no default password: with neither DASHBOARD_PASS nor ADMIN_PASSWORD set, that
    // login is disabled (accounts from the users file still work) instead of accepting a value anyone can read here.
    const admin = this.env.DASHBOARD_USER || this.env.ADMIN_USER || "admin",
      pass = String(this.env.DASHBOARD_PASS || this.env.ADMIN_PASSWORD || "");
    const isAdminUser = safeCompare(username, admin) || safeCompare(username, "admin") || safeCompare(username, "creator");
    const isAdminPass = pass.length > 0 && safeCompare(password, pass);
    if (isAdminUser)
      return isAdminPass ? { username: admin, role: "admin", instances: [], enabled: true } : null;
    const u = this.users.find(
      (u) => u.username === username && u.enabled !== false,
    );
    if (!u || !verify(password, u.passwordHash)) return null;
    if (!!u.weakPassword !== isWeakPassword(password)) { u.weakPassword = isWeakPassword(password); this.save(); }
    return this.public(u);
  }
  actor(req) {
    const token = String(req.headers.cookie || "")
      .split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith("eleveden_session="))
      ?.slice(17);
    const session = this.sessions.get(token);
    if (session && session.expires > Date.now()) {
      const u = this.users.find(
        (u) => u.username === session.username && u.enabled !== false,
      );
      const admin = this.env.DASHBOARD_USER || this.env.ADMIN_USER || "admin";
      if (session.role === "admin" && (session.username === admin || session.username === "creator"))
        return { username: admin, role: "admin", instances: [], cookie: true };
      if (u) return { ...this.public(u), cookie: true };
    }
    if (session) this.sessions.delete(token);
    const b = basic(req);
    return b ? this.authenticate(b.name, b.pass) : null;
  }
  can(actor, id) {
    return canAccessTenant(actor, id);
  }
  upsert(input) {
    const username = String(input.username || "").trim();
    if (!/^[a-zA-Z0-9_-]{2,48}$/.test(username))
      throw new Error(
        "Username needs 2–48 letters, numbers, hyphens or underscores",
      );
    if (
      username === "creator" || username === (this.env.DASHBOARD_USER || this.env.ADMIN_USER || "admin")
    )
      throw new Error(
        "Configure the administrator through environment settings",
      );
    const role = input.role === "client" ? "owner" : input.role; // "Client" in the UI = owner internally
    if (!["admin", "owner", "staff"].includes(role))
      throw new Error("Choose administrator, client or staff");
    if (role === "admin") input = { ...input, instances: [ALL] };
    if (
      !Array.isArray(input.instances) ||
      !input.instances.length ||
      input.instances.some(
        (id) => id === "system" || (id !== ALL && !/^[a-z0-9][a-z0-9_-]{0,47}$/.test(id)),
      )
    )
      throw new Error("Assign at least one business, or all businesses");
    if (role === "staff" && input.instances.includes(ALL))
      throw new Error("Staff must be assigned to specific businesses");
    const existing = this.users.find((u) => u.username === username);
    if (!existing && !input.password) throw new Error("A password is required");
    if (
      input.password != null &&
      (typeof input.password !== "string" ||
        input.password.length < 3 ||
        input.password.length > 128)
    )
      throw new Error("Password must have 3–128 characters");
    if (input.toolPermissions !== undefined && input.toolPermissions !== null && (!Array.isArray(input.toolPermissions) || input.toolPermissions.some(t => typeof t !== "string" || !/^[a-z0-9][a-z0-9_.:-]{0,95}$/.test(t))))
      throw new Error("Tool permissions must be a list of tool IDs");
    const u = {
      username,
      role,
      ...(input.toolPermissions === null ? {} : input.toolPermissions !== undefined ? {toolPermissions: [...new Set(input.toolPermissions)]} : existing?.toolPermissions ? {toolPermissions: existing.toolPermissions} : {}),
      instances: [...new Set(input.instances)],
      enabled: input.enabled !== false,
      passwordHash: input.password
        ? hash(input.password)
        : existing.passwordHash,
      weakPassword: input.password ? isWeakPassword(input.password) : !!existing?.weakPassword,
    };
    if (existing) this.users.splice(this.users.indexOf(existing), 1, u);
    else this.users.push(u);
    this.save();
    for (const [token, s] of this.sessions)
      if (s.username === username) this.sessions.delete(token);
    return this.public(u);
  }
  middleware() {
    return (req, res, next) => {
      // Meta's WhatsApp webhook has no login; it is protected by the verify token and a signed body (instances/routes.js).
      if (req.path.startsWith('/webhook/whatsapp/') && /^[a-z0-9][a-z0-9_-]{0,47}$/.test(req.path.slice(18))) return next();
      // Quantgent Trader is a public, self-service product with its own login (quantRoutes.js), not the admin login.
      if (['/eden/core.js','/eden/specialist.js','/eden/specialist.css'].includes(req.path)) return next();
      if (['/quantgent','/quantgent/','/quantgent/trader'].includes(req.path) || req.path.startsWith('/api/quant/')) return next();
      const actor = this.actor(req);
      if (!actor || actor.enabled === false) {
        if (
          req.method === "GET" &&
          !req.path.startsWith("/api/") &&
          !req.path.startsWith("/socket.io")
        )
          return res.redirect(req.path.startsWith("/chappa") ? "/login?bot=chappa" : req.path.startsWith("/quantgent") ? "/login?bot=quantgent" : "/login");
        if (req.headers.authorization) res.set("WWW-Authenticate", 'Basic realm="Eleveden"');
        return res.status(401).json({ error: "Login required" });
      }
      req.actor = actor;
      res.set("Cache-Control", "no-store");
      if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
        const origin = req.headers.origin;
        if (
          (actor.cookie && req.headers["x-eleveden-request"] !== "1") ||
          // Same host is what matters. Behind nginx the app may see http while the browser sends an https Origin.
          (origin && ![`http://${req.get("host")}`, `https://${req.get("host")}`].includes(origin))
        )
          return res.status(403).json({ error: "Request verification failed" });
      }
      if (actor.role === "admin") return next();
      if (isFullClient(actor)) {
        if (!isSystemPath(req.path, this.env)) return next();
        if (req.method === "GET" && !req.path.startsWith("/api/")) return res.redirect("/hub");
        return res.status(403).json({ error: "System access is for administrators" });
      }
      if (req.path === "/" || req.path === "/system") return res.redirect("/hub");
      if (req.path.startsWith("/bots/") || req.path.startsWith("/api/bots/") || req.path.startsWith("/tools/") || req.path === "/catalog" || req.path.startsWith("/api/catalog/")) return next();
      if (
        [
          "/business",
          "/hub",
          "/studio",
          "/platform",
          "/eden/app.css",
          "/eden/frame.js",
          "/eden/embed.css",
          "/eden/conversation.css",
          "/eden/route.js",
          "/eden/render.js",
          "/eden/icons.js",
          "/eden/wa-theme.css",
          "/eden/wa-theme.js",
          "/eden/wa-logo.svg",
          "/eden/wa-doodles.svg",
          "/eden/shell.js",
          "/eden/core.js",
          "/eden/workspace.js",
          "/eden/workspace.css",
          "/eden/boot.css",
          "/eden/boot.js",
          "/eden/console.js",
          "/eden/console.css",
          "/logo-mark.png",
          "/eden/eden-boot.mp3",
          "/eden/eden-voice.mp3",
          "/eden/eden-effects.mp3",
          "/eden/voice-profiles.json",
          "/eden/chappa-voice.mp3",
          "/eden/chappa-effects.mp3",
          "/eden/chappa-boot.mp3",
          "/eden/quantgent-voice.mp3",
          "/eden/quantgent-effects.mp3",
          "/eden/quantgent-boot.mp3",
          "/customers",
          "/customers.html",
          "/api/auth/me",
          "/api/auth/password",
          "/api/auth/logout",
          "/api/customer-profiles",
          "/api/business",
          "/apps",
          "/api/apps",
        ].includes(req.path) ||
        req.path.startsWith("/api/apps/") ||
        req.path.startsWith("/api/business/") || req.path === "/api/platform" || req.path.startsWith("/api/platform/") || req.path === "/api/eden/chat"
      )
        return next();
      if (req.path === "/instances" || req.path.startsWith("/instances/"))
        return res.status(403).json({ error: "Administrator manages instance definitions; use your bot dashboard for operations" });
      if (
        req.path === "/api/instances" ||
        req.path.startsWith("/api/instances/")
      )
        return next();
      if (req.path === "/burmonte" && this.can(actor, "primary"))
        return res.redirect("/bots/business:primary/" + (actor.role === "owner" ? "owner" : "staff"));
      return res.status(403).json({ error: "Administrator access required" });
    };
  }
  install(app) {
    const express = require("express");
    // The startup screen needs the brand mark before a session exists.
    app.get('/logo-mark.png', (req, res) =>
      res.sendFile(path.join(__dirname, '../../public/logo-mark.png')));
    const presentationFiles = ['boot.css', 'boot.js', 'audio.js', 'audio.css', 'binary.js', 'stage.js', 'stage.css', 'eden-voice.mp3', 'eden-boot.mp3', 'chappa-boot.mp3', 'quantgent-boot.mp3'];
    for (const file of presentationFiles) app.get('/eden/' + file, (req, res) =>
      res.sendFile(path.join(__dirname, '../../public/eden', file)));
    app.get("/login", (req, res) =>
      res.sendFile(path.join(__dirname, "public/login.html")),
    );
    app.post("/api/auth/login", express.json({ limit: "4kb" }), (req, res) => {
      const key = req.ip,
        now = Date.now();
      let a = this.attempts.get(key);
      if (!a || now - a.at > 60000) {
        a = { at: now, count: 0 };
        this.attempts.set(key, a);
      }
      if (++a.count > 10)
        return res
          .status(429)
          .json({ error: "Too many attempts; wait one minute" });
      if (this.attempts.size > 10000)
        for (const [k, v] of this.attempts)
          if (now - v.at > 60000) this.attempts.delete(k);
      const actor = this.authenticate(
        String(req.body.username || ""),
        String(req.body.password || ""),
      );
      if (!actor)
        return res
          .status(401)
          .json({ error: "Incorrect username or password" });
      const token = crypto.randomBytes(32).toString("hex");
      this.sessions.set(token, {
        username: actor.username,
        role: actor.role,
        expires: now + 8 * 60 * 60 * 1000,
      });
      for (const [k, v] of this.sessions)
        if (v.expires < now) this.sessions.delete(k);
      res.cookie("eleveden_session", token, {
        httpOnly: true,
        sameSite: "strict",
        secure: req.secure,
        maxAge: 8 * 60 * 60 * 1000,
        path: "/",
      });
      res.json({ actor, next: "/hub" });
    });
    app.use(this.middleware());
    app.get("/api/auth/me", (req, res) => res.json(this.public(req.actor)));
    app.post("/api/auth/logout", (req, res) => {
      const token = String(req.headers.cookie || "")
        .split(";")
        .map((s) => s.trim())
        .find((s) => s.startsWith("eleveden_session="))
        ?.slice(17);
      this.sessions.delete(token);
      res.clearCookie("eleveden_session", { path: "/" });
      res.json({ ok: true });
    });
    app.post(
      "/api/auth/password",
      express.json({ limit: "4kb" }),
      (req, res) => {
        if (req.actor.role === "admin")
          return res.status(400).json({
            error: "Set administrator password in environment settings",
          });
        if (
          !this.authenticate(req.actor.username, String(req.body.current || ""))
        )
          return res
            .status(401)
            .json({ error: "Current password is incorrect" });
        try {
          const user = this.users.find(
            (u) => u.username === req.actor.username,
          );
          this.upsert({ ...this.public(user), password: req.body.password });
          res.clearCookie("eleveden_session", { path: "/" });
          res.json({ ok: true });
        } catch (e) {
          res.status(400).json({ error: e.message });
        }
      },
    );
    app.get("/api/access/users", (req, res) =>
      // weakPassword is recorded when a password is set or used to sign in (never by re-hashing guesses).
      res.json({ users: this.users.map((u) => ({ ...this.public(u), weakPassword: !!u.weakPassword })) }),
    );
    app.put("/api/access/users", express.json({ limit: "8kb" }), (req, res) => {
      try {
        res.json(this.upsert(req.body));
      } catch (e) {
        res.status(400).json({ error: e.message });
      }
    });
    app.get("/access", (req, res) =>
      res.sendFile(path.join(__dirname, "public/users.html")),
    );
    app.get("/hub", (req, res) => res.sendFile(path.join(__dirname, "public/hub.html")));
    app.get("/studio", (req, res) => res.sendFile(path.join(__dirname, "public/studio.html")));
    app.get("/system", (req, res) => res.sendFile(path.join(__dirname, "public/system.html")));
    app.get("/business", (req, res) =>
      res.sendFile(path.join(__dirname, "public/business.html")),
    );
  }
}
module.exports = { AccessService, hash, verify, isSystemPath };
