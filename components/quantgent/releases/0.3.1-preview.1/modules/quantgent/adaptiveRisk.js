"use strict";
const { detectRegimes } = require("../../third_party/vibe-trading/regime");
// Upstream regime algorithm applied to explicitly different input: trailing tick volatility.
// This can only reduce the configured stake budget; it never changes the selected strategy.
class AdaptiveRisk {
  constructor({ enabled = false } = {}) {
    this.enabled = enabled;
    this.pressure = [];
    this.volatilityRatio = null;
    this.stressed = false;
    this.warmed = false;
  }
  update(prices) {
    if (prices.length < 81) {
      this.warmed = false;
      return this.snapshot();
    }
    const returns = prices
      .slice(-81)
      .slice(1)
      .map((p, i) => Math.log(p) - Math.log(prices[prices.length - 81 + i]));
    const sigma = (values) => {
      const m = values.reduce((a, b) => a + b, 0) / values.length;
      return Math.sqrt(
        values.reduce((a, b) => a + (b - m) ** 2, 0) / values.length,
      );
    };
    const reference = sigma(returns.slice(0, 60)),
      recent = sigma(returns.slice(-20));
    this.volatilityRatio =
      reference > 1e-12 ? recent / reference : recent > 1e-12 ? 100 : 1;
    this.pressure.push(
      Math.max(0, Math.min(1, (this.volatilityRatio - 1) / 2)),
    );
    if (this.pressure.length > 3) this.pressure.shift();
    const smoothed =
      this.pressure.reduce((a, b) => a + b, 0) / this.pressure.length;
    this.stressed = !!detectRegimes([smoothed], {
      smoothWindow: 1,
      initialFused: this.stressed,
    }).at(-1).fused;
    this.warmed = true;
    return this.snapshot();
  }
  cap(stake) {
    const multiplier =
      this.enabled && this.warmed && this.stressed
        ? Math.min(0.5, 1 / Math.max(1, this.volatilityRatio))
        : 1;
    return Math.floor((stake * multiplier + 1e-10) * 100) / 100;
  }
  snapshot() {
    return {
      enabled: this.enabled,
      warmed: this.warmed,
      stressed: this.stressed,
      volatilityRatio: this.volatilityRatio,
      stakeMultiplier:
        this.enabled && this.warmed && this.stressed
          ? Math.min(0.5, 1 / Math.max(1, this.volatilityRatio))
          : 1,
      source: "Observed broker ticks; no external news signal",
      method: "Vibe-Trading hysteresis adapted to volatility pressure",
    };
  }
}
module.exports = { AdaptiveRisk };
