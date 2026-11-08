export type LogoContext = 'header' | 'footer' | 'hero' | 'body';
export type Box = {
    x: number;
    y: number;
    width: number;
    height: number;
};
export type ObjectFit = 'fill' | 'contain' | 'cover' | 'scale-down' | 'none';
/**
 * Does this href point at the site's own home page? Such a link is the strongest signal
 * that the mark inside it is the site's own logo, wherever on the page it sits.
 */
export declare function isHomeHref(href: unknown, origin: unknown): boolean;
/**
 * Classify a mark by its vertical position in the document. Above the fold it belongs to
 * the header; deep at the bottom, the footer; otherwise the body. Position shapes ranking
 * elsewhere — this only names the region.
 */
export declare function classifyContextByPosition(top: unknown, docHeight: unknown, foldY?: number): LogoContext;
/**
 * If an image's alt text names a brand that is NOT this site, return that squashed brand
 * name; otherwise null. Catches customer / integration / testimonial logos on marketing
 * pages (a single-word brand, or multi-word like "Acme Widgets Logo"). Multi-word
 * names must survive — the older single-word pattern let them through as our own brand.
 * A home-linked mark is never third-party and must be checked by the caller first.
 */
export declare function thirdPartyBrandFromAlt(altText: unknown, siteDomain: unknown): string | null;
/**
 * Parse a CSS object-position / background-position axis token into a 0..1 fraction.
 * Percentages map directly; keywords map to their edges; anything else centres at 0.5.
 */
export declare function positionFraction(token: unknown): number;
/**
 * The box a logo is actually painted in, given its content box and how it's fitted.
 *
 * `content` is the element's content box (border and padding already removed). For a
 * replaced element whose intrinsic aspect ratio differs from the content box, the mark is
 * letterboxed: `object-fit: contain` (and SVG `preserveAspectRatio: …meet`) shrink it to
 * fit, leaving empty space that `object-position` then distributes. `fill` and `cover`
 * paint the whole box, so the content box IS the painted box.
 *
 * All-defensive: missing/zero/NaN intrinsic size, or an unfamiliar fit, returns the
 * content box unchanged — never throws, never returns a degenerate negative box.
 */
export declare function fitPaintedBox(content: Box, intrinsic: {
    width: number;
    height: number;
} | null | undefined, fit: ObjectFit | string | null | undefined, positionX?: number, positionY?: number): Box;
/**
 * Is this mark big enough to be a logo rather than a UI icon? Measured floor: no confirmed
 * or human-found logo in the labelled set has a longer edge below 24px, while header search
 * / menu / social glyphs are 16-20px squares. Defensive: non-finite dimensions are not a
 * logo.
 */
export declare function isLogoSized(width: unknown, height: unknown, minLongEdge?: number): boolean;
/**
 * Does this alt text or filename explicitly name the site's OWN brand? The below-fold
 * pre-scan otherwise drops every non-home-linked mark to keep out partner/customer walls —
 * but a footer logo is often not wrapped in a home link at all, and gets discarded along
 * with them. A mark that self-identifies as the site's own brand should survive that guard
 * even without a home link.
 */
export declare function isOwnBrandMark(altText: unknown, fileUrl: unknown, siteDomain: unknown): boolean;
export declare const LOGO_HEURISTICS_SOURCE: string;
