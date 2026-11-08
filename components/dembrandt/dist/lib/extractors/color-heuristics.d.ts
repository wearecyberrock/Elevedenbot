/**
 * Context keyword -> brand-intent weight. A colour seen on an element whose
 * class/id/tag contains one of these keywords gets at least this score, which
 * lifts genuine brand colours above the structural-noise threshold.
 *
 * Card / section / input / badge families were added so colours on repeated
 * content surfaces (cards, sections, inputs, badges) are not discarded as
 * structural noise the way unlabelled repeated colours otherwise are.
 */
export declare const CONTEXT_SCORES: Record<string, number>;
/** Keywords whose weight is at most this are eligible to lift a colour via an
 *  ANCESTOR's context (card/section/footer/etc). Brand-tier keywords (logo,
 *  brand, primary, cta, hero, button) are excluded: those must sit on the
 *  coloured element itself, not be inherited from a wrapper. */
export declare const ANCESTOR_LIFT_MAX = 2;
/**
 * Brand colours often sit on deeply-nested elements (median labelled xpath depth
 * ~10) whose own className carries no context, while an ancestor is the card /
 * section / footer wrapper. This folds that ancestor context in at a capped
 * weight so the colour clears the structural-noise threshold without ever
 * reaching the brand tier.
 *
 * @param {string[]} ancestorContexts className+id strings of ancestor elements
 * @param {number} [maxLift]
 * @returns {number} 0..maxLift
 */
export declare function ancestorLiftScore(ancestorContexts: string[], maxLift?: number): number;
/**
 * Status / feedback context. Colours that appear ONLY via these contexts are
 * treated as status UI, not brand identity (unless declared as a token or used
 * as a CTA background). "badge" is deliberately NOT here: brand badges/pills
 * are common (e.g. a teal "New" pill) and are real brand colour; genuine status
 * badges are caught by the warm-hue numbered-utility branch instead.
 */
export declare const STATUS_CONTEXT_SOURCE: string;
/** Build the status regex. Kept as a factory so callers (and page.evaluate) get a fresh instance. */
export declare function statusContextRegex(): RegExp;
/**
 * HSV-style saturation of an opaque hex string. Returns 0 for black and for any
 * unparseable input (never NaN, never throws), so downstream comparisons are
 * always well-defined.
 * @param {string} hex e.g. "#1a2b3c"
 * @returns {number} 0..1
 */
export declare function saturationFromHex(hex: string): number;
/**
 * @typedef {Object} ColorStat
 * @property {number} count       elements the colour was seen on
 * @property {number} score       accumulated brand-intent score
 * @property {number} bgCount     times it appeared as a background-color
 * @property {boolean} isToken    declared as a :root design token
 * @property {string} normalizedHex  normalized "#rrggbb" (or raw string if not hex)
 * @property {boolean} [isTransparent] fully transparent / none
 */
/**
 * Decide whether a colour is structural noise (page chrome / layout fill) rather
 * than brand identity. Tokens are never structural. The high-usage rule now only
 * fires for near-neutral colours: a saturated colour at high coverage is a brand
 * fill (a coloured section/card), not noise.
 *
 * @param {ColorStat} data
 * @param {number} totalElements
 * @returns {boolean}
 */
export declare function classifyStructural(data: {
    count: number;
    score: number;
    bgCount: number;
    isToken?: boolean;
    normalizedHex: string;
    isTransparent?: boolean;
}, totalElements: number): boolean;
