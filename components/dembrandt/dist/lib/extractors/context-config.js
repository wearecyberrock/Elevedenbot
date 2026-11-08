export const DEFAULT_SCREEN = Object.freeze({ width: 1920, height: 1080 });
export const DEFAULT_LOCALE = 'en-US';
export const DEFAULT_TIMEZONE = 'America/New_York';
export const DEFAULT_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36';
/**
 * Parse a "Name=value; Name2=value2" cookie string. Pairs without an "=" are
 * skipped rather than emitted with a truncated name and the whole token as the
 * value (the previous behavior). Empty names are also dropped.
 */
export function parseCookies(cookie, url) {
    if (!cookie)
        return [];
    const out = [];
    for (const raw of cookie.split(';')) {
        const c = raw.trim();
        if (!c)
            continue;
        const eq = c.indexOf('=');
        if (eq < 1)
            continue; // no "=", or "=value" with an empty name
        out.push({ name: c.slice(0, eq).trim(), value: c.slice(eq + 1).trim(), url });
    }
    return out;
}
/**
 * Parse one or more "Name: value" headers. A header without a colon or a name
 * is ignored rather than guessed at; a repeated name keeps the last value.
 */
export function parseHeader(header) {
    if (!header)
        return {};
    const out = {};
    for (const raw of typeof header === 'string' ? [header] : header) {
        const colon = raw.indexOf(':');
        if (colon < 1)
            continue;
        const name = raw.slice(0, colon).trim();
        if (!name)
            continue;
        out[name] = raw.slice(colon + 1).trim();
    }
    return out;
}
/**
 * Parse a "WIDTHxHEIGHT" screen size. Falls back to the default when either
 * dimension is missing, non-numeric, or non-positive, so a typo never produces
 * a NaN viewport that silently breaks layout-dependent extraction. Returns a
 * fresh object so callers can never mutate the shared default.
 */
export function parseScreenSize(screenSize) {
    if (!screenSize)
        return { width: DEFAULT_SCREEN.width, height: DEFAULT_SCREEN.height };
    const parts = screenSize.split('x');
    if (parts.length !== 2)
        return { width: DEFAULT_SCREEN.width, height: DEFAULT_SCREEN.height };
    const width = Number(parts[0]);
    const height = Number(parts[1]);
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
        return { width: DEFAULT_SCREEN.width, height: DEFAULT_SCREEN.height };
    }
    return { width: Math.round(width), height: Math.round(height) };
}
/**
 * Derive the Accept-Language header. An explicit value wins; otherwise it is
 * built from the locale, weighting the locale and its base language ahead of
 * English.
 */
export function deriveAcceptLanguage(locale, explicit) {
    if (explicit)
        return explicit;
    const base = locale.split('-')[0];
    return `${locale},${base};q=0.9,en;q=0.8`;
}
/**
 * Build the Playwright context options from CLI options. Pure: no browser
 * access, no mutation of the input. Cookies and init scripts are applied
 * separately by the caller because they are side effects on a live context.
 */
export function buildContextOptions(options, browserName) {
    const locale = options.locale || DEFAULT_LOCALE;
    const size = parseScreenSize(options.screenSize);
    const extraHTTPHeaders = {
        'Accept-Language': deriveAcceptLanguage(locale, options.acceptLanguage),
        ...parseHeader(options.header),
    };
    const contextOptions = {
        viewport: { width: size.width, height: size.height },
        screen: { width: size.width, height: size.height },
        userAgent: options.userAgent || DEFAULT_USER_AGENT,
        locale,
        timezoneId: options.timezoneId || DEFAULT_TIMEZONE,
        extraHTTPHeaders,
        deviceScaleFactor: 1,
        isMobile: false,
        hasTouch: false,
        colorScheme: 'light',
        reducedMotion: 'no-preference',
        forcedColors: 'none',
    };
    if (browserName === 'chromium') {
        contextOptions.permissions = ['clipboard-read', 'clipboard-write'];
    }
    if (options.httpCredentials) {
        contextOptions.httpCredentials = {
            username: options.httpCredentials.username,
            password: options.httpCredentials.password,
        };
    }
    if (options.storageState) {
        contextOptions.storageState = options.storageState;
    }
    return contextOptions;
}
/** The part of the context that decides what a page renders, for meta.context. */
export function describeContext(options) {
    return {
        viewport: { width: options.viewport.width, height: options.viewport.height },
        deviceScaleFactor: options.deviceScaleFactor,
        isMobile: options.isMobile,
        hasTouch: options.hasTouch,
        colorScheme: options.colorScheme,
        reducedMotion: options.reducedMotion,
        forcedColors: options.forcedColors,
        locale: options.locale,
        timezoneId: options.timezoneId,
        userAgent: options.userAgent,
    };
}
//# sourceMappingURL=context-config.js.map