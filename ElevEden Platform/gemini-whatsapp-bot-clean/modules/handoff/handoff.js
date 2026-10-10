function openHandoff(previous, reason, at = Date.now()) {
  return {
    ...previous,
    reason: String(reason || "Staff review").slice(0, 300),
    time: previous?.time || previous?.at || at,
    at: previous?.at || previous?.time || at,
    status: previous?.status === "responded" ? "responded" : "waiting",
    assignedTo: previous?.assignedTo || null,
    firstReplyAt: previous?.firstReplyAt || null,
  };
}
function updateHandoff(record, action, actor, assignee, at = Date.now()) {
  if (!record) throw new Error("No open handoff");
  const next = { ...record };
  if (action === "assign") {
    next.assignedTo = assignee;
    next.assignedAt = at;
    next.assignedBy = actor;
    next.status = next.firstReplyAt ? "responded" : "assigned";
  } else if (action === "reply") {
    next.assignedTo ||= actor;
    next.firstReplyAt ||= at;
    next.lastReplyAt = at;
    next.status = "responded";
  } else if (action === "resolve") {
    next.status = "resolved";
    next.resolvedAt = at;
    next.resolvedBy = actor;
  } else throw new Error("Unknown handoff action");
  return next;
}
function viewHandoff(record, at = Date.now()) {
  return {
    ...record,
    waitSeconds: Math.max(
      0,
      Math.floor(
        ((record.firstReplyAt || at) - (record.time || record.at || at)) / 1000,
      ),
    ),
    overdue:
      !record.firstReplyAt &&
      at - (record.time || record.at || at) > 8 * 60 * 1000,
  };
}
module.exports = { openHandoff, updateHandoff, viewHandoff };
