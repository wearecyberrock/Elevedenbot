/**
 * Color Conversion Utilities
 *
 * Converts colors between RGB, LCH, and OKLCH color spaces.
 * Parsing of arbitrary CSS color strings lives in color-parse.ts.
 */
import type { WcagPair } from './types.js';
/**
 * Convert RGB to LCH
 * @param {number} r - Red (0-255)
 * @param {number} g - Green (0-255)
 * @param {number} b - Blue (0-255)
 * @returns {{ l: number, c: number, h: number }}
 */
export declare function rgbToLch(r: any, g: any, b: any): {
    l: any;
    c: number;
    h: number;
};
/**
 * Convert RGB to OKLCH
 * @param {number} r - Red (0-255)
 * @param {number} g - Green (0-255)
 * @param {number} b - Blue (0-255)
 * @returns {{ l: number, c: number, h: number }}
 */
export declare function rgbToOklch(r: any, g: any, b: any): {
    l: any;
    c: number;
    h: number;
};
/**
 * Format LCH values as CSS lch() string
 * @param {{ l: number, c: number, h: number }} lch
 * @param {number} [alpha] - Optional alpha value (0-1)
 * @returns {string}
 */
export declare function formatLch(lch: any, alpha?: number): string;
/**
 * Format OKLCH values as CSS oklch() string
 * @param {{ l: number, c: number, h: number }} oklch
 * @param {number} [alpha] - Optional alpha value (0-1)
 * @returns {string}
 */
export declare function formatOklch(oklch: any, alpha?: number): string;
/**
 * Convert 0-255 sRGB to CIE Lab against D65. Exported because the drift engine
 * needs Lab from parsed rgb triples rather than from hex, and a second hand-
 * rolled copy of this maths is how the same metric ends up disagreeing with
 * itself (DEM-211).
 * @param {number} r
 * @param {number} g
 * @param {number} b
 * @returns {{ l: number, a: number, b: number }}
 */
export declare function rgbToLab(r: any, g: any, b: any): {
    l: number;
    a: number;
    b: number;
};
/**
 * Compute CIE76 delta-E perceptual distance between two hex colors.
 * Returns 0 for identical colors, ~100 for maximally different.
 * @param {string} hex1 - Hex color string (e.g. "#ff0000")
 * @param {string} hex2 - Hex color string
 * @returns {number}
 */
export declare function deltaE(hex1: any, hex2: any): number;
/**
 * Perceptual color distance using CIEDE2000 — the accurate successor to the
 * CIE76 Euclidean distance in deltaE(). Accepts hex or rgb()/rgba() strings.
 * Returns 0 for identical inputs and 100 when either color cannot be parsed.
 * A just-noticeable difference is ~2.3.
 * @param {string} c1
 * @param {string} c2
 * @returns {number}
 */
export declare function deltaE2000(c1: any, c2: any): number;
/**
 * Parse a hex color string and return RGB values
 * @param {string} hex - Hex color (#fff, #ffffff, #ffffffaa)
 * @returns {{ r: number, g: number, b: number, a?: number } | null}
 */
/** HSL saturation of a 6-digit hex, 0 for greys and for near-black or near-white. */
export declare function hslChroma(hex: string): number;
export declare function hexToRgb(hex: any): {
    r: number;
    g: number;
    b: number;
    a?: undefined;
} | {
    r: number;
    g: number;
    b: number;
    a: number;
};
/**
 * Compute WCAG 2.1 relative luminance for a hex color.
 * @param {string} hex
 * @returns {number|null}
 */
export declare function relativeLuminance(hex: any): number;
/** Parse a hex or rgb()/rgba() string to #rrggbb, or null if unparseable. */
export declare function toHexColor(input: string | undefined | null): string | null;
/** WCAG contrast ratio between two colours (any parseable form), or null. */
export declare function contrastRatio(a: string, b: string): number | null;
/** 1.4.3 large scale is 18pt, or 14pt bold. Points, not pixels. */
export declare function isLargeScale(fontSizePx: number, weight: number): boolean;
/** Grade a text pair at the threshold its size earns. Undefined `large`: no verdict. */
export declare function wcagVerdict(ratio: number, large?: boolean): {
    large?: undefined;
    requiredAA?: undefined;
    passAA?: undefined;
    passAAA?: undefined;
} | {
    large: boolean;
    requiredAA: number;
    passAA: boolean;
    passAAA: boolean;
};
export type WcagGrade = 'AAA' | 'AA' | 'AA-large' | 'fail';
/** On a pair without passAA, 'AA-large' means 3:1 with the size unknown. */
export declare function gradeWcagPair(pair: Partial<WcagPair>): WcagGrade;
export declare function passesAA(pair: Partial<WcagPair>): boolean;
/**
 * Compute WCAG contrast ratios for all pairs in a color palette.
 * @param {Array<{color: string, normalized: string, confidence: string}>} palette
 * @returns {Array<{fg: string, bg: string, ratio: number, aa: boolean, aaLarge: boolean, aaa: boolean}>}
 */
export declare function computeWcag(palette: any): any[];
/**
 * Notations a user may select for emitted colors. `source` keeps the string as
 * authored (only meaningful where provenance survived extraction, i.e. declared
 * custom properties); the rest are computed from the parsed sRGB identity.
 */
export declare const COLOR_FORMATS: readonly ["hex", "rgb", "oklch", "lch", "source"];
export type ColorFormat = (typeof COLOR_FORMATS)[number];
export declare function isColorFormat(value: string): value is ColorFormat;
/**
 * Render one color in the requested notation.
 *
 * Presentation only: the caller keeps whatever identity key it already had, so
 * dedup, drift comparison and ML features are unaffected by the choice. An
 * unparseable input is returned verbatim rather than dropped, matching how the
 * formatters already degrade.
 *
 * @param {string} colorString - any CSS color, or an already-authored token value
 * @param {ColorFormat} format - target notation, default 'hex'
 * @returns {string}
 */
export declare function formatColor(colorString: any, format?: ColorFormat): string;
/**
 * Convert any supported color format to all formats
 * @param {string} colorString - Color in hex, rgb(), or rgba() format
 * @returns {{ hex: string, rgb: string, lch: string, oklch: string, hasAlpha: boolean } | null}
 */
export declare function convertColor(colorString: any): {
    hex: string;
    rgb: string;
    lch: string;
    oklch: string;
    hasAlpha: boolean;
};
