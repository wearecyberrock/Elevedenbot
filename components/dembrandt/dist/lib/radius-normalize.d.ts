/**
 * Pill radii in computed styles.
 *
 * `border-radius: 9999px` and Tailwind's `rounded-full` both resolve to
 * Chromium's maximum length, which serializes as `3.35544e+07px`. Passed through
 * verbatim it reaches every output as scientific notation and outranks the real
 * radius scale, because it sorts as a 33-million-pixel value.
 */
export declare const PILL_RADIUS = "9999px";
export interface RadiusValue {
    value: string;
    count: number;
    elements: string[];
    confidence: string;
    numericValue: number;
}
/** Collapse pill-sized components to a readable `9999px`. Percentages pass through. */
export declare function normalizeRadius(value: string): string;
/** Normalize and re-merge: two raw values can collapse to the same one. */
export declare function normalizeRadiusValues(values: RadiusValue[]): RadiusValue[];
