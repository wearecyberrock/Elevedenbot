import type { ConformanceReport } from '../token-conformance.js';
/**
 * A wiki page for one run: counts per category, then the off-token values with
 * their nearest token. Plain Markdown tables only, so it renders anywhere.
 */
export declare function generateConformanceMd(report: ConformanceReport, options?: {
    version?: string;
    maxOffToken?: number;
}): string;
