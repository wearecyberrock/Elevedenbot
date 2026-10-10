"use strict";
const crypto = require("crypto");
const { assert, finite } = require("./contracts");
const amountOf = (value) => (Number.isFinite(value) ? value : 0);
const dollars = (n) => Math.ceil(n * 1e8) / 1e8;
class BudgetService {
  constructor(
    store,
    { dailyBudgetUsd = 10, tenantBudgetUsd = 5, clock = Date.now } = {},
  ) {
    this.store = store;
    this.clock = clock;
    this.globalLimit = finite(dailyBudgetUsd, 10);
    this.tenantLimit = finite(tenantBudgetUsd, 5);
  }
  ledger() {
    const day = new Date(this.clock()).toISOString().slice(0, 10);
    return this.store.get("budgets", day, {
      day,
      spent: 0,
      tenants: {},
      bots: {},
      jobs: {},
      reservations: {},
      calls: 0,
      failedCalls: 0,
      cacheHits: 0,
      avoidedEstimatedUsd: 0,
    });
  }
  save(l) {
    this.store.put("budgets", l.day, l);
  }
  previousLedger() {
    const day = new Date(this.clock() - 86400000).toISOString().slice(0, 10);
    return this.store.get("budgets", day, { jobs: {}, reservations: {} });
  }
  workflowSpend(jobId) {
    // Jobs have a maximum ten-minute lifetime, so at most two UTC days overlap.
    return (
      amountOf(this.ledger().jobs[jobId]) +
      amountOf(this.previousLedger().jobs[jobId])
    );
  }
  reserve({
    tenant,
    bot,
    rootJobId,
    amount,
    jobLimit,
    botLimit,
    tenantLimit = this.tenantLimit,
  }) {
    amount = dollars(finite(amount, 0));
    const l = this.ledger();
    const holds = Object.values(l.reservations);
    const previous = this.previousLedger();
    const total = (predicate) =>
      holds.filter(predicate).reduce((sum, r) => sum + r.amount, 0);
    assert(
      l.spent + total(() => true) + amount <= this.globalLimit + 1e-10,
      "budget_exceeded",
      "Platform daily budget reached.",
      429,
    );
    assert(
      amountOf(l.tenants[tenant]) +
        total((r) => r.tenant === tenant) +
        amount <=
        tenantLimit + 1e-10,
      "budget_exceeded",
      "Business daily budget reached.",
      429,
    );
    assert(
      amountOf(l.bots[bot]) + total((r) => r.bot === bot) + amount <=
        botLimit + 1e-10,
      "budget_exceeded",
      "Bot daily budget reached.",
      429,
    );
    assert(
      amountOf(l.jobs[rootJobId]) +
        amountOf(previous.jobs[rootJobId]) +
        Object.values(previous.reservations)
          .filter((r) => r.rootJobId === rootJobId)
          .reduce((sum, r) => sum + r.amount, 0) +
        total((r) => r.rootJobId === rootJobId) +
        amount <=
        jobLimit + 1e-10,
      "budget_exceeded",
      "Workflow budget reached.",
      429,
    );
    const token = crypto.randomUUID();
    l.reservations[token] = {
      tenant,
      bot,
      rootJobId,
      amount,
      at: this.clock(),
    };
    this.save(l);
    return { token, day: l.day, amount };
  }
  settle(reservation, actual, { failed = false } = {}) {
    const l = this.store.get("budgets", reservation.day);
    const r = l?.reservations[reservation.token];
    if (!r) return;
    // Missing usage is conservatively charged at the reserved amount.
    const amount = dollars(
      Number.isFinite(actual) && actual >= 0 ? actual : r.amount,
    );
    delete l.reservations[reservation.token];
    l.spent += amount;
    l.tenants[r.tenant] = amountOf(l.tenants[r.tenant]) + amount;
    l.bots[r.bot] = amountOf(l.bots[r.bot]) + amount;
    l.jobs[r.rootJobId] = amountOf(l.jobs[r.rootJobId]) + amount;
    l.calls++;
    if (failed) l.failedCalls++;
    this.save(l);
  }
  recover() {
    for (const l of this.store.list("budgets"))
      for (const [token, r] of Object.entries(l.reservations))
        this.settle({ token, day: l.day }, r.amount, { failed: true });
  }
  cacheHit(estimated) {
    const l = this.ledger();
    l.cacheHits++;
    l.avoidedEstimatedUsd += estimated || 0;
    this.save(l);
  }
  status(tenant) {
    const l = this.ledger();
    if (Array.isArray(tenant)) {
      const tenants = [...new Set(tenant)];
      const included = new Set(tenants);
      return {
        day: l.day,
        estimatedSpentUsd: tenants.reduce(
          (total, key) => total + amountOf(l.tenants[key]),
          0,
        ),
        outstandingEstimatedUsd: Object.values(l.reservations)
          .filter((r) => included.has(r.tenant))
          .reduce((total, r) => total + r.amount, 0),
        dailyLimitUsd: this.tenantLimit * tenants.length,
        businessDailyLimitUsd: this.tenantLimit,
        businesses: tenants.length,
        costIsEstimate: true,
      };
    }
    if (tenant)
      return {
        day: l.day,
        estimatedSpentUsd: amountOf(l.tenants[tenant]),
        outstandingEstimatedUsd: Object.values(l.reservations)
          .filter((r) => r.tenant === tenant)
          .reduce((n, r) => n + r.amount, 0),
        dailyLimitUsd: this.tenantLimit,
        costIsEstimate: true,
      };
    return {
      ...l,
      globalDailyLimitUsd: this.globalLimit,
      tenantDailyLimitUsd: this.tenantLimit,
      costIsEstimate: true,
    };
  }
}
module.exports = { BudgetService };
