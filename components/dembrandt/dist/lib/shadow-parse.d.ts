/**
 * box-shadow parsing.
 *
 * A shadow is a comma-separated list of layers, and a layer carries its colour
 * either first (computed styles) or last (authored CSS), so position alone does
 * not identify a component.
 */
export interface ShadowLayer {
    inset: boolean;
    offsetX: string;
    offsetY: string;
    blur: string;
    spread: string;
    color: string | null;
}
/** Split a comma-separated CSS list, ignoring commas inside colour functions. */
export declare function splitShadowLayers(value: string): string[];
export declare function parseShadowLayer(layer: string): ShadowLayer | null;
export declare function parseShadow(value: string): ShadowLayer[];
/**
 * How high a shadow lifts its element, for ordering an elevation ladder. Blur
 * dominates, vertical offset carries the rest; a single layer's blur is not
 * comparable across multi-layer shadows because the layers stack.
 */
export declare function shadowDepth(value: string): number;
