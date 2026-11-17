"use strict";
const fs = require("fs"),
  path = require("path"),
  { createHash } = require("crypto");
const { validateCandles } = require("./chartAnalysis");
class WorkspaceStore {
  constructor(root) {
    this.root = root;
    fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  }
  file(email) {
    return path.join(
      this.root,
      createHash("sha256").update(email).digest("hex") + ".json",
    );
  }
  get(email) {
    const f = this.file(email);
    if (fs.existsSync(f)) {
      const saved = JSON.parse(fs.readFileSync(f, "utf8"));
      // Gold is the primary market: keep it at the top of every watchlist.
      if (Array.isArray(saved.watchlist) && !saved.watchlist.includes("frxXAUUSD"))
        saved.watchlist = ["frxXAUUSD", ...saved.watchlist];
      return saved;
    }
    return {
          watchlist: ["frxXAUUSD", "frxXAGUSD", "R_10", "R_25", "R_50", "R_75", "R_100"],
          drawings: {},
          imports: {},
          journal: [],
        };
  }
  save(email, value) {
    const f = this.file(email);
    fs.writeFileSync(f + ".tmp", JSON.stringify(value), { mode: 0o600 });
    fs.renameSync(f + ".tmp", f);
    return value;
  }
  update(email, { watchlist, drawings, symbol, journalNote }) {
    const w = this.get(email);
    if (watchlist !== undefined) {
      if (
        !Array.isArray(watchlist) ||
        watchlist.length > 40 ||
        watchlist.some((s) => !validSymbol(s))
      )
        throw new Error("Invalid watchlist.");
      w.watchlist = [...new Set(watchlist)];
    }
    if (drawings !== undefined) {
      if (
        !validSymbol(symbol) ||
        !Array.isArray(drawings) ||
        drawings.length > 40
      )
        throw new Error("Invalid chart drawings.");
      if (!w.drawings[symbol] && Object.keys(w.drawings).length >= 40)
        throw new Error("Maximum 40 saved chart layouts.");
      w.drawings[symbol] = drawings.map((d) => {
        if (
          !["horizontal", "trend"].includes(d.kind) ||
          !Array.isArray(d.points) ||
          d.points.length !== (d.kind === "trend" ? 2 : 1) ||
          d.points.some(
            (p) =>
              !Number.isFinite(p.time) ||
              !Number.isFinite(p.price) ||
              p.time <= 0 ||
              p.price <= 0,
          )
        )
          throw new Error("Invalid drawing coordinates.");
        return {
          kind: d.kind,
          points: d.points.map((p) => ({
            time: Math.floor(p.time),
            price: p.price,
          })),
          label: String(d.label || "").slice(0, 60),
        };
      });
    }
    if (journalNote !== undefined) {
      const text = String(journalNote).trim();
      if (!text || text.length > 2000)
        throw new Error("Journal note must contain 1–2,000 characters.");
      w.journal.unshift({
        at: Date.now(),
        symbol: validSymbol(symbol) ? symbol : null,
        text,
      });
      w.journal = w.journal.slice(0, 200);
    }
    return this.save(email, w);
  }
  import(email, { symbol, candles, source, currency = "JMD" }) {
    if (!isEquitySymbol(symbol))
      throw new Error("Use an equity symbol such as JSE:NCBFG or US:AAPL.");
    if (
      !String(source || "").trim() ||
      String(source).length > 150 ||
      !["JMD", "USD"].includes(currency) ||
      (symbol.startsWith("US:") && currency !== "USD")
    )
      throw new Error("Supply the data source and JMD or USD currency.");
    const w = this.get(email);
    if (!w.imports[symbol] && Object.keys(w.imports).length >= 20)
      throw new Error("Maximum 20 imported symbols.");
    w.imports[symbol] = {
      candles: validateCandles(candles),
      source: String(source),
      currency,
      importedAt: Date.now(),
    };
    if (!w.watchlist.includes(symbol)) w.watchlist.push(symbol);
    this.save(email, w);
    return w.imports[symbol];
  }
}
const { catalog } = require("./markets");
const validSymbol = (s) =>
  typeof s === "string" &&
  (catalog.isValid(s) || /^(?:JSE|US):[A-Z0-9._-]{1,20}$/.test(s));
const isEquitySymbol = (s) =>
  typeof s === "string" && /^(?:JSE|US):[A-Z0-9._-]{1,20}$/.test(s);
module.exports = { WorkspaceStore, validSymbol, isEquitySymbol };
