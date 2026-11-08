export type TokenScope = 'site' | 'section' | 'page';
export interface CoverageEntry {
    family: string;
    token: string;
    pages: number;
    coverage: number;
    scope: TokenScope;
}
export interface CoverageFamily {
    tokens: number;
    meanCoverage: number;
    pageLocal: number;
}
export interface CoverageSummary {
    totalPages: number;
    score: number;
    byFamily: Record<string, CoverageFamily>;
    outliers: CoverageEntry[];
}
export declare const OUTLIERS_PER_FAMILY = 5;
/** Every page is site-wide, one page is page-local, anything between is a section. */
export declare function scopeOf(pages: number, totalPages: number): TokenScope;
export declare function coverageEntry(family: string, token: string, pages: number, totalPages: number): CoverageEntry;
/**
 * The score is the mean of family means, so two hundred colours cannot drown
 * four radii. Outliers are the page-local tokens, capped per family so one
 * literal-keyed family such as borders cannot fill the list.
 */
export declare function summarizeCoverage(entries: CoverageEntry[], totalPages: number): CoverageSummary | null;
