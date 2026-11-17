// Runs OpenSEO's own crawler (crawler/*.mjs, generated from components/openseo) for the World's SEO card.
// webui/api/openseo/__init__.py starts it with one JSON object on stdin: crawlSite's options (only the ones listed in
// OPTIONS are passed on) and `detail` (true: each page's facts, not just its address and status). It writes one JSON
// object on stdout: {ok: true, summary, issues, pages, resources, catalog, categories} with the whole catalog (each issue
// type's title, explanation, how to fix and report section), or {ok: false, error, reason} when crawlSite refuses the
// start address (not a web address, or not a public one).
import { crawlSite } from './crawler/crawl.mjs';
import { ISSUE_CATALOG, ISSUE_CATEGORIES, ISSUE_CATEGORY } from './crawler/catalog.mjs';
import { SsrfError } from './crawler/ssrf.mjs';

const OPTIONS = ['startUrl', 'maxPages', 'maxDurationMs', 'maxDepth', 'concurrency', 'maxConcurrency', 'delayMs',
  'userAgent', 'respectRobots', 'includeSubdomains', 'stripTrackingParams', 'trailingSlash', 'useSitemaps',
  'timeoutMs', 'maxBodyBytes', 'maxRedirects', 'rateLimitRetries', 'rateLimitBackoffMs', 'rateLimitMaxBackoffMs',
  'rateLimitGiveUpAfter', 'checkResources', 'maxResources', 'probeHttp', 'allowPrivateNetwork', 'allowedPorts'];
const MAX_RESOURCES_LISTED = 200;

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

const brief = (p) => ({
  url: p.url, finalUrl: p.finalUrl, status: p.status, fetchClass: p.fetchClass, responseTimeMs: p.responseTimeMs,
  title: p.title, depth: p.depth, indexable: p.indexable, wordCount: p.wordCount,
});

const full = (p) => ({
  ...brief(p),
  indexabilityReason: p.indexabilityReason, metaDescription: p.metaDescription, h1s: p.h1s,
  headings: p.headings.slice(0, 80), canonical: p.canonical, lang: p.lang, viewport: p.viewport, sizeBytes: p.sizeBytes,
  internalLinks: p.internalLinks.length, externalLinks: p.externalLinks.length, imageCount: p.imageCount,
  imagesMissingAlt: p.imagesMissingAlt, structuredData: [...new Set(p.structuredData.flatMap((b) => b.types))],
  openGraph: Object.keys(p.openGraph), redirectChain: p.redirectChain, loadTimeMs: p.loadTimeMs,
});

async function main() {
  const raw = JSON.parse(await readStdin());
  const options = Object.fromEntries(OPTIONS.filter((k) => raw[k] !== undefined).map((k) => [k, raw[k]]));
  let result;
  try {
    result = await crawlSite(options);
  } catch (err) {
    if (err instanceof SsrfError) return { ok: false, error: err.message, reason: err.reason };
    throw err;
  }
  const catalog = Object.fromEntries(Object.keys(ISSUE_CATALOG).map((t) => [t, { ...ISSUE_CATALOG[t], category: ISSUE_CATEGORY[t] }]));
  return {
    ok: true,
    summary: result.summary,
    issues: result.issues,
    pages: result.pages.map(raw.detail ? full : brief),
    resources: result.resources.filter((r) => r.broken).slice(0, MAX_RESOURCES_LISTED),
    catalog,
    categories: ISSUE_CATEGORIES,
  };
}

main().then(
  (out) => process.stdout.write(JSON.stringify(out)),
  (err) => {
    process.stdout.write(JSON.stringify({ ok: false, error: `The crawler failed: ${err instanceof Error ? err.message : String(err)}` }));
    process.exitCode = 1;
  },
);
