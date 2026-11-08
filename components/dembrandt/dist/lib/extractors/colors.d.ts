export declare function extractColors(page: any): Promise<any>;
export declare function capConfidenceByUsage(confidence: any, count: any): any;
export declare function extractWcagPairs(page: any): Promise<any[]>;
/**
 * Bind each observed WCAG contrast pair back onto the palette candidate it was
 * measured against, so a colour carries "this is AA-compliant text against X"
 * as a feature. Mutates each matching entry's `contrastAgainst` in place and
 * returns the palette for convenience; entries with no observed pair are
 * left untouched (no empty array).
 */
export declare function bindContrastToPalette(palette: unknown, wcagPairs: unknown): unknown;
