const express = require("express");
const {
  openHandoff,
  updateHandoff,
  viewHandoff,
} = require("../handoff/handoff");
const { parseCommand } = require("./ownerCommands");
function setupBusinessRoutes(app, { access, instances, primary, testModeGate = require('../whatsapp/testModeGate') }) {
  const sending = new Set();
  const router = express.Router();
  router.use(express.json({ limit: "16kb" }));
  const wrap = (fn) => async (req, res) => {
    try {
      await fn(req, res);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  };
  router.use((req, res, next) => {
    if (
      req.body?.chat != null &&
      !/^\d{5,20}@(c\.us|lid)$/.test(String(req.body.chat))
    )
      return res.status(400).json({ error: "Choose a private customer chat" });
    next();
  });
  router.get('/test-mode', (req,res) => {
    if (req.actor?.role !== 'admin') return res.status(403).json({error:'Administrator access required'});
    res.json(testModeGate.status());
  });
  router.put('/test-mode', wrap((req,res) => {
    if (req.actor?.role !== 'admin') return res.status(403).json({error:'Administrator access required'});
    res.json(testModeGate.configure(req.body));
  }));
  const permitted = (req) =>
    req.actor.role === "admin" || access.can(req.actor, req.params.id);
  router.get("/", (req, res) => {
    const rows = [
      { id: "primary", label: "BURMONTE", connection: "qr", ...primary.status() },
      ...instances
        .list()
        .map((i) => ({ id: i.id, label: i.label, status: i.status, connection: i.connection?.type || "qr" })),
    ];
    res.json({
      businesses: rows.filter((i) => access.can(req.actor, i.id)),
      actor: access.public(req.actor),
    });
  });
  router.use("/:id", (req, res, next) => {
    if (!permitted(req))
      return res.status(403).json({ error: "Business access denied" });
    next();
  });
  router.get('/:id/admin-numbers', wrap((req,res) => {
    if(req.actor.role !== 'admin') return res.status(403).json({error:'Administrator access required'});
    res.json({adminNumbers:req.params.id === 'primary' ? primary.adminNumbers() : instances.entry(req.params.id).config.adminNumbers});
  }));
  router.put('/:id/admin-numbers', wrap((req,res) => {
    if(req.actor.role !== 'admin') return res.status(403).json({error:'Administrator access required'});
    const adminNumbers = req.params.id === 'primary' ? primary.setAdminNumbers(req.body.adminNumbers) : instances.setAdminNumbers(req.params.id,req.body.adminNumbers);
    res.json({adminNumbers});
  }));
  function store(id) {
    if (id === "primary") return primary.store();
    const entry = instances.entry(id);
    return {
      chats: entry.state.chats,
      profiles: entry.state.profiles,
      attention: entry.state.attention,
      closed: entry.state.closedHandoffs || (entry.state.closedHandoffs = []),
      persist: () => instances.persist(entry),
      send: async (chat, text) => {
        if (entry.status !== "connected" || !entry.client)
          throw new Error("Connect this business phone first");
        await entry.client.sendMessage(chat, text);
      },
      config: entry.config,
      entry,
    };
  }
  router.get(
    "/:id/chats",
    wrap((req, res) => {
      const s = store(req.params.id);
      res.json({
        chats: s.chats,
        attention: Object.fromEntries(
          Object.entries(s.attention).map(([chat, r]) => [
            chat,
            viewHandoff(r),
          ]),
        ),
        closed: s.closed.slice(-100),
      });
    }),
  );
  router.get("/:id/staff", (req, res) =>
    res.json({
      users: [
        {
          username:
            access.env.DASHBOARD_USER || access.env.ADMIN_USER || "admin",
          role: "admin",
        },
        ...access.users
          .filter((u) => u.enabled !== false && access.can(u, req.params.id))
          .map((u) => ({username:u.username, role:u.role, enabled:u.enabled !== false})),
      ],
    }),
  );
  router.post(
    "/:id/assign",
    wrap((req, res) => {
      const s = store(req.params.id),
        chat = String(req.body.chat || ""),
        assignee = String(req.body.assignee || "");
      if (req.actor.role === "staff" && assignee !== req.actor.username)
        throw new Error("Staff can claim a conversation for themselves");
      const admin =
        access.env.DASHBOARD_USER || access.env.ADMIN_USER || "admin";
      if (
        assignee !== admin &&
        !access.users.some(
          (u) =>
            u.username === assignee &&
            u.enabled !== false &&
            access.can(u, req.params.id),
        )
      )
        throw new Error("Assign a member of this business");
      s.attention[chat] = updateHandoff(
        s.attention[chat],
        "assign",
        req.actor.username,
        assignee,
      );
      s.persist();
      res.json(viewHandoff(s.attention[chat]));
    }),
  );
  router.post(
    "/:id/reply",
    wrap(async (req, res) => {
      const s = store(req.params.id),
        chat = String(req.body.chat || ""),
        text = String(req.body.text || "").trim();
      if (!/^\d{5,20}@(c\.us|lid)$/.test(chat) || !s.chats[chat])
        throw new Error("Choose an existing customer chat");
      if (!text || text.length > 4000)
        throw new Error("Reply must have 1–4,000 characters");
      if (
        s.attention[chat]?.assignedTo &&
        req.actor.role === "staff" &&
        s.attention[chat].assignedTo !== req.actor.username
      )
        throw new Error("This conversation is assigned to another member");
      if (
        s.entry &&
        Object.values(s.entry.state.processed).some(
          (r) => r.chat === chat && ["pending", "sending"].includes(r.status),
        )
      )
        throw new Error("Wait for the pending AI reply before sending");
      const key = req.params.id + ":" + chat;
      if (sending.has(key))
        throw new Error("A staff reply is already being sent");
      sending.add(key);
      s.attention[chat] = openHandoff(s.attention[chat], "Staff conversation");
      s.persist();
      try {
        await s.send(chat, text);
      } catch {
        s.attention[chat].deliveryUnconfirmedAt = Date.now();
        s.persist();
        throw new Error(
          "Reply delivery not confirmed. Check WhatsApp before resending.",
        );
      } finally {
        sending.delete(key);
      }
      s.chats[chat].push(
        req.params.id === "primary"
          ? {
              role: "model",
              time: Date.now(),
              parts: [{ text }],
              staff: req.actor.username,
            }
          : {
              role: "assistant",
              text,
              at: Date.now(),
              staff: req.actor.username,
            },
      );
      s.attention[chat] = updateHandoff(
        s.attention[chat],
        "reply",
        req.actor.username,
      );
      s.persist();
      res.json({ sent: true, handoff: viewHandoff(s.attention[chat]) });
    }),
  );
  router.post(
    "/:id/resolve",
    wrap((req, res) => {
      const s = store(req.params.id),
        chat = String(req.body.chat || "");
      if (
        req.actor.role === "staff" &&
        s.attention[chat]?.assignedTo &&
        s.attention[chat].assignedTo !== req.actor.username
      )
        throw new Error("This conversation is assigned to another member");
      const r = updateHandoff(s.attention[chat], "resolve", req.actor.username);
      s.closed.push({ chat, ...r });
      s.closed.splice(0, Math.max(0, s.closed.length - 500));
      delete s.attention[chat];
      if (req.params.id === "primary") primary.resume(chat);
      s.persist();
      res.json({ ok: true });
    }),
  );
  router.get(
    "/:id/backup",
    wrap((req, res) => {
      if (req.actor.role === "staff")
        return res.status(403).json({ error: "Owner access required" });
      const s = store(req.params.id);
      res.set(
        "Content-Disposition",
        'attachment; filename="business-' + req.params.id + '-backup.json"',
      );
      res.json({
        version: 1,
        business: req.params.id,
        createdAt: new Date().toISOString(),
        chats: s.chats,
        profiles: s.profiles,
        handoffs: s.attention,
        closedHandoffs: s.closed,
        playbook:
          req.params.id === "primary" ? primary.playbook() : s.config.playbook,
      });
    }),
  );
  router.delete(
    "/:id/customer",
    wrap((req, res) => {
      if (req.actor.role === "staff")
        return res.status(403).json({ error: "Owner access required" });
      const s = store(req.params.id),
        chat = String(req.body.chat || "");
      if (req.body.confirm !== chat || !s.chats[chat])
        throw new Error("Confirm an existing chat ID");
      if (req.params.id === "primary") primary.deleteCustomer(chat);
      else {
        if (
          s.entry.simulating ||
          Object.values(s.entry.state.processed).some(
            (r) => r.chat === chat && ["pending", "sending"].includes(r.status),
          )
        )
          throw new Error("Wait for pending work before deleting");
        delete s.chats[chat];
        delete s.profiles[chat];
        delete s.attention[chat];
        delete s.entry.state.historyStatus[chat];
        s.entry.state.deletedCustomers[chat] = Date.now();
        s.entry.state.closedHandoffs = s.closed.filter((r) => r.chat !== chat);
        for (const [id, r] of Object.entries(s.entry.state.processed))
          if (r.chat === chat) delete s.entry.state.processed[id];
        s.persist();
      }
      res.json({
        ok: true,
        scope:
          "Local bot records only; WhatsApp and downloaded backups are unchanged",
      });
    }),
  );
  router.post(
    "/:id/command",
    wrap(async (req, res) => {
      if (req.actor.role === "staff")
        return res.status(403).json({ error: "Owner access required" });
      const c = parseCommand(req.body.command);
      if (!c)
        throw new Error(
          "Use cmd: help, cmd: status or cmd: learn <instruction>",
        );
      if (req.actor.role !== "admin" && !["help", "status"].includes(c.name))
        return res.status(403).json({ error: "Administrator access required for bot logic changes" });
      if (req.actor.role !== "admin" && c.name === "help")
        return res.json({reply:"cmd: status. Manage operations and staff in your bot Owner dashboard; logic changes require Creator / Admin."});
      if (req.params.id === "primary")
        return res.json(await primary.command(c));
      const s = store(req.params.id);
      if (c.name === "help")
        return res.json({
          reply:
            "cmd: status · cmd: learn <instruction>. WhatsApp commands require the configured owner phone; server-wide commands remain administrator-only.",
        });
      if (c.name === "status") return res.json({ reply: s.entry.status });
      if (c.name === "learn") {
        instances.addOwnerLesson(req.params.id, c.argument);
        return res.json({
          reply: "Owner instruction saved to this business playbook.",
        });
      }
      throw new Error(
        "Use the instance controls for pairing, tests and history. This command is unavailable here.",
      );
    }),
  );
  for (const action of ["start", "stop"]) router.post("/:id/" + action, wrap(async (req, res) => {
    if (req.actor.role === "staff") return res.status(403).json({error: "Owner access required"});
    if (req.params.id === "primary") {
      if (!primary[action]) return res.status(409).json({error: "Phone control unavailable"});
      res.json(await primary[action]());
    } else res.json(await instances[action](req.params.id));
  }));
  app.use("/api/business", router);
}
module.exports = { setupBusinessRoutes };
