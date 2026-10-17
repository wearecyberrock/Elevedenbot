'use strict';
const http = require('http');
const https = require('https');
const { URL } = require('url');

/**
 * Native, zero-credential Web Search using DuckDuckGo HTML format.
 * Returns Array<{ title: string, snippet: string, url: string }>
 */
async function searchWeb(query, { maxResults = 5, timeoutMs = 10000, fetchImpl = globalThis.fetch } = {}) {
  const q = String(query || '').trim();
  if (!q) return [];

  // DuckDuckGo lite / HTML interface
  const searchUrl = 'https://html.duckduckgo.com/html/?q=' + encodeURIComponent(q);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchImpl(searchUrl, {
      method: 'POST',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ElevEden-MetaAgent/3.1 (Hermes)',
        'Content-Type': 'application/x-www-form-urlencoded',
        'Accept': 'text/html',
      },
      body: 'q=' + encodeURIComponent(q) + '&b=',
      signal: controller.signal,
    });

    if (!res.ok) throw new Error(`Search returned HTTP ${res.status}`);
    const html = await res.text();

    const results = [];
    const linkRegex = /<a[^>]+class="result__url"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    const snippetRegex = /<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi;

    // Simple robust regex extraction of search result snippets
    const rawMatches = html.match(/<div class="result__body">[\s\S]*?<\/div>/gi) || [];
    for (const block of rawMatches.slice(0, maxResults)) {
      const titleMatch = block.match(/<a class="result__snippet"[^>]*>([\s\S]*?)<\/a>/i);
      const urlMatch = block.match(/<a class="result__url"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
      const headingMatch = block.match(/<h2[^>]*>[\s\S]*?<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);

      const rawUrl = (headingMatch && headingMatch[1]) || (urlMatch && urlMatch[1]) || '';
      // Decode DuckDuckGo redirect uddg
      let finalUrl = rawUrl;
      const uddgMatch = rawUrl.match(/[?&]uddg=([^&]+)/);
      if (uddgMatch) {
        try { finalUrl = decodeURIComponent(uddgMatch[1]); } catch {}
      }

      const cleanTitle = stripTags((headingMatch && headingMatch[2]) || '').trim();
      const cleanSnippet = stripTags((titleMatch && titleMatch[1]) || '').trim();

      if (cleanTitle || cleanSnippet) {
        results.push({
          title: cleanTitle || 'Search Result',
          snippet: cleanSnippet || '',
          url: finalUrl,
        });
      }
    }

    return results;
  } catch (err) {
    if (err.name === 'AbortError') throw new Error(`Web search timed out after ${timeoutMs}ms`);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Native Web Page Fetcher & Markdown Content Extractor.
 * Strips scripts, styles, navigations, and extracts readable text.
 */
async function fetchWebPage(targetUrl, { maxChars = 8000, timeoutMs = 12000, fetchImpl = globalThis.fetch } = {}) {
  const u = String(targetUrl || '').trim();
  if (!u) throw new Error('A target URL is required');

  let parsed;
  try { parsed = new URL(u); } catch { throw new Error('Invalid URL'); }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Only HTTP and HTTPS URLs are supported');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchImpl(u, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ElevEden-Hermes-Reader/3.1',
        'Accept': 'text/html,application/xhtml+xml,text/plain;q=0.9',
      },
      signal: controller.signal,
    });

    if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${u}`);
    const text = await res.text();

    // Extract title
    const titleMatch = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? stripTags(titleMatch[1]).trim() : '';

    // Strip scripts, styles, comments, svgs
    let clean = text
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<svg[\s\S]*?<\/svg>/gi, '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<nav[\s\S]*?<\/nav>/gi, '')
      .replace(/<footer[\s\S]*?<\/footer>/gi, '');

    // Convert common HTML structures to clean markdown-like text
    clean = clean
      .replace(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi, '\n\n### $1\n')
      .replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, '\n$1\n')
      .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '\n- $1')
      .replace(/<br\s*\/?>/gi, '\n');

    clean = stripTags(clean)
      .replace(/[ \t]+/g, ' ')
      .replace(/\n\s*\n\s*\n+/g, '\n\n')
      .trim();

    return {
      url: u,
      title: title || 'Web Page',
      content: clean.slice(0, maxChars),
      length: clean.length,
      truncated: clean.length > maxChars,
    };
  } catch (err) {
    if (err.name === 'AbortError') throw new Error(`Fetch timed out after ${timeoutMs}ms`);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function stripTags(html) {
  return String(html || '')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

module.exports = {
  searchWeb,
  fetchWebPage,
  stripTags,
};
