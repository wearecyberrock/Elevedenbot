import type { VariableFontAxis } from '../types.js';
export declare function applyFamilyUsageFloor<T extends {
    family: string;
    count?: number;
}>(styles: T[]): {
    styles: T[];
    filteredFamilies: string[];
};
export declare function resolveCustomFonts(declared: string[], loadedFamilies: string[], usedFamilies: string[], hostedFamilies: string[]): string[];
export declare function pickBodyFamily(bodyComputedFamily: string | null, weights: Record<string, number>): string | null;
/**
 * Parse `font-variation-settings` strings (e.g. `"wght" 600, "slnt" -4`) into
 * per-axis ranges across the page. Pure and exported so it is unit-testable
 * without a browser. Only explicit variation settings count — we do not infer
 * an axis from font-weight, which would conflate static and variable fonts.
 */
export declare function parseVariableAxes(settings: string[]): VariableFontAxis[];
/**
 * Parse `font-feature-settings` strings (e.g. `"ss01" on, "tnum" off`) into a
 * deduped, sorted list of *enabled* OpenType feature tags. Features explicitly
 * turned off (`off` or `0`) are excluded — a brand's letterforms are defined by
 * what is on, not what was switched off.
 */
export declare function parseOpenTypeFeatures(settings: string[]): string[];
/**
 * Filter raw, already-absolute candidate URLs down to real font asset/
 * stylesheet URLs: font files by extension, or known webfont provider hosts
 * (whose stylesheet URLs carry no file extension). Pure and unit-testable,
 * same convention as parseVariableAxes / parseOpenTypeFeatures.
 */
export declare function filterFontUrls(urls: string[]): string[];
export declare function extractTypography(page: any): Promise<{
    styles: {
        family: string;
        count?: number;
    }[];
    sources: any;
}>;
