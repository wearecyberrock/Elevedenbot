import type { BrandingResult } from './types.js';
export type TokenKind = 'color' | 'radius' | 'fontSize' | 'dimension';
export interface DesignToken {
    name: string;
    kind: TokenKind;
    /** Lowercase hex for a colour, pixels for a dimension. A `dimension` is one whose name says neither radius nor font size. */
    value: string | number;
    source: string;
}
export type ConformanceCategory = 'color' | 'radius' | 'fontSize';
export interface OffTokenValue {
    category: ConformanceCategory;
    value: string;
    count: number;
    nearest: {
        name: string;
        value: string;
    } | null;
    /** ΔE2000 for colours, pixels for dimensions. */
    distance: number | null;
}
export interface CategoryConformance {
    checked: number;
    offToken: number;
    /** Tokens of this kind in the file; 0 means nothing to match against. */
    tokens: number;
}
export interface ConformanceReport {
    checkedAt: string;
    url: string;
    commit: string | null;
    tokenSources: string[];
    tokens: Record<TokenKind, number>;
    categories: Record<ConformanceCategory, CategoryConformance>;
    offToken: OffTokenValue[];
}
/** A rendered colour within this ΔE2000 of a token counts as that token. */
export declare const COLOR_MATCH_DELTA_E = 2.3;
type Json = string | number | boolean | null | Json[] | {
    [k: string]: Json;
};
/** A dimension token's kind comes from its name: a radius is never a font size, whatever its pixels.
 * A kind with no named tokens falls back to the unnamed dimensions, so `shape.md` still answers for radii. */
export declare function dimensionKind(path: string): TokenKind;
/**
 * Flatten a DTCG document into colour and dimension tokens. Groups pass their
 * `$type` down, `{group.token}` aliases resolve through the whole file, and a
 * typography composite contributes its `fontSize`. Anything else is skipped.
 */
export declare function readTokenDocument(doc: Json, source: string): DesignToken[];
export declare function parseTokenFile(text: string, source: string): DesignToken[];
export interface ConformanceOptions {
    colorDeltaE?: number;
    checkedAt?: string;
    commit?: string | null;
}
/**
 * Every rendered colour, radius and font size against the token set. A colour
 * matches within ΔE2000; a dimension matches on the pixel value. Off-token
 * values carry the nearest token and how far it is, worst offenders first.
 */
export declare function checkConformance(result: BrandingResult, tokens: DesignToken[], options?: ConformanceOptions): ConformanceReport;
/** The commit a pipeline is checking, from the variables CI systems set. */
export declare function commitFromEnv(env?: NodeJS.ProcessEnv): string | null;
export {};
