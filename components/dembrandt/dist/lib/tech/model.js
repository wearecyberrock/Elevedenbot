const matches = (pattern, value) => (typeof pattern === 'string' ? value === pattern : pattern.test(value));
const firstKey = (keys, pattern) => keys.find((key) => matches(pattern, key));
const counted = (record, pattern, min, word) => {
    const hits = Object.entries(record).filter(([key]) => matches(pattern, key));
    const sum = hits.reduce((n, [, count]) => n + count, 0);
    return sum >= min && hits.length ? `${word} ${hits[0][0]}${sum > 1 ? ` x${sum}` : ''}` : null;
};
const listed = (values, pattern, word) => {
    const hit = firstKey(values, pattern);
    return hit === undefined ? null : `${word}${/[#=]$/.test(word) ? '' : ' '}${hit}`.trim();
};
const VERSION = /^v?(\d+(?:\.\d+){0,2}(?:-(?:alpha|beta|rc|next|canary|dev)[\w.]*)?)/;
const sheetProbes = new Set();
const varProbes = new Set();
const pathProbes = new Set();
const expandoProbes = [];
const codeProbes = [];
export const probes = () => ({ classes: [...sheetProbes], vars: [...varProbes], paths: [...pathProbes], expandos: [...expandoProbes] });
export const codePatterns = () => [...codeProbes];
export const cls = (pattern, min = 1) => (s) => counted(s.classes, pattern, min, 'class');
export const attr = (pattern, min = 1) => (s) => counted(s.attrs, pattern, min, 'attribute');
export const tag = (pattern, min = 1) => (s) => counted(s.tags, pattern, min, 'element');
export const svg = (pattern, min = 1) => (s) => counted(s.svgs, pattern, min, 'inline svg');
export const attrValue = (name, pattern) => (s) => listed(s.attrValues[name] ?? [], pattern, `${name}=`);
export const id = (pattern) => (s) => listed(s.ids, pattern, '#');
export const prop = (pattern) => (s) => listed(s.props, pattern, 'DOM property');
export const comment = (pattern) => (s) => listed(s.comments, pattern, 'comment');
export const script = (pattern) => (s) => listed(s.scripts, pattern, 'inline script');
export const generator = (pattern) => (s) => listed(s.generators, pattern, 'generator');
export const resource = (pattern) => (s) => {
    const hit = s.resources.find((url) => pattern.test(url));
    return hit ? `resource ${hit.split(/[?#]/)[0].split('/').slice(-2).join('/').slice(0, 60)}` : null;
};
/**
 * A library's own file or package in a URL: `/bootstrap.min.css`, `/npm/bootstrap@5.3.8/`, `/ajax/libs/bootstrap/5.3.8/`.
 * Anchored to a whole path segment so `the-react-foundation.json` is not Foundation.
 */
export const asset = (file, ext = 'js|css', pkg = file) => resource(new RegExp(`(?:^|/)(?:${file})(?:[.-]\\d[\\d.]*)?(?:[.-](?:min|slim|bundle|esm|umd|prod|global|all))*\\.(?:${ext})(?:[?#]|$)|/(?:${pkg})@\\d|/ajax/libs/(?:${pkg})/\\d`, 'i'));
export const glob = (pattern) => (s) => {
    const hit = firstKey(Object.keys(s.globals), pattern);
    return hit === undefined ? null : `window.${hit}`;
};
export const versioned = (name) => (s) => (VERSION.test(s.globals[name] ?? '') ? `window.${name} ${s.globals[name]}` : null);
export const cssVar = (prefix, min = 1) => (s) => ((s.cssVars[prefix] ?? 0) >= min ? `CSS variables ${prefix}*` : null);
export const cssVarNamed = (name) => {
    varProbes.add(name);
    return (s) => (s.cssVarNames.includes(name) ? `CSS variable ${name}` : null);
};
export const layer = (...names) => (s) => (names.every((name) => s.cssLayers.includes(name)) ? `@layer ${names.join(', ')}` : null);
export const font = (pattern) => (s) => listed(s.fontFaces, pattern, 'font');
export const sheet = (...classNames) => {
    classNames.forEach((name) => sheetProbes.add(name));
    return (s) => (classNames.every((name) => s.cssClasses.includes(name)) ? `stylesheet .${classNames.join(' .')}` : null);
};
/** Quotes the name and version only: the rest of a banner line is free text written by the page. */
export const banner = (pattern) => (s) => {
    const line = s.banners.find((b) => pattern.test(b));
    return line === undefined ? null : `banner ${line.match(/^.{0,60}?\bv?\d+\.\d+(\.\d+)?/)?.[0] ?? line.slice(0, 40)}`;
};
export const any = (...signs) => (s) => signs.map((sign) => sign(s)).find((hit) => hit !== null) ?? null;
export const all = (...signs) => (s) => {
    const found = signs.map((sign) => sign(s));
    return found.every((hit) => hit !== null) ? found.filter(Boolean).join(' + ') : null;
};
export const not = (sign) => (s) => (sign(s) === null ? '' : null);
const clean = (raw) => raw?.match(VERSION)?.[1];
export const globalVersion = (name) => (s) => clean(s.globals[name]);
export const attrVersion = (name) => (s) => (s.attrValues[name] ?? []).map(clean).find(Boolean);
export const generatorVersion = (pattern) => (s) => s.generators.map((g) => clean(g.match(pattern)?.[1])).find(Boolean);
/** Matches `name@1.2.3/`, `/name/1.2.3/`, `name-1.2.3.min.js` and `name.min.js?ver=1.2.3`; `name` is a regex source for the package segment. */
export const urlVersion = (name) => {
    const version = '(\\d+\\.\\d+(?:\\.\\d+)?(?:-(?:alpha|beta|rc|next)[\\w.]*)?)';
    const inPath = new RegExp(`(?:^|[/_.-])(?:${name})(?:@|/|-|\\.|/v)v?${version}(?=[/.?-]|$)`, 'i');
    const inQuery = new RegExp(`/(?:${name})(?:[.-]min)?\\.(?:js|css)\\?ver=${version}$`, 'i');
    return (s) => s.resources.map((url) => (url.match(inPath) ?? url.match(inQuery))?.[1]).find(Boolean);
};
export const pathVersion = (path) => {
    pathProbes.add(path);
    return (s) => clean(s.globals[path]);
};
export const classVersion = (pattern) => (s) => Object.keys(s.classes).map((c) => c.match(pattern)?.[1]).find(Boolean);
export const propVersion = (pattern) => (s) => s.props.map((p) => p.match(pattern)?.[1]).find(Boolean);
export const bannerVersion = (pattern) => (s) => s.banners.map((b) => clean(b.match(pattern)?.[1])).find(Boolean);
/** A version constant that survives minification; `pattern` captures it from the file text. */
export const codeVersion = (key, pattern) => {
    codeProbes.push({ key, pattern });
    return (s) => clean(s.code[key]);
};
/** A version reachable from a framework's own object on its mount element. */
export const expandoVersion = (key, prop, path) => {
    expandoProbes.push({ key, prop, path });
    return (s) => clean(s.globals[key]);
};
export const resourceVersion = (pattern) => (s) => s.resources.map((url) => url.match(pattern)?.[1]).find(Boolean);
export const when = (sign, version) => (s) => (sign(s) !== null ? version : undefined);
/** Evidence quotes the page, so it is cut to printable ASCII before it can reach a terminal or a model. */
const printable = (text) => text.replace(/[^\x20-\x7E]/g, '').slice(0, 80);
export function detectTech(signals, rules) {
    const found = new Map();
    for (const rule of rules) {
        const strong = (rule.strong ?? []).map((sign) => sign(signals)).filter((hit) => hit !== null);
        const weak = (rule.weak ?? []).map((sign) => sign(signals)).filter((hit) => hit !== null);
        if (strong.length === 0 && weak.length < 2)
            continue;
        let version;
        for (const probe of rule.version ?? []) {
            version = probe(signals);
            if (version)
                break;
        }
        found.set(rule.name, {
            name: rule.name,
            category: rule.category,
            confidence: strong.length > 0 ? 'high' : 'medium',
            evidence: [...strong, ...weak].slice(0, 2).map(printable).join(', '),
            ...(version ? { version } : {}),
            ...(rule.iconType ? { iconType: typeof rule.iconType === 'function' ? rule.iconType(signals) : rule.iconType } : {}),
            ...(signals.roots[rule.name] !== undefined ? { coverage: signals.roots[rule.name] } : {}),
        });
    }
    let pruned = true;
    while (pruned) {
        pruned = false;
        for (const rule of rules) {
            const orphaned = (rule.requires ?? []).some((name) => !found.has(name));
            if (found.has(rule.name) && (orphaned || (rule.yieldsTo ?? []).some((name) => found.has(name)))) {
                found.delete(rule.name);
                pruned = true;
            }
        }
    }
    return [...found.values()];
}
//# sourceMappingURL=model.js.map