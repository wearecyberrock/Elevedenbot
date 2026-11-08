import { parseSitemap } from '../discovery.js';
/** Extra pages a bare `sitemap: true` takes when no budget is given, matching the CLI. */
export const SITEMAP_DEFAULT_PAGES = 20;
export function launchArgs(noSandbox, env = process.env) {
    const args = ['--disable-blink-features=AutomationControlled'];
    if (noSandbox || env.DEMBRANDT_NO_SANDBOX) {
        args.push('--no-sandbox', '--disable-setuid-sandbox');
    }
    return args;
}
/**
 * Translate one MCP request into extractBranding() options. Shared by the first
 * page and every crawled page so a merged run cannot drift from the first hit.
 */
export function extractOptions(req, version) {
    return {
        navigationTimeout: 90000,
        slow: req.slow || false,
        darkMode: req.darkMode || false,
        mobile: req.mobile || false,
        wcag: req.wcag || false,
        _version: version,
        ...(req.cookie ? { cookie: req.cookie } : {}),
        ...(req.cookieFile ? { cookieFile: req.cookieFile } : {}),
        ...(req.basicAuth ? { basicAuth: req.basicAuth } : {}),
        ...(req.header ? { header: req.header } : {}),
        ...(req.userAgent ? { userAgent: req.userAgent } : {}),
    };
}
/** How many pages beyond the first the request asks for. 0 means a single page. */
export function pageBudget(req) {
    if (req.paths?.length)
        return req.paths.length;
    const requested = req.pages ?? 1;
    if (requested > 1)
        return requested - 1;
    return req.sitemap ? SITEMAP_DEFAULT_PAGES : 0;
}
export function isMultiPage(req) {
    return pageBudget(req) > 0;
}
/**
 * How many links the first extraction should discover. Null unless the request
 * needs DOM discovery: explicit paths and sitemap crawls resolve their own URLs.
 */
export function discoveryBudget(req) {
    if (req.paths?.length || req.sitemap)
        return null;
    const budget = pageBudget(req);
    return budget > 0 ? budget : null;
}
/** Resolve caller-supplied paths against the page actually landed on. */
export function resolvePaths(baseUrl, paths) {
    const base = new URL(baseUrl);
    return paths.map((path) => path.startsWith('http') ? path : `${base.protocol}//${base.host}${path.startsWith('/') ? path : '/' + path}`);
}
/**
 * The extra page URLs to merge into the first result: explicit paths, sitemap
 * entries, or the links discovered while extracting the first page.
 *
 * `requestedUrl` is the URL the caller asked for. It differs from the result URL
 * whenever the site redirected, and a sitemap can live under either.
 */
export async function additionalPages(first, requestedUrl, req, fetchSitemap = parseSitemap) {
    if (req.paths?.length)
        return resolvePaths(first.url, req.paths);
    const max = pageBudget(req);
    if (max < 1)
        return [];
    if (req.sitemap) {
        const fromResult = await fetchSitemap(first.url, max);
        if (fromResult.length > 0)
            return fromResult;
        return first.url !== requestedUrl ? await fetchSitemap(requestedUrl, max) : [];
    }
    return (first._discoveredLinks ?? []).slice(0, max);
}
//# sourceMappingURL=options.js.map