/**
 * Platform-specific brand color hints extracted from HTML meta / link tags.
 *
 * All sources documented with real-world prevalence notes so priority decisions
 * are auditable without researching specs from scratch.
 *
 * Sources covered:
 *   theme-color          W3C / Chrome Android, Safari 15+, Edge — most common
 *   theme-color (dark)   Same tag with media="(prefers-color-scheme: dark)"
 *   mask-icon color      Safari pinned tab — explicit brand hex, high signal
 *   msapplication-*      IE11 / Windows pinned tiles — legacy but widespread
 *   apple-mobile-web-app-status-bar-style  iOS Safari — value is black|default|#hex
 *   og:image             Not a color, skip
 */
export interface PlatformColorHint {
    value: string;
    source: string;
    scheme?: 'light' | 'dark';
}
/**
 * Snapshot of the DOM fields we need. Passed in so the logic is pure and
 * unit-testable without a browser page object.
 */
export interface DomColorSnapshot {
    /** All <meta> elements serialized as { name, property, content, media } */
    metas: Array<{
        name?: string;
        property?: string;
        content?: string;
        media?: string;
    }>;
    /** All <link> elements serialized as { rel, href, color } */
    links: Array<{
        rel?: string;
        href?: string;
        color?: string;
    }>;
}
/** Run inside page.evaluate() to produce the snapshot. */
export declare const DOM_COLOR_SNAPSHOT_SCRIPT = "(() => {\n  const metas = Array.from(document.querySelectorAll('meta')).map(m => ({\n    name: m.getAttribute('name') || undefined,\n    property: m.getAttribute('property') || undefined,\n    content: m.getAttribute('content') || undefined,\n    media: m.getAttribute('media') || undefined,\n  }));\n  const links = Array.from(document.querySelectorAll('link')).map(l => ({\n    rel: l.getAttribute('rel') || undefined,\n    href: l.getAttribute('href') || undefined,\n    color: l.getAttribute('color') || undefined,\n  }));\n  return { metas, links };\n})()";
/**
 * Returns color hints ordered by trust: manifest (already handled upstream) >
 * explicit hex sources > inferred. Only includes entries with a non-empty value
 * that looks like a color (hex, rgb, named). Does NOT normalize — caller normalizes
 * via page.evaluate so CSS named colors resolve correctly.
 */
export declare function extractPlatformColors(snap: DomColorSnapshot): PlatformColorHint[];
/**
 * Collapse hints into { themeColor, darkThemeColor, backgroundColor } using source
 * priority. Manifest values (already in manifestMeta upstream) take precedence — pass
 * them as `existing` so this function only fills gaps.
 */
export declare function resolvePlatformColors(hints: PlatformColorHint[], existing: {
    themeColor?: string;
    backgroundColor?: string;
}): {
    themeColor?: string;
    darkThemeColor?: string;
    backgroundColor?: string;
};
