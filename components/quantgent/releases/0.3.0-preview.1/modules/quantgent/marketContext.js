"use strict";
const { AdaptiveRisk } = require("./adaptiveRisk");
class MarketContext {
  constructor({
    client,
    symbol,
    adaptiveEnabled = false,
    clock = Date.now,
  } = {}) {
    this.client = client;
    this.symbol = symbol;
    this.clock = clock;
    this.broker = null;
    this.lastTickAt = null;
    this.startedAt = clock();
    this.adaptive = new AdaptiveRisk({ enabled: adaptiveEnabled });
  }
  async verifyBroker() {
    if (typeof this.client.marketStatus !== "function")
      throw new Error(
        "Broker status adapter is unavailable. Entries remain blocked.",
      );
    try {
      this.broker = await this.client.marketStatus(this.symbol);
    } catch (e) {
      this.broker = {
        siteStatus: "unknown",
        available: false,
        checkedAt: this.clock(),
        reason: "Broker status unavailable",
      };
      throw new Error("Cannot verify broker/market availability: " + e.message);
    }
    return this.assertBroker();
  }
  assertBroker() {
    if (!this.broker || this.broker.siteStatus !== "up" || this.broker.available !== true)
      throw new Error(
        this.broker?.reason || "Broker or selected market is unavailable.",
      );
    if (
      !Number.isFinite(this.broker.checkedAt) ||
      this.clock() - this.broker.checkedAt > 20000 ||
      this.broker.checkedAt > this.clock() + 1000
    )
      throw new Error("Broker status is stale. Entries remain blocked.");
    return this.broker;
  }
  observe(prices) {
    this.lastTickAt = this.clock();
    return this.adaptive.update(prices);
  }
  fresh() {
    return this.clock() - (this.lastTickAt ?? this.startedAt) <= 30000;
  }
  cap(stake) {
    return this.adaptive.cap(stake);
  }
  snapshot() {
    return {
      broker: this.broker,
      feedAgeSeconds:
        this.lastTickAt === null
          ? null
          : Math.max(0, (this.clock() - this.lastTickAt) / 1000),
      adaptive: this.adaptive.snapshot(),
      newsInfluence:
        "Deriv synthetic indices are not driven by real-world news.",
    };
  }
}
module.exports = { MarketContext };
