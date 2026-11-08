import type { BorderRadius, Breakpoint, Colors, Shadow, Spacing, TypographyStyle } from '../types.js';
/**
 * The Tailwind major this emitter targets. There is no runtime dependency on
 * Tailwind: the output is text, so a Tailwind release cannot break this code,
 * only make the emitted file stale. `npm run tailwind:check` (and the scheduled
 * Tailwind Watch workflow that runs it) compares this against the published
 * latest and fails when a new major lands, which is the only event that can
 * invalidate the namespaces below.
 */
export declare const TAILWIND_TARGET_MAJOR = 4;
/**
 * Every Tailwind theme namespace this emitter writes into. A namespace being
 * renamed, dropped or re-scoped upstream is the concrete failure mode; this list
 * is what tailwind:check reports against so the review has a checklist.
 */
export declare const TAILWIND_NAMESPACES: readonly ["--color-*", "--font-*", "--text-*", "--font-weight-*", "--tracking-*", "--spacing", "--spacing-*", "--radius-*", "--shadow-*", "--breakpoint-*"];
/**
 * A semantic role's value. Current extractions store a bare colour string;
 * older ones (and the DESIGN.md fixtures) store `{ color }`, so both are read.
 */
export type SemanticColorValue = string | {
    color?: string | null;
} | null;
/**
 * A typography style as seen by this formatter. The current extractor emits
 * `family`/`size`/`weight`; pre-1.0 payloads and hand-written fixtures use the
 * CSS property names, and both shapes reach the formatters unchanged.
 */
export interface TypographyStyleInput extends Omit<Partial<TypographyStyle>, 'fallbacks'> {
    fontFamily?: string;
    fontSize?: string;
    fontWeight?: string | number;
    /** The live extractor emits one comma-joined string; fixtures use an array. */
    fallbacks?: string | string[];
    /** The live extractor's name for letter-spacing. */
    spacing?: string | null;
}
/**
 * The slice of an extraction this formatter reads. Narrower than BrandingResult
 * on purpose: a full result is assignable to it, and so is a partial payload
 * from an interrupted or degraded run, which is the case the emitter has to
 * survive without throwing.
 */
export interface TailwindThemeInput {
    url?: string;
    extractedAt?: string;
    meta?: {
        dembrandtVersion?: string | null;
    };
    colors?: Partial<Omit<Colors, 'semantic'>> & {
        semantic?: Record<string, SemanticColorValue>;
    };
    typography?: {
        styles?: TypographyStyleInput[];
    };
    spacing?: Partial<Spacing>;
    borderRadius?: Partial<BorderRadius>;
    shadows?: Shadow[];
    breakpoints?: (Breakpoint | number)[];
}
/**
 * Serialize an extraction as a Tailwind v4 theme.
 *
 * @param result - dembrandt extraction result, or any partial of it
 * @returns CSS: a provenance header, `@import "tailwindcss"`, one `@theme` block
 */
export declare function generateTailwindTheme(result: TailwindThemeInput, options?: {
    version?: string;
}): string;
