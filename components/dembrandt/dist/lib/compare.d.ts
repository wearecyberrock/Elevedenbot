/**
 * --compare dispatch. A local file is diffed here, offline and deterministic.
 *
 * A bare id still posts to the App, but that route's baselineId branch is gone
 * and this is its only caller, so the path is retained rather than supported.
 * Bringing it back needs a per-account baseline store and auth on the endpoint.
 *
 * Dependencies are injectable so the dispatch is unit-testable without a real
 * filesystem or network.
 */
import type { BrandingResult } from "./types.js";
import type { DriftReport } from "./drift.js";
export interface CompareResult {
    report: DriftReport;
    /** Human label for where the baseline came from (file path or "<api> #<id>"). */
    source: string;
    /** "local" file diff or "platform" App diff. */
    mode: "local" | "platform";
}
export interface CompareDeps {
    isFile?: (p: string) => boolean;
    readFile?: (p: string, enc: "utf-8") => string;
    fetchFn?: typeof fetch;
    /** App base URL. Caller passes the `.dembrandtrc` `endpoint`; default is the
     *  production App at https://www.dembrandt.com. */
    api?: string;
}
/** Resolve a `--compare <arg>` into a drift report, dispatching on file vs id. */
export declare function resolveCompare(arg: string, candidate: BrandingResult, deps?: CompareDeps): Promise<CompareResult>;
