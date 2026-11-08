/**
 * Drift engine — the product core.
 *
 * Compares two Dembrandt native extracts (a baseline and a candidate) and
 * returns a drift report: a 0-100 score (0 = identical), a pass/fail verdict,
 * and a list of what changed. Pure functions, no dependencies, no infra.
 *
 * Baseline-agnostic by design: it does not know or care whether the baseline is
 * a rolling `main` snapshot or a pinned `ds-vN` release. The caller decides what
 * to compare against. Two-baseline workflows just call this twice.
 */
import type { BrandingResult as ExtractionResult } from "./types.js";
export interface DriftConfig {
    /** ΔE at or below this: colors treated as identical. */
    colorSame: number;
    /** ΔE at or below this (and above colorSame): a color "shifted". Beyond: removed/added. */
    colorShift: number;
    /** Percent change at or below this: a dimension is unchanged. */
    dimPct: number;
    /** Percent change at or below this (and above dimPct): "shifted". Beyond: removed/added. */
    dimShiftPct: number;
    /** Relative weight of each category in the overall score. */
    weights: {
        color: number;
        typography: number;
        spacing: number;
        radius: number;
        shadow: number;
        logo: number;
        tech: number;
    };
    /** score > failThreshold => fail. */
    failThreshold: number;
}
export declare const DEFAULT_DRIFT_CONFIG: DriftConfig;
export type DriftKind = "changed" | "added" | "removed";
export type DriftCategory = "color" | "typography" | "spacing" | "radius" | "shadow" | "logo" | "tech";
export interface DriftChange {
    category: DriftCategory;
    kind: DriftKind;
    label: string;
    before?: string;
    after?: string;
    /** ΔE for colors, percent change for dimensions. */
    delta?: number;
}
export interface CategoryResult {
    category: DriftCategory;
    score: number;
    changed: number;
    added: number;
    removed: number;
}
export interface DriftReport {
    score: number;
    status: "stable" | "drift";
    threshold: number;
    summary: {
        changed: number;
        added: number;
        removed: number;
    };
    categories: CategoryResult[];
    changes: DriftChange[];
    /** Comparison-validity caveats (e.g. baseline and candidate extracted at
     *  different viewport widths). The score stands, but changes may be
     *  environment-induced rather than design drift. */
    warnings?: string[];
    /** True when degradation excluded every comparable category: the score is 0
     *  by construction, not evidence. A gate must treat this as "could not
     *  evaluate", not as a pass. */
    inconclusive?: boolean;
}
/**
 * A logo's identity at each tier, strongest first. Comparison uses the
 * strongest tier both sides carry: a baseline taken before the extractor
 * inlined asset bytes has only a url, and must not read as a changed logo.
 * The url tier is normalised because an image optimizer rewrites w/q/dpl/dpr
 * on every deploy while serving the same mark.
 */
export declare function logoIdentity(e: ExtractionResult): {
    markup?: string;
    bytes?: string;
    url?: string;
} | null;
export declare function computeDrift(baseline: ExtractionResult, candidate: ExtractionResult, config?: Partial<DriftConfig>): DriftReport;
