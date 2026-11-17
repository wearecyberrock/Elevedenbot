// GENERATED from components/openseo/packages/crawler/src/robots.ts (https://github.com/duckduckdeploy/openseo at 12b525400539, MIT)
// by webui/scripts/gen_openseo.mjs, which only erases the TypeScript types and points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
import { gunzipSync } from 'node:zlib';
import { XMLParser } from '../shims/fast-xml-parser.mjs';
import robotsParser from '../vendor/robots-parser/index.js';
import { decodeBody, fetchUrl } from './fetch.mjs';














const ROBOTS_MAX_BYTES = 512 * 1024;

const ALLOW_ALL = (status        )              => ({
  found: false,
  status,
  isAllowed: () => true,
  isAllowedFor: () => true,
  sitemaps: [],
  crawlDelayMs: null,
});

const DISALLOW_ALL = (status        )              => ({ ...ALLOW_ALL(status), isAllowed: () => false, isAllowedFor: () => false });

/** robots.txt answered 5xx or 429, which Google treats as "disallow everything". */
export const robotsUnavailable = (rules             )          => rules.status === 429 || rules.status >= 500;

export function parseRobots(robotsUrl        , text        , userAgent        )              {
  const robots = robotsParser(robotsUrl, text);
  const delay = robots.getCrawlDelay(userAgent);
  return {
    found: true,
    status: 200,
    isAllowed: (url) => robots.isAllowed(url, userAgent) !== false,
    isAllowedFor: (url, agent) => robots.isAllowed(url, agent) !== false,
    sitemaps: robots.getSitemaps(),
    crawlDelayMs: typeof delay === 'number' && Number.isFinite(delay) && delay > 0 ? delay * 1000 : null,
  };
}

/** Fetches and parses robots.txt for an origin. Missing or unreadable files allow everything; 5xx and 429 disallow everything. */
export async function loadRobots(origin        , ctx              , userAgent        )                       {
  const robotsUrl = `${origin}/robots.txt`;
  const res = await fetchUrl(ctx, robotsUrl, { accept: 'text/plain,*/*;q=0.5', maxBodyBytes: ROBOTS_MAX_BYTES });
  if (!res.error && (res.status === 429 || res.status >= 500)) return DISALLOW_ALL(res.status);
  if (res.error || !res.body || res.status < 200 || res.status >= 300) return ALLOW_ALL(res.status);
  const contentType = res.headers?.get('content-type') ?? '';
  // A soft-404 HTML page is not a robots.txt.
  if (contentType.includes('text/html')) return ALLOW_ALL(res.status);
  return parseRobots(robotsUrl, decodeBody(res.body, contentType), userAgent);
}








const xml = new XMLParser({ ignoreAttributes: true, removeNSPrefix: true, parseTagValue: false });

function toArray(value         )            {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

const textOf = (value         )         => (typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '');

function locsOf(entries         )                                                  {
  const locs           = [];
  const lastmods                    = [];
  for (const entry of toArray(entries)) {
    if (typeof entry !== 'object' || entry === null) continue;
    const lastmod = textOf(toArray((entry                         ).lastmod)[0]) || null;
    for (const loc of toArray((entry                     ).loc)) {
      const text = textOf(loc);
      if (!text) continue;
      locs.push(text);
      lastmods.push(lastmod);
    }
  }
  return { locs, lastmods };
}

export function parseSitemapXml(text        )                {
  let doc         ;
  try {
    doc = xml.parse(text);
  } catch {
    return { kind: 'unknown', locs: [], lastmods: [] };
  }
  const root = doc                                                                        ;
  if (root.sitemapindex) return { kind: 'index', ...locsOf(root.sitemapindex.sitemap) };
  if (root.urlset) return { kind: 'urlset', ...locsOf(root.urlset.url) };
  return { kind: 'unknown', locs: [], lastmods: [] };
}








export const DEFAULT_SITEMAP_LIMITS                = {
  maxDocuments: 50,
  maxDepth: 3,
  maxUrls: 50_000,
  // Google's per-sitemap limit (uncompressed).
  maxBytes: 50 * 1024 * 1024,
};


















/** Reads the given sitemaps, following sitemap indexes breadth-first within the limits. */
export async function discoverSitemapUrls(
  seeds          ,
  ctx              ,
  limits                = DEFAULT_SITEMAP_LIMITS,
)                            {
  const urls           = [];
  const sources           = [];
  const lastmods                    = [];
  const failed                             = [];
  const sitemaps           = [];
  const tooLarge           = [];
  let capped = false;
  const seen = new Set        ();
  let queue = seeds.map((url) => ({ url, depth: 0 }));
  let fetched = 0;
  const done = ()                   => ({ urls, sources, lastmods, failed, sitemaps, tooLarge, capped });

  while (queue.length > 0 && fetched < limits.maxDocuments && urls.length < limits.maxUrls) {
    const next                                   = [];
    for (const item of queue) {
      if (seen.has(item.url)) continue;
      if (fetched >= limits.maxDocuments || urls.length >= limits.maxUrls) {
        capped = true;
        continue;
      }
      if (ctx.signal?.aborted) return done();
      seen.add(item.url);
      fetched++;
      const res = await fetchUrl(ctx, item.url, {
        accept: 'application/xml,text/xml,*/*;q=0.5',
        maxBodyBytes: limits.maxBytes,
      });
      if (res.error || !res.body || res.status < 200 || res.status >= 300) {
        if (res.error?.kind !== 'aborted') failed.push({ url: item.url, status: res.error ? 0 : res.status, fromIndex: item.depth > 0 });
        continue;
      }
      if (res.truncated) {
        tooLarge.push(item.url);
        continue;
      }
      let bytes = res.body;
      if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
        try {
          bytes = gunzipSync(bytes, { maxOutputLength: limits.maxBytes });
        } catch (err) {
          if ((err                      ).code === 'ERR_BUFFER_TOO_LARGE') tooLarge.push(item.url);
          continue;
        }
      }
      const parsed = parseSitemapXml(decodeBody(bytes, res.headers?.get('content-type') ?? null));
      if (parsed.kind === 'unknown') {
        failed.push({ url: item.url, status: res.status, fromIndex: item.depth > 0 });
        continue;
      }
      sitemaps.push(item.url);
      if (parsed.kind === 'urlset') {
        for (const [i, loc] of parsed.locs.entries()) {
          if (urls.length >= limits.maxUrls) {
            capped = true;
            break;
          }
          urls.push(loc);
          sources.push(item.url);
          lastmods.push(parsed.lastmods[i] ?? null);
        }
      } else if (item.depth >= limits.maxDepth) {
        if (parsed.locs.length > 0) capped = true;
      } else {
        for (const loc of parsed.locs) {
          try {
            next.push({ url: new URL(loc, item.url).href, depth: item.depth + 1 });
          } catch {
            // unparsable child sitemap location
          }
        }
      }
    }
    queue = next;
  }
  if (queue.some((item) => !seen.has(item.url))) capped = true;
  return done();
}
