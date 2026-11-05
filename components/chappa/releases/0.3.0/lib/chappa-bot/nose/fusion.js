"use strict";
// Keep the scanner contract and the pure Red Eye library separate. Exports run
// fusion again, so they must receive scanner evidence without a previous pass.
const { validateResult, CLASSIFICATIONS } = require("./schema");

function recount(result) {
  result.counts = Object.fromEntries(CLASSIFICATIONS.map((kind) => [kind, 0]));
  for (const finding of result.findings) result.counts[finding.classification]++;
  result.summary = `${result.findings.length} findings: ${result.counts.observed} observations, ${result.counts.candidate} candidates, ${result.counts.reference} references.` +
    (result.errors.length ? " Some sources failed." : "");
  return result;
}

function scannerResult(result) {
  const fusion = result.fusion;
  const derived = new Set((fusion?.findings || []).map((finding) => finding.id));
  const sources = new Set((fusion?.sources || []).map((source) => source.id));
  const warnings = new Set(fusion?.warnings || []);
  const copy = {
    ...result,
    findings: result.findings.filter((finding) => !(finding.inferred === true && derived.has(finding.id))),
    sources: result.sources.filter((source) => !(source.module === "redeye" && sources.has(source.id))),
    warnings: result.warnings.filter((warning) => !warnings.has(warning)),
  };
  delete copy.fusion;
  return recount(copy);
}

const uniqueById = (items) => [...new Map(items.map((item) => [item.id, item])).values()];
function enrichResult(result, { fuse = (input) => require("../../redeye").fuse(input) } = {}) {
  const scanner = scannerResult(result);
  try {
    const fusion = fuse(scanner);
    if (!fusion || !Array.isArray(fusion.findings) || !Array.isArray(fusion.sources) ||
        !Array.isArray(fusion.warnings)) throw new Error("Invalid fusion result.");
    const merged = recount({
      ...scanner,
      findings: uniqueById([...fusion.findings, ...scanner.findings]),
      sources: uniqueById([...fusion.sources, ...scanner.sources]),
      warnings: [...new Set([...scanner.warnings, ...fusion.warnings])],
      fusion: { ...fusion, status: fusion.warnings.length ? "partial" : "completed" },
    });
    if (!validateResult(merged).valid) throw new Error("Invalid fusion evidence.");
    return merged;
  } catch {
    const warning = "Red Eye enrichment unavailable. Scanner findings were preserved.";
    return {
      ...scanner,
      warnings: [...new Set([...scanner.warnings, warning])],
      fusion: { status: "unavailable", findings: [], sources: [], entities: {}, attribution: [], warnings: [warning] },
    };
  }
}

module.exports = { enrichResult, scannerResult };
