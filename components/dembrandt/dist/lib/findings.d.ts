/**
 * Design-system findings — the honest, computable audits that back the report's
 * summary scores. Every gauge number traces to a concrete finding here; nothing
 * is a vanity metric. These are the decay signals product-strategy names: a hex
 * off by a hair (ΔE), a role with no visual hierarchy, a brand colour that fails
 * contrast, an off-scale spacing value. Pure and deterministic — given the same
 * extraction it always returns the same findings, so it is safe to gate on.
 *
 * This mirrors the documented `--lint` categories (development-prompts.md): each
 * finding has a severity, and the consistency score is derived from them.
 */
import type { BrandingResult } from "./types.js";
export type FindingSeverity = "error" | "warn";
export type FindingCategory = "contrast" | "consistency" | "duplication";
export interface Finding {
    category: FindingCategory;
    /** Display grouping for the report (Gestalt proximity): Color, Typography, … */
    group: string;
    severity: FindingSeverity;
    message: string;
}
export interface FindingsReport {
    findings: Finding[];
    /** 0-100 from the type/spacing/duplication findings. 100 = no issues. */
    consistency: number;
    /** 0-100 from the contrast findings. 100 = no contrast issues. */
    contrast: number;
    /** How complete the captured token set is, as a fraction. */
    coverage: {
        present: number;
        total: number;
    };
}
export declare function computeFindings(result: BrandingResult): FindingsReport;
