/**
 * box-shadow parsing.
 *
 * A shadow is a comma-separated list of layers, and a layer carries its colour
 * either first (computed styles) or last (authored CSS), so position alone does
 * not identify a component.
 */
/** Split a comma-separated CSS list, ignoring commas inside colour functions. */
export function splitShadowLayers(value) {
    const layers = [];
    let depth = 0;
    let current = '';
    for (const char of String(value ?? '')) {
        if (char === '(')
            depth++;
        else if (char === ')')
            depth--;
        if (char === ',' && depth === 0) {
            if (current.trim())
                layers.push(current.trim());
            current = '';
            continue;
        }
        current += char;
    }
    if (current.trim())
        layers.push(current.trim());
    return layers;
}
/** Split a layer into whitespace-separated tokens, keeping colour functions whole. */
function tokenize(layer) {
    return layer.match(/[a-z-]+\([^()]*(?:\([^()]*\)[^()]*)*\)|[^\s]+/gi) ?? [];
}
const LENGTH = /^[+-]?(\d*\.)?\d+(px|rem|em|%|pt|vh|vw|ch|ex)?$/i;
export function parseShadowLayer(layer) {
    const tokens = tokenize(layer);
    const inset = tokens.some(t => t.toLowerCase() === 'inset');
    const rest = tokens.filter(t => t.toLowerCase() !== 'inset');
    const lengths = rest.filter(t => LENGTH.test(t));
    if (lengths.length < 2)
        return null;
    const color = rest.find(t => !LENGTH.test(t)) ?? null;
    const [offsetX, offsetY, blur = '0px', spread = '0px'] = lengths;
    return { inset, offsetX, offsetY, blur, spread, color };
}
export function parseShadow(value) {
    return splitShadowLayers(value)
        .map(parseShadowLayer)
        .filter((l) => l !== null);
}
const px = (v) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : 0);
/**
 * How high a shadow lifts its element, for ordering an elevation ladder. Blur
 * dominates, vertical offset carries the rest; a single layer's blur is not
 * comparable across multi-layer shadows because the layers stack.
 */
export function shadowDepth(value) {
    const layers = parseShadow(value);
    if (!layers.length)
        return 0;
    return Math.max(...layers.map(l => px(l.blur) + Math.abs(px(l.offsetY)) + Math.max(0, px(l.spread))));
}
//# sourceMappingURL=shadow-parse.js.map