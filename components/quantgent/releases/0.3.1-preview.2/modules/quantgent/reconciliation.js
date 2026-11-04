"use strict";
const { TraderEngine } = require("./traderEngine");
async function reconcile({ state, client, contractId, persist }) {
  const pending = state?.pendingTrade;
  if (!pending) throw new Error("No unresolved contract.");
  const id = String(pending.contractId || contractId || "");
  if (!/^\d{1,30}$/.test(id))
    throw new Error("Enter the contract ID shown in your Deriv statement.");
  if (
    pending.contractId &&
    contractId &&
    String(contractId) !== String(pending.contractId)
  )
    throw new Error("Contract ID does not match the unresolved order.");
  const contract = await client.contract(id);
  if (
    !contract ||
    String(contract.contract_id) !== id ||
    (contract.underlying_symbol ?? contract.underlying) !== pending.symbol ||
    contract.contract_type !== pending.type ||
    !Number.isFinite(Number(contract.buy_price)) ||
    Math.abs(Number(contract.buy_price) - pending.stake) > 0.011
  )
    throw new Error(
      "Broker contract does not match this order’s symbol, type and stake.",
    );
  const purchased = Number(contract.purchase_time ?? contract.date_start);
  if (
    !Number.isFinite(purchased) ||
    Math.abs(purchased - pending.submittedAt / 1000) > 120
  )
    throw new Error(
      "Broker purchase time does not match the unresolved order.",
    );
  if (contract.is_sold !== 1)
    return { resolved: false, status: "open", contractId: id };
  const profit = Number(contract.profit);
  if (!Number.isFinite(profit))
    throw new Error("Broker has not provided a valid settled profit.");
  if (state.recentTrades?.some((t) => String(t.contractId) === id))
    throw new Error(
      "This contract was already recorded; inspect the saved state.",
    );
  const engine = new TraderEngine({
    client,
    strategyId: "trend_follow",
    state,
    persist,
  });
  engine.settle(
    { type: pending.type, reason: "Broker-verified settlement reconciliation" },
    pending.stake,
    { profit, contractId: id },
  );
  engine.pendingTrade = null;
  engine.risk.killSwitch = true;
  engine.save();
  return { resolved: true, contractId: id, profit, status: engine.status() };
}
module.exports = { reconcile };
