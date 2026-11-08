import type { BrandingResult } from '../types.js';
/**
 * The slice of an extraction the crawl logic reads. Every field beyond the URL
 * is optional so a test can state only what it exercises.
 */
export interface Extraction extends Partial<BrandingResult> {
    url: string;
}
/** The navigation, auth and crawl surface every MCP extraction tool accepts. */
export interface ExtractionRequest {
    slow?: boolean;
    darkMode?: boolean;
    mobile?: boolean;
    wcag?: boolean;
    cookie?: string;
    cookieFile?: string;
    basicAuth?: string;
    header?: string;
    userAgent?: string;
    noSandbox?: boolean;
    pages?: number;
    paths?: string[];
    sitemap?: boolean;
}
/** Extra pages a bare `sitemap: true` takes when no budget is given, matching the CLI. */
export declare const SITEMAP_DEFAULT_PAGES = 20;
export declare function launchArgs(noSandbox?: boolean, env?: NodeJS.ProcessEnv): string[];
/**
 * Translate one MCP request into extractBranding() options. Shared by the first
 * page and every crawled page so a merged run cannot drift from the first hit.
 */
export declare function extractOptions(req: ExtractionRequest, version: string): {
    userAgent?: string;
    header?: string;
    basicAuth?: string;
    cookieFile?: string;
    cookie?: string;
    navigationTimeout: number;
    slow: boolean;
    darkMode: boolean;
    mobile: boolean;
    wcag: boolean;
    _version: string;
};
/** How many pages beyond the first the request asks for. 0 means a single page. */
export declare function pageBudget(req: ExtractionRequest): number;
export declare function isMultiPage(req: ExtractionRequest): boolean;
/**
 * How many links the first extraction should discover. Null unless the request
 * needs DOM discovery: explicit paths and sitemap crawls resolve their own URLs.
 */
export declare function discoveryBudget(req: ExtractionRequest): number | null;
/** Resolve caller-supplied paths against the page actually landed on. */
export declare function resolvePaths(baseUrl: string, paths: string[]): string[];
/**
 * The extra page URLs to merge into the first result: explicit paths, sitemap
 * entries, or the links discovered while extracting the first page.
 *
 * `requestedUrl` is the URL the caller asked for. It differs from the result URL
 * whenever the site redirected, and a sitemap can live under either.
 */
export declare function additionalPages(first: Extraction, requestedUrl: string, req: ExtractionRequest, fetchSitemap?: (url: string, max: number) => Promise<string[]>): Promise<string[]>;
