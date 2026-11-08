import { convertColor, deltaE2000 } from './colors.js';
/** A rendered colour within this ΔE2000 of a token counts as that token. */
export const COLOR_MATCH_DELTA_E = 2.3;
const ALIAS_DEPTH = 16;
const ROOT_FONT_PX = 16;
function isObject(v) {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function parseDimensionPx(value) {
    if (typeof value === 'number')
        return value;
    if (typeof value === 'string') {
        const m = value.trim().match(/^(-?\d+(?:\.\d+)?)(px|rem)?$/);
        if (!m)
            return null;
        return m[2] === 'rem' ? Number(m[1]) * ROOT_FONT_PX : Number(m[1]);
    }
    if (isObject(value) && typeof value.value === 'number') {
        return value.unit === 'rem' ? value.value * ROOT_FONT_PX : value.value;
    }
    return null;
}
function parseColorHex(value) {
    if (typeof value === 'string')
        return convertColor(value)?.hex ?? null;
    if (!isObject(value))
        return null;
    if (typeof value.hex === 'string')
        return convertColor(value.hex)?.hex ?? null;
    const c = value.components;
    if (Array.isArray(c) && c.length >= 3 && c.slice(0, 3).every((n) => typeof n === 'number')) {
        const to255 = (n) => Math.round(Math.min(1, Math.max(0, n)) * 255);
        return convertColor(`rgb(${to255(c[0])}, ${to255(c[1])}, ${to255(c[2])})`)?.hex ?? null;
    }
    return null;
}
const RADIUS_NAME = /radius|rounded|corner/i;
const FONT_SIZE_NAME = /font|text|type|heading|body|caption|display/i;
/** A dimension token's kind comes from its name: a radius is never a font size, whatever its pixels.
 * A kind with no named tokens falls back to the unnamed dimensions, so `shape.md` still answers for radii. */
export function dimensionKind(path) {
    if (RADIUS_NAME.test(path))
        return 'radius';
    if (FONT_SIZE_NAME.test(path))
        return 'fontSize';
    return 'dimension';
}
function collectTokens(node, path, inheritedType, out) {
    const type = typeof node.$type === 'string' ? node.$type : inheritedType;
    if ('$value' in node) {
        out.push({ path: path.join('.'), type, value: node.$value });
        return;
    }
    for (const [key, child] of Object.entries(node)) {
        if (key.startsWith('$') || !isObject(child))
            continue;
        collectTokens(child, [...path, key], type, out);
    }
}
function resolveAlias(value, byPath, depth = 0) {
    if (typeof value !== 'string' || !/^\{.+\}$/.test(value) || depth > ALIAS_DEPTH)
        return { value, type: null };
    const target = byPath.get(value.slice(1, -1));
    if (!target)
        return { value, type: null };
    const inner = resolveAlias(target.value, byPath, depth + 1);
    return { value: inner.value, type: inner.type ?? target.type };
}
/**
 * Flatten a DTCG document into colour and dimension tokens. Groups pass their
 * `$type` down, `{group.token}` aliases resolve through the whole file, and a
 * typography composite contributes its `fontSize`. Anything else is skipped.
 */
export function readTokenDocument(doc, source) {
    if (!isObject(doc))
        return [];
    const raw = [];
    collectTokens(doc, [], null, raw);
    const byPath = new Map(raw.map((t) => [t.path, t]));
    const tokens = [];
    for (const t of raw) {
        const resolved = resolveAlias(t.value, byPath);
        const type = t.type ?? resolved.type;
        if (type === 'typography' && isObject(resolved.value)) {
            const px = parseDimensionPx(resolveAlias(resolved.value.fontSize, byPath).value);
            if (px !== null)
                tokens.push({ name: `${t.path}.fontSize`, kind: 'fontSize', value: px, source });
            continue;
        }
        if (type === 'color') {
            const hex = parseColorHex(resolved.value);
            if (hex)
                tokens.push({ name: t.path, kind: 'color', value: hex, source });
        }
        else if (type === 'dimension' || type === 'fontSize') {
            const px = parseDimensionPx(resolved.value);
            if (px !== null)
                tokens.push({ name: t.path, kind: type === 'fontSize' ? 'fontSize' : dimensionKind(t.path), value: px, source });
        }
    }
    return tokens;
}
export function parseTokenFile(text, source) {
    let doc;
    try {
        doc = JSON.parse(text);
    }
    catch {
        throw new Error(`${source}: not valid JSON`);
    }
    const tokens = readTokenDocument(doc, source);
    if (tokens.length === 0)
        throw new Error(`${source}: no colour or dimension tokens found`);
    return tokens;
}
function pxOf(size) {
    const m = String(size ?? '').match(/(-?\d+(?:\.\d+)?)\s*px/);
    return m ? Number(m[1]) : null;
}
function renderedColors(result) {
    const rows = result.colors?.detected?.length ? result.colors.detected : (result.colors?.palette ?? []);
    const byHex = new Map();
    for (const r of rows) {
        const hex = convertColor(r.normalized ?? r.color)?.hex;
        if (hex)
            byHex.set(hex, (byHex.get(hex) ?? 0) + (r.count ?? 1));
    }
    return [...byHex].map(([value, count]) => ({ value, count }));
}
function renderedRadii(result) {
    return (result.borderRadius?.values ?? [])
        .filter((v) => pxOf(v.value) !== null)
        .map((v) => ({ value: `${pxOf(v.value)}px`, count: v.count ?? 1 }));
}
function renderedFontSizes(result) {
    const bySize = new Map();
    for (const s of result.typography?.styles ?? []) {
        const px = pxOf(s.size);
        if (px !== null)
            bySize.set(`${px}px`, (bySize.get(`${px}px`) ?? 0) + (s.count ?? 1));
    }
    return [...bySize].map(([value, count]) => ({ value, count }));
}
function nearestColor(hex, tokens) {
    let best = null;
    for (const t of tokens) {
        const d = deltaE2000(hex, String(t.value));
        if (!best || d < best.distance)
            best = { token: t, distance: d };
    }
    return best;
}
function nearestDimension(px, tokens) {
    let best = null;
    for (const t of tokens) {
        const d = Math.abs(px - Number(t.value));
        if (!best || d < best.distance)
            best = { token: t, distance: d };
    }
    return best;
}
function round(n) {
    return Math.round(n * 100) / 100;
}
/**
 * Every rendered colour, radius and font size against the token set. A colour
 * matches within ΔE2000; a dimension matches on the pixel value. Off-token
 * values carry the nearest token and how far it is, worst offenders first.
 */
export function checkConformance(result, tokens, options = {}) {
    const byKind = (kind) => tokens.filter((t) => t.kind === kind);
    const colorTokens = byKind('color');
    const generic = byKind('dimension');
    const orGeneric = (own) => (own.length ? own : generic);
    const kindTokens = { radius: orGeneric(byKind('radius')), fontSize: orGeneric(byKind('fontSize')) };
    const maxDeltaE = options.colorDeltaE ?? COLOR_MATCH_DELTA_E;
    const offToken = [];
    const categories = {
        color: { checked: 0, offToken: 0, tokens: colorTokens.length },
        radius: { checked: 0, offToken: 0, tokens: kindTokens.radius.length },
        fontSize: { checked: 0, offToken: 0, tokens: kindTokens.fontSize.length },
    };
    for (const r of renderedColors(result)) {
        categories.color.checked++;
        const near = nearestColor(r.value, colorTokens);
        if (near && near.distance <= maxDeltaE)
            continue;
        categories.color.offToken++;
        offToken.push({
            category: 'color', value: r.value, count: r.count,
            nearest: near ? { name: near.token.name, value: String(near.token.value) } : null,
            distance: near ? round(near.distance) : null,
        });
    }
    const dimensionRows = [
        ['radius', renderedRadii(result)],
        ['fontSize', renderedFontSizes(result)],
    ];
    for (const [category, rows] of dimensionRows) {
        for (const r of rows) {
            categories[category].checked++;
            const near = nearestDimension(Number.parseFloat(r.value), kindTokens[category]);
            if (near && near.distance === 0)
                continue;
            categories[category].offToken++;
            offToken.push({
                category, value: r.value, count: r.count,
                nearest: near ? { name: near.token.name, value: `${near.token.value}px` } : null,
                distance: near ? round(near.distance) : null,
            });
        }
    }
    offToken.sort((a, b) => b.count - a.count || a.category.localeCompare(b.category) || a.value.localeCompare(b.value));
    return {
        checkedAt: options.checkedAt ?? new Date().toISOString(),
        url: result.url,
        commit: options.commit ?? null,
        tokenSources: [...new Set(tokens.map((t) => t.source))],
        tokens: { color: colorTokens.length, radius: kindTokens.radius.length, fontSize: kindTokens.fontSize.length, dimension: byKind('dimension').length },
        categories,
        offToken,
    };
}
/** The commit a pipeline is checking, from the variables CI systems set. */
export function commitFromEnv(env = process.env) {
    return env.GITHUB_SHA || env.BUILD_SOURCEVERSION || env.CI_COMMIT_SHA || env.BITBUCKET_COMMIT || null;
}
//# sourceMappingURL=token-conformance.js.map