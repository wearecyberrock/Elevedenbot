/**
 * Spec-complete CSS color parser (CSS Color Level 4).
 *
 * One entry point, parseCssColor(), accepts every color notation a stylesheet
 * or computed style can contain — named colors, hex (3/4/6/8), legacy
 * comma-separated rgb()/rgba()/hsl()/hsla(), modern space-separated syntax
 * with slash alpha, hwb(), lab()/lch() (D50), oklab()/oklch(), and color()
 * with the common predefined spaces — and resolves it to sRGB 8-bit channels
 * plus float alpha. Out-of-gamut values are mapped by the CSS Color 4
 * chroma-reduction algorithm, not channel clipping.
 *
 * Kept dependency-free and strict-clean; the browser-context mirror in
 * lib/extractors/colors.ts must stay in sync with this module.
 */
export interface RgbaColor {
    r: number;
    g: number;
    b: number;
    a: number;
}
/**
 * Parse any CSS color string to sRGB 8-bit channels + float alpha.
 * Returns null for anything that is not an absolute color (currentcolor,
 * inherit, var() references, malformed input).
 */
export declare function parseCssColor(input: string): RgbaColor | null;
/** #rrggbb for opaque colors, #rrggbbaa when alpha < 1. */
export declare function serializeHex(c: RgbaColor): string;
/** Legacy rgb()/rgba() serialisation, the canonical interchange form in the extractor. */
export declare function serializeRgb(c: RgbaColor): string;
/**
 * Convenience for extractor injection paths: any CSS color string to its
 * opaque 6-hex identity plus a legacy serialisation that preserves alpha.
 */
export declare function normalizeCssColor(input: string): {
    hex: string;
    legacy: string;
    alpha: number;
} | null;
