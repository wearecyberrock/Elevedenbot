/**
 * Flag-combination guards: pure predicates over parsed CLI options, so the
 * "this flag did nothing" warnings are testable without launching a browser.
 */
export interface GuardOptions {
    approve?: boolean;
    compare?: string;
    crawl?: number | null;
    sitemap?: boolean;
    colorFormat?: string;
    voice?: boolean;
    saveOutput?: boolean;
    dtcg?: boolean;
    jsonOnly?: boolean;
    designMd?: boolean;
    tailwind?: string | boolean;
    shadcn?: string | boolean;
    html?: string | boolean;
    brandGuide?: boolean;
    login?: boolean;
    saveStorageState?: string;
}
/** No formatter prints voice, so a lone --voice needs a JSON sink of its own. */
export declare function voiceNeedsOutputFile(opts: GuardOptions, hasApiKey: boolean): boolean;
/** Explicit paths are the page list, so discovery flags passed alongside them never run. */
export declare function ignoredDiscoveryWarning(opts: GuardOptions, paths: string[] | undefined): string | null;
/** --color-format shapes the terminal column only; every export path keeps its own encoding. */
export declare function colorFormatWarning(opts: GuardOptions): string | null;
export declare function approveWarning(opts: GuardOptions): string | null;
export declare function saveStorageStateWarning(opts: GuardOptions): string | null;
export declare function loginMultiPageWarning(opts: GuardOptions, paths: string[] | undefined): string | null;
/** --login waits for Enter on stdin; without a terminal it can only ever time out on the sign-in page. */
export declare function loginNeedsTtyError(opts: GuardOptions, stdinIsTty: boolean): string | null;
/** Every applicable warning, in emit order. */
export declare function guardWarnings(opts: GuardOptions, paths: string[] | undefined): string[];
