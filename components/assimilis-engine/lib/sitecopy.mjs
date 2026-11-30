// Website copy tool: URL -> brand tokens + page structure -> an OWNED rebuild (placeholder copy, no copied
// text or images). Network access is limited to public http(s) hosts; private, loopback and link-local
// addresses are refused before any request is made.
import dns from 'node:dns/promises';
import net from 'node:net';

const MAX_HTML = 3_000_000, MAX_CSS = 1_000_000, MAX_SHEETS = 10, TIMEOUT = 15000;

export function privateAddress(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') ||
    (v.startsWith('::ffff:') && privateAddress(v.slice(7)));
}

export async function assertPublicUrl(raw, lookup = dns.lookup) {
  let u;
  try { u = new URL(raw); } catch { throw new Error('Not a valid URL'); }
  if (!['http:', 'https:'].includes(u.protocol)) throw new Error('Only http and https URLs can be copied');
  if (u.username || u.password) throw new Error('URLs with credentials are refused');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const addrs = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => privateAddress(a.address))) throw new Error('Private or internal addresses are refused');
  return u;
}

async function get(url, cap, fetchImpl) {
  const u = await assertPublicUrl(url);
  const r = await fetchImpl(u, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT), headers: { 'user-agent': 'AssimilisSiteCopy/1.0' } });
  if (r.status >= 300 && r.status < 400 && r.headers.get('location')) return get(new URL(r.headers.get('location'), u).href, cap, fetchImpl);
  if (!r.ok) throw new Error('HTTP ' + r.status + ' for ' + u.href);
  const text = await r.text();
  return { url: u.href, text: text.slice(0, cap) };
}

const count = (arr) => Object.entries(arr.reduce((m, x) => ((m[x] = (m[x] || 0) + 1), m), {})).sort((a, b) => b[1] - a[1]);
const strip = (h) => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/gi, ' ');
const textOf = (h) => strip(h).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

function normColor(c) {
  c = c.toLowerCase();
  const m = /^#([0-9a-f]{3})$/.exec(c);
  return m ? '#' + m[1].split('').map((x) => x + x).join('') : c;
}

/** Design tokens from CSS text (and inline styles). */
export function brandFromCss(css) {
  const colors = (css.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|rgba?\([^)]*\)|hsla?\([^)]*\)/g) || []).map(normColor)
    .filter((c) => !/^rgba?\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\)$/.test(c));
  const vars = {};
  for (const m of css.matchAll(/(--[\w-]+)\s*:\s*([^;}{]+)/g)) if (Object.keys(vars).length < 60) vars[m[1]] = m[2].trim();
  const fonts = (css.match(/font-family\s*:\s*([^;}{]+)/gi) || []).map((x) => x.split(':')[1].split(',')[0].replace(/["']/g, '').trim())
    .filter((f) => f && !/^(inherit|initial|var\()/i.test(f));
  const sizes = (css.match(/font-size\s*:\s*([\d.]+(?:px|rem|em))/gi) || []).map((x) => x.split(':')[1].trim());
  const radii = (css.match(/border-radius\s*:\s*([\d.]+(?:px|rem|em|%))/gi) || []).map((x) => x.split(':')[1].trim());
  const spacing = (css.match(/(?:margin|padding|gap)\s*:\s*([\d.]+(?:px|rem))/gi) || []).map((x) => x.split(':')[1].trim());
  const shadows = (css.match(/box-shadow\s*:\s*([^;}{]+)/gi) || []).map((x) => x.split(':').slice(1).join(':').trim()).filter((s) => s !== 'none');
  return {
    colors: count(colors).slice(0, 12).map(([value, uses]) => ({ value, uses })),
    cssVariables: vars,
    fonts: count(fonts).slice(0, 4).map(([family, uses]) => ({ family, uses })),
    typeScale: count(sizes).slice(0, 8).map(([size]) => size),
    radii: count(radii).slice(0, 4).map(([r]) => r),
    spacing: count(spacing).slice(0, 8).map(([s]) => s),
    shadows: count(shadows).slice(0, 3).map(([s]) => s),
  };
}

/** Page structure: outline only (heading levels, section kinds, sizes), for an owned rebuild. */
export function structureFromHtml(html, base = 'https://example.invalid/') {
  const title = (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1];
  const headings = [...html.matchAll(/<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/gi)].map((m) => ({ level: +m[1], text: textOf(m[2]).slice(0, 120) })).filter((h) => h.text).slice(0, 40);
  const nav = [...((/<nav[\s\S]*?<\/nav>/i.exec(html) || [''])[0]).matchAll(/<a[^>]*>([\s\S]*?)<\/a>/gi)].map((m) => textOf(m[1])).filter(Boolean).slice(0, 12);
  const sections = [...html.matchAll(/<(header|section|main|footer|article|aside)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) => {
    const h = /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i.exec(m[2]);
    return { kind: m[1].toLowerCase(), heading: h ? textOf(h[1]).slice(0, 120) : null, words: textOf(m[2]).split(' ').filter(Boolean).length,
      images: (m[2].match(/<img\b/gi) || []).length, buttons: (m[2].match(/<button\b|class="[^"]*\bbtn\b/gi) || []).length };
  }).slice(0, 30);
  const ctas = [...html.matchAll(/<(?:button|a)\b[^>]*(?:class="[^"]*(?:btn|button|cta)[^"]*")?[^>]*>([\s\S]*?)<\/(?:button|a)>/gi)]
    .map((m) => textOf(m[1])).filter((t) => t && t.length <= 30 && /^(get|start|try|buy|book|sign|join|contact|learn|shop|order|download|subscribe)/i.test(t)).slice(0, 8);
  const sheets = [...html.matchAll(/<link\b[^>]*rel=["']?stylesheet["']?[^>]*>/gi)].map((m) => (/href=["']([^"']+)/i.exec(m[0]) || [])[1])
    .filter(Boolean).map((h) => { try { return new URL(h, base).href; } catch { return null; } }).filter(Boolean);
  const googleFonts = sheets.filter((h) => /fonts\.googleapis\.com/.test(h));
  const inlineCss = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n') +
    [...html.matchAll(/style="([^"]*)"/gi)].map((m) => '.x{' + m[1] + '}').join('\n');
  return { title: title ? textOf(title).slice(0, 120) : null, description: ((/<meta[^>]*name=["']description["'][^>]*content=["']([^"']*)/i.exec(html) || [])[1] || '').slice(0, 200),
    nav, headings, sections, ctas, images: (html.match(/<img\b/gi) || []).length, sheets, googleFonts, inlineCss };
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** An owned page in the captured design language: same rhythm and tokens, placeholder words, no copied assets. */
export function rebuild(brand, structure) {
  const pick = (i, d) => brand.colors[i]?.value || d;
  const font = brand.fonts[0]?.family || 'Inter', font2 = brand.fonts[1]?.family || font;
  const radius = brand.radii[0] || '12px', shadow = brand.shadows[0] || '0 8px 24px rgba(0,0,0,.08)';
  const blocks = (structure.sections.length ? structure.sections : [{ kind: 'header' }, { kind: 'section' }, { kind: 'section' }, { kind: 'footer' }])
    .slice(0, 10).map((s, i) => {
      if (s.kind === 'header') return `<header class="hero"><h1>[Your headline]</h1><p>[One sentence on what you offer and who it is for.]</p><a class="cta" href="#">[Primary action]</a></header>`;
      if (s.kind === 'footer') return `<footer><p>[Your business] · [contact] · [location]</p></footer>`;
      const cards = Math.max(1, Math.min(4, s.images || (s.words > 120 ? 3 : 1)));
      return `<section><h2>[Section ${i + 1} title]</h2><div class="grid">${Array.from({ length: cards }, (_, k) => `<div class="card"><div class="ph">[image ${k + 1}]</div><h3>[Point ${k + 1}]</h3><p>[A short line of your own copy.]</p></div>`).join('')}</div></section>`;
    }).join('\n');
  const nav = (structure.nav.length ? structure.nav : ['Home', 'About', 'Contact']).slice(0, 6).map((_, i) => `<a href="#">[Link ${i + 1}]</a>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>[Your page]</title>${structure.googleFonts.length ? `<link rel="stylesheet" href="${esc(structure.googleFonts[0])}">` : ''}
<style>:root{--brand:${pick(0, '#1f6feb')};--ink:${pick(1, '#111')};--accent:${pick(2, '#f5a623')};--paper:${pick(3, '#fff')};--radius:${radius};--shadow:${shadow}}
*{box-sizing:border-box}body{margin:0;font-family:'${esc(font)}',system-ui,sans-serif;color:var(--ink);background:var(--paper)}
nav{display:flex;gap:20px;padding:16px 24px;border-bottom:1px solid rgba(0,0,0,.08)}nav a{color:inherit;text-decoration:none}
.hero{padding:72px 24px;text-align:center}.hero h1{font-family:'${esc(font2)}',inherit;font-size:${brand.typeScale[0] || '44px'};margin:0 0 12px}
.cta{display:inline-block;margin-top:16px;padding:12px 22px;border-radius:var(--radius);background:var(--brand);color:#fff;text-decoration:none}
section{padding:48px 24px;max-width:1100px;margin:auto}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:20px}
.card{padding:20px;border-radius:var(--radius);box-shadow:var(--shadow);background:#fff}.ph{height:140px;border-radius:var(--radius);background:rgba(0,0,0,.06);display:grid;place-items:center;color:#888}
footer{padding:32px 24px;text-align:center;border-top:1px solid rgba(0,0,0,.08)}</style></head>
<body><nav>${nav}</nav>
${blocks}
</body></html>
`;
}

export function designMd(url, brand, structure) {
  return ['# Captured design language', '', `Source studied: ${url}. Captured for an owned rebuild; no text or images were copied.`, '',
    '## Colours', ...brand.colors.map((c) => `- ${c.value} (${c.uses} uses)`), '', '## Type',
    ...brand.fonts.map((f) => `- ${f.family}`), `- Scale: ${brand.typeScale.join(', ') || 'not found'}`, '',
    '## Shape', `- Radii: ${brand.radii.join(', ') || 'not found'}`, `- Spacing: ${brand.spacing.join(', ') || 'not found'}`,
    `- Shadows: ${brand.shadows.join(' | ') || 'none'}`, '', '## Page rhythm',
    ...structure.sections.map((s) => `- ${s.kind}${s.heading ? ' with a heading' : ''}: about ${s.words} words, ${s.images} images`), ''].join('\n');
}

/** Full run: fetch the page and up to 10 stylesheets, then capture and rebuild. */
export async function copySite(url, { fetchImpl = globalThis.fetch } = {}) {
  const page = await get(url, MAX_HTML, fetchImpl);
  const structure = structureFromHtml(page.text, page.url);
  let css = structure.inlineCss;
  const fetched = [];
  for (const href of structure.sheets.filter((h) => !/fonts\.googleapis\.com/.test(h)).slice(0, MAX_SHEETS)) {
    try { css += '\n' + (await get(href, MAX_CSS, fetchImpl)).text; fetched.push(href); } catch { /* unreachable sheet: skip */ }
  }
  const brand = brandFromCss(css);
  delete structure.inlineCss;
  return { url: page.url, capturedAt: new Date().toISOString(), stylesheets: fetched, brand, structure,
    designMd: designMd(page.url, brand, structure), rebuildHtml: rebuild(brand, structure) };
}
