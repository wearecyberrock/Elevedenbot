/**
 * Multi-Page Result Merger
 *
 * Merges extraction results from multiple pages into a single
 * unified result that is a superset of the single-page result: all single-page
 * fields are preserved, with additional multi-page metadata (pages array,
 * pageCount on palette entries) added.
 */
export declare function mergeResults(results: any): any;
