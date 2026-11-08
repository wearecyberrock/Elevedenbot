/**
 * HTML report formatter — a single self-contained HTML file (inline CSS, no
 * external fetches) that renders an extraction and, optionally, a drift diff.
 *
 * This is the pre-platform bridge (DEM-94): a CI artifact you can open offline
 * and attach to a PR, before the hosted dashboard exists. It is a *view* over
 * the same deterministic data the platform will later diff server-side — it
 * renders structured tokens and single-render contrast only, never re-derives
 * drift from rendered CSS. Mode B reuses the canonical `computeDrift` engine.
 *
 * The summary header is Lighthouse-style: big score gauges, each backed by a
 * concrete finding (lib/findings.ts) so no number is a vanity metric. The file
 * is the rendered view only — the machine-readable form is `--json-only`.
 */
import type { BrandingResult } from "../types.js";
import type { DriftReport } from "../drift.js";
export interface HtmlReportOptions {
    /** When present, render a drift banner + changes at the top of the report. */
    drift?: DriftReport;
    /** Label for the baseline the drift was computed against (e.g. a filename). */
    baselineLabel?: string;
    /** CLI version, surfaced in the footer. */
    version?: string;
}
export declare function generateHtmlReport(result: BrandingResult, options?: HtmlReportOptions): string;
