/**
 * Pure parsing of CLI-supplied browser-context inputs (cookies, headers, screen
 * size, locale) into Playwright context configuration. Split out of the
 * extraction orchestrator so the untrusted-input surface is unit-testable and
 * malformed input degrades to safe defaults instead of producing broken values.
 *
 * Written strict-clean (no implicit any, no null leaks) per the per-module
 * strict ratchet, even though the global tsconfig is strict:false.
 */
import type { ExtractOptions } from '../types.js';
import type { StorageState, HttpCredentials } from './auth-session.js';
export interface ParsedCookie {
    readonly name: string;
    readonly value: string;
    readonly url: string;
}
export interface ScreenSize {
    readonly width: number;
    readonly height: number;
}
export type ColorScheme = 'light' | 'dark' | 'no-preference';
export type ReducedMotion = 'reduce' | 'no-preference';
export type ForcedColors = 'active' | 'none';
/** The measurement conditions a run was taken under, echoed into meta.context. */
export interface ContextDescription {
    readonly viewport: ScreenSize;
    readonly deviceScaleFactor: number;
    readonly isMobile: boolean;
    readonly hasTouch: boolean;
    readonly colorScheme: ColorScheme;
    readonly reducedMotion: ReducedMotion;
    readonly forcedColors: ForcedColors;
    readonly locale: string;
    readonly timezoneId: string;
    readonly userAgent: string;
}
/**
 * The subset of Playwright's BrowserContextOptions that we set. Declared
 * explicitly (rather than `Record<string, any>`) so the config the extraction
 * engine depends on is type-checked at the one call site where `browser` is an
 * untyped handle.
 */
export interface ContextOptions {
    viewport: ScreenSize;
    screen: ScreenSize;
    userAgent: string;
    locale: string;
    timezoneId: string;
    extraHTTPHeaders: Record<string, string>;
    deviceScaleFactor: number;
    isMobile: boolean;
    hasTouch: boolean;
    colorScheme: ColorScheme;
    reducedMotion: ReducedMotion;
    forcedColors: ForcedColors;
    permissions?: string[];
    httpCredentials?: HttpCredentials;
    storageState?: StorageState;
}
export declare const DEFAULT_SCREEN: ScreenSize;
export declare const DEFAULT_LOCALE = "en-US";
export declare const DEFAULT_TIMEZONE = "America/New_York";
export declare const DEFAULT_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36";
/**
 * Parse a "Name=value; Name2=value2" cookie string. Pairs without an "=" are
 * skipped rather than emitted with a truncated name and the whole token as the
 * value (the previous behavior). Empty names are also dropped.
 */
export declare function parseCookies(cookie: string | undefined, url: string): ParsedCookie[];
/**
 * Parse one or more "Name: value" headers. A header without a colon or a name
 * is ignored rather than guessed at; a repeated name keeps the last value.
 */
export declare function parseHeader(header: string | readonly string[] | undefined): Record<string, string>;
/**
 * Parse a "WIDTHxHEIGHT" screen size. Falls back to the default when either
 * dimension is missing, non-numeric, or non-positive, so a typo never produces
 * a NaN viewport that silently breaks layout-dependent extraction. Returns a
 * fresh object so callers can never mutate the shared default.
 */
export declare function parseScreenSize(screenSize: string | undefined): ScreenSize;
/**
 * Derive the Accept-Language header. An explicit value wins; otherwise it is
 * built from the locale, weighting the locale and its base language ahead of
 * English.
 */
export declare function deriveAcceptLanguage(locale: string, explicit?: string): string;
/**
 * Build the Playwright context options from CLI options. Pure: no browser
 * access, no mutation of the input. Cookies and init scripts are applied
 * separately by the caller because they are side effects on a live context.
 */
export declare function buildContextOptions(options: ExtractOptions, browserName: string): ContextOptions;
/** The part of the context that decides what a page renders, for meta.context. */
export declare function describeContext(options: ContextOptions): ContextDescription;
