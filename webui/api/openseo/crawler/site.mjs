// GENERATED from components/openseo/packages/crawler/src/site.ts (https://github.com/duckduckdeploy/openseo at 12b525400539, MIT)
// by webui/scripts/gen_openseo.mjs, which only erases the TypeScript types and points the imports at the files here.
// Don't edit this file: change the original or the script, and run it again.
import { DEFAULT_USER_AGENT } from './crawl.mjs';
import { createPinnedTransport, decodeBody, fetchUrl, HostThrottle } from './fetch.mjs';


import { DEFAULT_SITEMAP_LIMITS, discoverSitemapUrls, loadRobots } from './robots.mjs';

import { createGuard } from './ssrf.mjs';


























/**
 * Fetches single files and sitemaps from a site outside a crawl, with the same SSRF guard,
 * DNS pinning, size caps and redirect handling the crawler uses.
 */
export function createSiteFetcher(options                     = {})              {
  const guard = createGuard(options);
  const transport = options.fetch
    ? { fetch: options.fetch, close: () => {} }
    : createPinnedTransport({ allowPrivateNetwork: options.allowPrivateNetwork ?? false });
  const userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
  const ctx               = {
    fetch: transport.fetch,
    guard,
    throttle: new HostThrottle(0),
    userAgent,
    timeoutMs: options.timeoutMs ?? 15_000,
    maxBodyBytes: 64 * 1024,
    maxRedirects: 5,
  };
  return {
    async file(url) {
      const res = await fetchUrl(ctx, url, { accept: 'text/plain,text/html;q=0.9,*/*;q=0.5' });
      const ok = !res.error && res.status >= 200 && res.status < 300 && res.body !== null;
      return {
        status: res.error ? 0 : res.status,
        finalUrl: res.finalUrl,
        text: ok && res.body ? decodeBody(res.body, res.headers?.get('content-type') ?? null) : null,
        error: res.error?.message ?? null,
      };
    },
    async sitemaps(origin, limits = DEFAULT_SITEMAP_LIMITS) {
      const robots = await loadRobots(origin, ctx, userAgent);
      const seeds = [...new Set([...robots.sitemaps, `${origin}/sitemap.xml`, `${origin}/sitemap_index.xml`])];
      const found = await discoverSitemapUrls(seeds, { ...ctx, maxBodyBytes: limits.maxBytes }, limits);
      // The guesses are not failures when robots.txt named the real sitemaps.
      const guessed = new Set([`${origin}/sitemap.xml`, `${origin}/sitemap_index.xml`].filter((url) => !robots.sitemaps.includes(url)));
      return { ...found, failed: found.failed.filter((f) => !guessed.has(f.url)), robotsSitemaps: robots.sitemaps };
    },
    close: () => transport.close(),
  };
}
